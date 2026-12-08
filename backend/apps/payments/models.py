from django.db import models

from apps.orders.models import Order



class Payment(models.Model):


    class Method(models.TextChoices):

        CASH = "CASH", "Cash"

        CARD = "CARD", "Card To Card"

        ONLINE = "ONLINE", "Online"

        BALANCE = "BALANCE", "Account Balance"

        CHECK = "CHECK", "Check"



    class Status(models.TextChoices):

        PENDING = "PENDING", "Pending"

        SUCCESS = "SUCCESS", "Success"

        FAILED = "FAILED", "Failed"



    order = models.ForeignKey(

        Order,

        on_delete=models.CASCADE,

        related_name="payments"

    )



    amount = models.DecimalField(

        max_digits=12,

        decimal_places=0

    )



    method = models.CharField(

        max_length=20,

        choices=Method.choices

    )



    status = models.CharField(

        max_length=20,

        choices=Status.choices,

        default=Status.PENDING

    )



    finance_processed = models.BooleanField(

        default=False

    )



    reference_number = models.CharField(

        max_length=100,

        blank=True

    )



    receipt = models.FileField(

        upload_to="receipts/",

        null=True,

        blank=True

    )



    created_at = models.DateTimeField(

        auto_now_add=True

    )



    class Meta:

        db_table = "payments"



    def __str__(self):

        return f"Payment {self.id}"



class PaymentReceipt(models.Model):
    """تصاویر/فایل‌های رسید پرداخت (چند فایل برای هر پرداخت)."""

    payment = models.ForeignKey(

        Payment,

        on_delete=models.CASCADE,

        related_name="receipts"

    )

    file = models.FileField(

        upload_to="receipts/"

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

        db_table = "payment_receipts"

        ordering = ["id"]

    def __str__(self):

        return self.original_name or self.file.name