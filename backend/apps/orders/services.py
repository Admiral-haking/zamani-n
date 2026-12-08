from decimal import Decimal

from django.db import connection, transaction

from django.db.models import F
import uuid  # 👈 برای تولید کد رهگیری

from apps.finance.services import FinanceService
from apps.finance.models import Transaction
from apps.customers.models import Customer
from apps.pricing.services import get_product_price, has_customer_price
from apps.cart.models import Cart
from apps.orders.models import Order, OrderItem
from apps.orders.rules import (
    RECEIPT_REQUIRED_METHODS,
    MIN_BALANCE_PURCHASE,
    calculate_shipping,
)
from apps.inventory.models import Inventory
from apps.products.models import Product
from apps.products.utils import normalize_digits, normalize_product_name, product_names_match


class OrderService:

    @staticmethod
    def _normalize_unit(raw):
        value = str(raw or "package").strip().lower()
        if value in ("carton", "cartoon", "box", "کارتن", "کارتنی"):
            return "carton"
        return "package"

    @staticmethod
    def _unit_price(customer, product, unit):
        """قیمت هر واحد خرید؛ برای کارتن، قیمت بسته × تعداد بسته کارتن."""
        if not has_customer_price(customer, product):
            raise ValueError(
                f"قیمت «{product.name}» برای این مشتری تعیین نشده است؛ "
                "لطفاً با پشتیبانی تماس بگیرید."
            )
        price = int(get_product_price(customer, product))
        if unit == "carton":
            pack = int(getattr(product, "pack_per_carton", 1) or 1)
            price *= max(pack, 1)
        if price <= 0:
            raise ValueError(
                f"قیمت «{product.name}» برای این مشتری تعیین نشده است؛ "
                "لطفاً با پشتیبانی تماس بگیرید."
            )
        return price

    @staticmethod
    @transaction.atomic
    def create_order_from_cart(
        customer,
        request_items=None,
        defer_debt=False,
        trust_client_prices=False,
        allow_product_creation=False,
        payment_method=None,
        has_receipts=False,
        enforce_rules=False,
        enforce_balance_min=None,
        apply_shipping=True,
        coupon_code=None,
    ):
        """
        ساخت سفارش از سبد.

        اگر اقلام معتبر در `request_items` باشد، همان چیزی که مشتری در سبد
        انتخاب و تأیید کرده است ثبت می‌شود و سبد قدیمی سرور نادیده گرفته
        می‌شود. در غیر این صورت از سبد سرور (`Cart`) خوانده می‌شود.
        موجودی هرگز مانع ثبت سفارش نمی‌شود (انبار همیشه پر).

        قیمت سفارش مشتری همیشه از منبع معتبر سمت سرور محاسبه می‌شود و قیمت
        ارسالی مرورگر نادیده گرفته می‌شود. فقط فروش دستی پرسنل/پخش‌کننده
        می‌تواند از قیمت ارسالی استفاده کند.

        با `defer_debt=True` (روش پرداخت مانده‌حساب) نه بدهی ثبت می‌شود و نه
        موجودی کسر می‌گردد؛ فاکتور به حالت «در انتظار تأیید پخش‌کننده»
        می‌ماند تا پس از تأیید، بدهی و موجودی یک‌بار و فقط یک‌بار بنشینند.
        """

        request_entries = [
            raw for raw in (request_items or [])
            if isinstance(raw, dict)
        ]
        use_request_items = len(request_entries) > 0

        cart_items = []
        if not use_request_items:
            cart_items = list(
                Cart.objects
                .select_related("product")
                .filter(customer=customer)
            )

        if not cart_items and not use_request_items:
            raise ValueError("Cart is empty.")

        total = 0
        aggregated = {}

        if cart_items:
            for item in cart_items:
                product = item.product
                quantity = item.quantity

                if not product.is_active:
                    raise ValueError(f"{product.name} is inactive.")

                if quantity <= 0:
                    raise ValueError("Invalid quantity.")

                unit = OrderService._normalize_unit(
                    getattr(item, "unit", "package")
                )
                price = OrderService._unit_price(customer, product, unit)
                key = (product.id, unit)
                if key in aggregated:
                    aggregated[key]["quantity"] += quantity
                else:
                    aggregated[key] = {
                        "product": product,
                        "quantity": quantity,
                        "price": price,
                        "unit": unit,
                    }
        else:
            for raw in request_entries:
                try:
                    quantity = int(raw.get("quantity") or 1)
                except (TypeError, ValueError):
                    quantity = 1

                if quantity <= 0:
                    raise ValueError("Invalid quantity.")

                product = OrderService._resolve_product(
                    raw,
                    allow_create=allow_product_creation,
                )

                unit = OrderService._normalize_unit(
                    raw.get("unit") or raw.get("type")
                )

                if trust_client_prices:
                    try:
                        price = int(raw.get("price") or 0)
                    except (TypeError, ValueError):
                        price = 0
                    if price <= 0:
                        raise ValueError(
                            f"قیمت «{product.name}» نامعتبر است؛ "
                            "مبلغ هر واحد باید بزرگ‌تر از صفر باشد."
                        )
                else:
                    price = OrderService._unit_price(customer, product, unit)

                key = (product.id, unit)
                if key in aggregated:
                    aggregated[key]["quantity"] += quantity
                else:
                    aggregated[key] = {
                        "product": product,
                        "quantity": quantity,
                        "price": price,
                        "unit": unit,
                    }

        if not aggregated:
            raise ValueError("سبد خرید معتبر نیست.")

        subtotal = sum(
            int(entry["price"]) * int(entry["quantity"])
            for entry in aggregated.values()
        )

        # قواعد فروش فقط برای سفارش‌های ثبت‌شده از سایت اعمال می‌شود
        if enforce_rules:
            if enforce_balance_min is None:
                enforce_balance_min = True

            method_upper = str(payment_method or "").upper()
            if (
                enforce_balance_min
                and method_upper == "BALANCE"
                and subtotal <= MIN_BALANCE_PURCHASE
            ):
                raise ValueError(
                    "امکان خرید با «مانده حساب» فقط برای خریدهای بالای ۳٫۰۰۰٫۰۰۰ تومان وجود دارد؛ "
                    "لطفاً روش پرداخت دیگری را انتخاب کنید."
                )

            if (
                method_upper in RECEIPT_REQUIRED_METHODS
                and not has_receipts
            ):
                raise ValueError(
                    "بارگذاری تصویر رسید پرداخت برای این روش پرداخت الزامی است."
                )

        order = Order.objects.create(
            customer=customer,
            status='AWAITING_APPROVAL' if defer_debt else 'PENDING',
            payment_method=str(payment_method or "").upper(),
        )

        # موجودی درخواست مانده‌حساب فقط هنگام تأیید نهایی کسر می‌شود تا در
        # صورت لغو، انبار به‌اشتباه خالی نماند.
        reserve_inventory = not defer_debt

        for entry in aggregated.values():
            product = entry["product"]
            quantity = entry["quantity"]
            price = entry["price"]

            if reserve_inventory:
                OrderService._adjust_inventory(product, quantity)

            OrderItem.objects.create(
                order=order,
                product=product,
                quantity=quantity,
                price=price,
                unit=entry.get("unit", "package"),
            )

            total += price * quantity

        discount_amount = 0
        applied_code = ""
        if coupon_code:
            from apps.products.models import ProductDiscount
            from django.utils import timezone

            c_code = str(coupon_code).strip()
            coupon_qs = ProductDiscount.objects.filter(code__iexact=c_code)
            # قفل سطری کوپن تا دو سفارش هم‌زمان نتوانند یک کد را مصرف کنند.
            if connection.features.has_select_for_update:
                coupon_qs = coupon_qs.select_for_update()
            coupon = coupon_qs.first()

            if coupon:
                is_valid = True

                # مالکیت کوپن: مشتری اختصاصی
                if coupon.customer_id and coupon.customer_id != customer.id:
                    is_valid = False

                # مالکیت کوپن: کد ملی. اگر کوپن به کد ملی مقید شده باشد،
                # مشتری بدون کد ملی هم نباید بتواند از آن استفاده کند.
                coupon_nat = normalize_digits(coupon.customer_national_id).strip()
                customer_nat = normalize_digits(customer.national_id).strip()
                if coupon_nat and coupon_nat != customer_nat:
                    is_valid = False

                today = timezone.localdate()
                if coupon.end_date and coupon.end_date < today:
                    is_valid = False
                if coupon.start_date and coupon.start_date > today:
                    is_valid = False
                if coupon.is_used:
                    is_valid = False

                percent = int(coupon.percent or 0)
                if percent < 1 or percent > 100:
                    is_valid = False

                if is_valid:
                    if coupon.discount_type == "ALL":
                        discount_amount = int(total * (percent / 100))
                    elif coupon.discount_type == "PRODUCT":
                        prod_total = 0
                        for entry in aggregated.values():
                            product_name = getattr(entry["product"], "name", "")
                            if not coupon.product_name or not product_name:
                                continue
                            # تطبیق مستقل از نوشتار درصد/وزن و واحد بسته/کارتن
                            if product_names_match(coupon.product_name, product_name):
                                prod_total += int(entry["price"]) * int(entry["quantity"])
                        discount_amount = max(int(prod_total * (percent / 100)), 0)

                    if discount_amount > 0:
                        applied_code = coupon.code
                        coupon.is_used = True
                        coupon.used_at = timezone.now()
                        coupon.used_order_id = order.id
                        coupon.save(
                            update_fields=["is_used", "used_at", "used_order_id"]
                        )

        order.subtotal = total
        order.discount_code = applied_code
        order.discount_amount = discount_amount
        order.shipping_cost = calculate_shipping(total) if apply_shipping else 0
        order.total_price = max(order.subtotal - discount_amount, 0) + order.shipping_cost
        order.save()

        order.generate_tracking_code()

        if cart_items:
            Cart.objects.filter(
                customer=customer
            ).delete()

        if defer_debt:
            return order

        return OrderService.record_debt(order)

    @staticmethod
    @transaction.atomic
    def record_debt(order):
        """ثبت بدهی فاکتور در حساب مشتری؛ دقیقاً یک‌بار (idempotent).

        برای فاکتورهای «مانده‌حساب» این کار تا تأیید پخش‌کننده انجام نمی‌شود.
        """

        with transaction.atomic():
            locked_order = OrderService._locked_order(order.pk)

            if locked_order.debt_recorded:
                return locked_order

            FinanceService.add_debt(
                locked_order.customer,
                int(locked_order.total_price),
                f"Order #{locked_order.id}",
                order=locked_order,
            )

            locked_order.debt_recorded = True
            locked_order.save(update_fields=["debt_recorded"])

            return locked_order

    @staticmethod
    @transaction.atomic
    def approve_invoice(order, reviewer=None, note=""):
        """ثبت رسمی فاکتور پس از تأیید فروشنده (منشی یا پخش‌کننده).

        تا پیش از تأیید، فاکتورهای دستی (کارت به کارت/نقدی/چکی/مانده‌حساب)
        نه بدهی ثبت می‌کنند و نه موجودی کسر می‌شود. با تأیید:
        - موجودی کسر می‌شود
        - بدهی فاکتور یک‌بار در حساب مشتری ثبت می‌شود
        - پرداخت‌های دستیِ همان فاکتور «موفق» شده و تسویه می‌شوند
        - برای مانده‌حساب، بدهی باقی می‌ماند و پرداختی ثبت نمی‌شود
        """

        from django.utils import timezone

        from apps.payments.models import Payment

        locked_order = OrderService._locked_order(order.pk)

        if locked_order.status not in ("PENDING", "AWAITING_APPROVAL"):
            raise ValueError("این فاکتور قبلاً بررسی شده است.")

        if not locked_order.debt_recorded:
            for item in locked_order.items.select_related("product").all():
                OrderService._adjust_inventory(item.product, item.quantity)

            FinanceService.add_debt(
                locked_order.customer,
                int(locked_order.total_price),
                f"Order #{locked_order.id}",
                order=locked_order,
            )
            locked_order.debt_recorded = True

        # تسویه پرداخت‌های نقدی و کارتی (غیر چکی/غیر مانده‌حساب کامل)
        # طبق خواسته کاربر: پرداخت چکی تا زمان نقد شدن توسط منشی، بدهی مانده‌حساب می‌ماند
        offline_methods = [
            Payment.Method.CASH,
            Payment.Method.CARD,
        ]
        # اگر مشتری برای فاکتور «مانده‌حساب» مبلغی را به‌صورت دستی
        # پرداخت کرده باشد (تسویه بخشی از حساب)، همان پرداخت نیز باید
        # پس از تأیید منشی اعمال شود تا فقط مانده واقعی بدهکار بماند.
        if int(locked_order.settlement_amount or 0) > 0:
            offline_methods.append(Payment.Method.BALANCE)
        for payment in locked_order.payments.filter(
            status=Payment.Status.PENDING,
            method__in=offline_methods,
        ):
            payment.status = Payment.Status.SUCCESS
            payment.save(update_fields=["status"])

            if not payment.finance_processed:
                FinanceService.add_payment(
                    locked_order.customer,
                    payment.amount,
                    f"Payment #{payment.id}",
                    payment=payment,
                )
                payment.finance_processed = True
                payment.save(update_fields=["finance_processed"])

        # اگر پرداخت از طریق چک بود، چک مرتبط با همین سفارش/پرداخت باید
        # برای بررسی/ثبت کامل در بخش چک‌ها در دسترس باشد (بدون ایجاد رکورد تکراری)
        from apps.finance.models import Check
        check_payments = list(locked_order.payments.filter(method=Payment.Method.CHECK))
        for cp in check_payments:
            chk = None
            if cp.pk:
                chk = Check.objects.filter(payment_id=cp.pk).order_by('-id').first()
            if chk is None:
                chk = Check.objects.filter(order_id=locked_order.pk, customer=locked_order.customer).order_by('-id').first()
            if chk is None:
                # سازگاری با داده‌های قدیمی بدون لینک
                chk = Check.objects.filter(
                    customer=locked_order.customer,
                    amount=cp.amount,
                    check_number__in=[locked_order.tracking_code or f"CHK-{locked_order.id}", f"CHK-ORD{locked_order.id}"]
                ).order_by('-id').first()

            receipt_img = None
            if hasattr(cp, 'receipts') and cp.receipts.exists():
                first_receipt = cp.receipts.first()
                receipt_img = getattr(first_receipt, 'image', None) or getattr(first_receipt, 'file', None)

            if chk is None:
                chk = Check.objects.create(
                    customer=locked_order.customer,
                    order=locked_order,
                    payment=cp,
                    amount=cp.amount,
                    check_number=locked_order.tracking_code or f"CHK-{locked_order.id}",
                    bank_name="",
                    register_date=timezone.now().date(),
                    issue_date=timezone.now().date(),
                    due_date=timezone.now().date(),
                    status=Check.Status.APPROVED,
                    registered_by=(getattr(reviewer, 'role', None) or 'SECRETARY'),
                    image=receipt_img,
                )
            else:
                updates = []
                if chk.order_id != locked_order.pk:
                    chk.order = locked_order; updates.append('order')
                if chk.payment_id != cp.pk:
                    chk.payment = cp; updates.append('payment')
                # هنگام تایید فاکتور/چک، برای ادامه فرآیند در بخش چک‌ها آماده ویرایش کامل باشد
                if chk.status == Check.Status.PENDING:
                    chk.status = Check.Status.APPROVED; updates.append('status')
                if receipt_img and not chk.image:
                    chk.image = receipt_img; updates.append('image')
                if not chk.register_date and chk.issue_date:
                    chk.register_date = chk.issue_date; updates.append('register_date')
                if updates:
                    chk.save(update_fields=list(dict.fromkeys(updates + ['updated_at'])))

        locked_order.status = "CONFIRMED"
        locked_order.reviewed_at = timezone.now()
        if note:
            locked_order.review_note = note
        locked_order.save(
            update_fields=[
                "debt_recorded",
                "status",
                "reviewed_at",
                "review_note",
            ]
        )

        return locked_order

    @staticmethod
    @transaction.atomic
    def reject_invoice(order, reason=""):
        """رد فاکتور توسط منشی/پخش‌کننده؛ بدون هیچ اثر مالی."""

        from django.utils import timezone

        from apps.payments.models import Payment

        locked_order = OrderService._locked_order(order.pk)

        if locked_order.status not in ("PENDING", "AWAITING_APPROVAL"):
            raise ValueError("این فاکتور قبلاً بررسی شده است.")

        # اگر فاکتور قدیمی بدهی/موجودی ثبت‌شده داشت، اثرات آن برگردانده می‌شود
        if not locked_order.finance_reversed:
            OrderService.reverse_order_finance(locked_order)

        # حتی اگر فاکتور قبلاً برگشت مالی شده باشد، کد تخفیفِ همین فاکتور
        # باید آزاد شود (برای فاکتورهای قدیمی که این قابلیت را نداشتند).
        OrderService.release_coupon(locked_order)

        locked_order.payments.filter(
            status=Payment.Status.PENDING
        ).update(status=Payment.Status.FAILED)

        # رد چک‌های مرتبط و در انتظار برای همین فاکتور/پرداخت
        try:
            from apps.finance.models import Check
            order_checks = Check.objects.filter(order_id=locked_order.pk)
            if not order_checks.exists():
                order_checks = Check.objects.filter(payment__order_id=locked_order.pk)
            order_checks.filter(status__in=[Check.Status.PENDING, Check.Status.APPROVED]).update(status=Check.Status.REJECTED)
        except Exception:
            pass

        locked_order.status = "REJECTED"
        locked_order.reviewed_at = timezone.now()
        locked_order.review_note = reason or "رد شده توسط فروشنده"
        locked_order.save(
            update_fields=[
                "status",
                "reviewed_at",
                "review_note",
            ]
        )

        return locked_order

    @staticmethod
    @transaction.atomic
    def approve_balance_request(order):
        """نهایی‌سازی درخواست مانده‌حساب پس از تأیید پخش‌کننده."""

        locked_order = OrderService._locked_order(order.pk)

        if locked_order.status != 'AWAITING_APPROVAL':
            raise ValueError("این درخواست قبلاً بررسی شده است.")

        return OrderService.approve_invoice(locked_order)

    @staticmethod
    def _locked_order(order_id):
        """خواندن سفارش با قفل سطری، در پایگاه‌هایی که پشتیبانی می‌کنند."""

        queryset = Order.objects.select_related("customer")
        if connection.features.has_select_for_update:
            return queryset.select_for_update().get(pk=order_id)
        return queryset.get(pk=order_id)

    @staticmethod
    def release_coupon(order):
        """آزادسازی کد تخفیف مصرف‌شده توسط همین سفارش (در صورت رد/لغو/حذف).

        اگر همان کد بعداً در سفارش دیگری مصرف شده باشد، دست نمی‌خورد؛
        به همین دلیل `used_order_id` روی کوپن نگهداری می‌شود.
        """

        code = str(getattr(order, "discount_code", "") or "").strip()
        if not code:
            return False

        from apps.products.models import ProductDiscount

        queryset = ProductDiscount.objects.filter(
            code__iexact=code, is_used=True
        )
        if connection.features.has_select_for_update:
            queryset = queryset.select_for_update()
        coupon = queryset.first()
        if not coupon:
            return False

        if coupon.used_order_id not in (None, order.pk):
            return False

        coupon.is_used = False
        coupon.used_at = None
        coupon.used_order_id = None
        coupon.save(update_fields=["is_used", "used_at", "used_order_id"])
        return True

    @staticmethod
    @transaction.atomic
    def reverse_order_finance(order):
        """برگرداندن اثر انباری و مالی یک فاکتور رد یا لغو شده.

        - موجودی کسر‌شده کالاهای فاکتور به انبار برگردانده می‌شود
        - بدهی ثبت‌شده با تراکنش RETURN از مانده حساب مشتری کسر می‌شود
        - مانده حساب هرگز منفی ذخیره نمی‌شود؛ پرداخت اضافه صفر می‌شود.

        این عملیات فقط یک بار اجرا می‌شود (فیلد finance_reversed).
        """

        locked = OrderService._locked_order(order.pk)

        # آزادسازی کد تخفیف حتی وقتی بدهی هنوز ثبت نشده است (مثلاً درخواست
        # مانده‌حسابِ در انتظار تأیید که رد می‌شود).
        OrderService.release_coupon(locked)

        if locked.finance_reversed or not locked.debt_recorded:
            return locked

        # ۱) برگشت موجودی کالاهای این فاکتور به انبار
        for item in locked.items.select_related("product").all():
            OrderService._restore_inventory(item.product, item.quantity)

        # ۲) برگشت بدهی ثبت‌شده در حساب مشتری
        debt_txs = Transaction.objects.filter(
            customer=locked.customer,
            transaction_type=Transaction.Type.ORDER_DEBT,
            description=f"Order #{locked.id}"
        )

        if debt_txs.exists():
            from apps.payments.models import Payment

            # فقط مانده بدهیِ ثبت‌شده این فاکتور برگردانده می‌شود. پرداخت‌های
            # موفق قبلی نباید دوباره از حساب کم شوند؛ وگرنه با لغو یک فاکتور،
            # بدهی سایر فاکتورهای مشتری هم اشتباهاً صفر می‌شود.
            paid = sum(
                int(p.amount)
                for p in locked.payments.all()
                if p.status == Payment.Status.SUCCESS
            )
            remaining_debt = max(int(locked.total_price) - paid, 0)

            if remaining_debt > 0:
                customer = Customer.objects.select_for_update().get(pk=locked.customer_id)
                customer.account_balance = max(
                    Decimal(str(customer.account_balance or 0)) - Decimal(str(remaining_debt)),
                    Decimal("0"),
                )
                customer.save(update_fields=["account_balance"])
                locked.customer.refresh_from_db(fields=["account_balance"])

                Transaction.objects.create(
                    user=locked.customer.user,
                    customer=locked.customer,
                    amount=remaining_debt,
                    transaction_type=Transaction.Type.RETURN,
                    description=f"لغو فاکتور #{locked.id}",
                    order=locked,
                )

        locked.finance_reversed = True

        locked.save(update_fields=["finance_reversed"])

        return locked

    @staticmethod
    def _resolve_product(raw, allow_create=False):
        """یافتن محصول فعال.

        برای سفارش مشتری فقط محصول واقعی و فعال پذیرفته می‌شود تا داده
        نامعتبر نتواند وارد کاتالوگ شود. ساخت خودکار محصول فقط برای فروش
        دستی پرسنل/پخش‌کننده مجاز است.
        """

        raw_id = (
            raw.get("product")
            or raw.get("catalogId")
            or raw.get("catalog_id")
            or raw.get("id")
        )

        if raw_id is not None:
            try:
                raw_id = int(raw_id)
            except (TypeError, ValueError):
                raw_id = None
            if raw_id is not None:
                product = (
                    Product.objects
                    .filter(id=raw_id, is_active=True)
                    .first()
                )
                if product is not None:
                    return product

        name = str(raw.get("name") or "").strip()

        if name:
            product = (
                Product.objects
                .filter(name__iexact=name, is_active=True)
                .first()
            )
            if product is not None:
                return product

        if allow_create and name:
            try:
                price = int(raw.get("price") or 0)
            except (TypeError, ValueError):
                price = 0

            return Product.objects.create(
                name=name,
                code="WEB-" + str(uuid.uuid4())[:8].upper(),
                weight=0,
                meat_percent=0,
                base_price=max(price, 0),
                is_active=True,
            )

        raise ValueError("محصول انتخاب‌شده یافت نشد یا غیرفعال است.")

    @staticmethod
    def _adjust_inventory(product, quantity):
        """انبار همیشه پر؛ فقط در حد موجودی فعلی کسر می‌شود و هیچ‌وقت خطا نمی‌دهد."""

        inventory = (
            Inventory.objects
            .filter(product=product)
            .first()
        )

        if inventory is None:
            return

        if inventory.quantity < quantity:
            return

        Inventory.objects.filter(
            pk=inventory.pk,
            quantity__gte=quantity
        ).update(
            quantity=F("quantity") - quantity
        )

    @staticmethod
    def _restore_inventory(product, quantity):
        """برگرداندن موجودی هنگام رد/لغو فاکتوری که موجودی‌اش کسر شده بود."""

        Inventory.objects.filter(product=product).update(
            quantity=F("quantity") + quantity
        )

    # ========================================
    # 👇 تابع کمکی برای به‌روزرسانی وضعیت سفارش
    # ========================================
    @staticmethod
    @transaction.atomic
    def update_order_status(order_id, new_status):
        """به‌روزرسانی وضعیت سفارش"""
        try:
            order = Order.objects.get(id=order_id)
        except Order.DoesNotExist:
            raise ValueError("Order not found")

        # وضعیت‌های معتبر
        valid_statuses = ['PENDING', 'AWAITING_APPROVAL', 'CONFIRMED', 'PREPARING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REJECTED']

        if new_status not in valid_statuses:
            raise ValueError(f"Invalid status: {new_status}")

        # منطق تغییر وضعیت (اجازه نده از هر وضعیتی به هر وضعیتی بره)
        status_flow = {
            'PENDING': ['CONFIRMED', 'CANCELLED', 'REJECTED'],
            'AWAITING_APPROVAL': ['CONFIRMED', 'CANCELLED', 'REJECTED'],
            'CONFIRMED': ['PREPARING', 'CANCELLED'],
            'PREPARING': ['SHIPPED', 'CANCELLED'],
            'SHIPPED': ['DELIVERED'],
            'DELIVERED': [],
            'CANCELLED': [],
            'REJECTED': []
        }

        if new_status not in status_flow.get(order.status, []):
            raise ValueError(f"Cannot change status from {order.status} to {new_status}")

        order.status = new_status
        order.save()

        return order

    # ========================================
    # 👇 تابع دریافت اطلاعات رهگیری
    # ========================================
    @staticmethod
    def get_order_tracking_info(order_id):
        """دریافت اطلاعات رهگیری سفارش"""
        try:
            order = Order.objects.get(id=order_id)
        except Order.DoesNotExist:
            raise ValueError("Order not found")

        return {
            'order_id': order.id,
            'tracking_code': order.tracking_code or '---',
            'status': order.status,
            'created_at': order.created_at,
            'updated_at': order.updated_at
        }