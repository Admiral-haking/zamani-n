from django.db.models import Sum

from apps.customers.models import Customer
from apps.orders.models import Order
from apps.orders.rules import SALES_STATUSES


class DistributorService:


    @staticmethod
    def get_customers(distributor):

        return Customer.objects.filter(
            distributor=distributor
        )


    @staticmethod
    def get_orders(distributor):

        return Order.objects.filter(
            customer__distributor=distributor
        )


    @staticmethod
    def customer_count(distributor):

        return DistributorService.get_customers(
            distributor
        ).count()



    @staticmethod
    def order_count(distributor):

        return DistributorService.get_orders(
            distributor
        ).count()



    @staticmethod
    def total_sales(distributor):

        result = (
            DistributorService
            .get_orders(distributor)
            .filter(
                status__in=SALES_STATUSES,
                debt_recorded=True,
                finance_reversed=False,
            )
            .aggregate(
                total=Sum("total_price")
            )
        )

        return result["total"] or 0