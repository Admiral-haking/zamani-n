import re
from datetime import timedelta

from django.db.models import Q
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.common.pagination import ClientPageSizePagination
from apps.common.permissions.distributor_access import IsDistributorOrAdminSecretary
from apps.customers.models import Customer
from .models import SmsMessage
from .serializers import SmsMessageSerializer
from .services import send_sms_bulk_result, send_sms_result


FA_DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')


def normalize_phone(raw):
    """یکنواخت‌سازی شماره موبایل فارسی/عربی به انگلیسی"""
    if raw is None:
        return ''
    s = str(raw).translate(FA_DIGITS)
    s = re.sub(r'[\s\-()]', '', s)
    if s.startswith('+98'):
        s = '0' + s[3:]
    elif s.startswith('98') and len(s) == 12:
        s = '0' + s[2:]
    return s


def _distributor_profile(user):
    return getattr(user, 'distributor_profile', None)


BULK_GROUPS = ('all', 'vip', 'loyal', 'new', 'inactive')


def _scoped_customers(user):
    """مشتریانی که این کاربر اجازه ارسال پیامک به آنها را دارد."""
    qs = Customer.objects.all()
    if user.role in ['ADMIN', 'SECRETARY']:
        return qs
    if user.role == 'DISTRIBUTOR':
        profile = _distributor_profile(user)
        if profile is None:
            return None
        return qs.filter(distributor=profile)
    return None


def _group_queryset(cust_qs, group):
    """فیلتر گروه مخاطبان — همان منطقی که در شمارش گیرندگان هم استفاده میشود."""
    group = (group or 'all').strip()
    if group == 'inactive':
        return cust_qs.filter(is_active=False)
    qs = cust_qs.filter(is_active=True)
    if group == 'vip':
        return qs.filter(tag=Customer.TAG_VIP)
    if group == 'loyal':
        return qs.filter(tag=Customer.TAG_LOYAL)
    if group == 'new':
        return qs.filter(created_at__gte=timezone.now() - timedelta(days=30))
    return qs  # all / active / ناشناخته


def _valid_pairs(cust_qs):
    """فقط مشتریانی که شماره موبایل معتبر دارند؛ تعداد دقیق گیرندگان."""
    pairs = []
    for c in cust_qs.iterator():
        phone = normalize_phone(c.phone)
        if re.fullmatch(r'09\d{9}', phone or ''):
            pairs.append((c, phone))
    return pairs


def _group_counts(cust_qs):
    """شمارش تک-پیمایی تمام گروهها با همان فیلتر ارسال پیامک."""
    counts = {group: 0 for group in BULK_GROUPS}
    new_threshold = timezone.now() - timedelta(days=30)
    for is_active, tag, phone, created_at in cust_qs.values_list(
        'is_active', 'tag', 'phone', 'created_at'
    ).iterator():
        if not re.fullmatch(r'09\d{9}', normalize_phone(phone) or ''):
            continue
        if is_active:
            counts['all'] += 1
            if tag == Customer.TAG_VIP:
                counts['vip'] += 1
            if tag == Customer.TAG_LOYAL:
                counts['loyal'] += 1
            if created_at >= new_threshold:
                counts['new'] += 1
        else:
            counts['inactive'] += 1
    return counts


