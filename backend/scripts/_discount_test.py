"""تست جامع سیستم تخفیف (با rollback؛ داده واقعی تغییر نمی‌کند)."""

import os
import sys
import django
import traceback

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from django.db import transaction
from django.utils import timezone

from apps.customers.models import Customer
from apps.orders.services import OrderService
from apps.products.models import Product, ProductDiscount
from apps.products.serializers.discount_serializer import (
    ProductDiscountSerializer,
    resolve_catalog_product,
)


class Rollback(Exception):
    pass


CUSTOMER = Customer.objects.get(id=147)
PRODUCT = Product.objects.get(id=36)
BASE = int(PRODUCT.base_price)
RESULTS = []


def record(name, ok, detail=""):
    RESULTS.append((name, ok, detail))
    print(("PASS" if ok else "FAIL"), "|", name, "|", detail)


def make_coupon(**kwargs):
    defaults = {
        "code": "T-" + str(ProductDiscount.objects.count() + 1),
        "percent": 10,
        "discount_type": "ALL",
        "product_name": "همه محصولات",
    }
    defaults.update(kwargs)
    return ProductDiscount.objects.create(**defaults)


def create_order(customer=CUSTOMER, coupon_code=None, product=PRODUCT, qty=1):
    return OrderService.create_order_from_cart(
        customer,
        request_items=[{"product": product.id, "quantity": qty, "unit": "package"}],
        coupon_code=coupon_code,
        defer_debt=True,
        enforce_rules=False,
        apply_shipping=False,
    )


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


# ---------------------------------------------------------------- 1) PRODUCT + Persian name
def t_product_persian():
    c = make_coupon(code="T-PERSIAN", percent=10, discount_type="PRODUCT",
                    product_name="همبرگر ۹۰٪ ۱۲۰ گرمی")
    o = create_order(coupon_code=c.code)
    c.refresh_from_db()
    record("PRODUCT با نام فارسی/٪", int(o.discount_amount) == int(BASE * 0.10) and c.is_used
           and c.used_order_id == o.id,
           f"discount={o.discount_amount} expected={int(BASE*0.10)} used={c.is_used} order={c.used_order_id}")


# ---------------------------------------------------------------- 2) PRODUCT + exact backend name
def t_product_exact():
    c = make_coupon(code="T-EXACT", percent=10, discount_type="PRODUCT",
                    product_name=PRODUCT.name)
    o = create_order(coupon_code=c.code)
    record("PRODUCT با نام دقیق کاتالوگ", int(o.discount_amount) == int(BASE * 0.10),
           f"discount={o.discount_amount}")


# ---------------------------------------------------------------- 3) ALL
def t_all():
    c = make_coupon(code="T-ALL", percent=10, discount_type="ALL")
    o = create_order(coupon_code=c.code)
    record("ALL روی کل خرید", int(o.discount_amount) == int(BASE * 0.10),
           f"discount={o.discount_amount}")


# ---------------------------------------------------------------- 4) other customer
def t_other_customer():
    other = Customer.objects.exclude(id=CUSTOMER.id).first()
    c = make_coupon(code="T-OTHER", customer=other, customer_national_id=other.national_id,
                    customer_name=(other.user.get_full_name() if other.user_id else ""),
                    percent=10, discount_type="ALL")
    o = create_order(coupon_code=c.code)
    c.refresh_from_db()
    record("کوپن مشتری دیگر رد شود", int(o.discount_amount) == 0 and not c.is_used,
           f"discount={o.discount_amount} used={c.is_used} other={other.id}")


# ---------------------------------------------------------------- 5) national id mismatch
def t_national_mismatch():
    c = make_coupon(code="T-NAT", customer_national_id="0000000000",
                    percent=10, discount_type="ALL")
    o = create_order(coupon_code=c.code)
    record("کد ملی ناهمخوان رد شود", int(o.discount_amount) == 0, f"discount={o.discount_amount}")


