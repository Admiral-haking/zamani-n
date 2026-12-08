import re
from datetime import timedelta

from rest_framework import status
from rest_framework import viewsets

from rest_framework.response import Response

from rest_framework.permissions import AllowAny, IsAuthenticated

from rest_framework.filters import SearchFilter, OrderingFilter

from rest_framework.decorators import action

from rest_framework.pagination import PageNumberPagination

from django_filters.rest_framework import DjangoFilterBackend

from django.db import transaction
from django.db.models import Q, OuterRef, Subquery
from django.utils import timezone


from .models import Customer, CustomerBackup, PublicRegistration

from .serializers import (
    CustomerSerializer,
    CustomerBackupSerializer,
    PublicRegistrationSerializer,
)

from apps.accounts.models import PhoneOTP, User
from apps.accounts.views.otp_views import normalize_phone
from apps.products.models import Product


from apps.audit.services import AuditService


from apps.common.permissions.permissions import (
    IsAdminOrSecretary,
    IsDistributor
)


# حساب پیشفرض شرکت برای مشتریانی که مستقیم توسط منشی ثبت شدهاند.
COMPANY_PAYMENT_CARD = {
    "card_number": "5041721056972384",
    "card_holder_name": "محسن زمانی",
    "card_bank_name": "بانک رسالت",
    "sheba_number": "400700001000116124329001",
}


