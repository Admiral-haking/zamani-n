# backend/apps/orders/views.py
import json

from rest_framework import viewsets, status, exceptions
from rest_framework.permissions import IsAuthenticated
from rest_framework.decorators import action
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.filters import SearchFilter, OrderingFilter
from django.db.models import Sum, Count, Q
from django.utils import timezone
from datetime import datetime, timedelta

from .models import Order, OrderItem
from .serializers import OrderSerializer, OrderItemSerializer
from .services import OrderService
from .rules import MIN_BALANCE_PURCHASE, RECEIPT_REQUIRED_METHODS, rules_payload
from apps.audit.services import AuditService
from apps.common.names import clean_name, display_name
from apps.common.permissions.permissions import IsAdminOrSecretary
from apps.payments.models import Payment
from apps.payments.services import collect_request_receipts, save_payment_receipts
from apps.finance.services import FinanceService
from apps.customers.models import Customer
from apps.notifications.services import (
    notify_customer,
    notify_distributor,
    notify_secretaries,
)


class OrderViewSet(viewsets.ModelViewSet):
    """
    مدیریت کامل سفارشات برای پنل منشی
    """
    
    serializer_class = OrderSerializer
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ['status', 'customer__id']
    search_fields = ['tracking_code', 'customer__user__username', 'customer__company_name', 'customer__phone']
    ordering_fields = ['created_at', 'total_price', 'status']
    ordering = ['-created_at']

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy', 'change_status', 'confirm', 'prepare', 'ship', 'deliver', 'mark_printed']:
            return [IsAdminOrSecretary()]
        if self.action in ['cancel', 'confirm_delivery', 'approve_balance', 'reject_balance', 'approve_invoice', 'reject_invoice']:
            return [IsAuthenticated()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        
        # ادمین: همه سفارشات
        if user.role == 'ADMIN':
            return Order.objects.select_related(
                'customer__user'
            ).prefetch_related(
                'items__product', 'payments', 'checks'
            ).all()

        # منشی: فقط سفارشات مشتریان اختصاصی شرکت (بدون پخش‌کننده)
        if user.role == 'SECRETARY':
            return Order.objects.filter(
                customer__distributor__isnull=True
            ).select_related(
                'customer__user'
            ).prefetch_related(
                'items__product', 'payments', 'checks'
            )
        
        # توزیع‌کننده: سفارشات مشتریان خودش
        if user.role == 'DISTRIBUTOR':
            return Order.objects.filter(
                customer__distributor__user=user
            ).select_related(
                'customer__user'
            ).prefetch_related(
                'items__product', 'payments', 'checks'
            )
        
        # مشتری: فقط سفارشات خودش
        if user.role == 'CUSTOMER':
            return Order.objects.filter(
                customer__user=user
            ).select_related(
                'customer__user'
            ).prefetch_related(
                'items__product', 'payments', 'checks'
            )
        
        return Order.objects.none()

    def perform_create(self, serializer):
        order = serializer.save()
        order.generate_tracking_code()
        AuditService.log(
            user=self.request.user,
            action="CREATE",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} created by {self.request.user.username}"
        )

    def _abort_created_order(self, order):
        """حذف سفارش نیمه‌ساخته، با برگشت اثر مالی/انباری و آزادسازی کوپن.

        در `create_from_cart` ممکن است سفارش پس از ساخت به دلیل اعتبارسنجی
        روش پرداخت/فاکتور قبلی حذف شود. حذف خام باعث می‌شد بدهی/موجودی/کوپن
        ثبت‌شده باقی بماند؛ این کمکی آن اثرات را برمی‌گرداند.
        """
        try:
            OrderService.reverse_order_finance(order)
        except Exception:
            pass
        try:
            OrderService.release_coupon(order)
        except Exception:
            pass
        order.delete()

    @action(detail=False, methods=['post'])
    def create_from_cart(self, request):
        """تبدیل سبد خرید به سفارش (قیمت‌گذاری، کسر موجودی و ثبت بدهی خودکار)"""
        user = request.user

        if user.role == 'CUSTOMER':
            customer = user.customer_profile
        elif user.role in ['ADMIN', 'SECRETARY']:
            customer_id = request.data.get('customer')
            if not customer_id:
                return Response(
                    {'error': 'شناسه مشتری الزامی است'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            customer_qs = Customer.objects.filter(id=customer_id)
            if user.role == 'SECRETARY':
                customer_qs = customer_qs.filter(distributor__isnull=True)
            customer = customer_qs.first()
            if not customer:
                return Response(
                    {'error': 'مشتری یافت نشد یا در دسترس نیست'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        elif user.role == 'DISTRIBUTOR':
            # پخش‌کننده فقط می‌تواند برای مشتریان زیرمجموعه خودش سفارش ثبت کند.
            # قیمت هر قلم از فیلد price همان آیتم (قیمت دستی) استفاده می‌شود.
            customer_id = request.data.get('customer')
            if not customer_id:
                return Response(
                    {'error': 'شناسه مشتری الزامی است'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            customer = Customer.objects.filter(
                id=customer_id,
                distributor=user.distributor_profile
            ).first()
            if not customer:
                return Response(
                    {'error': 'مشتری یافت نشد یا زیرمجموعه شما نیست'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        else:
            return Response(
                {'error': 'اجازه ایجاد سفارش را ندارید'},
                status=status.HTTP_403_FORBIDDEN
            )

        request_items = request.data.get("items")

        if request_items is not None and not isinstance(request_items, list):

            try:
                request_items = json.loads(request_items)
            except (TypeError, ValueError):
                request_items = None

        # سفارش مشتری باید دقیقاً همان اقلام انتخاب‌شده در سبد را داشته باشد؛
        # استفاده از سبد قدیمی سرور می‌توانست سفارش اشتباهی ثبت کند.
        if user.role == 'CUSTOMER':
            customer_entries = [
                raw for raw in (request_items or [])
                if isinstance(raw, dict)
            ]
            if not customer_entries:
                return Response(
                    {'error': 'سبد خرید ارسال نشده است'},
                    status=status.HTTP_400_BAD_REQUEST
                )

        # قیمت و محصول ارسالی فقط برای فروش دستی پرسنل/پخش‌کننده معتبر است؛
        # سفارش مشتری همیشه با قیمت معتبر سمت سرور ساخته می‌شود.
        manual_sale = user.role in ['ADMIN', 'SECRETARY', 'DISTRIBUTOR']

        # ========================================
        # روش پرداخت و رسیدها
        # ========================================
        method_map = {
            'CASH': Payment.Method.CASH,
            'CARD': Payment.Method.CARD,
            'ONLINE': Payment.Method.ONLINE,
            'BALANCE': Payment.Method.BALANCE,
            'CHECK': Payment.Method.CHECK,
            'CHEQUE': Payment.Method.CHECK,
        }

        raw_method = request.data.get('payment_method')
        method = None
        if raw_method is not None:
            method = method_map.get(str(raw_method).upper())
            if method is None:
                return Response(
                    {'error': 'روش پرداخت نامعتبر است'},
                    status=status.HTTP_400_BAD_REQUEST
                )

        # رسیدهای پرداخت خرید فعلی و رسید پرداخت مانده فاکتور قبلی (جداگانه)
        current_receipt_keys = ("receipts", "receipt", "files", "file", "current_receipts")
        prev_receipt_keys = ("prev_receipts", "previous_receipts", "prev_receipt", "previous_receipt")
        current_receipt_files = collect_request_receipts(request, keys=current_receipt_keys)
        prev_receipt_files = collect_request_receipts(request, keys=prev_receipt_keys)
        # سازگاری: اگر فقط رسیدهای کلی ارسال شده‌اند و پرداخت مانده قبلی نداریم، همان‌ها برای خرید فعلی هستند
        receipt_files = current_receipt_files

        # ========================================
        # اطلاعات چک (پرداخت چکی): تاریخ ثبت و سررسید توسط مشتری
        # ========================================
        check_register_date = None
        check_due_date = None
        if method == Payment.Method.CHECK:
            from datetime import datetime as _dt
            raw_register = request.data.get('check_register_date') or request.data.get('register_date')
            raw_due = request.data.get('check_due_date') or request.data.get('due_date')
            if not raw_register or not raw_due:
                return Response(
                    {'error': 'برای پرداخت با چک، وارد کردن تاریخ ثبت چک و تاریخ سررسید الزامی است'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            try:
                check_register_date = _dt.strptime(str(raw_register)[:10], '%Y-%m-%d').date()
                check_due_date = _dt.strptime(str(raw_due)[:10], '%Y-%m-%d').date()
            except Exception:
                return Response(
                    {'error': 'فرمت تاریخ چک نامعتبر است (YYYY-MM-DD)'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if check_due_date < check_register_date:
                return Response(
                    {'error': 'تاریخ سررسید چک نمی‌تواند قبل از تاریخ ثبت باشد'},
                    status=status.HTTP_400_BAD_REQUEST
                )

        # ========================================
        # مبلغ پرداخت خرید فعلی (کارت به کارت/روش‌های دستی): مبلغی که الان پرداخت می‌شود
        # هرچقدر از مبلغ خرید فعلی باقی بماند، مانده حساب همان فاکتور می‌شود (فقط اگر خرید بالای 3,000,000 تومان باشد)
        # ========================================
        raw_settlement = request.data.get('current_payment_amount')
        if raw_settlement in (None, ''):
            raw_settlement = request.data.get('settlement_amount')
        settlement_amount = None
        if raw_settlement is not None and raw_settlement != '':
            try:
                settlement_amount = max(int(float(raw_settlement)), 0)
            except (TypeError, ValueError):
                settlement_amount = 0

        # پرچم «پرداخت کامل» از فرانت: ممکن است مبلغ نمایشی سبد با مبلغ نهایی
        # سرور (قیمت پخش‌کننده/تخفیف/ارسال) متفاوت باشد. در این حالت کارت به کارت
        # باید دقیقاً کل مبلغ فاکتور را پرداخت کند، نه مبلغی که فرانت ارسال کرده است.
        raw_pay_full = (
            request.data.get('pay_full')
            or request.data.get('full_payment')
            or request.data.get('pay_full_amount')
            or ''
        )
        pay_full = str(raw_pay_full).strip().lower() in ('1', 'true', 'yes', 'on')

        # ========================================
        # پرداخت مانده حساب یک فاکتور قبلی (شماره فاکتور + مبلغ + رسید)
        # ========================================
        prev_invoice_raw = (
            request.data.get('prev_invoice_number')
            or request.data.get('previous_invoice_number')
            or request.data.get('prev_invoice_id')
            or request.data.get('previous_invoice_id')
            or request.data.get('invoice_number')
            or ''
        )
        prev_invoice_raw = str(prev_invoice_raw).strip()
        raw_prev_amount = request.data.get('prev_payment_amount')
        if raw_prev_amount in (None, ''):
            raw_prev_amount = request.data.get('previous_payment_amount')
        prev_payment_amount = 0
        if raw_prev_amount is not None and raw_prev_amount != '':
            try:
                prev_payment_amount = max(int(float(raw_prev_amount)), 0)
            except (TypeError, ValueError):
                prev_payment_amount = 0
        has_prev_payment_request = bool(prev_invoice_raw or prev_payment_amount > 0 or prev_receipt_files)

        # سفارش مشتری از سایت (چه از منشی و چه از پخش‌کننده) تا تأیید
        # فروشنده «در انتظار» می‌ماند؛ فقط پرداخت آنلاین مسیر درگاه دارد.
        is_customer_order = user.role == 'CUSTOMER'
        is_distributor_sale = user.role == 'DISTRIBUTOR'
        is_website_sale = is_customer_order or is_distributor_sale

        if is_customer_order and method is None:
            return Response(
                {'error': 'انتخاب روش پرداخت الزامی است'},
                status=status.HTTP_400_BAD_REQUEST
            )

        defer_debt = (
            is_website_sale
            and method is not None
            and method != Payment.Method.ONLINE
        )
        is_balance_request = is_customer_order and method == Payment.Method.BALANCE

        coupon_code = request.data.get('coupon_code') or request.data.get('discount_code')

        # برای CARD در فرآیند جدید، الزام رسید بسته به مبلغ پرداخت خرید فعلی در view بررسی می‌شود
        service_has_receipts = bool(receipt_files)
        if is_website_sale and method == Payment.Method.CARD:
            service_has_receipts = True

        try:
            order = OrderService.create_order_from_cart(
                customer,
                request_items=request_items,
                defer_debt=defer_debt,
                trust_client_prices=manual_sale,
                allow_product_creation=manual_sale,
                payment_method=method,
                has_receipts=service_has_receipts,
                enforce_rules=is_website_sale and method is not None,
                enforce_balance_min=is_customer_order,
                coupon_code=coupon_code,
            )
        except ValueError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

        # ثبت روش پرداخت انتخاب‌شده و رسیدهای بارگذاری‌شده
        # اگر مشتری «تسویه بخشی از حساب» وارد کرده باشد، مبلغ پرداختی
        # همان مبلغ دستی است (نه کل فاکتور).
        # ============================
        # اعتبارسنجی و ثبت پرداخت خرید فعلی (طبق قواعد جدید)
        # - کارت به کارت: مشتری مبلغ پرداخت خرید فعلی را دستی وارد می‌کند؛
        #   هر باقیمانده به‌عنوان مانده حساب همان فاکتور ثبت می‌شود فقط اگر خرید بالای 3,000,000 تومان باشد.
        # - روش «مانده حساب»: فیلد مبلغ پرداخت ندارد و کل خرید به‌صورت بدهی ثبت می‌شود (فقط خرید بالای 3,000,000 تومان).
        # ============================
        order_total = int(order.total_price or 0)
        current_paid_amount = 0
        create_current_payment = False

        if settlement_amount is not None and settlement_amount > order_total:
            settlement_amount = order_total

        if method == Payment.Method.BALANCE:
            # بدون مبلغ پرداخت در این بخش؛ کل خرید بدهی می‌شود
            settlement_amount = 0
            current_paid_amount = 0
            create_current_payment = False
            # ایمنی اضافه: فقط خریدهای بالای 3,000,000 تومان
            if order_total <= MIN_BALANCE_PURCHASE:
                self._abort_created_order(order)
                return Response(
                    {'error': 'امکان ثبت خرید با «مانده حساب» فقط برای خریدهای بالای ۳,۰۰۰,۰۰۰ تومان وجود دارد.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        elif method == Payment.Method.CARD:
            # در پرداخت کامل، مبلغ نهایی سرور معتبر است (قیمت پخشکننده/تخفیف/ارسال
            # ممکن است با مبلغ نمایشی سبد متفاوت باشد).
            if pay_full:
                settlement_amount = order_total
            if settlement_amount is None:
                settlement_amount = order_total
            current_paid_amount = int(settlement_amount or 0)
            if current_paid_amount <= 0:
                # پرداخت 0 در کارت به کارت فقط اگر کل مبلغ به بدهی برود و خرید بالای 3M باشد مجاز است
                if order_total <= MIN_BALANCE_PURCHASE:
                    self._abort_created_order(order)
                    return Response(
                        {'error': 'برای خریدهای تا سقف ۳,۰۰۰,۰۰۰ تومان، مبلغ پرداخت خرید فعلی باید برابر کل مبلغ فاکتور باشد.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                settlement_amount = 0
                create_current_payment = False
            else:
                if current_paid_amount > order_total:
                    current_paid_amount = order_total
                    settlement_amount = order_total
                remainder = order_total - current_paid_amount
                if remainder > 0 and order_total <= MIN_BALANCE_PURCHASE:
                    self._abort_created_order(order)
                    return Response(
                        {'error': 'ایجاد مانده حساب برای خرید فعلی فقط در خریدهای بالای ۳,۰۰۰,۰۰۰ تومان مجاز است؛ لطفاً کل مبلغ فاکتور را پرداخت کنید.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                if not receipt_files:
                    self._abort_created_order(order)
                    return Response(
                        {'error': 'بارگذاری تصویر رسید پرداخت خرید فعلی الزامی است.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                create_current_payment = True
        else:
            # سایر روش‌ها: رفتار سازگار قبلی (پرداخت کامل یا مبلغ تسویه در صورت ارسال)
            if settlement_amount is None:
                current_paid_amount = order_total
            else:
                current_paid_amount = int(settlement_amount or 0)
                if current_paid_amount <= 0:
                    current_paid_amount = order_total
                    settlement_amount = 0
            create_current_payment = order_total > 0

        # در کارت به کارت اگر مبلغ کمتر از کل باشد، settlement_amount روی فاکتور ذخیره می‌شود
        # تا در تأیید فاکتور همان مبلغ به‌عنوان پرداخت اعمال و باقی‌مانده بدهی بماند.
        effective_settlement = 0
        if method == Payment.Method.CARD and 0 < current_paid_amount < order_total:
            effective_settlement = current_paid_amount
        elif method not in (Payment.Method.BALANCE,) and settlement_amount and settlement_amount > 0 and settlement_amount < order_total:
            # سازگاری با منطق قبلی تسویه دستی
            effective_settlement = int(settlement_amount)

        payment = None
        if method is not None and create_current_payment and order_total > 0:
            payment_amount = current_paid_amount if current_paid_amount > 0 else order_total
            # برای پرداخت کامل خرید فعلی (بدون باقیمانده بدهی ناشی از تسویه جزئی کارت‌به‌کارت جدید)
            # در روش کارت به کارت/نقدی مبلغ پرداخت همان مبلغ واردشده است.
            if method == Payment.Method.CARD and effective_settlement > 0:
                payment_amount = effective_settlement
            payment = Payment.objects.create(
                order=order,
                amount=payment_amount,
                method=method
            )
            if receipt_files:
                save_payment_receipts(payment, receipt_files)

        # ذخیره مبلغ تسویه روی فاکتور برای نمایش/اعمال در تأیید
        if effective_settlement > 0:
            order.settlement_amount = effective_settlement
            order.save(update_fields=['settlement_amount'])
        elif method == Payment.Method.BALANCE:
            # بدون پرداخت در این بخش
            if order.settlement_amount:
                order.settlement_amount = 0
                order.save(update_fields=['settlement_amount'])

        # ============================
        # پرداخت مانده حساب یک فاکتور قبلی (شماره فاکتور + مبلغ + رسید)
        # این پرداخت به‌صورت مستقل و در انتظار تأیید ثبت می‌شود و پس از تأیید از مانده همان فاکتور کسر می‌شود.
        # ============================
        prev_payment_result = None
        if has_prev_payment_request:
            if not prev_invoice_raw or prev_payment_amount <= 0 or not prev_receipt_files:
                self._abort_created_order(order)
                return Response(
                    {'error': 'برای پرداخت مانده حساب فاکتور قبلی، شماره فاکتور، مبلغ پرداخت و تصویر رسید الزامی است.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            target_prev_order = None
            q_prev = Order.objects.select_related('customer__distributor', 'customer__user')
            # جداسازی گروه مشتریان منشی/پخش‌کننده: مشتری فقط فاکتورهای خودش
            if is_customer_order or is_distributor_sale:
                q_prev = q_prev.filter(customer=customer)
            # تلاش بر اساس شناسه عددی یا کد رهگیری
            if prev_invoice_raw.isdigit():
                target_prev_order = q_prev.filter(id=int(prev_invoice_raw)).first()
            if target_prev_order is None:
                target_prev_order = q_prev.filter(tracking_code__iexact=prev_invoice_raw).first()

            if target_prev_order is None:
                self._abort_created_order(order)
                return Response(
                    {'error': 'فاکتور قبلی یافت نشد یا متعلق به شما نیست.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if target_prev_order.id == order.id:
                self._abort_created_order(order)
                return Response(
                    {'error': 'امکان پرداخت مانده حساب برای همین فاکتور جاری وجود ندارد.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # مانده قابل پرداخت همان فاکتور
            from django.db.models import Sum as _Sum
            prev_success_paid = target_prev_order.payments.filter(status=Payment.Status.SUCCESS).aggregate(s=_Sum('amount'))['s'] or 0
            prev_total = int(target_prev_order.total_price or 0)
            prev_remaining = max(prev_total - int(prev_success_paid), 0)
            if (
                prev_remaining <= 0
                or target_prev_order.status in ('CANCELLED', 'REJECTED')
                or target_prev_order.finance_reversed
                or not target_prev_order.debt_recorded
            ):
                self._abort_created_order(order)
                return Response(
                    {'error': 'این فاکتور مانده حساب قابل پرداخت ندارد.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if prev_payment_amount > prev_remaining:
                self._abort_created_order(order)
                return Response(
                    {'error': f'مبلغ پرداخت مانده حساب بیشتر از مانده این فاکتور است (مانده: {prev_remaining} تومان).'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            prev_pay = Payment.objects.create(
                order=target_prev_order,
                amount=prev_payment_amount,
                method=Payment.Method.CARD,
                status=Payment.Status.PENDING,
            )
            save_payment_receipts(prev_pay, prev_receipt_files)
            prev_payment_result = {
                'payment_id': prev_pay.id,
                'order_id': target_prev_order.id,
                'invoice_number': target_prev_order.tracking_code or target_prev_order.id,
                'amount': int(prev_payment_amount),
                'status': prev_pay.status,
            }

            # اعلان برای بررسی‌کننده مربوطه
            prev_invoice_msg = (
                f"درخواست پرداخت مانده فاکتور #{target_prev_order.id} "
                f"به مبلغ {int(prev_payment_amount)} تومان ثبت شد و در انتظار تأیید است."
            )
            if getattr(target_prev_order.customer, 'distributor_id', None):
                notify_distributor(target_prev_order.customer, "پرداخت مانده فاکتور در انتظار تأیید", prev_invoice_msg)
            else:
                notify_secretaries("پرداخت مانده فاکتور در انتظار تأیید", prev_invoice_msg)

        # ثبت چک مشتری (در انتظار بررسی منشی) با لینک به همان سفارش/پرداخت
        if method == Payment.Method.CHECK and check_register_date and check_due_date:
            from apps.finance.models import Check
            check_amount = payment.amount if payment is not None else order.total_price
            existing_check = Check.objects.filter(order=order).order_by('-id').first()
            if existing_check is None and payment is not None:
                existing_check = Check.objects.filter(payment=payment).order_by('-id').first()
            if existing_check is None:
                Check.objects.create(
                    customer=customer,
                    order=order,
                    payment=payment,
                    check_number='',
                    bank_name='',
                    amount=check_amount,
                    register_date=check_register_date,
                    issue_date=check_register_date,
                    due_date=check_due_date,
                    status=Check.Status.PENDING,
                    registered_by=getattr(user, 'role', 'CUSTOMER') or 'CUSTOMER',
                )
            else:
                # بروزرسانی در صورت وجود رکورد قبلی مرتبط (ایمنی)
                updates = []
                if not existing_check.register_date:
                    existing_check.register_date = check_register_date; updates.append('register_date')
                if not existing_check.issue_date:
                    existing_check.issue_date = check_register_date; updates.append('issue_date')
                existing_check.due_date = check_due_date; updates.append('due_date')
                if existing_check.order_id != order.id:
                    existing_check.order = order; updates.append('order')
                if payment is not None and existing_check.payment_id != payment.id:
                    existing_check.payment = payment; updates.append('payment')
                if updates:
                    existing_check.save(update_fields=list(dict.fromkeys(updates + ['updated_at'])))

        AuditService.log(
            user=user,
            action="CREATE",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} created from cart by {user.username}"
        )

        # ========================================
        # اعلان‌های پس از ثبت فاکتور
        # ========================================
        customer_name = (
            clean_name(customer.company_name)
            or display_name(customer.user, default=f"مشتری #{customer.id}")
        )

        if defer_debt:
            if is_balance_request:
                balance_message = (
                    f"{customer_name} درخواست خرید با مانده‌حساب به مبلغ "
                    f"{int(order.total_price)} تومان ثبت کرد "
                    f"(فاکتور #{order.id})؛ تا زمان تأیید، خرید نهایی نمی‌شود."
                )
                notify_distributor(
                    customer,
                    "درخواست خرید با مانده حساب",
                    balance_message,
                )
                notify_secretaries(
                    "درخواست خرید با مانده حساب",
                    balance_message,
                )
            else:
                invoice_message = (
                    f"فاکتور #{order.id} از {customer_name} به مبلغ "
                    f"{int(order.total_price)} تومان "
                    f"(خرید {int(order.subtotal)} + ارسال "
                    f"{int(order.shipping_cost)}) در انتظار تأیید است."
                )
                notify_secretaries(
                    "فاکتور جدید در انتظار تأیید",
                    invoice_message,
                )
                notify_distributor(
                    customer,
                    "فاکتور جدید مشتری شما",
                    invoice_message,
                )

            # متن دقیق درخواستی کارفرما برای مشتری
            notify_customer(
                customer,
                "ثبت فاکتور خرید",
                (
                    f"خرید شما به شماره فاکتور #{order.id} برای منشی ارسال شد."
                    "لطفا منتظر تایید ما باشید .باتشکر از صبوری شما"
                ),
            )

        response_data = self.get_serializer(order).data
        if prev_payment_result:
            response_data['previous_invoice_payment'] = prev_payment_result
        return Response(
            response_data,
            status=status.HTTP_201_CREATED
        )

    def perform_update(self, serializer):
        old_status = serializer.instance.status if serializer.instance else None
        new_status = serializer.validated_data.get("status", old_status)

        if old_status == 'CANCELLED' and new_status != 'CANCELLED':
            raise exceptions.ValidationError(
                'فاکتور لغو شده قابل تغییر وضعیت نیست'
            )

        # درخواست مانده‌حساب یک مسیر مالی ویژه دارد و نباید با ویرایش عمومی
        # مستقیم به «تایید شده» برسد یا اثر مالی آن دور زده شود.
        # Allow generic status changes only for terminal outcomes that need to
        # reverse finance / release coupons. All other edits must go through the
        # dedicated approve / reject / cancel endpoints.
        if old_status == 'AWAITING_APPROVAL' and new_status != 'REJECTED':
            raise exceptions.ValidationError(
                'درخواست مانده‌حساب فقط از مسیر تأیید/لغو یا لغو سفارش بررسی می‌شود'
            )

        order = serializer.save()

        if order.status == 'CANCELLED':
            self._handle_cancel_side_effects(order)
        elif order.status == 'REJECTED' and old_status in ('PENDING', 'AWAITING_APPROVAL'):
            # مسیر ویرایش عمومی هم باید مثل مسیر رسمی رد فاکتور، اثرات مالی
            # را برگرداند و کد تخفیف مصرف‌شده را آزاد کند.
            OrderService.reverse_order_finance(order)
            OrderService.release_coupon(order)
            self._reject_related_checks(order)

        AuditService.log(
            user=self.request.user,
            action="UPDATE",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} updated by {self.request.user.username}"
        )
        return order

    def _reject_related_checks(self, order):
        """ابطال چکهای درانتظار/تاییدشدهی مرتبط با فاکتور رد/لغوشده."""
        try:
            from apps.finance.models import Check

            order_checks = Check.objects.filter(order_id=order.pk)
            if not order_checks.exists():
                order_checks = Check.objects.filter(payment__order_id=order.pk)
            order_checks.filter(
                status__in=[Check.Status.PENDING, Check.Status.APPROVED]
            ).update(status=Check.Status.REJECTED)
        except Exception:
            # کمبود/ناسازگاری سابقه نباید جلوی لغو یا رد فاکتور را بگیرد.
            pass

    def _handle_cancel_side_effects(self, order):
        """اثرات جانبی لغو فاکتور: برگشت مالی، ابطال پرداخت/چک و آزادسازی کوپن."""
        OrderService.reverse_order_finance(order)
        order.payments.filter(
            status=Payment.Status.PENDING
        ).update(
            status=Payment.Status.FAILED
        )
        OrderService.release_coupon(order)
        self._reject_related_checks(order)
        # وضعیت تازه (finance_reversed و موجودی) برای پاسخ API
        order.refresh_from_db()

    def perform_destroy(self, instance):
        order_id = instance.id
        self._handle_cancel_side_effects(instance)
        instance.delete()
        AuditService.log(
            user=self.request.user,
            action="DELETE",
            model_name="Order",
            object_id=order_id,
            description=f"Order #{order_id} deleted by {self.request.user.username}"
        )

    @action(detail=True, methods=['post'])
    def change_status(self, request, pk=None):
        """تغییر وضعیت سفارش (عمومی)"""
        order = self.get_object()
        new_status = request.data.get('status')
        
        if not new_status:
            return Response(
                {'error': 'وضعیت جدید الزامی است'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        valid_statuses = [choice[0] for choice in Order.STATUS_CHOICES]
        if new_status not in valid_statuses:
            return Response(
                {'error': f'وضعیت نامعتبر. موارد مجاز: {valid_statuses}'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        old_status = order.status

        if old_status == 'CANCELLED' and new_status != 'CANCELLED':
            return Response(
                {'error': 'فاکتور لغو شده قابل تغییر وضعیت نیست'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # تغییر مستقیم وضعیت به «تایید شده» یا «رد شده» باید از همان مسیر
        # رسمی تأیید فاکتور عبور کند تا بدهی، موجودی و پرداخت‌ها دقیقاً
        # یک‌بار ثبت شوند و اعلان مشتری هم ارسال شود.
        # «تحویل شده» فقط پس از تأیید و ارسال معنا دارد؛ وگرنه بدهی
        # فاکتور ثبت نمی‌شود و حساب مشتری ناقص می‌ماند.
        if new_status == 'DELIVERED' and old_status not in ('CONFIRMED', 'PREPARING', 'SHIPPED'):
            return Response(
                {'error': 'فاکتور فقط پس از تأیید و ارسال قابل «تحویل شده» است'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if new_status in ('CONFIRMED', 'REJECTED') and old_status in ('PENDING', 'AWAITING_APPROVAL'):
            try:
                if new_status == 'CONFIRMED':
                    order = OrderService.approve_invoice(
                        order,
                        reviewer=request.user,
                        note=request.data.get('note') or '',
                    )
                    self._notify_invoice_approved(order)
                else:
                    reason = request.data.get('reason') or request.data.get('note') or ''
                    order = OrderService.reject_invoice(order, reason=reason)
                    self._notify_invoice_rejected(order, reason)
            except ValueError as e:
                return Response(
                    {'error': str(e)},
                    status=status.HTTP_400_BAD_REQUEST
                )
        else:
            order.status = new_status
            order.save()

        if new_status == 'CANCELLED':
            self._handle_cancel_side_effects(order)

        # اگر وضعیت به DELIVERED تغییر کرد، کد رهگیری تولید کن
        if new_status == 'DELIVERED' and not order.tracking_code:
            order.generate_tracking_code()
        
        AuditService.log(
            user=request.user,
            action="UPDATE",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} status changed from {old_status} to {new_status}"
        )
        
        serializer = self.get_serializer(order)
        return Response(serializer.data)

    @action(detail=True, methods=['post'])
    def confirm(self, request, pk=None):
        """تأیید رسمی فاکتور (منشی/ادمین) و ثبت اثرات حسابداری."""
        order = self.get_object()

        if order.status not in ('PENDING', 'AWAITING_APPROVAL'):
            return Response(
                {'error': 'فقط فاکتورهای در انتظار بررسی قابل تأیید هستند'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # ========================================
        # مبلغ تسویه تأییدشده توسط منشی
        # منشی رسید مشتری را بررسی کرده و مبلغ واقعی پرداختی را
        # دستی وارد می‌کند؛ همین مبلغ از مانده حساب مشتری کسر می‌شود.
        # ========================================
        raw_confirmed = request.data.get('settlement_confirmed_amount')
        confirmed_amount = None
        if raw_confirmed is not None and raw_confirmed != '':
            try:
                confirmed_amount = max(int(float(raw_confirmed)), 0)
            except (TypeError, ValueError):
                confirmed_amount = None

        if confirmed_amount is not None and order.settlement_amount and order.settlement_amount > 0:
            from apps.payments.models import Payment as _Payment

            order.settlement_confirmed_amount = confirmed_amount
            order.save(update_fields=['settlement_confirmed_amount'])

            pending_pay = (
                order.payments
                .filter(status=_Payment.Status.PENDING)
                .order_by('-id')
                .first()
            )
            if pending_pay:
                pending_pay.amount = confirmed_amount
                pending_pay.save(update_fields=['amount'])

        try:
            order = OrderService.approve_invoice(
                order,
                reviewer=request.user,
                note=request.data.get('note') or '',
            )
        except ValueError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

        self._notify_invoice_approved(order)

        AuditService.log(
            user=request.user,
            action="CONFIRM",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} confirmed by {request.user.username}"
        )
        return Response(self.get_serializer(order).data)

    @action(detail=True, methods=['post'])
    def approve_invoice(self, request, pk=None):
        """تأیید فاکتور توسط منشی یا پخش‌کننده صاحب مشتری."""
        order = self.get_object()

        if not self._can_review_invoice(request.user, order):
            return Response(
                {'error': 'اجازه بررسی این فاکتور را ندارید'},
                status=status.HTTP_403_FORBIDDEN
            )

        if order.status not in ('PENDING', 'AWAITING_APPROVAL'):
            return Response(
                {'error': 'این فاکتور قبلاً بررسی شده است'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # ========================================
        # مبلغ تسویه تأییدشده توسط منشی/پخش‌کننده
        # منشی رسید مشتری را بررسی کرده و مبلغ واقعی پرداختی را
        # دستی وارد می‌کند؛ همین مبلغ از مانده حساب مشتری کسر می‌شود.
        # ========================================
        raw_confirmed = request.data.get('settlement_confirmed_amount')
        confirmed_amount = None
        if raw_confirmed is not None and raw_confirmed != '':
            try:
                confirmed_amount = max(int(float(raw_confirmed)), 0)
            except (TypeError, ValueError):
                confirmed_amount = None

        if confirmed_amount is not None:
            # اگر مبلغ تأییدشده با مبلغ درخواستی مشتری فرق دارد،
            # مبلغ پرداخت (Payment) به مبلغ تأییدشده به‌روزرسانی می‌شود.
            from apps.payments.models import Payment as _Payment

            if order.settlement_amount and order.settlement_amount > 0:
                order.settlement_confirmed_amount = confirmed_amount
                order.save(update_fields=['settlement_confirmed_amount'])

                # به‌روزرسانی مبلغ پرداخت معلول همین فاکتور
                pending_pay = (
                    order.payments
                    .filter(status=_Payment.Status.PENDING)
                    .order_by('-id')
                    .first()
                )
                if pending_pay:
                    pending_pay.amount = confirmed_amount
                    pending_pay.save(update_fields=['amount'])

        try:
            order = OrderService.approve_invoice(
                order,
                reviewer=request.user,
                note=request.data.get('note') or request.data.get('review_note') or '',
            )
        except ValueError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

        self._notify_invoice_approved(order)

        AuditService.log(
            user=request.user,
            action="APPROVE",
            model_name="Order",
            object_id=order.id,
            description=f"Invoice #{order.id} approved by {request.user.username}"
        )

        return Response(self.get_serializer(order).data)

    @action(detail=True, methods=['post'])
    def reject_invoice(self, request, pk=None):
        """رد فاکتور توسط منشی یا پخش‌کننده صاحب مشتری (بدون اثر مالی)."""
        order = self.get_object()

        if not self._can_review_invoice(request.user, order):
            return Response(
                {'error': 'اجازه بررسی این فاکتور را ندارید'},
                status=status.HTTP_403_FORBIDDEN
            )

        if order.status not in ('PENDING', 'AWAITING_APPROVAL'):
            return Response(
                {'error': 'این فاکتور قبلاً بررسی شده است'},
                status=status.HTTP_400_BAD_REQUEST
            )

        reason = (
            request.data.get('reason')
            or request.data.get('review_note')
            or request.data.get('note')
            or ''
        )

        try:
            order = OrderService.reject_invoice(order, reason=reason)
        except ValueError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

        self._notify_invoice_rejected(order, reason)

        AuditService.log(
            user=request.user,
            action="REJECT",
            model_name="Order",
            object_id=order.id,
            description=f"Invoice #{order.id} rejected by {request.user.username}"
        )

        return Response(self.get_serializer(order).data)

    @action(detail=True, methods=['post'])
    def apply_discount(self, request, pk=None):
        """اعمال یا حذف تخفیف روی فاکتورِ در انتظار تأیید (منشی/ادمین/پخش‌کننده مجاز).

        ورودی‌ها:
          - discount_amount: مبلغ تخفیف به تومان، یا
          - discount_percent: درصد تخفیف (از جمع اقلام)
          - discount_code: اختیاری؛ برچسب/کد تخفیف برای نمایش در فاکتور
          - clear=true برای حذف تخفیف

        جمع کل فاکتور دوباره محاسبه می‌شود و اگر بدهی فاکتور قبلاً در حساب
        مشتری ثبت شده باشد، اختلاف به‌صورت اتمیک روی حساب مشتری اصلاح می‌شود.
        """
        order = self.get_object()

        if not self._can_review_invoice(request.user, order):
            return Response(
                {'error': 'اجازه ویرایش این فاکتور را ندارید'},
                status=status.HTTP_403_FORBIDDEN
            )

        if order.status not in ('PENDING', 'AWAITING_APPROVAL'):
            return Response(
                {'error': 'تخفیف فقط پیش از تأیید نهایی فاکتور قابل اعمال است'},
                status=status.HTTP_400_BAD_REQUEST
            )

        data = request.data
        subtotal = int(order.subtotal or 0)
        shipping = int(order.shipping_cost or 0)
        old_total = int(order.total_price or 0)
        old_code = str(order.discount_code or '').strip()
        clear = str(data.get('clear', '')).lower() in ('1', 'true', 'yes')

        new_discount = 0
        if not clear:
            amount = data.get('discount_amount')
            percent = data.get('discount_percent')
            try:
                if amount is not None and str(amount).strip() != '':
                    new_discount = int(float(amount))
                elif percent is not None and str(percent).strip() != '':
                    p = float(percent)
                    if p < 0 or p > 100:
                        raise ValueError('percent out of range')
                    new_discount = int(subtotal * p / 100)
                else:
                    return Response(
                        {'error': 'مبلغ یا درصد تخفیف را وارد کنید'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            except (TypeError, ValueError):
                return Response(
                    {'error': 'مقدار تخفیف نامعتبر است'},
                    status=status.HTTP_400_BAD_REQUEST
                )

        new_discount = max(0, min(new_discount, subtotal))

        # اگر کد تخفیف در درخواست نیامده، همان کد قبلی حفظ می‌شود
        if 'discount_code' in data:
            new_code = str(data.get('discount_code') or '').strip()[:50]
        else:
            new_code = old_code if new_discount > 0 else ''
        if new_discount == 0:
            new_code = ''

        # اگر کوپن قبلی دیگر اعمال نمی‌شود، آزاد شود تا مشتری بتواند دوباره از آن استفاده کند
        if old_code and (new_discount == 0 or new_code.upper() != old_code.upper()):
            OrderService.release_coupon(order)

        new_total = max(subtotal - new_discount, 0) + shipping
        delta = new_total - old_total

        order.discount_amount = new_discount
        order.discount_code = new_code
        order.total_price = new_total
        order.save(update_fields=['discount_amount', 'discount_code', 'total_price'])

        # اصلاح بدهی ثبت‌شدهٔ همین فاکتور در حساب مشتری (مثبت یا منفی)
        if (
            delta
            and order.customer_id
            and order.debt_recorded
            and not order.finance_reversed
        ):
            FinanceService.adjust_debt(
                order.customer,
                delta,
                f"Adjust discount on Order #{order.id}",
                order=order,
            )

        AuditService.log(
            user=request.user,
            action="UPDATE",
            model_name="Order",
            object_id=order.id,
            description=(
                f"Invoice #{order.id} discount set to {new_discount} "
                f"by {request.user.username}"
            ),
        )

        return Response(self.get_serializer(order).data)

    def _can_review_invoice(self, user, order):
        """منشی/ادمین همه فاکتورها؛ پخش‌کننده فقط فاکتور مشتریان خودش."""
        if user.role in ['ADMIN', 'SECRETARY']:
            return True
        if user.role == 'DISTRIBUTOR' and order.customer_id:
            distributor = getattr(order.customer, 'distributor', None)
            return bool(distributor and distributor.user_id == user.id)
        return False

    def _invoice_customer_label(self, order):
        customer = order.customer
        return (
            customer.company_name
            or customer.full_name
            or (customer.user.username if customer.user_id else '')
            or f"مشتری #{customer.id}"
        )

    def _notify_invoice_approved(self, order):
        notify_customer(
            order.customer,
            "فاکتور خرید شما تأیید شد",
            (
                f"فاکتور #{order.id} به مبلغ {int(order.total_price)} تومان "
                f"(خرید {int(order.subtotal)} + ارسال {int(order.shipping_cost)}) "
                "تأیید و به‌صورت رسمی در حساب شما ثبت شد."
            ),
        )

    def _notify_invoice_rejected(self, order, reason=""):
        suffix = f" دلیل: {reason}" if reason else ""
        notify_customer(
            order.customer,
            "فاکتور خرید شما رد شد",
            (
                f"فاکتور #{order.id} به مبلغ {int(order.total_price)} تومان "
                f"رد شد.{suffix}"
            ),
        )

    @action(detail=True, methods=['post'])
    def approve_balance(self, request, pk=None):
        """تأیید پخش‌کننده روی درخواست خرید با مانده‌حساب.

        تا پیش از این تأیید هیچ بدهی‌ای در حساب مشتری ثبت نشده است؛ با تأیید،
        بدهی دقیقاً یک‌بار ثبت و فاکتور «تایید شده» می‌شود.
        """
        order = self._get_balance_request_for_approver(request)

        if order is None:
            return self._balance_request_error()

        if order.status != 'AWAITING_APPROVAL':
            return Response(
                {'error': 'این درخواست قبلاً بررسی شده است'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            order = OrderService.approve_balance_request(order)
        except ValueError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

        self._notify_customer(
            order,
            title="درخواست خرید شما تأیید شد",
            message=(
                f"پخش‌کننده خرید شما با مانده‌حساب را تأیید کرد؛ مبلغ "
                f"{int(order.total_price)} تومان به مانده حساب شما اضافه شد "
                f"(فاکتور {order.tracking_code or '#' + str(order.id)})."
            ),
        )

        AuditService.log(
            user=request.user,
            action="APPROVE",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} balance request approved by {request.user.username}"
        )

        return Response(self.get_serializer(order).data)

    @action(detail=True, methods=['post'])
    def reject_balance(self, request, pk=None):
        """رد درخواست خرید با مانده‌حساب (بدون اثر مالی)."""
        order = self._get_balance_request_for_approver(request)

        if order is None:
            return self._balance_request_error()

        if order.status != 'AWAITING_APPROVAL':
            return Response(
                {'error': 'این درخواست قبلاً بررسی شده است'},
                status=status.HTTP_400_BAD_REQUEST
            )

        reason = request.data.get('reason') or ''

        try:
            order = OrderService.reject_invoice(order, reason=reason)
        except ValueError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

        self._notify_invoice_rejected(order, reason)

        AuditService.log(
            user=request.user,
            action="REJECT",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} balance request rejected by {request.user.username}"
        )

        return Response(self.get_serializer(order).data)

    def _get_balance_request_for_approver(self, request):
        """سفارش فقط به پخش‌کننده‌ی خودِ مشتری (یا ادمین/منشی) قابل بررسی است."""
        order = self.get_object()

        if order.status != 'AWAITING_APPROVAL':
            return order

        user = request.user

        if user.role in ['ADMIN', 'SECRETARY']:
            return order

        if (
            user.role == 'DISTRIBUTOR'
            and order.customer.distributor_id
            and order.customer.distributor.user_id == user.id
        ):
            return order

        return None

    def _balance_request_error(self):
        return Response(
            {'error': 'این درخواست متعلق به مشتریان شما نیست'},
            status=status.HTTP_403_FORBIDDEN
        )

    def _notify_customer(self, order, title, message):
        try:
            from apps.notifications.models import Notification

            if not order.customer.user_id:
                return

            Notification.objects.create(
                user_id=order.customer.user_id,
                title=title,
                message=message,
                type=Notification.Type.MESSAGE,
            )
        except Exception:
            pass

    @action(detail=True, methods=['post'])
    def prepare(self, request, pk=None):
        """آماده‌سازی سفارش"""
        order = self.get_object()
        if order.status != 'CONFIRMED':
            return Response(
                {'error': 'فقط سفارشات تایید شده قابل آماده‌سازی هستند'},
                status=status.HTTP_400_BAD_REQUEST
            )
        order.status = 'PREPARING'
        order.save()
        AuditService.log(
            user=request.user,
            action="PREPARE",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} is being prepared by {request.user.username}"
        )
        return Response(self.get_serializer(order).data)

    @action(detail=True, methods=['post'])
    def ship(self, request, pk=None):
        """ارسال سفارش"""
        order = self.get_object()
        if order.status != 'PREPARING':
            return Response(
                {'error': 'فقط سفارشات آماده شده قابل ارسال هستند'},
                status=status.HTTP_400_BAD_REQUEST
            )
        order.status = 'SHIPPED'
        order.save()
        if not order.tracking_code:
            order.generate_tracking_code()
        AuditService.log(
            user=request.user,
            action="SHIP",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} shipped by {request.user.username}"
        )
        return Response(self.get_serializer(order).data)

    @action(detail=True, methods=['post'])
    def deliver(self, request, pk=None):
        """تحویل سفارش"""
        order = self.get_object()
        if order.status != 'SHIPPED':
            return Response(
                {'error': 'فقط سفارشات ارسال شده قابل تحویل هستند'},
                status=status.HTTP_400_BAD_REQUEST
            )
        order.status = 'DELIVERED'
        order.delivered_at = timezone.now()
        order.save(update_fields=['status', 'delivered_at', 'updated_at'])
        AuditService.log(
            user=request.user,
            action="DELIVER",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} delivered by {request.user.username}"
        )
        return Response(self.get_serializer(order).data)

    @action(detail=True, methods=['post'])
    def confirm_delivery(self, request, pk=None):
        """تایید تحویل گرفتن سفارش توسط مشتری (فقط مالک سفارش)."""
        order = self.get_object()

        is_owner = (
            request.user.is_authenticated
            and order.customer_id
            and order.customer.user_id == request.user.id
        )
        is_staff = request.user.role in ['ADMIN', 'SECRETARY']

        if not is_staff and not is_owner:
            return Response(
                {'error': 'فقط صاحب سفارش می‌تواند تحویل را تایید کند'},
                status=status.HTTP_403_FORBIDDEN
            )

        if order.status == 'DELIVERED':
            return Response(
                {'message': 'سفارش قبلاً تحویل گرفته شده است'},
                status=status.HTTP_200_OK
            )

        if order.status not in ['SHIPPED', 'PREPARING', 'CONFIRMED']:
            return Response(
                {'error': 'این سفارش در وضعیت قابل تحویل نیست'},
                status=status.HTTP_400_BAD_REQUEST
            )

        order.status = 'DELIVERED'
        order.delivered_at = timezone.now()
        order.save(update_fields=['status', 'delivered_at', 'updated_at'])
        if not order.tracking_code:
            order.generate_tracking_code()

        AuditService.log(
            user=request.user,
            action="DELIVER",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} delivered (confirmed by customer) by {request.user.username}"
        )

        serializer = self.get_serializer(order)
        return Response(serializer.data)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        """لغو سفارش (پرسنل، یا مشتری صاحب سفارش در وضعیت در انتظار)"""
        order = self.get_object()

        is_owner = (
            request.user.is_authenticated
            and order.customer_id
            and order.customer.user_id == request.user.id
        )
        is_staff = request.user.role in ['ADMIN', 'SECRETARY']

        if not is_staff and not is_owner:
            return Response(
                {'error': 'فقط صاحب سفارش یا پرسنل می‌توانند سفارش را لغو کنند'},
                status=status.HTTP_403_FORBIDDEN
            )

        if is_owner and not is_staff and order.status not in ['PENDING', 'CONFIRMED']:
            return Response(
                {'error': 'مشتری فقط می‌تواند سفارش در انتظار یا تاییدشده را لغو کند'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if order.status in ['DELIVERED', 'CANCELLED', 'REJECTED']:
            return Response(
                {'error': 'سفارشات تحویل شده یا لغو شده قابل لغو نیستند'},
                status=status.HTTP_400_BAD_REQUEST
            )

        order.status = 'CANCELLED'
        order.save()
        self._handle_cancel_side_effects(order)
        AuditService.log(
            user=self.request.user,
            action="CANCEL",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} cancelled by {self.request.user.username}"
        )
        return Response(self.get_serializer(order).data)

    @action(detail=False, methods=['get'], url_path='invoice-lookup')
    def invoice_lookup(self, request):
        """جستجوی فاکتور برای پرداخت مانده حساب قبلی (نمایش مانده قابل پرداخت همان فاکتور)."""
        number = str(
            request.query_params.get('number')
            or request.query_params.get('invoice_number')
            or request.query_params.get('tracking_code')
            or ''
        ).strip()
        if not number:
            return Response({'error': 'شماره فاکتور الزامی است'}, status=status.HTTP_400_BAD_REQUEST)

        user = request.user
        qs = Order.objects.select_related('customer__distributor', 'customer__user').prefetch_related('payments')

        # مشتری (منشی/پخش‌کننده) فقط فاکتورهای خودش را می‌تواند ببیند
        if hasattr(user, 'customer_profile') and user.customer_profile:
            qs = qs.filter(customer=user.customer_profile)
        elif user.role == 'DISTRIBUTOR':
            # پخش‌کننده در صورت نیاز فقط فاکتورهای مشتریان خودش
            qs = qs.filter(customer__distributor__user=user)
        elif user.role not in ('ADMIN', 'SECRETARY'):
            return Response({'error': 'دسترسی ندارید'}, status=status.HTTP_403_FORBIDDEN)

        target = None
        if number.isdigit():
            target = qs.filter(id=int(number)).first()
        if target is None:
            target = qs.filter(tracking_code__iexact=number).first()
        if target is None:
            return Response({'error': 'فاکتور یافت نشد'}, status=status.HTTP_404_NOT_FOUND)

        success_paid = target.payments.filter(status=Payment.Status.SUCCESS).aggregate(s=Sum('amount'))['s'] or 0
        total = int(target.total_price or 0)
        paid = int(success_paid or 0)
        is_debt = bool(
            target.debt_recorded
            and not target.finance_reversed
            and target.status not in ('CANCELLED', 'REJECTED')
        )
        remaining = max(total - paid, 0) if is_debt else 0
        payable = remaining > 0 and is_debt

        return Response({
            'id': target.id,
            'invoice_number': target.tracking_code or target.id,
            'tracking_code': target.tracking_code,
            'status': target.status,
            'total': total,
            'paid': paid,
            'remaining': remaining,
            'payable': payable,
            'customer_name': self._invoice_customer_label(target),
            'created_at': target.created_at,
        })

    @action(detail=False, methods=['get'])
    def today(self, request):
        """دریافت سفارشات امروز"""
        today = datetime.now().date()
        orders = self.get_queryset().filter(created_at__date=today)
        total_income = orders.filter(
            debt_recorded=True,
            finance_reversed=False,
        ).exclude(
            status__in=('CANCELLED', 'REJECTED')
        ).aggregate(total=Sum('total_price'))['total'] or 0
        serializer = self.get_serializer(orders, many=True)
        return Response({
            'count': orders.count(),
            'total_income': total_income,
            'orders': serializer.data
        })

    @action(detail=False, methods=['get'])
    def statistics(self, request):
        """آمار کامل سفارشات"""
        queryset = self.get_queryset()
        
        total = queryset.count()
        pending = queryset.filter(status='PENDING').count()
        awaiting = queryset.filter(status='AWAITING_APPROVAL').count()
        rejected = queryset.filter(status='REJECTED').count()
        confirmed = queryset.filter(status='CONFIRMED').count()
        preparing = queryset.filter(status='PREPARING').count()
        shipped = queryset.filter(status='SHIPPED').count()
        delivered = queryset.filter(status='DELIVERED').count()
        cancelled = queryset.filter(status='CANCELLED').count()
        
        total_revenue = queryset.filter(
            status='DELIVERED',
            debt_recorded=True,
            finance_reversed=False,
        ).aggregate(total=Sum('total_price'))['total'] or 0
        
        # محاسبه میانگین قیمت سفارشات
        avg_price = queryset.aggregate(
            avg=Sum('total_price') / Count('id')
        )['avg'] or 0
        
        return Response({
            'total': total,
            'pending': pending,
            'confirmed': confirmed,
            'preparing': preparing,
            'shipped': shipped,
            'delivered': delivered,
            'awaiting_approval': awaiting,
            'rejected': rejected,
            'cancelled': cancelled,
            'total_revenue': total_revenue,
            'average_price': avg_price
        })

    @action(detail=True, methods=['get'])
    def items(self, request, pk=None):
        """دریافت آیتم‌های یک سفارش"""
        order = self.get_object()
        items = order.items.select_related('product').all()
        serializer = OrderItemSerializer(items, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['post'])
    def mark_printed(self, request, pk=None):
        """علامت‌گذاری فاکتور به‌عنوان چاپ‌شده"""
        order = self.get_object()
        order.is_printed = True
        order.save(update_fields=['is_printed'])
        AuditService.log(
            user=request.user,
            action="PRINT",
            model_name="Order",
            object_id=order.id,
            description=f"Order #{order.id} invoice printed by {request.user.username}"
        )
        return Response(self.get_serializer(order).data)

    @action(detail=False, methods=['get'])
    def pending_count(self, request):
        """تعداد سفارشات در انتظار"""
        count = self.get_queryset().filter(status='PENDING').count()
        return Response({'pending_orders': count})

    @action(detail=False, methods=['get'])
    def by_date_range(self, request):
        """سفارشات در بازه زمانی"""
        from_date = request.query_params.get('from_date')
        to_date = request.query_params.get('to_date')
        
        queryset = self.get_queryset()
        if from_date:
            queryset = queryset.filter(created_at__date__gte=from_date)
        if to_date:
            queryset = queryset.filter(created_at__date__lte=to_date)
        
        serializer = self.get_serializer(queryset, many=True)
        return Response({
            'count': queryset.count(),
            'orders': serializer.data
        })

    @action(detail=False, methods=['get'])
    def top_customers(self, request):
        """مشتریان برتر بر اساس تعداد و مبلغ سفارشات"""
        queryset = self.get_queryset().filter(status='DELIVERED')
        
        top_customers = queryset.values(
            'customer__id',
            'customer__company_name',
            'customer__user__username'
        ).annotate(
            order_count=Count('id'),
            total_spent=Sum('total_price')
        ).order_by('-total_spent')[:10]
        
        return Response(top_customers)