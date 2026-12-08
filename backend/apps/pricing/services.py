import re
from decimal import Decimal, InvalidOperation

from apps.distributors.models import Distributor
from apps.products.models import Product

from .models import DistributorPrice, ProductPrice


# ارقام فارسی/عربی → انگلیسی
_DIGITS_TABLE = str.maketrans(
    "۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩",
    "01234567890123456789",
)

# واژه‌هایی که در نام‌گذاری فرانت و بک‌اند جابه‌جا/متفاوت هستند
_FILLER_WORDS = ("درصد", "گرمی", "کیلویی", "کیلو")


def to_english_digits(value):
    """تبدیل ارقام فارسی و عربی به انگلیسی."""
    return str(value or "").translate(_DIGITS_TABLE)


def normalize_product_name(value):
    """نرمال‌سازی نام محصول برای تطبیق قیمت‌های اختصاصی مشتری.

    نام‌ها در سایت مادر و دیتابیس دقیقاً یکسان نیستند؛ مثلاً:
      «همبرگر ۱۰۰ گرمی ۹۰٪»  ↔  «همبرگر 90 درصد 100 گرمی»
    بنابراین ارقام، درصد/گرمی، فاصله‌ها و نویسه‌های عربی یکسان می‌شوند.
    """
    text = to_english_digits(value)
    text = text.replace("ي", "ی").replace("ك", "ک")
    text = text.replace("٪", "").replace("%", "")
    for word in _FILLER_WORDS:
        text = text.replace(word, "")
    text = re.sub(r"[\s\-_.،,ـ]", "", text)
    return text.lower()


def product_name_signature(value):
    """امضای نام محصول: (خانواده، ارقام مرتب‌شده).

    این امضا باعث می‌شود ترتیب ارقام در نام محصول اهمیتی نداشته باشد؛
    «همبرگر ۱۰۰ گرمی ۹۰٪» و «همبرگر ۹۰ درصد ۱۰۰ گرمی» یک امضا بگیرند.
    """
    # ارقام را قبل از حذف فاصله‌ها جدا می‌کنیم تا «۹۰ ۱۰۰» به «۹۰۱۰۰» نچسبد.
    digit_text = to_english_digits(value)
    digit_text = digit_text.replace("٪", " ").replace("%", " ")
    for word in _FILLER_WORDS:
        digit_text = digit_text.replace(word, " ")
    digits = tuple(sorted(int(number) for number in re.findall(r"\d+", digit_text)))

    normalized = normalize_product_name(value)
    family = re.sub(r"\d+", "", normalized)
    return family, digits


def _as_price(value):
    """تبدیل امن مقدار قیمت (عدد/رشته فارسی/با جداکننده) به Decimal."""
    if value is None or value == "":
        return None
    try:
        text = to_english_digits(value)
        text = re.sub(r"[,\s\t\u066b\u066cتومان]", "", text)
        price = Decimal(text)
    except (InvalidOperation, TypeError, ValueError):
        return None
    return price if price > 0 else None


def _lookup_price_list(data, product):
    """یافتن قیمت محصول در دیکشنری price_list/discount_list مشتری."""
    if not isinstance(data, dict) or not data:
        return None

    # کلید ممکن است شناسه محصول باشد
    for key in (product.id, str(product.id)):
        if key in data:
            price = _as_price(data.get(key))
            if price is not None:
                return price

    target_name = normalize_product_name(product.name)
    target_signature = product_name_signature(product.name)

    for raw_name, raw_price in data.items():
        price = _as_price(raw_price)
        if price is None:
            continue

        if normalize_product_name(raw_name) == target_name:
            return price

        # تطبیق فازی فقط برای نام‌هایی که حداقل یک رقم دارند؛ نام‌های
        # بدون رقم (مثل «استیک ویژه») نباید با محصول دیگری اشتباه شوند.
        raw_signature = product_name_signature(raw_name)
        if raw_signature[1] and raw_signature == target_signature:
            return price

    return None


def get_customer_list_price(customer, product):
    """قیمت اختصاصی ثبت‌شده در پروفایل مشتری (price_list/discount_list).

    اگر هم قیمت عادی و هم قیمت تخفیف‌دار وجود داشته باشد، مبلغ کمتر
    (تخفیف واقعی) انتخاب می‌شود.
    """
    if customer is None:
        return None

    regular = _lookup_price_list(getattr(customer, "price_list", None), product)
    discounted = _lookup_price_list(getattr(customer, "discount_list", None), product)

    prices = [price for price in (regular, discounted) if price is not None]
    return min(prices) if prices else None


class PricingSelector:
    """کوئری‌های قیمت‌گذاری"""

    @staticmethod
    def distributor_shop(distributor):
        """قیمت‌های فروشگاه یک پخش‌کننده"""
        return DistributorPrice.objects.filter(
            distributor=distributor
        ).select_related("product", "distributor")

    @staticmethod
    def all_prices():
        return DistributorPrice.objects.select_related(
            "product", "distributor"
        ).all()

    # ---------- سازگاری با کد قدیمی (per-customer، منسوخ) ----------

    @staticmethod
    def customer_prices(customer):
        return ProductPrice.objects.filter(
            customer=customer
        ).select_related(
            "product",
            "customer"
        )


def get_product_price(customer, product: Product):
    """
    قیمت مؤثر محصول برای مشتری (اولویت‌دار):

    1. قیمت دستی ثبت‌شده برای همین مشتری در ProductPrice
    2. قیمت اختصاصی مشتری در Customer.price_list / discount_list
    3. قیمت فروشگاه پخش‌کننده معرف مشتری
    4. قیمت پایه شرکت (fallback)
    """

    pp = (
        ProductPrice.objects
        .filter(customer=customer, product=product)
        .first()
    )
    if pp is not None:
        if pp.discount_price and pp.discount_price > 0:
            return pp.discount_price
        if pp.price and pp.price > 0:
            return pp.price

    list_price = get_customer_list_price(customer, product)
    if list_price is not None:
        return list_price

    distributor = getattr(customer, "distributor", None)

    if distributor is not None:

        shop_price = (
            DistributorPrice.objects
            .filter(distributor=distributor, product=product)
            .values_list("price", flat=True)
            .first()
        )

        if shop_price is not None and shop_price > 0:
            return shop_price

    return product.base_price


def has_customer_price(customer, product: Product):
    """آیا برای این مشتری قیمتِ مشخصی (غیر از قیمت پایه شرکت) ثبت شده است؟

    قیمت پایهٔ محصول نباید محصول را برای مشتری «موجود» جلوه دهد؛ اگر منشی/
    پخشکننده قیمتی برای مشتری ثبت نکرده باشد، محصول ناموجود محسوب میشود.
    """
    if customer is None:
        return False

    pp = (
        ProductPrice.objects
        .filter(customer=customer, product=product)
        .first()
    )
    if pp is not None and (
        (pp.discount_price and pp.discount_price > 0)
        or (pp.price and pp.price > 0)
    ):
        return True

    if get_customer_list_price(customer, product) is not None:
        return True

    distributor = getattr(customer, "distributor", None)
    if distributor is not None:
        shop_price = (
            DistributorPrice.objects
            .filter(distributor=distributor, product=product)
            .values_list("price", flat=True)
            .first()
        )
        if shop_price is not None and shop_price > 0:
            return True

    return False
