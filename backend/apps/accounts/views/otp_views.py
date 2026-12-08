import re
import secrets
from datetime import timedelta
import logging

from django.conf import settings
from django.utils import timezone

from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import PhoneOTP
from apps.sms.models import SmsMessage
from apps.sms.services import send_otp_result


logger = logging.getLogger(__name__)


OTP_TTL_SECONDS = 120
OTP_RESEND_SECONDS = 60
OTP_MAX_ATTEMPTS = 5

_DIGITS_TABLE = str.maketrans(
    "۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩",
    "01234567890123456789",
)


def normalize_phone(value):
    """شماره موبایل را به قالب 09xxxxxxxxx تبدیل می‌کند."""
    phone = str(value or "").strip().translate(_DIGITS_TABLE)
    phone = re.sub(r"[\s\-()]", "", phone)

    if phone.startswith("+98"):
        phone = "0" + phone[3:]
    elif phone.startswith("0098"):
        phone = "0" + phone[4:]
    elif phone.startswith("98") and len(phone) == 12:
        phone = "0" + phone[2:]

    return phone


def _invalid_phone_response():
    return Response(
        {"error": "شماره موبایل معتبر نیست؛ شماره باید با 09 شروع شود و 11 رقم باشد."},
        status=status.HTTP_400_BAD_REQUEST,
    )


class SendOTPView(APIView):
    """ارسال کد تایید ۴ رقمی برای ثبت‌نام مشتری."""

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        phone = normalize_phone(request.data.get("phone"))

        if not re.fullmatch(r"09\d{9}", phone):
            return _invalid_phone_response()

        now = timezone.now()
        latest = (
            PhoneOTP.objects
            .filter(phone=phone)
            .order_by("-created_at")
            .first()
        )

        if latest is not None:
            elapsed = (now - latest.created_at).total_seconds()
            if elapsed < OTP_RESEND_SECONDS:
                remaining = int(OTP_RESEND_SECONDS - elapsed)
                return Response(
                    {
                        "error": (
                            f"کد تایید قبلاً ارسال شده است؛ "
                            f"{remaining} ثانیه دیگر دوباره تلاش کنید."
                        )
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )

        code = f"{secrets.randbelow(10000):04d}"

        # فقط آخرین کد برای هر شماره معتبر است.
        PhoneOTP.objects.filter(phone=phone).delete()
        PhoneOTP.objects.create(
            phone=phone,
            code=code,
            expires_at=now + timedelta(seconds=OTP_TTL_SECONDS),
        )

        # ارسال واقعی کد تایید از طریق درگاه پیامک
        sms = SmsMessage.objects.create(
            phone=phone,
            subject="کد تایید ثبت‌نام",
            body=f"کد تایید ثبت‌نام شما در زمانی برگر: {code}",
            status=SmsMessage.Status.LOGGED,
        )
        result = send_otp_result(phone, code)
        sms.provider = result.provider
        sms.provider_message_id = result.message_id
        sms.error_message = result.error
        sms.status = SmsMessage.Status.SENT if result.ok else SmsMessage.Status.FAILED
        sms.save(update_fields=[
            "provider", "provider_message_id", "error_message", "status",
        ])

        if not result.ok:
            logger.error("OTP SMS failed for %s: %s", phone, result.error)
            PhoneOTP.objects.filter(phone=phone).delete()
            return Response(
                {
                    "error": (
                        "ارسال پیامک کد تایید ناموفق بود؛ "
                        "لطفاً چند دقیقه دیگر دوباره تلاش کنید."
                    )
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        data = {
            "message": "کد تایید ارسال شد.",
            "expires_in": OTP_TTL_SECONDS,
        }
        if settings.DEBUG and settings.SMS_DEBUG_SHOW_CODE:
            data["debug_code"] = code

        return Response(data, status=status.HTTP_200_OK)


class VerifyOTPView(APIView):
    """بررسی کد تایید پیامکی."""

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        phone = normalize_phone(request.data.get("phone"))
        code = str(request.data.get("code") or "").strip().translate(_DIGITS_TABLE)

        if not re.fullmatch(r"09\d{9}", phone):
            return _invalid_phone_response()

        if not re.fullmatch(r"\d{4}", code):
            return Response(
                {"error": "کد تایید باید ۴ رقم باشد."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        otp = (
            PhoneOTP.objects
            .filter(phone=phone)
            .order_by("-created_at")
            .first()
        )

        if otp is None or otp.expires_at <= timezone.now():
            return Response(
                {"error": "کد تایید منقضی شده است؛ لطفاً دوباره کد بگیرید."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if otp.attempts >= OTP_MAX_ATTEMPTS:
            return Response(
                {"error": "تعداد تلاش‌های اشتباه زیاد است؛ لطفاً کد جدید بگیرید."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if otp.code != code:
            otp.attempts += 1
            otp.save(update_fields=["attempts"])
            return Response(
                {"error": "کد تایید اشتباه است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        otp.is_verified = True
        otp.save(update_fields=["is_verified"])

        return Response(
            {
                "message": "شماره موبایل با موفقیت تایید شد.",
                "verified": True,
            },
            status=status.HTTP_200_OK,
        )
