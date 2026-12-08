import os
import shutil
import sys
import tempfile
import time
import json
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ.setdefault("DB_ENGINE", "sqlite")

import django

django.setup()

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import transaction
from django.test import override_settings
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.customers.models import Customer
from apps.distributors.models import Distributor
from apps.finance.models import Check
from apps.inventory.models import Inventory
from apps.orders.models import Order
from apps.payments.models import Payment
from apps.pricing.models import ProductPrice
from apps.products.models import Product

if "testserver" not in settings.ALLOWED_HOSTS:
    settings.ALLOWED_HOSTS.append("testserver")

suffix = str(int(time.time() * 1000))[-7:]
failures = []
passes = []


def check(name, condition, detail=""):
    if condition:
        passes.append(name)
        print(f"PASS  {name}")
    else:
        failures.append((name, detail))
        print(f"FAIL  {name}  {detail}")


def data_of(response):
    return getattr(response, "data", None)


def list_items(response):
    data = getattr(response, "data", None)
    if isinstance(data, dict):
        return data.get("results") or []
    return data or []


def call(client, method, path, data=None, expected=None, name=None, files=None):
    kwargs = {}
    if method in ("get", "delete"):
        response = getattr(client, method)(path)
    elif files is not None:
        kwargs["format"] = "multipart"
        payload = {}
        for key, value in (data or {}).items():
            if isinstance(value, (list, dict)):
                payload[key] = json.dumps(value)
            elif value is not None:
                payload[key] = value
        payload.update(files)
        response = getattr(client, method)(path, payload, **kwargs)
    else:
        kwargs["format"] = "json"
        response = getattr(client, method)(path, data, **kwargs)
    if expected is not None:
        check(
            name or f"{method.upper()} {path}",
            response.status_code == expected,
            f"status={response.status_code} data={data_of(response)}",
        )
    return response


def login(identifier, password, expected=200):
    client = APIClient()
    client.raise_request_exception = False
    response = client.post(
        "/api/accounts/login/",
        {"username": identifier, "password": password},
        format="json",
    )
    check(
        f"login {identifier}",
        response.status_code == expected,
        f"status={response.status_code} data={data_of(response)}",
    )
    if response.status_code == 200:
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
    return client


def receipt(name="receipt.jpg"):
    return SimpleUploadedFile(name, b"fake-receipt-bytes", content_type="image/jpeg")


def make_order_payload(product_id, quantity, method, customer_id=None, price=None, **extra):
    data = {
        "items": [{"product": product_id, "quantity": quantity, "unit": "package"}],
        "payment_method": method,
    }
    if customer_id is not None:
        data["customer"] = customer_id
    if price is not None:
        data["items"][0]["price"] = price
    data.update(extra)
    return data


def create_distributor(secretary, username, phone, password="Dist@1404", name="Flow Dist"):
    return call(
        secretary,
        "post",
        "/api/distributors/",
        {
            "username": username,
            "password": password,
            "full_name": name,
            "city": "Tehran",
            "phone": phone,
        },
        expected=201,
        name=f"secretary creates distributor {username}",
    )


def create_customer(distributor_client, username, phone, price_list=None, password="Cust@1404", first_name="Flow Customer"):
    payload = {
        "username": username,
        "password": password,
        "first_name": first_name,
        "phone": phone,
        "company_name": f"Shop {username}",
        "price_list": price_list or {},
        "discount_list": {},
    }
    return call(
        distributor_client,
        "post",
        "/api/distributors/customers/",
        payload,
        expected=201,
        name=f"distributor creates customer {username}",
    )


def balance(customer_id):
    return int(Customer.objects.get(pk=customer_id).account_balance or 0)


def inventory_qty(product_id):
    return Inventory.objects.get(product_id=product_id).quantity


def product_price(customer_id, product_id):
    return ProductPrice.objects.filter(customer_id=customer_id, product_id=product_id).first()


