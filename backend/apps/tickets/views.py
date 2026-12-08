# backend/apps/tickets/views.py
from rest_framework import viewsets, status
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.filters import SearchFilter, OrderingFilter
from django.db.models import Count, Q, Sum
from django.utils import timezone
from datetime import datetime
import os

from .models import (
    Ticket,
    TicketMessage,
    TicketAttachment,
    ContactMessage,
    SupportChat,
    SupportMessage,
    SupportAttachment,
)
from .serializers import (
    TicketSerializer,
    ContactMessageSerializer,
    SupportChatSerializer,
    SupportChatListSerializer,
    SupportMessageSerializer,
    party_display_name,
)
from apps.audit.services import AuditService
from apps.common.names import display_name
from apps.common.permissions.permissions import IsAdminOrSecretary
from apps.accounts.models import User
from rest_framework.exceptions import ValidationError


class TicketViewSet(viewsets.ModelViewSet):
    """
    مدیریت کامل تیکت‌ها برای پنل منشی
    """
    
    serializer_class = TicketSerializer
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ['status', 'category']
    search_fields = ['title', 'message', 'user__username', 'user__phone']
    ordering_fields = ['created_at', 'status']
    ordering = ['-created_at']

    lookup_value_regex = r"(?!contact-messages|support-chats)[^/.]+"

    def get_permissions(self):
        if self.action == 'guest_request':
            return [AllowAny()]
        if self.action in ['reply', 'close']:
            return [IsAuthenticated()]
        if self.action in ['assign', 'add_note', 'destroy']:
            return [IsAdminOrSecretary()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        
        # منشی و ادمین: همه تیکت‌ها با اطلاعات کاربر
        if user.role in ['ADMIN', 'SECRETARY']:
            return Ticket.objects.select_related(
                'user', 'created_by', 'recipient'
            ).prefetch_related('messages__attachments').all()
        
        # توزیع‌کننده/مشتری: تیکت‌هایی که خودشان ساخته‌اند، به آن‌ها ارسال
        # شده یا مالکشان هستند
        from django.db.models import Q
        return (
            Ticket.objects
            .filter(
                Q(user=user) | Q(created_by=user) | Q(recipient=user)
            )
            .select_related('user', 'created_by', 'recipient')
            .prefetch_related('messages__attachments')
        )

    # محدودیت ساده و امن برای پیوست‌های تیکت
    MAX_ATTACHMENTS = 5
    MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024  # 10MB

    def _validate_attachments(self, files):
        """اعتبارسنجی فایل‌های پیوست قبل از ذخیره، برای ایجاد و پاسخ تیکت."""
        files = list(files or [])
        if len(files) > self.MAX_ATTACHMENTS:
            raise ValidationError({
                'attachments': f'حداکثر {self.MAX_ATTACHMENTS} فایل می‌توانید پیوست کنید.'
            })
        for uploaded in files:
            if uploaded.size > self.MAX_ATTACHMENT_SIZE:
                raise ValidationError({
                    'attachments': f'حجم هر فایل باید کمتر از {self.MAX_ATTACHMENT_SIZE // (1024 * 1024)} مگابایت باشد.'
                })
        return files

    def _create_initial_message(self, ticket, sender, sender_name, files=None):
        message = TicketMessage.objects.create(
            ticket=ticket,
            sender=sender,
            sender_name=sender_name,
            text=ticket.message or '',
        )
        for uploaded in (files or []):
            TicketAttachment.objects.create(message=message, file=uploaded)
        return message

    def _resolve_ticket_target(self, raw_id, prefer_customer=False):
        """Resolve a ticket target id to a User.

        Frontends may send a User id or a Customer profile id (and under
        different keys such as customer_id/recipient/user_id), so accept both.
        When prefer_customer is True (e.g. customer_id), try Customer profile
        resolution first to avoid pk collisions with User IDs.
        """
        if raw_id in (None, '', 'null', 'undefined'):
            return None
        try:
            target_id = int(raw_id)
        except (TypeError, ValueError):
            return None

        def _from_customer_pk():
            try:
                from apps.customers.models import Customer
                cust_obj = (
                    Customer.objects
                    .filter(pk=target_id)
                    .select_related('user')
                    .first()
                )
                return cust_obj.user if (cust_obj and cust_obj.user) else None
            except Exception:
                return None

        def _from_customer_user_id():
            try:
                from apps.customers.models import Customer
                cust_obj = (
                    Customer.objects
                    .filter(user_id=target_id)
                    .select_related('user')
                    .first()
                )
                return cust_obj.user if (cust_obj and cust_obj.user) else None
            except Exception:
                return None

        def _from_user():
            try:
                return User.objects.get(pk=target_id)
            except User.DoesNotExist:
                return None

        if prefer_customer:
            # customer_id is usually Customer profile pk; also accept user id.
            return _from_customer_pk() or _from_customer_user_id() or _from_user()
        # recipient/recipient_id/user_id: prefer direct User pk, then Customer refs.
        return _from_user() or _from_customer_pk() or _from_customer_user_id()

    def _resolve_role_target(self, role):
        """Resolve a role-based ticket target without exposing user ids.

        ``secretary`` targets the first active staff member, while
        ``distributor`` targets the sender's own distributor (either the
        distributor account itself or the distributor of a customer account).
        """
        role = str(role or "").strip().upper()
        if role in ("SECRETARY", "ADMIN"):
            return (
                User.objects.filter(
                    role__in=["SECRETARY", "ADMIN"],
                    is_active=True,
                ).order_by("id").first()
            )
        if role == "DISTRIBUTOR":
            from apps.customers.models import Customer
            from apps.distributors.models import Distributor

            distributor_profile = (
                Distributor.objects.filter(user_id=self.request.user.id)
                .select_related('user')
                .first()
            )
            if distributor_profile is not None:
                return distributor_profile.user
            customer_profile = (
                Customer.objects.filter(user_id=self.request.user.id)
                .select_related('distributor__user')
                .first()
            )
            if customer_profile is not None and customer_profile.distributor_id:
                return customer_profile.distributor.user
        return None

    def perform_create(self, serializer):
        """Create ticket and route it to the selected target when provided.

        - Accept target via recipient/recipient_id/customer_id/user_id.
        - Resolve target as either a User id or a Customer profile id.
        - When staff/distributor creates a ticket for a customer, the ticket
          is owned by that customer (user=customer) so it is delivered to them.
        """
        user = self.request.user
        data = self.request.data
        attachments = self._validate_attachments(self.request.FILES.getlist('attachments'))

        raw_id = None
        prefer_customer = False
        for key in ('customer_id', 'recipient_id', 'recipient', 'user_id'):
            val = serializer.validated_data.pop(key, None) if key == 'recipient_id' else None
            if val in (None, '', 'null', 'undefined'):
                val = data.get(key)
            if val not in (None, '', 'null', 'undefined'):
                raw_id = val
                prefer_customer = key in ('customer_id',)
                break

        recipient = self._resolve_ticket_target(raw_id, prefer_customer=prefer_customer)

        target_role = str(data.get('target_role') or data.get('recipient_role') or '').strip().upper()
        if recipient is None and target_role:
            recipient = self._resolve_role_target(target_role)
            if recipient is None:
                raise ValidationError(
                    {'recipient': 'گیرنده مورد نظر یافت نشد.'}
                )

        if recipient is not None:
            self._validate_recipient(user, recipient)

        if recipient is not None and user.role in ['ADMIN', 'SECRETARY'] and recipient.role == 'CUSTOMER':
            # Staff creating for a customer: deliver/own ticket by that customer.
            ticket = serializer.save(user=recipient, created_by=user, recipient=recipient)
        elif user.role == 'DISTRIBUTOR' and recipient is not None and recipient.role == 'CUSTOMER':
            # Distributor creating for own customer.
            ticket = serializer.save(user=recipient, created_by=user, recipient=recipient)
        elif recipient is not None:
            ticket = serializer.save(user=user, created_by=user, recipient=recipient)
        else:
            ticket = serializer.save(user=user, created_by=user)

        sender = TicketMessage.Sender.STAFF if user.role in ['ADMIN', 'SECRETARY', 'DISTRIBUTOR'] else TicketMessage.Sender.CUSTOMER
        sender_name = party_display_name(user)
        self._create_initial_message(ticket, sender, sender_name, files=attachments)
        AuditService.log(
            user=user,
            action="CREATE",
            model_name="Ticket",
            object_id=ticket.id,
            description=f"Ticket #{ticket.id} created by {user.username}"
        )

    def _validate_recipient(self, creator, recipient):
        """گیرنده مجاز بر اساس نقش فرستنده تعیین می‌شود."""
        if creator.role == 'DISTRIBUTOR':
            if recipient.role in ['ADMIN', 'SECRETARY']:
                return
            if recipient.role == 'CUSTOMER' and \
                    hasattr(creator, 'distributor_profile') and \
                    hasattr(recipient, 'customer_profile') and \
                    recipient.customer_profile.distributor_id == creator.distributor_profile.id:
                return
            raise ValidationError(
                {'recipient': 'فقط منشی یا مشتریان زیرمجموعه خودتان را می‌توانید انتخاب کنید.'}
            )
        if creator.role == 'CUSTOMER':
            if recipient.role in ['ADMIN', 'SECRETARY']:
                return
            if recipient.role == 'DISTRIBUTOR':
                customer_profile = getattr(creator, 'customer_profile', None)
                distributor_profile = getattr(recipient, 'distributor_profile', None)
                if (
                    customer_profile is not None
                    and distributor_profile is not None
                    and customer_profile.distributor_id == distributor_profile.id
                ):
                    return
            raise ValidationError(
                {'recipient': 'فقط منشی یا پخش کننده مربوطه می‌توانید تیکت ارسال کنید.'}
            )

    def perform_update(self, serializer):
        ticket = serializer.save()
        AuditService.log(
            user=self.request.user,
            action="UPDATE",
            model_name="Ticket",
            object_id=ticket.id,
            description=f"Ticket #{ticket.id} updated by {self.request.user.username}"
        )

    def perform_destroy(self, instance):
        ticket_id = instance.id
        instance.delete()
        AuditService.log(
            user=self.request.user,
            action="DELETE",
            model_name="Ticket",
            object_id=ticket_id,
            description=f"Ticket #{ticket_id} deleted by {self.request.user.username}"
        )

    @action(detail=True, methods=['post'])
    def reply(self, request, pk=None):
        """پاسخ به تیکت: مشتری مالک پیام اضافه می‌کند، منشی/ادمین پاسخ می‌دهد.
        پشتیبانی از پیوست (تصویر/فایل) از طریق فیلد attachments (چند فایل)."""
        ticket = self.get_object()
        reply_message = str(request.data.get('reply_message') or '').strip()
        files = self._validate_attachments(request.FILES.getlist('attachments'))

        if not reply_message and not files:
            return Response(
                {'error': 'متن پاسخ یا فایل پیوست الزامی است'},
                status=status.HTTP_400_BAD_REQUEST
            )

        is_owner = (
            request.user.is_authenticated
            and (
                ticket.user_id == request.user.id
                or ticket.created_by_id == request.user.id
                or ticket.recipient_id == request.user.id
            )
        )
        is_staff = request.user.role in ['ADMIN', 'SECRETARY']

        if not is_staff and not is_owner:
            return Response(
                {'error': 'فقط مالک تیکت یا پرسنل می‌توانند پاسخ دهند'},
                status=status.HTTP_403_FORBIDDEN
            )

        if is_staff:
            # پاسخ پرسنل در admin_reply می‌رود و تیکت ANSWERED می‌شود
            if reply_message:
                ticket.admin_reply = reply_message
            ticket.admin_replied_at = timezone.now()
            ticket.status = Ticket.Status.ANSWERED
            sender = TicketMessage.Sender.STAFF
        else:
            # پیام مشتری در customer_reply ثبت می‌شود و تیکت دوباره OPEN می‌شود (منتظر پرسنل)
            if reply_message:
                ticket.customer_reply = reply_message
            ticket.customer_replied_at = timezone.now()
            ticket.status = Ticket.Status.OPEN
            sender = TicketMessage.Sender.CUSTOMER

        sender_name = party_display_name(request.user)

        message = TicketMessage.objects.create(
            ticket=ticket,
            sender=sender,
            sender_name=sender_name,
            text=reply_message,
        )

        for uploaded in files:
            TicketAttachment.objects.create(message=message, file=uploaded)

        ticket.save()

        ticket._prefetched_objects_cache = {}

        AuditService.log(
            user=request.user,
            action="REPLY",
            model_name="Ticket",
            object_id=ticket.id,
            description=f"Ticket #{ticket.id} replied by {request.user.username}"
        )

        serializer = self.get_serializer(ticket)
        return Response(serializer.data)

    @action(detail=True, methods=['post'])
    def close(self, request, pk=None):
        """بستن تیکت (مالک یا پرسنل)"""
        ticket = self.get_object()

        is_owner = (
            request.user.is_authenticated
            and (
                ticket.user_id == request.user.id
                or ticket.created_by_id == request.user.id
                or ticket.recipient_id == request.user.id
            )
        )
        is_staff = request.user.role in ['ADMIN', 'SECRETARY']

        if not is_staff and not is_owner:
            return Response(
                {'error': 'فقط مالک تیکت یا پرسنل می‌توانند تیکت را ببندند'},
                status=status.HTTP_403_FORBIDDEN
            )

        ticket.status = Ticket.Status.CLOSED
        ticket.save()
        
        AuditService.log(
            user=request.user,
            action="CLOSE",
            model_name="Ticket",
            object_id=ticket.id,
            description=f"Ticket #{ticket.id} closed by {request.user.username}"
        )
        
        return Response({'message': 'تیکت با موفقیت بسته شد'})

    @action(detail=True, methods=['post'])
    def assign(self, request, pk=None):
        """ارجاع تیکت به شخص دیگر"""
        ticket = self.get_object()
        assign_to = request.data.get('assign_to')
        
        if not assign_to:
            return Response(
                {'error': 'شناسه کاربر مقصد الزامی است'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # ذخیره اطلاعات ارجاع در admin_reply
        note = f"\n\n[ارجاع] تیکت به کاربر {assign_to} ارجاع داده شد توسط {request.user.username}"
        ticket.admin_reply = (ticket.admin_reply or '') + note
        ticket.save()
        
        AuditService.log(
            user=request.user,
            action="ASSIGN",
            model_name="Ticket",
            object_id=ticket.id,
            description=f"Ticket #{ticket.id} assigned to user {assign_to} by {request.user.username}"
        )
        
        return Response({'message': f'تیکت به کاربر {assign_to} ارجاع داده شد'})

    @action(detail=True, methods=['post'])
    def add_note(self, request, pk=None):
        """افزودن یادداشت داخلی به تیکت"""
        ticket = self.get_object()
        note = request.data.get('note')
        
        if not note:
            return Response(
                {'error': 'متن یادداشت الزامی است'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        note_text = f"\n\n[یادداشت داخلی] {note} - {request.user.username} - {datetime.now().strftime('%Y-%m-%d %H:%M')}"
        ticket.admin_reply = (ticket.admin_reply or '') + note_text
        ticket.save()
        
        AuditService.log(
            user=request.user,
            action="NOTE",
            model_name="Ticket",
            object_id=ticket.id,
            description=f"Note added to ticket #{ticket.id} by {request.user.username}"
        )
        
        return Response({'message': 'یادداشت با موفقیت ذخیره شد'})

    @action(detail=False, methods=['get'])
    def open_tickets(self, request):
        """لیست تیکت‌های باز (پاسخ داده نشده)"""
        tickets = self.get_queryset().filter(
            status__in=[Ticket.Status.OPEN, Ticket.Status.ANSWERED]
        )
        serializer = self.get_serializer(tickets, many=True)
        return Response({
            'count': tickets.count(),
            'tickets': serializer.data
        })

    @action(detail=False, methods=['get'])
    def open_count(self, request):
        """تعداد تیکت‌های باز"""
        count = self.get_queryset().filter(
            status__in=[Ticket.Status.OPEN, Ticket.Status.ANSWERED]
        ).count()
        return Response({'open_tickets': count})

    @action(detail=False, methods=['get'])
    def statistics(self, request):
        """آمار کامل تیکت‌ها"""
        queryset = self.get_queryset()
        
        open_tickets = queryset.filter(status=Ticket.Status.OPEN).count()
        answered = queryset.filter(status=Ticket.Status.ANSWERED).count()
        closed = queryset.filter(status=Ticket.Status.CLOSED).count()
        
        return Response({
            'open': open_tickets,
            'answered': answered,
            'closed': closed,
            'total': open_tickets + answered + closed,
        })
    @action(
        detail=False,
        methods=["post"],
        permission_classes=[AllowAny],
        authentication_classes=[],
        url_path="guest-request",
    )
    def guest_request(self, request):
        """
        درخواست ایجاد حساب کاربری توسط کاربر ناشناس (بدون ثبت‌نام).
        تیکت به صف ادمین کل می‌رود و پس از تایید، مشتریِ زیرمجموعه
        ادمین کل ساخته می‌شود.
        """
        title = (request.data.get("title") or "").strip()
        message = (request.data.get("message") or "").strip()
        guest_name = (request.data.get("guest_name") or "").strip()
        guest_phone = (request.data.get("guest_phone") or "").strip()

        missing = [f for f, v in [
            ("guest_name", guest_name), ("guest_phone", guest_phone),
            ("message", message),
        ] if not v]
        if missing:
            return Response(
                {"error": f"فیلدهای الزامی: {', '.join(missing)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ticket = Ticket.objects.create(
            user=None,
            title=title or "درخواست ایجاد حساب کاربری",
            message=message,
            category=Ticket.Category.ACCOUNT_REQUEST,
            guest_name=guest_name,
            guest_phone=guest_phone,
        )
        TicketMessage.objects.create(
            ticket=ticket,
            sender=TicketMessage.Sender.GUEST,
            sender_name=guest_name,
            text=message,
        )
        return Response(
            {
                "id": ticket.id,
                "message": (
                    "درخواست شما ثبت شد؛ پس از بررسی توسط پشتیبانی "
                    "با شما تماس گرفته خواهد شد."
                ),
            },
            status=status.HTTP_201_CREATED,
        )


class ContactMessagePagination(PageNumberPagination):
    page_size = 200
    page_size_query_param = "page_size"
    max_page_size = 500


class ContactMessageViewSet(viewsets.ModelViewSet):
    """پیام‌های فرم تماس با ما؛ ثبت عمومی و مدیریت در پنل منشی."""

    serializer_class = ContactMessageSerializer
    queryset = ContactMessage.objects.all()
    pagination_class = ContactMessagePagination
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ["subject", "status", "is_read"]
    search_fields = ["full_name", "email", "phone", "message"]
    ordering_fields = ["created_at", "status"]
    ordering = ["-created_at"]

    def get_permissions(self):
        if self.action in ["create", "submit"]:
            return [AllowAny()]
        return [IsAdminOrSecretary()]

    @action(
        detail=False,
        methods=["post"],
        permission_classes=[AllowAny],
        authentication_classes=[],
        url_path="submit",
    )
    def submit(self, request):
        serializer = self.get_serializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)
        message = serializer.save()

        return Response(
            {
                "success": True,
                "id": message.id,
                "message": "پیام شما با موفقیت ارسال شد. به‌زودی با شما تماس می‌گیریم.",
            },
            status=status.HTTP_201_CREATED,
        )

    def create(self, request, *args, **kwargs):
        return self.submit(request)


class SupportChatPagination(PageNumberPagination):
    page_size = 200
    page_size_query_param = "page_size"
    max_page_size = 500


class SupportChatViewSet(viewsets.ModelViewSet):
    """گفتگوی زنده پشتیبانی: سمت مشتری/مهمان و سمت منشی."""

    serializer_class = SupportChatSerializer
    pagination_class = SupportChatPagination
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ["status", "subject"]
    search_fields = [
        "guest_name", "guest_phone", "last_message",
        "user__first_name", "user__last_name", "user__phone", "user__username",
    ]
    ordering_fields = ["updated_at", "created_at", "last_message_at"]
    ordering = ["-updated_at"]

    def get_permissions(self):
        if self.action in ["mine", "send"]:
            return [AllowAny()]
        return [IsAdminOrSecretary()]

    def get_queryset(self):
        return (
            SupportChat.objects
            .select_related("user")
            .prefetch_related("messages__attachments")
        )

    def get_serializer_class(self):
        if self.action == "list":
            return SupportChatListSerializer
        return SupportChatSerializer

    def _find_chat(self, request, guest_key):
        queryset = SupportChat.objects.filter(status=SupportChat.Status.OPEN)

        if request.user and request.user.is_authenticated:
            # جداسازی سخت: کاربر لاگین‌شده فقط چت متصل به حساب خودش را می‌بیند.
            return queryset.filter(user=request.user).order_by("-updated_at").first()

        if not guest_key:
            return None
        # مهمان ناشناس فقط چت مهمانِ بدون کاربرِ متصل به همان guest_key را می‌بیند.
        return queryset.filter(guest_key=guest_key, user__isnull=True).order_by("-updated_at").first()

    def _chat_payload(self, chat, request):
        return SupportChatSerializer(chat, context={"request": request}).data

    def _message_kind(self, raw):
        kind = str(raw or "TEXT").strip().upper()
        valid = {choice[0] for choice in SupportMessage.Kind.choices}
        return kind if kind in valid else SupportMessage.Kind.TEXT

    def _attachment_label(self, kind):
        return {
            SupportMessage.Kind.IMAGE: "[تصویر]",
            SupportMessage.Kind.VOICE: "[پیام صوتی]",
            SupportMessage.Kind.FILE: "[فایل]",
        }.get(kind, "[پیام]")

    def _create_message(self, chat, sender, sender_name, text, kind, files, duration=0):
        message = SupportMessage.objects.create(
            chat=chat,
            sender=sender,
            sender_name=sender_name,
            text=text,
            kind=kind,
            duration=duration or 0,
        )

        for uploaded in files:
            SupportAttachment.objects.create(
                message=message,
                file=uploaded,
                original_name=os.path.basename(getattr(uploaded, "name", "") or "file"),
            )

        return message

    @action(detail=False, methods=["get"])
    def mine(self, request):
        guest_key = (request.query_params.get("guest_key") or "").strip()
        chat = self._find_chat(request, guest_key)

        return Response({
            "success": True,
            "chat": self._chat_payload(chat, request) if chat else None,
        })

    @action(
        detail=False,
        methods=["post"],
        permission_classes=[AllowAny],
    )
    def send(self, request):
        data = request.data or {}
        guest_key = str(data.get("guest_key") or "").strip()
        guest_name = str(data.get("guest_name") or "").strip()
        guest_phone = str(data.get("guest_phone") or "").strip()
        subject = str(data.get("subject") or "general").strip().lower()
        text = str(data.get("text") or "").strip()
        kind = self._message_kind(data.get("kind"))
        files = request.FILES.getlist("files")
        duration = data.get("duration") or 0

        if not guest_key and not (request.user and request.user.is_authenticated):
            return Response(
                {"error": "شناسه گفتگو (guest_key) الزامی است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not text and not files:
            return Response(
                {"error": "متن پیام یا فایل الزامی است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        chat = self._find_chat(request, guest_key)
        if chat is None:
            subject_value = subject if subject in {
                choice[0] for choice in SupportChat.Subject.choices
            } else SupportChat.Subject.GENERAL

            chat = SupportChat.objects.create(
                user=request.user if request.user and request.user.is_authenticated else None,
                guest_key=guest_key,
                guest_name=guest_name or (
                    display_name(request.user, default="")
                    if request.user and request.user.is_authenticated else ""
                ),
                guest_phone=guest_phone or (
                    getattr(request.user, "phone", "") if request.user and request.user.is_authenticated else ""
                ),
                subject=subject_value,
            )
        else:
            changed = False
            if request.user and request.user.is_authenticated and chat.user_id is None:
                chat.user = request.user
                changed = True
            if guest_name and chat.guest_name != guest_name:
                chat.guest_name = guest_name
                changed = True
            if guest_phone and chat.guest_phone != guest_phone:
                chat.guest_phone = guest_phone
                changed = True
            if subject in {choice[0] for choice in SupportChat.Subject.choices}:
                if chat.subject != subject:
                    chat.subject = subject
                    changed = True
            if changed:
                chat.save()

        if request.user and request.user.is_authenticated:
            sender_name = display_name(request.user)
        else:
            sender_name = guest_name or chat.guest_name or "مهمان"

        message = self._create_message(
            chat,
            SupportMessage.Sender.CUSTOMER,
            sender_name,
            text,
            kind,
            files,
            duration,
        )

        chat.last_message = text or self._attachment_label(kind)
        chat.last_message_at = timezone.now()
        chat.unread_for_staff = (chat.unread_for_staff or 0) + 1
        chat.unread_for_user = 0
        chat.save(update_fields=[
            "last_message", "last_message_at", "unread_for_staff",
            "unread_for_user", "updated_at",
        ])

        return Response(
            {
                "success": True,
                "chat_id": chat.id,
                "message": SupportMessageSerializer(
                    message, context={"request": request}
                ).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        chat = self.get_object()
        chat.unread_for_staff = 0
        chat.save(update_fields=["unread_for_staff", "updated_at"])
        return Response({"success": True})

    @action(detail=True, methods=["post"])
    def reply(self, request, pk=None):
        chat = self.get_object()
        data = request.data or {}
        text = str(data.get("text") or "").strip()
        kind = self._message_kind(data.get("kind"))
        files = request.FILES.getlist("files")
        duration = data.get("duration") or 0

        if not text and not files:
            return Response(
                {"error": "متن پاسخ یا فایل الزامی است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        sender_name = display_name(request.user, default="پشتیبانی")

        message = self._create_message(
            chat,
            SupportMessage.Sender.STAFF,
            sender_name,
            text,
            kind,
            files,
            duration,
        )

        chat.last_message = text or self._attachment_label(kind)
        chat.last_message_at = timezone.now()
        chat.unread_for_user = (chat.unread_for_user or 0) + 1
        chat.unread_for_staff = 0
        if chat.status == SupportChat.Status.CLOSED:
            chat.status = SupportChat.Status.OPEN
        chat.save(update_fields=[
            "last_message", "last_message_at", "unread_for_user",
            "unread_for_staff", "status", "updated_at",
        ])

        chat = self.get_queryset().get(pk=chat.pk)

        return Response(
            {
                "success": True,
                "message": SupportMessageSerializer(
                    message, context={"request": request}
                ).data,
                **self._chat_payload(chat, request),
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=["get"])
    def unread_count(self, request):
        total = (
            SupportChat.objects
            .filter(status=SupportChat.Status.OPEN)
            .aggregate(total=Sum("unread_for_staff"))
            .get("total") or 0
        )
        return Response({"unread": total})

    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        chat = self.get_object()
        chat.status = SupportChat.Status.CLOSED
        chat.save(update_fields=["status", "updated_at"])
        return Response({"success": True, "status": chat.status})

    def destroy(self, request, *args, **kwargs):
        chat = self.get_object()
        chat.delete()
        return Response({"success": True})
