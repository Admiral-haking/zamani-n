from django.db import migrations


BARE_NAMES = ["همبرگر ۹۰ درصد", "همبرگر 90 درصد"]


def remove_bare_hamburger(apps, schema_editor):
    Product = apps.get_model("products", "Product")
    Customer = apps.get_model("customers", "Customer")

    bare = Product.objects.filter(name__in=BARE_NAMES)
    # فقط محصول خام بدون وزن حذف شود؛ محصولات دارای وزن دستنخورده باقی میمانند
    for product in bare:
        has_history = (
            getattr(product, "orderitem_set", None) and product.orderitem_set.exists()
        ) or (
            getattr(product, "cartitem_set", None) and product.cartitem_set.exists()
        )
        if has_history:
            product.is_active = False
            product.save(update_fields=["is_active"])
        else:
            product.delete()

    # کلیدهای قدیمی لیست قیمت مشتریان هم پاک شوند (در صورت وجود)
    for customer in Customer.objects.all():
        changed = False
        for field in ("price_list", "discount_list"):
            data = getattr(customer, field, None) or {}
            if any(name in data for name in BARE_NAMES):
                for name in BARE_NAMES:
                    data.pop(name, None)
                setattr(customer, field, data)
                changed = True
        if changed:
            customer.save(update_fields=["price_list", "discount_list"])


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("products", "0010_add_hamburger_90_base"),
        ("customers", "0011_publicregistration"),
    ]

    operations = [
        migrations.RunPython(remove_bare_hamburger, noop_reverse),
    ]