tmp_media = tempfile.mkdtemp(prefix="flow_media_")
try:
    with override_settings(MEDIA_ROOT=tmp_media):
        with transaction.atomic():
            try:
                # ------------------------------------------------------------
                # Base data
                # ------------------------------------------------------------
                product_one = Product.objects.create(
                    code=f"F{suffix}P1",
                    name=f"Flow Product One {suffix}",
                    weight=100,
                    meat_percent=90,
                    base_price=1_000_000,
                    pack_per_carton=1,
                )
                product_two = Product.objects.create(
                    code=f"F{suffix}P2",
                    name=f"Flow Product Two {suffix}",
                    weight=100,
                    meat_percent=80,
                    base_price=700_000,
                    pack_per_carton=1,
                )
                Inventory.objects.update_or_create(product=product_one, defaults={"quantity": 1000})
                Inventory.objects.update_or_create(product=product_two, defaults={"quantity": 1000})

                admin = User.objects.create_user(
                    username=f"flow_admin_{suffix}",
                    password="Admin@1404",
                    phone=f"0911{suffix}",
                    role=User.Role.ADMIN,
                    is_staff=True,
                    is_superuser=True,
                )
                admin_client = login(admin.username, "Admin@1404")
                secretary = login("monshi", "Monshi@1405")

                # ------------------------------------------------------------
                # Distributor creation / validation / isolation
                # ------------------------------------------------------------
                dist_a_username = f"flow_dist_a_{suffix}"
                dist_b_username = f"flow_dist_b_{suffix}"
                dist_a_phone = f"0912{suffix}"
                dist_b_phone = f"0913{suffix}"
                response_a = create_distributor(secretary, dist_a_username, dist_a_phone, name="Flow Dist A")
                dist_a_id = response_a.data["id"]
                response_b = create_distributor(secretary, dist_b_username, dist_b_phone, name="Flow Dist B")
                dist_b_id = response_b.data["id"]
                check(
                    "distributor A profile linked to user",
                    Distributor.objects.filter(pk=dist_a_id, user__username=dist_a_username).exists(),
                )

                call(
                    secretary,
                    "post",
                    "/api/distributors/",
                    {
                        "username": dist_a_username,
                        "password": "Other@1404",
                        "full_name": "Duplicate",
                        "city": "Tehran",
                        "phone": f"0914{suffix}",
                    },
                    expected=400,
                    name="duplicate distributor username rejected",
                )
                call(
                    secretary,
                    "post",
                    "/api/distributors/",
                    {
                        "username": f"flow_dup_phone_{suffix}",
                        "password": "Other@1404",
                        "full_name": "Duplicate",
                        "city": "Tehran",
                        "phone": dist_a_phone,
                    },
                    expected=400,
                    name="duplicate distributor phone rejected",
                )
                call(
                    secretary,
                    "post",
                    "/api/distributors/",
                    {
                        "username": f"flow_no_phone_{suffix}",
                        "password": "Other@1404",
                        "full_name": "No Phone",
                        "city": "Tehran",
                    },
                    expected=400,
                    name="distributor without phone rejected",
                )
                call(
                    secretary,
                    "post",
                    "/api/distributors/",
                    {
                        "username": f"flow_short_{suffix}",
                        "password": "short12",
                        "full_name": "Short Pass",
                        "city": "Tehran",
                        "phone": f"0915{suffix}",
                    },
                    expected=400,
                    name="distributor short password rejected",
                )

                dist_a = login(dist_a_username, "Dist@1404")
                dist_b = login(dist_b_username, "Dist@1404")

                call(
                    dist_a,
                    "post",
                    "/api/distributors/",
                    {
                        "username": f"flow_peer_{suffix}",
                        "password": "Peer@1404",
                        "full_name": "Peer",
                        "city": "Tehran",
                        "phone": f"0916{suffix}",
                    },
                    expected=403,
                    name="distributor cannot create another distributor",
                )

                unauth = APIClient()
                unauth.raise_request_exception = False
                call(
                    unauth,
                    "post",
                    "/api/distributors/",
                    {
                        "username": f"flow_unauth_{suffix}",
                        "password": "Unauth@1404",
                        "full_name": "Unauth",
                        "city": "Tehran",
                        "phone": f"0917{suffix}",
                    },
                    expected=401,
                    name="unauthenticated distributor creation blocked",
                )

                # Secretary can create a distributor customer only with distributor_id
                secretary_customer = call(
                    secretary,
                    "post",
                    "/api/distributors/customers/",
                    {
                        "username": f"flow_sec_cust_{suffix}",
                        "password": "Cust@1404",
                        "first_name": "Secretary Customer",
                        "phone": f"0918{suffix}",
                        "price_list": {str(product_one.id): 1_200_000},
                        "discount_list": {},
                        "distributor_id": dist_a_id,
                    },
                    expected=201,
                    name="secretary creates customer with distributor_id",
                )
                secretary_customer_id = secretary_customer.data["id"]
                call(
                    secretary,
                    "post",
                    "/api/distributors/customers/",
                    {
                        "username": f"flow_sec_cust_no_dist_{suffix}",
                        "password": "Cust@1404",
                        "first_name": "No Distributor",
                        "phone": f"0919{suffix}",
                    },
                    expected=403,
                    name="secretary customer without distributor_id gets clean 403",
                )
                call(
                    secretary,
                    "post",
                    "/api/distributors/customers/",
                    {
                        "username": f"flow_sec_cust_bad_dist_{suffix}",
                        "password": "Cust@1404",
                        "first_name": "Bad Distributor",
                        "phone": f"0901{suffix}",
                        "distributor_id": 99999999,
                    },
                    expected=403,
                    name="secretary customer with invalid distributor_id gets clean 403",
                )
                secretary_list = call(secretary, "get", "/api/distributors/customers/", expected=200)
                check(
                    "secretary cannot list distributor customers",
                    not any(int(item["id"]) == secretary_customer_id for item in list_items(secretary_list)),
                    f"data={secretary_list.data}",
                )
                admin_list = call(admin_client, "get", "/api/distributors/customers/", expected=200)
                check(
                    "admin can list distributor customers",
                    any(int(item["id"]) == secretary_customer_id for item in list_items(admin_list)),
                )
                call(
                    secretary,
                    "get",
                    f"/api/distributors/customers/{secretary_customer_id}/",
                    expected=404,
                    name="secretary cannot retrieve distributor customer by id",
                )

                # ------------------------------------------------------------
                # Distributor customers
                # ------------------------------------------------------------
                main_price = {str(product_one.id): 1_200_000}
                c1 = create_customer(dist_a, f"flow_c1_{suffix}", f"0921{suffix}", main_price).data
                c2 = create_customer(dist_a, f"flow_c2_{suffix}", f"0922{suffix}", main_price).data
                c3 = create_customer(dist_a, f"flow_c3_{suffix}", f"0923{suffix}", main_price).data
                c4 = create_customer(dist_a, f"flow_c4_{suffix}", f"0924{suffix}", main_price).data
                c5 = create_customer(dist_a, f"flow_c5_{suffix}", f"0925{suffix}", main_price).data
                c6 = create_customer(dist_a, f"flow_c6_{suffix}", f"0926{suffix}", main_price).data
                c_b1 = create_customer(dist_b, f"flow_cb1_{suffix}", f"0927{suffix}", main_price).data

                check("customer C1 linked to distributor A", Customer.objects.filter(pk=c1["id"], distributor_id=dist_a_id).exists())
                check("customer C1 linked to CUSTOMER user", Customer.objects.filter(pk=c1["id"], user__role=User.Role.CUSTOMER).exists())
                check("customer C1 price synced to ProductPrice", product_price(c1["id"], product_one.id) is not None)

                call(
                    dist_a,
                    "post",
                    "/api/distributors/customers/",
                    {
                        "username": f"flow_nopass_{suffix}",
                        "first_name": "No Password",
                        "phone": f"0928{suffix}",
                    },
                    expected=400,
                    name="customer missing password returns 400 (not 500)",
                )
                call(
                    dist_a,
                    "post",
                    "/api/distributors/customers/",
                    {
                        "username": f"flow_blankpass_{suffix}",
                        "password": "",
                        "first_name": "Blank Password",
                        "phone": f"0929{suffix}",
                    },
                    expected=400,
                    name="customer blank password rejected",
                )
                call(
                    dist_a,
                    "post",
                    "/api/distributors/customers/",
                    {
                        "username": f"flow_c1_{suffix}",
                        "password": "Cust@1404",
                        "first_name": "Duplicate",
                        "phone": f"0930{suffix}",
                    },
                    expected=400,
                    name="duplicate customer username rejected",
                )
                call(
                    dist_a,
                    "post",
                    "/api/distributors/customers/",
                    {
                        "username": f"flow_dupphone_{suffix}",
                        "password": "Cust@1404",
                        "first_name": "Duplicate Phone",
                        "phone": f"0921{suffix}",
                    },
                    expected=400,
                    name="duplicate customer phone rejected",
                )
                call(
                    dist_a,
                    "post",
                    "/api/distributors/customers/",
                    {
                        "username": f"flow_nophone_{suffix}",
                        "password": "Cust@1404",
                        "first_name": "No Phone",
                    },
                    expected=400,
                    name="customer without phone rejected",
                )
                foreign = call(
                    dist_a,
                    "post",
                    "/api/distributors/customers/",
                    {
                        "username": f"flow_foreign_{suffix}",
                        "password": "Cust@1404",
                        "first_name": "Foreign Attempt",
                        "phone": f"0931{suffix}",
                        "price_list": main_price,
                        "distributor_id": dist_b_id,
                    },
                    expected=201,
                    name="distributor cannot assign customer to another distributor (forced own)",
                )
                check(
                    "foreign distributor_id was ignored",
                    Customer.objects.filter(pk=foreign.data["id"], distributor_id=dist_a_id).exists(),
                )

                a_customers = call(dist_a, "get", "/api/distributors/customers/?page_size=200", expected=200)
                b_customers = call(dist_b, "get", "/api/distributors/customers/?page_size=200", expected=200)
                check("distributor A sees own customers", any(int(x["id"]) == c1["id"] for x in list_items(a_customers)))
                check("distributor B cannot see A customers", not any(int(x["id"]) == c1["id"] for x in list_items(b_customers)))

                # Customer login and permissions
                c1_client = login(f"flow_c1_{suffix}", "Cust@1404")
                login(f"0921{suffix}", "Cust@1404")
                wrong = APIClient()
                wrong.raise_request_exception = False
                call(
                    wrong,
                    "post",
                    "/api/accounts/login/",
                    {"username": f"flow_c1_{suffix}", "password": "Wrong@1404"},
                    expected=400,
                    name="customer wrong password rejected",
                )
                call(
                    c1_client,
                    "post",
                    "/api/distributors/",
                    {
                        "username": f"flow_cust_dist_{suffix}",
                        "password": "Cust@1404",
                        "full_name": "Customer Attempt",
                        "city": "Tehran",
                        "phone": f"0932{suffix}",
                    },
                    expected=403,
                    name="customer cannot create distributor",
                )

                products = call(c1_client, "get", "/api/products/products/", expected=200)
                product_map = {int(p["id"]): p for p in list_items(products)}
                check(
                    "P1 is price-available for C1",
                    product_map.get(product_one.id, {}).get("price_available") is True,
                    f"P1={product_map.get(product_one.id)}",
                )
                check(
                    "P2 is not price-available for C1",
                    product_map.get(product_two.id, {}).get("price_available") is False,
                    f"P2={product_map.get(product_two.id)}",
                )
                call(
                    c1_client,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_two.id, 1, "CASH"),
                    expected=400,
                    name="customer cannot order product with no customer price",
                    files={"receipts": receipt()},
                )
                call(
                    dist_a,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_one.id, 1, "CASH", customer_id=c1["id"], price=0),
                    expected=400,
                    name="manual sale with zero price rejected",
                )
                call(
                    dist_a,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_one.id, 1, "CASH", customer_id=c_b1["id"], price=1_200_000),
                    expected=400,
                    name="distributor cannot sell to another distributor customer",
                )

                # ------------------------------------------------------------
                # C1: CASH full with receipt
                # ------------------------------------------------------------
                inv_before = inventory_qty(product_one.id)
                order_count_before = Order.objects.count()
                cash_resp = call(
                    c1_client,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_one.id, 2, "CASH"),
                    expected=201,
                    name="C1 CASH order created",
                    files={"receipts": receipt()},
                )
                cash_order_id = cash_resp.data["id"]
                cash_order = Order.objects.get(pk=cash_order_id)
                cash_total = int(cash_order.total_price)
                check("CASH total is server price + shipping", cash_total == 2_530_000, f"total={cash_total}")
                check("CASH order waits for approval", cash_order.status == "AWAITING_APPROVAL", cash_order.status)
                check("CASH debt not recorded before approval", cash_order.debt_recorded is False)
                check("CASH balance unchanged before approval", balance(c1["id"]) == 0)
                check("CASH inventory unchanged before approval", inventory_qty(product_one.id) == inv_before)
                call(
                    secretary,
                    "get",
                    f"/api/orders/{cash_order_id}/",
                    expected=404,
                    name="secretary cannot access distributor customer order",
                )
                call(
                    dist_b,
                    "get",
                    f"/api/orders/{cash_order_id}/",
                    expected=404,
                    name="other distributor cannot access order",
                )
                call(
                    c1_client,
                    "post",
                    f"/api/orders/{cash_order_id}/approve_invoice/",
                    {},
                    expected=403,
                    name="customer cannot approve own invoice",
                )
                call(
                    dist_a,
                    "post",
                    f"/api/orders/{cash_order_id}/approve_invoice/",
                    {},
                    expected=200,
                    name="distributor approves C1 CASH invoice",
                )
                cash_order.refresh_from_db()
                check("CASH order confirmed", cash_order.status == "CONFIRMED", cash_order.status)
                check("CASH debt recorded", cash_order.debt_recorded is True)
                check("CASH fully paid balance is zero", balance(c1["id"]) == 0, f"balance={balance(c1['id'])}")
                check("CASH inventory deducted on approval", inventory_qty(product_one.id) == inv_before - 2)
                cash_payment = cash_order.payments.order_by("-id").first()
                check("CASH payment success", cash_payment and cash_payment.status == Payment.Status.SUCCESS)
                check("CASH payment finance processed", cash_payment and cash_payment.finance_processed is True)
                call(
                    dist_a,
                    "post",
                    f"/api/orders/{cash_order_id}/approve_invoice/",
                    {},
                    expected=400,
                    name="double invoice approval rejected",
                )
                check("C1 order count increased by one", Order.objects.count() == order_count_before + 1)
                check("P1 ProductPrice value synced", int(product_price(c1["id"], product_one.id).price) == 1_200_000)

                # ------------------------------------------------------------
                # C2: CARD partial (>3M) then settle remainder
                # ------------------------------------------------------------
                c2_client = login(f"flow_c2_{suffix}", "Cust@1404")
                card_resp = call(
                    c2_client,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(
                        product_one.id,
                        3,
                        "CARD",
                        current_payment_amount=1_000_000,
                    ),
                    expected=201,
                    name="C2 partial CARD order created",
                    files={"receipts": receipt()},
                )
                card_order = Order.objects.get(pk=card_resp.data["id"])
                check("CARD partial total", int(card_order.total_price) == 3_600_000, card_order.total_price)
                check("CARD partial waits for approval", card_order.status == "AWAITING_APPROVAL")
                check("CARD partial balance unchanged before approval", balance(c2["id"]) == 0)
                card_pending = card_order.payments.order_by("-id").first()
                check("CARD partial payment pending", card_pending and card_pending.status == Payment.Status.PENDING)
                call(
                    dist_a,
                    "post",
                    f"/api/orders/{card_order.id}/approve_invoice/",
                    {},
                    expected=200,
                    name="distributor approves C2 partial CARD invoice",
                )
                card_order.refresh_from_db()
                card_pending.refresh_from_db()
                check("CARD partial debt recorded", card_order.debt_recorded is True)
                check("CARD partial remaining balance", balance(c2["id"]) == 2_600_000, f"balance={balance(c2['id'])}")
                check("CARD partial payment success", card_pending.status == Payment.Status.SUCCESS)
                check("CARD partial payment finance processed", card_pending.finance_processed is True)

                remainder_payment = call(
                    c2_client,
                    "post",
                    "/api/payments/",
                    {"order": card_order.id, "amount": 2_600_000, "method": "CARD"},
                    expected=201,
                    name="customer creates remainder payment for own order",
                )
                call(
                    dist_a,
                    "post",
                    f"/api/payments/{remainder_payment.data['id']}/approve/",
                    {},
                    expected=200,
                    name="distributor approves remainder payment",
                )
                check("C2 balance cleared by remainder payment", balance(c2["id"]) == 0, f"balance={balance(c2['id'])}")
                call(
                    dist_a,
                    "post",
                    f"/api/payments/{remainder_payment.data['id']}/approve/",
                    {},
                    expected=200,
                    name="duplicate payment approval is idempotent",
                )
                check("C2 balance still zero after duplicate approval", balance(c2["id"]) == 0)

                # ------------------------------------------------------------
                # C3: CHECK, invoice approval then cash check
                # ------------------------------------------------------------
                check_resp = call(
                    login(f"flow_c3_{suffix}", "Cust@1404"),
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(
                        product_one.id,
                        3,
                        "CHECK",
                        check_register_date="2026-12-01",
                        check_due_date="2026-12-30",
                    ),
                    expected=201,
                    name="C3 CHECK order created",
                    files={"receipts": receipt()},
                )
                check_order = Order.objects.get(pk=check_resp.data["id"])
                check_obj = Check.objects.filter(order=check_order).first()
                check("CHECK order waits for approval", check_order.status == "AWAITING_APPROVAL")
                check("CHECK record pending", check_obj and check_obj.status == Check.Status.PENDING)
                check("CHECK debt not recorded before approval", check_order.debt_recorded is False)
                call(
                    dist_a,
                    "post",
                    f"/api/finance/checks/{check_obj.id}/cash_check/",
                    {},
                    expected=400,
                    name="check cannot be cashed before invoice approval",
                )
                call(
                    dist_a,
                    "post",
                    f"/api/orders/{check_order.id}/approve_invoice/",
                    {},
                    expected=200,
                    name="distributor approves C3 CHECK invoice",
                )
                check_order.refresh_from_db()
                check_obj.refresh_from_db()
                check("CHECK debt recorded on approval", check_order.debt_recorded is True)
                check("CHECK balance equals total", balance(c3["id"]) == int(check_order.total_price))
                check("CHECK payment remains pending", check_order.payments.order_by("-id").first().status == Payment.Status.PENDING)
                check("CHECK record approved on invoice approval", check_obj.status == Check.Status.APPROVED)
                call(
                    dist_a,
                    "post",
                    f"/api/finance/checks/{check_obj.id}/cash_check/",
                    {},
                    expected=200,
                    name="distributor cashes approved check",
                )
                check_obj.refresh_from_db()
                check("CHECK status paid", check_obj.status == Check.Status.PAID)
                check("CHECK balance cleared after cashing", balance(c3["id"]) == 0, f"balance={balance(c3['id'])}")
                check("CHECK payment success after cashing", check_order.payments.order_by("-id").first().status == Payment.Status.SUCCESS)
                call(
                    dist_a,
                    "post",
                    f"/api/finance/checks/{check_obj.id}/cash_check/",
                    {},
                    expected=400,
                    name="double check cashing rejected",
                )
                check("CHECK balance still zero after double cashing", balance(c3["id"]) == 0)

                # ------------------------------------------------------------
                # C4: BALANCE >3M, partial settlement, cancellation
                # ------------------------------------------------------------
                c4_client = login(f"flow_c4_{suffix}", "Cust@1404")
                inv_before_balance = inventory_qty(product_one.id)
                balance_resp = call(
                    c4_client,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_one.id, 3, "BALANCE"),
                    expected=201,
                    name="C4 BALANCE order created",
                )
                balance_order = Order.objects.get(pk=balance_resp.data["id"])
                check("BALANCE waits for approval", balance_order.status == "AWAITING_APPROVAL")
                check("BALANCE debt not recorded before approval", balance_order.debt_recorded is False)
                check("BALANCE balance unchanged before approval", balance(c4["id"]) == 0)
                check("BALANCE inventory unchanged before approval", inventory_qty(product_one.id) == inv_before_balance)
                call(
                    dist_a,
                    "post",
                    f"/api/orders/{balance_order.id}/approve_balance/",
                    {},
                    expected=200,
                    name="distributor approves C4 balance request",
                )
                balance_order.refresh_from_db()
                check("BALANCE confirmed", balance_order.status == "CONFIRMED")
                check("BALANCE debt recorded", balance_order.debt_recorded is True)
                check("BALANCE debt full total", balance(c4["id"]) == int(balance_order.total_price))
                check("BALANCE inventory deducted", inventory_qty(product_one.id) == inv_before_balance - 3)

                partial_resp = call(
                    c4_client,
                    "post",
                    "/api/payments/",
                    {"order": balance_order.id, "amount": 1_000_000, "method": "CARD"},
                    expected=201,
                    name="C4 partial payment created",
                )
                call(
                    dist_a,
                    "post",
                    f"/api/payments/{partial_resp.data['id']}/approve/",
                    {},
                    expected=200,
                    name="C4 partial payment approved",
                )
                check("C4 balance after partial payment", balance(c4["id"]) == int(balance_order.total_price) - 1_000_000)

                # Debtors/summary must see this outstanding balance
                debtors = call(dist_a, "get", "/api/finance/transactions/debtors/", expected=200)
                check(
                    "finance debtors include C4",
                    any(int(d["id"]) == c4["id"] for d in debtors.data),
                    f"debtors={debtors.data}",
                )
                summary = call(
                    dist_a,
                    "get",
                    f"/api/finance/transactions/summary/?period=custom&from_date={time.strftime('%Y-%m-%d')}&to_date={time.strftime('%Y-%m-%d')}",
                    expected=200,
                )
                check(
                    "distributor finance summary matches all currently confirmed sales",
                    summary.data["summary"]["total_sales"] == 2_530_000 + 3_600_000 + 3_600_000 + 3_600_000,
                    f"summary={summary.data.get('summary')}",
                )
                check(
                    "distributor finance summary total_balance includes C4",
                    summary.data["summary"]["total_balance"] == int(balance_order.total_price) - 1_000_000,
                    f"summary={summary.data.get('summary')}",
                )

                call(
                    c4_client,
                    "post",
                    f"/api/orders/{balance_order.id}/cancel/",
                    {},
                    expected=200,
                    name="customer cancels partially paid confirmed order",
                )
                balance_order.refresh_from_db()
                check("CANCELLED status", balance_order.status == "CANCELLED")
                check("CANCELLED finance reversed", balance_order.finance_reversed is True)
                check("CANCELLED subtracts only unpaid remainder", balance(c4["id"]) == 0, f"balance={balance(c4['id'])}")
                check("CANCELLED inventory restored", inventory_qty(product_one.id) == inv_before_balance)
                check("CANCELLED keeps successful payment", balance_order.payments.filter(status=Payment.Status.SUCCESS).count() == 1)

                # ------------------------------------------------------------
                # C5: rejection before debt
                # ------------------------------------------------------------
                inv_before_reject = inventory_qty(product_one.id)
                reject_resp = call(
                    login(f"flow_c5_{suffix}", "Cust@1404"),
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_one.id, 2, "CASH"),
                    expected=201,
                    name="C5 CASH order created",
                    files={"receipts": receipt()},
                )
                reject_order = Order.objects.get(pk=reject_resp.data["id"])
                call(
                    dist_a,
                    "post",
                    f"/api/orders/{reject_order.id}/reject_invoice/",
                    {"reason": "test rejection"},
                    expected=200,
                    name="distributor rejects C5 invoice",
                )
                reject_order.refresh_from_db()
                check("REJECTED status", reject_order.status == "REJECTED")
                check("REJECTED debt not recorded", reject_order.debt_recorded is False)
                check("REJECTED balance zero", balance(c5["id"]) == 0)
                check("REJECTED inventory unchanged", inventory_qty(product_one.id) == inv_before_reject)
                check("REJECTED payment failed", reject_order.payments.order_by("-id").first().status == Payment.Status.FAILED)
                call(
                    dist_a,
                    "post",
                    f"/api/orders/{reject_order.id}/approve_invoice/",
                    {},
                    expected=400,
                    name="rejected invoice cannot be approved",
                )

                # ------------------------------------------------------------
                # Invalid methods / aborted orders / no orphan records
                # ------------------------------------------------------------
                before_aborts = Order.objects.count()
                c6_client = login(f"flow_c6_{suffix}", "Cust@1404")
                call(
                    c6_client,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_one.id, 1, "BALANCE"),
                    expected=400,
                    name="BALANCE at or below 3M rejected",
                )
                call(
                    c6_client,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_one.id, 1, "CARD", current_payment_amount=100_000),
                    expected=400,
                    name="partial CARD at or below 3M rejected",
                )
                call(
                    c6_client,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_one.id, 1, "CASH"),
                    expected=400,
                    name="CASH without receipt rejected",
                )
                call(
                    c6_client,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_one.id, 1, "CARD"),
                    expected=400,
                    name="CARD without receipt rejected",
                )
                call(
                    c6_client,
                    "post",
                    "/api/orders/create_from_cart/",
                    make_order_payload(product_one.id, 1, "CHECK"),
                    expected=400,
                    name="CHECK without dates rejected",
                )
                check("aborted order attempts leave no orders", Order.objects.count() == before_aborts, f"before={before_aborts} after={Order.objects.count()}")

                # ------------------------------------------------------------
                # Price-list clearing should remove stale ProductPrice
                # ------------------------------------------------------------
                call(
                    dist_a,
                    "patch",
                    f"/api/distributors/customers/{c1['id']}/",
                    {"price_list": {}, "discount_list": {}},
                    expected=200,
                    name="distributor clears customer price list",
                )
                check(
                    "cleared price list removes stale ProductPrice",
                    product_price(c1["id"], product_one.id) is None,
                    f"row={product_price(c1['id'], product_one.id)}",
                )

                # ------------------------------------------------------------
                # Dashboard/summary final consistency
                # ------------------------------------------------------------
                dashboard = call(dist_a, "get", "/api/distributors/dashboard/", expected=200)
                expected_sales = 2_530_000 + 3_600_000 + 3_600_000
                check(
                    "distributor dashboard total_sales matches confirmed sales",
                    dashboard.data.get("total_sales") == expected_sales,
                    f"dashboard={dashboard.data.get('total_sales')} expected={expected_sales}",
                )
                check(
                    "distributor dashboard debtor_balance is zero",
                    dashboard.data.get("debtor_balance") == 0,
                    f"debtor_balance={dashboard.data.get('debtor_balance')}",
                )
                final_summary = call(
                    dist_a,
                    "get",
                    f"/api/finance/transactions/summary/?period=custom&from_date={time.strftime('%Y-%m-%d')}&to_date={time.strftime('%Y-%m-%d')}",
                    expected=200,
                )
                check(
                    "final finance summary total_sales matches",
                    final_summary.data["summary"]["total_sales"] == expected_sales,
                    f"summary={final_summary.data['summary']}",
                )
                check(
                    "final finance summary balance is zero",
                    final_summary.data["summary"]["total_balance"] == 0,
                    f"summary={final_summary.data['summary']}",
                )
                check(
                    "final finance debtors empty",
                    final_summary.data["debtors"] == [],
                    f"debtors={final_summary.data['debtors']}",
                )
                admin_order = call(
                    admin_client,
                    "get",
                    f"/api/orders/{cash_order_id}/",
                    expected=200,
                    name="admin can access distributor customer order",
                )
                check("admin sees the distributor order", int(admin_order.data["id"]) == cash_order_id)

            finally:
                transaction.set_rollback(True)
finally:
    shutil.rmtree(tmp_media, ignore_errors=True)

print("\n" + "=" * 70)
print(f"PASSED: {len(passes)}    FAILED: {len(failures)}")
if failures:
    print("FAILURES:")
    for name, detail in failures:
        print(f" - {name}: {detail}")
    sys.exit(1)
print("ALL CHECKS PASSED")
