import re
import datetime
from rest_framework import serializers

from apps.common.names import clean_name, display_name
from apps.products.models import Product, ProductDiscount
from apps.products.utils import normalize_product_name, product_names_match
from apps.customers.models import Customer


def jalali_to_gregorian(jy, jm, jd):
    """تبدیل تاریخ شمسی به میلادی"""
    try:
        jy += 1595
        days = -355668 + (365 * jy) + ((jy // 33) * 8) + (((jy % 33) + 3) // 4) + jd
        if jm < 7:
            days += (jm - 1) * 31
        else:
            days += ((jm - 7) * 30) + 186
        gy = 400 * (days // 146097)
        days %= 146097
        if days > 36524:
            days -= 1
            gy += 100 * (days // 36524)
            days %= 36524
            if days >= 365:
                days += 1
        gy += 4 * (days // 1461)
        days %= 1461
        if days > 365:
            gy += (days - 1) // 365
            days = (days - 1) % 365
        gd = days + 1
        sal_a = [0, 31, 29 if ((gy % 4 == 0 and gy % 100 != 0) or (gy % 400 == 0)) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
        gm = 0
        while gm < 13 and gd > sal_a[gm]:
            gd -= sal_a[gm]
            gm += 1
        return datetime.date(gy, gm, gd)
    except Exception:
        return None


def gregorian_to_jalali(gy, gm, gd):
    """تبدیل تاریخ میلادی به رشته شمسی YYYY/MM/DD"""
    try:
        g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
        gy2 = gy - 1600 if gm > 2 else gy - 1601
        days = 365 * gy + ((gy + 3) // 4) - ((gy + 99) // 100) + ((gy + 399) // 400) - 80 + gd + g_d_m[gm - 1]
        jy = -1595 + (33 * (days // 12053))
        days %= 12053
        jy += 4 * (days // 1461)
        days %= 1461
        if days > 365:
            jy += (days - 1) // 365
            days = (days - 1) % 365
        if days < 186:
            jm = 1 + (days // 31)
            jd = 1 + (days % 31)
        else:
            jm = 7 + ((days - 186) // 30)
            jd = 1 + ((days - 186) % 30)
        return f"{jy:04d}/{jm:02d}/{jd:02d}"
    except Exception:
        return ""


def parse_date_flexible(val):
    """پارس تاریخ چه شمسی (1404/08/25) چه میلادی (2025-11-15)"""
    if not val:
        return None, ""
    s = str(val).strip().replace('-', '/')
    # تبدیل ارقام فارسی به انگلیسی
    fa_to_en = str.maketrans('۰۱۲۳۴۵۶۷۸۹', '0123456789')
    s = s.translate(fa_to_en)

    m = re.match(r'^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$', s)
    if not m:
        return None, s

    p1, p2, p3 = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if p1 < 1700:
        # تاریخ شمسی است
        g_date = jalali_to_gregorian(p1, p2, p3)
        shamsi_str = f"{p1:04d}/{p2:02d}/{p3:02d}"
        return g_date, shamsi_str
    else:
        # تاریخ میلادی است
        try:
            g_date = datetime.date(p1, p2, p3)
            shamsi_str = gregorian_to_jalali(p1, p2, p3)
            return g_date, shamsi_str
        except Exception:
            return None, s


def resolve_catalog_product(product_name):
    """یافتن محصول کاتالوگ با تطبیق دقیق یا نرمال‌شده نام.

    نام‌هایی که منشی با ارقام فارسی و علامت «٪» ثبت کرده است (مثل
    «همبرگر ۹۰٪ ۱۲۰ گرمی») با نام واقعی کاتالوگ
    («همبرگر 90 درصد 120 گرمی») یکی می‌شوند.
    """

    name = str(product_name or "").strip()
    if not name:
        return None

    exact = Product.objects.filter(name__iexact=name).first()
    if exact is not None:
        return exact

    for product in Product.objects.only("id", "name", "is_active").all():
        if product_names_match(name, product.name):
            return product
    return None


def reset_product_discount(product_name, exclude_id=None):
    """صفر کردن discount_percent محصول وقتی هیچ کد عمومی دیگری برای آن نیست."""

    product = resolve_catalog_product(product_name)
    if product is None:
        return

    others = ProductDiscount.objects.filter(
        discount_type="PRODUCT",
        customer__isnull=True,
    ).exclude(id=exclude_id)

    for other in others.only("id", "product_name"):
        if product_names_match(other.product_name, product.name):
            return

    Product.objects.filter(pk=product.pk).update(discount_percent=0)


class ProductDiscountSerializer(serializers.ModelSerializer):
    """سریالایزر کدهای تخفیف با پشتیبانی از کدملی مشتری و تاریخ شمسی"""

    customer_display = serializers.SerializerMethodField()

    def get_customer_display(self, obj):
        """نام مشتریِ صاحب کد، و «همگانی» برای کدهای عمومی."""
        if obj.customer_id:
            customer = obj.customer
            user = getattr(customer, "user", None)
            name = ""
            if user is not None:
                name = display_name(user, default="")
            return (
                name
                or clean_name(getattr(customer, "company_name", ""))
                or clean_name(obj.customer_name)
                or f"مشتری #{obj.customer_id}"
            )
        return obj.customer_name or obj.customer_national_id or "همگانی"

    class Meta:
        model = ProductDiscount
        fields = [
            "id",
            "customer",
            "customer_national_id",
            "customer_name",
            "customer_display",
            "discount_type",
            "product_name",
            "percent",
            "code",
            "start_date",
            "end_date",
            "start_date_shamsi",
            "end_date_shamsi",
            "is_used",
            "used_at",
            "created_by",
            "created_at",
        ]
        read_only_fields = ["created_by", "created_at", "is_used", "used_at"]

    def validate_percent(self, value):
        if value < 1 or value > 100:
            raise serializers.ValidationError(
                "درصد تخفیف باید بین ۱ تا ۱۰۰ باشد."
            )
        return value

    def validate_code(self, value):
        from apps.products.utils import normalize_digits

        val = str(value or "")
        # حذف نویسه‌های نامرئی/کنترلی که هنگام کپی وارد می‌شوند
        val = re.sub(r"[\u200b-\u200f\u202a-\u202e\ufeff\u00ad\u061c]", "", val)
        # ارقام فارسی/عربی هنگام ذخیره به لاتین تبدیل می‌شوند تا جستجوی
        # کد (چه با کیبورد فارسی چه لاتین) همیشه یکسان باشد
        val = normalize_digits(val).strip().upper()
        if not val:
            raise serializers.ValidationError("کد تخفیف الزامی است.")
        return val

    def to_internal_value(self, data):
        ret = super().to_internal_value(data)

        # پردازش تاریخ شروع شمسی/میلادی
        raw_start = data.get("start_date_shamsi") or data.get("start_date")
        if raw_start:
            g_d, sh_str = parse_date_flexible(raw_start)
            if g_d:
                ret["start_date"] = g_d
            if sh_str:
                ret["start_date_shamsi"] = sh_str

        # پردازش تاریخ پایان شمسی/میلادی
        raw_end = data.get("end_date_shamsi") or data.get("end_date")
        if raw_end:
            g_d, sh_str = parse_date_flexible(raw_end)
            if g_d:
                ret["end_date"] = g_d
            if sh_str:
                ret["end_date_shamsi"] = sh_str

        # پر کردن خودکار اطلاعات مشتری
        cust = ret.get("customer")
        nat_id = str(data.get("customer_national_id") or "").strip()
        cust_name = str(data.get("customer_name") or "").strip()

        if cust:
            ret["customer_national_id"] = cust.national_id or nat_id
            ret["customer_name"] = cust.full_name or cust.company_name or cust_name
        elif nat_id:
            found_cust = Customer.objects.filter(national_id=nat_id).first()
            if found_cust:
                ret["customer"] = found_cust
                ret["customer_national_id"] = nat_id
                ret["customer_name"] = found_cust.full_name or found_cust.company_name or cust_name
            else:
                ret["customer_national_id"] = nat_id
                if cust_name:
                    ret["customer_name"] = cust_name

        if not ret.get("customer_name") and cust_name:
            ret["customer_name"] = cust_name

        raw_disc_type = data.get("discount_type")
        if raw_disc_type is None:
            # در ویرایش جزئی، نوع فعلی حفظ می‌شود و به ALL تغییر نمی‌کند.
            disc_type = (
                self.instance.discount_type
                if self.instance is not None
                else "ALL"
            )
        else:
            disc_type = str(raw_disc_type).upper()
            if disc_type not in ("ALL", "PRODUCT"):
                raise serializers.ValidationError(
                    {"discount_type": "نوع تخفیف نامعتبر است."}
                )
            ret["discount_type"] = disc_type

        if disc_type == "ALL":
            if raw_disc_type is not None:
                ret["product_name"] = "همه محصولات"
        else:
            raw_product_name = str(
                ret.get("product_name") or data.get("product_name") or ""
            ).strip()
            if raw_product_name:
                resolved = resolve_catalog_product(raw_product_name)
                # نام دقیق کاتالوگ ذخیره می‌شود تا در زمان ثبت سفارش با
                # نام واقعی محصول تطبیق داده شود.
                ret["product_name"] = (
                    resolved.name if resolved is not None else raw_product_name
                )
            elif self.instance is None:
                ret["product_name"] = "محصول انتخابی"

        self._validate_distributor_ownership(ret)
        return ret

    def _validate_distributor_ownership(self, ret):
        """پخش‌کننده فقط برای مشتریان خودش می‌تواند کد تخفیف ثبت کند."""

        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or getattr(user, "role", None) != "DISTRIBUTOR":
            return

        customer = (
            ret.get("customer")
            if "customer" in ret
            else getattr(self.instance, "customer", None)
        )
        if not customer:
            raise serializers.ValidationError(
                {
                    "customer": (
                        "پخش‌کننده باید کد تخفیف را برای یکی از مشتریان "
                        "خودش ثبت کند."
                    )
                }
            )

        from apps.distributors.models import Distributor

        distributor = Distributor.objects.filter(user=user).first()
        if distributor is None or customer.distributor_id != distributor.id:
            raise serializers.ValidationError(
                {"customer": "این مشتری به پخش‌کننده شما تعلق ندارد."}
            )

    def create(self, validated_data):
        request = self.context.get("request")
        if request and hasattr(request, "user"):
            validated_data["created_by"] = request.user
        instance = super().create(validated_data)
        self._sync_product_discount(instance)
        return instance

    def update(self, instance, validated_data):
        previous_product_name = instance.product_name
        previous_discount_type = instance.discount_type
        previous_customer_id = instance.customer_id
        instance = super().update(instance, validated_data)
        product_changed = (
            previous_discount_type != instance.discount_type
            or normalize_product_name(previous_product_name)
            != normalize_product_name(instance.product_name)
            or previous_customer_id != instance.customer_id
        )
        if product_changed and previous_discount_type == "PRODUCT":
            reset_product_discount(previous_product_name, exclude_id=instance.id)
        self._sync_product_discount(instance)
        return instance

    def _sync_product_discount(self, instance):
        """اعمال تخفیف روی محصول اصلی فقط برای کد عمومیِ محصول خاص."""

        if instance.discount_type != "PRODUCT" or instance.customer:
            return

        product = resolve_catalog_product(instance.product_name)
        if product is None:
            return

        Product.objects.filter(pk=product.pk).update(
            discount_percent=instance.percent
        )
