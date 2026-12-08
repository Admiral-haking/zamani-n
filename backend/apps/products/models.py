from decimal import Decimal

from django.conf import settings
from django.db import models


class Category(models.Model):

    name = models.CharField(
        max_length=100,
        unique=True
    )

    is_active = models.BooleanField(
        default=True
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    class Meta:
        db_table = "categories"
        ordering = ["name"]

    def __str__(self):
        return self.name


class Product(models.Model):

    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="products",
        null=True,
        blank=True,
    )

    code = models.CharField(
        max_length=20,
        unique=True
    )

    name = models.CharField(
        max_length=200
    )

    weight = models.PositiveIntegerField()

    meat_percent = models.PositiveIntegerField()

    base_price = models.DecimalField(
        max_digits=12,
        decimal_places=0
    )

    # تعداد بسته داخل هر کارتن؛ قیمت هر کارتن = قیمت هر بسته × این عدد
    pack_per_carton = models.PositiveIntegerField(
        default=1,
        verbose_name="تعداد بسته در کارتن"
    )

    image = models.ImageField(
        upload_to="products/",
        blank=True,
        null=True
    )

    is_active = models.BooleanField(
        default=True
    )

    # ========================================
    # 👇 فیلدهای جدید برای پرفروش‌ها
    # ========================================
    is_featured = models.BooleanField(
        default=False,
        verbose_name="ویژه (پیشنهاد شگفت‌انگیز)"
    )

    discount_percent = models.PositiveIntegerField(
        default=0,
        verbose_name="درصد تخفیف",
        help_text="عدد بین 0 تا 100"
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    updated_at = models.DateTimeField(
        auto_now=True
    )

    class Meta:
        db_table = "products"
        ordering = ["name"]

    def can_delete(self):
        return not self.orderitem_set.exists()

    # ========================================
    # 👇 متد محاسبه قیمت با تخفیف
    # ========================================
    def get_discounted_price(self):
        """محاسبه قیمت پس از اعمال تخفیف"""
        if self.discount_percent > 0:
            factor = Decimal('1') - (Decimal(self.discount_percent) / Decimal('100'))
            return self.base_price * factor
        return self.base_price

    def __str__(self):
        return self.name


class ProductDiscount(models.Model):
    """تخفیف محصولی که منشی/پخش‌کننده در پنل مدیریت ثبت می‌کند (کد + درصد + بازه + مشتری)"""

    DISCOUNT_TYPES = [
        ("ALL", "کل خرید"),
        ("PRODUCT", "محصول خاص"),
    ]

    customer = models.ForeignKey(
        "customers.Customer",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="coupons",
        verbose_name="مشتری اختصاصی",
    )

    customer_national_id = models.CharField(
        max_length=20,
        blank=True,
        default="",
        verbose_name="کد ملی مشتری",
    )

    customer_name = models.CharField(
        max_length=150,
        blank=True,
        default="",
        verbose_name="نام مشتری",
    )

    discount_type = models.CharField(
        max_length=20,
        choices=DISCOUNT_TYPES,
        default="ALL",
        verbose_name="نوع تخفیف",
    )

    product_name = models.CharField(
        max_length=200,
        blank=True,
        default="همه محصولات",
        verbose_name="نام محصول",
    )

    percent = models.PositiveIntegerField(
        verbose_name="درصد تخفیف",
        help_text="عدد بین 1 تا 100"
    )

    code = models.CharField(
        max_length=50,
        unique=True,
        verbose_name="کد تخفیف",
    )

    start_date = models.DateField(
        null=True,
        blank=True,
        verbose_name="تاریخ شروع",
    )

    end_date = models.DateField(
        null=True,
        blank=True,
        verbose_name="تاریخ انقضا",
    )

    start_date_shamsi = models.CharField(
        max_length=30,
        blank=True,
        default="",
        verbose_name="تاریخ شروع شمسی",
    )

    end_date_shamsi = models.CharField(
        max_length=30,
        blank=True,
        default="",
        verbose_name="تاریخ انقضا شمسی",
    )

    is_used = models.BooleanField(
        default=False,
        verbose_name="استفاده شده",
    )

    used_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="زمان استفاده",
    )

    # شناسه سفارشی که این کد را مصرف کرده است؛ برای آزادسازی دقیق کد در
    # صورت رد/لغو همان سفارش و جلوگیری از آزاد کردن اشتباهی کدِ سفارش دیگر.
    # عمداً IntegerField است تا وابستگی migrate بین products و orders ایجاد نشود.
    used_order_id = models.PositiveIntegerField(
        null=True,
        blank=True,
        verbose_name="شناسه سفارش استفاده‌کننده",
    )

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="product_discounts",
        verbose_name="ثبت‌کننده",
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
    )

    updated_at = models.DateTimeField(
        auto_now=True,
    )

    class Meta:
        db_table = "products_discount"
        ordering = ["-created_at"]

    def __str__(self):
        target = self.customer_name or self.customer_national_id or "عمومی"
        return f"{self.code} - {self.percent}% ({self.product_name}) [{target}]"