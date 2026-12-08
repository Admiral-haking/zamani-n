from django.db import transaction
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from apps.inventory.models import Inventory, InventoryLog
from apps.inventory.serializers import (
    InventoryLogSerializer,
    InventorySerializer,
)
from apps.products.models import Product
from apps.products.permissions import IsAdminOrSecretary


def _parse_count(value, field):
    """Count values must be non-negative integers (Persian digits included)."""
    if isinstance(value, bool):
        raise ValidationError({field: "تعداد باید عدد صحیح و غیرمنفی باشد."})
    try:
        cleaned = str(value).strip()
        for src, dst in zip("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"):
            cleaned = cleaned.replace(src, dst)
        cleaned = cleaned.replace("\u200c", "").replace("\u200b", "").replace(",", "")
        number = int(cleaned)
    except (TypeError, ValueError):
        raise ValidationError({field: "تعداد باید عدد صحیح و غیرمنفی باشد."})
    if number < 0:
        raise ValidationError({field: "تعداد نمیتواند منفی باشد."})
    return number


def _parse_direction(value):
    """Accept + (ورود), - (خروج) or = (تایید مطلق، برای سازگاری با نسخه قبل)."""
    if value in (None, ""):
        return "="
    direction = str(value).strip()
    if direction not in {"+", "-", "="}:
        raise ValidationError({"direction": "جهت تغییر معتبر نیست."})
    return direction


def _log_category(inventory):
    product = inventory.product
    name = product.name or ""
    code = (product.code or "").upper()
    if "استیک" in name or code.startswith(("ZB-ST", "STK")) or "WEB-BB" in code:
        return "steak"
    if "رست" in name or code.startswith("ZB-RB") or "RST" in code:
        return "roast"
    if product.meat_percent == 60 or "60" in name:
        return "60"
    return "90"


class LogPagination(PageNumberPagination):
    page_size = 500
    page_size_query_param = "page_size"


class InventoryLogViewSet(viewsets.ModelViewSet):

    queryset = InventoryLog.objects.select_related("recorded_by")

    serializer_class = InventoryLogSerializer

    permission_classes = [
        IsAdminOrSecretary
    ]

    pagination_class = LogPagination

    filterset_fields = ["category", "direction"]

    ordering_fields = ["created_at", "id"]

    def get_queryset(self):
        queryset = super().get_queryset()
        period = self.request.query_params.get("period")
        from django.utils import timezone
        from datetime import timedelta

        if period == "daily":
            queryset = queryset.filter(
                created_at__date=timezone.localdate()
            )
        elif period == "weekly":
            queryset = queryset.filter(
                created_at__gte=timezone.now() - timedelta(days=7)
            )
        elif period == "monthly":
            queryset = queryset.filter(
                created_at__gte=timezone.now() - timedelta(days=30)
            )
        elif period == "yearly":
            queryset = queryset.filter(
                created_at__gte=timezone.now() - timedelta(days=365)
            )
        return queryset


class InventoryViewSet(viewsets.ModelViewSet):

    queryset = Inventory.objects.select_related("product").order_by("product__meat_percent", "product__weight", "product__id")

    serializer_class = InventorySerializer

    permission_classes = [
        IsAdminOrSecretary
    ]

    filterset_fields = ["product", "product__meat_percent"]

    @action(detail=False, methods=["post"], url_path="confirm")
    def confirm(self, request):
        """Save only products that the secretary explicitly confirmed.

        Payload: {"items": [{"product": <id>, "package_qty": 0,
                              "carton_qty": 0, "direction": "+" | "-" | "="}, ...]}
        direction "+" adds the entered counts (ورود), "-" subtracts them (خروج).
        "=" keeps the old absolute-confirm behaviour for backward compatibility.
        """
        items = request.data.get("items")
        if not isinstance(items, list) or not items:
            raise ValidationError(
                {"items": "هیچ محصول تاییدشده‌ای برای ثبت ارسال نشده است."}
            )

        prepared = []
        seen_products = set()
        for entry in items:
            if not isinstance(entry, dict):
                raise ValidationError({"items": "ساختار محصولات ارسال شده معتبر نیست."})

            product_id = entry.get("product", entry.get("product_id"))
            if isinstance(product_id, bool) or product_id is None:
                raise ValidationError({"product": "شناسه محصول الزامی است."})
            try:
                product_id = int(str(product_id).strip())
            except (TypeError, ValueError):
                raise ValidationError({"product": "شناسه محصول معتبر نیست."})

            if product_id in seen_products:
                raise ValidationError({"product": "محصول تکراری ارسال شده است."})
            seen_products.add(product_id)

            package_qty = _parse_count(entry.get("package_qty", 0), "package_qty")
            carton_qty = _parse_count(entry.get("carton_qty", 0), "carton_qty")
            direction = _parse_direction(entry.get("direction"))

            try:
                product = Product.objects.get(pk=product_id)
            except Product.DoesNotExist:
                raise ValidationError(
                    {"product": f"محصولی با شناسه {product_id} وجود ندارد."}
                )

            if direction in {"+", "-"} and package_qty + carton_qty == 0:
                raise ValidationError(
                    {
                        "items": (
                            f"برای «{product.name}» تعداد ورود یا خروج باید "
                            "بیشتر از صفر باشد."
                        )
                    }
                )

            prepared.append((product, package_qty, carton_qty, direction))

        user = request.user if request.user.is_authenticated else None
        now = timezone.now()
        updated = []

        with transaction.atomic():
            for product, package_qty, carton_qty, direction in prepared:
                inventory, _ = Inventory.objects.get_or_create(
                    product=product,
                    defaults={"quantity": 0},
                )
                old_package = inventory.package_qty or 0
                old_carton = inventory.carton_qty or 0

                if direction == "+":
                    new_package = old_package + package_qty
                    new_carton = old_carton + carton_qty
                    logged_quantity = package_qty + carton_qty
                elif direction == "-":
                    new_package = old_package - package_qty
                    new_carton = old_carton - carton_qty
                    if new_package < 0 or new_carton < 0:
                        raise ValidationError(
                            {
                                "items": (
                                    f"موجودی «{product.name}» برای خروج بسته/کارتن "
                                    "درخواستی کافی نیست."
                                )
                            }
                        )
                    logged_quantity = package_qty + carton_qty
                else:
                    # رفتار قبلی: مقادیر واردشده موجودی مطلق محسوب میشوند.
                    new_package = package_qty
                    new_carton = carton_qty
                    logged_quantity = package_qty + carton_qty

                inventory.package_qty = new_package
                inventory.carton_qty = new_carton
                inventory.quantity = new_package + new_carton
                inventory.confirmed_by = user
                inventory.confirmed_at = now
                inventory.save(
                    update_fields=[
                        "package_qty",
                        "carton_qty",
                        "quantity",
                        "confirmed_by",
                        "confirmed_at",
                        "updated_at",
                    ]
                )

                InventoryLog.objects.create(
                    product=product.name,
                    category=_log_category(inventory),
                    unit="package",
                    quantity=logged_quantity,
                    direction=direction,
                    recorded_by=user,
                    note=f"بسته {package_qty} / کارتن {carton_qty}",
                )
                updated.append(inventory)

        serializer = InventorySerializer(
            updated, many=True, context={"request": request}
        )
        return Response(
            {"success": True, "updated": len(updated), "items": serializer.data},
            status=status.HTTP_200_OK,
        )