from django.db import transaction
from django.utils import timezone
from rest_framework import viewsets, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.decorators import action

from .models import ReturnRequest, ReturnRequestItem
from .serializers import ReturnRequestSerializer
from apps.common.permissions.permissions import IsAdminOrSecretary


class ReturnRequestViewSet(viewsets.ModelViewSet):
    serializer_class = ReturnRequestSerializer
    permission_classes = [IsAuthenticated]
    # مشتری میتواند همراه با اقلام مرجوعی، عکس را هم در همان درخواست بفرستد
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.action in ['approve', 'reject', 'destroy', 'update', 'partial_update']:
            return [IsAdminOrSecretary()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user

        # منشی و ادمین: همه درخواست‌های مرجوعی (مرتب‌شده از جدید به قدیم)
        if user.role in ['ADMIN', 'SECRETARY']:
            return ReturnRequest.objects.select_related(
                'customer__user', 'order'
            ).prefetch_related('items__product').order_by('-created_at', '-id')

        # پخش‌کننده: مرجوعی‌های مشتریان زیرمجموعه
        if user.role == 'DISTRIBUTOR':
            return ReturnRequest.objects.filter(
                customer__distributor=user.distributor_profile
            ).select_related('customer__user', 'order').prefetch_related(
                'items__product'
            ).order_by('-created_at', '-id')

        # مشتری: مرجوعی‌های خودش
        if user.role == 'CUSTOMER':
            return ReturnRequest.objects.filter(
                customer=self.request.user.customer_profile
            ).select_related('order').prefetch_related(
                'items__product'
            ).order_by('-created_at', '-id')

        return ReturnRequest.objects.none()

    def perform_create(self, serializer):
        serializer.save(customer=self.request.user.customer_profile)

    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated])
    def cancel(self, request, pk=None):
        return_request = self.get_object()
        if return_request.customer_id != request.user.customer_profile.id:
            return Response(
                {'error': 'این درخواست متعلق به شما نیست'},
                status=status.HTTP_403_FORBIDDEN
            )
        if return_request.status == 'PENDING':
            return_request.status = 'CANCELLED'
            return_request.save()
            return Response({'message': 'درخواست مرجوعی لغو شد'})
        return Response(
            {'error': 'این درخواست قابل لغو نیست'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # ---------------- helpers ----------------

    @staticmethod
    def _restock(product, quantity):
        from apps.inventory.models import Inventory

        if not product or quantity <= 0:
            return
        inventory = Inventory.objects.filter(product=product).first()
        if inventory:
            inventory.quantity += quantity
            inventory.save(update_fields=['quantity', 'updated_at'])

    @staticmethod
    def _decrement_stock(product, quantity):
        from apps.inventory.models import Inventory

        if not product or quantity <= 0:
            return
        inventory = Inventory.objects.filter(product=product).first()
        if inventory:
            inventory.quantity = max(0, inventory.quantity - quantity)
            inventory.save(update_fields=['quantity', 'updated_at'])

    @staticmethod
    def _refund_amount(return_request, item):
        """مبلغ بازگشتی هر ردیف: قیمت فاکتور، و در نبود آن قیمت فعلی محصول."""
        from apps.pricing.services import get_product_price

        order_item = (
            return_request.order.items
            .filter(product_id=item.product_id, unit=item.unit)
            .first()
        )
        if order_item:
            return int(order_item.price) * item.quantity
        if item.product:
            price = int(get_product_price(return_request.customer, item.product) or 0)
            return price * item.quantity
        return 0

    @staticmethod
    def _has_replacement(items):
        return any(
            item.replacement_product_id and (item.replacement_quantity or 0) > 0
            for item in items
        )

    # ---------------- actions ----------------

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        """تایید مرجوعی توسط منشی + ثبت و ارسال کالای جایگزین.

        اگر برای هیچ ردیفی کالای جایگزین انتخاب نشده باشد، مبلغ کالای
        مرجوعی به حساب مشتری بازگردانده می‌شود (بازگشت وجه).
        """
        return_request = self.get_object()
        if return_request.status != 'PENDING':
            return Response(
                {'error': 'فقط درخواست‌های در انتظار بررسی قابل تایید هستند'},
                status=status.HTTP_400_BAD_REQUEST
            )

        payload_items = request.data.get('items') or []
        payload_map = {}
        for raw in payload_items:
            if isinstance(raw, dict) and raw.get('id'):
                payload_map[int(raw['id'])] = raw

        with transaction.atomic():
            items = list(return_request.items.select_related('product'))

            for item in items:
                raw = payload_map.get(item.id)
                if raw:
                    replacement_id = raw.get('replacement_product')
                    if replacement_id in (None, '', 'null'):
                        item.replacement_product = None
                        item.replacement_quantity = None
                    else:
                        from apps.products.models import Product

                        try:
                            item.replacement_product = Product.objects.get(pk=int(replacement_id))
                        except (Product.DoesNotExist, TypeError, ValueError):
                            return Response(
                                {'error': 'کالای جایگزین نامعتبر است'},
                                status=status.HTTP_400_BAD_REQUEST
                            )
                        item.replacement_unit = raw.get('replacement_unit') or 'package'
                        try:
                            item.replacement_quantity = max(int(raw.get('replacement_quantity') or 0), 0)
                        except (TypeError, ValueError):
                            item.replacement_quantity = 0
                    item.save()

            items = list(return_request.items.select_related('product'))

            # بازگردانی موجودی کالاهای مرجوع‌شده
            for item in items:
                ReturnRequestViewSet._restock(item.product, item.quantity)

            if self._has_replacement(items):
                # ارسال کالای جایگزین: کاهش موجودی کالای جایگزین
                for item in items:
                    ReturnRequestViewSet._decrement_stock(
                        item.replacement_product,
                        item.replacement_quantity or 0,
                    )
            else:
                # بازگشت وجه (سناریوی قدیمی / بدون کالای جایگزین)
                from apps.finance.services import FinanceService

                refund_total = 0
                for item in items:
                    refund_total += ReturnRequestViewSet._refund_amount(
                        return_request, item
                    )
                # سازگاری با رکوردهای قدیمی بدون ردیف
                if not items and return_request.order_item:
                    refund_total = int(return_request.order_item.price) * return_request.quantity
                    ReturnRequestViewSet._restock(
                        return_request.order_item.product, return_request.quantity
                    )
                if refund_total > 0:
                    FinanceService.add_payment(
                        return_request.customer,
                        refund_total,
                        f"مرجوعی #{return_request.id}"
                    )

            return_request.status = 'APPROVED'
            return_request.review_note = request.data.get('review_note') or ''
            return_request.reviewed_by = request.user
            return_request.reviewed_at = timezone.now()
            return_request.save()

        # پاسخ با داده‌ی تازه از دیتابیس (نه آبجکت‌های کش‌شده قبل از آپدیت)
        fresh = ReturnRequest.objects.select_related(
            'customer__user', 'order'
        ).prefetch_related('items__product').get(pk=return_request.pk)
        return Response(
            self.get_serializer(fresh).data
        )

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        """رد درخواست مرجوعی"""
        return_request = self.get_object()
        if return_request.status != 'PENDING':
            return Response(
                {'error': 'فقط درخواست‌های در انتظار بررسی قابل رد هستند'},
                status=status.HTTP_400_BAD_REQUEST
            )
        return_request.status = 'REJECTED'
        return_request.review_note = request.data.get('review_note') or ''
        return_request.reviewed_by = request.user
        return_request.reviewed_at = timezone.now()
        return_request.save()
        return Response(
            self.get_serializer(return_request).data
        )
