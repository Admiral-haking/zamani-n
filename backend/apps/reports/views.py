# backend/apps/reports/views.py
from rest_framework import viewsets, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.decorators import action
from django.db import transaction as db_transaction
from django.db.models import Sum, Count, Q, F
from django.db.models.functions import TruncDate, TruncWeek, TruncMonth, TruncYear
from django.http import HttpResponse
from datetime import datetime, timedelta
from decimal import Decimal
import csv
import json

from apps.common.names import clean_name, display_name
from apps.orders.models import Order, OrderItem
from apps.products.models import Product, Category
from apps.customers.models import Customer
from apps.inventory.models import Inventory
from apps.finance.models import Transaction, Check
from apps.finance.services import FinanceService
from apps.tickets.models import Ticket
from apps.distributors.models import Distributor
from apps.payments.models import Payment
from apps.common.permissions.permissions import IsAdminOrSecretary
from apps.common.permissions.distributor_access import IsDistributorOrAdminSecretary

# فاکتورهایی که فروش محسوب می‌شوند (خریدهای واقعی مشتری)
SALES_STATUSES = ('PENDING', 'CONFIRMED', 'PREPARING', 'SHIPPED', 'DELIVERED')


class ReportView(viewsets.ViewSet):
    """
    گزارشات پیشرفته برای پنل منشی
    (اکشن‌های بدهکاران/پرونده شخص/فاکتورها برای پخش‌کننده هم باز است
    ولی خودکار فقط به مشتریان همان پخش‌کننده محدود می‌شود)
    """

    permission_classes = [IsAdminOrSecretary]

    def get_permissions(self):
        if self.action in ['debtors', 'person', 'invoices', 'settle_invoice', 'settle_account_partial']:
            return [IsDistributorOrAdminSecretary()]
        return [IsAdminOrSecretary()]

    @staticmethod
    def _distributor_profile(user):
        if user.role == 'DISTRIBUTOR':
            return getattr(user, 'distributor_profile', None)
        return None

    @staticmethod
    def _to_date(value):
        if not value:
            return None
        try:
            return datetime.strptime(str(value), '%Y-%m-%d').date()
        except (ValueError, TypeError):
            return None

    @staticmethod
    def _payment_info(order):
        payments = list(order.payments.all())
        success_payments = [p for p in payments if p.status == Payment.Status.SUCCESS]
        paid = sum(int(p.amount) for p in success_payments)
        total = int(order.total_price)
        is_debt = bool(
            order.debt_recorded
            and not order.finance_reversed
            and order.status not in ('CANCELLED', 'REJECTED')
        )
        remaining = max(total - paid, 0) if is_debt else 0
        method = '---'
        if success_payments:
            method = max(success_payments, key=lambda p: (p.created_at, p.id)).method
        elif payments:
            method = max(payments, key=lambda p: (p.created_at, p.id)).method
        return paid, remaining, method

    @staticmethod
    def _customer_name(customer):
        company = clean_name(customer.company_name)
        if company:
            return company
        if customer.user_id:
            return display_name(customer.user, default=f'مشتری #{customer.id}')
        return f'مشتری #{customer.id}'

    def list(self, request):
        return Response({
            'message': 'برای دریافت گزارش از پارامترهای زیر استفاده کنید',
            'available_reports': [
                '/api/reports/sales/',
                '/api/reports/debtors/',
                '/api/reports/profit_loss/',
                '/api/reports/distributors/',
                '/api/reports/tickets/',
                '/api/reports/inventory/',
                '/api/reports/customers/',
                '/api/reports/products/',
            ]
        })

    @action(detail=False, methods=['get'])
    def sales(self, request):
        """گزارش فروش با فیلترهای مختلف"""
        from_date = request.query_params.get('from_date')
        to_date = request.query_params.get('to_date')
        product_id = request.query_params.get('product_id')
        customer_id = request.query_params.get('customer_id')
        distributor_id = request.query_params.get('distributor_id')
        
        queryset = Order.objects.filter(
            status__in=SALES_STATUSES,
            debt_recorded=True,
            finance_reversed=False,
        )
        if request.user.role == 'SECRETARY':
            queryset = queryset.filter(customer__distributor__isnull=True)
        elif request.user.role == 'DISTRIBUTOR':
            profile = self._distributor_profile(request.user)
            queryset = queryset.filter(customer__distributor=profile)
        
        if from_date:
            queryset = queryset.filter(created_at__date__gte=from_date)
        if to_date:
            queryset = queryset.filter(created_at__date__lte=to_date)
        if customer_id:
            queryset = queryset.filter(customer__id=customer_id)
        if distributor_id:
            queryset = queryset.filter(customer__distributor__id=distributor_id)
        if product_id:
            queryset = queryset.filter(items__product__id=product_id).distinct()
        
        total_sales = queryset.aggregate(total=Sum('total_price'))['total'] or 0
        total_orders = queryset.count()
        total_items = OrderItem.objects.filter(
            order__in=queryset
        ).aggregate(total=Sum('quantity'))['total'] or 0
        
        # فروش به تفکیک روز
        daily_sales = queryset.annotate(
            date=TruncDate('created_at')
        ).values('date').annotate(
            total=Sum('total_price'),
            count=Count('id')
        ).order_by('date')
        
        # فروش به تفکیک محصول
        product_sales = OrderItem.objects.filter(
            order__in=queryset
        ).values('product__name', 'product__id').annotate(
            total_quantity=Sum('quantity'),
            total_revenue=Sum(F('price') * F('quantity'))
        ).order_by('-total_revenue')
        
        # جزئیات سفارشات
        orders_data = []
        for order in queryset.select_related('customer').prefetch_related('items__product')[:100]:
            orders_data.append({
                'id': order.id,
                'customer': {
                    'id': order.customer.id,
                    'name': order.customer.company_name or order.customer.full_name,
                    'phone': order.customer.phone
                },
                'total_price': order.total_price,
                'created_at': order.created_at,
                'tracking_code': order.tracking_code,
                'status': order.status,
                'items_count': order.items.count()
            })
        
        return Response({
            'summary': {
                'total_sales': total_sales,
                'total_orders': total_orders,
                'total_items': total_items,
                'average_order_value': total_sales / total_orders if total_orders > 0 else 0
            },
            'daily_sales': daily_sales,
            'product_sales': product_sales,
            'orders': orders_data
        })

    @action(detail=False, methods=['get'])
    def debtors(self, request):
        """گزارش کامل بدهکاران (بر اساس مانده واقعی حساب از دیتابیس)"""
        from_date = self._to_date(request.query_params.get('from_date'))
        to_date = self._to_date(request.query_params.get('to_date'))
        search = (request.query_params.get('search') or '').strip()

        customers = Customer.objects.filter(
            account_balance__gt=0, is_active=True
        ).select_related('user', 'distributor').order_by('-account_balance')

        if request.user.role == 'DISTRIBUTOR':
            profile = self._distributor_profile(request.user)
            if profile is None:
                return Response({'total_debtors': 0, 'total_debt_amount': 0, 'debtors': []})
            customers = customers.filter(distributor=profile)
        elif request.user.role == 'SECRETARY':
            customers = customers.filter(distributor__isnull=True)

        if search:
            customers = customers.filter(
                Q(company_name__icontains=search)
                | Q(phone__icontains=search)
                | Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(user__username__icontains=search)
            )

        debtors = []
        for customer in customers:
            name = self._customer_name(customer)

            # چک‌های نقد نشده
            checks_qs = Check.objects.filter(
                customer=customer,
                status__in=[Check.Status.PENDING, Check.Status.APPROVED]
            )
            checks = [{
                'number': ch.check_number,
                'amount': int(ch.amount),
                'due_date': ch.due_date.strftime('%Y-%m-%d') if ch.due_date else None,
                'bank': ch.bank_name,
                'status': ch.status,
            } for ch in checks_qs]
            total_checks = sum(int(ch.amount) for ch in checks_qs)

            # فاکتورهای معوق (سفارش‌های دارای مانده)
            # ترتیب از اولین خرید به آخرین خرید، مبنای مانده تجمعی است.
            orders_qs = customer.orders.filter(
                status__in=SALES_STATUSES,
                debt_recorded=True,
                finance_reversed=False,
            ).prefetch_related('payments').order_by('created_at', 'id')
            if from_date:
                orders_qs = orders_qs.filter(created_at__date__gte=from_date)
            if to_date:
                orders_qs = orders_qs.filter(created_at__date__lte=to_date)

            invoices = []
            running_balance = 0
            for order in orders_qs:
                paid, remaining, method = self._payment_info(order)
                is_debt = bool(order.debt_recorded and not order.finance_reversed)
                if is_debt:
                    running_balance += remaining
                if remaining <= 0:
                    continue
                invoices.append({
                    'id': order.id,
                    'invoice_number': order.id,
                    'date': order.created_at.strftime('%Y-%m-%d'),
                    'amount': int(order.total_price),
                    'paid': paid,
                    'remaining': remaining,
                    'running_balance': running_balance if is_debt else remaining,
                    'method': method,
                    'status': order.status,
                })

            open_tickets = 0
            if customer.user_id:
                open_tickets = Ticket.objects.filter(
                    user_id=customer.user_id,
                    status__in=[Ticket.Status.OPEN, Ticket.Status.ANSWERED]
                ).count()

            debtors.append({
                'id': customer.id,
                'name': name,
                'phone': customer.phone,
                'national_id': customer.national_id,
                'total_debt': abs(int(customer.account_balance)),
                'total_checks': total_checks,
                'checks': checks,
                'orders_count': customer.orders.count(),
                'open_tickets': open_tickets,
                'invoices': invoices,
            })

        return Response({
            'total_debtors': len(debtors),
            'total_debt_amount': sum(d['total_debt'] for d in debtors),
            'debtors': debtors,
        })

    @action(detail=False, methods=['get'])
    def person(self, request):
        """پرونده کامل یک شخص (اطلاعات، خریدها، اقلام، فاکتورها و چک‌ها)"""
        customer_id = request.query_params.get('customer_id')
        if not customer_id:
            return Response(
                {'error': 'شناسه مشتری الزامی است'},
                status=status.HTTP_400_BAD_REQUEST
            )
        try:
            customer_id = int(customer_id)
        except (ValueError, TypeError):
            return Response(
                {'error': 'شناسه مشتری نامعتبر است'},
                status=status.HTTP_400_BAD_REQUEST
            )

        customer = Customer.objects.filter(
            id=customer_id
        ).select_related('user', 'distributor').first()
        if not customer:
            return Response(
                {'error': 'مشتری یافت نشد'},
                status=status.HTTP_404_NOT_FOUND
            )

        if request.user.role == 'DISTRIBUTOR':
            profile = self._distributor_profile(request.user)
            if profile is None or customer.distributor_id != profile.id:
                return Response(
                    {'error': 'مشتری یافت نشد'},
                    status=status.HTTP_404_NOT_FOUND
                )

        from_date = self._to_date(request.query_params.get('from_date'))
        to_date = self._to_date(request.query_params.get('to_date'))

        orders_qs = customer.orders.select_related(
            'customer__user', 'customer__distributor'
        ).prefetch_related('items__product', 'payments').order_by('created_at', 'id')
        if from_date:
            orders_qs = orders_qs.filter(created_at__date__gte=from_date)
        if to_date:
            orders_qs = orders_qs.filter(created_at__date__lte=to_date)

        purchases = []
        items = []
        invoices = []
        running_balance = 0
        for order in orders_qs:
            invoice_number = order.id
            date_str = order.created_at.strftime('%Y-%m-%d')
            paid, remaining, method = self._payment_info(order)
            is_debt = bool(
                order.debt_recorded
                and not order.finance_reversed
                and order.status not in ('CANCELLED', 'REJECTED')
            )
            if is_debt:
                running_balance += remaining

            purchases.append({
                'id': order.id,
                'invoice_number': invoice_number,
                'date': date_str,
                'items_count': order.items.count(),
                'total_price': int(order.total_price),
                'status': order.status,
            })

            for item in order.items.all():
                items.append({
                    'order_id': order.id,
                    'invoice_number': invoice_number,
                    'date': date_str,
                    'product_name': item.product.name,
                    'quantity': item.quantity,
                    'unit': item.unit,
                    'unit_label': 'کارتن' if item.unit == 'carton' else 'بسته',
                    'price': int(item.price),
                    'total': int(item.price) * item.quantity,
                })

            if order.status not in ('CANCELLED', 'REJECTED'):
                invoices.append({
                    'id': order.id,
                    'invoice_number': invoice_number,
                    'date': date_str,
                    'products': [
                        {
                            'name': item.product.name,
                            'quantity': item.quantity,
                            'unit': item.unit,
                            'unit_label': 'کارتن' if item.unit == 'carton' else 'بسته',
                        }
                        for item in order.items.all()
                    ],
                    'amount': int(order.total_price),
                    'paid': paid,
                    'remaining': remaining,
                    'running_balance': running_balance,
                    'method': method,
                    'status': order.status,
                    'is_printed': bool(order.is_printed),
                })

        checks = [{
            'id': ch.id,
            'check_number': ch.check_number,
            'bank_name': ch.bank_name,
            'amount': int(ch.amount),
            'issue_date': ch.issue_date.strftime('%Y-%m-%d') if ch.issue_date else None,
            'due_date': ch.due_date.strftime('%Y-%m-%d') if ch.due_date else None,
            'status': ch.status,
        } for ch in customer.checks.all()]

        info = {
            'id': customer.id,
            'name': self._customer_name(customer),
            'phone': customer.phone,
            'email': customer.user.email if customer.user_id else '',
            'national_id': customer.national_id,
            'shop_name': customer.shop_name or '',
            'company_name': customer.company_name or '',
            'address': customer.address,
            'city': customer.city,
            'postal_code': customer.postal_code,
            'distributor_name': customer.distributor.full_name if customer.distributor_id else '',
            'account_balance': int(customer.account_balance),
            'total_orders': customer.total_orders,
            # تعداد کل سفارش‌های ثبت‌شده (مستقل از فیلتر تاریخ)
            'total_order_count': customer.orders.count(),
            'total_spent': int(customer.total_spent),
            # جمع کل خریدهای تأییدشده و دارای بدهی ثبت‌شده
            'total_purchase_amount': int(
                customer.orders.filter(
                    debt_recorded=True,
                    finance_reversed=False,
                ).exclude(
                    status__in=('CANCELLED', 'REJECTED')
                ).aggregate(total=Sum('total_price'))['total'] or 0
            ),
            'points': customer.points,
            'customer_code': customer.customer_code,
            'created_at': customer.created_at.strftime('%Y-%m-%d') if customer.created_at else None,
        }

        return Response({
            'info': info,
            'purchases': purchases,
            'items': items,
            'invoices': invoices,
            'checks': checks,
        })

    @action(detail=False, methods=['get'])
    def invoices(self, request):
        """گزارش عمومی فاکتورها با فیلترهای پیشرفته"""
        from_date = self._to_date(request.query_params.get('from_date'))
        to_date = self._to_date(request.query_params.get('to_date'))
        product_id = request.query_params.get('product_id')
        invoice_number = request.query_params.get('invoice_number')
        sale_type = request.query_params.get('sale_type')
        search = (request.query_params.get('search') or '').strip()

        orders = Order.objects.select_related(
            'customer__user', 'customer__distributor'
        ).prefetch_related('items__product', 'payments').order_by('-created_at')

        if request.user.role == 'DISTRIBUTOR':
            profile = self._distributor_profile(request.user)
            if profile is None:
                return Response([])
            orders = orders.filter(customer__distributor=profile)
        elif request.user.role == 'SECRETARY':
            orders = orders.filter(customer__distributor__isnull=True)

        if from_date:
            orders = orders.filter(created_at__date__gte=from_date)
        if to_date:
            orders = orders.filter(created_at__date__lte=to_date)
        if invoice_number:
            orders = orders.filter(
                Q(id=invoice_number) | Q(tracking_code__icontains=invoice_number)
            )
        if search:
            orders = orders.filter(
                Q(customer__company_name__icontains=search)
                | Q(customer__user__first_name__icontains=search)
                | Q(customer__user__last_name__icontains=search)
                | Q(customer__phone__icontains=search)
                | Q(tracking_code__icontains=search)
            )
        if product_id:
            orders = orders.filter(items__product__id=product_id).distinct()
        if sale_type == 'distributor':
            orders = orders.filter(customer__distributor__isnull=False)
        elif sale_type == 'customer':
            orders = orders.filter(customer__distributor__isnull=True)

        rows = []
        for order in orders[:500]:
            paid, remaining, method = self._payment_info(order)
            customer = order.customer
            rows.append({
                'id': order.id,
                'invoice_number': order.id,
                'date': order.created_at.strftime('%Y-%m-%d'),
                'customer_id': customer.id,
                'customer_name': self._customer_name(customer),
                'distributor_name': customer.distributor.full_name if customer.distributor_id else '',
                'products': [
                    {
                        'name': i.product.name,
                        'quantity': i.quantity,
                        'unit': i.unit,
                        'unit_label': 'کارتن' if i.unit == 'carton' else 'بسته',
                    }
                    for i in order.items.all()
                ],
                'amount': int(order.total_price),
                'paid': paid,
                'remaining': remaining,
                'is_debt': bool(
                    order.debt_recorded
                    and not order.finance_reversed
                    and order.status not in ('CANCELLED', 'REJECTED')
                ),
                'method': method,
                'status': order.status,
                'is_printed': bool(order.is_printed),
            })

        return Response(rows)

    @action(detail=False, methods=['get'])
    def profit_loss(self, request):
        """گزارش سود و زیان"""
        from_date = request.query_params.get('from_date')
        to_date = request.query_params.get('to_date')
        period = request.query_params.get('period', 'daily')  # daily, weekly, monthly, yearly
        
        queryset = Order.objects.filter(
            status__in=SALES_STATUSES,
            debt_recorded=True,
            finance_reversed=False,
        )
        if request.user.role == 'SECRETARY':
            queryset = queryset.filter(customer__distributor__isnull=True)
        elif request.user.role == 'DISTRIBUTOR':
            profile = self._distributor_profile(request.user)
            queryset = queryset.filter(customer__distributor=profile)
        
        if from_date:
            queryset = queryset.filter(created_at__date__gte=from_date)
        if to_date:
            queryset = queryset.filter(created_at__date__lte=to_date)
        
        total_revenue = queryset.aggregate(total=Sum('total_price'))['total'] or 0
        
        # محاسبه هزینه‌ها (فرض می‌کنیم هزینه 60% قیمت فروش است)
        total_cost = Decimal('0')
        for order in queryset.prefetch_related('items__product'):
            for item in order.items.all():
                total_cost += Decimal(item.price) * item.quantity * Decimal('0.6')
        
        profit = total_revenue - total_cost
        profit_margin = (profit / total_revenue * 100) if total_revenue > 0 else 0
        
        # سود به تفکیک دوره
        if period == 'daily':
            trunc = TruncDate('created_at')
        elif period == 'weekly':
            trunc = TruncWeek('created_at')
        elif period == 'monthly':
            trunc = TruncMonth('created_at')
        else:  # yearly
            trunc = TruncYear('created_at')

        profit_by_period = queryset.annotate(
            period=trunc
        ).values('period').annotate(
            revenue=Sum('total_price')
        ).order_by('period')
        
        return Response({
            'summary': {
                'total_revenue': total_revenue,
                'total_cost': total_cost,
                'profit': profit,
                'profit_margin': profit_margin,
                'total_orders': queryset.count()
            },
            'profit_by_period': profit_by_period
        })

    @action(detail=False, methods=['get'])
    def distributors(self, request):
        """گزارش عملکرد توزیع‌کنندگان"""
        from_date = request.query_params.get('from_date')
        to_date = request.query_params.get('to_date')
        
        distributors = Distributor.objects.filter(is_active=True)
        
        result = []
        for distributor in distributors:
            # سفارشات مشتریان این توزیع‌کننده
            orders = Order.objects.filter(
                customer__distributor=distributor,
                status__in=SALES_STATUSES,
                debt_recorded=True,
                finance_reversed=False,
            )
            
            if from_date:
                orders = orders.filter(created_at__date__gte=from_date)
            if to_date:
                orders = orders.filter(created_at__date__lte=to_date)
            
            total_orders = orders.count()
            total_revenue = orders.aggregate(total=Sum('total_price'))['total'] or 0
            total_customers = Customer.objects.filter(
                distributor=distributor,
                is_active=True
            ).count()
            
            # محاسبه کمیسیون (فرض می‌کنیم کمیسیون = 5% فروش)
            commission = total_revenue * Decimal('0.05')
            
            result.append({
                'id': distributor.id,
                'name': distributor.full_name,
                'city': distributor.city,
                'phone': distributor.phone,
                'total_customers': total_customers,
                'total_orders': total_orders,
                'total_revenue': total_revenue,
                'commission': commission,
                'is_active': distributor.is_active,
                'created_at': distributor.created_at
            })
        
        return Response(result)

    @action(detail=False, methods=['get'])
    def tickets(self, request):
        """گزارش تیکت‌ها"""
        from_date = request.query_params.get('from_date')
        to_date = request.query_params.get('to_date')
        status = request.query_params.get('status')
        
        queryset = Ticket.objects.select_related('user')
        
        if from_date:
            queryset = queryset.filter(created_at__date__gte=from_date)
        if to_date:
            queryset = queryset.filter(created_at__date__lte=to_date)
        if status:
            queryset = queryset.filter(status=status)
        
        total = queryset.count()
        open_tickets = queryset.filter(status__in=[Ticket.Status.OPEN, Ticket.Status.ANSWERED]).count()
        closed = queryset.filter(status=Ticket.Status.CLOSED).count()
        
        # تیکت‌ها به تفکیک دسته‌بندی
        by_category = queryset.values('category').annotate(count=Count('id'))
        
        # جزئیات تیکت‌ها
        tickets_data = []
        for ticket in queryset[:50]:
            tickets_data.append({
                'id': ticket.id,
                'title': ticket.title,
                'user': {
                    'id': ticket.user.id,
                    'username': ticket.user.username,
                    'role': ticket.user.role
                },
                'status': ticket.status,
                'category': ticket.category,
                'created_at': ticket.created_at,
                'has_reply': bool(ticket.admin_reply)
            })
        
        return Response({
            'summary': {
                'total': total,
                'open': open_tickets,
                'closed': closed
            },
            'by_category': by_category,
            'tickets': tickets_data
        })

    @action(detail=False, methods=['get'])
    def inventory(self, request):
        """گزارش موجودی انبار"""
        category_id = request.query_params.get('category_id')
        low_stock_only = request.query_params.get('low_stock_only', 'false').lower() == 'true'
        
        queryset = Inventory.objects.select_related('product__category')
        
        if category_id:
            queryset = queryset.filter(product__category__id=category_id)
        if low_stock_only:
            queryset = queryset.filter(quantity__lte=F('minimum_stock'))
        
        total_products = queryset.count()
        total_items = queryset.aggregate(total=Sum('quantity'))['total'] or 0
        low_stock_count = queryset.filter(quantity__lte=F('minimum_stock')).count()
        out_of_stock = queryset.filter(quantity=0).count()
        
        # جزئیات
        inventory_data = []
        for inv in queryset:
            inventory_data.append({
                'product_id': inv.product.id,
                'product_name': inv.product.name,
                'category': inv.product.category.name if inv.product.category else 'بدون دسته',
                'quantity': inv.quantity,
                'minimum_stock': inv.minimum_stock,
                'is_low_stock': inv.quantity <= inv.minimum_stock,
                'is_out_of_stock': inv.quantity == 0,
                'last_updated': inv.updated_at
            })
        
        return Response({
            'summary': {
                'total_products': total_products,
                'total_items': total_items,
                'low_stock': low_stock_count,
                'out_of_stock': out_of_stock
            },
            'inventory': inventory_data
        })

    @action(detail=False, methods=['get'])
    def customers(self, request):
        """گزارش مشتریان"""
        from_date = request.query_params.get('from_date')
        to_date = request.query_params.get('to_date')
        
        queryset = Customer.objects.filter(is_active=True)
        if request.user.role == 'SECRETARY':
            queryset = queryset.filter(distributor__isnull=True)
        elif request.user.role == 'DISTRIBUTOR':
            profile = self._distributor_profile(request.user)
            queryset = queryset.filter(distributor=profile)
        
        if from_date:
            queryset = queryset.filter(created_at__date__gte=from_date)
        if to_date:
            queryset = queryset.filter(created_at__date__lte=to_date)
        
        total_customers = queryset.count()
        new_customers_today = Customer.objects.filter(created_at__date=datetime.now().date()).count()
        
        # مشتریان برتر
        top_customers = queryset.annotate(
            order_count=Count('orders'),
            total_spent_annotated=Sum(
                'orders__total_price',
                filter=Q(
                    orders__status__in=SALES_STATUSES,
                    orders__debt_recorded=True,
                    orders__finance_reversed=False,
                ),
            )
        ).filter(order_count__gt=0).order_by('-total_spent_annotated')[:10]
        
        top_customers_data = []
        for customer in top_customers:
            top_customers_data.append({
                'id': customer.id,
                'name': customer.company_name or customer.full_name,
                'phone': customer.phone,
                'order_count': customer.order_count,
                'total_spent': customer.total_spent_annotated or 0,
                'points': customer.points
            })
        
        return Response({
            'total_customers': total_customers,
            'new_customers_today': new_customers_today,
            'top_customers': top_customers_data
        })

    @action(detail=False, methods=['get'])
    def products(self, request):
        """گزارش محصولات پرفروش"""
        from_date = request.query_params.get('from_date')
        to_date = request.query_params.get('to_date')
        limit = int(request.query_params.get('limit', 20))
        
        order_items = OrderItem.objects.filter(
            order__status__in=SALES_STATUSES,
            order__debt_recorded=True,
            order__finance_reversed=False,
        )
        
        if from_date:
            order_items = order_items.filter(order__created_at__date__gte=from_date)
        if to_date:
            order_items = order_items.filter(order__created_at__date__lte=to_date)
        
        top_products = order_items.values(
            'product__id',
            'product__name',
            'product__category__name'
        ).annotate(
            total_quantity=Sum('quantity'),
            total_revenue=Sum(F('price') * F('quantity'))
        ).order_by('-total_revenue')[:limit]
        
        return Response(top_products)

    @action(detail=False, methods=['get'])
    def export_excel(self, request):
        """خروجی Excel از گزارشات"""
        report_type = request.query_params.get('type', 'sales')
        
        # این یک نمونه ساده است - در واقع باید از کتابخانه‌های xlsx استفاده کنید
        response = HttpResponse(
            content_type='text/csv',
            headers={'Content-Disposition': f'attachment; filename="{report_type}_report_{datetime.now().strftime("%Y%m%d")}.csv"'}
        )
        
        writer = csv.writer(response)
        
        if report_type == 'sales':
            writer.writerow(['شماره سفارش', 'مشتری', 'مبلغ', 'تاریخ', 'وضعیت'])
            orders = Order.objects.filter(
                status__in=SALES_STATUSES,
                debt_recorded=True,
                finance_reversed=False,
            )[:100]
            for order in orders:
                writer.writerow([
                    order.id,
                    order.customer.company_name or order.customer.full_name,
                    order.total_price,
                    order.created_at.strftime('%Y-%m-%d'),
                    order.status
                ])
        
        return response

    def _can_access_customer(self, request, customer):
        if request.user.role == 'ADMIN':
            return True
        if request.user.role == 'SECRETARY':
            return customer.distributor_id is None
        if request.user.role == 'DISTRIBUTOR':
            profile = self._distributor_profile(request.user)
            return bool(profile and customer.distributor_id == profile.id)
        return False

    @staticmethod
    def _order_remaining_amount(order):
        paid = sum(
            int(p.amount)
            for p in order.payments.all()
            if p.status == Payment.Status.SUCCESS
        )
        return max(int(order.total_price) - paid, 0)

    def _create_success_payment_for_order(self, order, amount, note=''):
        amount = int(amount)
        if amount <= 0:
            return None
        payment = Payment.objects.create(
            order=order,
            amount=amount,
            method=Payment.Method.CASH,
            status=Payment.Status.SUCCESS,
            finance_processed=True,
            reference_number=(note or '')[:100],
        )
        FinanceService.add_payment(
            order.customer,
            amount,
            note or f"Manual settlement for order #{order.id}",
            payment=payment,
        )
        return payment

    @action(detail=False, methods=['post'], url_path='settle-invoice')
    def settle_invoice(self, request):
        """تسویه کامل مانده یک فاکتور (سفارش)."""
        order_id = request.data.get('order_id') or request.data.get('invoice_id')
        if not order_id:
            return Response({'error': 'شناسه فاکتور الزامی است.'}, status=status.HTTP_400_BAD_REQUEST)

        with db_transaction.atomic():
            try:
                order = (
                    # فقط ردیف خود سفارش قفل می‌شود؛ قفل روی joinهای nullable
                    # (customer__distributor) در Postgres خطا می‌دهد.
                    Order.objects.select_for_update(of=("self",))
                    .select_related('customer', 'customer__distributor', 'customer__user')
                    .prefetch_related('payments')
                    .get(id=order_id)
                )
            except Order.DoesNotExist:
                return Response({'error': 'فاکتور یافت نشد.'}, status=status.HTTP_404_NOT_FOUND)

            if not self._can_access_customer(request, order.customer):
                return Response({'error': 'دسترسی غیرمجاز.'}, status=status.HTTP_403_FORBIDDEN)

            if order.status in ('CANCELLED', 'REJECTED') or order.finance_reversed:
                return Response({'error': 'امکان تسویه برای فاکتور لغو/رد شده وجود ندارد.'}, status=status.HTTP_400_BAD_REQUEST)
            if not order.debt_recorded:
                return Response(
                    {'error': 'این فاکتور هنوز تأیید نشده است و بدهی آن ثبت نشده؛ ابتدا فاکتور را تأیید کنید.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            remaining = self._order_remaining_amount(order)
            if remaining <= 0:
                return Response({
                    'message': 'این فاکتور پیش‌تر تسویه شده است.',
                    'order_id': order.id,
                    'settled_amount': 0,
                })

            self._create_success_payment_for_order(
                order,
                remaining,
                note=f"Manual invoice settlement by {getattr(request.user, 'username', 'user')} (order #{order.id})",
            )
            order.customer.refresh_from_db(fields=['account_balance'])

        return Response({
            'message': 'مانده فاکتور با موفقیت تسویه شد.',
            'order_id': order.id,
            'settled_amount': remaining,
            'customer_account_balance': int(order.customer.account_balance),
        })

    @action(detail=False, methods=['post'], url_path='settle-account-partial')
    def settle_account_partial(self, request):
        """تسویه بخشی از مانده حساب مشتری و تخصیص آن به قدیمی‌ترین فاکتورها."""
        customer_id = request.data.get('customer_id')
        raw_amount = request.data.get('amount')

        if not customer_id:
            return Response({'error': 'شناسه مشتری الزامی است.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            amount = int(Decimal(str(raw_amount)))
        except Exception:
            return Response({'error': 'مبلغ نامعتبر است.'}, status=status.HTTP_400_BAD_REQUEST)
        if amount <= 0:
            return Response({'error': 'مبلغ باید بیشتر از صفر باشد.'}, status=status.HTTP_400_BAD_REQUEST)

        with db_transaction.atomic():
            try:
                customer = (
                    # قفل فقط روی ردیف مشتری؛ distributor رابطه nullable است
                    # و قفل روی سمت nullable outer join در Postgres خطا می‌دهد.
                    Customer.objects.select_for_update(of=("self",))
                    .select_related('distributor', 'user')
                    .get(id=customer_id)
                )
            except Customer.DoesNotExist:
                return Response({'error': 'مشتری یافت نشد.'}, status=status.HTTP_404_NOT_FOUND)

            if not self._can_access_customer(request, customer):
                return Response({'error': 'دسترسی غیرمجاز.'}, status=status.HTTP_403_FORBIDDEN)

            current_debt = max(int(customer.account_balance or 0), 0)
            if current_debt <= 0:
                return Response({'error': 'مانده حسابی برای تسویه وجود ندارد.'}, status=status.HTTP_400_BAD_REQUEST)

            settle_amount = min(amount, current_debt)
            if settle_amount <= 0:
                return Response({'error': 'مبلغ تسویه معتبر نیست.'}, status=status.HTTP_400_BAD_REQUEST)

            # مبلغ تسویه به ترتیب از قدیمی‌ترین فاکتورهای دارای بدهی کسر
            # می‌شود تا «جمع مانده فاکتورها» با «مانده حساب کل» یکی بماند.
            # اگر بدهی دفتریِ بدون فاکتور هم وجود داشته باشد، بخش باقیمانده
            # به‌صورت پرداخت بدون تخصیص ثبت می‌شود.
            allocations = []
            remaining_to_allocate = settle_amount
            open_orders = (
                Order.objects.select_for_update()
                .filter(
                    customer=customer,
                    debt_recorded=True,
                    finance_reversed=False,
                )
                .exclude(status__in=('CANCELLED', 'REJECTED'))
                .order_by('created_at', 'id')
            )
            operator = getattr(request.user, 'username', 'user')
            for order in open_orders:
                if remaining_to_allocate <= 0:
                    break
                paid = sum(
                    int(p.amount)
                    for p in order.payments.all()
                    if p.status == Payment.Status.SUCCESS
                )
                order_remaining = max(int(order.total_price) - paid, 0)
                if order_remaining <= 0:
                    continue
                alloc_amount = min(order_remaining, remaining_to_allocate)
                payment = Payment.objects.create(
                    order=order,
                    amount=alloc_amount,
                    method=Payment.Method.CASH,
                    status=Payment.Status.SUCCESS,
                    finance_processed=False,
                    reference_number=(
                        f"Account settlement by {operator} (customer #{customer.id})"
                    )[:100],
                )
                FinanceService.add_payment(
                    customer,
                    alloc_amount,
                    (
                        f"Partial account settlement for order #{order.id} "
                        f"by {operator} (customer #{customer.id})"
                    ),
                    payment=payment,
                )
                payment.finance_processed = True
                payment.save(update_fields=['finance_processed'])
                remaining_to_allocate -= alloc_amount
                allocations.append({
                    'order_id': order.id,
                    'amount': alloc_amount,
                })

            if remaining_to_allocate > 0:
                FinanceService.add_payment(
                    customer,
                    remaining_to_allocate,
                    (
                        f"Partial account settlement (unallocated) by "
                        f"{operator} (customer #{customer.id})"
                    ),
                    payment=None,
                )
            customer.refresh_from_db(fields=['account_balance'])

        return Response({
            'message': 'تسویه بخشی از مانده حساب با موفقیت انجام شد.',
            'settled_amount': settle_amount,
            'requested_amount': amount,
            'unallocated_amount': remaining_to_allocate,
            'allocations': allocations,
            'customer_account_balance': int(customer.account_balance),
        })
