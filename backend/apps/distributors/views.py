from rest_framework import viewsets, status

from rest_framework.permissions import IsAuthenticated

from rest_framework.views import APIView

from rest_framework.response import Response

from rest_framework.decorators import action

from rest_framework.exceptions import ValidationError, PermissionDenied

from django.utils import timezone

from django.db import transaction as db_transaction
from django.db.models import Sum, Count, Q, Value, DecimalField, F, ExpressionWrapper, IntegerField, Case, When

from django.db.models.functions import Coalesce, TruncDate

from decimal import Decimal

from datetime import timedelta


from apps.common.permissions.distributor_access import (
    IsDistributorOrAdminSecretary
)
from apps.common.permissions.permissions import IsAdminOrSecretary


from .models import Distributor, DistributorPurchase, DistributorPurchaseReceipt

from .serializers import DistributorSerializer, DistributorPurchaseSerializer

from .services import DistributorService


from apps.customers.models import Customer

from apps.customers.distributor_serializers import (
    DistributorCustomerSerializer
)

from apps.tickets.models import Ticket, TicketMessage
from apps.tickets.serializers import (
    message_sender_role,
    party_display_name,
    role_label,
    ticket_parties,
)

from apps.orders.rules import (
    MIN_BALANCE_PURCHASE,
    RECEIPT_REQUIRED_METHODS,
    SALES_STATUSES,
)

from apps.payments.services import collect_request_receipts

from apps.notifications.services import notify_secretaries, notify_user



