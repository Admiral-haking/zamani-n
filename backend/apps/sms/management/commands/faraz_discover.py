"""نمایش پترن‌ها و خطوط حساب فراز اس ام اس.

پس از قرار دادن FARAZSMS_API_KEY در backend/.env اجرا کنید:

    python manage.py faraz_discover
"""
import json

from django.core.management.base import BaseCommand

from apps.sms.services import SmsGatewayError, list_lines, list_patterns


class Command(BaseCommand):
    help = 'نمایش پترن‌ها و خطوط قابل استفاده فراز اس ام اس'

    def handle(self, *args, **options):
        for label, loader in (
            ('patterns', list_patterns),
            ('lines', list_lines),
        ):
            self.stdout.write(f'--- {label} ---')
            try:
                data = loader()
            except SmsGatewayError as exc:
                self.stderr.write(str(exc))
                continue
            self.stdout.write(json.dumps(data, ensure_ascii=False, indent=2))
