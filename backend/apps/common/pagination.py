from rest_framework.pagination import PageNumberPagination


class ClientPageSizePagination(PageNumberPagination):
    """صفحهبندی با قابلیت تعیین تعداد آیتمها توسط کلاینت (حداکثر ۱۰۰)."""

    page_size_query_param = 'page_size'
    max_page_size = 100
