from rest_framework.permissions import BasePermission


class CanManagePayment(BasePermission):
    """مدیریت کامل پرداختها (ایجاد، ویرایش، حذف) توسط ادمین/منشی/مشتری."""

    def has_permission(self, request, view):
        user = request.user

        if not user.is_authenticated:
            return False

        return user.role in [
            "ADMIN",
            "SECRETARY",
            "CUSTOMER",
        ]

    def has_object_permission(self, request, view, obj):
        user = request.user

        if user.role in ["ADMIN", "SECRETARY"] or user.is_superuser:
            return True

        # مشتری فقط به پرداختهای سفارشهای خودش دسترسی دارد
        return obj.order.customer.user_id == user.id


class CanListPayment(BasePermission):
    """خواندن لیست پرداختها؛ پخشکننده هم پرداختهای مشتریان خودش را میبیند."""

    def has_permission(self, request, view):
        user = request.user

        if not user.is_authenticated:
            return False

        if not user.is_active:
            return False

        return user.role in [
            "ADMIN",
            "SECRETARY",
            "CUSTOMER",
            "DISTRIBUTOR",
        ]

    def has_object_permission(self, request, view, obj):
        user = request.user

        if user.role in ["ADMIN", "SECRETARY"] or user.is_superuser:
            return True

        order = getattr(obj, "order", None)
        customer = getattr(order, "customer", None)
        if customer is None:
            return False

        if user.role == "DISTRIBUTOR":
            distributor = getattr(customer, "distributor", None)
            return bool(distributor and distributor.user_id == user.id)

        return customer.user_id == user.id