class SmsViewSet(viewsets.ModelViewSet):
    """ثبت و تاریخچه پیامک‌ها — پخش‌کننده فقط مشتریان خودش"""

    serializer_class = SmsMessageSerializer
    permission_classes = [IsDistributorOrAdminSecretary]
    pagination_class = ClientPageSizePagination
    http_method_names = ['get', 'post', 'head', 'options']

    def get_queryset(self):
        user = self.request.user
        qs = SmsMessage.objects.select_related('customer', 'customer__user', 'sender')
        if user.role in ['ADMIN', 'SECRETARY']:
            return qs.all()
        if user.role == 'DISTRIBUTOR':
            profile = _distributor_profile(user)
            if profile is None:
                return qs.none()
            # پیام‌های مشتریان این پخش‌کننده + پیام‌هایی که خودش ارسال کرده
            return qs.filter(
                Q(customer__distributor=profile) | Q(sender=user)
            ).distinct()
        return qs.none()

    @action(detail=False, methods=['get'])
    def recipient_counts(self, request):
        """تعداد دقیق گیرندگان هر گروه (شماره معتبر + محدوده دسترسی کاربر)"""
        cust_qs = _scoped_customers(request.user)
        if cust_qs is None:
            return Response({'error': 'دسترسی ندارید.'}, status=status.HTTP_403_FORBIDDEN)
        counts = _group_counts(cust_qs)
        return Response({'counts': counts, 'total': counts['all']})

    @action(detail=False, methods=['post'])
    def send(self, request):
        """ثبت پیامک تکی؛ یافتن مشتری در محدوده دسترسی و ذخیره در تاریخچه"""
        phone = normalize_phone(request.data.get('phone'))
        subject = (request.data.get('subject') or '').strip()
        body = (request.data.get('body') or '').strip()

        if not re.fullmatch(r'09\d{9}', phone or ''):
            return Response(
                {'error': 'شماره موبایل معتبر وارد کنید (مثل 09123456789).'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not body:
            return Response(
                {'error': 'متن پیامک را وارد کنید.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = request.user
        customer = None
        cust_qs = Customer.objects.filter(phone=phone)
        if user.role in ['ADMIN', 'SECRETARY']:
            customer = cust_qs.first()
        elif user.role == 'DISTRIBUTOR':
            profile = _distributor_profile(user)
            if profile is not None:
                customer = cust_qs.filter(distributor=profile).first()

        # ارسال واقعی از طریق درگاه پیامک
        msg = SmsMessage.objects.create(
            customer=customer,
            sender=user,
            phone=phone,
            subject=subject,
            body=body,
            status=SmsMessage.Status.LOGGED,
        )

        result = send_sms_result(phone, body)
        msg.provider = result.provider
        msg.provider_message_id = result.message_id
        msg.error_message = result.error
        msg.status = SmsMessage.Status.SENT if result.ok else SmsMessage.Status.FAILED
        msg.save(update_fields=[
            'provider', 'provider_message_id', 'error_message', 'status',
        ])

        if not result.ok:
            return Response(
                {
                    'error': result.error or 'ارسال پیامک ناموفق بود.',
                    'data': SmsMessageSerializer(msg).data,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(
            {
                'message': 'پیامک با موفقیت ارسال شد.',
                'data': SmsMessageSerializer(msg).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=['post'])
    def send_bulk(self, request):
        """ثبت پیامک گروهی برای مشتریان محدوده دسترسی (فیلتر گروه)"""
        group = (request.data.get('group') or 'all').strip()
        subject = (request.data.get('subject') or '').strip()
        body = (request.data.get('body') or '').strip()

        if not body:
            return Response(
                {'error': 'متن پیامک را وارد کنید.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = request.user
        cust_qs = _scoped_customers(user)
        if cust_qs is None:
            return Response({'error': 'دسترسی ندارید.'}, status=status.HTTP_403_FORBIDDEN)

        pairs = _valid_pairs(_group_queryset(cust_qs, group))

        if not pairs:
            return Response(
                {'error': 'مخاطب معتبری برای ارسال پیامک پیدا نشد.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        messages = [
            SmsMessage.objects.create(
                customer=c, sender=user, phone=phone,
                subject=subject, body=body,
                status=SmsMessage.Status.LOGGED,
            )
            for c, phone in pairs
        ]

        # سرویس ساده فراز اس ام اس امکان ارسال یک متن به چند شماره را دارد.
        # برای جلوگیری از درخواست‌های بسیار بزرگ، هر بار حداکثر ۱۰۰ شماره ارسال می‌شود.
        chunk_size = 100
        created = 0
        failed = 0
        first_error = ''
        for start in range(0, len(pairs), chunk_size):
            chunk_pairs = pairs[start:start + chunk_size]
            chunk_messages = messages[start:start + chunk_size]
            result = send_sms_bulk_result(
                [phone for _, phone in chunk_pairs],
                body,
            )

            for msg in chunk_messages:
                msg.provider = result.provider
                msg.provider_message_id = result.message_id
                msg.error_message = result.error
                msg.status = (
                    SmsMessage.Status.SENT if result.ok else SmsMessage.Status.FAILED
                )
                msg.save(update_fields=[
                    'provider', 'provider_message_id', 'error_message', 'status',
                ])

            if result.ok:
                created += len(chunk_messages)
            else:
                failed += len(chunk_messages)
                if not first_error:
                    first_error = result.error

        if created == 0 and failed > 0:
            return Response(
                {
                    'error': first_error or 'ارسال پیامک برای هیچ‌کدام از مخاطبان انجام نشد.',
                    'count': 0,
                    'failed': failed,
                    'total': len(pairs),
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        message = f'پیامک برای {created} مخاطب ارسال شد.'
        if failed:
            message += f' {failed} مورد ناموفق بود.'

        return Response(
            {'message': message, 'count': created, 'failed': failed, 'total': len(pairs), 'group': group},
            status=status.HTTP_201_CREATED,
        )
