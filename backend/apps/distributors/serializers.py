from django.contrib.auth import get_user_model
from django.utils import timezone

import json

from rest_framework import serializers

from .models import Distributor, DistributorPurchase, DistributorPurchaseReceipt

from apps.customers.models import Customer
from apps.orders.rules import calculate_shipping
from apps.pricing.models import DistributorPrice
from apps.products.models import Product


User = get_user_model()


PAYMENT_METHOD_LABELS = {
    "CASH": "نقدی",
    "CARD": "کارت به کارت",
    "CHECK": "چکی",
    "BALANCE": "مانده حساب",
}


def _to_jalali(gy, gm, gd):
    """تبدیل تاریخ میلادی به شمسی بدون وابستگی خارجی."""
    g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    gy2 = gy + 1 if gm > 2 else gy
    days = (
        355666
        + 365 * gy
        + (gy2 + 3) // 4
        - (gy2 + 99) // 100
        + (gy2 + 399) // 400
        + gd
        + g_d_m[gm - 1]
    )
    jy = -1595 + 33 * (days // 12053)
    days %= 12053
    jy += 4 * (days // 1461)
    days %= 1461
    if days > 365:
        jy += (days - 1) // 365
        days = (days - 1) % 365
    if days < 186:
        jm = 1 + days // 31
        jd = 1 + days % 31
    else:
        jm = 7 + (days - 186) // 30
        jd = 1 + (days - 186) % 30
    return jy, jm, jd


def _jalali_datetime_label(dt):
    if not dt:
        return ""
    if timezone.is_aware(dt):
        dt = timezone.localtime(dt)
    jy, jm, jd = _to_jalali(dt.year, dt.month, dt.day)
    return f"{jy:04d}/{jm:02d}/{jd:02d} {dt.strftime('%H:%M')}"


class DistributorSerializer(serializers.ModelSerializer):


    username = serializers.CharField(
        write_only=True
    )


    password = serializers.CharField(
        write_only=True,
        min_length=8,
    )


    role = serializers.CharField(
        source="user.role",
        read_only=True
    )


    class Meta:

        model = Distributor

        fields = (
            "id",
            "username",
            "password",
            "distributor_code",
            "full_name",
            "phone",
            "city",
            "address",
            "card_number",
            "card_holder_name",
            "card_bank_name",
            "sheba_number",
            "commission_percent",
            "is_active",
            "role",
            "created_at",
            "updated_at",
        )

        read_only_fields = (
            "distributor_code",
            "commission_percent",
            "is_active",
            "role",
            "created_at",
            "updated_at",
        )


    @staticmethod
    def _normalize_digits(value):
        """تبدیل ارقام فارسی/عربی به ASCII تا شماره کارت قابل کپی باشد."""
        text = str(value or "").strip()
        for source, target in zip("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"):
            text = text.replace(source, target)
        return text

    def validate_card_number(self, value):
        return self._normalize_digits(value).replace(" ", "").replace("-", "")

    def validate_sheba_number(self, value):
        return self._normalize_digits(value).replace(" ", "").replace("-", "")

    def validate_username(
        self,
        value
    ):

        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError("این نام کاربری قبلاً گرفته شده است.")

        return value


    def validate_phone(
        self,
        value
    ):

        if not value:
            return value

        qs = Distributor.objects.filter(phone=value)

        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)

        if qs.exists() or \
                Customer.objects.filter(phone=value).exists():
            raise serializers.ValidationError("Phone already exists.")

        return value


    def create(
        self,
        validated_data
    ):

        from django.db import IntegrityError, transaction

        username = validated_data.pop("username")

        password = validated_data.pop("password")

        # ساخت کاربر و پروفایل اتمیک است تا در صورت خطا، کاربر نیمهساخته
        # بدون پروفایل در دیتابیس نماند.
        try:
            with transaction.atomic():
                user = User.objects.create(
                    username=username,
                    role=User.Role.DISTRIBUTOR,
                    phone=validated_data.get("phone")
                )

                user.set_password(password)

                user.save()

                # سیگنال post_save پروفایل پخشکننده را ساخته است؛ فقط تکمیل میشود
                distributor = Distributor.objects.get(user=user)

                for field, value in validated_data.items():
                    if field != "phone":
                        setattr(distributor, field, value)

                distributor.save()
        except IntegrityError as exc:
            # دو کلیک سریع میتواند دو درخواست همزمان بسازد؛ دومی بعد از ثبت
            # اولی با کلید تکراری برخورد میکند. پیام تمیز برگردان، نه خطای 500.
            message = str(exc)
            field = (
                "username" if "username" in message
                else "phone" if "phone" in message
                else "non_field_errors"
            )
            messages = {
                "username": "این نام کاربری قبلاً گرفته شده است.",
                "phone": "این شماره تلفن قبلاً ثبت شده است.",
                "non_field_errors": "خطا در ذخیره پخشکننده. لطفاً دوباره تلاش کنید.",
            }
            raise serializers.ValidationError({field: messages[field]})

        return distributor


class DistributorPurchaseSerializer(serializers.ModelSerializer):
    distributor_name = serializers.SerializerMethodField()

    status_label = serializers.CharField(
        source="get_status_display",
        read_only=True
    )

    created_at_label = serializers.SerializerMethodField()

    payment_method_label = serializers.SerializerMethodField()
    receipts = serializers.SerializerMethodField()
    subtotal = serializers.SerializerMethodField()
    shipping_cost = serializers.SerializerMethodField()
    total_amount = serializers.SerializerMethodField()
    paid_amount = serializers.SerializerMethodField()
    remaining_amount = serializers.SerializerMethodField()
    distributor_total_balance = serializers.SerializerMethodField()
    reviewed_at_label = serializers.SerializerMethodField()
    settled_at_label = serializers.SerializerMethodField()
    distributor_phone = serializers.SerializerMethodField()
    distributor_code = serializers.SerializerMethodField()
    items_count = serializers.SerializerMethodField()
    settlement_status_label = serializers.SerializerMethodField()

    class Meta:

        model = DistributorPurchase

        fields = (
            "id",
            "distributor",
            "distributor_name",
            "distributor_phone",
            "distributor_code",
            "items",
            "items_count",
            "subtotal",
            "shipping_cost",
            "total_amount",
            "paid_amount",
            "remaining_amount",
            "distributor_total_balance",
            "payment_method",
            "payment_method_label",
            "status",
            "status_label",
            "review_note",
            "reviewed_at",
            "reviewed_at_label",
            "is_settled",
            "settled_at",
            "settled_at_label",
            "settlement_note",
            "settlement_status_label",
            "receipts",
            "created_at",
            "created_at_label",
            "updated_at",
        )

        read_only_fields = (
            "distributor",
            "subtotal",
            "shipping_cost",
            "total_amount",
            "paid_amount",
            "is_settled",
            "settled_at",
            "settlement_note",
            "status",
            "review_note",
            "reviewed_at",
            "created_at",
            "updated_at",
        )

    def get_distributor_name(self, obj):
        if obj.distributor:
            return obj.distributor.full_name
        return obj.distributor_name or ""

    def get_distributor_phone(self, obj):
        if obj.distributor:
            return obj.distributor.phone or ""
        return ""

    def get_distributor_code(self, obj):
        if obj.distributor:
            return obj.distributor.distributor_code or ""
        return ""

    def get_created_at_label(self, obj):
        return _jalali_datetime_label(obj.created_at)

    def get_reviewed_at_label(self, obj):
        return _jalali_datetime_label(obj.reviewed_at)

    def get_settled_at_label(self, obj):
        return _jalali_datetime_label(getattr(obj, "settled_at", None))

    def get_payment_method_label(self, obj):
        return PAYMENT_METHOD_LABELS.get(obj.payment_method, obj.payment_method)

    def get_subtotal(self, obj):
        return int(obj.subtotal or 0)

    def get_shipping_cost(self, obj):
        return int(obj.shipping_cost or 0)

    def get_total_amount(self, obj):
        return int(obj.total_amount or 0)

    def get_paid_amount(self, obj):
        return int(getattr(obj, "paid_amount", 0) or 0)

    def get_remaining_amount(self, obj):
        total = int(obj.total_amount or 0)
        paid = int(getattr(obj, "paid_amount", 0) or 0)
        return max(total - paid, 0)

    def get_items_count(self, obj):
        items = obj.items or []
        if isinstance(items, list):
            return len(items)
        return 0

    def get_settlement_status_label(self, obj):
        if getattr(obj, "is_settled", False):
            return "تسویه شده"
        paid = int(getattr(obj, "paid_amount", 0) or 0)
        total = int(obj.total_amount or 0)
        if paid > 0 and paid < total:
            return "تسویه جزئی"
        if total > 0 and paid >= total:
            return "تسویه شده"
        return "تسویه نشده"

    def get_distributor_total_balance(self, obj):
        # allow precomputed annotation/cache
        annotated = getattr(obj, "distributor_total_balance", None)
        if annotated is not None:
            try:
                return max(int(annotated), 0)
            except (TypeError, ValueError):
                pass
        cache = self.context.get("distributor_balance_map") or {}
        did = getattr(obj, "distributor_id", None)
        if did and did in cache:
            return max(int(cache[did] or 0), 0)
        if not did:
            return 0
        qs = DistributorPurchase.objects.filter(
            distributor_id=did,
            status__in=[
                DistributorPurchase.Status.PENDING,
                DistributorPurchase.Status.CONFIRMED,
            ],
        )
        total = 0
        for p in qs.only("total_amount", "paid_amount"):
            total += max(int(p.total_amount or 0) - int(getattr(p, "paid_amount", 0) or 0), 0)
        return total

    def get_receipts(self, obj):
        request = self.context.get("request")
        result = []
        for receipt in obj.receipts.all():
            url = receipt.file.url if receipt.file else ""
            if request and url:
                url = request.build_absolute_uri(url)
            result.append({
                "id": receipt.id,
                "url": url,
                "name": receipt.original_name or (
                    receipt.file.name.rsplit("/", 1)[-1] if receipt.file else ""
                ),
                "created_at": receipt.created_at,
            })
        return result

    def validate_items(self, value):
        """قیمت اقلام خرید پخش کننده حتماً از لیست قیمت همان پخش کننده خوانده می شود.

        قیمتی که کلاینت ارسال می کند فقط جهت نمایش است و برای محاسبه مبلغ فاکتور
        مورد اعتماد نیست. بدین ترتیب حتی اگر فرانت قدیمی قیمت های دیگری بفرستد،
        بدهی و حسابداری بر اساس قیمت رسمی فروشگاه پخش کننده ثبت می شود.
        """
        if isinstance(value, str):
            try:
                value = json.loads(value)
            except (TypeError, ValueError):
                raise serializers.ValidationError("قالب اقلام نامعتبر است.")

        if not isinstance(value, list):
            raise serializers.ValidationError("اقلام باید لیست باشند.")

        request = self.context.get("request")
        user = getattr(request, "user", None)
        distributor = None
        if user is not None and getattr(user, "role", None) == "DISTRIBUTOR":
            distributor = getattr(user, "distributor_profile", None)

        shop_price_map = {}
        if distributor is not None:
            shop_price_map = {
                int(product_id): int(price or 0)
                for product_id, price in DistributorPrice.objects.filter(
                    distributor=distributor
                ).values_list("product_id", "price")
            }

        products = []
        for raw in value:
            if not isinstance(raw, dict):
                raise serializers.ValidationError("قالب اقلام نامعتبر است.")
            product_id = raw.get("product_id") or raw.get("product")
            if not product_id:
                raise serializers.ValidationError("شناسه محصول الزامی است.")
            try:
                product_id = int(product_id)
            except (TypeError, ValueError):
                raise serializers.ValidationError("شناسه محصول نامعتبر است.")
            try:
                quantity = int(raw.get("quantity") or 0)
            except (TypeError, ValueError):
                quantity = 0
            if quantity <= 0:
                raise serializers.ValidationError("تعداد باید بزرگتر از صفر باشد.")

            product = Product.objects.filter(pk=product_id).first()
            if product is None or not product.is_active:
                raise serializers.ValidationError("محصول انتخاب شده معتبر نیست.")

            unit = str(raw.get("unit") or "package").lower()
            if unit not in ("package", "carton"):
                unit = "package"

            unit_price = shop_price_map.get(product.id) or 0
            if unit_price <= 0:
                unit_price = int(product.base_price or 0)
            if unit == "carton":
                unit_price *= int(product.pack_per_carton or 1)

            products.append({
                "product_id": product.id,
                "product_name": product.name,
                "unit": unit,
                "quantity": quantity,
                "price": unit_price,
                "total": unit_price * quantity,
            })

        if not products:
            raise serializers.ValidationError("حداقل یک قلم محصول الزامی است.")

        return products

    def validate_payment_method(self, value):
        value = str(value or "CASH").upper()
        if value not in PAYMENT_METHOD_LABELS:
            raise serializers.ValidationError("روش پرداخت نامعتبر است.")
        return value

    def create(self, validated_data):
        subtotal = sum(
            int(item["price"]) * int(item["quantity"])
            for item in validated_data.get("items", [])
        )
        shipping = calculate_shipping(subtotal)
        validated_data["subtotal"] = subtotal
        validated_data["shipping_cost"] = shipping
        validated_data["total_amount"] = subtotal + shipping
        distributor = validated_data.get("distributor")
        if distributor and not validated_data.get("distributor_name"):
            validated_data["distributor_name"] = distributor.full_name
        return super().create(validated_data)