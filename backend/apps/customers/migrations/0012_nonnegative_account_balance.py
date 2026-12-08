from django.db import migrations, models


def clamp_negative_balances(apps, schema_editor):
    Customer = apps.get_model("customers", "Customer")
    CustomerBackup = apps.get_model("customers", "CustomerBackup")
    Customer.objects.filter(account_balance__lt=0).update(account_balance=0)
    CustomerBackup.objects.filter(account_balance__lt=0).update(account_balance=0)


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("customers", "0011_publicregistration"),
    ]

    operations = [
        migrations.RunPython(clamp_negative_balances, noop),
        migrations.AddConstraint(
            model_name="customer",
            constraint=models.CheckConstraint(
                check=models.Q(account_balance__gte=0),
                name="customer_balance_nonnegative",
            ),
        ),
        migrations.AddConstraint(
            model_name="customerbackup",
            constraint=models.CheckConstraint(
                check=models.Q(account_balance__gte=0),
                name="customerbackup_balance_nonnegative",
            ),
        ),
    ]
