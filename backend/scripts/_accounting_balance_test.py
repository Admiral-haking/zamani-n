"""تست مانده حساب تجمعی فاکتورها (همانند مثال 10M + 10M + 990K) با rollback."""

import os
import sys
import traceback
import uuid
from datetime import timedelta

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
from django.utils import timezone
from rest_framework.test import APIClient

settings.ALLOWED_HOSTS = ["*"]

from apps.customers.models import Customer
from apps.finance.services import FinanceService
from apps.orders.models import Order
from apps.orders.serializers import OrderSerializer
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


def api_client():
    user = (
        User.objects.filter(role="SECRETARY", is_active=True).first()
        or User.objects.filter(role="ADMIN", is_active=True).first()
    )
    if user is None:
        raise RuntimeError("No active secretary/admin user found for API tests")
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def make_customer():
    suffix = uuid.uuid4().hex[:7]
    phone = "0999" + suffix
    user = User.objects.create_user(
        username="acc-run-" + suffix, password="x", phone=phone
    )
    # سیگنال accounts.signals خودکار پروفایل مشتری را میسازد.
    customer = getattr(user, "customer_profile", None)
    if customer is None:
        customer = Customer.objects.create(user=user, phone=phone)
    customer.phone = phone
    customer.company_name = "ACC-RUN-TEST"
    customer.account_balance = 0
    customer.save(
        update_fields=["phone", "company_name", "account_balance", "customer_code"]
    )
    return customer


def make_order(customer, amount, days_ago, status="CONFIRMED"):
    order = Order.objects.create(
        customer=customer,
        status=status,
        total_price=amount,
        subtotal=amount,
        shipping_cost=0,
        debt_recorded=True,
    )
    FinanceService.add_debt(
        customer,
        amount,
        "Order #{}".format(order.id),
        order=order,
    )
    Order.objects.filter(pk=order.pk).update(
        created_at=timezone.now() - timedelta(days=days_ago)
    )
    order.refresh_from_db()
    return order


def balances_for(*orders):
    data = OrderSerializer(list(orders), many=True).data
    by_id = {row["id"]: row for row in data}
    return [
        (
            by_id[o.id]["customer_running_balance"],
            by_id[o.id]["customer_total_debt"],
        )
        for o in orders
    ]


# ---------------------------------------------------------------- serializer
def t_serializer_running_balance():
    customer = make_customer()
    first = make_order(customer, 10_000_000, 3)
    second = make_order(customer, 10_000_000, 2)
    third = make_order(customer, 990_000, 1)
    # ترتیب ورودی عمداً برهم زده شده تا مشخص شود محاسبه بر اساس تاریخ است.
    got = balances_for(third, first, second)
    expected = [(20_990_000, 20_990_000), (10_000_000, 20_990_000), (20_000_000, 20_990_000)]
    record(
        "مانده تجمعی هر خرید: 10M / 20M / 20.990M",
        got == expected,
        "got={} expected={}".format(got, expected),
    )


def t_payment_reduces_running_balance():
    customer = make_customer()
    first = make_order(customer, 10_000_000, 3)
    second = make_order(customer, 10_000_000, 2)
    third = make_order(customer, 990_000, 1)
    payment = Payment.objects.create(
        order=first,
        amount=10_000_000,
        method=Payment.Method.CARD,
        status=Payment.Status.SUCCESS,
    )
    FinanceService.add_payment(customer, 10_000_000, "test payment", payment=payment)
    got = balances_for(first, second, third)
    expected = [(0, 10_990_000), (10_000_000, 10_990_000), (10_990_000, 10_990_000)]
    record(
        "پرداخت فاکتور اول مانده تجمعی را کسر میکند",
        got == expected,
        "got={} expected={}".format(got, expected),
    )


def t_rejected_order_excluded():
    customer = make_customer()
    first = make_order(customer, 10_000_000, 3)
    second = make_order(customer, 10_000_000, 2)
    third = make_order(customer, 990_000, 1)
    third.status = "REJECTED"
    third.finance_reversed = True
    third.save(update_fields=["status", "finance_reversed"])
    Customer.objects.filter(pk=customer.pk).update(account_balance=20_000_000)
    got = balances_for(first, second, third)
    expected = [(10_000_000, 20_000_000), (20_000_000, 20_000_000), (20_000_000, 20_000_000)]
    record(
        "فاکتور ردشده در مانده تجمعی منظور نمیشود",
        got == expected,
        "got={} expected={}".format(got, expected),
    )


# ---------------------------------------------------------------- APIs
def t_person_api_running_balance():
    customer = make_customer()
    make_order(customer, 10_000_000, 3)
    make_order(customer, 10_000_000, 2)
    make_order(customer, 990_000, 1)
    response = api_client().get(
        "/api/reports/person/?customer_id={}".format(customer.id)
    )
    body = response.json() if hasattr(response, "json") else {}
    got = [row.get("running_balance") for row in body.get("invoices", [])]
    expected = [10_000_000, 20_000_000, 20_990_000]
    record(
        "API پرونده شخص مانده تجمعی برمیگرداند",
        response.status_code == 200 and got == expected,
        "status={} got={} expected={}".format(response.status_code, got, expected),
    )


def t_debtors_api_running_balance():
    customer = make_customer()
    Customer.objects.filter(pk=customer.pk).update(account_balance=20_990_000)
    make_order(customer, 10_000_000, 3)
    make_order(customer, 10_000_000, 2)
    make_order(customer, 990_000, 1)
    response = api_client().get("/api/reports/debtors/")
    body = response.json() if hasattr(response, "json") else {}
    debtor = next(
        (d for d in body.get("debtors", []) if d.get("id") == customer.id), None
    )
    got = [
        row.get("running_balance")
        for row in (debtor or {}).get("invoices", [])
    ]
    expected = [10_000_000, 20_000_000, 20_990_000]
    record(
        "API بدهکاران مانده تجمعی برمیگرداند",
        response.status_code == 200 and got == expected,
        "status={} got={} expected={}".format(response.status_code, got, expected),
    )


def t_partial_settlement_allocates_to_invoices():
    customer = make_customer()
    first = make_order(customer, 10_000_000, 3)
    second = make_order(customer, 10_000_000, 2)
    third = make_order(customer, 990_000, 1)
    response = api_client().post(
        "/api/reports/settle-account-partial/",
        {"customer_id": customer.id, "amount": 5_000_000},
        format="json",
    )
    customer.refresh_from_db()
    got = balances_for(first, second, third)
    expected = [(5_000_000, 15_990_000), (15_000_000, 15_990_000), (15_990_000, 15_990_000)]
    record(
        "تسویه بخشی به قدیمی‌ترین فاکتور تخصیص می‌یابد و جمع مانده‌ها با مانده حساب می‌خواند",
        response.status_code == 200
        and int(customer.account_balance) == 15_990_000
        and got == expected,
        "status={} account={} got={}".format(
            response.status_code, int(customer.account_balance), got
        ),
    )


for fn in [
    t_serializer_running_balance,
    t_payment_reduces_running_balance,
    t_rejected_order_excluded,
    t_person_api_running_balance,
    t_debtors_api_running_balance,
    t_partial_settlement_allocates_to_invoices,
]:
    case(fn.__name__, fn)

print("\n================ SUMMARY ================")
failed = [r for r in RESULTS if not r[1]]
print(
    "total={} passed={} failed={}".format(
        len(RESULTS), len(RESULTS) - len(failed), len(failed)
    )
)
for name, ok, detail in RESULTS:
    if not ok:
        print("FAILED:", name, "|", detail)
