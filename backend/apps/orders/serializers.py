from rest_framework import serializers

import os
from datetime import timedelta

from django.utils import timezone
from django.db.models import Q, Sum, Value, DecimalField
from django.db.models.functions import Coalesce

from .models import Order, OrderItem
from apps.common.names import clean_name
from apps.payments.models import Payment


PAYMENT_METHOD_LABELS = {
    "CASH": "نقدی",
    "CARD": "کارت به کارت",
    "ONLINE": "پرداخت آنلاین",
    "BALANCE": "مانده حساب",
    "CHECK": "چکی",
}

PAYMENT_STATUS_LABELS = {
    "PENDING": "در انتظار تأیید",
    "SUCCESS": "موفق",
    "FAILED": "ناموفق",
}

STATUS_LABELS = {
    "PENDING": "در انتظار بررسی",
    "AWAITING_APPROVAL": "در انتظار تأیید",
    "CONFIRMED": "تأیید شده",
    "PREPARING": "در حال آماده‌سازی",
    "SHIPPED": "ارسال شده",
    "DELIVERED": "تحویل شده",
    "CANCELLED": "لغو شده",
    "REJECTED": "رد شده",
}


class OrderItemSerializer(serializers.ModelSerializer):

    product_name = serializers.CharField(
        source="product.name",
        read_only=True
    )

    discount = serializers.SerializerMethodField()
    total = serializers.SerializerMethodField()
    unit_label = serializers.SerializerMethodField()

    class Meta:

        model = OrderItem

        fields = [

            "id",
            "product",
            "product_name",
            "quantity",
            "price",
            "unit",
            "unit_label",
            "total",
            "discount"

        ]

    def get_unit_label(self, obj):
        return "کارتن" if obj.unit == "carton" else "بسته"

    def get_discount(self, obj):
        product = obj.product
        if not product or not product.discount_percent or product.discount_percent <= 0:
            return 0
        multiplier = (
            int(getattr(product, "pack_per_carton", 1) or 1)
            if obj.unit == "carton" else 1
        )
        per_unit = (int(product.base_price) * multiplier) - int(obj.price)
        if per_unit <= 0:
            return 0
        return per_unit * obj.quantity

    def get_total(self, obj):
        return int(obj.price) * int(obj.quantity)


