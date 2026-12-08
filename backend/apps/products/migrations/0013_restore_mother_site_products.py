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


STANDARD_PRODUCTS = [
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


def restore_products(apps, schema_editor):
    Product = apps.get_model("products", "Product")
    Category = apps.get_model("products", "Category")
    category = Category.objects.filter(name__icontains="همبرگر").first()

    existing_codes = set(Product.objects.values_list("code", flat=True))
    existing_signatures = {signature(p.name) for p in Product.objects.all()}

    created = 0
    for spec in STANDARD_PRODUCTS:
        sig = signature(spec["name"])
        if spec["code"] in existing_codes or sig in existing_signatures:
            continue
        Product.objects.create(
            code=spec["code"],
            name=spec["name"],
            weight=spec["weight"],
            meat_percent=spec["meat_percent"],
            base_price=spec["base_price"],
            pack_per_carton=spec["pack_per_carton"],
            is_active=True,
            category=category,
        )
        existing_codes.add(spec["code"])
        existing_signatures.add(sig)
        created += 1

    print("restored %d missing mother-site products" % created)


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("products", "0012_productdiscount_used_order_id"),
    ]

    operations = [
        migrations.RunPython(restore_products, noop_reverse),
    ]
