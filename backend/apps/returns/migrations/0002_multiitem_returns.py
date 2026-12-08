# Generated for multi-item returns on 2026-11-15

import django.db.models.deletion
from django.db import migrations, models


def convert_legacy_rows(apps, schema_editor):
    """هر درخواست مرجوعی قدیمی (تک‌محصولی) را به یک ردیف اقلام تبدیل می‌کند."""
    ReturnRequest = apps.get_model('returns', 'ReturnRequest')
    ReturnRequestItem = apps.get_model('returns', 'ReturnRequestItem')
    Product = apps.get_model('products', 'Product')

    for request in ReturnRequest.objects.all().exclude(
        pk__in=ReturnRequestItem.objects.values_list('return_request_id', flat=True)
    ):
        product = None
        name = (request.product_name or '').strip()
        if name:
            product = Product.objects.filter(name=name).first()
        ReturnRequestItem.objects.create(
            return_request=request,
            product=product,
            product_name=name,
            unit='package',
            quantity=request.quantity or 1,
        )


class Migration(migrations.Migration):

    dependencies = [
        ('returns', '0001_initial'),
        ('products', '0007_add_120g_product'),
    ]

    operations = [
        migrations.AddField(
            model_name='returnrequest',
            name='review_note',
            field=models.TextField(blank=True, default=''),
        ),
        migrations.AddField(
            model_name='returnrequest',
            name='reviewed_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='returnrequest',
            name='reviewed_by',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='reviewed_return_requests',
                to='accounts.user',
            ),
        ),
        migrations.CreateModel(
            name='ReturnRequestItem',
            fields=[
                (
                    'id',
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name='ID',
                    ),
                ),
                ('product_name', models.CharField(blank=True, default='', max_length=255)),
                (
                    'unit',
                    models.CharField(
                        choices=[('package', 'بسته'), ('carton', 'کارتن')],
                        default='package',
                        max_length=20,
                    ),
                ),
                ('quantity', models.PositiveIntegerField(default=1)),
                (
                    'replacement_unit',
                    models.CharField(
                        blank=True,
                        choices=[('package', 'بسته'), ('carton', 'کارتن')],
                        default='package',
                        max_length=20,
                    ),
                ),
                (
                    'replacement_quantity',
                    models.PositiveIntegerField(blank=True, null=True),
                ),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                (
                    'product',
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name='return_items',
                        to='products.product',
                    ),
                ),
                (
                    'replacement_product',
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name='replacement_return_items',
                        to='products.product',
                    ),
                ),
                (
                    'return_request',
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name='items',
                        to='returns.returnrequest',
                    ),
                ),
            ],
        ),
        migrations.RunPython(convert_legacy_rows, migrations.RunPython.noop),
    ]
