"""اتصال واقعی به درگاه پیامک فراز اس ام اس (FarazSMS).

مستندات: https://docs.farazsms.com
آدرس پایه: https://api.iranpayamak.com
احراز هویت: هدر ``Api-Key``

- پیامک عادی پنل/گروهی: POST /ws/v1/sms/simple
- کد تایید/پترن: POST /ws/v1/sms/pattern
- فهرست پترن‌ها: GET /ws/v1/patterns

تنظیمات از فایل backend/.env یا متغیرهای محیطی خوانده می‌شود.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import requests
from django.conf import settings


class SmsGatewayError(Exception):
    """خطای قابل نمایش درگاه پیامک."""


@dataclass
class SmsResult:
    ok: bool
    provider: str = ""
    message_id: str = ""
    error: str = ""
    raw: dict = field(default_factory=dict)


def _provider_name() -> str:
    return (getattr(settings, "SMS_PROVIDER", "") or "farazsms").strip().lower()


def _api_key() -> str:
    return (
        getattr(settings, "FARAZSMS_API_KEY", "")
        or getattr(settings, "SMS_API_KEY", "")
        or ""
    ).strip()


def _ensure_api_key() -> str:
    api_key = _api_key()
    if not api_key:
        raise SmsGatewayError(
            "کلید API درگاه فراز اس ام اس تنظیم نشده است. "
            "FARAZSMS_API_KEY را در backend/.env وارد کنید."
        )
    return api_key


def _line_number() -> str:
    return (getattr(settings, "FARAZSMS_LINE_NUMBER", "") or "").strip()


def _number_format() -> str:
    value = (
        getattr(settings, "FARAZSMS_NUMBER_FORMAT", "") or "english"
    ).strip().lower()
    return value if value in ("english", "persian") else "english"


def _timeout() -> int:
    try:
        return int(getattr(settings, "SMS_TIMEOUT", 15) or 15)
    except (TypeError, ValueError):
        return 15


def _faraz_error_text(data: dict) -> str:
    messages = data.get("messages")
    if isinstance(messages, str) and messages.strip():
        return messages.strip()
    if isinstance(messages, list):
        parts = [str(m).strip() for m in messages if str(m).strip()]
        if parts:
            return "؛ ".join(parts)
    if isinstance(messages, dict):
        parts = []
        for key, value in messages.items():
            if isinstance(value, list):
                parts.extend(str(v).strip() for v in value if str(v).strip())
            elif str(value).strip():
                parts.append(str(value).strip())
        if parts:
            return "؛ ".join(parts)
    for key in ("message", "error", "detail"):
        value = data.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return "ارسال پیامک توسط درگاه پذیرفته نشد."


def _faraz_json(path: str, payload: dict[str, Any] | None = None, method: str = "POST") -> dict:
    provider = _provider_name()
    if provider not in ("farazsms", "faraz", "iranpayamak"):
        raise SmsGatewayError(
            f"درگاه پیامک «{provider}» در این نسخه پشتیبانی نمی‌شود."
        )

    api_key = _ensure_api_key()

    url = f"https://api.iranpayamak.com{path}"
    headers = {
        "Api-Key": api_key,
        "Accept": "application/json",
        "Content-Type": "application/json",
    }

    try:
        if method.upper() == "GET":
            response = requests.get(url, headers=headers, timeout=_timeout())
        else:
            response = requests.post(
                url,
                headers=headers,
                json=payload or {},
                timeout=_timeout(),
            )
    except requests.RequestException:
        raise SmsGatewayError("ارتباط با درگاه فراز اس ام اس برقرار نشد.")

    try:
        data = response.json()
    except ValueError:
        raise SmsGatewayError(
            f"پاسخ نامعتبر از درگاه پیامک دریافت شد (HTTP {response.status_code})."
        )

    if not isinstance(data, dict):
        raise SmsGatewayError("پاسخ نامعتبر از درگاه پیامک دریافت شد.")

    status_value = str(data.get("status") or "").strip().lower()
    if response.status_code >= 400 or status_value == "error":
        detail = _faraz_error_text(data)
        raise SmsGatewayError(f"{detail} (HTTP {response.status_code})")

    return data


def _faraz_request(path: str, payload: dict[str, Any] | None = None) -> str:
    """درخواست POST به فراز و برگرداندن شناسه پیام."""
    data = _faraz_json(path, payload=payload, method="POST")
    # فراز اس ام اس در پاسخ موفق، شناسه پیام را در فیلد data برمی‌گرداند.
    message_id = data.get("data")
    if isinstance(message_id, (int, float)):
        return str(int(message_id))
    if isinstance(message_id, str):
        return message_id.strip()
    return ""


def _pattern_code() -> str:
    return (
        getattr(settings, "FARAZSMS_PATTERN_CODE", "")
        or getattr(settings, "FARAZSMS_OTP_PATTERN", "")
        or ""
    ).strip()


def _brand() -> str:
    return (getattr(settings, "FARAZSMS_BRAND", "") or "ZamaniBurger").strip()


def send_sms(phone: str, message: str) -> str:
    """ارسال پیامک متنی عادی از خط پنل. شناسه پیام درگاه را برمی‌گرداند."""
    return send_sms_bulk([phone], message)


def send_sms_bulk(phones: list[str], message: str) -> str:
    """ارسال یک متن به چند شماره با سرویس ساده فراز اس ام اس."""
    _ensure_api_key()
    line_number = _line_number()
    if not line_number:
        raise SmsGatewayError(
            "شماره خط ارسال تنظیم نشده است. "
            "FARAZSMS_LINE_NUMBER را در backend/.env وارد کنید."
        )

    recipients = [str(p).strip() for p in phones if str(p).strip()]
    if not recipients:
        raise SmsGatewayError("شماره مقصد معتبری برای ارسال وجود ندارد.")

    payload = {
        "text": message,
        "line_number": line_number,
        "recipients": recipients,
        "number_format": _number_format(),
    }
    return _faraz_request("/ws/v1/sms/simple", payload)


def send_otp(phone: str, code: str) -> str:
    """ارسال کد تایید با پترن تاییدشده فراز اس ام اس (%brand% و %code%)."""
    _ensure_api_key()
    pattern = _pattern_code()
    if not pattern:
        return send_sms(
            phone,
            f"کد تایید ثبت‌نام شما در زمانی برگر: {code}",
        )

    line_number = _line_number()
    if not line_number:
        raise SmsGatewayError(
            "شماره خط ارسال تنظیم نشده است. "
            "FARAZSMS_LINE_NUMBER را در backend/.env وارد کنید."
        )

    payload = {
        "code": pattern,
        "attributes": {
            "brand": _brand(),
            "code": str(code),
        },
        "recipient": phone,
        "line_number": line_number,
        "number_format": _number_format(),
    }
    return _faraz_request("/ws/v1/sms/pattern", payload)


def list_patterns() -> list[dict]:
    """فهرست پترن‌های حساب فراز اس ام اس (برای پیدا کردن code پترن)."""
    data = _faraz_json("/ws/v1/patterns", method="GET")
    payload = data.get("data")
    if isinstance(payload, dict):
        items = payload.get("data")
        if isinstance(items, list):
            return [p for p in items if isinstance(p, dict)]
        return [payload]
    if isinstance(payload, list):
        return [p for p in payload if isinstance(p, dict)]
    return []


def list_lines() -> list[dict]:
    """فهرست خطوط قابل استفاده حساب فراز اس ام اس."""
    data = _faraz_json("/ws/v1/lines/accessible", method="GET")
    lines = data.get("data")
    if isinstance(lines, list):
        return [line for line in lines if isinstance(line, dict)]
    if isinstance(lines, dict):
        return [lines]
    return []


def send_sms_result(phone: str, message: str) -> SmsResult:
    """نسخه بدون استثنا برای استفاده در جاهایی که خطا باید ذخیره شود."""
    try:
        message_id = send_sms(phone, message)
        return SmsResult(
            ok=True,
            provider=_provider_name(),
            message_id=message_id,
        )
    except SmsGatewayError as exc:
        return SmsResult(
            ok=False,
            provider=_provider_name(),
            error=str(exc),
        )


def send_sms_bulk_result(phones: list[str], message: str) -> SmsResult:
    try:
        message_id = send_sms_bulk(phones, message)
        return SmsResult(
            ok=True,
            provider=_provider_name(),
            message_id=message_id,
        )
    except SmsGatewayError as exc:
        return SmsResult(
            ok=False,
            provider=_provider_name(),
            error=str(exc),
        )


def send_otp_result(phone: str, code: str) -> SmsResult:
    try:
        message_id = send_otp(phone, code)
        return SmsResult(
            ok=True,
            provider=_provider_name(),
            message_id=message_id,
        )
    except SmsGatewayError as exc:
        return SmsResult(
            ok=False,
            provider=_provider_name(),
            error=str(exc),
        )
