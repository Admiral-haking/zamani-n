import json

from rest_framework import serializers
from apps.common.names import clean_name, display_name
from .models import ReturnRequest, ReturnRequestItem


class ReturnRequestItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(
        source='product.name',
        read_only=True
    )
    replacement_product_name = serializers.CharField(
        source='replacement_product.name',
        read_only=True
    )

    class Meta:
        model = ReturnRequestItem
        fields = [
            'id',
            'product',
            'product_name',
            'unit',
            'quantity',
            'replacement_product',
            'replacement_product_name',
            'replacement_unit',
            'replacement_quantity',
        ]
        read_only_fields = [
            'id',
            'product_name',
            'replacement_product_name',
        ]

    def validate_quantity(self, value):
        if value <= 0:
            raise serializers.ValidationError('تعداد مرجوعی باید بیشتر از صفر باشد')
        return value

    def validate(self, data):
        product = data.get('product')
        if product is None and self.instance is None:
            raise serializers.ValidationError('انتخاب محصول برای هر ردیف مرجوعی الزامی است')
        unit = data.get('unit') or 'package'
        if unit not in ('package', 'carton'):
            raise serializers.ValidationError('واحد مرجوعی نامعتبر است')
        r_unit = data.get('replacement_unit') or 'package'
        if r_unit not in ('package', 'carton'):
            raise serializers.ValidationError('واحد کالای جایگزین نامعتبر است')
        return data


class ReturnRequestSerializer(serializers.ModelSerializer):
    customer_name = serializers.SerializerMethodField()

    def get_customer_name(self, obj):
        user = getattr(obj.customer, 'user', None)
        full_name = display_name(user, default='') if user is not None else ''
        return (
            full_name
            or clean_name(obj.customer.company_name)
            or clean_name(obj.customer.phone)
        )

    order_number = serializers.CharField(
        source='order.id',
        read_only=True
    )
    items = ReturnRequestItemSerializer(many=True, required=False)

    class Meta:
        model = ReturnRequest
        fields = [
            'id',
            'customer',
            'customer_name',
            'order',
            'order_number',
            'order_item',
            'product_name',
            'quantity',
            'reason',
            'description',
            'status',
            'image',
            'review_note',
            'reviewed_at',
            'items',
            'created_at',
            'updated_at'
        ]
        read_only_fields = [
            'customer',
            'status',
            'reviewed_at',
            'created_at',
            'updated_at'
        ]

    # فیلدهای قدیمی (یک محصول در هر درخواست) فقط خواندنی هستند
    product_name = serializers.CharField(read_only=True)
    quantity = serializers.IntegerField(read_only=True)
    order_item = serializers.IntegerField(read_only=True, required=False)

    def to_internal_value(self, data):
        # FormData/json تفاوتی ایجاد نکند: لیست اقلام در آپلود عکس به صورت
        # رشته JSON ارسال میشود و باید قبل از اعتبارسنجی تبدیل شود.
        if hasattr(data, 'get'):
            raw_items = data.get('items')
            if isinstance(raw_items, str) and raw_items.strip():
                try:
                    parsed_items = json.loads(raw_items)
                except (TypeError, ValueError):
                    raise serializers.ValidationError(
                        {'items': 'فرمت اقلام مرجوعی نامعتبر است.'}
                    )
                # ListSerializer در ورودی HTML به دنبال کلیدهای items[0]... میگردد،
                # بنابراین داده را به دیکشنری معمولی تبدیل میکنیم تا رشته JSON
                # اقلام به درستی خوانده شود.
                data = dict(data.items())
                data['items'] = parsed_items
        return super().to_internal_value(data)

    def validate(self, data):
        request = self.context.get('request')
        user = getattr(request, 'user', None)

        # در زمان ایجاد، اقلام مرجوعی الزامی است
        if self.instance is None:
            items = data.get('items') or []
            if not items:
                raise serializers.ValidationError(
                    'حداقل یک ردیف مرجوعی (واحد، محصول، تعداد) لازم است'
                )
            order = data.get('order')
            if order is None:
                raise serializers.ValidationError('انتخاب فاکتور الزامی است')

            # مشتری فقط می‌تواند برای فاکتور خودش مرجوعی ثبت کند
            if user is not None and getattr(user, 'role', '') == 'CUSTOMER':
                profile = getattr(user, 'customer_profile', None)
                if profile is not None and order.customer_id != profile.id:
                    raise serializers.ValidationError(
                        'این فاکتور متعلق به شما نیست'
                    )
        return data

    def create(self, validated_data):
        items_data = validated_data.pop('items', [])
        return_request = ReturnRequest.objects.create(**validated_data)

        from apps.products.models import Product

        for item_data in items_data:
            product = item_data.get('product')
            ReturnRequestItem.objects.create(
                return_request=return_request,
                product=product,
                product_name=(product.name if product else ''),
                unit=item_data.get('unit') or 'package',
                quantity=item_data.get('quantity') or 1,
            )

        return return_request

    def update(self, instance, validated_data):
        # ویرایش اقلام از این مسیر پشتیبانی نمی‌شود؛ فقط فیلدهای اصلی به‌روز می‌شوند
        validated_data.pop('items', None)
        return super().update(instance, validated_data)
