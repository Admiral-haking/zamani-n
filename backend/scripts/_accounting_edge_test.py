"""Rollback-only checks for accounting edge cases (cancellation, manual ledger, guards)."""

import os
import sys
import traceback
import uuid
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

django.setup()

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework.test import APIClient

settings.ALLOWED_HOSTS = ["*"]

from apps.customers.models import Customer
from apps.finance.models import Check, Transaction
from apps.finance.services import FinanceService
from apps.orders.models import Order
from apps.orders.serializers import OrderSerializer
from apps.orders.services import OrderService
from apps.payments.models import Payment

User = get_user_model()
RESULTS = []


class Rollback(Exception):
    pass


def record(name, ok, detail=""):
    RESULTS.append((name, ok, detail))
    print(("PASS" if ok else "FAIL"), "|", name, "|", detail)


def case(name, fn):
    try:
        with transaction.atomic():
            fn()
            raise Rollback()
    except Rollback:
        pass
    except Exception as exc:
        record(name, False, "EXCEPTION: {}".format(exc))
        traceback.print_exc()


def api_user():
    user = (
        User.objects.filter(role="ADMIN", is_active=True).first()
        or User.objects.filter(role="SECRETARY", is_active=True).first()
    )
    if user is None:
        raise RuntimeError("No active admin/secretary found")
    return user


def client():
    c = APIClient()
    c.force_authenticate(user=api_user())
    return c


def make_customer():
    suffix = uuid.uuid4().hex[:7]
    phone = "0998" + suffix
    user = User.objects.create_user(
        username="acc-edge-" + suffix, password="x", phone=phone
    )
    customer = getattr(user, "customer_profile", None)
    if customer is None:
        customer = Customer.objects.create(user=user, phone=phone)
    customer.phone = phone
    customer.company_name = "ACC-EDGE-TEST"
    customer.account_balance = 0
    customer.save(
        update_fields=["phone", "company_name", "account_balance", "customer_code"]
    )
    return customer


def make_order(customer, amount, status="CONFIRMED", debt_recorded=True):
    order = Order.objects.create(
        customer=customer,
        status=status,
        total_price=amount,
        subtotal=amount,
        shipping_cost=0,
        debt_recorded=debt_recorded,
    )
    if debt_recorded:
        FinanceService.add_debt(customer, amount, "Order #{}".format(order.id), order=order)
    customer.refresh_from_db()
    return order


def ledger_balance(customer):
    debt = sum(
        int(t.amount)
        for t in Transaction.objects.filter(
            customer=customer,
            transaction_type__in=[
                Transaction.Type.ORDER_DEBT,
                Transaction.Type.ADJUSTMENT,
            ],
        )
    )
    credit = sum(
        int(t.amount)
        for t in Transaction.objects.filter(
            customer=customer,
            transaction_type__in=[
                Transaction.Type.PAYMENT,
                Transaction.Type.RETURN,
            ],
        )
    )
    return max(debt - credit, 0)


def t_cancel_reverses_only_remaining():
    customer = make_customer()
    first = make_order(customer, 10_000_000)
    pay = Payment.objects.create(
        order=first, amount=3_000_000, method=Payment.Method.CARD,
        status=Payment.Status.SUCCESS,
    )
    FinanceService.add_payment(customer, 3_000_000, "partial", payment=pay)
    second = make_order(customer, 5_000_000)
    customer.refresh_from_db()
    before = int(customer.account_balance)

    OrderService.reverse_order_finance(first)
    customer.refresh_from_db()
    after = int(customer.account_balance)
    first.refresh_from_db()

    record(
        "لغو فاکتور فقط مانده پرداخت‌نشده را برمی‌گرداند و بدهی فاکتور دیگر را پاک نمی‌کند",
        before == 12_000_000
        and after == 5_000_000
        and ledger_balance(customer) == 5_000_000
        and first.finance_reversed is True,
        "before={} after={} ledger={} second={}".format(
            before, after, ledger_balance(customer), second.id
        ),
    )


