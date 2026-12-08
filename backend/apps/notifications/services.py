"""سرویس‌های کمکی اعلان‌ها (بدون وابستگی به فرانت)."""

from .models import Notification


def notify_user(user_id, title, message, type=None):
    """ارسال اعلان به یک کاربر؛ خطا هرگز مسیر اصلی را نمی‌شکند."""
    if not user_id:
        return None
    try:
        return Notification.objects.create(
            user_id=user_id,
            title=title,
            message=message,
            type=type or Notification.Type.MESSAGE,
        )
    except Exception:
        return None


def notify_role(role, title, message, type=None):
    """ارسال اعلان به همه کاربران فعالِ یک نقش."""
    try:
        from apps.accounts.models import User

        user_ids = list(
            User.objects
            .filter(role=role, is_active=True)
            .values_list("id", flat=True)
        )
    except Exception:
        return []

    results = []
    for user_id in user_ids:
        sent = notify_user(user_id, title, message, type=type)
        if sent is not None:
            results.append(sent)
    return results


def notify_secretaries(title, message, type=None):
    return notify_role("SECRETARY", title, message, type=type)


def notify_customer(customer, title, message, type=None):
    return notify_user(getattr(customer, "user_id", None), title, message, type=type)


def notify_distributor(customer, title, message, type=None):
    """اطلاع به پخش‌کننده معرفِ یک مشتری (اگر وجود داشته باشد)."""
    distributor = getattr(customer, "distributor", None)
    user_id = getattr(distributor, "user_id", None) if distributor else None
    return notify_user(user_id, title, message, type=type)
