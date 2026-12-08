from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('orders', '0011_orderitem_unit'),
    ]

    operations = [
        migrations.AddField(
            model_name='order',
            name='settlement_amount',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=12, verbose_name='مبلغ تسویه درخواستی مشتری'),
        ),
        migrations.AddField(
            model_name='order',
            name='settlement_confirmed_amount',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=12, verbose_name='مبلغ تسویه تأییدشده توسط فروشنده'),
        ),
    ]
