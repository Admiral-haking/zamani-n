from django.db import models
from apps.accounts.models import User
from apps.common.names import display_name


class TicketMessage(models.Model):
    class Sender(models.TextChoices):
        CUSTOMER = "CUSTOMER", "مشتری"
        STAFF = "STAFF", "پرسنل"
        GUEST = "GUEST", "مهمان"

    ticket = models.ForeignKey(
        "Ticket",
        on_delete=models.CASCADE,
        related_name="messages",
    )
    sender = models.CharField(
        max_length=20,
        choices=Sender.choices,
        default=Sender.CUSTOMER,
    )
    sender_name = models.CharField(max_length=150, blank=True, default="")
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "tickets_messages"
        ordering = ["created_at"]

    def __str__(self):
        return f"Ticket#{self.ticket_id} - {self.sender}: {self.text[:50]}"


class TicketAttachment(models.Model):
    message = models.ForeignKey(
        TicketMessage,
        on_delete=models.CASCADE,
        related_name="attachments",
    )
    file = models.FileField(
        upload_to="ticket_messages/%Y/%m/",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "tickets_attachments"
        ordering = ["created_at"]

    def __str__(self):
        return f"TicketMessage#{self.message_id} - {self.file.name}"


class Ticket(models.Model):
    class Status(models.TextChoices):
        OPEN = "OPEN", "باز"
        ANSWERED = "ANSWERED", "پاسخ داده شده"
        CLOSED = "CLOSED", "بسته شده"

    class Category(models.TextChoices):
        GENERAL = "GENERAL", "عمومی"
        ORDER = "ORDER", "مشکل سفارش"
        PRODUCT = "PRODUCT", "سوال درباره محصول"
        DELIVERY = "DELIVERY", "مشکل ارسال"
        PAYMENT = "PAYMENT", "مشکل پرداخت"
        TECHNICAL = "TECHNICAL", "مشکل فنی"
        SUGGESTION = "SUGGESTION", "پیشنهاد"
        COMPLAINT = "COMPLAINT", "شکایت"
        ACCOUNT_REQUEST = "ACCOUNT_REQUEST", "درخواست ایجاد حساب"

    # برای تیکت‌های مهمان (درخواست حساب) خالی است
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="tickets",
        null=True,
        blank=True,
    )

    # سازنده واقعی تیکت (مثلاً پخش‌کننده‌ای که برای مشتریِ خودش تیکت می‌زند)
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name="tickets_created",
        null=True,
        blank=True,
    )

    # گیرنده تیکت (منشی یا مشتریِ زیرمجموعه)
    recipient = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name="tickets_received",
        null=True,
        blank=True,
    )

    guest_name = models.CharField(max_length=150, blank=True, default="")
    guest_phone = models.CharField(max_length=15, blank=True, default="")

    title = models.CharField(max_length=200)
    message = models.TextField()

    category = models.CharField(
        max_length=20,
        choices=Category.choices,
        default=Category.GENERAL
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN
    )

    admin_reply = models.TextField(blank=True, null=True)
    admin_replied_at = models.DateTimeField(blank=True, null=True)

    # پیام اضافه از طرف مشتری (چند چرخه پاسخ بین مشتری و منشی)
    customer_reply = models.TextField(blank=True, null=True)
    customer_replied_at = models.DateTimeField(blank=True, null=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "tickets"
        ordering = ["-created_at"]

    def __str__(self):
        owner = self.user.username if self.user else (self.guest_name or "مهمان")
        return f"{self.title} - {owner}"

    def mark_as_answered(self, reply_message):
        self.admin_reply = reply_message
        self.admin_replied_at = models.DateTimeField(auto_now=True)
        self.status = self.Status.ANSWERED
        self.save()


class SupportChat(models.Model):
    """گفتگوی زنده پشتیبانی (برای مهمان یا مشتری واردشده)."""

    class Status(models.TextChoices):
        OPEN = "OPEN", "باز"
        CLOSED = "CLOSED", "بسته شده"

    class Subject(models.TextChoices):
        GENERAL = "general", "موضوع عمومی"
        ORDER = "order", "مشکل سفارش"
        PRODUCT = "product", "سوال درباره محصول"
        DELIVERY = "delivery", "مشکل ارسال"
        PAYMENT = "payment", "مشکل پرداخت"
        TECHNICAL = "technical", "مشکل فنی"
        SUGGESTION = "suggestion", "پیشنهاد"
        COMPLAINT = "complaint", "شکایت"

    user = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="support_chats",
    )
    guest_key = models.CharField(max_length=100, db_index=True, blank=True, default="")
    guest_name = models.CharField(max_length=150, blank=True, default="")
    guest_phone = models.CharField(max_length=20, blank=True, default="")

    subject = models.CharField(
        max_length=20,
        choices=Subject.choices,
        default=Subject.GENERAL,
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN,
    )

    unread_for_staff = models.PositiveIntegerField(default=0)
    unread_for_user = models.PositiveIntegerField(default=0)

    last_message = models.TextField(blank=True, default="")
    last_message_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "support_chats"
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=["status"]),
            models.Index(fields=["guest_key"]),
        ]

    @property
    def display_name(self):
        if self.user_id:
            return display_name(self.user, default="کاربر")
        return self.guest_name or "مهمان"

    @property
    def user_phone(self):
        if self.user_id:
            return self.user.phone or ""
        return ""

    @property
    def subject_display(self):
        return self.get_subject_display()

    def __str__(self):
        return f"Chat#{self.id} - {self.display_name}"


