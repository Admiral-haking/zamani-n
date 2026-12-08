from django.db import models


class PhoneOTP(models.Model):
    """کد تایید پیامکی شماره موبایل برای ثبت‌نام مشتری."""

    phone = models.CharField(
        max_length=11,
        db_index=True,
    )
    code = models.CharField(
        max_length=6,
    )
    is_verified = models.BooleanField(
        default=False,
    )
    attempts = models.PositiveSmallIntegerField(
        default=0,
    )
    created_at = models.DateTimeField(
        auto_now_add=True,
    )
    expires_at = models.DateTimeField()

    class Meta:
        db_table = "phone_otps"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["phone", "code"]),
            models.Index(fields=["phone", "is_verified"]),
        ]

    def __str__(self):
        return f"{self.phone} - {self.code}"
