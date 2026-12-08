"""تست دودی جریان فاکتور/رسید/تأیید (SQLite)."""

import io
import json
import os
import sys

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ.setdefault("DB_ENGINE", "sqlite")

import django

django.setup()

from django.conf import settings

settings.ALLOWED_HOSTS = list(settings.ALLOWED_HOSTS) + ["testserver"]

from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.customers.models import Customer
from apps.distributors.models import Distributor, DistributorPurchase
from apps.finance.models import Transaction
from apps.inventory.models import Inventory
from apps.orders.models import Order
from apps.payments.models import Payment
from apps.products.models import Product


def make_image(name="receipt.png"):
    return SimpleUploadedFile(
        name,
        b"\x89PNG\r\n\x1a\n" + b"0" * 32,
        content_type="image/png",
    )


def cleanup():
    User.objects.filter(username__startswith="smoke_").delete()
    Product.objects.filter(code="SMOKE-1").delete()


def check(label, condition, detail=""):
    print(("PASS" if condition else "FAIL"), "-", label, detail)
    if not condition:
        raise SystemExit(1)


def main():
    cleanup()

    admin = User.objects.create_user(
        username="smoke_admin", phone="09000000001", role="ADMIN", password="Pass@1404"
    )
    secretary = User.objects.create_user(
        username="smoke_sec", phone="09000000002", role="SECRETARY", password="Pass@1404"
    )
    distributor_user = User.objects.create_user(
        username="smoke_dist", phone="09000000003", role="DISTRIBUTOR", password="Pass@1404"
    )
    customer_user = User.objects.create_user(
        username="smoke_cust", phone="09000000004", role="CUSTOMER", password="Pass@1404"
    )

    distributor = Distributor.objects.get(user=distributor_user)
    customer = Customer.objects.get(user=customer_user)
    customer.company_name = "فروشگاه تست"
    customer.distributor = distributor
    customer.save(update_fields=["company_name", "distributor"])

    product = Product.objects.create(
        code="SMOKE-1",
        name="محصول تست",
        weight=1000,
        meat_percent=0,
        base_price=500000,
        pack_per_carton=20,
    )
    Inventory.objects.update_or_create(
        product=product, defaults={"quantity": 100}
    )

    client = APIClient()

    # 1) مانده حساب زیر ۳ میلیون باید رد شود
    client.force_authenticate(user=customer_user)
    response = client.post(
        "/api/orders/create_from_cart/",
        {
            "items": [
                {"product": product.id, "quantity": 2, "price": 1000}
            ],
            "payment_method": "BALANCE",
        },
        format="json",
    )
    check("balance under 3M rejected", response.status_code == 400, response.data)

    # 2) کارت به کارت بدون رسید باید رد شود
    response = client.post(
        "/api/orders/create_from_cart/",
        {
            "items": [
                {"product": product.id, "quantity": 2, "price": 1000}
            ],
            "payment_method": "CARD",
        },
        format="json",
    )
    check("card without receipt rejected", response.status_code == 400, response.data)

    # 3) کارت به کارت با رسید: خرید ۱٬۰۰۰٬۰۰۰ + ارسال ۱۳۰٬۰۰۰
    response = client.post(
        "/api/orders/create_from_cart/",
        {
            "items": json.dumps([
                {"product": product.id, "quantity": 2, "price": 1000}
            ]),
            "payment_method": "CARD",
            "receipts": [make_image()],
        },
        format="multipart",
    )
    check("card invoice created", response.status_code == 201, getattr(response, "data", None))
    order_id = response.data["id"]
    check("subtotal 1000000", int(response.data["subtotal"]) == 1000000, response.data["subtotal"])
    check("shipping 130000", int(response.data["shipping_cost"]) == 130000, response.data["shipping_cost"])
    check("grand total 1130000", int(response.data["grand_total"]) == 1130000, response.data["grand_total"])
    check("one receipt", len(response.data["receipts"]) == 1, response.data["receipts"])
    check("payment id present", bool(response.data["payment_id"]), response.data["payment_id"])
    check("status pending", response.data["status"] == "AWAITING_APPROVAL", response.data["status"])
    check("ships next day noon", bool(response.data.get("ships_at")) and "T12:00" in response.data["ships_at"], response.data.get("ships_at"))

    order = Order.objects.get(id=order_id)
    check("inventory not deducted before approval", Inventory.objects.get(product=product).quantity == 100)
    check("no debt before approval", int(customer.account_balance) == 0, customer.account_balance)

    # 4) تأیید منشی
    client.force_authenticate(user=secretary)
    response = client.post(f"/api/orders/{order_id}/approve_invoice/", {}, format="json")
    check("secretary approved", response.status_code == 200, getattr(response, "data", None))
    check("status confirmed", response.data["status"] == "CONFIRMED", response.data["status"])
    check("receipt still visible", len(response.data["receipts"]) == 1)

    order.refresh_from_db()
    customer.refresh_from_db()
    check("inventory deducted once", Inventory.objects.get(product=product).quantity == 98)
    check("payment settled", order.payments.first().status == "SUCCESS", order.payments.first().status)
    check("debt cleared by card payment", int(customer.account_balance) == 0, customer.account_balance)

    # 5) مانده حساب بالای ۳ میلیون
    client.force_authenticate(user=customer_user)
    response = client.post(
        "/api/orders/create_from_cart/",
        {
            "items": [
                {"product": product.id, "quantity": 7, "price": 1000}
            ],
            "payment_method": "BALANCE",
        },
        format="json",
    )
    check("balance over 3M accepted", response.status_code == 201, getattr(response, "data", None))
    balance_order_id = response.data["id"]
    check("balance order total 3.5M free shipping", int(response.data["shipping_cost"]) == 0, response.data["shipping_cost"])

    # 6) رد فاکتور توسط منشی
    client.force_authenticate(user=secretary)
    response = client.post(
        f"/api/orders/{balance_order_id}/reject_invoice/",
        {"reason": "رسید نامعتبر"},
        format="json",
    )
    check("reject works", response.status_code == 200, getattr(response, "data", None))
    check("status rejected", response.data["status"] == "REJECTED", response.data["status"])
    customer.refresh_from_db()
    check("no debt after rejection", int(customer.account_balance) == 0, customer.account_balance)

    # 7) خرید پخش‌کننده از شرکت
    client.force_authenticate(user=distributor_user)
    response = client.post(
        "/api/distributors/purchases/",
        {
            "items": (
                '[{"product_id": %d, "product_name": "محصول تست", '
                '"quantity": 4, "price": 500000}]' % product.id
            ),
            "payment_method": "CASH",
            "receipts": [make_image("purchase.png")],
        },
        format="multipart",
    )
    check("distributor purchase created", response.status_code == 201, getattr(response, "data", None))
    purchase_id = response.data["id"]
    check("purchase subtotal", int(response.data["subtotal"]) == 2000000, response.data["subtotal"])
    check("purchase shipping", int(response.data["shipping_cost"]) == 130000, response.data["shipping_cost"])
    check("purchase total", int(response.data["total_amount"]) == 2130000, response.data["total_amount"])
    check("purchase receipt", len(response.data["receipts"]) == 1, response.data["receipts"])

    # 8) تأیید خرید پخش‌کننده توسط منشی
    client.force_authenticate(user=secretary)
    response = client.post(f"/api/distributors/purchases/{purchase_id}/confirm/", {}, format="json")
    check("purchase confirmed", response.status_code == 200, getattr(response, "data", None))
    check("purchase status", response.data["status"] == "CONFIRMED", response.data["status"])

    # 8-1) مانده حساب زیر ۳ میلیون برای خرید پخش‌کننده از شرکت
    client.force_authenticate(user=distributor_user)
    response = client.post(
        "/api/distributors/purchases/",
        {
            "items": (
                '[{"product_id": %d, "product_name": "محصول تست", '
                '"quantity": 1, "price": 500000}]' % product.id
            ),
            "payment_method": "BALANCE",
        },
        format="multipart",
    )
    check("distributor balance under 3M rejected", response.status_code == 400, getattr(response, "data", None))

    # 8-2) فروش پخش‌کننده به مشتری خودش: نقدی + رسید، سپس تأیید پخش‌کننده
    stock_before = Inventory.objects.get(product=product).quantity
    response = client.post(
        "/api/orders/create_from_cart/",
        {
            "customer": customer.id,
            "items": json.dumps([
                {"product": product.id, "quantity": 3, "price": 500000}
            ]),
            "payment_method": "CASH",
            "receipts": [make_image("dist_sale.png")],
        },
        format="multipart",
    )
    check("distributor sale created", response.status_code == 201, getattr(response, "data", None))
    dist_order_id = response.data["id"]
    check("dist sale subtotal 1500000", int(response.data["subtotal"]) == 1500000, response.data["subtotal"])
    check("dist sale shipping 130000", int(response.data["shipping_cost"]) == 130000, response.data["shipping_cost"])
    check("dist sale total 1630000", int(response.data["grand_total"]) == 1630000, response.data["grand_total"])
    check("dist sale awaiting", response.data["status"] == "AWAITING_APPROVAL", response.data["status"])
    check("dist sale has receipt", len(response.data["receipts"]) == 1, response.data["receipts"])

    customer.refresh_from_db()
    check("dist sale no debt before approval", int(customer.account_balance) == 0, customer.account_balance)
    check("dist sale no stock before approval", Inventory.objects.get(product=product).quantity == stock_before)

    response = client.get("/api/orders/?page_size=100")
    dist_rows = response.data if isinstance(response.data, list) else response.data.get("results", [])
    check("distributor sees own customer invoice", any(int(r["id"]) == dist_order_id for r in dist_rows), len(dist_rows))

    response = client.post(f"/api/orders/{dist_order_id}/approve_invoice/", {}, format="json")
    check("distributor approved sale", response.status_code == 200, getattr(response, "data", None))
    check("dist sale confirmed", response.data["status"] == "CONFIRMED", response.data["status"])
    check("dist sale stock deducted", Inventory.objects.get(product=product).quantity == stock_before - 3)
    dist_order = Order.objects.get(id=dist_order_id)
    check("dist sale payment settled", dist_order.payments.first().status == "SUCCESS")
    customer.refresh_from_db()
    check("dist sale debt cleared by cash", int(customer.account_balance) == 0, customer.account_balance)

    # 9) قیمت‌گذاری کارتنی مشتری با pack_per_carton سمت سرور
    client.force_authenticate(user=customer_user)
    response = client.post(
        "/api/orders/create_from_cart/",
        {
            "items": json.dumps([
                {"product": product.id, "quantity": 1, "unit": "carton", "price": 1}
            ]),
            "payment_method": "CARD",
            "receipts": [make_image("carton.png")],
        },
        format="multipart",
    )
    check("carton invoice created", response.status_code == 201, getattr(response, "data", None))
    check("carton subtotal uses pack price", int(response.data["subtotal"]) == 10000000, response.data["subtotal"])
    check("carton free shipping", int(response.data["shipping_cost"]) == 0, response.data["shipping_cost"])
    check("carton item unit", response.data["items"][0]["unit"] == "carton", response.data["items"][0])
    check("carton item label", response.data["items"][0]["unit_label"] == "کارتن", response.data["items"][0])

    # 9) لیست سفارشات مشتری
    client.force_authenticate(user=customer_user)
    response = client.get("/api/orders/")
    check("customer orders list", response.status_code == 200)
    rows = response.data if isinstance(response.data, list) else response.data.get("results", [])
    check("customer sees approved+rejected", len(rows) >= 3, len(rows))

    print("\nALL SMOKE TESTS PASSED")


if __name__ == "__main__":
    main()
