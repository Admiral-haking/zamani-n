from rest_framework import viewsets
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from django.db.models import Count, Sum
from django.utils import timezone
from datetime import timedelta
import re

from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.filters import SearchFilter, OrderingFilter

from apps.products.models import Product, Category, ProductDiscount
from apps.products.serializers import (
    ProductSerializer,
    CategorySerializer,
    ProductDiscountSerializer,
)
from apps.products.permissions import IsAdminOrSecretary


class CategoryViewSet(viewsets.ModelViewSet):

    queryset = Category.objects.all()

    serializer_class = CategorySerializer

    permission_classes = [
        IsAuthenticated,
        IsAdminOrSecretary
    ]

    filter_backends = [
        DjangoFilterBackend,
        SearchFilter,
        OrderingFilter,
    ]

    search_fields = [
        "name",
    ]

    ordering_fields = [
        "name",
        "created_at",
    ]

    ordering = [
        "name",
    ]


class ProductViewSet(viewsets.ModelViewSet):

    queryset = Product.objects.select_related("category").filter(is_active=True)

    serializer_class = ProductSerializer

    # همه محصولات در یک پاسخ (بدون پیجینگ) برای فیلترها و dropdown ها
    pagination_class = None

    def get_permissions(self):
        # مشتریان و پخش‌کنندگان هم برای سفارش/مرجوعی به فهرست محصولات نیاز دارند.
        # تغییر محصولات همچنان مخصوص ادمین/منشی است.
        if self.action in ("list", "retrieve"):
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsAdminOrSecretary()]

    filter_backends = [
        DjangoFilterBackend,
        SearchFilter,
        OrderingFilter,
    ]

    filterset_fields = [
        "category",
        "is_active",
    ]

    search_fields = [
        "name",
        "code",
    ]

    ordering_fields = [
        "name",
        "base_price",
        "weight",
    ]

    ordering = [
        "name",
    ]


# ========================================
# API پرفروش‌ترین محصولات (فقط برای کاربران لاگین‌کرده)
# ========================================
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_best_sellers(request):
    """
    دریافت داده‌های بخش‌های «پرفروش‌ترین محصولات»:
    - پیشنهاد شگفت‌انگیز: فعلاً غیرفعال (پیام «پیشنهادی ندارید» در فرانت نمایش داده می‌شود)
    - تخفیف‌ها: کوپن‌های تخفیف اختصاصیِ همین مشتری که فعال/استفاده‌نشده هستند
    - انتخاب همیشگی: تا ۳ محصولی که همین مشتری در ۲ هفته اخیر بیشترین تعداد خرید را داشته
    """

    user = request.user
    # 1. پیشنهاد شگفت‌انگیز: طبق خواست فعلی، پیشنهاد ثابتی نداریم
    featured_data = []

    # 2. تخفیف‌ها: فقط کوپن‌های اختصاصی مشتری فعلی
    discounted_data = []
    if user.role == 'CUSTOMER':
        from apps.customers.models import Customer
        from django.db.models import Q
        today = timezone.localdate()
        customer = Customer.objects.filter(user=user).first()
        if customer:
            c_filter = Q(customer=customer)
            if customer.national_id:
                c_filter |= Q(customer_national_id=customer.national_id)
            # کوپن‌های اختصاصی (عمومی/همگانی نمایش داده نمی‌شوند)
            personal_qs = ProductDiscount.objects.select_related(
                'created_by', 'customer', 'customer__user'
            ).filter(c_filter).exclude(
                customer__isnull=True, customer_national_id=''
            ).filter(is_used=False).filter(
                Q(start_date__isnull=True) | Q(start_date__lte=today)
            ).filter(
                Q(end_date__isnull=True) | Q(end_date__gte=today)
            ).order_by('-created_at', '-id')
            discounted_data = ProductDiscountSerializer(personal_qs, many=True).data

    # 3. انتخاب همیشگی شما: ۳ محصولِ پرفروشِ همین مشتری در ۲ هفته اخیر
    two_weeks_ago = timezone.now() - timedelta(days=14)
    popular_data = []
    if user.role == 'CUSTOMER':
        from apps.customers.models import Customer
        customer = Customer.objects.filter(user=user).first()
        if customer:
            popular_qs = Product.objects.filter(
                order_items__order__customer=customer,
                order_items__order__created_at__gte=two_weeks_ago,
                is_active=True,
            ).annotate(
                my_order_count=Count('order_items__order', distinct=True),
                my_quantity=Sum('order_items__quantity'),
            ).order_by('-my_quantity', '-my_order_count')[:3]
            popular_data = ProductSerializer(popular_qs, many=True).data

    return Response({
        'featured': featured_data,
        'discounted': discounted_data,
        'popular': popular_data,
    })


