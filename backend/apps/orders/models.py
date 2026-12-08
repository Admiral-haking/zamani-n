from django.db import models
import uuid  # 👈 برای تولید کد رهگیری

from apps.customers.models import Customer
from apps.products.models import Product


class Order(models.Model):

    STATUS_CHOICES = [
        ("PENDING", "Pending"),
        ("AWAITING_APPROVAL", "Awaiting distributor approval"),
        ("CONFIRMED", "Confirmed"),
        ("PREPARING", "Preparing"),
        ("SHIPPED", "Shipped"),        # 👈 اضافه شد
        ("DELIVERED", "Delivered"),
        ("CANCELLED", "Cancelled"),
        ("REJECTED", "Rejected"),
    ]

    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        related_name="orders"
    )

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="PENDING"
    )

    # ========================================
    # 👇 روش پرداخت انتخاب‌شده در لحظه ثبت سفارش
    # (برای سفارش‌های «مانده حساب» که پرداختی ثبت نمی‌شود هم لازم است)
    # ========================================
    payment_method = models.CharField(
        max_length=20,
        blank=True,
        default="",
        verbose_name="روش پرداخت انتخابی"
    )

    # ========================================
    # 👇 فاکتور «مانده‌حساب» تا تأیید پخش‌کننده بدهی ثبت نمی‌کند؛ این پرچم
    # 👇 تضمین می‌کند بدهی هر فاکتور دقیقاً یک‌بار در حساب مشتری بنشیند
    # ========================================
    debt_recorded = models.BooleanField(
        default=False,
        verbose_name="بدهی این فاکتور در حساب مشتری ثبت شده"
    )

    total_price = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0
    )

    # ========================================
    # 👇 تفکیک فاکتور برای حسابداری
    # subtotal = هزینه خرید کالا
    # shipping_cost = هزینه ارسال
    # total_price = جمع کل (کالا + ارسال)
    # ========================================
    subtotal = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0,
        verbose_name="هزینه خرید"
    )

    shipping_cost = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0,
        verbose_name="هزینه ارسال"
    )

    # ========================================
    # 👇 اطلاعات بررسی فاکتور توسط منشی/پخش‌کننده
    # ========================================
    reviewed_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="زمان بررسی فاکتور"
    )

    review_note = models.TextField(
        blank=True,
        default="",
        verbose_name="یادداشت بررسی فاکتور"
    )

    # ========================================
    # 👇 فیلد جدید: کد رهگیری
    # ========================================
    tracking_code = models.CharField(
        max_length=50,
        unique=True,
        blank=True,
        null=True,
        verbose_name="کد رهگیری"
    )

    is_printed = models.BooleanField(
        default=False,
        verbose_name="چاپ فاکتور"
    )

    # ========================================
    # 👇 جلوگیری از برگشت مالی دوباره پس از لغو
    # ========================================
    finance_reversed = models.BooleanField(
        default=False,
        verbose_name="برگشت مالی انجام شده"
    )

    # ========================================
    # 👇 اطلاعات تخفیف و کوپن
    # ========================================
    discount_code = models.CharField(
        max_length=50,
        blank=True,
        default="",
        verbose_name="کد تخفیف"
    )

    discount_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0,
        verbose_name="مبلغ تخفیف"
    )

    # ========================================
    # 👇 تسویه بخشی از حساب (خرید عمده فروشی)
    # settlement_amount = مبلغی که مشتری در سبد خرید اعلام کرده می‌پردازد
    # settlement_confirmed_amount = مبلغی که منشی/پخش‌کننده پس از بررسی رسید تأیید کرده
    # ========================================
    settlement_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0,
        verbose_name="مبلغ تسویه درخواستی مشتری"
    )

    settlement_confirmed_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0,
        verbose_name="مبلغ تسویه تأییدشده توسط فروشنده"
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    updated_at = models.DateTimeField(
        auto_now=True
    )

    delivered_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="زمان تحویل گرفته شدن توسط مشتری"
    )

    def __str__(self):
        return f"Order #{self.id}"

    # ========================================
    # 👇 تابع تولید کد رهگیری
    # ========================================
    def generate_tracking_code(self):
        """تولید کد رهگیری یکتا"""
        if not self.tracking_code:
            random_part = str(uuid.uuid4())[:6].upper()
            self.tracking_code = f"TRK-{self.id}-{random_part}"
            self.save(update_fields=['tracking_code'])
        return self.tracking_code


class OrderItem(models.Model):
    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name="items"
    )

    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="order_items"
    )

    quantity = models.PositiveIntegerField()

    price = models.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    UNIT_CHOICES = [
        ("package", "بسته"),
        ("carton", "کارتن"),
    ]

    unit = models.CharField(
        max_length=20,
        choices=UNIT_CHOICES,
        default="package",
        verbose_name="واحد خرید"
    )

    def total_price(self):
        return self.quantity * self.price

    def __str__(self):
        return f"{self.product.name}"