r"""Ensure the secretary account exists in the local SQLite database.

Run from anywhere:
    .venv_new\Scripts\python.exe setup_monshi.py
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))
os.chdir(BACKEND)
os.environ["DB_ENGINE"] = "sqlite"
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django  # noqa: E402

django.setup()

from django.contrib.auth.hashers import check_password  # noqa: E402
from apps.accounts.models import User  # noqa: E402

USERNAME = "monshi"
PASSWORD = "Monshi@1405"
PHONE = "09120000000"

# Phone is unique; release it from any other account before assigning it.
collision = User.objects.filter(phone=PHONE).exclude(username=USERNAME).first()
if collision:
    collision.phone = "09120000099"
    collision.save(update_fields=["phone"])
    print("Phone released from:", collision.username)

user = User.objects.filter(username=USERNAME).first()
if user is None:
    user = User(username=USERNAME, phone=PHONE)
    print("Created secretary account")
else:
    print("Updating existing secretary account")

user.phone = PHONE
user.role = User.Role.SECRETARY
user.is_active = True
if not user.email:
    user.email = "monshi@zamani.local"
if not user.first_name or "?" in user.first_name:
    user.first_name = "منشی"
if "?" in (user.last_name or ""):
    user.last_name = ""

user.set_password(PASSWORD)
user.save()

saved = User.objects.get(username=USERNAME)
print("USER:", saved.username, "| role:", saved.role, "| active:", saved.is_active)
print("PASSWORD_VALID:", check_password(PASSWORD, saved.password))
