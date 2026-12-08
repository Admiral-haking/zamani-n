import re

from django.db import migrations


FA_TO_EN = str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789")
FILLER_WORDS = ("درصد", "گرمی", "کیلویی")


def signature(name):
    text = str(name or "").translate(FA_TO_EN).lower()
    for word in FILLER_WORDS:
        text = text.replace(word, "")
    text = re.sub(r"[٪%\s\-_.،,]", "", text)
    digits = "|".join(sorted(re.findall(r"\d+", text)))
    word_part = re.sub(r"\d+", "", text)
    return word_part + "|" + digits


def add_standard_products(apps, schema_editor):
    """فقط محصولات استاندارد دارای وزن ساخته میشوند؛ محصول خام «همبرگر ۹۰ درصد» حذف شد."""
    Product = apps.get_model("products", "Product")
    Category = apps.get_model("products", "Category")
    cat = Category.objects.filter(name__icontains="همبرگر").first()

    existing = {signature(p.name) for p in Product.objects.all()}

    standard_products = [
        {"code": "ZB-90-100", "name": "همبرگر ۹۰٪ ۱۰۰ گرمی", "weight": 100, "meat_percent": 90, "base_price": 380000, "pack_per_carton": 20},
        {"code": "ZB-90-120", "name": "همبرگر ۹۰٪ ۱۲۰ گرمی", "weight": 120, "meat_percent": 90, "base_price": 380000, "pack_per_carton": 20},
        {"code": "ZB-90-125", "name": "همبرگر ۹۰٪ ۱۲۵ گرمی", "weight": 125, "meat_percent": 90, "base_price": 380000, "pack_per_carton": 20},
        {"code": "ZB-90-150", "name": "همبرگر ۹۰٪ ۱۵۰ گرمی", "weight": 150, "meat_percent": 90, "base_price": 456000, "pack_per_carton": 17},
        {"code": "ZB-90-180", "name": "همبرگر ۹۰٪ ۱۸۰ گرمی", "weight": 180, "meat_percent": 90, "base_price": 559000, "pack_per_carton": 13},
        {"code": "ZB-60-100", "name": "همبرگر ۶۰٪ ۱۰۰ گرمی", "weight": 100, "meat_percent": 60, "base_price": 199000, "pack_per_carton": 20},
        {"code": "ZB-60-125", "name": "همبرگر ۶۰٪ ۱۲۵ گرمی", "weight": 125, "meat_percent": 60, "base_price": 199000, "pack_per_carton": 20},
        {"code": "ZB-ST90", "name": "استیک ۹۰٪", "weight": 100, "meat_percent": 90, "base_price": 420000, "pack_per_carton": 10},
        {"code": "ZB-ST60", "name": "استیک ۶۰٪", "weight": 100, "meat_percent": 60, "base_price": 320000, "pack_per_carton": 10},
        {"code": "ZB-ST-SP", "name": "استیک ویژه", "weight": 100, "meat_percent": 90, "base_price": 460000, "pack_per_carton": 10},
        {"code": "ZB-RB", "name": "رست بیف کیلویی", "weight": 1000, "meat_percent": 90, "base_price": 800000, "pack_per_carton": 1},
    ]
    for sp in standard_products:
        sig = signature(sp["name"])
        if sig in existing:
            continue
        if Product.objects.filter(code=sp["code"]).exists():
            continue
        Product.objects.create(
            code=sp["code"],
            name=sp["name"],
            weight=sp["weight"],
            meat_percent=sp["meat_percent"],
            base_price=sp["base_price"],
            pack_per_carton=sp["pack_per_carton"],
            is_active=True,
            category=cat,
        )
        existing.add(sig)


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("products", "0009_productdiscount_customer_and_more"),
    ]

    operations = [
        migrations.RunPython(add_standard_products, noop_reverse),
    ]
