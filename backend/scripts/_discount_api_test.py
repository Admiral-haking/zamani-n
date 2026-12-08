"""تست API و مسیر سبد خرید برای کدهای تخفیف (با rollback)."""

import os
import sys
import traceback

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django

django.setup()

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework.test import APIClient

settings.ALLOWED_HOSTS = ["*"]

from apps.cart.models import Cart
from apps.customers.models import Customer
from apps.distributors.models import Distributor
from apps.orders.services import OrderService
from apps.products.models import Product, ProductDiscount

User = get_user_model()
CUSTOMER = Customer.objects.get(id=147)
PRODUCT = Product.objects.get(id=36)
BASE = int(PRODUCT.base_price)
RESULTS = []


def record(name, ok, detail=""):
    RESULTS.append((name, ok, detail))
    print(("PASS" if ok else "FAIL"), "|", name, "|", detail)


class Rollback(Exception):
    pass


def case(name, fn):
    try:
        with transaction.atomic():
            fn()
            raise Rollback()
    except Rollback:
        pass
    except Exception as exc:
        record(name, False, f"EXCEPTION: {exc}")
        traceback.print_exc()


def client_for(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


def payload(**overrides):
    data = {
        "discount_type": "PRODUCT",
        "product_name": "همبرگر ۹۰٪ ۱۲۰ گرمی",
        "percent": 10,
        "code": "API-TEST",
        "start_date": str(timezone.localdate()),
        "end_date": str(timezone.localdate() + timezone.timedelta(days=30)),
    }
    data.update(overrides)
    return data


# ---------------------------------------------------------------- secretary: public coupon
def t_secretary_public():
    secretary = User.objects.get(id=238)
    r = client_for(secretary).post("/api/products/discounts/", payload(code="API-SEC"), format="json")
    body = r.json() if hasattr(r, "json") else {}
    record(
        "منشی کوپن عمومی محصول ۱۲۰ گرمی بسازد",
        r.status_code == 201 and body.get("product_name") == PRODUCT.name,
        f"status={r.status_code} product={body.get('product_name')!r} err={body if r.status_code >= 400 else ''}",
    )


# ---------------------------------------------------------------- distributor: own customer
def t_distributor_own():
    dist = Distributor.objects.get(id=118)
    own = Customer.objects.filter(distributor=dist).first()
    r = client_for(dist.user).post(
        "/api/products/discounts/",
        payload(code="API-DIST-OWN", customer=own.id),
        format="json",
    )
    body = r.json() if hasattr(r, "json") else {}
    record(
        "پخش‌کننده برای مشتری خودش کوپن بسازد",
        r.status_code == 201 and body.get("product_name") == PRODUCT.name,
        f"status={r.status_code} customer={own.id} err={body if r.status_code >= 400 else ''}",
    )


# ---------------------------------------------------------------- distributor: foreign customer
def t_distributor_foreign():
    dist = Distributor.objects.get(id=118)
    foreign = Customer.objects.exclude(distributor=dist).first()
    r = client_for(dist.user).post(
        "/api/products/discounts/",
        payload(code="API-DIST-FOR", customer=foreign.id),
        format="json",
    )
    record(
        "پخش‌کننده برای مشتری دیگر کوپن نسازد",
        r.status_code == 400,
        f"status={r.status_code} foreign={foreign.id} body={r.json() if hasattr(r, 'json') else ''}",
    )


# ---------------------------------------------------------------- distributor: public coupon
def t_distributor_public():
    dist = Distributor.objects.get(id=118)
    r = client_for(dist.user).post(
        "/api/products/discounts/", payload(code="API-DIST-PUB"), format="json"
    )
    record(
        "پخش‌کننده کوپن عمومی نسازد",
        r.status_code == 400,
        f"status={r.status_code} body={r.json() if hasattr(r, 'json') else ''}",
    )


# ---------------------------------------------------------------- distributor 2: foreign customer
def t_distributor2_foreign():
    dist2 = Distributor.objects.get(id=123)
    foreign = Customer.objects.filter(distributor_id__isnull=False).first()
    r = client_for(dist2.user).post(
        "/api/products/discounts/",
        payload(code="API-DIST2-FOR", customer=foreign.id),
        format="json",
    )
    record(
        "پخش‌کننده دوم برای مشتری پخش‌کننده اول کوپن نسازد",
        r.status_code == 400,
        f"status={r.status_code} foreign={foreign.id}",
    )


# ---------------------------------------------------------------- order API with coupon
def t_order_api():
    secretary = User.objects.get(id=238)
    c = ProductDiscount.objects.create(
        code="API-ORDER",
        percent=10,
        discount_type="PRODUCT",
        product_name="همبرگر ۹۰٪ ۱۲۰ گرمی",
    )
    r = client_for(secretary).post(
        "/api/orders/create_from_cart/",
        {
            "customer": CUSTOMER.id,
            "items": [{"product": PRODUCT.id, "quantity": 1, "price": BASE}],
            "payment_method": "CASH",
            "coupon_code": c.code,
        },
        format="json",
    )
    body = r.json() if hasattr(r, "json") else {}
    record(
        "API ثبت سفارش با کد تخفیف ۱۲۰ گرمی",
        r.status_code == 201
        and int(float(body.get("discount_amount", 0) or 0)) == int(BASE * 0.10)
        and body.get("discount_code") == c.code,
        f"status={r.status_code} discount={body.get('discount_amount')} code={body.get('discount_code')} err={body if r.status_code >= 400 else ''}",
    )


# ---------------------------------------------------------------- API cancel releases coupon
def t_cancel_release_api():
    secretary = User.objects.get(id=238)
    c = ProductDiscount.objects.create(
        code="API-CANCEL",
        percent=10,
        discount_type="ALL",
    )
    order = OrderService.create_order_from_cart(
        CUSTOMER,
        request_items=[{"product": PRODUCT.id, "quantity": 1}],
        coupon_code=c.code,
        defer_debt=True,
        enforce_rules=False,
        apply_shipping=False,
    )
    c.refresh_from_db()
    assert c.is_used
    r = client_for(secretary).post(f"/api/orders/{order.id}/cancel/", {}, format="json")
    c.refresh_from_db()
    record(
        "API لغو سفارش کد تخفیف را آزاد کند",
        r.status_code == 200 and not c.is_used and c.used_order_id is None,
        f"status={r.status_code} used={c.is_used} used_order={c.used_order_id}",
    )


# ---------------------------------------------------------------- API reject releases coupon
def t_reject_release_api():
    secretary = User.objects.get(id=238)
    c = ProductDiscount.objects.create(
        code="API-REJECT",
        percent=10,
        discount_type="ALL",
    )
    order = OrderService.create_order_from_cart(
        CUSTOMER,
        request_items=[{"product": PRODUCT.id, "quantity": 1}],
        coupon_code=c.code,
        defer_debt=True,
        enforce_rules=False,
        apply_shipping=False,
    )
    c.refresh_from_db()
    assert c.is_used
    r = client_for(secretary).post(
        f"/api/orders/{order.id}/reject_invoice/",
        {"reason": "test"},
        format="json",
    )
    c.refresh_from_db()
    record(
        "API رد فاکتور کد تخفیف را آزاد کند",
        r.status_code == 200 and not c.is_used and c.used_order_id is None,
        f"status={r.status_code} used={c.is_used} used_order={c.used_order_id}",
    )

# ---------------------------------------------------------------- API generic update to REJECTED releases coupon
def t_generic_update_reject_release_api():
    secretary = User.objects.get(id=238)
    c = ProductDiscount.objects.create(
        code="API-UPD-REJ",
        percent=10,
        discount_type="ALL",
    )
    order = OrderService.create_order_from_cart(
        CUSTOMER,
        request_items=[{"product": PRODUCT.id, "quantity": 1}],
        coupon_code=c.code,
        defer_debt=True,
        enforce_rules=False,
        apply_shipping=False,
    )
    c.refresh_from_db()
    assert c.is_used
    r = client_for(secretary).patch(
        f"/api/orders/{order.id}/",
        {"status": "REJECTED"},
        format="json",
    )
    c.refresh_from_db()
    order.refresh_from_db()
    body = r.json() if hasattr(r, "json") else {}
    record(
        "API generic update to REJECTED releases coupon",
        r.status_code == 200 and not c.is_used and c.used_order_id is None and order.status == "REJECTED",
        f"status={r.status_code} used={c.is_used} used_order={c.used_order_id} order_status={order.status} body={body if r.status_code >= 400 else ''}",
    )


# ---------------------------------------------------------------- cart path
def t_cart_path():
    Cart.objects.filter(customer=CUSTOMER).delete()
    Cart.objects.create(customer=CUSTOMER, product=PRODUCT, quantity=1, unit="package")
    c = ProductDiscount.objects.create(
        code="API-CART",
        percent=10,
        discount_type="PRODUCT",
        product_name="همبرگر ۹۰٪ ۱۲۰ گرمی",
    )
    order = OrderService.create_order_from_cart(
        CUSTOMER,
        coupon_code=c.code,
        defer_debt=True,
        enforce_rules=False,
        apply_shipping=False,
    )
    record(
        "سبد خرید: جمع و تخفیف با نام فارسی هماهنگ باشد",
        int(order.subtotal) == BASE and int(order.discount_amount) == int(BASE * 0.10),
        f"subtotal={order.subtotal} discount={order.discount_amount} total={order.total_price}",
    )


# ---------------------------------------------------------------- cart path + shipping
def t_cart_shipping():
    Cart.objects.filter(customer=CUSTOMER).delete()
    Cart.objects.create(customer=CUSTOMER, product=PRODUCT, quantity=2, unit="package")
    c = ProductDiscount.objects.create(
        code="API-CART-SHIP",
        percent=10,
        discount_type="PRODUCT",
        product_name=PRODUCT.name,
    )
    order = OrderService.create_order_from_cart(
        CUSTOMER,
        coupon_code=c.code,
        defer_debt=True,
        enforce_rules=False,
        apply_shipping=True,
    )
    expected = 2 * BASE
    expected_discount = int(expected * 0.10)
    record(
        "سبد خرید با حمل: تخفیف فقط روی کالا",
        int(order.subtotal) == expected
        and int(order.discount_amount) == expected_discount
        and int(order.total_price) == expected - expected_discount + int(order.shipping_cost),
        f"subtotal={order.subtotal} discount={order.discount_amount} shipping={order.shipping_cost} total={order.total_price}",
    )


# ---------------------------------------------------------------- catalog: discount dropdown source
def t_secretary_catalog_has_120g():
    secretary = User.objects.get(id=238)
    r = client_for(secretary).get("/api/products/products/?page_size=2000")
    body = r.json() if hasattr(r, "json") else {}
    results = body.get("results", []) if isinstance(body, dict) else (body or [])
    names = [str(p.get("name", "")) for p in results if isinstance(p, dict)]
    found = PRODUCT.name in names
    record(
        "Secretary catalog for discount dropdown includes 120g burger",
        r.status_code == 200 and found,
        f"status={r.status_code} found={found} count={len(names)}",
    )


for fn in [
    t_secretary_catalog_has_120g,
    t_secretary_public,
    t_distributor_own,
    t_distributor_foreign,
    t_distributor_public,
    t_distributor2_foreign,
    t_order_api,
    t_cancel_release_api,
    t_reject_release_api,
    t_generic_update_reject_release_api,
    t_cart_path,
    t_cart_shipping,
]:
    case(fn.__name__, fn)

print("\n================ SUMMARY ================")
failed = [r for r in RESULTS if not r[1]]
print(f"total={len(RESULTS)} passed={len(RESULTS)-len(failed)} failed={len(failed)}")
for name, ok, detail in RESULTS:
    if not ok:
        print("FAILED:", name, "|", detail)
