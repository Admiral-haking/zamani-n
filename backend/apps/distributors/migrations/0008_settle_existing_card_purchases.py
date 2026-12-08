from django.db import migrations
from django.utils import timezone


def settle_existing_card_purchases(apps, schema_editor):
    """Legacy CARD purchases confirmed before auto-settling was added.

    Card-to-card receipts approved by the secretary mean the invoice is already
    paid; older rows can still carry an unpaid balance, so normalize them here.
    """
    Purchase = apps.get_model('distributors', 'DistributorPurchase')

    for purchase in Purchase.objects.filter(payment_method='CARD', status='CONFIRMED'):
        total = purchase.total_amount or 0
        paid = purchase.paid_amount or 0
        if paid >= total and purchase.is_settled:
            continue

        purchase.paid_amount = total
        purchase.is_settled = True
        if not purchase.settled_at:
            purchase.settled_at = timezone.now()
        if not purchase.settlement_note:
            purchase.settlement_note = 'تسویه از طریق کارت به کارت و تأیید منشی'
        purchase.save(update_fields=[
            'paid_amount',
            'is_settled',
            'settled_at',
            'settlement_note',
            'updated_at',
        ])


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('distributors', '0007_distributor_card_bank_name_and_more'),
    ]

    operations = [
        migrations.RunPython(settle_existing_card_purchases, noop_reverse),
    ]
