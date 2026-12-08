from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('distributors', '0005_distributorpurchase_payment_method_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='distributorpurchase',
            name='paid_amount',
            field=models.DecimalField(decimal_places=0, default=0, max_digits=12, verbose_name='مبلغ تسویه شده'),
        ),
        migrations.AddField(
            model_name='distributorpurchase',
            name='is_settled',
            field=models.BooleanField(default=False, verbose_name='تسویه شده'),
        ),
        migrations.AddField(
            model_name='distributorpurchase',
            name='settled_at',
            field=models.DateTimeField(blank=True, null=True, verbose_name='زمان تسویه'),
        ),
        migrations.AddField(
            model_name='distributorpurchase',
            name='settlement_note',
            field=models.TextField(blank=True, default='', verbose_name='یادداشت تسویه'),
        ),
    ]
