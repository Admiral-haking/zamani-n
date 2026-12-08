from django.db import transaction
from django.db.models import Sum
from rest_framework import serializers

from apps.accounts.models import User
from .models import Customer


class DistributorCustomerSerializer(serializers.ModelSerializer):
    """
    ایجاد مشتری توسط پخش‌کننده: ساخت اتمیک User + Customer
    به طوری که مشتری جدید زیرمجموعه همین پخش‌کننده و لاگین‌پذیر باشد.
    """

    username = serializers.CharField(write_only=True, max_length=150)
    password = serializers.CharField(write_only=True, min_length=8, required=False, allow_blank=True)
    first_name = serializers.CharField(required=False, allow_blank=True)
    last_name = serializers.CharField(required=False, allow_blank=True)

    account_balance = serializers.DecimalField(
        max_digits=18,
        decimal_places=2,
        read_only=True,
    )
    order_count = serializers.SerializerMethodField()
    total_purchased = serializers.SerializerMethodField()
    last_order_date = serializers.SerializerMethodField()
    price_list = serializers.JSONField(required=False, default=dict)
    discount_list = serializers.JSONField(required=False, default=dict)

    class Meta:
        model = Customer
        fields = (
            "id",
            "customer_code",
            "username",
            "password",
            "first_name",
            "last_name",
            "full_name",
            "email",
            "company_name",
            "shop_name",
            "phone",
            "national_id",
            "address",
            "state",
            "city",
            "postal_code",
            "tag",
            "is_active",
            "account_balance",
            "order_count",
            "total_purchased",
            "last_order_date",
            "price_list",
            "discount_list",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "customer_code",
            "is_active",
            "account_balance",
            "created_at",
            "updated_at",
        )

    def get_order_count(self, obj):
        annotated = getattr(obj, "orders_count", None)
        if annotated is None:
            return obj.orders.count()
        return annotated

    def get_total_purchased(self, obj):
        annotated = getattr(obj, "purchased_total", None)
        if annotated is None:
            annotated = obj.orders.aggregate(
                total=Sum("total_price")
            )["total"] or 0
        return int(annotated)

    def get_last_order_date(self, obj):
        lo = obj.orders.exclude(status="CANCELLED").order_by("-created_at").values_list("created_at", flat=True).first()
        return lo.isoformat() if lo else None

    def validate_username(self, value):
        qs = User.objects.filter(username=value)
        if self.instance and self.instance.user_id:
            qs = qs.exclude(pk=self.instance.user_id)
        if qs.exists():
            raise serializers.ValidationError("این نام کاربری قبلاً گرفته شده است.")
        return value

    def validate_phone(self, value):
        qs_c = Customer.objects.filter(phone=value)
        qs_u = User.objects.filter(phone=value)
        if self.instance:
            qs_c = qs_c.exclude(pk=self.instance.pk)
            if self.instance.user_id:
                qs_u = qs_u.exclude(pk=self.instance.user_id)
        if qs_c.exists() or qs_u.exists():
            raise serializers.ValidationError("این شماره قبلاً ثبت شده است.")
        return value

    @transaction.atomic
    def create(self, validated_data):
        distributor = validated_data.pop("distributor")
        username = validated_data.pop("username")
        password = validated_data.pop("password", None)
        first_name = validated_data.pop("first_name", "")
        last_name = validated_data.pop("last_name", "")

        # فیلد رمز در حالت ویرایش اختیاری است تا بتوان پروفایل را بدون تغییر
        # رمز ذخیره کرد؛ اما برای ساخت حساب مشتری، بدون رمز امکان ورود وجود
        # ندارد و باید خطای تمیز ۴۰۰ برگردد (نه KeyError/500).
        if not password or not str(password).strip():
            raise serializers.ValidationError(
                {"password": "رمز عبور برای ایجاد مشتری الزامی است."}
            )

        user = User.objects.create(
            username=username,
            role=User.Role.CUSTOMER,
            phone=validated_data.get("phone") or "",
            first_name=first_name,
            last_name=last_name,
        )
        user.set_password(password)
        user.save()

        # سیگنال post_save پروفایل مشتری را ساخته است؛ تکمیل می‌شود
        customer = getattr(user, "customer_profile", None)
        if customer is None:
            customer = Customer(user=user)
        for field, value in validated_data.items():
            setattr(customer, field, value)
        customer.distributor = distributor
        customer.save()

        # همگام‌سازی قیمت‌ها و بک‌آپ
        from .services import sync_customer_product_prices, sync_customer_backup
        sync_customer_product_prices(customer)
        sync_customer_backup(customer)
        return customer

    @transaction.atomic
    def update(self, instance, validated_data):
        validated_data.pop("username", None)
        pwd = validated_data.pop("password", None)
        first_name = validated_data.pop("first_name", None)
        last_name = validated_data.pop("last_name", None)

        old_price_list = instance.price_list or {}
        old_discount_list = instance.discount_list or {}

        if instance.user:
            user_dirty = False
            if first_name is not None:
                instance.user.first_name = first_name
                user_dirty = True
            if last_name is not None:
                instance.user.last_name = last_name
                user_dirty = True
            if pwd:
                instance.user.set_password(pwd)
                user_dirty = True
            if user_dirty:
                instance.user.save()

        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save()

        # همگام‌سازی قیمت‌ها و بک‌آپ
        from .services import sync_customer_product_prices, sync_customer_backup
        sync_customer_product_prices(
            instance,
            old_price_list=old_price_list,
            old_discount_list=old_discount_list,
        )
        sync_customer_backup(instance)
        return instance
