from rest_framework.routers import DefaultRouter

from .views import TicketViewSet, ContactMessageViewSet, SupportChatViewSet

router = DefaultRouter()

router.register(
    "",
    TicketViewSet,
    basename="tickets"
)

router.register(
    "contact-messages",
    ContactMessageViewSet,
    basename="contact-messages"
)

router.register(
    "support-chats",
    SupportChatViewSet,
    basename="support-chats"
)

urlpatterns = router.urls