class DistributorViewSet(viewsets.ModelViewSet):


    serializer_class = DistributorSerializer


    search_fields = (
        "full_name",
        "phone",
        "city",
    )


    permission_classes = [

        IsDistributorOrAdminSecretary

    ]

    def get_permissions(self):
        # فقط ادمین/منشی می‌تواند پخش‌کننده بسازد یا حذف کند. پخش‌کننده فقط
        # اجازه خواندن و ویرایش پروفایل خودش را دارد (queryset محدود است).
        if self.action in ("create", "destroy"):
            return [IsAuthenticated(), IsAdminOrSecretary()]
        return [IsDistributorOrAdminSecretary()]

    def get_queryset(self):


        user = self.request.user



        if user.role in [

            "ADMIN",

            "SECRETARY"

        ]:

            return Distributor.objects.all()



        if user.role == "DISTRIBUTOR":


            return Distributor.objects.filter(

                user=user

            )



        return Distributor.objects.none()

    def perform_destroy(self, instance):
        user = instance.user
        user.is_active = False
        user.save(update_fields=["is_active"])
        super().perform_destroy(instance)

    def _ticket_payload(self, ticket):
        if ticket is None:
            return {
                "ticket_id": None,
                "title": "",
                "status": None,
                "sender_label": "",
                "recipient_label": "",
                "direction_label": "",
                "messages": [],
            }
        parties = ticket_parties(ticket)
        return {
            "ticket_id": ticket.id,
            "title": ticket.title,
            "status": ticket.status,
            "sender_label": parties["sender_label"],
            "recipient_label": parties["recipient_label"],
            "direction_label": parties["direction_label"],
            "messages": [
                {
                    "id": message.id,
                    "sender": message.sender,
                    "sender_name": message.sender_name,
                    "sender_role": message_sender_role(ticket, message),
                    "sender_role_display": role_label(
                        message_sender_role(ticket, message)
                    ),
                    "sender_label": "{}: {}".format(
                        role_label(message_sender_role(ticket, message)),
                        message.sender_name or parties["sender_name"],
                    ),
                    "text": message.text,
                    "created_at": message.created_at,
                }
                for message in ticket.messages.all()
            ],
        }

    @action(detail=True, methods=["get", "post"], url_path="ticket")
    def ticket(self, request, pk=None):
        """خواندن و ارسال تیکت گفتگو با یک پخش‌کننده از پنل منشی."""
        distributor = self.get_object()
        target_user = distributor.user

        ticket = (
            Ticket.objects
            .filter(
                Q(user=target_user)
                | Q(created_by=target_user)
                | Q(recipient=target_user)
            )
            .select_related("user", "created_by", "recipient")
            .prefetch_related("messages__attachments")
            .order_by("-updated_at", "-created_at")
            .first()
        )

        if request.method == "GET":
            return Response(self._ticket_payload(ticket))

        text = str(
            request.data.get("message")
            or request.data.get("reply_message")
            or ""
        ).strip()

        if not text:
            return Response(
                {"error": "متن پیام الزامی است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        sender_name = party_display_name(request.user)

        if ticket is None:
            ticket = Ticket.objects.create(
                user=request.user,
                created_by=request.user,
                recipient=target_user,
                title="تیکت پشتیبانی",
                message=text,
                category=Ticket.Category.GENERAL,
            )

        TicketMessage.objects.create(
            ticket=ticket,
            sender=TicketMessage.Sender.STAFF,
            sender_name=sender_name,
            text=text,
        )

        ticket.admin_reply = text
        ticket.admin_replied_at = timezone.now()
        ticket.status = Ticket.Status.ANSWERED
        ticket.save(update_fields=["admin_reply", "admin_replied_at", "status", "updated_at"])

        ticket = (
            Ticket.objects
            .select_related("user", "created_by", "recipient")
            .prefetch_related("messages__attachments")
            .get(pk=ticket.pk)
        )

        return Response(self._ticket_payload(ticket), status=status.HTTP_201_CREATED)



class DistributorDashboardView(APIView):


    permission_classes = [

        IsAuthenticated

    ]


    SALES_STATUSES = SALES_STATUSES

    FA_MONTHS = [
        "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
        "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
    ]

    FA_DAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"]

    @staticmethod
    def _fa_digits(value):
        return "".join(
            "۰۱۲۳۴۵۶۷۸۹"[int(ch)] if ch.isdigit() else ch
            for ch in str(value)
        )

    @staticmethod
    def _to_jalali(gy, gm, gd):
        """تبدیل تاریخ میلادی به شمسی (الگوریتم استاندارد، بدون وابستگی خارجی)"""
        g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
        if gm > 2:
            gy2 = gy + 1
        else:
            gy2 = gy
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

    def _chart_data(self, orders_qs, period):
        """نمودار فروش بر اساس بازه: daily (۷ روز) / weekly (۸ هفته) / monthly (۶ ماه) / yearly (۵ سال)"""
        from datetime import date as _date, timedelta as _td

        _today = _date.today()
        sales = orders_qs.filter(
            status__in=self.SALES_STATUSES,
            debt_recorded=True,
            finance_reversed=False,
        )

        if period == "weekly":
            items = []
            for i in range(7, -1, -1):
                ref = _today - _td(weeks=i)
                start = ref - _td(days=ref.weekday())
                end = start + _td(days=6)
                total = sales.filter(
                    created_at__date__gte=start,
                    created_at__date__lte=min(end, _today),
                ).aggregate(total=Sum("total_price"))["total"] or 0
                jy, jm, jd = self._to_jalali(start.year, start.month, start.day)
                items.append({
                    "label": f"{self._fa_digits(jd)} {self.FA_MONTHS[jm - 1]}",
                    "date": start.strftime("%Y-%m-%d"),
                    "total": int(total),
                    "count": sales.filter(
                        created_at__date__gte=start,
                        created_at__date__lte=min(end, _today),
                    ).count(),
                })
            return items

        if period == "monthly":
            items = []
            y, m = _today.year, _today.month
            for _ in range(6):
                total = sales.filter(
                    created_at__date__year=y,
                    created_at__date__month=m,
                ).aggregate(total=Sum("total_price"))["total"] or 0
                jy, jm, _ = self._to_jalali(y, m, 15)
                items.append({
                    "label": f"{self.FA_MONTHS[jm - 1]} {self._fa_digits(jy)}",
                    "date": f"{y:04d}-{m:02d}-01",
                    "total": int(total),
                    "count": sales.filter(
                        created_at__date__year=y,
                        created_at__date__month=m,
                    ).count(),
                })
                m -= 1
                if m < 1:
                    m = 12
                    y -= 1
            items.reverse()
            return items

        if period == "yearly":
            items = []
            for y in range(_today.year - 4, _today.year + 1):
                total = sales.filter(
                    created_at__date__year=y,
                ).aggregate(total=Sum("total_price"))["total"] or 0
                jy, _, _ = self._to_jalali(y, 6, 15)
                items.append({
                    "label": self._fa_digits(jy),
                    "date": f"{y:04d}-01-01",
                    "total": int(total),
                    "count": sales.filter(created_at__date__year=y).count(),
                })
            return items

        # daily: فروش ۷ روز اخیر (رفتار قبلی بدون تغییر)
        chart_rows = (
            sales
            .filter(created_at__date__gte=_today - _td(days=6))
            .annotate(d=TruncDate("created_at"))
            .values("d")
            .annotate(t=Sum("total_price"), c=Count("id"))
        )
        chart_map = {}
        for row in chart_rows:
            if row["d"] is not None:
                chart_map[row["d"]] = {
                    "total": int(row["t"] or 0),
                    "count": row["c"],
                }
        chart_data = []
        for i in range(6, -1, -1):
            d = _today - _td(days=i)
            item = chart_map.get(d, {"total": 0, "count": 0})
            item["label"] = self.FA_DAYS[(d.isoweekday() + 1) % 7]
            item["date"] = d.strftime("%Y-%m-%d")
            chart_data.append(item)
        return chart_data


    def get(self, request):


        user = request.user


        if user.role != "DISTRIBUTOR":

            return Response(

                {
                    "detail": "You are not a distributor."
                },

                status=403

            )


        distributor = user.distributor_profile

        orders_qs = DistributorService.get_orders(distributor)

        from datetime import date as _date, timedelta as _td

        from django.db.models import Sum as _Sum

        _today = _date.today()

        week_start = _today - _td(days=_today.weekday())

        month_start = _today.replace(day=1)

        def _sum_range(start):

            total = orders_qs.filter(
                status__in=self.SALES_STATUSES,
                debt_recorded=True,
                finance_reversed=False,
                created_at__date__gte=start,
                created_at__date__lte=_today,
            ).aggregate(total=_Sum("total_price"))["total"] or 0

            return int(total)

        # نمودار فروش بر اساس بازه درخواستی (پیش‌فرض: ۷ روز اخیر)
        period = (request.query_params.get("period") or "daily").strip().lower()
        if period not in ("daily", "weekly", "monthly", "yearly"):
            period = "daily"
        chart_data = self._chart_data(orders_qs, period)

        customers = DistributorService.get_customers(distributor)

        customer_user_ids = list(customers.values_list("user_id", flat=True))

        new_tickets = Ticket.objects.filter(
            user_id__in=customer_user_ids,
            status__in=[Ticket.Status.OPEN, Ticket.Status.ANSWERED]
        ).count()

        debtor_balance = customers.filter(
            account_balance__gt=0
        ).aggregate(total=_Sum("account_balance"))["total"] or 0

        # مانده واقعی بدهی پخشکننده به company: مبلغ فاکتور منهای تسویهشده.
        # خریدهای پرداختشده با کارت به کارت (تأییدشده) نباید بدهی نشان دهند.
        debt_purchases = DistributorPurchase.objects.filter(
            distributor=distributor,
            status__in=[
                DistributorPurchase.Status.PENDING,
                DistributorPurchase.Status.CONFIRMED
            ]
        ).only("total_amount", "paid_amount")
        debt_to_company = sum(
            max(int(p.total_amount or 0) - int(p.paid_amount or 0), 0)
            for p in debt_purchases
        )

        distributor_data = DistributorSerializer(distributor).data

        distributor_data["username"] = distributor.user.username

        distributor_data["email"] = distributor.user.email or ""

        return Response(

            {

                "distributor": distributor_data,

                "customer_count":

                    DistributorService.customer_count(

                        distributor

                    ),

                "order_count":

                    DistributorService.order_count(

                        distributor

                    ),

                "total_sales": int(DistributorService.total_sales(distributor)),

                "today_sales": _sum_range(_today),

                "week_sales": _sum_range(week_start),

                "month_sales": _sum_range(month_start),

                "orders_today": orders_qs.filter(
                    created_at__date=_today
                ).count(),

                "new_tickets": new_tickets,

                "debtor_balance": int(debtor_balance),

                "debt_to_company": int(debt_to_company),

                "chart_data": chart_data,

                "chart_period": period,

            }

        )




class DistributorPurchaseViewSet(viewsets.ModelViewSet):


    serializer_class = DistributorPurchaseSerializer


    permission_classes = [

        IsAuthenticated

    ]


    http_method_names = ["get", "post", "head", "options"]


    def get_permissions(self):

        if self.action in [
            "confirm",
            "reject",
            "accounting",
            "partial_settle",
            "settle",
        ]:
            return [IsDistributorOrAdminSecretary()]

        return [IsAuthenticated()]


    def get_queryset(self):

        user = self.request.user

        qs = DistributorPurchase.objects.select_related(
            "distributor"
        ).prefetch_related("receipts")

        if user.role in ["ADMIN", "SECRETARY"]:
            qs = qs.all()
        elif user.role == "DISTRIBUTOR":
            qs = qs.filter(distributor=user.distributor_profile)
        else:
            return DistributorPurchase.objects.none()

        # optional filters for accounting/report views
        distributor_id = self.request.query_params.get("distributor_id") or self.request.query_params.get("distributor")
        if distributor_id:
            qs = qs.filter(distributor_id=distributor_id)
        status_filter = self.request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        search = (self.request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(distributor_name__icontains=search)
                | Q(distributor__full_name__icontains=search)
                | Q(distributor__phone__icontains=search)
                | Q(distributor__distributor_code__icontains=search)
                | Q(id__icontains=search)
            )
        return qs.order_by("-created_at")


    def perform_create(self, serializer):

        user = self.request.user

        if user.role != "DISTRIBUTOR":

            raise PermissionDenied("فقط پخش‌کننده می‌تواند خرید ثبت کند.")

        receipt_files = collect_request_receipts(self.request)

        method = str(
            self.request.data.get("payment_method") or "CASH"
        ).upper()

        if method in RECEIPT_REQUIRED_METHODS and not receipt_files:

            raise ValidationError({
                "error": "بارگذاری تصویر رسید پرداخت برای این روش پرداخت الزامی است."
            })

        subtotal = sum(
            int(item.get("price") or 0) * int(item.get("quantity") or 0)
            for item in serializer.validated_data.get("items", [])
        )

        if method == "BALANCE" and subtotal <= int(MIN_BALANCE_PURCHASE):

            raise ValidationError({
                "error": "امکان خرید با «مانده حساب» فقط برای خریدهای بالای ۳٫۰۰۰٫۰۰۰ تومان وجود دارد؛ لطفاً روش پرداخت دیگری را انتخاب کنید."
            })

        purchase = serializer.save(distributor=user.distributor_profile)

        for uploaded in receipt_files:
            DistributorPurchaseReceipt.objects.create(
                purchase=purchase,
                file=uploaded,
                original_name=getattr(uploaded, "name", "") or "",
            )

        notify_secretaries(
            "خرید جدید پخش‌کننده در انتظار تأیید",
            (
                f"خرید #{purchase.id} از {purchase.distributor_name or user.username} "
                f"به مبلغ {int(purchase.total_amount)} تومان "
                f"(خرید {int(purchase.subtotal)} + ارسال {int(purchase.shipping_cost)}) "
                "در انتظار تأیید است."
            ),
        )


    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):

        purchase = self.get_object()

        user = request.user

        is_owner = (
            user.role == "DISTRIBUTOR"
            and purchase.distributor.user_id == user.id
        )

        if not (is_owner or user.role in ["ADMIN", "SECRETARY"]):

            return Response(
                {"error": "اجازه لغو این خرید را ندارید."},
                status=status.HTTP_403_FORBIDDEN
            )

        if purchase.status != DistributorPurchase.Status.PENDING:

            return Response(
                {"error": "فقط خریدهای در انتظار تایید قابل لغو هستند."},
                status=status.HTTP_400_BAD_REQUEST
            )

        purchase.status = DistributorPurchase.Status.CANCELLED

        purchase.save()

        return Response(self.get_serializer(purchase).data)


    @action(detail=True, methods=["post"])
    def confirm(self, request, pk=None):

        purchase = self.get_object()

        if request.user.role not in ["ADMIN", "SECRETARY"]:

            return Response(
                {"error": "فقط منشی/ادمین می‌تواند خرید را تایید کند."},
                status=status.HTTP_403_FORBIDDEN
            )

        if purchase.status != DistributorPurchase.Status.PENDING:

            return Response(
                {"error": "فقط خریدهای در انتظار تایید قابل تایید هستند."},
                status=status.HTTP_400_BAD_REQUEST
            )

        # کسر موجودی شرکت بابت اقلام این خرید (به‌صورت best-effort؛
        # کمبود موجودی هیچ‌وقت جلوی تأیید خرید را نمی‌گیرد)
        try:
            from apps.orders.services import OrderService
            from apps.products.models import Product

            for item in (purchase.items or []):
                product_id = item.get("product_id") or item.get("product")
                quantity = int(item.get("quantity") or 0)
                if not product_id or quantity <= 0:
                    continue
                product = Product.objects.filter(pk=product_id).first()
                if product is not None:
                    OrderService._adjust_inventory(product, quantity)
        except Exception:
            pass

        purchase.status = DistributorPurchase.Status.CONFIRMED

        purchase.reviewed_at = timezone.now()

        purchase.review_note = request.data.get("note") or request.data.get("review_note") or ""

        update_fields = ["status", "reviewed_at", "review_note", "updated_at"]

        # پرداخت کارت به کارت با رسید، پس از تأیید منشی کاملاً تسویه شده محسوب
        # میشود و نباید مانده بدهی پخشکننده به شرکت ثبت شود.
        if str(purchase.payment_method or "").upper() == "CARD":
            purchase.paid_amount = purchase.total_amount or 0
            purchase.is_settled = True
            purchase.settled_at = timezone.now()
            if not purchase.settlement_note:
                purchase.settlement_note = "تسویه از طریق کارت به کارت و تأیید منشی"
            update_fields += ["paid_amount", "is_settled", "settled_at", "settlement_note"]

        purchase.save(update_fields=update_fields)

        notify_user(
            purchase.distributor.user_id if purchase.distributor else None,
            "خرید شما تأیید شد",
            (
                f"خرید #{purchase.id} به مبلغ {int(purchase.total_amount)} تومان "
                "تأیید و به‌صورت رسمی ثبت شد."
            ),
        )

        return Response(self.get_serializer(purchase).data)


    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):

        purchase = self.get_object()

        if request.user.role not in ["ADMIN", "SECRETARY"]:

            return Response(
                {"error": "فقط منشی/ادمین می‌تواند خرید را رد کند."},
                status=status.HTTP_403_FORBIDDEN
            )

        if purchase.status != DistributorPurchase.Status.PENDING:

            return Response(
                {"error": "فقط خریدهای در انتظار تایید قابل رد هستند."},
                status=status.HTTP_400_BAD_REQUEST
            )

        purchase.status = DistributorPurchase.Status.REJECTED

        purchase.reviewed_at = timezone.now()

        reason = (
            request.data.get("reason")
            or request.data.get("review_note")
            or request.data.get("note")
            or ""
        )

        purchase.review_note = reason or "رد شده توسط منشی"

        purchase.save(update_fields=["status", "reviewed_at", "review_note", "updated_at"])

        notify_user(
            purchase.distributor.user_id if purchase.distributor else None,
            "خرید شما رد شد",
            (
                f"خرید #{purchase.id} به مبلغ {int(purchase.total_amount)} تومان رد شد."
                + (f" دلیل: {reason}" if reason else "")
            ),
        )

        return Response(self.get_serializer(purchase).data)

    def _distributor_balance_map(self, distributor_ids):
        ids = [i for i in distributor_ids if i]
        if not ids:
            return {}
        rows = (
            DistributorPurchase.objects
            .filter(
                distributor_id__in=ids,
                status__in=[
                    DistributorPurchase.Status.PENDING,
                    DistributorPurchase.Status.CONFIRMED,
                ],
            )
            .values("distributor_id")
            .annotate(
                total=Coalesce(Sum("total_amount"), Value(0, output_field=DecimalField(max_digits=12, decimal_places=0))),
                paid=Coalesce(Sum("paid_amount"), Value(0, output_field=DecimalField(max_digits=12, decimal_places=0))),
            )
        )
        out = {}
        for r in rows:
            try:
                out[r["distributor_id"]] = max(int(r["total"] or 0) - int(r["paid"] or 0), 0)
            except (TypeError, ValueError):
                out[r["distributor_id"]] = 0
        return out

    @action(detail=False, methods=["get"], url_path="accounting")
    def accounting(self, request):
        if request.user.role not in ["ADMIN", "SECRETARY"]:
            return Response({"error": "دسترسی غیرمجاز."}, status=status.HTTP_403_FORBIDDEN)

        qs = self.get_queryset().filter(
            status__in=[
                DistributorPurchase.Status.PENDING,
                DistributorPurchase.Status.CONFIRMED,
                DistributorPurchase.Status.REJECTED,
                DistributorPurchase.Status.CANCELLED,
            ]
        )
        # for accounting view, show all invoices (including settled history) unless filtered
        include_all = str(request.query_params.get("include_all", "1")).lower() not in ("0", "false", "no")
        if not include_all:
            qs = qs.exclude(is_settled=True)

        purchases = list(qs)
        distributor_ids = list({p.distributor_id for p in purchases if p.distributor_id})
        balance_map = self._distributor_balance_map(distributor_ids)

        # overall summaries
        active_qs = DistributorPurchase.objects.filter(
            status__in=[
                DistributorPurchase.Status.PENDING,
                DistributorPurchase.Status.CONFIRMED,
            ]
        )
        totals = active_qs.aggregate(
            total_amount=Coalesce(Sum("total_amount"), Value(0, output_field=DecimalField(max_digits=12, decimal_places=0))),
            total_paid=Coalesce(Sum("paid_amount"), Value(0, output_field=DecimalField(max_digits=12, decimal_places=0))),
        )
        overall_total = int(totals.get("total_amount") or 0)
        overall_paid = int(totals.get("total_paid") or 0)
        overall_remaining = max(overall_total - overall_paid, 0)

        # per-distributor summary (all distributors that have any purchase or are active)
        dist_qs = Distributor.objects.filter(is_active=True).order_by("full_name")
        distributor_summaries = []
        all_active = DistributorPurchase.objects.filter(
            status__in=[DistributorPurchase.Status.PENDING, DistributorPurchase.Status.CONFIRMED]
        ).values("distributor_id").annotate(
            invoice_count=Count("id"),
            total_amount=Coalesce(Sum("total_amount"), Value(0, output_field=DecimalField(max_digits=12, decimal_places=0))),
            paid_amount=Coalesce(Sum("paid_amount"), Value(0, output_field=DecimalField(max_digits=12, decimal_places=0))),
        )
        active_map = {}
        for row in all_active:
            did = row.get("distributor_id")
            if not did:
                continue
            ta = int(row.get("total_amount") or 0)
            pa = int(row.get("paid_amount") or 0)
            active_map[did] = {
                "invoice_count": int(row.get("invoice_count") or 0),
                "total_amount": ta,
                "paid_amount": pa,
                "remaining_amount": max(ta - pa, 0),
            }
        for d in dist_qs:
            info = active_map.get(d.id, {"invoice_count": 0, "total_amount": 0, "paid_amount": 0, "remaining_amount": 0})
            distributor_summaries.append({
                "id": d.id,
                "full_name": d.full_name,
                "phone": d.phone,
                "distributor_code": d.distributor_code,
                "city": d.city,
                **info,
            })

        serializer = self.get_serializer(
            purchases,
            many=True,
            context={**self.get_serializer_context(), "distributor_balance_map": balance_map},
        )

        return Response({
            "summary": {
                "overall_total_amount": overall_total,
                "overall_paid_amount": overall_paid,
                "overall_remaining_amount": overall_remaining,
                "distributors_count": len([s for s in distributor_summaries if s["invoice_count"] > 0 or s["remaining_amount"] > 0]),
            },
            "distributors": distributor_summaries,
            "purchases": serializer.data,
        })

    @action(detail=True, methods=["post"], url_path="partial-settle")
    def partial_settle(self, request, pk=None):
        if request.user.role not in ["ADMIN", "SECRETARY"]:
            return Response({"error": "دسترسی غیرمجاز."}, status=status.HTTP_403_FORBIDDEN)

        raw_amount = request.data.get("amount")
        try:
            amount = int(Decimal(str(raw_amount)))
        except Exception:
            return Response({"error": "مبلغ نامعتبر است."}, status=status.HTTP_400_BAD_REQUEST)
        if amount <= 0:
            return Response({"error": "مبلغ باید بیشتر از صفر باشد."}, status=status.HTTP_400_BAD_REQUEST)

        with db_transaction.atomic():
            try:
                # قفل فقط روی ردیف خرید؛ distributor رابطه nullable است و
                # قفل روی سمت nullable outer join در Postgres خطا می‌دهد.
                purchase = (
                    DistributorPurchase.objects.select_for_update(of=("self",))
                    .select_related("distributor")
                    .get(pk=pk)
                )
            except DistributorPurchase.DoesNotExist:
                return Response({"error": "فاکتور یافت نشد."}, status=status.HTTP_404_NOT_FOUND)

            if purchase.status in [DistributorPurchase.Status.REJECTED, DistributorPurchase.Status.CANCELLED]:
                return Response({"error": "امکان تسویه برای فاکتور رد/لغو شده وجود ندارد."}, status=status.HTTP_400_BAD_REQUEST)

            total = int(purchase.total_amount or 0)
            paid = int(purchase.paid_amount or 0)
            remaining = max(total - paid, 0)
            if remaining <= 0:
                return Response({"error": "مانده‌ای برای تسویه وجود ندارد."}, status=status.HTTP_400_BAD_REQUEST)

            settle_amount = min(amount, remaining)
            purchase.paid_amount = paid + settle_amount
            note = str(request.data.get("note") or request.data.get("settlement_note") or "").strip()
            if note:
                purchase.settlement_note = note
            if int(purchase.paid_amount or 0) >= total and total > 0:
                purchase.is_settled = True
                purchase.settled_at = timezone.now()
            purchase.save(update_fields=["paid_amount", "is_settled", "settled_at", "settlement_note", "updated_at"])

            # distributor total balance after settlement
            balance_map = self._distributor_balance_map([purchase.distributor_id] if purchase.distributor_id else [])
            distributor_total = balance_map.get(purchase.distributor_id, 0) if purchase.distributor_id else 0

        serializer = self.get_serializer(purchase, context={**self.get_serializer_context(), "distributor_balance_map": balance_map})
        return Response({
            "message": "تسویه بخشی با موفقیت ثبت شد.",
            "settled_amount": settle_amount,
            "requested_amount": amount,
            "purchase": serializer.data,
            "distributor_total_balance": distributor_total,
        })

    @action(detail=True, methods=["post"], url_path="settle")
    def settle(self, request, pk=None):
        if request.user.role not in ["ADMIN", "SECRETARY"]:
            return Response({"error": "دسترسی غیرمجاز."}, status=status.HTTP_403_FORBIDDEN)

        with db_transaction.atomic():
            try:
                # قفل فقط روی ردیف خرید؛ distributor رابطه nullable است و
                # قفل روی سمت nullable outer join در Postgres خطا می‌دهد.
                purchase = (
                    DistributorPurchase.objects.select_for_update(of=("self",))
                    .select_related("distributor")
                    .get(pk=pk)
                )
            except DistributorPurchase.DoesNotExist:
                return Response({"error": "فاکتور یافت نشد."}, status=status.HTTP_404_NOT_FOUND)

            if purchase.status in [DistributorPurchase.Status.REJECTED, DistributorPurchase.Status.CANCELLED]:
                return Response({"error": "امکان تسویه برای فاکتور رد/لغو شده وجود ندارد."}, status=status.HTTP_400_BAD_REQUEST)

            total = int(purchase.total_amount or 0)
            paid = int(purchase.paid_amount or 0)
            remaining = max(total - paid, 0)
            if remaining <= 0 and purchase.is_settled:
                balance_map = self._distributor_balance_map([purchase.distributor_id] if purchase.distributor_id else [])
                serializer = self.get_serializer(purchase, context={**self.get_serializer_context(), "distributor_balance_map": balance_map})
                return Response({
                    "message": "این فاکتور قبلاً تسویه شده است.",
                    "settled_amount": 0,
                    "purchase": serializer.data,
                    "distributor_total_balance": balance_map.get(purchase.distributor_id, 0) if purchase.distributor_id else 0,
                })

            purchase.paid_amount = total
            purchase.is_settled = True
            purchase.settled_at = timezone.now()
            note = str(request.data.get("note") or request.data.get("settlement_note") or "").strip()
            if note:
                purchase.settlement_note = note
            purchase.save(update_fields=["paid_amount", "is_settled", "settled_at", "settlement_note", "updated_at"])

            balance_map = self._distributor_balance_map([purchase.distributor_id] if purchase.distributor_id else [])
            distributor_total = balance_map.get(purchase.distributor_id, 0) if purchase.distributor_id else 0

        serializer = self.get_serializer(purchase, context={**self.get_serializer_context(), "distributor_balance_map": balance_map})
        return Response({
            "message": "فاکتور با موفقیت تسویه شد.",
            "settled_amount": remaining,
            "purchase": serializer.data,
            "distributor_total_balance": distributor_total,
        })






