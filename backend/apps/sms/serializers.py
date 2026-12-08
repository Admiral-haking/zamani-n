from rest_framework import serializers

from apps.common.names import clean_name, display_name

from .models import SmsMessage


class SmsMessageSerializer(serializers.ModelSerializer):
    customer_name = serializers.SerializerMethodField()
    sender_name = serializers.SerializerMethodField()
    status_label = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = SmsMessage
        fields = [
            'id', 'customer', 'customer_name',
            'sender', 'sender_name',
            'phone', 'subject', 'body', 'status', 'status_label',
            'provider', 'provider_message_id', 'error_message',
            'created_at',
        ]
        read_only_fields = ['id', 'sender', 'status', 'created_at']

    def get_customer_name(self, obj):
        c = obj.customer
        if not c:
            return ''
        return (
            clean_name(c.company_name)
            or clean_name(c.full_name)
            or (clean_name(c.user.username) if c.user_id else '')
        )

    def get_sender_name(self, obj):
        u = obj.sender
        if not u:
            return ''
        return display_name(u, default='')