class ProductDiscountViewSet(viewsets.ModelViewSet):
    """مدیریت تخفیف‌های محصول و کوپن‌های مشتری توسط منشی/مدیر/پخش‌کننده"""

    queryset = ProductDiscount.objects.select_related(
        "created_by", "customer", "customer__user"
    ).order_by("-created_at", "-id")

    serializer_class = ProductDiscountSerializer

    permission_classes = [
        IsAuthenticated
    ]

    # «code» عمداً در filterset نیست تا جستجوی کد تخفیف حساس به حروف نباشد؛
    # فیلتر اختصاصیِ iexact در get_queryset اعمال می‌شود.
    filterset_fields = ["product_name", "customer_national_id", "discount_type"]

    def get_permissions(self):
        if not self.request.user.is_authenticated:
            return [IsAuthenticated()]
        if self.action in ["create", "update", "partial_update", "destroy"]:
            if self.request.user.role == "DISTRIBUTOR":
                return [IsAuthenticated()]
            return [IsAdminOrSecretary()]
        return [IsAuthenticated()]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        from django.db.models import Q
        from django.utils import timezone

        # اگر کاربر مشتری باشد، فقط کوپن‌های خودش یا عمومی را می‌بیند
        if user.role == "CUSTOMER":
            from apps.customers.models import Customer
            customer = Customer.objects.filter(user=user).first()
            if customer:
                c_filter = Q(customer=customer)
                if customer.national_id:
                    c_filter |= Q(customer_national_id=customer.national_id)
                c_filter |= Q(customer__isnull=True, customer_national_id="")
                queryset = queryset.filter(c_filter)
            else:
                queryset = queryset.filter(customer__isnull=True, customer_national_id="")

        # اگر پخش‌کننده باشد، تخفیف‌های ساخته شده توسط خودش یا برای مشتریانش
        elif user.role == "DISTRIBUTOR":
            from apps.distributors.models import Distributor
            dist = Distributor.objects.filter(user=user).first()
            if dist:
                queryset = queryset.filter(
                    Q(created_by=user) | Q(customer__distributor=dist)
                )

        # جستجو بر اساس کد (بدون حساسیت به حروف کوچک/بزرگ و با نرمال‌سازی
        # ارقام فارسی/عربی تا کپی‌شده از هر جای سایت پذیرفته شود)
        code = self.request.query_params.get("code")
        if code:
            from apps.products.utils import normalize_digits

            c_code = normalize_digits(str(code)).strip()
            # حذف نویسه‌های نامرئی/کنترلی که هنگام کپی اضافه می‌شوند
            c_code = re.sub(r"[\u200b-\u200f\u202a-\u202e\ufeff\u00ad]", "", c_code)
            if c_code:
                queryset = queryset.filter(code__iexact=c_code)

        # جستجوی عمومی
        search = self.request.query_params.get("search")
        if search:
            s = search.strip()
            queryset = queryset.filter(
                Q(code__icontains=s) |
                Q(customer_name__icontains=s) |
                Q(customer_national_id__icontains=s) |
                Q(product_name__icontains=s)
            )

        # فقط کوپن‌های اختصاصی همین مشتری (بدون کوپن همگانی)
        personal = self.request.query_params.get("personal")
        if personal and personal.lower() in ("1", "true", "yes"):
            queryset = queryset.exclude(customer__isnull=True, customer_national_id="")

        active = self.request.query_params.get("active")
        if active and active.lower() == "true":
            today = timezone.localdate()
            queryset = queryset.filter(
                Q(start_date__isnull=True) | Q(start_date__lte=today)
            ).filter(
                Q(end_date__isnull=True) | Q(end_date__gte=today)
            ).filter(is_used=False)

        return queryset

    def perform_destroy(self, instance):
        if instance.discount_type == "PRODUCT" and instance.product_name:
            from apps.products.serializers.discount_serializer import (
                reset_product_discount,
            )

            reset_product_discount(instance.product_name, exclude_id=instance.id)
        instance.delete()