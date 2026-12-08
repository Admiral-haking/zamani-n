"""ابزارهای مشترک محصولات.

این ماژول فقط منطق خالص دارد تا هم لایه سفارش و هم لایه سریالایزر بتوانند
بدون وابستگی حلقه‌ای از یک قاعده واحد برای تطبیق نام محصول استفاده کنند.
"""

import re

_PERSIAN_DIGITS = str.maketrans(
    "۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩",
    "01234567890123456789",
)


def normalize_digits(value):
    """ارقام فارسی/عربی را به لاتین تبدیل می‌کند."""
    return str(value or "").translate(_PERSIAN_DIGITS)


def normalize_product_name(value):
    """نام محصول را برای تطبیق بین کاتالوگ و کد تخفیف نرمال می‌کند.

    نمونه‌ها:
        «همبرگر ۹۰٪ ۱۲۰ گرمی» -> «همبرگر90120»
        «همبرگر 90 درصد 120 گرمی» -> «همبرگر90120»
        «همبرگر 90% 120 گرم» -> «همبرگر90120»

    حذف «درصد»، «٪»، «%»، «گرمی» و «گرم» باعث می‌شود نام‌هایی که منشی با
    علامت درصد و ارقام فارسی ثبت کرده است با نام واقعی کاتالوگ یکی شوند.
    """

    text = str(value or "").strip().lower()
    text = text.translate(_PERSIAN_DIGITS)

    # یکسان‌سازی حروف عربی/فارسی و نیم‌فاصله
    text = text.replace("ي", "ی").replace("ك", "ک").replace("\u200c", " ")

    # یکسان‌سازی نوشتار درصد و واحد وزن
    text = text.replace("درصد", " ")
    text = text.replace("٪", " ")
    text = text.replace("%", " ")
    text = text.replace("گرمی", " ")
    text = text.replace("گرم", " ")

    # حذف جداکننده‌ها و فاصله‌ها برای تطبیق مقاوم
    text = re.sub(r"[\s\-_/]+", " ", text)
    return text.replace(" ", "")


def product_names_match(first, second):
    """آیا دو نام محصول به شکل نرمال‌شده به هم مربوط هستند؟

    علاوه بر برابری کامل، حالت‌هایی مثل «رست بیف یک کیلویی» و «رست بیف»
    را نیز می‌پذیرد؛ ولی از تطبیق خیلی کوتاه جلوگیری می‌کند تا محصول
    اشتباه انتخاب نشود.
    """

    a = normalize_product_name(first)
    b = normalize_product_name(second)
    if not a or not b:
        return False
    if a == b:
        return True
    shorter, longer = (a, b) if len(a) <= len(b) else (b, a)
    return len(shorter) >= 4 and shorter in longer