class SupportMessage(models.Model):
    class Sender(models.TextChoices):
        CUSTOMER = "CUSTOMER", "مشتری"
        STAFF = "STAFF", "پشتیبان"

    class Kind(models.TextChoices):
        TEXT = "TEXT", "متن"
        IMAGE = "IMAGE", "تصویر"
        VOICE = "VOICE", "ویس"
        FILE = "FILE", "فایل"

    chat = models.ForeignKey(
        SupportChat,
        on_delete=models.CASCADE,
        related_name="messages",
    )
    sender = models.CharField(
        max_length=20,
        choices=Sender.choices,
        default=Sender.CUSTOMER,
    )
    sender_name = models.CharField(max_length=150, blank=True, default="")
    text = models.TextField(blank=True, default="")
    kind = models.CharField(
        max_length=20,
        choices=Kind.choices,
        default=Kind.TEXT,
    )
    duration = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "support_messages"
        ordering = ["created_at"]

    def __str__(self):
        return f"Message#{self.id} - {self.sender}"


class SupportAttachment(models.Model):
    message = models.ForeignKey(
        SupportMessage,
        on_delete=models.CASCADE,
        related_name="attachments",
    )
    file = models.FileField(upload_to="support_chats/%Y/%m/")
    original_name = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "support_attachments"
        ordering = ["created_at"]

    @property
    def name(self):
        import os
        return self.original_name or os.path.basename(self.file.name)

    def __str__(self):
        return self.name


class ContactMessage(models.Model):
    """پیام‌های فرم «تماس با ما» در سایت اصلی."""

    class Subject(models.TextChoices):
        ORDER = "order", "سفارش محصول"
        SUPPORT = "support", "پشتیبانی"
        COMPLAINT = "complaint", "شکایت"
        SUGGESTION = "suggestion", "پیشنهاد"
        OTHER = "other", "سایر"

    class Status(models.TextChoices):
        NEW = "new", "جدید"
        READ = "read", "خوانده‌شده"
        ANSWERED = "answered", "پاسخ داده‌شده"
        ARCHIVED = "archived", "بایگانی"

    full_name = models.CharField(max_length=150)
    email = models.EmailField()
    phone = models.CharField(max_length=20, blank=True, default="")
    subject = models.CharField(
        max_length=20,
        choices=Subject.choices,
        default=Subject.OTHER,
    )
    message = models.TextField()
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.NEW,
    )
    is_read = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "contact_messages"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status"]),
            models.Index(fields=["is_read"]),
        ]

    def __str__(self):
        return f"{self.full_name} - {self.get_subject_display()}"