# ---------------------------------------------------------------- 6) empty national id loophole
def t_empty_national():
    empty_customer = Customer.objects.exclude(id=CUSTOMER.id).first()
    # داخل تراکنش موقتاً کد ملی را خالی می‌کنیم؛ rollback آن را برمی‌گرداند.
    Customer.objects.filter(pk=empty_customer.pk).update(national_id="")
    empty_customer.refresh_from_db()
    c = make_coupon(code="T-NAT-EMPTY", customer_national_id=CUSTOMER.national_id,
                    percent=10, discount_type="ALL")
    o = create_order(customer=empty_customer, coupon_code=c.code)
    c.refresh_from_db()
    record("مشتری بدون کد ملی نتواند از کوپن کدملی‌دار استفاده کند",
           int(o.discount_amount) == 0 and not c.is_used,
           f"discount={o.discount_amount} used={c.is_used}")


# ---------------------------------------------------------------- 7) expired
def t_expired():
    c = make_coupon(code="T-EXP", percent=10, discount_type="ALL",
                    start_date=timezone.localdate() - timezone.timedelta(days=20),
                    end_date=timezone.localdate() - timezone.timedelta(days=10))
    o = create_order(coupon_code=c.code)
    record("کوپن منقضی رد شود", int(o.discount_amount) == 0, f"discount={o.discount_amount}")


# ---------------------------------------------------------------- 8) future
def t_future():
    c = make_coupon(code="T-FUT", percent=10, discount_type="ALL",
                    start_date=timezone.localdate() + timezone.timedelta(days=10),
                    end_date=timezone.localdate() + timezone.timedelta(days=20))
    o = create_order(coupon_code=c.code)
    record("کوپن آینده رد شود", int(o.discount_amount) == 0, f"discount={o.discount_amount}")


# ---------------------------------------------------------------- 9) already used
def t_used():
    c = make_coupon(code="T-USED", percent=10, discount_type="ALL",
                    is_used=True, used_at=timezone.now())
    o = create_order(coupon_code=c.code)
    record("کوپن مصرف‌شده رد شود", int(o.discount_amount) == 0, f"discount={o.discount_amount}")


# ---------------------------------------------------------------- 10) product absent
def t_absent():
    c = make_coupon(code="T-ABSENT", percent=10, discount_type="PRODUCT",
                    product_name="رست بیف")
    o = create_order(coupon_code=c.code)
    c.refresh_from_db()
    record("محصول هدف در سبد نیست", int(o.discount_amount) == 0 and not c.is_used,
           f"discount={o.discount_amount} used={c.is_used}")


# ---------------------------------------------------------------- 11) double use (sequential)
def t_double():
    c = make_coupon(code="T-DOUBLE", percent=10, discount_type="ALL")
    o1 = create_order(coupon_code=c.code)
    o2 = create_order(coupon_code=c.code)
    record("استفاده دوباره از همان کد", int(o1.discount_amount) > 0 and int(o2.discount_amount) == 0,
           f"first={o1.discount_amount} second={o2.discount_amount}")


# ---------------------------------------------------------------- 12) release on reject
def t_release_reject():
    c = make_coupon(code="T-REJ", percent=10, discount_type="ALL")
    o = create_order(coupon_code=c.code)
    c.refresh_from_db()
    assert c.is_used
    OrderService.reject_invoice(o, reason="test reject")
    c.refresh_from_db()
    record("آزادسازی کد در رد فاکتور",
           not c.is_used and c.used_at is None and c.used_order_id is None,
           f"used={c.is_used} used_at={c.used_at} used_order={c.used_order_id}")


# ---------------------------------------------------------------- 13) release on cancel
def t_release_cancel():
    c = make_coupon(code="T-CAN", percent=10, discount_type="ALL")
    o = create_order(coupon_code=c.code)
    c.refresh_from_db()
    assert c.is_used
    OrderService.reverse_order_finance(o)
    c.refresh_from_db()
    record("آزادسازی کد در لغو فاکتور",
           not c.is_used and c.used_order_id is None,
           f"used={c.is_used} used_order={c.used_order_id}")


