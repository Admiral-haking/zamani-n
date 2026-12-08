"""Rollback-only regression test for customer pricing.

Covers:
- public-registration approval with manually entered prices
- secretary add-customer with prices keyed by old form product names
- ProductPrice synchronization, effective prices, and stale cleanup
- editing a customer without touching prices

Run with DB_ENGINE=sqlite DB_NAME=zamani. The outer transaction is rolled back,
so the active database is never changed.
"""

import os
import sys

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import django
from django.conf import settings
from django.db import transaction

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

settings.ALLOWED_HOSTS = list(settings.ALLOWED_HOSTS) + ["testserver"]

from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.customers.models import Customer, PublicRegistration
from apps.pricing.models import ProductPrice
from apps.pricing.services import (
    get_product_price,
    has_customer_price,
    normalize_product_name,
    product_name_signature,
)
from apps.products.models import Product

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

STATIC_NAMES = [
    "همبرگر ۱۰۰ گرمی ۹۰٪",
    "همبرگر ۱۲۰ گرمی ۹۰٪",
    "همبرگر ۱۲۵ گرمی ۹۰٪",
    "همبرگر ۱۵۰ گرمی ۹۰٪",
    "همبرگر ۱۸۰ گرمی ۹۰٪",
    "همبرگر ۱۰۰ گرمی ۶۰٪",
    "همبرگر ۱۲۵ گرمی ۶۰٪",
    "استیک ۶۰٪",
    "استیک ۹۰٪",
    "استیک ویژه",
    "رست بیف",
]

FAILURES = []


def check(condition, label):
    if condition:
        print("PASS", label)
    else:
        FAILURES.append(label)
        print("FAIL", label)


def product_for_name(name, products):
    for product in products:
        if normalize_product_name(product.name) == normalize_product_name(name):
            return product
        if (
            product_name_signature(name)[1]
            and product_name_signature(product.name) == product_name_signature(name)
        ):
            return product
    return None


def price_rows(customer):
    return {
        row.product_id: row
        for row in ProductPrice.objects.filter(customer=customer)
    }


def api_price_rows(client, customer):
    response = client.get(f"/api/pricing/customer-prices/?customer={customer.id}")
    if response.status_code != 200:
        return []
    data = response.data
    if isinstance(data, dict):
        data = data.get("data", data.get("results", []))
    return data if isinstance(data, list) else []


