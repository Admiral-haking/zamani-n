from django.db import models

from apps.accounts.models import User
from apps.customers.models import Customer
from apps.common.models import BaseModel



class Transaction(BaseModel):


    class Type(models.TextChoices):

        ORDER_DEBT = "ORDER_DEBT", "Order Debt"

        PAYMENT = "PAYMENT", "Payment"

        RETURN = "RETURN", "Return"

        ADJUSTMENT = "ADJUSTMENT", "Adjustment"



    user = models.ForeignKey(

        User,

        on_delete=models.CASCADE,

        related_name="transactions"

    )



    customer = models.ForeignKey(

        Customer,

        on_delete=models.CASCADE,

        related_name="transactions",

        null=True,

        blank=True

    )



    amount = models.DecimalField(

        max_digits=12,

        decimal_places=0

    )



    transaction_type = models.CharField(

        max_length=20,

        choices=Type.choices

    )



    description = models.TextField(

        blank=True

    )



    payment = models.ForeignKey(

        "payments.Payment",

        on_delete=models.SET_NULL,

        related_name="transactions",

        null=True,

        blank=True

    )



    order = models.ForeignKey(

        "orders.Order",

        on_delete=models.SET_NULL,

        related_name="transactions",

        null=True,

        blank=True

    )



    class Meta:

        db_table = "transactions"

        ordering = [

            "-created_at"

        ]



    def __str__(self):

        return f"{self.customer.company_name} - {self.amount}"





class Check(BaseModel):


    class Status(models.TextChoices):

        PENDING = "PENDING", "Pending"

        APPROVED = "APPROVED", "Approved"

        REJECTED = "REJECTED", "Rejected"

        PAID = "PAID", "Paid"



    customer = models.ForeignKey(

        Customer,

        on_delete=models.CASCADE,

        related_name="checks"

    )



    order = models.ForeignKey(

        "orders.Order",

        on_delete=models.SET_NULL,

        related_name="checks",

        null=True,

        blank=True

    )



    payment = models.ForeignKey(

        "payments.Payment",

        on_delete=models.SET_NULL,

        related_name="checks",

        null=True,

        blank=True

    )



    check_number = models.CharField(

        max_length=100,

        blank=True,

        default=""

    )



    bank_name = models.CharField(

        max_length=100,

        blank=True,

        default=""

    )



    amount = models.DecimalField(

        max_digits=12,

        decimal_places=0

    )



    register_date = models.DateField(

        null=True,

        blank=True,

        verbose_name="تاریخ ثبت چک"

    )



    issue_date = models.DateField(

        null=True,

        blank=True

    )



    due_date = models.DateField()



    status = models.CharField(

        max_length=20,

        choices=Status.choices,

        default=Status.PENDING

    )



    registered_by = models.CharField(

        max_length=20,

        choices=User.Role.choices,

        default=User.Role.SECRETARY,

        verbose_name="ثبت\u200cکننده"

    )



    image = models.ImageField(

        upload_to="checks/",

        null=True,

        blank=True

    )



    class Meta:

        db_table = "checks"

        ordering = [

            "-created_at"

        ]



    def __str__(self):

        return self.check_number or f"Check#{self.pk}"
