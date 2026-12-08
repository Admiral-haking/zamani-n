from rest_framework import serializers

import os

from apps.payments.models import Payment



class PaymentSerializer(serializers.ModelSerializer):


    customer_id = serializers.SerializerMethodField()
    receipt_name = serializers.SerializerMethodField()
    receipt_url = serializers.SerializerMethodField()
    receipts_info = serializers.SerializerMethodField()
    method_label = serializers.SerializerMethodField()


    class Meta:

        model = Payment


        fields = "__all__"


        read_only_fields = (

            "status",

            "finance_processed",

            "created_at",

        )


    def get_customer_id(self, obj):
        return obj.order.customer_id if obj.order_id else None

    def _absolute(self, file_field):
        if not file_field:
            return ""
        url = file_field.url
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url


    def get_receipt_name(self, obj):

        if not obj.receipt:

            return ""

        return os.path.basename(obj.receipt.name)


    def get_receipt_url(self, obj):
        return self._absolute(obj.receipt)


    def get_receipts_info(self, obj):
        result = []
        seen = set()
        for receipt in obj.receipts.all():
            url = self._absolute(receipt.file)
            if url and url not in seen:
                seen.add(url)
                result.append({
                    "id": receipt.id,
                    "url": url,
                    "name": receipt.original_name or os.path.basename(receipt.file.name),
                })
        legacy = self._absolute(obj.receipt)
        if legacy and legacy not in seen:
            result.append({
                "id": None,
                "url": legacy,
                "name": os.path.basename(obj.receipt.name),
            })
        return result


    def get_method_label(self, obj):
        return {
            "CASH": "نقدی",
            "CARD": "کارت به کارت",
            "ONLINE": "پرداخت آنلاین",
            "BALANCE": "مانده حساب",
            "CHECK": "چکی",
        }.get(obj.method, obj.method)



    def validate_amount(self, value):


        if value <= 0:

            raise serializers.ValidationError(

                "Amount must be greater than zero."

            )


        return value


    def validate_order(self, order):

        user = self.context["request"].user


        if (

            user.role == "CUSTOMER"

            and order.customer.user_id != user.id

        ):

            raise serializers.ValidationError(

                "شما فقط می‌توانید برای سفارش‌های خودتان پرداخت ثبت کنید."

            )


        return order