class CustomerViewSet(viewsets.ModelViewSet):


    serializer_class = CustomerSerializer


    # تا مسیر بک‌آپ (customers/backup/) با شناسه مشتری تداخل نکند
    lookup_value_regex = r"(?!backup|public-registrations)[^/.]+"


    filter_backends = [

        DjangoFilterBackend,

        SearchFilter,

        OrderingFilter,

    ]



    filterset_fields = [

        "is_active",

    ]



    search_fields = [

        "customer_code",

        "company_name",

        "phone",

        "national_id",

        "user__username",

        "user__first_name",

        "user__last_name",

    ]



    ordering_fields = [

        "customer_code",

        "company_name",

        "created_at",

        "account_balance",

    ]



    ordering = [

        "-created_at"

    ]




    def get_queryset(self):


        user = self.request.user


        from apps.orders.models import Order
        last_order = (
            Order.objects
            .filter(customer_id=OuterRef('id'))
            .exclude(status='CANCELLED')
            .order_by('-created_at')
            .values('created_at')[:1]
        )

        if user.is_superuser:
            queryset = Customer.objects.all()

        elif user.role == "ADMIN":
            queryset = (
                Customer.objects
                .select_related(
                    "user",
                    "distributor"
                )
                .all()
            )

        elif user.role == "SECRETARY":
            # جداسازی سخت: منشی فقط مشتریان مستقیم شرکت (بدون پخش‌کننده) را می‌بیند/مدیریت می‌کند.
            queryset = (
                Customer.objects
                .filter(distributor__isnull=True)
                .select_related(
                    "user",
                    "distributor"
                )
            )

        elif user.role == "DISTRIBUTOR":
            queryset = (
                Customer.objects
                .filter(
                    distributor__user=user
                )
                .select_related(
                    "user"
                )
            )

        elif user.role == "CUSTOMER":
            queryset = Customer.objects.filter(
                user=user
            )

        else:
            return Customer.objects.none()

        return queryset.annotate(
            last_purchase_at=Subquery(last_order)
        )
        return Customer.objects.none()




    def get_permissions(self):


        if self.action in [

            "create",

            "update",

            "partial_update",

            "destroy",

            "delete_forever",

        ]:


            return [

                IsAdminOrSecretary()

            ]



        return [

            IsAuthenticated()

        ]




    def perform_destroy(self, instance):
        """حذف پرونده مشتری (نرم): غیرفعال کردن مشتری و حساب کاربری"""
        user = instance.user
        instance.is_active = False
        instance.save(update_fields=["is_active"])
        if user:
            user.is_active = False
            user.save(update_fields=["is_active"])

        AuditService.log(
            user=self.request.user,
            action="DELETE",
            model_name="Customer",
            object_id=instance.id,
            description=(
                f"Profile soft-deleted for Customer "
                f"{instance.company_name or instance.id} by {self.request.user.username}"
            )
        )

    @action(detail=True, methods=['post', 'put', 'patch'])
    def update_address(self, request, pk=None):
        """به‌روزرسانی آدرس توسط خود مشتری (فقط مالک)."""
        customer = self.get_object()

        is_owner = (
            request.user.is_authenticated
            and customer.user_id == request.user.id
        )
        is_staff = request.user.role in ['ADMIN', 'SECRETARY']

        if not is_staff and not is_owner:
            return Response(
                {'error': 'فقط صاحب حساب می‌تواند آدرس را تغییر دهد'},
                status=status.HTTP_403_FORBIDDEN
            )

        data = request.data or {}
        for field in ['address', 'city', 'state', 'postal_code', 'country']:
            if field in data and data[field] is not None:
                setattr(customer, field, str(data[field]).strip())

        customer.save()

        from .services import sync_customer_backup
        sync_customer_backup(customer, actor=request.user)

        AuditService.log(
            user=request.user,
            action="UPDATE",
            model_name="Customer",
            object_id=customer.id,
            description=f"Address updated for Customer {customer.customer_code} by {request.user.username}"
        )

        return Response({
            'success': True,
            'message': 'آدرس با موفقیت به‌روزرسانی شد',
            'address': customer.address,
            'city': customer.city,
            'state': customer.state,
            'postal_code': customer.postal_code,
            'country': customer.country,
        })

    @action(detail=False, methods=["get"])
    def me(self, request):
        """پروفایل و price_list مشتریِ لاگین‌کرده (برای سایت مادر)."""

        customer = getattr(request.user, "customer_profile", None)
        if customer is None:
            return Response({
                "success": False,
                "message": "Customer profile not found",
            }, status=status.HTTP_400_BAD_REQUEST)

        return Response(self.get_serializer(customer).data)

    @action(detail=False, methods=["get"], url_path="payment-card")
    def payment_card(self, request):
        """شماره کارتی که مشتری لاگینکرده باید هنگام تسویه ببیند.

        برای مشتریان پخشکننده، اطلاعات حساب همان پخشکننده برگردانده میشود؛
        برای مشتریان مستقیم (منشی) حساب پیشفرض شرکت برگردانده میشود. فقط خود مشتری
        میتواند این اطلاعات را بخواند، چون جستجو بر اساس request.user انجام میشود.
        """
        customer = getattr(request.user, "customer_profile", None)
        if customer is None:
            customer = Customer.objects.filter(user=request.user).first()
        if customer is None:
            return Response({
                "success": False,
                "message": "Customer profile not found",
            }, status=status.HTTP_400_BAD_REQUEST)

        distributor = getattr(customer, "distributor", None)
        if distributor is None:
            data = dict(COMPANY_PAYMENT_CARD)
            data["is_distributor"] = False
        else:
            data = {
                "is_distributor": True,
                "card_number": distributor.card_number or "",
                "card_holder_name": distributor.card_holder_name or "",
                "card_bank_name": distributor.card_bank_name or "",
                "sheba_number": distributor.sheba_number or "",
            }

        data["success"] = True
        return Response(data)

    @action(detail=False, methods=["get"])
    def picks(self, request):
        """محصولاتی که مشتری در ۵ خریدِ آخر بیش از ۲ بار خریده است (برای سایت مادر)."""

        customer = getattr(request.user, "customer_profile", None)
        if customer is None:
            return Response({}, status=status.HTTP_200_OK)

        user_role = getattr(request.user, "role", "")
        if user_role != "CUSTOMER":
            return Response([], status=status.HTTP_200_OK)

        from collections import Counter
        from apps.orders.models import Order

        last_orders = list(
            Order.objects.filter(customer=customer)
            .order_by("-created_at")[:5]
            .prefetch_related("items__product")
        )

        order_count = Counter()
        total_qty = Counter()
        product_info = {}
        for order in last_orders:
            seen = set()
            for item in order.items.all():
                pid = item.product_id
                order_count[pid] += 1
                total_qty[pid] += item.quantity or 0
                if pid in seen:
                    continue
                seen.add(pid)
                if pid not in product_info:
                    product_info[pid] = {
                        "id": item.product_id,
                        "name": item.product.name,
                        "image": item.product.image,
                    }

        picks = []
        for pid, cnt in order_count.items():
            if cnt <= 2:
                continue
            info = product_info.get(pid) or {}
            picks.append({
                "id": pid,
                "name": info.get("name") or f"product-{pid}",
                "image": info.get("image") or None,
                "orders_count": cnt,
                "quantity": total_qty.get(pid, 0),
            })

        picks.sort(key=lambda x: (-x["orders_count"], -x["quantity"]))
        return Response(picks)

    def perform_create(self, serializer):


        user = self.request.user



        if user.role == "DISTRIBUTOR":


            customer = serializer.save(

                distributor=user.distributor_profile

            )


        else:


            customer = serializer.save()



        AuditService.log(

            user=user,

            action="CREATE",

            model_name="Customer",

            object_id=customer.id,

            description=f"Customer {customer.customer_code} created"

        )




    def perform_update(self, serializer):


        customer = serializer.save()



        AuditService.log(

            user=self.request.user,

            action="UPDATE",

            model_name="Customer",

            object_id=customer.id,

            description=f"Customer {customer.customer_code} updated"

        )




    def perform_destroy(self, instance):


        code = instance.customer_code

        pk = instance.id



        instance.soft_delete()



        AuditService.log(

            user=self.request.user,

            action="DELETE",

            model_name="Customer",

            object_id=pk,

            description=f"Customer {code} deleted"

        )




    def destroy(self, request, *args, **kwargs):


        instance = self.get_object()



        self.perform_destroy(

            instance

        )



        return Response(

            {

                "success": True,

                "message": "Customer deleted successfully."

            },

            status=status.HTTP_200_OK

        )

    @action(detail=True, methods=["post"])
    def delete_forever(self, request, pk=None):

        customer = self.get_object()

        code = customer.customer_code
        customer_id = customer.id

        # Ù‚Ø¨Ù„ Ø§Ø² Ø­Ø°ÙØŒ Ø¨Ú©â€ŒØ¢Ù¾ Ú©Ø§Ù…Ù„ (Ø§Ø·Ù„Ø§Ø¹Ø§Øª + Ú©Ù„ ØªØ§Ø±ÛŒØ®Ú†Ù‡) Ø°Ø®ÛŒØ±Ù‡ Ù…ÛŒâ€ŒØ´ÙˆØ¯
        from .services import archive_customer_backup
        archive_customer_backup(customer, actor=request.user)

        AuditService.log(
            user=request.user,
            action="DELETE",
            model_name="Customer",
            object_id=customer_id,
            description=f"Customer {code} permanently deleted"
        )

        # Ø­Ø°Ù Ø§Ú©Ø§Ù†Øª Ú©Ø§Ø±Ø¨Ø±ØŒ Ù…Ø´ØªØ±ÛŒ Ùˆ Ù‡Ù…Ù‡ Ø³ÙˆØ§Ø¨Ù‚ Ù…Ø±ØªØ¨Ø· (Ø³ÙØ§Ø±Ø´ØŒ Ù¾Ø±Ø¯Ø§Ø®ØªØŒ
        # Ø¨Ø§Ø²Ú¯Ø´ØªØŒ Ù‚ÛŒÙ…Øªâ€ŒÙ‡Ø§ØŒ ÛŒØ§Ø¯Ø¯Ø§Ø´Øªâ€ŒÙ‡Ø§ Ùˆ ØªÛŒÚ©Øªâ€ŒÙ‡Ø§) Ø¨Ù‡â€ŒØµÙˆØ±Øª Ø¢Ø¨Ø´Ø§Ø±ÛŒ.
        customer.user.delete()

        return Response(
            {
                "success": True,
                "message": "Customer removed permanently."
            },
            status=status.HTTP_200_OK
        )