# ---------------------------------------------------------------- 13b) release after debt recorded
def t_release_cancel_with_debt():
    c = make_coupon(code="T-CAN-DEBT", percent=10, discount_type="ALL")
    o = OrderService.create_order_from_cart(
        CUSTOMER,
        request_items=[{"product": PRODUCT.id, "quantity": 1}],
        coupon_code=c.code,
        defer_debt=False,
        enforce_rules=False,
        apply_shipping=False,
    )
    c.refresh_from_db()
    assert c.is_used
    o.refresh_from_db()
    assert o.debt_recorded
    OrderService.reverse_order_finance(o)
    c.refresh_from_db()
    record("آزادسازی کد در لغو فاکتور با بدهی ثبت‌شده",
           not c.is_used and c.used_order_id is None,
           f"used={c.is_used} used_order={c.used_order_id} debt_recorded={o.debt_recorded}")


# ---------------------------------------------------------------- 14) release must not touch newer order
def t_release_guard():
    c = make_coupon(code="T-GUARD", percent=10, discount_type="ALL")
    o1 = create_order(coupon_code=c.code)
    OrderService.reverse_order_finance(o1)
    c.refresh_from_db()
    o2 = create_order(coupon_code=c.code)
    c.refresh_from_db()
    assert c.is_used and c.used_order_id == o2.id
    # تلاش برای آزادسازی دوباره سفارش قدیمی نباید کد سفارش جدید را آزاد کند
    OrderService.release_coupon(o1)
    c.refresh_from_db()
    record("آزادسازی سفارش قدیمی به سفارش جدید آسیب نزند",
           c.is_used and c.used_order_id == o2.id,
           f"used={c.is_used} used_order={c.used_order_id} new_order={o2.id}")


# ---------------------------------------------------------------- 15) serializer canonical name + product sync
def t_serializer_sync():
    ser = ProductDiscountSerializer(
        data={
            "code": "T-SER",
            "percent": 15,
            "discount_type": "PRODUCT",
            "product_name": "همبرگر ۹۰٪ ۱۲۰ گرمی",
            "start_date": str(timezone.localdate()),
            "end_date": str(timezone.localdate() + timezone.timedelta(days=30)),
        }
    )
    ser.is_valid(raise_exception=True)
    obj = ser.save()
    PRODUCT.refresh_from_db()
    ok = obj.product_name == PRODUCT.name and int(PRODUCT.discount_percent) == 15
    record("سریالایزر نام را کانونی و تخفیف محصول را sync کند", ok,
           f"stored={obj.product_name!r} product_discount={PRODUCT.discount_percent}")
    # حذف و بازگشت تخفیف محصول
    ser2 = ProductDiscountSerializer()
    ser2.instance = obj
    from apps.products.serializers.discount_serializer import reset_product_discount
    reset_product_discount(obj.product_name, exclude_id=obj.id)
    obj.delete()
    PRODUCT.refresh_from_db()
    record("حذف کوپن تخفیف محصول را صفر کند", int(PRODUCT.discount_percent) == 0,
           f"product_discount={PRODUCT.discount_percent}")


# ---------------------------------------------------------------- 16) resolve variants
def t_resolve_variants():
    variants = [
        "همبرگر ۹۰٪ ۱۲۰ گرمی",
        "همبرگر 90 درصد 120 گرمی",
        "همبرگر 90% 120 گرم",
        "همبرگر ٩٠ ٪ ١٢٠ گرمی",
    ]
    resolved = [resolve_catalog_product(v) for v in variants]
    ok = all(p is not None and p.id == PRODUCT.id for p in resolved)
    record("تطبیق همه نگارش‌های نام ۱۲۰ گرمی", ok,
           ", ".join(str(p.id) if p else "None" for p in resolved))


for fn in [
    t_product_persian,
    t_product_exact,
    t_all,
    t_other_customer,
    t_national_mismatch,
    t_empty_national,
    t_expired,
    t_future,
    t_used,
    t_absent,
    t_double,
    t_release_reject,
    t_release_cancel,
    t_release_cancel_with_debt,
    t_release_guard,
    t_serializer_sync,
    t_resolve_variants,
]:
    case(fn.__name__, fn)

print("\n================ SUMMARY ================")
failed = [r for r in RESULTS if not r[1]]
print(f"total={len(RESULTS)} passed={len(RESULTS)-len(failed)} failed={len(failed)}")
for name, ok, detail in RESULTS:
    if not ok:
        print("FAILED:", name, "|", detail)
