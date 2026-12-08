from rest_framework import serializers

from apps.common.names import clean_name, display_name

from .models import Reminder


class ReminderSerializer(serializers.ModelSerializer):
    customer_name = serializers.SerializerMethodField()
    customer_phone = serializers.CharField(source='customer.phone', read_only=True)
    created_by_name = serializers.SerializerMethodField()
    customer_last_purchase_days = serializers.SerializerMethodField()
    customer_last_purchase_date = serializers.SerializerMethodField()

    class Meta:
        model = Reminder
        fields = [
            'id', 'customer', 'customer_name', 'customer_phone',
            'customer_last_purchase_days', 'customer_last_purchase_date',
            'created_by', 'created_by_name',
            'title', 'message', 'remind_at', 'is_done',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_by', 'created_at', 'updated_at']

    def get_customer_name(self, obj):
        c = obj.customer
        if not c:
            return ''
        return (
            clean_name(c.company_name)
            or clean_name(c.full_name)
            or (clean_name(c.user.username) if c.user_id else '')
            or f'مشتری #{c.id}'
        )

    def get_created_by_name(self, obj):
        u = obj.created_by
        if not u:
            return ''
        return display_name(u, default='')

    def get_customer_last_purchase_date(self, obj):
        c = obj.customer
        if not c:
            return None
        last_order = c.orders.exclude(status='CANCELLED').order_by('-created_at').first()
        if last_order and last_order.created_at:
            return last_order.created_at.date().isoformat()
        return None

    def get_customer_last_purchase_days(self, obj):
        c = obj.customer
        if not c:
            return None
        last_order = c.orders.exclude(status='CANCELLED').order_by('-created_at').first()
        if last_order and last_order.created_at:
            from django.utils import timezone
            diff = (timezone.now().date() - last_order.created_at.date()).days
            return max(0, diff)
        return None
