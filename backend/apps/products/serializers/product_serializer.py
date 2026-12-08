from rest_framework import serializers

from apps.products.models import Product
from apps.pricing.models import DistributorPrice
from apps.pricing.services import (
    get_customer_list_price,
    get_product_price,
    has_customer_price,
)


class ProductSerializer(serializers.ModelSerializer):

    effective_price = serializers.SerializerMethodField()
    price_source = serializers.SerializerMethodField()
    price_available = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = "__all__"

    def _viewer_role(self):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not getattr(user, "is_authenticated", False):
            return None, None
        return user.role, user

    def _viewer_customer(self):
        role, user = self._viewer_role()
        if role == "CUSTOMER" and hasattr(user, "customer_profile"):
            return user.customer_profile
        return None

    def _viewer_shop(self):
        """پخش‌کننده مرتبط با کاربرِ در حال مشاهده (مشتری → معرف، پخش‌کننده → خودش)"""
        role, user = self._viewer_role()
        if role == "CUSTOMER" and hasattr(user, "customer_profile"):
            return user.customer_profile.distributor
        if role == "DISTRIBUTOR" and hasattr(user, "distributor_profile"):
            return user.distributor_profile
        return None

    def get_effective_price(self, obj):
        """قیمت مؤثر: قیمت اختصاصی مشتری، سپس فروشگاه پخش‌کننده، وگرنه پایه"""
        customer = self._viewer_customer()
        if customer is not None:
            return get_product_price(customer, obj)
        shop = self._viewer_shop()
        if shop is None:
            # ادمین/منشی قیمت پایه شرکت را می‌بینند
            return obj.base_price
        price = (
            DistributorPrice.objects
            .filter(distributor=shop, product=obj)
            .values_list("price", flat=True)
            .first()
        )
        if price is not None and price > 0:
            return price
        return obj.base_price

    def get_price_source(self, obj):
        customer = self._viewer_customer()
        if customer is not None:
            if get_customer_list_price(customer, obj) is not None:
                return "CUSTOMER"
            shop = customer.distributor
            if shop is not None and DistributorPrice.objects.filter(
                distributor=shop, product=obj
            ).exists():
                return "DISTRIBUTOR"
            return "BASE"
        shop = self._viewer_shop()
        if shop is None:
            return "BASE"
        priced = DistributorPrice.objects.filter(
            distributor=shop, product=obj
        ).exists()
        return "DISTRIBUTOR" if priced else "BASE"

    def get_price_available(self, obj):
        """آیا قیمت این محصول برای بیننده ثبت شده است (ناموجود نباشد)؟"""
        role, user = self._viewer_role()
        if role is None:
            return True  # مهمان: قیمت‌ها توسط فرانت قفل میشوند
        if getattr(user, 'is_superuser', False) or role in ['ADMIN', 'SECRETARY']:
            return True
        if role == 'CUSTOMER':
            customer = self._viewer_customer()
            return has_customer_price(customer, obj) if customer else False
        shop = self._viewer_shop()
        if shop is None:
            return True
        return DistributorPrice.objects.filter(
            distributor=shop, product=obj
        ).exists()

    def to_representation(self, instance):
        data = super().to_representation(instance)
        # قیمت پایه فقط برای مدیران؛ بقیه قیمت مؤثر می‌بینند (نیاز کارفرما)
        request = self.context.get("request")
        user = getattr(request, "user", None)
        is_staff_view = bool(
            user and getattr(user, "is_authenticated", False) and
            (user.is_superuser or user.role in ["ADMIN", "SECRETARY"])
        )
        if not is_staff_view:
            data["base_price"] = data["effective_price"]
            data.pop("effective_price", None)
            data.pop("price_source", None)
        return data