def main():
    products = list(Product.objects.filter(is_active=True).order_by("id"))
    product_10 = Product.objects.get(pk=10)
    product_12 = Product.objects.get(pk=12)

    print("=== static secretary form names still map to products ===")
    for name in STATIC_NAMES:
        product = product_for_name(name, products)
        check(product is not None, f"name maps to product: {name!r}")

    secretary = User.objects.filter(username="monshi").first()
    if secretary is None:
        secretary = User.objects.create_user(
            username="_price_test_secretary", password="Pass@1404", role="SECRETARY"
        )

    client = APIClient()
    client.force_authenticate(user=secretary)

    with transaction.atomic():
        print("\n=== public registration approval flow ===")
        registration = PublicRegistration.objects.create(
            first_name="تست",
            last_name="قیمت عمومی",
            phone="09999999991",
            national_id="9999999991",
            shop_name="فروشگاه تست",
            is_phone_verified=True,
        )
        response = client.post(
            f"/api/customers/public-registrations/{registration.id}/approve/",
            {
                "username": "price_test_public",
                "password": "Pass@1404",
                "first_name": "تست",
                "last_name": "قیمت عمومی",
                "prices": [
                    {
                        "product": product_10.id,
                        "price": 123456,
                        "discount_price": 120000,
                    }
                ],
            },
            format="json",
        )
        check(response.status_code == 201, "public approval returns 201")
        public_customer = Customer.objects.filter(
            user__username="price_test_public"
        ).first()
        check(public_customer is not None, "public approval creates customer")
        if public_customer:
            rows = price_rows(public_customer)
            row = rows.get(product_10.id)
            check(row is not None, "public approval creates ProductPrice row")
            check(
                row is not None and row.price == 123456 and row.discount_price == 120000,
                "public approval ProductPrice values match manual input",
            )
            check(
                public_customer.price_list.get(product_10.name) == 123456,
                "public approval saves profile price_list",
            )
            check(
                public_customer.discount_list.get(product_10.name) == 120000,
                "public approval saves profile discount_list",
            )
            check(
                get_product_price(public_customer, product_10) == 120000,
                "public approval effective price is the manual discount price",
            )
            check(
                has_customer_price(public_customer, product_10),
                "public approval price is available to orders",
            )
            check(
                len(api_price_rows(client, public_customer)) == 1,
                "public approval prices appear in pricing API",
            )

        print("\n=== secretary add-customer flow ===")
        old_name = STATIC_NAMES[0]  # maps to product 12
        response = client.post(
            "/api/customers/",
            {
                "username": "price_test_direct",
                "password": "Pass@1404",
                "phone": "09999999992",
                "company_name": "مشتری تست مستقیم",
                "price_list": {old_name: 222222},
                "discount_list": {old_name: 210000},
            },
            format="json",
        )
        check(response.status_code == 201, "secretary add-customer returns 201")
        direct_customer = Customer.objects.filter(
            user__username="price_test_direct"
        ).first()
        check(direct_customer is not None, "secretary add-customer creates customer")
        if direct_customer:
            rows = price_rows(direct_customer)
            row = rows.get(product_12.id)
            check(row is not None, "secretary add-customer creates ProductPrice row")
            check(
                row is not None and row.price == 222222 and row.discount_price == 210000,
                "secretary add-customer ProductPrice values match manual input",
            )
            check(
                get_product_price(direct_customer, product_12) == 210000,
                "secretary add-customer effective price is the manual discount price",
            )
            check(
                len(api_price_rows(client, direct_customer)) == 1,
                "secretary add-customer prices appear in pricing API",
            )

            print("\n=== edit customer: update one price and clear discount ===")
            response = client.patch(
                f"/api/customers/{direct_customer.id}/",
                {
                    "company_name": "مشتری تست مستقیم",
                    "price_list": {product_12.name: 333333},
                    "discount_list": {},
                },
                format="json",
            )
            check(response.status_code == 200, "customer edit returns 200")
            direct_customer.refresh_from_db()
            rows = price_rows(direct_customer)
            row = rows.get(product_12.id)
            check(
                row is not None and row.price == 333333 and row.discount_price is None,
                "edited price replaces ProductPrice and clears discount",
            )
            check(
                get_product_price(direct_customer, product_12) == 333333,
                "edited price is effective",
            )
            check(
                old_name not in (direct_customer.price_list or {}),
                "old price key is replaced on edit",
            )

            print("\n=== edit customer: add a second product then remove it ===")
            response = client.patch(
                f"/api/customers/{direct_customer.id}/",
                {
                    "price_list": {
                        product_12.name: 333333,
                        product_10.name: 111111,
                    },
                    "discount_list": {
                        product_10.name: 100000,
                    },
                },
                format="json",
            )
            check(response.status_code == 200, "customer edit with two products returns 200")
            direct_customer.refresh_from_db()
            rows = price_rows(direct_customer)
            check(
                product_10.id in rows and product_12.id in rows,
                "two products have ProductPrice rows",
            )
            check(
                get_product_price(direct_customer, product_10) == 100000,
                "second product discount price is effective",
            )

            response = client.patch(
                f"/api/customers/{direct_customer.id}/",
                {
                    "price_list": {product_12.name: 333333},
                    "discount_list": {},
                },
                format="json",
            )
            check(response.status_code == 200, "customer edit removing a product returns 200")
            direct_customer.refresh_from_db()
            rows = price_rows(direct_customer)
            check(
                product_10.id not in rows and product_12.id in rows,
                "removed product's stale ProductPrice row is deleted",
            )
            check(
                not has_customer_price(direct_customer, product_10),
                "removed product is no longer orderable with a customer price",
            )

            print("\n=== edit customer: fields only, prices must survive ===")
            before = price_rows(direct_customer)
            response = client.patch(
                f"/api/customers/{direct_customer.id}/",
                {"shop_name": "فروشگاه ویرایش‌شده"},
                format="json",
            )
            check(response.status_code == 200, "field-only customer edit returns 200")
            direct_customer.refresh_from_db()
            after = price_rows(direct_customer)
            check(
                set(before) == set(after)
                and before[product_12.id].price == after[product_12.id].price,
                "field-only edit does not change ProductPrice rows",
            )
            check(
                get_product_price(direct_customer, product_12) == 333333,
                "field-only edit keeps effective price",
            )

        transaction.set_rollback(True)
        print("\n=== ROLLED BACK ===")

    print(f"\n===== SUMMARY: {len(FAILURES)} failure(s) =====")
    if FAILURES:
        for failure in FAILURES:
            print("FAILED:", failure)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
