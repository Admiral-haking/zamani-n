# backend/apps/payments/services.py
"""
سرویس اتصال به درگاه پرداخت زرین‌پال (API نسخه ۴)
برای پرداخت آنلاین مشتریان هنگام تسویه سبد خرید.
"""

import requests

from django.conf import settings


def save_payment_receipts(payment, files, set_primary=True):
    """ذخیره چند رسید برای یک پرداخت و نگه‌داشتن اولین فایل در فیلد قدیمی."""
    from .models import PaymentReceipt

    saved = []
    for index, uploaded in enumerate(files or []):
        if not uploaded:
            continue
        receipt = PaymentReceipt.objects.create(
            payment=payment,
            file=uploaded,
            original_name=getattr(uploaded, "name", "") or "",
        )
        saved.append(receipt)

    if saved and set_primary and not payment.receipt:
        # فقط نام فایل ذخیره‌شده را در فیلد قدیمی نگه می‌داریم تا فایل
        # دوباره روی دیسک نوشته نشود.
        payment.receipt.name = saved[0].file.name
        payment.save(update_fields=["receipt"])

    return saved


def _dedupe_uploaded_files(files):
    unique = []
    seen = set()
    for item in files or []:
        signature = (getattr(item, "name", ""), getattr(item, "size", 0))
        if signature in seen:
            continue
        seen.add(signature)
        unique.append(item)
    return unique


def collect_request_receipts(request, keys=None):
    """جمع‌آوری فایل‌های رسید از درخواست (پشتیبانی از کلیدهای مختلف)."""
    files = []
    for key in (keys or ("receipts", "receipt", "files", "file")):
        files.extend(request.FILES.getlist(key) or [])
    return _dedupe_uploaded_files(files)


class ZarinpalService:
    """کلاینت ساده زرین‌پال با پشتیبانی از حالت تست (Sandbox)"""

    @staticmethod
    def _gate_base() -> str:
        if settings.ZARINPAL_SANDBOX:
            return "https://sandbox.zarinpal.com"
        return "https://payment.zarinpal.com"

    @staticmethod
    def _headers():
        return {"Content-Type": "application/json", "Accept": "application/json"}

    @classmethod
    def request_payment(cls, amount: int, description: str, email=None, mobile=None):
        """درخواست شروع پرداخت. در صورت موفقیت (authority, payment_url) و در خطا (None, None)"""
        url = f"{cls._gate_base()}/pg/v4/payment/request.json"
        payload = {
            "merchant_id": settings.ZARINPAL_MERCHANT_ID,
            "amount": int(amount),
            "callback_url": settings.ZARINPAL_CALLBACK_URL,
            "description": description[:255] if description else "خرید از فروشگاه زمانی",
        }
        metadata = {}
        if email:
            metadata["email"] = email
        if mobile:
            metadata["mobile"] = mobile
        if metadata:
            payload["metadata"] = metadata

        try:
            response = requests.post(url, json=payload, headers=cls._headers(), timeout=15)
            data = response.json() or {}
        except Exception as e:
            return None, f"خطا در ارتباط با درگاه پرداخت: {e}"

        result = data.get("data") or {}
        errors = data.get("errors") or {}

        if result.get("code") == 100 and result.get("authority"):
            return result["authority"], cls.payment_url(result["authority"])

        code = result.get("code", errors.get("code", "unknown"))
        message = result.get("message", errors.get("message", "خطا در ارتباط با درگاه پرداخت"))
        return None, f"{code} - {message}"

    @staticmethod
    def payment_url(authority: str) -> str:
        return f"{ZarinpalService._gate_base()}/pg/StartPay/{authority}"

    @classmethod
    def verify_payment(cls, authority: str, amount: int):
        """تأیید نهایی پرداخت. (success, ref_id, message)"""
        url = f"{cls._gate_base()}/pg/v4/payment/verify.json"
        payload = {
            "merchant_id": settings.ZARINPAL_MERCHANT_ID,
            "amount": int(amount),
            "authority": authority,
        }

        try:
            response = requests.post(url, json=payload, headers=cls._headers(), timeout=20)
            data = response.json() or {}
        except Exception:
            return False, None, "خطا در ارتباط با درگاه پرداخت"

        result = data.get("data") or {}
        errors = data.get("errors") or {}

        if result.get("code") == 100 and result.get("ref_id"):
            return True, result["ref_id"], None

        code = result.get("code", errors.get("code", "unknown"))
        message = result.get("message", errors.get("message", "پرداخت تأیید نشد"))
        return False, None, f"{code} - {message}"