from rest_framework import serializers
from apps.accounts.models import User
from apps.common.names import clean_name


class OwnerUserSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'username', 'first_name', 'last_name', 'full_name',
            'email', 'phone', 'national_code', 'role', 'is_active',
            'mobile_verified', 'email_verified', 'created_at', 'updated_at'
        ]
        read_only_fields = ['created_at', 'updated_at']

    def get_full_name(self, obj):
        return " ".join(
            part for part in (
                clean_name(obj.first_name),
                clean_name(obj.last_name),
            ) if part
        ) or clean_name(obj.username)


class UserRoleSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=User.Role.choices)

    def update(self, instance, validated_data):
        instance.role = validated_data['role']
        instance.save()
        return instance