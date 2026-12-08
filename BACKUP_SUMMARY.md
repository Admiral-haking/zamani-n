# Summary of Changes - Secretary Dashboard & Customer Flow Fixes

All changes are **uncommitted** (kept as modified/untracked files per requirements).

## 1. Central Name Helper - `backend/apps/common/names.py`
New module with two functions:
- `clean_name(value)`: Strips and validates names, returns empty string if name consists only of `?`, `؟`, or `\ufffd` (replacement char) — the corrupted "??????" strings.
- `display_name(user, default)`: Returns readable name for a user, falling back safely to username, phone, or default. Used everywhere a user name is displayed.

## 2. Corrupted Name Cleanup - DB Data Migration
- `backend/apps/accounts/migrations/0007_clean_corrupted_names.py`: RunPython that scans all Users and blanks `first_name`/`last_name` where they consist only of invalid characters. This permanently fixes the `??????"` display at the source.

## 3. Negative Balance Prevention — Model & Constraint
- Added `MinValueValidator(Decimal("0"))` to `Customer.account_balance` and `CustomerBackup.account_balance` (models.py).
- Added `CheckConstraint(account_balance__gte=0)` to both `Customer.Meta` and `CustomerBackup.Meta`.
- Data migration `0012_nonnegative_account_balance.py` runs `UPDATE ... SET account_balance=0` where balance < 0.

## 4. Service-Level Clamping
- `FinanceService.add_payment()`: Uses `select_for_update()` and `max(Decimal(balance) - amount, 0)` — overpayment cannot create negative balance (clamped to 0).
- `FinanceService.add_debt()`: Same pattern — `max(balance + amount, 0)`.
- `OrderService.reverse_order_finance()`: Clamps the RETURN subtraction to 0 instead of allowing negative credit.
- `orders/views.py confirm_delivery()`: Now sets `order.delivered_at = timezone.now()` when customer confirms delivery.

## 5. New Order Model Field
- `backend/apps/orders/models.py`: Added `delivered_at = DateTimeField(null=True, blank=True)` — records when a customer confirms delivery.
- Migration `0014_order_delivered_at.py` backfills `delivered_at` from `updated_at` for existing DELIVERED orders.

## 6. Customer Order Tracking — Frontend Overhaul (`front/js/dashboard.js`)
Complete rewrite of `renderTracking()`:
- Each invoice now renders as an independent **tracking card** with three steps: ثبت سفارش / ارسال / تحویل.
- **"تحویل گرفتم"** button per invoice; clicking it confirms delivery, removes that card, and adds the order to a **delivery history** list at the bottom of the section.
- History list persists across orders, showing invoice #, delivery date, and total price.
- Per-invoice active boxes with removal on confirmation; a running delivery-history list.

## 7. Ticket File Attachments — All Flows
- `front/pakhsh.html`: Added `<input type="file" id="ticketAttachmentsInput">` to new-ticket form and `<input type="file" id="replyAttachmentsInput">` to reply modal.
- `front/js/pakhsh.js`: 
  - `submitNewTicket()` now uses `apiUpload()` with `FormData`, appending `attachments` and `target_role` (secretary for distributor-created tickets).
  - `sendTicketReply()` uses `apiUpload()`/FormData for reply attachments.
  - Reply modal now requires either text or at least one file.
- `front/dashbord.html`: Ticket form now appends `target_role` (e.g., "distributor") so backend can resolve the correct recipient.
- `backend/apps/tickets/views.py`:
  - New `_resolve_role_target(role)` method resolves secretary→first active staff, distributor→user's own distributor or customer's distributor.
  - `_validate_recipient()` updated to allow:
    - Customer → Admin/Secretary (always allowed)
    - Customer → Distributor (if customer's distributor_id matches recipient's distributor_id)
    - Distributor → Secretary/Admin (always allowed)
    - Distributor → Customer (if customer is under that distributor)
  - `perform_create()` now accepts `target_role` from frontend and resolves recipient accordingly.
- All three ticket flows now support file attachments:
  - Distributor → Secretary (in new ticket)
  - Distributor → Customer (in new ticket)
  - Customer → Distributor (in new ticket)
  - Customer reply with files
  - Distributor reply with files

## 8. Secretary Income/Balance — Secretary Customers Only
- `backend/apps/dashboard/views.py`: 
  - `today_income`, `weekly_revenue`, `monthly_revenue` all filter `customer__distributor__isnull=True` when user is secretary.
  - `total_balance` aggregate uses `cust_qs.filter(distributor__isnull=True)`.
  - `recent_payments` queryset filtered by secretary's customers only.
- `front/js/monshi.js`: `renderDashboardDetails(kind='income')` now filters payments to only secretary's customers via a set of customer IDs.
- `front/js/monshi.js` and `front/js/dashboard.js`: All balance displays use `Math.max(0, ...)` to clamp UI to zero.
- `front/js/monshi.js` `_balanceRowHtml()` and `_ordersTodayRowHtml()` show `formatPrice(Math.max(0, ...))`.

## 9. Name Display Fix — Everywhere `get_full_name()` was Used
Applied `clean_name`/`display_name` fix across all serializers and views that render user/customer names:
- `backend/apps/tickets/serializers.py` → `party_display_name()` uses `display_name()`
- `backend/apps/tickets/models.py` → `Ticket.display_name` uses `display_name()`
- `backend/apps/tickets/views.py` → Three `get_full_name()` calls replaced with `display_name()`
- `backend/apps/finance/serializers.py` → `get_customer_name()` and `get_customer_info()` use `display_name()`
- `backend/apps/finance/views.py` → Name display in invoices uses `display_name()`
- `backend/apps/orders/serializers.py` → `get_customer_name()` uses `clean_name()`
- `backend/apps/orders/views.py` → `order_detail` customer name uses `display_name()`
- `backend/apps/reports/views.py` → `_customer_name()` uses `display_name()`
- `backend/apps/reminders/serializers.py` → `get_customer_name()` and `get_created_by_name()` use `display_name()`
- `backend/apps/sms/serializers.py` → `get_customer_name()` and `get_sender_name()` use `display_name()`
- `backend/apps/inventory/serializers/inventory_serializer.py` → `get_recorded_by_name()` uses `display_name()`
- `backend/apps/returns/serializers.py` → `get_customer_name()` uses `display_name()`
- `backend/apps/owner/serializers/user_serializers.py` → `get_full_name()` uses `clean_name()`
- `backend/apps/products/serializers/discount_serializer.py` → `get_customer_display()` uses `display_name()`
- `backend/apps/employees/models.py` → `__str__` uses `display_name()`
- `backend/apps/customers/serializers.py` → `get_full_name()` uses `" ".join(...clean_name(...))`
- `backend/apps/customers/services.py` → `_customer_display_name()` uses `display_name()`
- `backend/apps/accounts/signals.py` → `post_save` creator uses `display_name()`
- `backend/apps/dashboard/views.py` → Top customers and recent payments name display uses `display_name()`/`clean_name()`

## 9. Payments — Secretary Customer Filter
- `backend/apps/payments/serializers.py` → Added `customer_id` SerializerMethodField.
- `front/js/monshi.js` → `renderIncome()` now filters payments by secretary's customer IDs only.

## 10. Migration History
All new migrations applied successfully:
- `0007_clean_corrupted_names.py` (accounts)
- `0012_nonnegative_account_balance.py` (customers)
- `0013_alter_customer_account_balance_and_more.py` (auto-generated, alters account_balance fields to add validators)
- `0014_order_delivered_at.py` (orders)

`manage.py check` passes with no issues. `makemigrations --check --dry-run` reports "No changes detected".
