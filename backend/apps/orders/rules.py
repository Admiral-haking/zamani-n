"""قواعد حسابداری فروشگاه (تک منبع حقیقت برای فرانت و بکاند).

هر تغییری در این اعداد باید همزمان در پنلها هم اعمال شود؛ بنابراین مقادیر
از این ماژول در پاسخ API هم برگردانده میشوند تا فرانت بهصورت پویا هماهنگ بماند.
"""

from decimal import Decimal


# حداقل مبلغ/آستانه برای مانده حساب و ایجاد بدهی:
# طبق فرآیند حسابداری، «مانده حساب» فقط برای خریدهای بالای 3,000,000 تومان مجاز است.
MIN_BALANCE_PURCHASE = Decimal("3000000")

# وضعیتهایی که بهعنوان «فروش واقعی» در حسابداری و گزارشها حساب میشوند.
SALES_STATUSES = ("PENDING", "CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED")


def can_create_debt_for_amount(amount):
    """آیا برای این مبلغ میتوان مانده حساب/بدهی ایجاد کرد؟ (بالای 3,000,000 تومان)"""
    value = Decimal(str(amount or 0))
    return value > MIN_BALANCE_PURCHASE


# هزینه ارسال برای خریدهای زیر سقف مشخصشده
SHIPPING_FEE = Decimal("130000")

# از این مبلغ به بالا ارسال رایگان است
FREE_SHIPPING_FROM = Decimal("3000000")

# روشهایی که پرداخت آنها با رسید انجام میشود (بهجز پرداخت آنلاین)
RECEIPT_REQUIRED_METHODS = ("CASH", "CARD", "CHECK")


def calculate_shipping(subtotal):
    """هزینه ارسال بر اساس مبلغ کالا (بدون ارسال)."""
    value = Decimal(str(subtotal or 0))
    if value <= 0:
        return Decimal("0")
    if value >= FREE_SHIPPING_FROM:
        return Decimal("0")
    return SHIPPING_FEE


def grand_total(subtotal, shipping=None):
    value = Decimal(str(subtotal or 0))
    ship = calculate_shipping(value) if shipping is None else Decimal(str(shipping or 0))
    return value + ship


def rules_payload():
    """خروجی قابل استفاده در API برای همخوانی فرانت."""
    return {
        "min_balance_purchase": int(MIN_BALANCE_PURCHASE),
        "sales_statuses": list(SALES_STATUSES),
        "shipping_fee": int(SHIPPING_FEE),
        "free_shipping_from": int(FREE_SHIPPING_FROM),
        "receipt_required_methods": list(RECEIPT_REQUIRED_METHODS),
    }