class PublicRegistrationPagination(PageNumberPagination):
    page_size = 200
    page_size_query_param = "page_size"
    max_page_size = 500


class PublicRegistrationViewSet(viewsets.ModelViewSet):
    """ثبت‌نام عمومی مشتری + بررسی/تایید توسط ادمین یا منشی."""

    serializer_class = PublicRegistrationSerializer
    pagination_class = PublicRegistrationPagination
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ["status"]
    search_fields = [
        "first_name",
        "last_name",
        "phone",
        "national_id",
        "shop_name",
        "postal_code",
    ]
    ordering_fields = ["created_at", "status"]
    ordering = ["-created_at"]

    def get_permissions(self):
        if self.action == "create":
            return [AllowAny()]
        return [IsAdminOrSecretary()]

    def get_queryset(self):
        return PublicRegistration.objects.select_related("approved_customer")

    def create(self, request, *args, **kwargs):
        data = request.data or {}

        first_name = str(data.get("first_name") or "").strip()
        last_name = str(data.get("last_name") or "").strip()
        phone = normalize_phone(data.get("phone"))
        national_id = str(data.get("national_id") or "").strip()

        if not first_name or not last_name or not phone:
            return Response(
                {"error": "نام، نام خانوادگی و شماره موبایل الزامی است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not re.fullmatch(r"09\d{9}", phone):
            return Response(
                {"error": "شماره موبایل معتبر نیست؛ باید با 09 شروع شود و 11 رقم باشد."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not re.fullmatch(r"\d{10}", national_id):
            return Response(
                {"error": "کد ملی باید ۱۰ رقم باشد."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not PhoneOTP.objects.filter(phone=phone, is_verified=True).exists():
            return Response(
                {"error": "شماره موبایل تایید نشده است؛ ابتدا کد تایید را دریافت و وارد کنید."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (
            Customer.objects.filter(phone=phone).exists()
            or PublicRegistration.objects.filter(
                phone=phone,
                status=PublicRegistration.Status.PENDING,
            ).exists()
        ):
            return Response(
                {"error": "برای این شماره قبلاً درخواست ثبت‌نام ثبت شده است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(phone=phone).exists():
            return Response(
                {"error": "این شماره موبایل قبلاً در سیستم ثبت شده است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(national_code=national_id).exists():
            return Response(
                {"error": "این کد ملی قبلاً در سیستم ثبت شده است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        registration = PublicRegistration.objects.create(
            first_name=first_name,
            last_name=last_name,
            phone=phone,
            national_id=national_id,
            shop_name=str(data.get("shop_name") or "").strip(),
            postal_code=str(data.get("postal_code") or "").strip(),
            state=str(data.get("state") or "").strip(),
            city=str(data.get("city") or "").strip(),
            address=str(data.get("address") or "").strip(),
            referral_code=str(data.get("referral_code") or "").strip(),
            is_phone_verified=True,
        )

        return Response(
            {
                "success": True,
                "message": "درخواست ثبت‌نام شما ثبت شد و پس از بررسی منشی با شما تماس گرفته می‌شود.",
                "registration": self.get_serializer(registration).data,
            },
            status=status.HTTP_201_CREATED,
        )

    def _apply_prices(self, customer, prices):
        # قیمت‌های قبلی را حفظ میکنیم؛ منشی ممکن است فقط قیمت یک محصول یا فقط
        # قیمت تخفیفی را در مرحله تایید ویرایش کند.
        old_price_list = dict(customer.price_list or {})
        old_discount_list = dict(customer.discount_list or {})
        price_list = dict(old_price_list)
        discount_list = dict(old_discount_list)

        for row in prices or []:
            if not isinstance(row, dict):
                continue
            try:
                product_id = int(row.get("product"))
            except (TypeError, ValueError):
                continue

            product = Product.objects.filter(pk=product_id).first()
            if product is None:
                continue

            def _number(value):
                try:
                    number = int(float(str(value).replace(",", "").strip()))
                except (TypeError, ValueError):
                    return None
                return number if number > 0 else None

            price = _number(row.get("price"))
            discount = _number(row.get("discount_price"))

            if price is not None:
                price_list[product.name] = price
            if discount is not None:
                discount_list[product.name] = discount

        if price_list or discount_list:
            customer.price_list = price_list
            customer.discount_list = discount_list
            customer.save(update_fields=["price_list", "discount_list"])

            from .services import sync_customer_product_prices
            sync_customer_product_prices(
                customer,
                old_price_list=old_price_list,
                old_discount_list=old_discount_list,
            )

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def approve(self, request, pk=None):
        registration = self.get_object()

        if registration.status != PublicRegistration.Status.PENDING:
            return Response(
                {"error": "این درخواست قبلاً بررسی شده است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = request.data or {}
        username = str(data.get("username") or "").strip()
        password = str(data.get("password") or "").strip()

        if len(username) < 3 or len(password) < 6:
            return Response(
                {"error": "نام کاربری حداقل ۳ و رمز عبور حداقل ۶ کاراکتر باشد."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(username=username).exists():
            return Response(
                {"error": "این نام کاربری قبلاً استفاده شده است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(phone=registration.phone).exists():
            return Response(
                {"error": "این شماره موبایل قبلاً حساب دارد."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if Customer.objects.filter(phone=registration.phone).exists():
            return Response(
                {"error": "برای این شماره موبایل قبلاً پرونده مشتری ساخته شده است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (
            registration.national_id
            and User.objects.filter(national_code=registration.national_id).exists()
        ):
            return Response(
                {"error": "این کد ملی قبلاً در سیستم ثبت شده است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # منشی می‌تواند اطلاعات درخواست را قبل از تایید ویرایش کند.
        for field in [
            "first_name", "last_name", "national_id", "shop_name",
            "postal_code", "state", "city", "address",
        ]:
            if field in data and data[field] is not None:
                setattr(registration, field, str(data[field]).strip())

        customer_data = {
            "username": username,
            "password": password,
            "phone": registration.phone,
            "first_name": registration.first_name,
            "last_name": registration.last_name,
            "national_id": registration.national_id or None,
            "shop_name": registration.shop_name,
            "postal_code": registration.postal_code,
            "state": registration.state,
            "city": registration.city,
            "address": registration.address,
        }

        distributor_id = data.get("distributor")
        if distributor_id:
            customer_data["distributor"] = distributor_id

        serializer = CustomerSerializer(
            data=customer_data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        customer = serializer.save()

        # نام و کد ملی روی حساب کاربری هم ذخیره شود (CustomerSerializer این فیلدها را ندارد)
        user = customer.user
        user.first_name = registration.first_name
        user.last_name = registration.last_name
        if registration.national_id:
            user.national_code = registration.national_id
        user.save(update_fields=["first_name", "last_name", "national_code"])

        self._apply_prices(customer, data.get("prices"))

        registration.status = PublicRegistration.Status.APPROVED
        registration.note = str(data.get("note") or registration.note or "").strip()
        registration.approved_customer = customer
        registration.save(
            update_fields=["status", "note", "approved_customer", "updated_at"]
        )

        AuditService.log(
            user=request.user,
            action="CREATE",
            model_name="Customer",
            object_id=customer.id,
            description=f"Public registration {registration.id} approved by {request.user.username}",
        )

        return Response(
            {
                "success": True,
                "message": "مشتری با موفقیت ایجاد شد.",
                "customer_id": customer.id,
                "registration": self.get_serializer(registration).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        registration = self.get_object()

        if registration.status != PublicRegistration.Status.PENDING:
            return Response(
                {"error": "این درخواست قبلاً بررسی شده است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        registration.status = PublicRegistration.Status.REJECTED
        registration.note = str((request.data or {}).get("note") or "").strip()
        registration.save(update_fields=["status", "note", "updated_at"])

        return Response(
            {
                "success": True,
                "message": "درخواست ثبت‌نام رد شد.",
                "registration": self.get_serializer(registration).data,
            },
            status=status.HTTP_200_OK,
        )


class BackupPagination(PageNumberPagination):
    page_size = 15
    page_size_query_param = 'page_size'
    max_page_size = 100


class CustomerBackupViewSet(viewsets.ReadOnlyModelViewSet):

    serializer_class = CustomerBackupSerializer

    permission_classes = [IsAdminOrSecretary]

    pagination_class = BackupPagination

    def get_queryset(self):
        queryset = CustomerBackup.objects.all()
        search = (self.request.query_params.get("search") or "").strip()
        if search:
            queryset = queryset.filter(
                Q(company_name__icontains=search)
                | Q(full_name__icontains=search)
                | Q(shop_name__icontains=search)
                | Q(phone__icontains=search)
                | Q(username__icontains=search)
                | Q(customer_code__icontains=search)
            )
        return queryset

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()

        if instance.original_customer_id:
            current = Customer.objects.filter(
                id=instance.original_customer_id
            ).first()
            if current is not None:
                from .services import _fill_backup
                instance = _fill_backup(instance, current)

        serializer = self.get_serializer(instance)
        data = serializer.data
        data["snapshot"] = instance.snapshot or {}
        return Response(data)
