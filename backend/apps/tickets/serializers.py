from rest_framework import serializers
import os
from .models import (
    Ticket,
    TicketMessage,
    TicketAttachment,
    ContactMessage,
    SupportChat,
    SupportMessage,
    SupportAttachment,
)
from apps.common.names import clean_name, display_name
from apps.customers.models import Customer


ROLE_LABELS = {
    "CUSTOMER": "مشتری",
    "DISTRIBUTOR": "پخش کننده",
    "SECRETARY": "منشی",
    "ADMIN": "ادمین",
    "GUEST": "مهمان",
    "STAFF": "پشتیبان",
}


def role_label(role, default="نامشخص"):
    return ROLE_LABELS.get(role or "", default)


def party_display_name(user, guest_name=""):
    """Readable name for a ticket party, including company/shop names."""
    if not user:
        return guest_name or "مهمان"
    customer = getattr(user, "customer_profile", None)
    company = clean_name(getattr(customer, "company_name", "")) if customer else ""
    if company:
        return company
    distributor = getattr(user, "distributor_profile", None)
    dist_name = clean_name(getattr(distributor, "full_name", "")) if distributor else ""
    if dist_name:
        return dist_name
    return display_name(user)


def party_label(user, guest_name=""):
    if not user:
        return f"{ROLE_LABELS['GUEST']}: {guest_name or 'مهمان'}"
    return f"{role_label(getattr(user, 'role', ''))}: {party_display_name(user)}"


def ticket_parties(ticket):
    """Return sender/recipient labels for a ticket.

    The real sender is ``created_by`` (the account that actually submitted the
    ticket), while ``user`` may be the customer the ticket was created for.
    """
    creator = ticket.created_by or ticket.user
    sender_role = getattr(creator, "role", "") or "GUEST"
    sender_name = party_display_name(creator, ticket.guest_name)
    sender_label = (
        f"{role_label(sender_role)}: {sender_name}"
        if creator or ticket.guest_name
        else "نامشخص"
    )
    recipient = ticket.recipient
    recipient_role = getattr(recipient, "role", "") or ""
    recipient_name = party_display_name(recipient) if recipient else ""
    recipient_label = party_label(recipient) if recipient else ""
    direction_label = (
        f"از {sender_label} به {recipient_label}"
        if recipient_label
        else f"از {sender_label}"
    )
    return {
        "sender_name": sender_name,
        "sender_role": sender_role,
        "sender_role_display": role_label(sender_role),
        "sender_label": sender_label,
        "recipient_name": recipient_name,
        "recipient_role": recipient_role,
        "recipient_role_display": role_label(recipient_role) if recipient else "",
        "recipient_label": recipient_label,
        "direction_label": direction_label,
    }


def message_sender_role(ticket, message):
    """Infer a readable role for a ticket message without changing the schema."""
    if not ticket:
        return "STAFF" if message.sender == TicketMessage.Sender.STAFF else message.sender

    if message.sender == TicketMessage.Sender.GUEST:
        return "GUEST"

    if message.sender == TicketMessage.Sender.STAFF:
        creator_role = getattr(ticket.created_by, "role", "")
        if creator_role in {"ADMIN", "SECRETARY", "DISTRIBUTOR"}:
            return creator_role
        recipient_role = getattr(ticket.recipient, "role", "")
        if recipient_role in {"ADMIN", "SECRETARY"}:
            return recipient_role
        return "STAFF"

    user_role = getattr(ticket.user, "role", "")
    creator_role = getattr(ticket.created_by, "role", "")
    recipient_role = getattr(ticket.recipient, "role", "")
    if user_role == "CUSTOMER":
        return "CUSTOMER"
    if creator_role in {"DISTRIBUTOR", "CUSTOMER"}:
        return creator_role
    if recipient_role in {"CUSTOMER", "DISTRIBUTOR"}:
        return recipient_role
    return user_role or "CUSTOMER"


class TicketAttachmentSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    url = serializers.SerializerMethodField()
    size = serializers.SerializerMethodField()

    class Meta:
        model = TicketAttachment
        fields = ['id', 'name', 'url', 'size', 'created_at']

    def get_name(self, obj):
        if obj.file:
            return os.path.basename(obj.file.name)
        return ''

    def get_url(self, obj):
        if obj.file:
            return obj.file.url
        return ''

    def get_size(self, obj):
        try:
            return obj.file.size or 0
        except Exception:
            return 0


class TicketMessageSerializer(serializers.ModelSerializer):
    attachments = TicketAttachmentSerializer(many=True, read_only=True)
    sender_role = serializers.SerializerMethodField()
    sender_role_display = serializers.SerializerMethodField()
    sender_label = serializers.SerializerMethodField()

    class Meta:
        model = TicketMessage
        fields = [
            'id', 'sender', 'sender_name', 'sender_role',
            'sender_role_display', 'sender_label', 'text',
            'attachments', 'created_at'
        ]

    def _ticket(self):
        parent = getattr(self, 'parent', None)
        while parent is not None:
            instance = getattr(parent, 'instance', None)
            if isinstance(instance, Ticket):
                return instance
            parent = getattr(parent, 'parent', None)
        return None

    def get_sender_role(self, obj):
        return message_sender_role(self._ticket(), obj)

    def get_sender_role_display(self, obj):
        return role_label(self.get_sender_role(obj))

    def get_sender_label(self, obj):
        name = obj.sender_name or party_display_name(
            (self._ticket().created_by or self._ticket().user)
            if self._ticket() else None
        )
        return f"{self.get_sender_role_display(obj)}: {name}"


class SupportAttachmentSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    url = serializers.SerializerMethodField()
    size = serializers.SerializerMethodField()

    class Meta:
        model = SupportAttachment
        fields = ["id", "name", "url", "size", "created_at"]

    def get_name(self, obj):
        return obj.name

    def get_url(self, obj):
        if not obj.file:
            return ""
        request = self.context.get("request")
        try:
            return request.build_absolute_uri(obj.file.url) if request else obj.file.url
        except Exception:
            return obj.file.url

    def get_size(self, obj):
        try:
            return obj.file.size or 0
        except Exception:
            return 0


class SupportMessageSerializer(serializers.ModelSerializer):
    attachments = SupportAttachmentSerializer(many=True, read_only=True)

    class Meta:
        model = SupportMessage
        fields = [
            "id", "sender", "sender_name", "text", "kind", "duration",
            "attachments", "created_at",
        ]


class SupportChatListSerializer(serializers.ModelSerializer):
    display_name = serializers.CharField(read_only=True)
    user_phone = serializers.CharField(read_only=True)
    subject_display = serializers.CharField(read_only=True)
    unread_count = serializers.IntegerField(source="unread_for_staff", read_only=True)
    last_message_at = serializers.DateTimeField(read_only=True)

    class Meta:
        model = SupportChat
        fields = [
            "id", "display_name", "user_phone", "guest_phone", "subject",
            "subject_display", "status", "unread_count", "last_message",
            "last_message_at", "created_at", "updated_at",
        ]


class SupportChatSerializer(SupportChatListSerializer):
    messages = SupportMessageSerializer(many=True, read_only=True)

    class Meta(SupportChatListSerializer.Meta):
        fields = SupportChatListSerializer.Meta.fields + ["messages"]


class ContactMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContactMessage
        fields = [
            "id", "full_name", "email", "phone", "subject", "message",
            "status", "is_read", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]


class TicketSerializer(serializers.ModelSerializer):
    user_name = serializers.SerializerMethodField()
    user_role = serializers.SerializerMethodField()
    user_phone = serializers.SerializerMethodField()
    user_company = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    created_by_role = serializers.SerializerMethodField()
    recipient_name = serializers.SerializerMethodField()
    recipient_role = serializers.SerializerMethodField()
    recipient_role_display = serializers.SerializerMethodField()
    sender_name = serializers.SerializerMethodField()
    sender_role = serializers.SerializerMethodField()
    sender_role_display = serializers.SerializerMethodField()
    sender_label = serializers.SerializerMethodField()
    recipient_label = serializers.SerializerMethodField()
    direction_label = serializers.SerializerMethodField()
    messages = TicketMessageSerializer(many=True, read_only=True)

    class Meta:
        model = Ticket
        fields = [
            'id', 'user', 'user_name', 'user_role', 'user_phone', 'user_company',
            'created_by', 'created_by_name', 'created_by_role',
            'recipient', 'recipient_name', 'recipient_role',
            'recipient_role_display', 'sender_name', 'sender_role',
            'sender_role_display', 'sender_label', 'recipient_label',
            'direction_label',
            'title', 'message', 'category', 'status',
            'admin_reply', 'admin_replied_at',
            'customer_reply', 'customer_replied_at',
            'messages',
            'created_at', 'updated_at'
        ]
        read_only_fields = [
            'user', 'user_name', 'user_role', 'user_phone', 'user_company',
            'created_by', 'created_by_name', 'created_by_role',
            'recipient', 'recipient_name', 'recipient_role',
            'recipient_role_display', 'sender_name', 'sender_role',
            'sender_role_display', 'sender_label', 'recipient_label',
            'direction_label',
            'status', 'admin_reply', 'admin_replied_at',
            'customer_reply', 'customer_replied_at',
            'messages',
            'created_at', 'updated_at'
        ]

    @staticmethod
    def _display_name(user):
        return party_display_name(user) if user else ''

    def _parties(self, obj):
        if not hasattr(obj, '_ticket_parties_cache'):
            obj._ticket_parties_cache = ticket_parties(obj)
        return obj._ticket_parties_cache

    def get_created_by_name(self, obj):
        return self._display_name(obj.created_by)

    def get_created_by_role(self, obj):
        return obj.created_by.role if obj.created_by else ''

    def get_recipient_name(self, obj):
        return self._display_name(obj.recipient)

    def get_recipient_role(self, obj):
        return obj.recipient.role if obj.recipient else ''

    def get_recipient_role_display(self, obj):
        return role_label(self._parties(obj)['recipient_role']) if obj.recipient else ''

    def get_sender_name(self, obj):
        return self._parties(obj)['sender_name']

    def get_sender_role(self, obj):
        return self._parties(obj)['sender_role']

    def get_sender_role_display(self, obj):
        return self._parties(obj)['sender_role_display']

    def get_sender_label(self, obj):
        return self._parties(obj)['sender_label']

    def get_recipient_label(self, obj):
        return self._parties(obj)['recipient_label']

    def get_direction_label(self, obj):
        return self._parties(obj)['direction_label']

    def get_user_name(self, obj):
        return party_display_name(obj.user, obj.guest_name)

    def get_user_role(self, obj):
        if obj.user:
            return obj.user.role
        return 'GUEST'

    def get_user_phone(self, obj):
        if obj.user:
            return obj.user.phone or ''
        return obj.guest_phone or ''

    def get_user_company(self, obj):
        if obj.user_id:
            customer = Customer.objects.filter(user_id=obj.user_id).first()
            if customer:
                return customer.company_name or ''
        return ''