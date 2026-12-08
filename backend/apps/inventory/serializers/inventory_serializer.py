import re

from rest_framework import serializers

from apps.common.names import display_name
from apps.inventory.models import Inventory, InventoryLog


_PERSIAN_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


def _log_split_quantities(log):
    """Return (package_qty, carton_qty) for old and new inventory logs.

    New logs store the split in ``note`` as ``بسته X / کارتن Y``.  Older logs
    may only have a single quantity and unit, so they are handled as a fallback.
    """
    note = (log.note or "").translate(_PERSIAN_DIGITS)
    match = re.search(r"بسته\s*(\d+)\s*/\s*کارتن\s*(\d+)", note)
    if match:
        return int(match.group(1)), int(match.group(2))

    quantity = int(log.quantity or 0)
    if log.unit == "carton":
        return 0, quantity
    return quantity, 0


class InventoryLogSerializer(serializers.ModelSerializer):

    recorded_by = serializers.PrimaryKeyRelatedField(
        read_only=True
    )
    recorded_by_name = serializers.SerializerMethodField()
    package_qty = serializers.SerializerMethodField()
    carton_qty = serializers.SerializerMethodField()
    direction_display = serializers.CharField(
        source="get_direction_display",
        read_only=True
    )
    category_display = serializers.CharField(
        source="get_category_display",
        read_only=True
    )

    class Meta:

        model = InventoryLog

        fields = [
            "id",
            "product",
            "category",
            "category_display",
            "unit",
            "quantity",
            "package_qty",
            "carton_qty",
            "direction",
            "direction_display",
            "note",
            "recorded_by",
            "recorded_by_name",
            "created_at",
        ]

    def get_recorded_by_name(self, obj):
        user = obj.recorded_by
        if not user:
            return "سیستم"
        return display_name(user, default="سیستم")

    def get_package_qty(self, obj):
        return _log_split_quantities(obj)[0]

    def get_carton_qty(self, obj):
        return _log_split_quantities(obj)[1]

    def create(self, validated_data):
        request = self.context.get("request")
        if request and hasattr(request, "user"):
            validated_data["recorded_by"] = request.user
        return super().create(validated_data)


class InventorySerializer(serializers.ModelSerializer):

    product_name = serializers.CharField(
        source="product.name",
        read_only=True
    )
    product_code = serializers.CharField(
        source="product.code",
        read_only=True
    )
    product_weight = serializers.IntegerField(
        source="product.weight",
        read_only=True
    )
    meat_percent = serializers.IntegerField(
        source="product.meat_percent",
        read_only=True
    )
    pack_per_carton = serializers.IntegerField(
        source="product.pack_per_carton",
        read_only=True
    )

    confirmed_by = serializers.PrimaryKeyRelatedField(
        read_only=True
    )
    confirmed_at = serializers.DateTimeField(
        read_only=True
    )

    is_low_stock = serializers.BooleanField(
        read_only=True
    )


    class Meta:

        model = Inventory

        fields = [
            "id",
            "product",
            "product_name",
            "product_code",
            "product_weight",
            "meat_percent",
            "pack_per_carton",
            "quantity",
            "package_qty",
            "carton_qty",
            "minimum_stock",
            "is_low_stock",
            "confirmed_by",
            "confirmed_at",
            "updated_at",
        ]
        read_only_fields = ["id", "product_name", "product_code", "product_weight", "meat_percent", "pack_per_carton", "is_low_stock", "confirmed_by", "confirmed_at", "updated_at"]