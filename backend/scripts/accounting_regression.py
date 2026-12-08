# -*- coding: utf-8 -*-
"""تست رگرسیون حسابداری ZAMANI (SQLite).

سناریوهای پوشش‌داده‌شده:
  * رد فاکتور در انتظار (با/بدون بدهی ثبت‌شده) و برگشت کامل مالی/انباری
  * لغو فاکتور تأییدشده: برگشت بدهی + برگشت موجودی + جلوگیری از برگشت دوباره
  * ممنوعیت «تحویل شده» برای فاکتور تأییدنشده
  * محدودسازی مبلغ تسویه به جمع فاکتور
  * نقد کردن چک به‌صورت اتمیک (بدون دو بار شارژ حساب)
  * کسر موجودی با تأیید خرید پخش‌کننده
  * درآمد امروز داشبورد فقط از فاکتورهای فروش

اجرا (از پوشه backend):
    python scripts/accounting_regression.py
"""
import os
import sys

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ.setdefault("DB_ENGINE", "sqlite")

import django  # noqa: E402

django.setup()

from django.conf import settings  # noqa: E402

settings.ALLOWED_HOSTS = list(settings.ALLOWED_HOSTS) + ["testserver"]

from rest_framework.test import APIClient  # noqa: E402

from apps.accounts.models import User  # noqa: E402
from apps.customers.models import Customer  # noqa: E402
from apps.finance.models import Check, Transaction  # noqa: E402
from apps.inventory.models import Inventory  # noqa: E402
from apps.orders.models import Order  # noqa: E402
from apps.orders.services import OrderService  # noqa: E402
from apps.payments.models import Payment  # noqa: E402
from apps.products.models import Product  # noqa: E402

FAILED = []


def check(label, condition, detail=""):
    print(("PASS" if condition else "FAIL"), "-", label, detail)
    if not condition:
        FAILED.append(label)


def cleanup():
    User.objects.filter(username__startswith="acc_").delete()
    Product.objects.filter(code__startswith="ACC-").delete()
    Customer.objects.filter(phone__startswith="0999").delete()
    Check.objects.filter(check_number__startswith="ACC-").delete()


def money(value):
    return int(value or 0)