class DistributorCustomerViewSet(viewsets.ModelViewSet):


    serializer_class = DistributorCustomerSerializer



    permission_classes = [

        IsDistributorOrAdminSecretary

    ]



    def get_queryset(self):
        user = self.request.user

        qs = Customer.objects.annotate(
            orders_count=Count(
                "orders",
                filter=Q(
                    orders__status__in=SALES_STATUSES,
                    orders__debt_recorded=True,
                    orders__finance_reversed=False,
                ),
                distinct=True,
            ),
            purchased_total=Coalesce(
                Sum(
                    "orders__total_price",
                    filter=Q(
                        orders__status__in=SALES_STATUSES,
                        orders__debt_recorded=True,
                        orders__finance_reversed=False,
                    ),
                ),
                Value(Decimal("0")),
                output_field=DecimalField(max_digits=18, decimal_places=2),
            ),
        ).order_by("-created_at")

        if user.role == "ADMIN":
            pass
        elif user.role == "DISTRIBUTOR":
            qs = qs.filter(distributor=user.distributor_profile)
        else:
            return Customer.objects.none()

        search = (self.request.query_params.get('search') or self.request.query_params.get('q') or '').strip()
        if search:
            qs = qs.filter(
                Q(company_name__icontains=search)
                | Q(shop_name__icontains=search)
                | Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(user__username__icontains=search)
                | Q(phone__icontains=search)
                | Q(national_id__icontains=search)
            )

        return qs


    def perform_create(self, serializer):


        user = self.request.user



        if user.role == "DISTRIBUTOR":


            serializer.save(
                distributor=user.distributor_profile
            )

        elif user.is_superuser or user.role in ["ADMIN", "SECRETARY"]:

            from apps.distributors.models import Distributor

            distributor_id = self.request.data.get("distributor_id")

            if not distributor_id:

                raise PermissionDenied(

                    "برای ساخت مشتری، شناسه پخش‌کننده معرف الزامی است."

                )

            try:
                distributor = Distributor.objects.filter(pk=distributor_id).first()
            except (TypeError, ValueError):
                distributor = None

            if not distributor:

                raise PermissionDenied("پخش‌کننده یافت نشد.")

            serializer.save(distributor=distributor)

        else:


            raise PermissionDenied(

                "Only distributors can create customers."

            )