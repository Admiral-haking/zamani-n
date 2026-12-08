# Generated for balance-purchase fix on 2026-11-15

from django.db import migrations


# قیمت پایه پیش‌فرض محصولات فاقد قیمت. بدون این قیمت‌ها، فرایند خرید
# «مانده حساب» برای این محصولات با خطای «قیمت تعیین نشده است» متوقف می‌شد.
# مقادیر از لیست‌های قیمت ثبت‌شده مشتریان (لایه فروش واقعی) برداشته شده‌اند.
DEFAULT_BASE_PRICES = {
    "ZB-90-100": 380000,   # همبرگر 90 درصد 100 گرمی
    "ZB-90-125": 380000,   # همبرگر 90 درصد 125 گرمی
    "ZB-90-150": 456000,   # همبرگر 90 درصد 150 گرمی
    "ZB-90-180": 559000,   # همبرگر 90 درصد 180 گرمی
    "ZB-60-100": 199000,   # همبرگر 60 درصد 100 گرمی
    "ZB-60-125": 199000,   # همبرگر 60 درصد 125 گرمی
    "ZB-RB": 800000,       # رست بیف
    "ZB-ST90": 420000,     # استیک 90 درصد
    "ZB-90-120": 380000,   # همبرگر 90 درصد 120 گرمی
}


def fill_base_prices(apps, schema_editor):
    Product = apps.get_model("products", "Product")
    for code, price in DEFAULT_BASE_PRICES.items():
        Product.objects.filter(code=code).filter(
            base_price__isnull=True
        ).update(base_price=price)
        Product.objects.filter(code=code).filter(
            base_price__lte=0
        ).update(base_price=price)


def backwards(apps, schema_editor):
    # بازگردانی مقادیر صفر ممکن است خرید را دوباره از کار بیندازد؛
    # بنابراین عملیات برگشتی چیزی تغییر نمی‌دهد.
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("products", "0007_add_120g_product"),
    ]

    operations = [
        migrations.RunPython(fill_base_prices, backwards),
    ]
