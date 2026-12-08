from django.db import migrations, models


def backfill_delivered_at(apps, schema_editor):
    Order = apps.get_model("orders", "Order")
    Order.objects.filter(status="DELIVERED", delivered_at__isnull=True).update(
        delivered_at=models.F("updated_at")
    )


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("orders", "0013_order_discount_amount_order_discount_code"),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="delivered_at",
            field=models.DateTimeField(
                blank=True,
                null=True,
                verbose_name="زمان تحویل گرفته شدن توسط مشتری",
            ),
        ),
        migrations.RunPython(backfill_delivered_at, noop),
    ]
