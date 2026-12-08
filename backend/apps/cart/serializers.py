from rest_framework import serializers

from apps.pricing.services import has_customer_price

from .models import Cart



class CartSerializer(serializers.ModelSerializer):


    product_name = serializers.CharField(

        source="product.name",

        read_only=True

    )


    customer_name = serializers.CharField(

        source="customer.company_name",

        read_only=True

    )


    unit_label = serializers.SerializerMethodField()



    class Meta:


        model = Cart


        fields = [

            "id",

            "customer",

            "customer_name",

            "product",

            "product_name",

            "quantity",

            "unit",

            "unit_label",

            "created_at",

        ]


        read_only_fields = [

            "customer",

            "created_at",

        ]



    def get_unit_label(self, obj):

        return "کارتن" if obj.unit == "carton" else "بسته"



    def validate_quantity(self, value):


        if value <= 0:

            raise serializers.ValidationError(

                "Quantity must be greater than zero."

            )


        return value



    def validate_product(self, product):


        if not product.is_active:

            raise serializers.ValidationError(

                "Product is inactive."

            )

        request = self.context.get('request')

        user = getattr(request, 'user', None)

        if user and getattr(user, 'role', '') == 'CUSTOMER' and hasattr(user, 'customer_profile'):

            if not has_customer_price(user.customer_profile, product):

                raise serializers.ValidationError(

                    "ناموجود"

                )


        return product