class OrderSerializer(serializers.ModelSerializer):

    items = OrderItemSerializer(
        many=True,
        read_only=True
    )

    invoice_number = serializers.SerializerMethodField()
    customer_name = serializers.SerializerMethodField()
    paid_amount = serializers.SerializerMethodField()
    balance = serializers.SerializerMethodField()
    remaining_amount = serializers.SerializerMethodField()
    awaiting_approval = serializers.SerializerMethodField()
    payment_method = serializers.SerializerMethodField()
    payment_method_label = serializers.SerializerMethodField()
    payment_id = serializers.SerializerMethodField()
    payments = serializers.SerializerMethodField()
    receipts = serializers.SerializerMethodField()
    subtotal = serializers.SerializerMethodField()
    shipping_cost = serializers.SerializerMethodField()
    grand_total = serializers.SerializerMethodField()
    status_label = serializers.SerializerMethodField()
    total_discount = serializers.SerializerMethodField()
    discount_info = serializers.SerializerMethodField()
    ships_at = serializers.SerializerMethodField()
    ships_at_label = serializers.SerializerMethodField()
    delivery_confirmed = serializers.SerializerMethodField()
    customer_account_balance = serializers.SerializerMethodField()
    customer_total_debt = serializers.SerializerMethodField()
    customer_running_balance = serializers.SerializerMethodField()
    settlement_amount = serializers.SerializerMethodField()
    settlement_confirmed_amount = serializers.SerializerMethodField()

    checks_info = serializers.SerializerMethodField()

    class Meta:

        model = Order

        fields = [

            "id",
            "customer",
            "invoice_number",
            "customer_name",
            "status",
            "status_label",
            "total_price",
            "subtotal",
            "shipping_cost",
            "grand_total",
            "total_discount",
            "discount_code",
            "discount_amount",
            "discount_info",
            "ships_at",
            "ships_at_label",
            "delivery_confirmed",
            "paid_amount",
            "balance",
            "remaining_amount",
            "awaiting_approval",
            "debt_recorded",
            "finance_reversed",
            "payment_method",
            "payment_method_label",
            "payment_id",
            "payments",
            "receipts",
            "review_note",
            "reviewed_at",
            "tracking_code",
            "is_printed",
            "customer_account_balance",
            "customer_total_debt",
            "customer_running_balance",
            "settlement_amount",
            "settlement_confirmed_amount",
            "checks_info",
            "items",
            "created_at",
            "updated_at",
            "delivered_at"

        ]

        read_only_fields = [

            "total_price",
            "subtotal",
            "shipping_cost",
            "grand_total",
            "invoice_number",
            "paid_amount",
            "balance",
            "remaining_amount",
            "awaiting_approval",
            "debt_recorded",
            "finance_reversed",
            "payment_method",
            "payment_method_label",
            "payment_id",
            "payments",
            "receipts",
            "review_note",
            "reviewed_at",
            "checks_info",
            "status_label",
            "ships_at",
            "ships_at_label",
            "delivery_confirmed",
            "customer_account_balance",
            "customer_total_debt",
            "customer_running_balance",
            "settlement_amount",
            "settlement_confirmed_amount",
            "created_at",
            "updated_at",
            "delivered_at"

        ]

    def get_customer_name(self, obj):
        customer = obj.customer
        if not customer:
            return ""
        return (
            clean_name(customer.company_name)
            or clean_name(customer.full_name)
            or (clean_name(customer.user.username) if customer.user_id else "")
            or f"مشتری #{customer.id}"
        )

    def _success_payments(self, obj):
        return [p for p in obj.payments.all() if p.status == Payment.Status.SUCCESS]

    def get_paid_amount(self, obj):
        return sum(int(p.amount) for p in self._success_payments(obj))

    def get_balance(self, obj):
        # فاکتور رد شده یا لغو شده هیچ بدهی‌ای برای مشتری ایجاد نمی‌کند
        if obj.status in ("CANCELLED", "REJECTED") or obj.finance_reversed:
            return 0
        return max(int(obj.total_price) - self.get_paid_amount(obj), 0)

    def get_remaining_amount(self, obj):
        # تا پیش از تأیید فروشنده، فاکتور بدهی نیست؛ فاکتور رد/لغو شده هم
        # بدهی‌ای در حساب مشتری ندارد.
        if (
            not obj.debt_recorded
            or obj.finance_reversed
            or obj.status in ("CANCELLED", "REJECTED")
        ):
            return 0

        return self.get_balance(obj)

    def get_awaiting_approval(self, obj):
        return obj.status in ("PENDING", "AWAITING_APPROVAL")

    def get_subtotal(self, obj):
        return int(obj.subtotal or 0)

    def get_shipping_cost(self, obj):
        return int(obj.shipping_cost or 0)

    def get_grand_total(self, obj):
        return int(obj.total_price or 0)

    def get_status_label(self, obj):
        return STATUS_LABELS.get(obj.status, obj.status)

    def _latest_payment(self, obj):
        payments = list(obj.payments.all())
        if not payments:
            return None
        return max(payments, key=lambda p: (p.created_at, p.id))

    def get_payment_method(self, obj):
        success = self._success_payments(obj)
        if success:
            return max(success, key=lambda p: (p.created_at, p.id)).method
        latest = self._latest_payment(obj)
        if latest:
            return latest.method
        # سفارش‌هایی مثل «مانده حساب» که در لحظه ثبت پرداختی ندارند،
        # روش انتخاب‌شده را روی خود سفارش نگه می‌دارند.
        return (obj.payment_method or None)

    def get_payment_method_label(self, obj):
        method = self.get_payment_method(obj)
        return PAYMENT_METHOD_LABELS.get(method, method or "")

    def get_payment_id(self, obj):
        """شناسه پرداخت برای شروع درگاه آنلاین (نه شناسه سفارش)."""
        payments = list(obj.payments.all())
        if not payments:
            return None
        online_pending = [
            p for p in payments
            if p.method == Payment.Method.ONLINE
            and p.status == Payment.Status.PENDING
        ]
        if online_pending:
            return max(online_pending, key=lambda p: (p.created_at, p.id)).id
        return max(payments, key=lambda p: (p.created_at, p.id)).id

    def _ships_at(self, obj):
        """زمان ارسال: ساعت ۱۲:۰۰ روز بعد از ثبت سفارش (به وقت تهران)."""
        created = timezone.localtime(obj.created_at) if obj.created_at else timezone.localtime()
        return (created + timedelta(days=1)).replace(
            hour=12, minute=0, second=0, microsecond=0
        )

    def get_ships_at(self, obj):
        return self._ships_at(obj).isoformat()

    def get_ships_at_label(self, obj):
        return self._ships_at(obj).strftime("%Y-%m-%d 12:00")

    def get_delivery_confirmed(self, obj):
        return obj.status == "DELIVERED"

    def get_customer_account_balance(self, obj):
        """مانده حساب فعلی مشتری (بدهی قبلی)."""
        customer = obj.customer
        if not customer:
            return 0
        return int(customer.account_balance or 0)

    def _customer_balance_rows(self, customer):
        """فاکتورهای معتبر مشتری، از اولین خرید تا آخرین خرید.

        هر عنصر: (order_id, created_at, مانده این فاکتور, مانده تجمعی تا این فاکتور)
        تسویه‌های بخشی به قدیمی‌ترین فاکتورها تخصیص داده می‌شوند؛ بنابراین
        آخرین مانده تجمعی با مانده حساب مشتری یکی است.
        """
        cache = getattr(self, "_customer_balance_rows_cache", None)
        if cache is None:
            cache = self._customer_balance_rows_cache = {}
        key = customer.id
        if key in cache:
            return cache[key]

        rows = (
            customer.orders
            .filter(debt_recorded=True, finance_reversed=False)
            .exclude(status__in=["CANCELLED", "REJECTED"])
            .annotate(
                paid_total=Coalesce(
                    Sum(
                        "payments__amount",
                        filter=Q(payments__status=Payment.Status.SUCCESS),
                    ),
                    Value(0, output_field=DecimalField(max_digits=12, decimal_places=0)),
                )
            )
            .order_by("created_at", "id")
            .values("id", "created_at", "total_price", "paid_total")
        )

        result = []
        running = 0
        for row in rows:
            remaining = max(
                int(row["total_price"] or 0) - int(row["paid_total"] or 0), 0
            )
            running += remaining
            result.append((row["id"], row["created_at"], remaining, running))
        cache[key] = result
        return result

    def get_customer_total_debt(self, obj):
        """جمع کل بدهی مشتری = مانده حساب ثبت‌شده در دفتر مالی."""
        if not obj.customer:
            return 0
        return max(int(obj.customer.account_balance or 0), 0)

    def get_customer_running_balance(self, obj):
        """مانده حساب تا این فاکتور = مانده این خرید + مانده خریدهای قبلی."""
        if not obj.customer:
            return 0
        rows = self._customer_balance_rows(obj.customer)
        for order_id, _created, _remaining, running in rows:
            if order_id == obj.id:
                return running
        # فاکتورهایی که بدهی‌شان هنوز ثبت نشده (مثلاً در انتظار تأیید)
        # مانده تجمعی همان زمان را نشان میدهند.
        running = 0
        for order_id, created, _remaining, cumulative in rows:
            if (created, order_id) > (obj.created_at, obj.id):
                break
            running = cumulative
        return running

    def get_settlement_amount(self, obj):
        val = int(obj.settlement_amount or 0)
        if val > 0:
            return val
        # اگر مبلغ تسویه روی فاکتور ذخیره نشده باشد، مبلغ پرداخت دستی
        # در انتظار تأیید را به‌عنوان مبلغ پرداختی مشتری برمی‌گردانیم.
        try:
            total = int(obj.total_price or 0)
            payment = (
                obj.payments
                .filter(status='PENDING')
                .exclude(method='ONLINE')
                .order_by('-id')
                .first()
            )
            if payment:
                amount = int(payment.amount or 0)
                if amount > 0 and (total <= 0 or amount < total):
                    return amount
        except Exception:
            pass
        return 0

    def get_settlement_confirmed_amount(self, obj):
        return int(obj.settlement_confirmed_amount or 0)

    def get_total_discount(self, obj):
        """تخفیف سطح فاکتور (کوپن) که از مبلغ نهایی کسر شده است.

        تخفیف کالاها از قبل در قیمت واحد هر قلم لحاظ شده و نباید یک بار
        دیگر از جمع اقلام کم شود؛ وگرنه جمع فاکتور با مبلغ نهایی نمی‌خواند.
        """
        return max(int(getattr(obj, "discount_amount", 0) or 0), 0)

    def get_discount_info(self, obj):
        code = (getattr(obj, "discount_code", "") or "").strip()
        amount = int(getattr(obj, "discount_amount", 0) or 0)
        if not code or amount <= 0:
            return None
        info = {
            "code": code,
            "amount": amount,
            "type": "ALL",
            "product_name": "",
            "percent": 0,
        }
        try:
            from apps.products.models import ProductDiscount
            coupon = ProductDiscount.objects.filter(code__iexact=code).first()
            if coupon:
                info["type"] = coupon.discount_type or "ALL"
                info["product_name"] = coupon.product_name or ""
                info["percent"] = int(coupon.percent or 0)
        except Exception:
            pass
        return info

    def _file_url(self, file_field):
        if not file_field:
            return ""
        url = file_field.url
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url

    def _receipt_url(self, payment):
        return self._file_url(payment.receipt)

    def get_payments(self, obj):
        result = []
        for p in obj.payments.all().order_by("-created_at"):
            result.append({
                "id": p.id,
                "amount": int(p.amount),
                "method": p.method,
                "method_label": PAYMENT_METHOD_LABELS.get(p.method, p.method),
                "status": p.status,
                "status_label": PAYMENT_STATUS_LABELS.get(p.status, p.status),
                "created_at": p.created_at.isoformat() if p.created_at else None,
                "receipt": self._receipt_url(p),
                "receipt_name": os.path.basename(p.receipt.name) if p.receipt else "",
                "reference_number": p.reference_number,
            })
        return result

    def get_invoice_number(self, obj):
        return obj.tracking_code or f"#{obj.id}"

    def get_receipts(self, obj):
        """همه رسیدهای فاکتور (پشتیبانی از چند فایل و فیلد قدیمی)."""
        result = []
        seen = set()

        for payment in obj.payments.all().order_by("id"):
            receipts = list(payment.receipts.all()) if hasattr(payment, "receipts") else []
            if receipts:
                for receipt in receipts:
                    url = self._file_url(receipt.file)
                    if not url or url in seen:
                        continue
                    seen.add(url)
                    result.append({
                        "id": receipt.id,
                        "payment_id": payment.id,
                        "url": url,
                        "name": receipt.original_name or os.path.basename(receipt.file.name),
                        "created_at": receipt.created_at,
                    })
            elif payment.receipt:
                url = self._file_url(payment.receipt)
                if url and url not in seen:
                    seen.add(url)
                    result.append({
                        "id": None,
                        "payment_id": payment.id,
                        "url": url,
                        "name": os.path.basename(payment.receipt.name),
                        "created_at": payment.created_at,
                    })

        return result


    def get_checks_info(self, obj):
        try:
            checks = obj.checks.all()
        except Exception:
            return []
        result = []
        for c in checks:
            result.append({
                'id': c.id,
                'check_number': c.check_number,
                'bank_name': c.bank_name,
                'amount': int(c.amount) if c.amount is not None else 0,
                'register_date': c.register_date.isoformat() if getattr(c, 'register_date', None) else None,
                'issue_date': c.issue_date.isoformat() if getattr(c, 'issue_date', None) else None,
                'due_date': c.due_date.isoformat() if getattr(c, 'due_date', None) else None,
                'status': c.status,
                'status_label': getattr(c, 'get_status_display', lambda: c.status)(),
            })
        return result
