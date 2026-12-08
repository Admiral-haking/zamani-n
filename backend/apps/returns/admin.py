from django.contrib import admin
from .models import ReturnRequest, ReturnRequestItem


class ReturnRequestItemInline(admin.TabularInline):
    model = ReturnRequestItem
    extra = 0
    fields = [
        'product', 'product_name', 'unit', 'quantity',
        'replacement_product', 'replacement_unit', 'replacement_quantity'
    ]
    readonly_fields = ['product_name']


@admin.register(ReturnRequest)
class ReturnRequestAdmin(admin.ModelAdmin):
    list_display = ['id', 'customer', 'order', 'reason', 'status', 'created_at']
    list_filter = ['status', 'reason', 'created_at']
    search_fields = ['customer__company_name', 'product_name', 'items__product_name', 'order__id']
    readonly_fields = ['created_at', 'updated_at', 'reviewed_at']
    inlines = [ReturnRequestItemInline]
    fieldsets = (
        ('اطلاعات درخواست', {
            'fields': ('customer', 'order', 'order_item', 'product_name', 'quantity')
        }),
        ('جزئیات درخواست', {
            'fields': ('reason', 'description', 'image')
        }),
        ('بررسی منشی', {
            'fields': ('status', 'review_note', 'reviewed_by', 'reviewed_at')
        }),
        ('تاریخ‌ها', {
            'fields': ('created_at', 'updated_at')
        }),
    )


@admin.register(ReturnRequestItem)
class ReturnRequestItemAdmin(admin.ModelAdmin):
    list_display = ['id', 'return_request', 'product_name', 'unit', 'quantity', 'replacement_product']
    list_filter = ['unit']
    search_fields = ['product_name', 'return_request__id']
