# Generated for the manual, confirmed-by-secretary inventory workflow.

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("inventory", "0003_add_package_carton_qty"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AlterField(
            model_name="inventorylog",
            name="direction",
            field=models.CharField(
                choices=[
                    ("+", "ورود"),
                    ("-", "خروج"),
                    ("=", "تایید موجودی"),
                ],
                default="+",
                max_length=4,
            ),
        ),
        migrations.AddField(
            model_name="inventorylog",
            name="note",
            field=models.CharField(
                blank=True, default="", max_length=150, verbose_name="توضیح"
            ),
        ),
        migrations.AddField(
            model_name="inventory",
            name="confirmed_by",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="inventory_confirmations",
                to=settings.AUTH_USER_MODEL,
                verbose_name="تایید کننده موجودی",
            ),
        ),
        migrations.AddField(
            model_name="inventory",
            name="confirmed_at",
            field=models.DateTimeField(
                blank=True, null=True, verbose_name="زمان تایید موجودی"
            ),
        ),
    ]
