"""همگام‌سازی قیمت‌های ذخیره‌شده در پروفایل مشتری با جدول ProductPrice.

این دستور برای داده‌های قدیمی است که فقط price_list/discount_list در پروفایل
مشتری داشته‌اند و ردیف ProductPrice نداشته‌اند. اجرای مجدد آن بی‌خطر است.
"""

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.customers.models import Customer
from apps.customers.services import sync_customer_product_prices
from apps.pricing.models import ProductPrice


class Command(BaseCommand):
    help = "Sync Customer.price_list/discount_list into ProductPrice rows."

    def add_arguments(self, parser):
        parser.add_argument(
            "--customer",
            type=int,
            help="Only sync one customer id.",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Show what would change without writing.",
        )

    def handle(self, *args, **options):
        customers = Customer.objects.all().order_by("id")
        if options.get("customer"):
            customers = customers.filter(pk=options["customer"])

        dry_run = options.get("dry_run")
        total_before = ProductPrice.objects.count()
        changed = 0

        for customer in customers.iterator():
            before = ProductPrice.objects.filter(customer=customer).count()
            price_keys = len(customer.price_list or {}) if isinstance(customer.price_list, dict) else 0
            discount_keys = (
                len(customer.discount_list or {})
                if isinstance(customer.discount_list, dict)
                else 0
            )

            if dry_run:
                # برای پیش‌نمایش دقیق، همگام‌سازی داخل تراکنش انجام و سپس
                # برگشت داده می‌شود؛ هیچ تغییری روی دیتابیس باقی نمی‌ماند.
                with transaction.atomic():
                    sync_customer_product_prices(customer)
                    after = ProductPrice.objects.filter(customer=customer).count()
                    transaction.set_rollback(True)
            else:
                sync_customer_product_prices(customer)
                after = ProductPrice.objects.filter(customer=customer).count()

            if after != before:
                changed += 1
            self.stdout.write(
                f"customer={customer.id} keys={price_keys}/{discount_keys} "
                f"product_prices={before}->{after}"
            )

        total_after = ProductPrice.objects.count()
        prefix = "[dry-run] " if dry_run else ""
        self.stdout.write(
            self.style.SUCCESS(
                f"{prefix}customers_changed={changed} "
                f"product_prices={total_before}->{total_after}"
            )
        )
