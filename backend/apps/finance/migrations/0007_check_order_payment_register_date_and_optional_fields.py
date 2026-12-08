# Generated manually for cheque workflow enhancements

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('finance', '0006_transaction_order'),
        ('orders', '0013_order_discount_amount_order_discount_code'),
        ('payments', '0004_paymentreceipt'),
    ]

    operations = [
        migrations.AddField(
            model_name='check',
            name='order',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='checks', to='orders.order'),
        ),
        migrations.AddField(
            model_name='check',
            name='payment',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='checks', to='payments.payment'),
        ),
        migrations.AddField(
            model_name='check',
            name='register_date',
            field=models.DateField(blank=True, null=True, verbose_name='تاریخ ثبت چک'),
        ),
        migrations.AlterField(
            model_name='check',
            name='check_number',
            field=models.CharField(blank=True, default='', max_length=100),
        ),
        migrations.AlterField(
            model_name='check',
            name='bank_name',
            field=models.CharField(blank=True, default='', max_length=100),
        ),
        migrations.AlterField(
            model_name='check',
            name='issue_date',
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AlterField(
            model_name='check',
            name='registered_by',
            field=models.CharField(choices=[('ADMIN', 'Admin'), ('SECRETARY', 'Secretary'), ('DISTRIBUTOR', 'Distributor'), ('CUSTOMER', 'Customer')], default='SECRETARY', max_length=20, verbose_name='ثبت‌کننده'),
        ),
    ]
