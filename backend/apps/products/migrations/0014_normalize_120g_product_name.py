from django.db import migrations
from django.utils import timezone


PRODUCT_CODE = "ZB-90-120"
OLD_NAME = "همبرگر 90 درصد 120 گرمی"
NEW_NAME = "همبرگر ۹۰٪ ۱۲۰ گرمی"


def normalize_120g_product_name(apps, schema_editor):
    """نام محصول ۱۲۰ گرمی را با بقیه محصولات هم‌شکل می‌کند.

    مهاجرت 0007 این محصول را با ارقام انگلیسی و «درصد» ساخته بود؛
    بقیه محصولات از ارقام فارسی و «٪» استفاده می‌کنند.
    """
    Product = apps.get_model("products", "Product")
    Product.objects.filter(
        code=PRODUCT_CODE,
        name=OLD_NAME,
    ).update(
        name=NEW_NAME,
        updated_at=timezone.now(),
    )


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("products", "0013_restore_mother_site_products"),
    ]

    operations = [
        migrations.RunPython(
            normalize_120g_product_name,
            noop_reverse,
        ),
    ]
