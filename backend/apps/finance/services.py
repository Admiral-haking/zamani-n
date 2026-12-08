from decimal import Decimal

from django.db import transaction

from apps.customers.models import Customer


from .models import Transaction




class FinanceService:
    """
    Central service for customer financial operations.
    """



    @staticmethod
    @transaction.atomic
    def add_debt(
        customer: Customer,
        amount,
        description="",
        order=None,
    ):

        """
        Increase customer debt after purchase.
        """



        # قفل ردیف مشتری تا آپدیت‌های همزمان گم نشوند و مانده منفی ذخیره نشود
        locked = Customer.objects.select_for_update().get(pk=customer.pk)
        locked.account_balance = max(
            Decimal(str(locked.account_balance or 0)) + Decimal(str(amount)),
            Decimal("0"),
        )
        locked.save(update_fields=["account_balance"])
        customer.refresh_from_db(fields=["account_balance"])



        Transaction.objects.create(


            user=customer.user,


            customer=customer,


            amount=amount,


            transaction_type=Transaction.Type.ORDER_DEBT,


            description=description,


            order=order,


        )



        return customer



    @staticmethod
    @transaction.atomic
    def reduce_debt(
        customer: Customer,
        amount,
        description="",
        order=None,
    ):
        """کاهش بدهی مشتری بدون ثبت درآمد نقدی (بازگشت/تخفیف)."""

        locked = Customer.objects.select_for_update().get(pk=customer.pk)
        balance = Decimal(str(locked.account_balance or 0))
        reduction = min(Decimal(str(amount)), max(balance, Decimal("0")))
        if reduction <= 0:
            return customer
        locked.account_balance = balance - reduction
        locked.save(update_fields=["account_balance"])
        customer.refresh_from_db(fields=["account_balance"])

        Transaction.objects.create(
            user=customer.user,
            customer=customer,
            amount=reduction,
            transaction_type=Transaction.Type.RETURN,
            description=description,
            order=order,
        )
        return customer

    @staticmethod
    @transaction.atomic
    def adjust_debt(
        customer: Customer,
        delta,
        description="",
        order=None,
    ):
        """اصلاح بدهی با علامت مثبت/منفی؛ کاهش به‌صورت RETURN ثبت می‌شود."""

        delta = Decimal(str(delta))
        if delta > 0:
            return FinanceService.add_debt(customer, delta, description, order=order)
        if delta < 0:
            return FinanceService.reduce_debt(customer, -delta, description, order=order)
        return customer

    @staticmethod
    @transaction.atomic
    def add_payment(
        customer: Customer,
        amount,
        description="",
        payment=None
    ):

        """
        Register customer payment.
        """



        # پرداخت اضافه نباید به صورت بدهی منفی (اعتبار) ذخیره شود؛ مانده صفر می‌شود
        locked = Customer.objects.select_for_update().get(pk=customer.pk)
        locked.account_balance = max(
            Decimal(str(locked.account_balance or 0)) - Decimal(str(amount)),
            Decimal("0"),
        )
        locked.save(update_fields=["account_balance"])
        customer.refresh_from_db(fields=["account_balance"])



        Transaction.objects.create(


            user=customer.user,


            customer=customer,


            amount=amount,


            transaction_type=Transaction.Type.PAYMENT,


            description=description,


            payment=payment


        )



        return customer



    @staticmethod
    def get_balance(customer: Customer):
        return customer.account_balance