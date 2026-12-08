from django.db import migrations


PRODUCT_CODE = "ZB-90-120"


def add_120g_product(apps, schema_editor):
    Product = apps.get_model("products", "Product")
    Product.objects.update_or_create(
        code=PRODUCT_CODE,
        defaults={
            "name": "همبرگر 90 درصد 120 گرمی",
            "weight": 120,
            "meat_percent": 90,
            "base_price": 0,
            "pack_per_carton": 20,
            "is_active": True,
        },
    )


def remove_120g_product(apps, schema_editor):
    Product = apps.get_model("products", "Product")
    Product.objects.filter(code=PRODUCT_CODE).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("products", "0006_backfill_product_pack_per_carton"),
    ]

    operations = [
        migrations.RunPython(add_120g_product, remove_120g_product),
    ]
