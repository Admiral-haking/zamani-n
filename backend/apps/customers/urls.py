from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    CustomerViewSet,
    CustomerBackupViewSet,
    PublicRegistrationViewSet,
)

router = DefaultRouter()

router.register(
    "",
    CustomerViewSet,
    basename="customers"
)

router.register(
    "backup",
    CustomerBackupViewSet,
    basename="customer-backup"
)

router.register(
    "public-registrations",
    PublicRegistrationViewSet,
    basename="public-registrations"
)

urlpatterns = [
    path("", include(router.urls)),
]