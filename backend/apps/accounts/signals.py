from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.accounts.models import User
from apps.common.names import display_name
from apps.customers.models import Customer
from apps.distributors.models import Distributor


@receiver(post_save, sender=User)
def create_role_profiles(sender, instance, created, **kwargs):
    """
    پس از ثبت‌نام، پروفایل متناسب با نقش به صورت خودکار ساخته می‌شود تا
    دسترسی‌های customer_profile و distributor_profile همیشه معتبر باشند.
    """
    if not created:
        return

    if instance.role == User.Role.CUSTOMER:
        Customer.objects.get_or_create(
            user=instance,
            defaults={"phone": _unique_phone(instance)},
        )

    elif instance.role == User.Role.DISTRIBUTOR:
        Distributor.objects.get_or_create(
            user=instance,
            defaults={
                "full_name": display_name(instance),
                "phone": _unique_phone(instance),
            },
        )


def _unique_phone(user):
    """Customer.phone و Distributor.phone یکتا هستند (حداکثر ۱۱ کاراکتر)؛
    در نبود یا تکرار شماره، یک شماره جایگزین یکتا و ۱۱ رقمی تولید می‌شود."""
    import random
    from uuid import uuid4

    if user.phone:
        phone_taken_customer = Customer.objects.filter(phone=user.phone).exists()
        phone_taken_distributor = Distributor.objects.filter(
            phone=user.phone
        ).exists()
        if not phone_taken_customer and not phone_taken_distributor:
            return user.phone
    # شماره موقت ۱۱ رقمی (پیشوند 9) که با شماره‌های واقعی تداخل نکند
    for _ in range(20):
        candidate = "9" + "".join(random.choices("0123456789", k=10))
        taken = (
            Customer.objects.filter(phone=candidate).exists()
            or Distributor.objects.filter(phone=candidate).exists()
        )
        if not taken:
            return candidate
    return "9" + str(uuid4().int % 10_000_000_000).zfill(10)