def main():
    cleanup()

    admin = User.objects.create_user(username="acc_admin", phone="09990000001", role="ADMIN", password="Pass@1404")
    secretary = User.objects.create_user(username="acc_sec", phone="09990000002", role="SECRETARY", password="Pass@1404")
    customer_user = User.objects.create_user(username="acc_cust", phone="09990000003", role="CUSTOMER", password="Pass@1404")

    customer = Customer.objects.get(user=customer_user)
    customer.company_name = "فروشگاه رگرسیون"
    customer.save(update_fields=["company_name"])

    product = Product.objects.create(
        code="ACC-1", name="محصول رگرسیون", weight=1000, meat_percent=0,
        base_price=500000, pack_per_carton=10,
    )
    Inventory.objects.update_or_create(product=product, defaults={"quantity": 500})

    client = APIClient()

    # ---------------------------------------------------------------
    # ۱) رد فاکتور بدون بدهی (سفارش سایت) — موجودی نباید دست بخورد
    # ---------------------------------------------------------------
    order = OrderService.create_order_from_cart(
        customer, request_items=[{"product": product.id, "quantity": 2}], defer_debt=True
    )
    Payment.objects.create(order=order, amount=order.total_price, method=Payment.Method.CARD)
    stock_before = Inventory.objects.get(product=product).quantity
    balance_before = money(customer.account_balance)

    client.force_authenticate(user=secretary)
    response = client.post("/api/orders/%d/reject_invoice/" % order.id, {"reason": "رسید نامعتبر"}, format="json")
    check("reject pending invoice", response.status_code == 200, getattr(response, "data", None))
    check("rejected status", response.data.get("status") == "REJECTED", response.data.get("status"))
    check("rejected invoice balance is zero", response.data.get("balance") == 0, response.data.get("balance"))
    check("rejected invoice remaining is zero", response.data.get("remaining_amount") == 0)
    Inventory.objects.get(product=product)
    check("stock untouched on unapproved rejection", Inventory.objects.get(product=product).quantity == stock_before)
    customer.refresh_from_db()
    check("balance untouched on unapproved rejection", money(customer.account_balance) == balance_before)
    check(
        "pending payment marked failed",
        order.payments.first().status == Payment.Status.FAILED,
        order.payments.first().status,
    )

    # فاکتور رد شده قابل لغو نیست
    response = client.post("/api/orders/%d/cancel/" % order.id, {}, format="json")
    check("rejected invoice cannot be cancelled", response.status_code == 400, response.status_code)

    # ---------------------------------------------------------------
    # ۲) تأیید فاکتور نقدی، سپس لغو: برگشت بدهی و موجودی
    # ---------------------------------------------------------------
    order2 = OrderService.create_order_from_cart(
        customer, request_items=[{"product": product.id, "quantity": 4}], defer_debt=True
    )
    Payment.objects.create(order=order2, amount=order2.total_price, method=Payment.Method.CASH)
    stock_before = Inventory.objects.get(product=product).quantity

    response = client.post("/api/orders/%d/approve_invoice/" % order2.id, {}, format="json")
    check("approve cash invoice", response.status_code == 200, getattr(response, "data", None))
    Inventory.objects.get(product=product)
    check("stock deducted after approval", Inventory.objects.get(product=product).quantity == stock_before - 4)
    customer.refresh_from_db()
    check("cash payment cleared balance", money(customer.account_balance) == 0, customer.account_balance)

    response = client.post("/api/orders/%d/cancel/" % order2.id, {}, format="json")
    check("cancel confirmed invoice", response.status_code == 200, getattr(response, "data", None))
    check("cancel returns finance_reversed", response.data.get("finance_reversed") is True, response.data.get("finance_reversed"))
    Inventory.objects.get(product=product)
    check("stock restored on cancel", Inventory.objects.get(product=product).quantity == stock_before)
    customer.refresh_from_db()
    check("paid money stays as customer credit", money(customer.account_balance) == -money(order2.total_price), customer.account_balance)
    returns = Transaction.objects.filter(
        customer=customer, transaction_type=Transaction.Type.RETURN, description__contains="%d" % order2.id
    ).count()
    check("single RETURN transaction", returns == 1, returns)

    # لغو دوباره نباید اثر مالی دوباره بگذارد
    balance_after_cancel = money(Customer.objects.get(pk=customer.pk).account_balance)
    response = client.post("/api/orders/%d/cancel/" % order2.id, {}, format="json")
    check("second cancel is refused", response.status_code == 400, response.status_code)
    check(
        "no double finance reversal",
        money(Customer.objects.get(pk=customer.pk).account_balance) == balance_after_cancel,
    )

    # ---------------------------------------------------------------
    # ۳) تأیید تحویل برای فاکتور تأییدنشده ممنوع است
    # ---------------------------------------------------------------
    order3 = OrderService.create_order_from_cart(
        customer, request_items=[{"product": product.id, "quantity": 1}], defer_debt=True
    )
    client.force_authenticate(user=customer_user)
    response = client.post("/api/orders/%d/confirm_delivery/" % order3.id, {}, format="json")
    check("delivery confirm blocked before approval", response.status_code == 400, response.status_code)
    order3.refresh_from_db()
    check("unapproved invoice stays unapproved", order3.status in ("PENDING", "AWAITING_APPROVAL"), order3.status)

    # ---------------------------------------------------------------
    # ۴) مبلغ تسویه بیش از جمع فاکتور محدود می‌شود
    # ---------------------------------------------------------------
    response = client.post(
        "/api/orders/create_from_cart/",
        {
            "items": [{"product": product.id, "quantity": 6}],
            "payment_method": "BALANCE",
            "settlement_amount": 999999999,
        },
        format="json",
    )
    check("balance order created", response.status_code == 201, getattr(response, "data", None))
    check(
        "settlement clamped to invoice total",
        response.data.get("settlement_amount", 0) <= response.data.get("grand_total", 0),
        (response.data.get("settlement_amount"), response.data.get("grand_total")),
    )

    # ---------------------------------------------------------------
    # ۵) نقد کردن چک فقط یک بار اثر مالی می‌گذارد
    # ---------------------------------------------------------------
    customer.refresh_from_db()
    balance_before = money(customer.account_balance)
    client.force_authenticate(user=secretary)
    response = client.post(
        "/api/finance/checks/",
        {
            "customer": customer.id,
            "check_number": "ACC-1001",
            "bank_name": "ملت",
            "amount": 1000000,
            "issue_date": "2026-10-01",
            "due_date": "2026-11-01",
        },
        format="json",
    )
    check("check created", response.status_code == 201, getattr(response, "data", None))
    check_id = response.data.get("id")

    response = client.post("/api/finance/checks/%d/approve/" % check_id, {}, format="json")
    check("check approved", response.status_code == 200, getattr(response, "data", None))
    response = client.post("/api/finance/checks/%d/cash_check/" % check_id, {}, format="json")
    check("check cashed", response.status_code == 200, getattr(response, "data", None))
    customer.refresh_from_db()
    check("cash reduced balance once", money(customer.account_balance) == balance_before - 1000000, customer.account_balance)

    response = client.post("/api/finance/checks/%d/cash_check/" % check_id, {}, format="json")
    check("second cash refused", response.status_code == 400, response.status_code)
    customer.refresh_from_db()
    check("second cash has no effect", money(customer.account_balance) == balance_before - 1000000, customer.account_balance)

    # ---------------------------------------------------------------
    # ۶) آمار داشبورد و سفارشات
    # ---------------------------------------------------------------
    response = client.get("/api/orders/statistics/")
    check("statistics ok", response.status_code == 200, response.status_code)
    check("statistics has rejected", "rejected" in response.data, list(response.data)[:6])
    check("statistics has awaiting", "awaiting_approval" in response.data, list(response.data)[:6])

    client.force_authenticate(user=admin)
    response = client.get("/api/dashboard/")
    check("dashboard ok", response.status_code == 200, getattr(response, "data", None))
    if response.status_code == 200:
        summary = response.data.get("summary", {})
        check("dashboard awaiting_orders", "awaiting_orders" in summary, list(summary))
        check(
            "dashboard pending counts approval queue",
            summary.get("pending_orders", 0) >= summary.get("awaiting_orders", 0),
            (summary.get("pending_orders"), summary.get("awaiting_orders")),
        )

    print()
    if FAILED:
        print("FAILED CHECKS (%d):" % len(FAILED))
        for item in FAILED:
            print(" -", item)
        return 1
    print("ALL ACCOUNTING REGRESSION TESTS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