def t_manual_transaction_keeps_balance_in_sync():
    customer = make_customer()
    make_order(customer, 10_000_000)
    c = client()
    created = c.post(
        "/api/finance/transactions/",
        {
            "customer": customer.id,
            "amount": 2_000_000,
            "transaction_type": "ADJUSTMENT",
            "description": "edge-test adjustment",
        },
        format="json",
    )
    customer.refresh_from_db()
    after_create = int(customer.account_balance)
    create_body = created.json() if hasattr(created, "json") else {}
    tx_id = (create_body or {}).get("id")
    updated = c.patch(
        "/api/finance/transactions/{}/".format(tx_id),
        {"amount": 1_000_000},
        format="json",
    )
    customer.refresh_from_db()
    after_update = int(customer.account_balance)
    deleted = c.delete("/api/finance/transactions/{}/".format(tx_id))
    customer.refresh_from_db()
    after_delete = int(customer.account_balance)
    record(
        "ثبت/ویرایش/حذف دستی تراکنش، مانده حساب را با دفتر یکی نگه می‌دارد",
        created.status_code in (200, 201)
        and updated.status_code == 200
        and deleted.status_code == 204
        and after_create == 12_000_000
        and after_update == 11_000_000
        and after_delete == 10_000_000
        and int((create_body or {}).get("balance") or 0) == 12_000_000,
        "create={} body={} update={} delete={} balances={}/{}/{}".format(
            created.status_code, create_body, updated.status_code, deleted.status_code,
            after_create, after_update, after_delete,
        ),
    )


def t_payment_approval_blocked_before_invoice():
    customer = make_customer()
    order = make_order(
        customer, 10_000_000, status="AWAITING_APPROVAL", debt_recorded=False
    )
    payment = Payment.objects.create(
        order=order, amount=10_000_000, method=Payment.Method.CARD,
        status=Payment.Status.PENDING,
    )
    response = client().post("/api/payments/{}/approve/".format(payment.id), {}, format="json")
    payment.refresh_from_db()
    customer.refresh_from_db()
    record(
        "پرداخت فاکتور تأییدنشده پیش از ثبت بدهی قابل تأیید نیست",
        response.status_code == 400
        and payment.status == Payment.Status.PENDING
        and int(customer.account_balance) == 0,
        "status={} payment={} balance={}".format(
            response.status_code, payment.status, int(customer.account_balance)
        ),
    )


def t_check_cash_blocked_before_invoice():
    customer = make_customer()
    order = make_order(
        customer, 10_000_000, status="AWAITING_APPROVAL", debt_recorded=False
    )
    payment = Payment.objects.create(
        order=order, amount=10_000_000, method=Payment.Method.CHECK,
        status=Payment.Status.PENDING,
    )
    check = Check.objects.create(
        customer=customer,
        order=order,
        payment=payment,
        amount=10_000_000,
        due_date=date.today(),
        status=Check.Status.APPROVED,
        check_number="EDGE-" + uuid.uuid4().hex[:8],
    )
    response = client().post(
        "/api/finance/checks/{}/cash-check/".format(check.id), {}, format="json"
    )
    if response.status_code == 404:
        response = client().post(
            "/api/finance/checks/{}/cash_check/".format(check.id), {}, format="json"
        )
    check.refresh_from_db()
    customer.refresh_from_db()
    record(
        "چک فاکتور تأییدنشده پیش از ثبت بدهی قابل وصول نیست",
        response.status_code == 400
        and check.status != Check.Status.PAID
        and int(customer.account_balance) == 0,
        "status={} check={} balance={}".format(
            response.status_code, check.status, int(customer.account_balance)
        ),
    )


def t_invoice_arithmetic():
    customer = make_customer()
    order = Order.objects.create(
        customer=customer,
        status="CONFIRMED",
        subtotal=10_000_000,
        discount_amount=1_000_000,
        shipping_cost=500_000,
        total_price=9_500_000,
        debt_recorded=True,
    )
    data = OrderSerializer(order).data
    record(
        "جمع فاکتور = جمع اقلام + ارسال - تخفیف کوپن (بدون کسر دوباره تخفیف کالا)",
        int(float(data["subtotal"])) + int(float(data["shipping_cost"]))
        - int(float(data["total_discount"]))
        == int(float(data["total_price"]))
        and int(float(data["total_discount"])) == 1_000_000,
        "subtotal={} shipping={} discount={} total={}".format(
            data["subtotal"], data["shipping_cost"], data["total_discount"],
            data["total_price"],
        ),
    )


for fn in [
    t_cancel_reverses_only_remaining,
    t_manual_transaction_keeps_balance_in_sync,
    t_payment_approval_blocked_before_invoice,
    t_check_cash_blocked_before_invoice,
    t_invoice_arithmetic,
]:
    case(fn.__name__, fn)

print("\n================ SUMMARY ================")
failed = [r for r in RESULTS if not r[1]]
print("total={} passed={} failed={}".format(
    len(RESULTS), len(RESULTS) - len(failed), len(failed)
))
for name, ok, detail in RESULTS:
    if not ok:
        print("FAILED:", name, "|", detail)
