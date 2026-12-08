from django.conf import settings
from django.db import models
from apps.customers.models import Customer
from apps.orders.models import Order, OrderItem
from apps.products.models import Product


class ReturnRequest(models.Model):
    STATUS_CHOICES = [
        ('PENDING', 'در انتظار بررسی'),
        ('APPROVED', 'تایید شده'),
        ('REJECTED', 'رد شده'),
        ('COMPLETED', 'تکمیل شده'),
        ('CANCELLED', 'لغو شده'),
    ]
    
    REASON_CHOICES = [
        ('DEFECTIVE', 'محصول معیوب است'),
        ('WRONG', 'محصول اشتباه ارسال شده'),
        ('DAMAGED', 'آسیب دیده در حمل و نقل'),
        ('EXPIRED', 'تاریخ انقضا گذشته'),
        ('OTHER', 'سایر موارد'),
    ]
    
    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        related_name='return_requests'
    )
    
    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name='return_requests'
    )
    
    order_item = models.ForeignKey(
        OrderItem,
        on_delete=models.CASCADE,
        related_name='return_requests',
        null=True,
        blank=True
    )
    
    product_name = models.CharField(max_length=255)
    quantity = models.PositiveIntegerField(default=1)
    
    reason = models.CharField(max_length=20, choices=REASON_CHOICES)
    description = models.TextField(blank=True, null=True)
    
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    
    image = models.ImageField(upload_to='returns/', blank=True, null=True)

    # نتیجه بررسی منشی
    review_note = models.TextField(blank=True, default='')
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name='reviewed_return_requests',
        null=True,
        blank=True,
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    def __str__(self):
        return f"Return #{self.id} - {self.customer.company_name}"


class ReturnRequestItem(models.Model):
    """هر ردیف مرجوعی: کاربر واحد را انتخاب می‌کند، بعد محصول و بعد تعداد."""

    UNIT_CHOICES = [
        ('package', 'بسته'),
        ('carton', 'کارتن'),
    ]

    return_request = models.ForeignKey(
        ReturnRequest,
        on_delete=models.CASCADE,
        related_name='items'
    )

    product = models.ForeignKey(
        Product,
        on_delete=models.SET_NULL,
        related_name='return_items',
        null=True,
        blank=True
    )

    # اسنپ‌شات نام محصول تا با حذف محصول، سابقه از بین نرود
    product_name = models.CharField(max_length=255, blank=True, default='')

    unit = models.CharField(max_length=20, choices=UNIT_CHOICES, default='package')
    quantity = models.PositiveIntegerField(default=1)

    # کالای جایگزین که منشی پس از تایید برای مشتری ارسال می‌کند
    replacement_product = models.ForeignKey(
        Product,
        on_delete=models.SET_NULL,
        related_name='replacement_return_items',
        null=True,
        blank=True
    )
    replacement_unit = models.CharField(
        max_length=20,
        choices=UNIT_CHOICES,
        default='package',
        blank=True
    )
    replacement_quantity = models.PositiveIntegerField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.product_name or self.product_id} × {self.quantity} ({self.unit})"