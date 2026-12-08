from django.db import models
from django.conf import settings


class Distributor(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="distributor_profile"
    )

    distributor_code = models.CharField(
        max_length=20,
        unique=True
    )

    full_name = models.CharField(
        max_length=150
    )

    phone = models.CharField(
        max_length=11,
        unique=True
    )

    # ================ فیلد جدید ================
    city = models.CharField(
        max_length=100,
        default="تهران"
    )
    # ============================================

    address = models.TextField(
        blank=True
    )

    # شماره کارتی که مشتریان این پخشکننده هنگام تسویه حساب میبینند
    card_number = models.CharField(
        max_length=34,
        blank=True,
        default=""
    )

    card_holder_name = models.CharField(
        max_length=150,
        blank=True,
        default=""
    )

    card_bank_name = models.CharField(
        max_length=150,
        blank=True,
        default=""
    )

    sheba_number = models.CharField(
        max_length=34,
        blank=True,
        default=""
    )

    commission_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=0
    )

    is_active = models.BooleanField(
        default=True
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    updated_at = models.DateTimeField(
        auto_now=True
    )

    class Meta:
        db_table = "distributors"
        ordering = ["full_name"]

    def __str__(self):
        return self.full_name

    def save(self, *args, **kwargs):
        if not self.distributor_code:
            import random
            import string
            self.distributor_code = 'DIS-' + ''.join(
                random.choices(string.digits, k=8)
            )
        super().save(*args, **kwargs)


class DistributorPurchase(models.Model):
    """خرید پخش‌کننده از شرکت (ثبت سفارش در پنل پخش‌کننده)."""

    class Status(models.TextChoices):
        PENDING = "PENDING", "در انتظار تایید"
        CONFIRMED = "CONFIRMED", "تایید شده"
        REJECTED = "REJECTED", "رد شده"
        CANCELLED = "CANCELLED", "لغو شده"

    distributor = models.ForeignKey(
        Distributor,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="purchases"
    )

    distributor_name = models.CharField(
        max_length=150,
        blank=True,
        default="",
        help_text="نام پخش‌کننده در زمان ثبت خرید (برای حفظ سابقه پس از حذف)"
    )

    items = models.JSONField(
        default=list,
        help_text="لیست اقلام: [{product_id, product_name, unit, quantity, price, total}]"
    )

    subtotal = models.DecimalField(
        max_digits=12,
        decimal_places=0,
        default=0,
        verbose_name="هزینه خرید"
    )

    shipping_cost = models.DecimalField(
        max_digits=12,
        decimal_places=0,
        default=0,
        verbose_name="هزینه ارسال"
    )

    payment_method = models.CharField(
        max_length=20,
        default="CASH",
        choices=[
            ("CASH", "نقدی"),
            ("CARD", "کارت به کارت"),
            ("CHECK", "چکی"),
            ("BALANCE", "مانده حساب"),
        ],
        verbose_name="روش پرداخت"
    )

    total_amount = models.DecimalField(
        max_digits=12,
        decimal_places=0,
        default=0
    )

    paid_amount = models.DecimalField(
        max_digits=12,
        decimal_places=0,
        default=0,
        verbose_name="مبلغ تسویه شده"
    )

    is_settled = models.BooleanField(
        default=False,
        verbose_name="تسویه شده"
    )

    settled_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="زمان تسویه"
    )

    settlement_note = models.TextField(
        blank=True,
        default="",
        verbose_name="یادداشت تسویه"
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING
    )

    review_note = models.TextField(
        blank=True,
        default="",
        verbose_name="دلیل رد/یادداشت بررسی"
    )

    reviewed_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="زمان بررسی"
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    updated_at = models.DateTimeField(
        auto_now=True
    )

    class Meta:
        db_table = "distributor_purchases"
        ordering = ["-created_at"]

    def __str__(self):
        return f"خرید #{self.id} - {self.distributor_name or (self.distributor.full_name if self.distributor else '(حذف شده)')}"

    @property
    def remaining_amount(self):
        try:
            return max(int(self.total_amount or 0) - int(self.paid_amount or 0), 0)
        except (TypeError, ValueError):
            return 0


class DistributorPurchaseReceipt(models.Model):
    """رسیدهای پرداخت خرید پخش‌کننده از شرکت."""

    purchase = models.ForeignKey(
        DistributorPurchase,
        on_delete=models.CASCADE,
        related_name="receipts"
    )

    file = models.FileField(
        upload_to="distributor_purchase_receipts/"
    )

    original_name = models.CharField(
        max_length=255,
        blank=True,
        default=""
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    class Meta:
        db_table = "distributor_purchase_receipts"
        ordering = ["id"]

    def __str__(self):
        return self.original_name or self.file.name