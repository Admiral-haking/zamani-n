// ========================================
// ZAMANI DASHBOARD - نسخه نهایی کامل با Notifications
// ========================================

class Dashboard {
    constructor() {
        this.userData = null;
        this.customerData = null;
        this.paymentCard = null;
        this.recentOrders = [];
        this.cartData = null;
        this.returnRequests = [];
        this.cheques = [];
        this.tickets = [];
        this.notifications = [];
        this.notifPage = 1;
        this.notifPages = 1;
        this.notifTotal = 0;
        this.unreadCount = null;
        this.mySummary = null;
        this.transactions = [];
        this.isLoading = true;
        this.appliedCoupon = null; // { code, amount, type, productName, percent }
        this._couponApplying = false;
        this.init();
    }

    async init() {
        console.log('📊 راه‌اندازی داشبورد...');

        const token = getAccessToken();
        if (!token) {
            console.warn('⛔ توکن یافت نشد، هدایت به صفحه لاگین');
            window.location.href = 'log.html';
            return;
        }

        try {
            await this.loadAllData();
            this.renderDashboard();
            this.jalaliEnhanceCust();
            this.showToast('✅ داشبورد با موفقیت بارگذاری شد', 'success');
        } catch (error) {
            console.error('❌ خطا در بارگذاری داشبورد:', error);
            this.showToast('❌ خطا در بارگذاری اطلاعات داشبورد', 'error');
        } finally {
            this.isLoading = false;
            this.hideLoader();
        }
    }

    async loadAllData() {
        const results = await Promise.allSettled([
            this.loadUserData(),
            this.loadCustomerData(),
            this.loadPaymentCard(),
            this.loadRecentOrders(),
            this.loadCartData(),
            this.loadReturnRequests(),
            this.loadCheques(),
            this.loadTickets(),
            this.loadNotifications(),
            this.loadMySummary(),
            this.loadTransactions()
        ]);

        const labels = ['User', 'Customer', 'PaymentCard', 'Orders', 'Cart', 'Returns', 'Cheques', 'Tickets', 'Notifications', 'MySummary', 'Transactions'];
        results.forEach((result, index) => {
            if (result.status === 'fulfilled') {
                console.log(`✅ ${labels[index]} loaded successfully`);
            } else {
                console.warn(`⚠️ ${labels[index]} failed:`, result.reason);
            }
        });

        return results;
    }

    async loadUserData() {
        const response = await apiGet('accounts/me/');
        if (response.success) {
            this.userData = response.data;
            console.log('👤 User Data:', this.userData);
            return this.userData;
        } else {
            throw new Error(response.data?.detail || 'خطا در دریافت اطلاعات کاربر');
        }
    }

    async loadCustomerData() {
        const response = await apiGet('customers/');
        if (response.success) {
            this.customerData = response.data.results?.[0] || response.data;
            console.log('🏢 Customer Data:', this.customerData);
            return this.customerData;
        } else {
            console.warn('⚠️ اطلاعات مشتری یافت نشد');
            this.customerData = null;
            return null;
        }
    }

    async loadPaymentCard() {
        const response = await apiGet('customers/payment-card/');
        const data = response.success && response.data ? response.data : null;
        this._applyPaymentCard(data);
    }

    _applyPaymentCard(card) {
        this.paymentCard = card;
        const toFaDigits = (value) => String(value == null ? '' : value).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
        const setText = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value || '—';
        };
        const setCopy = (targetId, rawValue) => {
            const btn = document.querySelector('#dashboardCardAccounts .pay-copy-btn[data-copy-target="' + targetId + '"]');
            if (!btn) return;
            if (rawValue) btn.setAttribute('data-copy-value', rawValue);
            else btn.removeAttribute('data-copy-value');
        };

        const rawNumber = card ? (card.card_number || '') : '';
        const rawSheba = card ? (card.sheba_number || '') : '';
        const ownerParts = card ? [card.card_holder_name, card.card_bank_name].filter(Boolean) : [];
        const ownerLine = ownerParts.length
            ? 'به نام: ' + ownerParts.join(' — ')
            : 'اطلاعات صاحب کارت تنظیم نشده است';

        setText('dashPayCardNumber', rawNumber ? toFaDigits(rawNumber) : 'تنظیم نشده');
        setText('dashPayCardOwner', ownerLine);
        setText('dashPayShebaNumber', rawSheba ? toFaDigits(rawSheba) : 'تنظیم نشده');
        setText('dashPayShebaOwner', ownerLine);
        setCopy('dashPayCardNumber', rawNumber);
        setCopy('dashPayShebaNumber', rawSheba);
    }

    async loadRecentOrders() {
        let all = [];
        let page = 1;
        let hasNext = true;

        // دریافت همهٔ صفحات تا «سفارشات من» کامل باشد
        while (hasNext && page <= 20) {
            const response = await apiGet(page === 1 ? 'orders/?ordering=-created_at' : `orders/?page=${page}&ordering=-created_at`);
            if (!response.success) {
                console.warn('⚠️ خطا در دریافت سفارشات');
                break;
            }
            const data = response.data;
            const rows = Array.isArray(data) ? data : (data.results || []);
            all = all.concat(rows);
            hasNext = !Array.isArray(data) && !!data.next;
            page += 1;
        }

        // مرتبسازی قطعی حتی اگر سرور قدیمی ترتیب دیگری برگرداند
        all.sort((a, b) => {
            const byDate = new Date(b.created_at || 0) - new Date(a.created_at || 0);
            return byDate || (Number(b.id) - Number(a.id));
        });
        this.recentOrders = all;
        console.log('📦 Recent Orders:', this.recentOrders);
        return this.recentOrders;
    }

    async loadCartData() {
        const response = await apiGet('cart/');
        if (response.success) {
            this.cartData = response.data;
            console.log('🛒 Cart Data (API):', this.cartData);
            return this.cartData;
        } else {
            console.warn('⚠️ خطا در دریافت سبد خرید از API');
            this.cartData = null;
            return null;
        }
    }

    // همگام‌سازی سبد محلی داشبورد با سبد سرور (حذف/تغییر تعداد/خالی کردن)
    async syncCartToServer() {
        try {
            const token = (typeof getAccessToken === 'function') ? getAccessToken() : localStorage.getItem('access_token');
            if (!token) return;

            if (typeof ensureProductMap === 'function') {
                try { await ensureProductMap(); } catch (e) {}
            }

            const localItems = JSON.parse(localStorage.getItem('zamaniCart')) || [];
            const items = localItems.map(function(item) {
                let productId = null;
                if (typeof resolveCartProductId === 'function') {
                    productId = resolveCartProductId(item);
                } else if (window.ZamaniProductMap && ZamaniProductMap.ready()) {
                    productId = ZamaniProductMap.catalogIdFor(item);
                }
                if (productId == null) productId = item.catalogId != null ? item.catalogId : (item.product != null ? item.product : item.id);

                return {
                    product: productId,
                    name: item.name || item.product_name || '',
                    quantity: item.quantity || 1,
                    unit: (item.type === 'cartoon' || item.unit === 'carton') ? 'carton' : 'package'
                };
            }).filter(function(item) { return item.product != null; });

            const response = await apiPost('cart/sync/', { items: items });
            if (response.success) {
                const payload = response.data || {};
                const rows = payload.items || payload.results || (Array.isArray(payload) ? payload : []);
                this.cartData = { results: rows };
            } else {
                console.warn('⚠️ خطا در همگام‌سازی سبد با سرور', response.data);
            }
        } catch (e) {
            console.warn('cart sync error', e);
        }
    }

    async loadReturnRequests() {
        const response = await apiGet('returns/');
        if (response.success) {
            this.returnRequests = response.data.results || response.data || [];
            console.log('📦 Return Requests:', this.returnRequests);
            return this.returnRequests;
        } else {
            console.warn('⚠️ خطا در دریافت درخواست‌های مرجوعی');
            this.returnRequests = [];
            return [];
        }
    }

    // ========================================
    // بارگذاری چک‌ها - از API واقعی
    // ========================================
    async loadCheques() {
        const response = await apiGet('finance/checks/');
        if (response.success) {
            this.cheques = response.data.results || response.data || [];
            console.log('📄 Cheques (API):', this.cheques);
            return this.cheques;
        } else {
            console.warn('⚠️ خطا در دریافت چک‌ها');
            this.cheques = [];
            return [];
        }
    }

    // ========================================
    // ثبت چک جدید - به API واقعی
    // ========================================
    async submitCheque(data) {
        try {
            const response = await apiPost('finance/checks/', data);
            
            if (response.success) {
                this.showToast('✅ چک با موفقیت ثبت شد', 'success');
                await this.loadCheques();
                this.renderCheques();
                document.getElementById('chequeModalOverlay').classList.remove('active');
                return true;
            } else {
                this.showToast('❌ خطا در ثبت چک: ' + (response.data?.detail || 'خطا'), 'error');
                return false;
            }
        } catch (error) {
            console.error('❌ Error submitting cheque:', error);
            this.showToast('❌ خطا در ارتباط با سرور', 'error');
            return false;
        }
    }

    // ========================================
    // گزارش مالی شخصی (my_summary)
    // ========================================
    async loadMySummary() {
        const response = await apiGet('finance/transactions/my_summary/');
        if (response.success) {
            this.mySummary = response.data;
            console.log('📊 My Summary:', this.mySummary);
            return this.mySummary;
        } else {
            console.warn('⚠️ خطا در دریافت گزارش مالی شخصی');
            this.mySummary = null;
            return null;
        }
    }

    // ========================================
    // تراکنش‌های مالی (تاریخچه شارژ/پرداخت)
    // ========================================
    async loadTransactions() {
        const response = await apiGet('finance/transactions/');
        if (response.success) {
            this.transactions = response.data.results || response.data || [];
            console.log('💳 Transactions:', this.transactions);
            return this.transactions;
        } else {
            console.warn('⚠️ خطا در دریافت تراکنش‌ها');
            this.transactions = [];
            return [];
        }
    }

    // ========================================
    // رندر صورت حساب ها (فاکتورها و پرداخت های ثبت شده)
    // ========================================
    renderWalletInvoices(page) {
        const body = document.getElementById('walletInvoicesBody');
        const pager = document.getElementById('walletInvoicesPagination');
        if (!body) return;

        if (pager && !pager.dataset.bound) {
            pager.dataset.bound = '1';
            pager.addEventListener('click', (e) => {
                const btn = e.target.closest('.wallet-invoice-page-btn');
                if (!btn || btn.disabled) return;
                this.renderWalletInvoices(parseInt(btn.dataset.page || '1', 10));
            });
        }

        const orders = (Array.isArray(this.recentOrders) ? this.recentOrders : [])
            .filter(order => !this.isVoidOrder(order))
            .slice()
            .sort((a, b) => {
                const byDate = new Date(b.created_at || 0) - new Date(a.created_at || 0);
                return byDate || (Number(b.id) - Number(a.id));
            });

        const perPage = 6;
        const total = orders.length;
        const pages = Math.max(1, Math.ceil(total / perPage));
        let p = Number(page != null ? page : (this._walletInvoicePage || 1));
        if (!Number.isFinite(p) || p < 1) p = 1;
        if (p > pages) p = pages;
        this._walletInvoicePage = p;

        if (!total) {
            body.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--text-gray);">
                <i class="fas fa-file-invoice" style="font-size:24px;display:block;margin-bottom:8px;color:var(--mustard-yellow);"></i>
                فاکتوری یافت نشد.</td></tr>`;
            if (pager) { pager.innerHTML = ''; pager.style.display = 'none'; }
            return;
        }

        const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
        const invoiceLabel = (order) => {
            const raw = order.invoice_number || order.tracking_code || ('#' + (order.id || ''));
            const text = String(raw);
            return text.startsWith('#') ? text : '#' + text;
        };
        const statusLabel = (payment) => {
            if (payment.status_label) return payment.status_label;
            return { PENDING: 'در انتظار بررسی', SUCCESS: 'تأیید شده', FAILED: 'ناموفق' }[payment.status] || payment.status || '—';
        };
        const paymentRows = (order) => {
            const list = Array.isArray(order.payments) ? order.payments : [];
            if (!list.length) return '<span style="color:var(--text-gray);">پرداختی ثبت نشده است</span>';
            return list.map(pay => {
                const date = pay.created_at ? this.formatDate(pay.created_at) : '—';
                const receipt = pay.receipt
                    ? `<a href="${esc(pay.receipt)}" target="_blank" rel="noopener" style="color:var(--mustard-yellow);margin-left:6px;"><i class="fas fa-paperclip"></i> رسید</a>`
                    : '';
                return `<div style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.06);white-space:nowrap;">
                    <span style="color:#fff;font-weight:600;">${this.formatPrice(pay.amount || 0)}</span>
                    <span style="color:var(--text-gray);font-size:11px;">${esc(pay.method_label || pay.method || '—')}</span>
                    <span style="color:var(--text-gray);font-size:11px;">${esc(date)}</span>
                    <span style="color:${pay.status === 'SUCCESS' ? '#2ecc71' : (pay.status === 'FAILED' ? '#e74c3c' : '#f1c40f')};font-size:11px;">${esc(statusLabel(pay))}</span>
                    ${receipt}
                </div>`;
            }).join('');
        };

        const start = (p - 1) * perPage;
        const pageOrders = orders.slice(start, start + perPage);
        let html = '';
        let totalAll = 0, totalPaid = 0, totalRemain = 0;
        let paymentCount = 0;

        pageOrders.forEach((order, idx) => {
            const invoiceNo = invoiceLabel(order);
            const date = this.formatDate(order.created_at);
            const totalAmount = Number(order.total_price || order.total_amount || 0);
            const paid = Number(order.paid_amount || 0);
            const remain = this.orderOutstanding(order);
            totalAll += totalAmount;
            totalPaid += paid;
            totalRemain += remain;
            paymentCount += (Array.isArray(order.payments) ? order.payments.length : 0);
            const items = Array.isArray(order.items) ? order.items : [];
            const itemText = items.length
                ? items.map(item => {
                    const name = item.product_name || item.name || (item.product && item.product.name) || 'محصول';
                    const qty = Number(item.quantity || 0);
                    const unit = item.unit_label || (item.unit === 'carton' ? 'کارتن' : 'بسته');
                    return `${esc(name)} (${qty ? Number(qty).toLocaleString('fa-IR') : 0} ${esc(unit)})`;
                }).join('<br>')
                : '—';
            const receipts = this.orderReceipts(order);
            const receiptLinks = receipts.slice(0, 2).map(r =>
                `<a href="${esc(r.url)}" target="_blank" rel="noopener" class="btn-secondary btn-sm" style="padding:3px 8px;margin-left:4px;text-decoration:none;"><i class="fas fa-paperclip"></i> رسید</a>`
            ).join('');
            html += `
                <tr>
                    <td>${start + idx + 1}</td>
                    <td dir="ltr" style="color:var(--mustard-yellow);font-weight:600;direction:ltr;unicode-bidi:isolate;">${esc(invoiceNo)}</td>
                    <td>${esc(date)}</td>
                    <td style="min-width:190px;text-align:right;">${itemText}</td>
                    <td>${this.formatPrice(totalAmount)}</td>
                    <td style="min-width:230px;text-align:right;">${paymentRows(order)}</td>
                    <td>${this.formatPrice(paid)}</td>
                    <td><span class="remain-amount ${remain === 0 ? 'zero' : 'positive'}">${this.formatPrice(remain)}</span></td>
                    <td>
                        ${receiptLinks}
                        <button type="button" class="btn-secondary btn-sm wallet-print-order-btn" data-order-id="${order.id}" style="padding:3px 8px;margin-top:4px;"><i class="fas fa-print"></i> چاپ فاکتور</button>
                    </td>
                </tr>
            `;
        });

        html += `
            <tr class="total-row">
                <td colspan="4" style="text-align:center;"><i class="fas fa-calculator"></i> جمع کل</td>
                <td>${this.formatPrice(totalAll)}</td>
                <td>${paymentCount} پرداخت ثبت شده</td>
                <td>${this.formatPrice(totalPaid)}</td>
                <td>${this.formatPrice(totalRemain)}</td>
                <td>—</td>
            </tr>
        `;
        body.innerHTML = html;

        body.querySelectorAll('.wallet-print-order-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const order = orders.find(o => Number(o.id) === Number(btn.dataset.orderId));
                if (order) this.printInvoice(order);
            });
        });

        if (pager) {
            if (pages <= 1) {
                pager.innerHTML = '';
                pager.style.display = 'none';
            } else {
                pager.style.display = 'flex';
                let ph = `<button type="button" class="btn-secondary btn-sm wallet-invoice-page-btn" data-page="${p - 1}" ${p <= 1 ? 'disabled' : ''} style="padding:4px 10px;">قبلی</button>`;
                for (let i = 1; i <= pages; i++) {
                    const active = i === p;
                    ph += `<button type="button" class="btn-sm wallet-invoice-page-btn" data-page="${i}" style="padding:4px 10px;min-width:34px;${active ? 'background:var(--mustard-yellow);color:#1a1a1a;border:none;font-weight:700;' : 'background:rgba(255,255,255,0.06);color:#fff;border:1px solid rgba(255,255,255,0.12);'}">${i}</button>`;
                }
                ph += `<button type="button" class="btn-secondary btn-sm wallet-invoice-page-btn" data-page="${p + 1}" ${p >= pages ? 'disabled' : ''} style="padding:4px 10px;">بعدی</button>`;
                pager.innerHTML = ph;
            }
        }
    }

    getUnpaidOrders() {
        const orders = Array.isArray(this.recentOrders) ? this.recentOrders : [];
        return orders
            .filter(o => !this.isVoidOrder(o) && this.orderOutstanding(o) > 0)
            .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    }

    renderUnpaidInvoices(page) {
        const wrap = document.getElementById('walletUnpaidWrap');
        const body = document.getElementById('walletUnpaidBody');
        const pager = document.getElementById('walletUnpaidPagination');
        if (!body) return;
        if (wrap) wrap.style.display = 'block';

        const unpaid = this.getUnpaidOrders();
        const perPage = 6;
        const total = unpaid.length;
        const pages = Math.max(1, Math.ceil(total / perPage));
        let p = Number(page != null ? page : (this._unpaidInvoicePage || 1));
        if (!Number.isFinite(p) || p < 1) p = 1;
        if (p > pages) p = pages;
        this._unpaidInvoicePage = p;

        if (!total) {
            body.innerHTML = `
                <tr><td colspan="8" style="text-align:center;padding:20px;color:var(--text-gray);">
                    <i class="fas fa-check-circle" style="color:#2ecc71;margin-left:6px;"></i>
                    فاکتور تسویه\u200cنشده\u06ccای ندارید.
                </td></tr>
            `;
            if (pager) { pager.innerHTML = ''; pager.style.display = 'none'; }
            return;
        }

        const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
        const invoiceLabel = (order) => {
            const raw = order.invoice_number || order.tracking_code || ('#' + (order.id || ''));
            const text = String(raw);
            return text.startsWith('#') ? text : '#' + text;
        };
        const paymentsCell = (order) => {
            const list = Array.isArray(order.payments) ? order.payments : [];
            if (!list.length) return '<span style="color:var(--text-gray);">پرداختی ثبت نشده است</span>';
            return list.map(pay => {
                const label = pay.method_label || pay.method || '—';
                const status = pay.status_label || ({ PENDING: 'در انتظار بررسی', SUCCESS: 'تأیید شده', FAILED: 'ناموفق' }[pay.status] || pay.status || '—');
                const color = pay.status === 'SUCCESS' ? '#2ecc71' : (pay.status === 'FAILED' ? '#e74c3c' : '#f1c40f');
                const date = pay.created_at ? this.formatDate(pay.created_at) : '—';
                const receipt = pay.receipt ? `<a href="${esc(pay.receipt)}" target="_blank" rel="noopener" style="color:var(--mustard-yellow);margin-left:6px;"><i class="fas fa-paperclip"></i> رسید</a>` : '';
                return `<div style="padding:3px 0;border-bottom:1px solid rgba(255,255,255,0.06);white-space:nowrap;">
                    <span style="color:#fff;font-weight:600;">${this.formatPrice(pay.amount || 0)}</span>
                    <span style="color:var(--text-gray);font-size:11px;">${esc(label)}</span>
                    <span style="color:var(--text-gray);font-size:11px;">${esc(date)}</span>
                    <span style="color:${color};font-size:11px;">${esc(status)}</span>
                    ${receipt}
                </div>`;
            }).join('');
        };

        const start = (p - 1) * perPage;
        const rows = unpaid.slice(start, start + perPage);
        body.innerHTML = rows.map((order, idx) => {
            const invoiceNo = invoiceLabel(order);
            const date = this.formatDate ? this.formatDate(order.created_at) : (order.created_at || '-');
            const totalAmount = Number(order.total_price || 0);
            const paid = Number(order.paid_amount || 0);
            const remain = this.orderOutstanding(order);
            const rowNo = start + idx + 1;
            return `
                <tr>
                    <td style="text-align:center;">${rowNo}</td>
                    <td style="text-align:center;direction:ltr;unicode-bidi:isolate;color:var(--mustard-yellow);font-weight:600;">${esc(invoiceNo)}</td>
                    <td style="text-align:center;">${esc(date)}</td>
                    <td style="text-align:center;">${this.formatPrice(totalAmount)}</td>
                    <td style="text-align:center;min-width:220px;text-align:right;">${paymentsCell(order)}</td>
                    <td style="text-align:center;">${this.formatPrice(paid)}</td>
                    <td style="text-align:center;"><span class="status-badge partial" style="background:rgba(231,76,60,0.15);color:#e74c3c;">${this.formatPrice(remain)}</span></td>
                    <td style="text-align:center;">
                        <button type="button" class="btn-primary btn-sm settle-unpaid-btn" data-order-id="${order.id}" style="padding:6px 12px;font-size:12px;white-space:nowrap;">
                            <i class="fas fa-file-invoice-dollar" style="margin-left:4px;"></i>ارسال گزارش پرداخت
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

        if (pager) {
            if (pages <= 1) {
                pager.innerHTML = '';
                pager.style.display = 'none';
            } else {
                pager.style.display = 'flex';
                let html = '';
                html += `<button type="button" class="btn-secondary btn-sm unpaid-page-btn" data-page="${p - 1}" ${p <= 1 ? 'disabled' : ''} style="padding:4px 10px;">قبلی</button>`;
                for (let i = 1; i <= pages; i++) {
                    const active = i === p;
                    html += `<button type="button" class="btn-sm unpaid-page-btn" data-page="${i}" style="padding:4px 10px;min-width:34px;${active ? 'background:var(--mustard-yellow);color:#1a1a1a;border:none;font-weight:700;' : 'background:rgba(255,255,255,0.06);color:#fff;border:1px solid rgba(255,255,255,0.12);'}">${i}</button>`;
                }
                html += `<button type="button" class="btn-secondary btn-sm unpaid-page-btn" data-page="${p + 1}" ${p >= pages ? 'disabled' : ''} style="padding:4px 10px;">بعدی</button>`;
                pager.innerHTML = html;
            }
        }
    }

    // ========================================
    renderFinancial(page) {
        const tableBody = document.getElementById('financialTableBody');
        const pager = document.getElementById('financialPagination');
        if (pager && !pager.dataset.bound) {
            pager.dataset.bound = '1';
            pager.addEventListener('click', (e) => {
                const btn = e.target.closest('.financial-page-btn');
                if (!btn || btn.disabled) return;
                const p = parseInt(btn.getAttribute('data-page') || '1', 10);
                this.renderFinancial(p);
            });
        }
        if (!tableBody) return;

        const orders = Array.isArray(this.recentOrders) ? this.recentOrders : [];
        const summary = this.mySummary || {};

        const balanceEl = document.getElementById('financialBalance');
        const purchaseEl = document.getElementById('financialTotalPurchase');
        const dailyEl = document.getElementById('financialDaily');
        const weeklyEl = document.getElementById('financialWeekly');
        const safeBalance = Math.max(0, Number(summary.balance !== undefined ? summary.balance : 0) || 0);
        if (balanceEl) balanceEl.textContent = this.formatPrice(safeBalance);
        if (purchaseEl) purchaseEl.textContent = this.formatPrice(summary.total_purchase || 0);
        if (dailyEl) dailyEl.textContent = this.formatPrice(summary.today?.expense || 0);
        if (weeklyEl) weeklyEl.textContent = this.formatPrice(summary.week?.expense || 0);
        const walletEl = document.getElementById('walletBalance');
        if (walletEl) walletEl.textContent = this.formatPrice(safeBalance);

        const perPage = 6;
        const totalCount = orders.length;
        const pages = Math.max(1, Math.ceil(totalCount / perPage));
        let p = Number(page != null ? page : (this._financialPage || 1));
        if (!Number.isFinite(p) || p < 1) p = 1;
        if (p > pages) p = pages;
        this._financialPage = p;

        if (!totalCount) {
            tableBody.innerHTML = `
                <tr class="section-header"><td colspan="11"><i class="fas fa-shopping-bag"></i> سفارش‌ها</td></tr>
                <tr><td colspan="11" style="text-align:center;padding:30px;color:var(--text-gray);">
                    <i class="fas fa-inbox" style="font-size:24px;display:block;margin-bottom:10px;color:var(--mustard-yellow);"></i>
                    هنوز سابقه مالی ثبت نشده است.</td></tr>`;
            if (pager) { pager.innerHTML = ''; pager.style.display = 'none'; }
            return;
        }

        let html = `
            <tr class="section-header"><td colspan="11"><i class="fas fa-shopping-bag"></i> سفارش‌ها</td></tr>
        `;
        let totalAll = 0, totalPaid = 0, totalRemain = 0;

        orders.forEach((order) => {
            const paid = order.paid_amount || 0;
            const total = (order.total_price || order.total_amount || 0);
            const remain = this.orderOutstanding(order);
            if (!this.isVoidOrder(order) && order.debt_recorded !== false && order.finance_reversed !== true) {
                totalAll += total;
                totalPaid += paid;
                totalRemain += remain;
            }
        });

        const startIdx = (p - 1) * perPage;
        const pageOrders = orders.slice(startIdx, startIdx + perPage);

        pageOrders.forEach((order, i) => {
            const index = startIdx + i;
            const paid = order.paid_amount || 0;
            const total = (order.total_price || order.total_amount || 0);
            const remain = this.orderOutstanding(order);

            let productNames = [];
            if (order.items && order.items.length > 0) {
                productNames = order.items.map(item => {
                    const name = item.product?.name || item.product_name || item.name || 'محصول';
                    const unit = item.unit_label || (item.unit === 'carton' ? 'کارتن' : 'عدد');
                    const qty = parseInt(item.quantity) || 0;
                    return qty ? `${name} (${qty.toLocaleString('fa-IR')} ${unit})` : name;
                });
            }
            const description = productNames[0] || '-';

            const paymentLabels = {
                'ONLINE': 'آنلاین', 'CARD': 'کارت به کارت', 'CASH': 'نقدی', 'CHEQUE': 'چک', 'CHECK': 'واریز چکی', 'BALANCE': 'کیف پول', 'CREDIT': 'اعتباری'
            };

            const receipts = this.orderReceipts(order);
            const invoiceNo = '#' + String(order.invoice_number || order.id).replace(/^#/, '');

            html += `
                <tr data-date="${this.formatDate(order.created_at)}" data-invoice="${invoiceNo}">
                    <td>${index + 1}</td>
                    <td dir="ltr">${invoiceNo}</td>
                    <td>${this.formatDate(order.created_at)}</td>
                    <td>${description}</td>
                    <td>${this.formatPrice(total)}</td>
                    <td><span class="status-badge ${remain === 0 ? 'paid' : 'partial'}">${this.formatPrice(paid)}</span></td>
                    <td><span class="remain-amount ${remain === 0 ? 'zero' : 'positive'}">${this.formatPrice(remain)}</span></td>
                    <td><span class="payment-method ${(order.payment_method || 'cash').toLowerCase()}"><i class="fas fa-money-bill-wave"></i> ${paymentLabels[order.payment_method] || this.getPaymentMethodLabel(order.payment_method)}</span></td>
                    <td><span class="profit-badge">-</span></td>
                    <td><span class="status-badge ${this.statusClass(order.status)}">${this.getStatusLabel(order.status)}</span></td>
                    <td>
                        ${receipts.length ? `<a class="btn-secondary btn-sm" href="${receipts[0].url}" target="_blank" rel="noopener" title="مشاهده رسید پرداخت" style="padding:3px 10px;margin-left:4px;text-decoration:none;"><i class="fas fa-paperclip"></i> رسید</a>` : ''}
                        <button class="btn-secondary btn-sm print-order-btn" data-order-id="${order.id}" title="چاپ فاکتور این سفارش" style="padding:3px 10px;">
                            <i class="fas fa-print"></i> چاپ فاکتور
                        </button>
                    </td>
                </tr>
            `;
        });

        html += `
            <tr class="total-row">
                <td colspan="4" style="text-align:center;"><i class="fas fa-calculator"></i> جمع فاکتورهای تأییدشده</td>
                <td>${this.formatPrice(totalAll)}</td>
                <td>${this.formatPrice(totalPaid)}</td>
                <td>${this.formatPrice(totalRemain)}</td>
                <td colspan="4">-</td>
            </tr>
        `;
        tableBody.innerHTML = html;

        if (pager) {
            if (pages <= 1) {
                pager.innerHTML = '';
                pager.style.display = 'none';
            } else {
                pager.style.display = 'flex';
                let ph = '';
                ph += `<button type="button" class="btn-secondary btn-sm financial-page-btn" data-page="${p - 1}" ${p <= 1 ? 'disabled' : ''} style="padding:4px 10px;">قبلی</button>`;
                for (let i = 1; i <= pages; i++) {
                    const active = i === p;
                    ph += `<button type="button" class="btn-sm financial-page-btn" data-page="${i}" style="padding:4px 10px;min-width:34px;${active ? 'background:var(--mustard-yellow);color:#1a1a1a;border:none;font-weight:700;' : 'background:rgba(255,255,255,0.06);color:#fff;border:1px solid rgba(255,255,255,0.12);'}">${i}</button>`;
                }
                ph += `<button type="button" class="btn-secondary btn-sm financial-page-btn" data-page="${p + 1}" ${p >= pages ? 'disabled' : ''} style="padding:4px 10px;">بعدی</button>`;
                pager.innerHTML = ph;
            }
        }

        tableBody.querySelectorAll('.print-order-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = parseInt(btn.dataset.orderId);
                const order = orders.find(o => o.id === id);
                if (order) this.printInvoice(order);
            });
        });
    }

    // ========================================
    printInvoice(order) {
        if (!order) return;

        const fa = (n) => {
            if (n === null || n === undefined || isNaN(Number(n))) return '۰';
            return Math.round(Number(n)).toLocaleString('fa-IR');
        };
        const money = (n) => `<span class="money"><span class="cur">تومان</span><span class="amt">${fa(n)}</span></span>`;
        const fmt = (d) => this.formatDate(d);
        const fmtDateTime = (d) => {
            try { return d ? new Date(d).toLocaleString('fa-IR') : '-'; } catch(e){ return d || '-'; }
        };
        const norm = (s) => String(s || '').toLowerCase().replace(/[\s\u200c\-_]/g, '');
        const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

        const user = this.userData || {};
        const items = Array.isArray(order.items) ? order.items : [];
        const paid = Number(order.paid_amount || 0);
        const total = Number(order.total_price || order.total_amount || 0);
        const shipping = Number(order.shipping_cost || 0);
        const subtotal = order.subtotal !== undefined ? Number(order.subtotal) : Math.max(total - shipping, 0);
        const remain = this.orderOutstanding(order);
        const runningMap = this._runningBalanceMap();
        let totalCustDebt = runningMap.has(order.id)
            ? Math.round(runningMap.get(order.id))
            : ((order.customer_account_balance !== undefined && order.customer_account_balance !== null)
                ? Math.round(Number(order.customer_account_balance))
                : (this.mySummary && this.mySummary.balance !== undefined ? Math.round(Number(this.mySummary.balance)) : remain));
        if (!(totalCustDebt > 0) && remain > 0) totalCustDebt = remain;

        const paymentLabels = {
            'ONLINE': 'آنلاین', 'CARD': 'کارت به کارت', 'CASH': 'نقدی', 'CHEQUE': 'چک', 'CHECK': 'چک', 'BALANCE': 'کیف پول/مانده', 'CREDIT': 'اعتباری'
        };
        const payMethod = paymentLabels[order.payment_method] || order.payment_method || '-';

        const discountInfo = order.discount_info || null;
        const couponDiscountTotal = Math.max(0, parseInt((discountInfo && discountInfo.amount) || order.discount_amount || order.total_discount || 0) || 0);
        const couponType = (discountInfo && discountInfo.type) ? String(discountInfo.type).toUpperCase() : (couponDiscountTotal > 0 ? 'ALL' : '');
        const couponProduct = (discountInfo && discountInfo.product_name) ? String(discountInfo.product_name) : '';
        const couponCode = (discountInfo && discountInfo.code) ? String(discountInfo.code) : (order.discount_code || '');
        const couponTargetNorm = norm(couponProduct);

        const couponAlloc = items.map(() => 0);
        if (couponDiscountTotal > 0 && couponType === 'PRODUCT' && couponTargetNorm) {
            const matchIdx = [];
            let matchSum = 0;
            items.forEach((it, idx) => {
                const name = it.product_name || it.name || (it.product && it.product.name) || '';
                const n = norm(name);
                const match = n && (n.indexOf(couponTargetNorm) !== -1 || couponTargetNorm.indexOf(n) !== -1);
                if (match) {
                    matchIdx.push(idx);
                    matchSum += (Number(it.price || 0) * (parseInt(it.quantity) || 1));
                }
            });
            if (matchIdx.length === 1) {
                couponAlloc[matchIdx[0]] = Math.min(couponDiscountTotal, matchSum || couponDiscountTotal);
            } else if (matchIdx.length > 1 && matchSum > 0) {
                let allocated = 0;
                matchIdx.forEach((idx, i) => {
                    const line = Number(items[idx].price || 0) * (parseInt(items[idx].quantity) || 1);
                    let part = (i === matchIdx.length - 1)
                        ? (couponDiscountTotal - allocated)
                        : Math.floor(couponDiscountTotal * line / matchSum);
                    part = Math.max(0, Math.min(part, line));
                    couponAlloc[idx] = part;
                    allocated += part;
                });
            }
        }

        const itemRows = items.map((it, i) => {
            const name = esc(it.product_name || it.name || (it.product && it.product.name) || 'کالا');
            const qty = parseInt(it.quantity) || 1;
            const price = Number(it.price || 0);
            const unit = esc(it.unit_label || (it.unit === 'carton' ? 'کارتن' : 'عدد'));
            const baseLine = price * qty;
            const productDisc = Number(it.discount || 0);
            const couponDisc = Number(couponAlloc[i] || 0);
            const lineDiscount = productDisc + couponDisc;
            const lineTotal = Math.max(baseLine - couponDisc, 0);
            const couponBadge = couponDisc > 0 ? `<div style="font-size:10px;color:#27ae60;margin-top:2px;white-space:normal;">تخفیف کوپن${couponCode ? ' (' + esc(couponCode) + ')' : ''}: ${fa(couponDisc)}&nbsp;تومان</div>` : '';
            return `<tr>
                <td style="text-align:center;">${fa(i + 1)}</td>
                <td>${name}</td>
                <td style="text-align:center;">${unit}</td>
                <td style="text-align:center;">${fa(qty)}</td>
                <td class="num">${money(price)}</td>
                <td class="num">${money(lineDiscount)}${couponBadge}</td>
                <td class="num">${money(lineTotal)}</td>
            </tr>`;
        }).join('') || `<tr><td colspan="7" style="text-align:center;color:#777;">-</td></tr>`;

        const itemsCouponDiscount = couponAlloc.reduce((a, b) => a + (Number(b) || 0), 0);
        const showCouponInTotals = couponDiscountTotal > 0 && (couponType !== 'PRODUCT' || itemsCouponDiscount <= 0);
        const totalsCouponRow = showCouponInTotals
            ? `<tr><td>تخفیف کوپن${couponCode ? ' (' + esc(couponCode) + ')' : ''}${couponType === 'ALL' ? ' - کل سبد' : ''}:</td><td class="val" style="color:#27ae60;">- ${fa(couponDiscountTotal)}&nbsp;تومان</td></tr>`
            : (couponDiscountTotal > 0 && itemsCouponDiscount > 0
                ? `<tr><td>تخفیف کوپن${couponCode ? ' (' + esc(couponCode) + ')' : ''} (اعمال روی کالا):</td><td class="val" style="color:#27ae60;">- ${fa(couponDiscountTotal)}&nbsp;تومان</td></tr>`
                : `<tr><td>تخفیف:</td><td class="val">${money(Number(order.total_discount || order.discount_amount || 0))}</td></tr>`);

        const printTime = new Date().toLocaleString('fa-IR');
        const invoiceNo = esc(order.invoice_number || order.id);

        const cardInfo = this.paymentCard || {};
        const cardDigits = (value) => String(value == null ? '' : value).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
        const ownerParts = [cardInfo.card_holder_name, cardInfo.card_bank_name].filter(Boolean);
        const ownerText = ownerParts.join(' — ');
        const cardLine = cardInfo.card_number
            ? `شماره کارت: <span dir="ltr">${cardDigits(cardInfo.card_number)}</span>${ownerText ? ' - ' + esc(ownerText) : ''}`
            : 'شماره کارت فروشنده تنظیم نشده است.';
        const shebaLine = cardInfo.sheba_number
            ? `شماره شبا: <span dir="ltr">${cardDigits(cardInfo.sheba_number)}</span>${ownerText ? ' - ' + esc(ownerText) : ''}`
            : 'شماره شبا فروشنده تنظیم نشده است.';
        const orderDate = fmt(order.created_at);

        const printZoom = items.length > 16 ? 0.72 : items.length > 13 ? 0.8 : items.length > 10 ? 0.9 : 1;

        const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8">
<title>فاکتور فروش #${invoiceNo}</title>
<style>
    @page { size: A5 portrait; margin: 3mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Tahoma, "Segoe UI", Arial, sans-serif; color: #1a1a1a; background: #fff; padding: 3px; font-size: 10.5px; line-height: 1.3; }
    .invoice { width: 100%; max-width: 148mm; margin: 0 auto; border: 1.5px solid #1f3864; background: #fff; }
    .invoice-header { text-align: center; padding: 4px 6px 3px; background: #f7f9fc; border-bottom: 1.5px solid #f5c518; }
    .invoice-header .logo { height: 34px; max-width: 110px; object-fit: contain; }
    .brand-name { font-size: 15px; font-weight: 800; color: #1f3864; letter-spacing: .5px; margin-top: 1px; }
    .head-strip { display: flex; justify-content: space-between; align-items: center; gap: 6px; background: #1f3864; color: #fff; padding: 5px 8px; font-size: 11px; flex-wrap: nowrap; }
    .head-strip .side { font-size: 10.5px; line-height: 1.5; white-space: nowrap; }
    .head-strip .side b { font-size: 12.5px; font-weight: 800; color: #ffe27a; }
    .head-strip .doc-title { background: #f5c518; color: #111; font-weight: 800; font-size: 11.5px; padding: 2px 10px; border-radius: 3px; white-space: nowrap; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 1px 10px; padding: 5px 8px; font-size: 10.5px; border-bottom: 1.5px solid #e6e8ee; }
    .meta-item { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; padding: 1.5px 0; border-bottom: 1px dotted #e1e5ec; min-width: 0; }
    .meta-item .k { color: #1f3864; font-weight: 700; white-space: nowrap; }
    .meta-item .v { color: #222; text-align: left; min-width: 0; word-break: break-word; }
    .table-wrap { width: 100%; overflow: hidden; }
    table { width: 100%; border-collapse: collapse; }
    .items th { background: #1f3864; color: #fff; padding: 3px 3px; font-size: 10px; border: 1px solid #1f3864; white-space: nowrap; }
    .items td { padding: 2.5px 3px; font-size: 10px; border: 1px solid #33415e; vertical-align: middle; }
    .items tbody tr:nth-child(even) td { background: #f5f7fb; }
    .num, .val { white-space: nowrap; direction: ltr; unicode-bidi: isolate; text-align: left; font-variant-numeric: tabular-nums; }
    .money { display: inline-flex; align-items: baseline; gap: 3px; direction: ltr; unicode-bidi: isolate; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .money .amt { font-weight: 600; }
    .money .cur { font-size: 9px; color: #555; }
    .totals { width: 62%; margin-right: auto; margin-top: 5px; border: 1px solid #33415e; }
    .totals td { padding: 3px 6px; font-size: 10.5px; border: 1px solid #33415e; }
    .totals .final { background: #fff3cd; font-weight: bold; font-size: 11.5px; }
    .sign { display: flex; justify-content: space-between; gap: 14px; margin-top: 10px; padding: 0 10px; font-size: 10.5px; color: #333; }
    .sign .box { text-align: center; width: 44%; border-top: 1.5px solid #444; padding-top: 3px; font-weight: bold; }
    .terms { margin: 6px 8px 0; padding: 5px 7px; border: 1px dashed #1f3864; background: #f8fafd; font-size: 9.5px; line-height: 1.55; }
    .terms .card { font-weight: 700; color: #1f3864; font-size: 10px; }
    .terms .legal { color: #333; text-align: justify; margin-top: 3px; }
    .terms .thanks { text-align: center; font-weight: 700; color: #1f3864; margin-top: 3px; }
    .btn-print { display: block; margin: 8px auto; padding: 6px 16px; font-size: 12px; cursor: pointer; background: #1f3864; color: #fff; border: none; border-radius: 6px; }
    @media print { .btn-print { display: none !important; } * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } html, body { width: auto !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; } .invoice { max-width: 100% !important; width: 100% !important; border-width: 1px; page-break-inside: auto; overflow: visible !important; } .table-wrap { overflow: visible !important; } table { width: 100% !important; max-width: 100% !important; table-layout: fixed !important; } td, th { overflow-wrap: break-word; word-break: break-word; } .num, .val, .money { white-space: nowrap !important; word-break: normal !important; overflow-wrap: normal !important; } thead { display: table-header-group; } tfoot { display: table-footer-group; } tr, .totals, .terms, .sign, .meta-item { page-break-inside: avoid; page-break-after: auto; } .items th { font-size: 9px !important; padding: 2px 2px !important; } .items td { font-size: 9px !important; padding: 2px 2px !important; } .totals td { font-size: 9.5px !important; padding: 2px 5px !important; } .terms { font-size: 9px !important; } }
</style>
</head>
<body>
    <button class="btn-print" onclick="window.print()">چاپ فاکتور</button>
    <div class="invoice" style="zoom:${printZoom}">
        <div class="invoice-header">
            <img src="image/sarfactor.jpg" alt="لوگو فاکتور" class="logo"
                 onerror="this.onerror=null;var d=this.dataset;if(!d.f){d.f=1;this.src='image/logo.jpg';}else if(!d.s){d.s=1;this.src='image/log/logo.jpg';}">
            <div class="brand-name">پخش زمانی</div>
        </div>
        <div class="head-strip">
            <div class="side" style="text-align:right;">شماره فاکتور: <b dir="ltr">#${invoiceNo}</b></div>
            <div class="doc-title">فاکتور فروش</div>
            <div class="side" style="text-align:left;">زمان چاپ: <b>${esc(printTime)}</b></div>
        </div>
        <div class="meta">
            <div class="meta-item"><span class="k">نام مشتری:</span><span class="v">${esc(order.customer_name || user.full_name || user.username || '-')}</span></div>
            <div class="meta-item"><span class="k">تلفن:</span><span class="v" dir="ltr">${esc(user.phone || '-')}</span></div>
            <div class="meta-item"><span class="k">شماره سفارش:</span><span class="v" dir="ltr">#${esc(order.id || '-')}</span></div>
            <div class="meta-item"><span class="k">تاریخ فاکتور:</span><span class="v">${esc(orderDate)}</span></div>
            <div class="meta-item"><span class="k">روش پرداخت:</span><span class="v">${esc(payMethod)}</span></div>
            <div class="meta-item"><span class="k">وضعیت:</span><span class="v">${esc(this.getStatusLabel(order.status))}</span></div>
            ${couponCode ? `<div class="meta-item"><span class="k">کد تخفیف:</span><span class="v">${esc(couponCode)}${couponType === 'PRODUCT' && couponProduct ? ' (محصول: ' + esc(couponProduct) + ')' : (couponType === 'ALL' ? ' (کل سبد)' : '')}</span></div>` : ''}
        </div>
        <table class="items">
            <thead>
                <tr>
                    <th style="width:6%;">ردیف</th>
                    <th>نام کالا</th>
                    <th style="width:12%;">نوع بسته</th>
                    <th style="width:10%;">تعداد</th>
                    <th style="width:18%;">قیمت واحد</th>
                    <th style="width:14%;">تخفیف</th>
                    <th style="width:18%;">قیمت کل</th>
                </tr>
            </thead>
            <tbody>${itemRows}</tbody>
        </table>
        <table class="totals">
            <tr><td>جمع کل اقلام:</td><td class="val">${money(subtotal)}</td></tr>
            ${totalsCouponRow}
            <tr><td>هزینه ارسال:</td><td class="val">${shipping === 0 ? 'رایگان' : money(shipping)}</td></tr>
            <tr style="background:#f9f9f9;font-weight:600;"><td>مبلغ کل فاکتور:</td><td class="val">${money(total)}</td></tr>
            <tr><td>پرداختی جدید:</td><td class="val">${money(paid)}</td></tr>
            <tr><td style="color:#d35400;font-weight:600;">مانده بدهی این خرید:</td><td class="val" style="color:#d35400;font-weight:600;">${money(remain)}</td></tr>
            <tr class="final"><td style="color:#c0392b;font-weight:bold;">مانده حساب کل (جمع کل بدهی ها):</td><td class="val final" style="color:#c0392b;font-weight:bold;">${money(totalCustDebt)}</td></tr>
        </table>
        <div class="sign">
            <div class="box">امضای خریدار</div>
            <div class="box">امضا و مهر فروشنده</div>
        </div>
        <div class="terms">
            <div class="card">${cardLine}</div>
            <div class="card">${shebaLine}</div>
            <div class="legal">این فاکتور پس از امضاء اینجانب یا نماینده ام سند تجاری تلقی شده و اجناس این فاکتور را صحیح و سالم تحویل گرفته و متعهد به پرداخت کل مانده حساب می باشم</div>
            <div class="thanks">باتشکر از شما ، پخش زمانی</div>
        </div>
    </div>
</body>
</html>`;

        const win = window.open('', '_blank', 'width=820,height=950');
        if (!win) {
            showAlert('پنجره چاپ باز نشد. لطفاً اجازه باز شدن پنجره (پاپ‌آپ) را بدهید.', 'error');
            return;
        }
        win.document.write(html);
        win.document.close();
        win.focus();
    }

    renderDashboard() {
        this.renderUserInfo();
        this.renderCustomerInfo();
        this.renderRecentOrders();
        this.renderCustomerOrders();
        this.renderCartStatus();
        this.renderAddresses();
        this.renderWishlist();
        this.renderRecommended();
        this.renderCoupons();
        this.renderTracking();
        this.renderReturns();
        this.renderCheques();
        this.renderTickets();
        this.renderFinancial();
        this.renderNotifications();
        this.updateHeader();
    }

    // ========================================
    // رندر اطلاعات کاربری
    // ========================================
    renderUserInfo() {
        if (!this.userData) {
            console.warn('⚠️ No user data to render');
            return;
        }

        const user = this.userData;
        console.log('🔄 Rendering user info:', user);

        const allGrids = document.querySelectorAll('#section-profile .info-grid');
        console.log('📦 Found info-grids:', allGrids.length);

        if (allGrids.length >= 1) {
            const container = allGrids[0];
            const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim() ||
                this.customerData?.full_name || this.customerData?.company_name ||
                user.username || '---';
            container.innerHTML = `
                <div class="info-card">
                    <div class="label">نام و نام خانوادگی</div>
                    <div class="value">${fullName}</div>
                </div>
                <div class="info-card">
                    <div class="label">نام کاربری</div>
                    <div class="value">${user.username || '---'}</div>
                </div>
                <div class="info-card">
                    <div class="label">نقش</div>
                    <div class="value gold">${this.getRoleLabel(user.role)}</div>
                </div>
                <div class="info-card">
                    <div class="label">ایمیل</div>
                    <div class="value">${user.email || 'ثبت نشده'}</div>
                </div>
                <div class="info-card">
                    <div class="label">شماره تماس</div>
                    <div class="value">${user.phone || 'ثبت نشده'}</div>
                </div>
            `;
            console.log('✅ User info grid updated!');
        }

        if (allGrids.length >= 2 && this.customerData) {
            const c = this.customerData;
            const container = allGrids[1];
            container.innerHTML = `
                <div class="info-card" style="grid-column: span 2;">
                    <div class="label">آدرس کامل</div>
                    <div class="value">${c.address || '---'}</div>
                </div>
                <div class="info-card">
                    <div class="label">کد پستی</div>
                    <div class="value">${c.postal_code || '---'}</div>
                </div>
                <div class="info-card">
                    <div class="label">استان / شهر</div>
                    <div class="value">${c.state || '---'} / ${c.city || '---'}</div>
                </div>
            `;
            console.log('✅ Address grid updated!');
        }

        const displayName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim() ||
            this.customerData?.full_name || this.customerData?.company_name || user.username;
        const welcomeEl = document.querySelector('.panel-welcome h2');
        if (welcomeEl) {
            welcomeEl.textContent = `سلام، ${displayName} 👋`;
        }

        const avatarEl = document.querySelector('.panel-avatar');
        if (avatarEl) {
            avatarEl.textContent = displayName?.charAt(0)?.toUpperCase() || 'م';
        }

        this.renderCustomerInfo();
    }

    // ========================================
    // رندر اطلاعات مشتری
    // ========================================
    renderCustomerInfo() {
        if (!this.customerData) return;

        const c = this.customerData;
        console.log('🔄 Rendering customer info:', c);

        const walletSection = document.querySelector('#section-wallet .wallet-balance .balance-number');
        if (walletSection) {
            walletSection.textContent = Math.max(0, Number(c.account_balance || 0)).toLocaleString('fa-IR');
        }

        const balanceBadge = document.querySelector('.panel-badge:first-child');
        if (balanceBadge) {
            balanceBadge.innerHTML = `<i class="fas fa-wallet"></i> مانده حساب: ${this.formatPrice(Math.max(0, Number(c.account_balance || 0)))}`;
        }

        const addressBadge = document.querySelector('.panel-badge:last-child');
        if (addressBadge && c.address) {
            const shortAddr = c.address.length > 20 ? c.address.substring(0, 20) + '...' : c.address;
            addressBadge.innerHTML = `<i class="fas fa-map-pin"></i> ${shortAddr}`;
        }
    }

    // ========================================
    // رندر آدرس‌ها
    // ========================================
    renderAddresses() {
        const container = document.getElementById('addressList');
        if (!container) return;

        if (this.customerData && this.customerData.address) {
            const c = this.customerData;
            const addresses = [{
                id: c.id,
                title: 'آدرس ثبت‌شده',
                full: c.address || 'آدرسی ثبت نشده',
                province: c.state || '…',
                city: c.city || '…',
                postal: c.postal_code || '…',
                phone: c.phone || '—',
                isDefault: true
            }];

            container.innerHTML = addresses.map(addr => `
                <div class="address-card" data-id="${addr.id}">
                    <div class="address-title">
                        <i class="fas fa-home"></i>
                        ${addr.title}
                        ${addr.isDefault ? '<span class="badge-default">پیش‌فرض</span>' : ''}
                    </div>
                    <div class="address-detail">
                        ${addr.full}<br>
                        ${addr.city}، ${addr.province} - کد پستی: ${addr.postal}<br>
                        تلفن: ${addr.phone}
                    </div>
                    <div class="address-actions">
                        <button class="btn-edit-address" data-id="${addr.id}">
                            <i class="fas fa-edit"></i> ویرایش
                        </button>
                    </div>
                </div>
            `).join('');

            container.querySelectorAll('.btn-edit-address').forEach(btn => {
                btn.addEventListener('click', function() {
                    const id = parseInt(this.dataset.id);
                    document.getElementById('addressTitle').value = 'آدرس ثبت‌شده';
                    document.getElementById('addressFull').value = c.address || '';
                    document.getElementById('addressProvince').value = c.state || '';
                    document.getElementById('addressCity').value = c.city || '';
                    document.getElementById('addressPostal').value = c.postal_code || '';
                    document.getElementById('addressPhone').value = c.phone || '';
                    document.getElementById('addressModalOverlay').classList.add('active');
                    document.body.style.overflow = 'hidden';
                });
            });

        } else {
            container.innerHTML = `
                <div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--text-gray);">
                    <i class="fas fa-map-pin" style="font-size:40px;color:var(--mustard-yellow);display:block;margin-bottom:10px;"></i>
                    <p>هیچ آدرسی ثبت نشده است.</p>
                    <p style="font-size:12px;margin-top:8px;color:var(--text-gray);">
                        برای ثبت آدرس، روی دکمه "آدرس جدید" کلیک کنید.
                    </p>
                </div>
            `;
        }
    }

    // ========================================
    // رندر علاقه‌مندی‌ها
    // ========================================
    renderWishlist() {
        const container = document.getElementById('wishlistGrid');
        if (!container) return;

        let wishlistItems = JSON.parse(localStorage.getItem('zamaniWishlist')) || [];

        if (wishlistItems && wishlistItems.length > 0) {
            let html = '';
            wishlistItems.forEach((item, index) => {
                html += `
                    <div class="wishlist-item-card">
                        <div class="wishlist-img" style="background: rgba(255,255,255,0.05); display: flex; align-items: center; justify-content: center; font-size: 48px; color: var(--mustard-yellow);">
                            <img src="${item.image}" alt="${item.name}" style="width:100%;height:100%;object-fit:cover;border-radius:14px 14px 0 0;">
                        </div>
                        <div class="wishlist-info">
                            <div class="wishlist-name">${item.name}</div>
                            <div class="wishlist-price">${item.price} تومان</div>
                            <div class="wishlist-actions">
                                <button class="btn-add-cart-wishlist" data-index="${index}">
                                    <i class="fas fa-shopping-cart"></i> افزودن به سبد خرید
                                </button>
                                <button class="btn-remove-wishlist" data-index="${index}">
                                    <i class="fas fa-trash"></i> حذف
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            });

            container.innerHTML = html;

            container.querySelectorAll('.btn-add-cart-wishlist').forEach(btn => {
                btn.addEventListener('click', function() {
                    const index = parseInt(this.dataset.index);
                    let wishlist = JSON.parse(localStorage.getItem('zamaniWishlist')) || [];
                    const item = wishlist[index];
                    if (item) {
                        let cart = JSON.parse(localStorage.getItem('zamaniCart')) || [];
                        const existing = cart.find(c => c.id === item.id);
                        if (existing) {
                            existing.quantity = (existing.quantity || 1) + 1;
                        } else {
                            cart.push({
                                id: item.id,
                                name: item.name,
                                price: parseInt(item.price.replace(/,/g, '')),
                                image: item.image,
                                quantity: 1,
                                type: 'package'
                            });
                        }
                        localStorage.setItem('zamaniCart', JSON.stringify(cart));
                        
                        if (window.dashboard) {
                            window.dashboard.renderCartStatus();
                        }
                        
                        window.dashboard.showToast(`🛒 ${item.name} به سبد خرید اضافه شد`, 'success');
                    }
                });
            });

            container.querySelectorAll('.btn-remove-wishlist').forEach(btn => {
                btn.addEventListener('click', function() {
                    const index = parseInt(this.dataset.index);
                    if (confirm('آیا از حذف این محصول از علاقه‌مندی‌ها مطمئن هستید؟')) {
                        let wishlist = JSON.parse(localStorage.getItem('zamaniWishlist')) || [];
                        wishlist.splice(index, 1);
                        localStorage.setItem('zamaniWishlist', JSON.stringify(wishlist));
                        
                        if (window.dashboard) {
                            window.dashboard.renderWishlist();
                        }
                        
                        const badge = document.getElementById('wishlistBadge');
                        if (badge) badge.textContent = wishlist.length;
                        
                        window.dashboard.showToast('🗑️ محصول از علاقه‌مندی‌ها حذف شد', 'info');
                    }
                });
            });

        } else {
            container.innerHTML = `
                <div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--text-gray);">
                    <i class="fas fa-heart" style="font-size:48px;color:var(--mustard-yellow);display:block;margin-bottom:10px;"></i>
                    <p>هنوز محصولی به علاقه‌مندی‌ها اضافه نکرده‌اید.</p>
                    <p style="font-size:12px;margin-top:8px;color:var(--text-gray);">
                        برای افزودن محصول به علاقه‌مندی‌ها، به صفحه <a href="index.html" style="color:var(--mustard-yellow);">خانه</a> بروید و روی قلب ❤️ کلیک کنید.
                    </p>
                </div>
            `;
        }

        const badge = document.getElementById('wishlistBadge');
        if (badge) {
            const items = JSON.parse(localStorage.getItem('zamaniWishlist')) || [];
            badge.textContent = items.length;
        }
    }

    // ========================================
    // رندر پیشنهادات
    // ========================================
    renderRecommended() {
        const container = document.getElementById('recommendedGrid');
        if (!container) return;

        const recommendedProducts = [
            { id: 101, name: 'همبرگر ۱۲۵ گرمی ۹۰٪', price: '۱۸۹,۰۰۰', image: '🍔', badge: 'پرفروش' },
            { id: 102, name: 'استیک ۶۰٪', price: '۱۸۹,۰۰۰', image: '🥩', badge: 'پیشنهاد ویژه' },
            { id: 103, name: 'همبرگر ۱۰۰ گرمی ۶۰٪', price: '۹۹,۰۰۰', image: '🍔', badge: 'اقتصادی' },
            { id: 104, name: 'رست بیف ۹۰٪', price: '۲۹۹,۰۰۰', image: '🥩', badge: 'کیفیت عالی' }
        ];

        const wishlist = JSON.parse(localStorage.getItem('zamaniWishlist')) || [];
        const cart = JSON.parse(localStorage.getItem('zamaniCart')) || [];
        const existingIds = new Set([...wishlist.map(i => i.id), ...cart.map(i => i.id)]);
        
        const filteredRecommendations = recommendedProducts.filter(p => !existingIds.has(p.id));

        if (filteredRecommendations.length > 0) {
            let html = '';
            filteredRecommendations.forEach(product => {
                html += `
                    <div class="recommended-card" data-product-id="${product.id}">
                        <div class="rec-img">${product.image}</div>
                        <div class="rec-name">${product.name}</div>
                        <div class="rec-price">${product.price} تومان</div>
                        <span class="rec-badge">${product.badge}</span>
                        <button class="btn-rec-add" data-product-id="${product.id}">
                            <i class="fas fa-shopping-cart"></i> افزودن
                        </button>
                    </div>
                `;
            });

            container.innerHTML = html;

            container.querySelectorAll('.btn-rec-add').forEach(btn => {
                btn.addEventListener('click', function() {
                    const productId = parseInt(this.dataset.productId);
                    const product = recommendedProducts.find(p => p.id === productId);
                    if (product) {
                        let cart = JSON.parse(localStorage.getItem('zamaniCart')) || [];
                        const existing = cart.find(c => c.id === productId);
                        if (existing) {
                            existing.quantity = (existing.quantity || 1) + 1;
                        } else {
                            cart.push({
                                id: productId,
                                name: product.name,
                                price: parseInt(product.price.replace(/,/g, '')),
                                image: product.image,
                                quantity: 1,
                                type: 'package'
                            });
                        }
                        localStorage.setItem('zamaniCart', JSON.stringify(cart));
                        
                        if (window.dashboard) {
                            window.dashboard.renderCartStatus();
                        }
                        
                        window.dashboard.showToast(`🛒 ${product.name} به سبد خرید اضافه شد`, 'success');
                    }
                });
            });

        } else {
            container.innerHTML = `
                <div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--text-gray);">
                    <i class="fas fa-star" style="font-size:40px;color:var(--mustard-yellow);display:block;margin-bottom:10px;"></i>
                    <p>هیچ محصول پیشنهادی موجود نیست.</p>
                    <p style="font-size:12px;margin-top:8px;color:var(--text-gray);">
                        برای دریافت پیشنهادات بهتر، محصولات بیشتری به <a href="index.html" style="color:var(--mustard-yellow);">علاقه‌مندی‌ها</a> اضافه کنید.
                    </p>
                </div>
            `;
        }
    }

    // ========================================
    // رندر کوپن‌ها (واقعی از سمت منشی)
    // ========================================
    renderCoupons() {
        const container = document.getElementById('couponGrid');
        if (!container) return;

        container.innerHTML = `
            <div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--text-gray);">
                <i class="fas fa-spinner fa-spin" style="font-size:36px;display:block;margin-bottom:10px;"></i>
                <p>در حال بارگذاری کوپن‌ها...</p>
            </div>
        `;
        if (typeof apiGet !== 'function') {
            this.renderCouponsEmpty(container);
            return;
        }

        apiGet('products/discounts/?active=true').then(res => {
            let list = [];
            if (res && res.success) {
                list = Array.isArray(res.data) ? res.data :
                       (res.data && Array.isArray(res.data.results) ? res.data.results : []);
            }
            this.renderCouponsList(container, list);
        }).catch(() => {
            this.renderCouponsEmpty(container);
        });
    }

    renderCouponsList(container, list) {
        if (!list || list.length === 0) {
            this.renderCouponsEmpty(container);
            return;
        }

        container.innerHTML = list.map(coupon => {
            const code = coupon.code || '';
            const percent = coupon.percent || 0;
            const isAll = coupon.discount_type === 'ALL' || !coupon.product_name || coupon.product_name === 'همه محصولات';
            const typeLabel = isAll ? 'همه محصولات' : `محصول: ${coupon.product_name}`;
            const endDate = coupon.end_date_shamsi || coupon.end_date || '-';
            return `
                <div class="coupon-card" data-code="${code}">
                    <div class="coupon-code">${code}</div>
                    <div class="coupon-amount">${percent}% تخفیف</div>
                    <div class="coupon-expiry">
                        <i class="fas fa-box"></i> ${typeLabel}
                    </div>
                    <div class="coupon-expiry">
                        <i class="fas fa-calendar"></i> اعتبار تا: ${endDate}
                    </div>
                    <div class="coupon-status active">
                        قابل استفاده
                    </div>
                    <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
                        <button class="btn-use-coupon btn-copy-coupon" data-code="${code}" style="flex:1;background:rgba(212,160,23,0.2);color:var(--mustard-yellow);border:1px solid var(--mustard-yellow);">
                            <i class="fas fa-copy"></i> کپی کد
                        </button>
                        <button class="btn-use-coupon btn-go-cart-coupon" data-code="${code}" style="flex:1;">
                            <i class="fas fa-shopping-cart"></i> استفاده در سبد خرید
                        </button>
                    </div>
                    <div style="font-size:11px;color:var(--text-gray);margin-top:8px;line-height:1.7;">
                        کد را کپی کنید و در سبد خرید به‌صورت دستی اعمال کنید.
                    </div>
                </div>
            `;
        }).join('');

        const copyCode = async (code) => {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
                    await navigator.clipboard.writeText(code);
                    return true;
                }
            } catch (e) {}
            try {
                const ta = document.createElement('textarea');
                ta.value = code;
                ta.setAttribute('readonly', '');
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                ta.setSelectionRange(0, ta.value.length);
                const ok = document.execCommand('copy');
                document.body.removeChild(ta);
                return ok;
            } catch (e) {
                return false;
            }
        };

        container.querySelectorAll('.btn-copy-coupon').forEach(btn => {
            btn.addEventListener('click', async function(e) {
                e.stopPropagation();
                const code = this.dataset.code;
                const ok = await copyCode(code);
                localStorage.setItem('pendingCouponCode', code);
                const oldHtml = this.innerHTML;
                if (ok) {
                    this.innerHTML = '<i class="fas fa-check"></i> کپی شد';
                    setTimeout(() => { this.innerHTML = oldHtml; }, 1800);
                }
                if (typeof showAlert === 'function') {
                    showAlert(`کد تخفیف «${code}» کپی شد. در سبد خرید کد را وارد کنید و دکمه «اعمال» را بزنید.`, ok ? 'success' : 'error');
                }
            });
        });

        container.querySelectorAll('.btn-go-cart-coupon').forEach(btn => {
            btn.addEventListener('click', async function() {
                const code = this.dataset.code;
                const ok = await copyCode(code);
                localStorage.setItem('pendingCouponCode', code);
                if (typeof showAlert === 'function') {
                    showAlert(`کد تخفیف «${code}» آماده شد. در سبد خرید دکمه «اعمال» را بزنید تا تخفیف به‌صورت دستی اعمال شود.`, 'success');
                }
                setTimeout(() => { window.location.href = 'cart.html'; }, 700);
            });
        });

        const badge = document.querySelector('.menu-item[data-section="coupons"] .menu-badge');
        if (badge) badge.textContent = list.length;
    }

    renderCouponsEmpty(container) {
        container.innerHTML = `
            <div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--text-gray);">
                <i class="fas fa-tags" style="font-size:40px;color:var(--mustard-yellow);display:block;margin-bottom:10px;"></i>
                <p>هیچ کوپن تخفیفی دریافت نکرده‌اید.</p>
                <p style="font-size:12px;margin-top:8px;color:var(--text-gray);">
                    کدهای تخفیف توسط پخش‌کننده اعمال می‌شوند.
                </p>
            </div>
        `;
        const badge = document.querySelector('.menu-item[data-section="coupons"] .menu-badge');
        if (badge) badge.textContent = 0;
    }

    // ========================================
    // رندر پیگیری سفارش (هر فاکتور به صورت جداگانه)
    // ========================================
    _trackingEsc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    _trackingStepMeta(order) {
        const status = order.status || 'PENDING';
        const isDelivered = status === 'DELIVERED' || order.delivery_confirmed === true;
        const isCancelled = status === 'CANCELLED' || status === 'REJECTED';
        const now = new Date();
        let shipsAt = null;
        if (order.ships_at) {
            const parsed = new Date(order.ships_at);
            if (!isNaN(parsed.getTime())) shipsAt = parsed;
        }
        if (!shipsAt && order.created_at) {
            const created = new Date(order.created_at);
            if (!isNaN(created.getTime())) {
                shipsAt = new Date(created.getTime());
                shipsAt.setDate(shipsAt.getDate() + 1);
                shipsAt.setHours(12, 0, 0, 0);
            }
        }
        const shipReached = !!shipsAt && now >= shipsAt;
        const shipDateLabel = shipsAt ? this.formatDate(shipsAt) : '—';
        let currentStep = 0;
        let statusInfo = { text: 'در انتظار تایید', class: 'preparing', icon: 'fa-clock' };
        if (isDelivered) {
            currentStep = 3;
            statusInfo = { text: 'تحویل داده شده', class: 'delivered', icon: 'fa-check-circle' };
        } else if (isCancelled) {
            currentStep = -1;
            statusInfo = {
                text: status === 'REJECTED' ? 'رد شده' : 'لغو شده',
                class: 'preparing',
                icon: 'fa-times-circle'
            };
        } else if (status === 'SHIPPED') {
            currentStep = 2;
            statusInfo = { text: 'در حال ارسال', class: 'shipping', icon: 'fa-truck fa-pulse' };
        } else if (['CONFIRMED', 'PREPARING', 'PROCESSING'].indexOf(status) !== -1) {
            currentStep = 1;
            statusInfo = shipReached
                ? { text: 'در حال ارسال', class: 'shipping', icon: 'fa-truck fa-pulse' }
                : { text: 'در انتظار ارسال', class: 'preparing', icon: 'fa-clock' };
        } else if (status === 'AWAITING_APPROVAL') {
            statusInfo = { text: 'در انتظار تأیید پخش کننده', class: 'preparing', icon: 'fa-user-clock' };
        }
        return { status, isDelivered, isCancelled, shipReached, shipDateLabel, currentStep, statusInfo };
    }

    _trackingCardHtml(order) {
        const meta = this._trackingStepMeta(order);
        const esc = (v) => this._trackingEsc(v);
        const invoice = esc(order.invoice_number || ('#' + (order.id || '')));
        const date = esc(this.formatDate ? this.formatDate(order.created_at) : (order.created_at || '—'));
        const items = Array.isArray(order.items) ? order.items : [];
        const itemCount = items.reduce((sum, it) => sum + (parseInt(it.quantity) || 0), 0);
        const canDeliver = ['SHIPPED', 'PREPARING', 'CONFIRMED'].indexOf(String(order.status || '')) !== -1;
        const steps = [
            { label: 'ثبت سفارش', desc: 'سفارش شما ثبت شد', icon: 'fa-clipboard-list', time: date },
            {
                label: 'ارسال',
                desc: meta.shipReached ? 'در حال ارسال به سمت شما' : 'ارسال ۱۲ ظهر روز بعد از خرید',
                icon: 'fa-truck',
                time: meta.shipDateLabel !== '—' ? ('زمان ارسال: ' + esc(meta.shipDateLabel) + ' ساعت ۱۲:۰۰') : 'در انتظار'
            },
            {
                label: 'تحویل',
                desc: 'دریافت توسط مشتری',
                icon: 'fa-home',
                time: meta.isDelivered
                    ? esc(this.formatDate(order.delivered_at || order.updated_at || order.created_at))
                    : (meta.currentStep === 2 ? 'در حال ارسال' : 'در انتظار')
            }
        ];
        const stepParts = [];
        steps.forEach((step, index) => {
            if (index > 0) {
                const connectorIndex = index - 1;
                let connectorClass = '';
                if (!meta.isCancelled) {
                    if (connectorIndex < meta.currentStep) connectorClass = 'done';
                    else if (connectorIndex === meta.currentStep && meta.currentStep < 2) connectorClass = 'partial';
                }
                stepParts.push('<div class="tracking-connector ' + connectorClass + '"><div class="connector-fill"></div></div>');
            }
            let stepClass = '';
            if (!meta.isCancelled) {
                if (index < meta.currentStep) stepClass = 'done';
                else if (index === meta.currentStep && meta.currentStep < 3) stepClass = 'active';
            }
            stepParts.push(
                '<div class="tracking-step-horizontal ' + stepClass + '" data-step="' + (index + 1) + '">'
                + '<div class="step-circle"><i class="fas ' + step.icon + '"></i><span class="step-number">' + (index + 1) + '</span></div>'
                + '<div class="step-label">' + step.label + '</div>'
                + '<div class="step-desc">' + step.desc + '</div>'
                + '<div class="step-time">' + step.time + '</div>'
                + '</div>'
            );
        });
        const buttonLabel = canDeliver ? 'تحویل گرفتم' : 'در انتظار آماده شدن';
        return ''
            + '<div class="tracking-container tracking-card" data-tracking-order="' + esc(order.id) + '">'
            + '<div class="tracking-header-section">'
            + '<div class="order-info">'
            + '<span class="order-id">' + invoice + '</span>'
            + '<span class="order-date"><i class="fas fa-calendar-alt"></i> ' + date + '</span>'
            + '<span class="order-date"><i class="fas fa-truck"></i> ' + (meta.shipDateLabel !== '—' ? ('ارسال: ' + esc(meta.shipDateLabel) + ' ساعت ۱۲:۰۰') : 'ارسال: —') + '</span>'
            + '</div>'
            + '<span class="tracking-status-badge ' + meta.statusInfo.class + '"><i class="fas ' + meta.statusInfo.icon + '"></i> ' + meta.statusInfo.text + '</span>'
            + '</div>'
            + '<div class="tracking-steps-horizontal">' + stepParts.join('') + '</div>'
            + '<div class="tracking-footer-section">'
            + '<div style="display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--text-gray);">'
            + '<span><i class="fas fa-barcode"></i> کد رهگیری: <strong style="color:var(--text-light);">' + esc(order.tracking_code || ('#' + order.id)) + '</strong></span>'
            + '<span><i class="fas fa-boxes"></i> تعداد اقلام: <strong style="color:var(--text-light);">' + itemCount.toLocaleString('fa-IR') + '</strong></span>'
            + '<span><i class="fas fa-wallet"></i> مبلغ: <strong style="color:var(--text-light);">' + this.formatPrice(order.total_price || 0) + '</strong></span>'
            + '</div>'
            + '<button class="deliver-btn confirm-delivery-btn" data-order-id="' + esc(order.id) + '"' + (canDeliver ? '' : ' disabled') + '>'
            + '<i class="fas fa-check-circle"></i> ' + buttonLabel
            + '</button>'
            + '</div>'
            + '</div>';
    }

    _renderDeliveryHistory(orders, container) {
        if (!container) return;
        const esc = (v) => this._trackingEsc(v);
        const delivered = (Array.isArray(orders) ? orders : []).filter((o) => String(o.status || '') === 'DELIVERED' || o.delivery_confirmed === true);
        if (!delivered.length) {
            container.style.display = 'none';
            container.innerHTML = '';
            return;
        }
        container.style.display = '';
        container.innerHTML = ''
            + '<div class="tracking-history-title"><i class="fas fa-history"></i> تاریخچه تحویل گرفته شده ها</div>'
            + '<div class="tracking-history-list">'
            + delivered.map((order) => ''
                + '<div class="tracking-history-item">'
                + '<strong>' + esc(order.invoice_number || ('#' + order.id)) + '</strong>'
                + '<span><i class="fas fa-check-circle"></i> ' + esc(this.formatDate(order.delivered_at || order.updated_at || order.created_at)) + '</span>'
                + '<span class="history-muted">' + this.formatPrice(order.total_price || 0) + '</span>'
                + '</div>'
            ).join('')
            + '</div>';
    }

    _bindTrackingDelivery(order, container) {
        const btn = container.querySelector('.confirm-delivery-btn[data-order-id="' + order.id + '"]');
        if (!btn || btn.disabled) return;
        btn.onclick = async () => {
            if (!confirm('آیا از تحویل گرفتن فاکتور ' + (order.invoice_number || ('#' + order.id)) + ' مطمئن هستید؟')) return;
            const original = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال ثبت...';
            try {
                const response = await apiPost('orders/' + order.id + '/confirm_delivery/');
                if (!response.success) {
                    btn.disabled = false;
                    btn.innerHTML = original;
                    showAlert('❌ خطا در تایید تحویل: ' + (response.data?.error || response.data?.detail || 'خطا'), 'error');
                    return;
                }
                const card = btn.closest('.tracking-card');
                if (card) card.remove();
                showAlert('✅ فاکتور با موفقیت تحویل گرفته شد', 'success');
                await this.loadRecentOrders();
                this.renderTracking();
                this.renderFinancial();
                this.renderCustomerOrders();
            } catch (err) {
                btn.disabled = false;
                btn.innerHTML = original;
                showAlert('❌ خطا در ارتباط با سرور', 'error');
            }
        };
    }

    renderTracking() {
        const container = document.getElementById('trackingOrdersContainer');
        if (!container) return;
        const orders = Array.isArray(this.recentOrders) ? this.recentOrders : [];
        const activeOrders = orders.filter((o) => {
            const status = String(o.status || '');
            return ['DELIVERED', 'CANCELLED', 'REJECTED'].indexOf(status) === -1 && o.delivery_confirmed !== true;
        });
        const deliveredOrders = orders.filter((o) => String(o.status || '') === 'DELIVERED' || o.delivery_confirmed === true);

        if (!activeOrders.length) {
            container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-gray);"><i class="fas fa-box-open" style="font-size:48px;color:var(--mustard-yellow);display:block;margin-bottom:10px;"></i><p>هیچ سفارش در حال پیگیری وجود ندارد.</p></div>';
        } else {
            container.innerHTML = activeOrders.map((o) => this._trackingCardHtml(o)).join('');
            activeOrders.forEach((o) => this._bindTrackingDelivery(o, container));
        }
        this._renderDeliveryHistory(deliveredOrders, document.getElementById('trackingHistoryContainer'));
    }

    _legacyRenderTracking() {
        const container = document.getElementById('trackingStepsContainer');
        const statusBadge = document.getElementById('trackingStatusBadge');
        const orderIdEl = document.querySelector('.tracking-header-section .order-id');
        const orderDateEl = document.querySelector('.tracking-header-section .order-date');
        const trackingCodeEl = document.querySelector('.tracking-footer-section .tracking-code');
        const trackingItemsEl = document.querySelector('.tracking-footer-section .tracking-items');
        const deliverBtn = document.getElementById('deliverBtn');

        if (!container) return;

        const trackingOrderId = localStorage.getItem('zamaniTrackingOrderId');
        let order = null;

        if (trackingOrderId) {
            order = this.recentOrders.find(o => o.id === parseInt(trackingOrderId));
        }

        if (!order && this.recentOrders && this.recentOrders.length > 0) {
            order = this.recentOrders[0];
            localStorage.setItem('zamaniTrackingOrderId', order.id.toString());
        }

        if (order) {
            if (orderIdEl) orderIdEl.textContent = `#${order.id}`;
            if (orderDateEl) {
                const date = this.formatDate(order.created_at);
                orderDateEl.innerHTML = `<i class="fas fa-calendar-alt"></i> ${date}`;
            }

            if (trackingCodeEl) {
                trackingCodeEl.textContent = order.id ? ('#' + order.id) : '—';
            }

            if (trackingItemsEl) {
                const items = Array.isArray(order.items) ? order.items : [];
                const totalItems = items.reduce((sum, it) => sum + (parseInt(it.quantity) || 0), 0);
                trackingItemsEl.textContent = totalItems > 0 ? totalItems.toLocaleString('fa-IR') + ' قلم' : '—';
            }

            const status = order.status || 'PENDING';
            const isDelivered = status === 'DELIVERED' || order.delivery_confirmed === true;
            const isCancelled = status === 'CANCELLED' || status === 'REJECTED';
            const now = new Date();

            let shipsAt = null;
            if (order.ships_at) {
                const parsed = new Date(order.ships_at);
                if (!isNaN(parsed.getTime())) shipsAt = parsed;
            }
            if (!shipsAt && order.created_at) {
                const created = new Date(order.created_at);
                if (!isNaN(created.getTime())) {
                    shipsAt = new Date(created.getTime());
                    shipsAt.setDate(shipsAt.getDate() + 1);
                    shipsAt.setHours(12, 0, 0, 0);
                }
            }
            const shipReached = !!shipsAt && now >= shipsAt;
            const shipDateLabel = shipsAt ? this.formatDate(shipsAt) : '—';

            let currentStep = 0;
            let statusInfo = { text: 'در انتظار تایید', class: 'preparing', icon: 'fa-clock' };

            if (isDelivered) {
                currentStep = 3;
                statusInfo = { text: 'تحویل داده شده', class: 'delivered', icon: 'fa-check-circle' };
            } else if (isCancelled) {
                currentStep = -1;
                statusInfo = {
                    text: status === 'REJECTED' ? 'رد شده' : 'لغو شده',
                    class: 'preparing',
                    icon: 'fa-times-circle'
                };
            } else if (status === 'SHIPPED') {
                currentStep = 2;
                statusInfo = { text: 'در حال ارسال', class: 'shipping', icon: 'fa-truck fa-pulse' };
            } else if (status === 'CONFIRMED' || status === 'PREPARING' || status === 'PROCESSING') {
                currentStep = 1;
                statusInfo = shipReached
                    ? { text: 'در حال ارسال', class: 'shipping', icon: 'fa-truck fa-pulse' }
                    : { text: 'در انتظار ارسال', class: 'preparing', icon: 'fa-clock' };
            } else if (status === 'AWAITING_APPROVAL') {
                statusInfo = { text: 'در انتظار تأیید پخش‌کننده', class: 'preparing', icon: 'fa-user-clock' };
            }

            if (statusBadge) {
                statusBadge.innerHTML = `<i class="fas ${statusInfo.icon}"></i> ${statusInfo.text}`;
                statusBadge.className = `tracking-status-badge ${statusInfo.class}`;
            }

            const orderTimeEls = document.querySelectorAll('.tracking-header-section .order-date');
            if (orderTimeEls[1] && shipsAt) {
                orderTimeEls[1].innerHTML = `<i class="fas fa-truck"></i> ارسال: ${shipDateLabel} ساعت ۱۲:۰۰`;
            }

            const steps = container.querySelectorAll('.tracking-step-horizontal');
            const connectors = container.querySelectorAll('.tracking-connector');

            const orderSteps = [
                { label: 'ثبت سفارش', desc: 'سفارش شما ثبت شد', icon: 'fa-clipboard-list' },
                {
                    label: 'ارسال',
                    desc: shipReached ? 'در حال ارسال به سمت شما' : 'ارسال ۱۲ ظهر روز بعد از خرید',
                    icon: 'fa-truck'
                },
                { label: 'تحویل', desc: 'دریافت توسط مشتری', icon: 'fa-home' }
            ];

            steps.forEach((el, index) => {
                el.classList.remove('done', 'active');

                if (!isCancelled) {
                    if (index < currentStep) {
                        el.classList.add('done');
                    } else if (index === currentStep && currentStep < 3) {
                        el.classList.add('active');
                    }
                }

                const stepData = orderSteps[index] || orderSteps[0];
                const iconEl = el.querySelector('.step-circle i');
                const labelEl = el.querySelector('.step-label');
                const descEl = el.querySelector('.step-desc');
                const timeEl = el.querySelector('.step-time');

                if (iconEl) iconEl.className = `fas ${stepData.icon}`;
                if (labelEl) labelEl.textContent = stepData.label;
                if (descEl) descEl.textContent = stepData.desc;
                if (timeEl) {
                    if (index === 0) {
                        timeEl.textContent = this.formatDate(order.created_at);
                    } else if (index === 1) {
                        timeEl.textContent = shipsAt
                            ? `زمان ارسال: ${shipDateLabel} ساعت ۱۲:۰۰`
                            : 'در انتظار';
                    } else if (isDelivered) {
                        timeEl.textContent = this.formatDate(order.updated_at || order.created_at);
                    } else if (currentStep === 2) {
                        timeEl.textContent = 'در حال ارسال';
                    } else {
                        timeEl.textContent = 'در انتظار';
                    }
                }
            });

            connectors.forEach((el, index) => {
                el.classList.remove('done', 'partial');
                if (isCancelled) return;
                if (index < currentStep) {
                    el.classList.add('done');
                } else if (index === currentStep && currentStep < 2) {
                    el.classList.add('partial');
                }
            });

            if (deliverBtn) {
                if (isDelivered) {
                    deliverBtn.disabled = true;
                    deliverBtn.innerHTML = '<i class="fas fa-check-double"></i> تحویل گرفته شد';
                    deliverBtn.className = 'deliver-btn done';
                } else if (isCancelled) {
                    deliverBtn.disabled = true;
                    deliverBtn.innerHTML = '<i class="fas fa-times-circle"></i> سفارش لغو شده';
                    deliverBtn.className = 'deliver-btn';
                } else {
                    deliverBtn.disabled = false;
                    deliverBtn.innerHTML = '<i class="fas fa-check-circle"></i> تحویل گرفتم';
                    deliverBtn.className = 'deliver-btn';
                    deliverBtn.onclick = async function() {
                        if (!order) return;
                        if (confirm('آیا از دریافت سفارش مطمئن هستید؟')) {
                            try {
                                const response = await apiPost(`orders/${order.id}/confirm_delivery/`);
                                if (response.success) {
                                    showAlert('✅ سفارش با موفقیت تحویل گرفته شد', 'success');
                                    await window.dashboard.loadRecentOrders();
                                    window.dashboard.renderTracking();
                                    window.dashboard.renderFinancial();
                                    window.dashboard.renderCustomerOrders();
                                } else {
                                    showAlert('❌ خطا در تایید دریافت سفارش: ' + (response.data?.error || response.data?.detail || 'خطا'), 'error');
                                }
                            } catch (err) {
                                showAlert('❌ خطا در ارتباط با سرور', 'error');
                            }
                        }
                    };
                }
            }

        } else {
            if (orderIdEl) orderIdEl.textContent = '—';
            if (orderDateEl) orderDateEl.innerHTML = '<i class="fas fa-calendar-alt"></i> —';
            if (trackingCodeEl) trackingCodeEl.textContent = '—';
            if (trackingItemsEl) trackingItemsEl.textContent = '—';
            if (statusBadge) {
                statusBadge.innerHTML = '<i class="fas fa-box-open"></i> بدون سفارش';
                statusBadge.className = 'tracking-status-badge preparing';
            }
            container.innerHTML = `
                <div style="text-align:center;padding:40px;color:var(--text-gray);">
                    <i class="fas fa-box-open" style="font-size:48px;color:var(--mustard-yellow);display:block;margin-bottom:10px;"></i>
                    <p>هیچ سفارشی برای پیگیری وجود ندارد.</p>
                    <p style="font-size:12px;margin-top:8px;color:var(--text-gray);">
                        برای پیگیری سفارش، ابتدا یک سفارش ثبت کنید.
                    </p>
                </div>
            `;
        }
    }

    // ========================================
    // رندر مرجوعی
    // ========================================
    renderReturns() {
        const container = document.getElementById('returnList');
        if (!container) return;

        const returns = this.returnRequests || [];

        if (returns && returns.length > 0) {
            let html = '';
            returns.forEach(item => {
                const statusLabels = {
                    'PENDING': '⏳ در انتظار بررسی',
                    'APPROVED': '✅ تایید شده',
                    'REJECTED': '❌ رد شده',
                    'COMPLETED': '✅ تکمیل شده',
                    'CANCELLED': '❌ لغو شده'
                };
                
                const statusClass = {
                    'PENDING': 'pending',
                    'APPROVED': 'approved',
                    'REJECTED': 'rejected',
                    'COMPLETED': 'completed',
                    'CANCELLED': 'rejected'
                };

                const reasonLabels = {
                    'DEFECTIVE': 'محصول معیوب است',
                    'WRONG': 'محصول اشتباه ارسال شده',
                    'DAMAGED': 'آسیب دیده در حمل و نقل',
                    'EXPIRED': 'تاریخ انقضا گذشته',
                    'OTHER': 'سایر موارد'
                };

                const unitLabels = { 'package': 'بسته', 'carton': 'کارتن' };

                function itemsSummary(it) {
                    const rows = (it.items && it.items.length) ? it.items : [];
                    if (!rows.length) {
                        return (it.product_name || '—') + ' × ' + (it.quantity || 1);
                    }
                    return rows.map(r =>
                        (r.product_name || '—') + ' × ' + (r.quantity || 1) + ' ' + (unitLabels[r.unit] || 'بسته')
                    ).join(' + ');
                }

                html += `
                    <div class="return-item" data-id="${item.id}">
                        <div class="return-info">
                            <div class="return-title">سفارش #${item.order_number} - ${itemsSummary(item)}</div>
                            <div class="return-meta">
                                <span><i class="fas fa-calendar"></i> ${this.formatDate(item.created_at)}</span>
                                <span><i class="fas fa-info-circle"></i> دلیل: ${reasonLabels[item.reason] || item.reason}</span>
                                ${item.image ? `<span><a href="${String(item.image).startsWith('http') ? item.image : (String(typeof API_URL === 'string' ? API_URL.replace(/\/api\/?$/, '') : '') + (String(item.image).startsWith('/') ? '' : '/') + item.image)}" target="_blank" rel="noopener"><i class="fas fa-image"></i> تصویر ارسال‌شده</a></span>` : ''}
                            </div>
                        </div>
                        <span class="return-status ${statusClass[item.status] || 'pending'}">
                            ${statusLabels[item.status] || item.status}
                        </span>
                        <button class="btn-view-return" data-id="${item.id}">مشاهده</button>
                    </div>
                `;
            });

            container.innerHTML = html;

            const dash = this;
            const showReturnDetails = function(item) {
                try {
                    if (!item) {
                        alert('جزئیات این درخواست مرجوعی در دسترس نیست. لطفاً صفحه را یک بار رفرش کنید.');
                        return;
                    }
                    const reasonLabels = {
                        'DEFECTIVE': 'محصول معیوب است',
                        'WRONG': 'محصول اشتباه ارسال شده',
                        'DAMAGED': 'آسیب دیده در حمل و نقل',
                        'EXPIRED': 'تاریخ انقضا گذشته',
                        'OTHER': 'سایر موارد'
                    };
                    const statusLabels = {
                        'PENDING': 'در انتظار بررسی',
                        'APPROVED': 'تایید شده',
                        'REJECTED': 'رد شده',
                        'COMPLETED': 'تکمیل شده',
                        'CANCELLED': 'لغو شده'
                    };
                    const unitLabels = { 'package': 'بسته', 'carton': 'کارتن' };
                    let itemsText = '';
                    (Array.isArray(item.items) ? item.items : []).forEach(r => {
                        itemsText += '• ' + (r.product_name || '—') + ' — ' + (r.quantity || 1) + ' ' + (unitLabels[r.unit] || 'بسته');
                        if (r.replacement_product_name) {
                            itemsText += ' | جایگزین: ' + r.replacement_product_name +
                                ' — ' + (r.replacement_quantity || 0) + ' ' + (unitLabels[r.replacement_unit] || 'بسته');
                        }
                        itemsText += '\n';
                    });
                    if (!itemsText) {
                        itemsText = '• ' + (item.product_name || '—') + ' — ' + (item.quantity || 1) + '\n';
                    }
                    const reviewNote = String(item.review_note || '').trim();
                    const createdAt = (dash && typeof dash.formatDate === 'function') ? dash.formatDate(item.created_at) : (item.created_at || '—');
                    const reviewedAt = item.reviewed_at ? ((dash && typeof dash.formatDate === 'function') ? dash.formatDate(item.reviewed_at) : item.reviewed_at) : '';
                    const resultLabel = statusLabels[item.status] || item.status || '—';
                    const orderNo = (item.order_number != null ? item.order_number : (item.order || '—'));
                    let details = `📋 جزئیات درخواست مرجوعی:\n\n` +
                          `سفارش: #${orderNo}\n` +
                          `اقلام مرجوعی:\n${itemsText}\n` +
                          `دلیل: ${reasonLabels[item.reason] || item.reason || '—'}\n` +
                          `توضیحات: ${item.description || 'ندارد'}\n` +
                          `تاریخ ثبت: ${createdAt}\n` +
                          `وضعیت/نتیجه: ${resultLabel}`;
                    if (reviewNote) {
                        details += `\n\nپیام منشی:\n${reviewNote}`;
                    } else if (item.status && item.status !== 'PENDING') {
                        details += `\n\nپیام منشی:\nثبت نشده`;
                    } else {
                        details += `\n\nپیام منشی:\nهنوز بررسی نشده است`;
                    }
                    if (reviewedAt) {
                        details += `\nتاریخ بررسی: ${reviewedAt}`;
                    }
                    alert(details);
                } catch (e) {
                    console.error('view return error', e);
                    alert('خطا در نمایش جزئیات مرجوعی. لطفاً صفحه را رفرش کنید.');
                }
            };

            container.querySelectorAll('.btn-view-return').forEach(btn => {
                btn.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    const id = btn.dataset.id;
                    const source = Array.isArray(returns) ? returns : [];
                    let item = source.find(r => String(r.id) === String(id));
                    if (!item && dash && Array.isArray(dash.returnRequests)) {
                        item = dash.returnRequests.find(r => String(r.id) === String(id));
                    }
                    showReturnDetails(item);
                });
            });

            if (!container.dataset.returnViewBound) {
                container.dataset.returnViewBound = '1';
                container.addEventListener('click', function(e) {
                    const btn = e.target && e.target.closest ? e.target.closest('.btn-view-return') : null;
                    if (!btn || !container.contains(btn)) return;
                    e.preventDefault();
                    const id = btn.dataset.id;
                    const source = Array.isArray(dash.returnRequests) ? dash.returnRequests : [];
                    const item = source.find(r => String(r.id) === String(id));
                    showReturnDetails(item);
                });
            }

        } else {
            container.innerHTML = `
                <div style="text-align:center;padding:30px;color:var(--text-gray);">
                    <i class="fas fa-undo-alt" style="font-size:40px;color:var(--mustard-yellow);display:block;margin-bottom:10px;"></i>
                    <p>هیچ درخواست مرجوعی ثبت نشده است.</p>
                    <p style="font-size:12px;margin-top:8px;color:var(--text-gray);">
                        برای ثبت درخواست مرجوعی، روی دکمه "درخواست جدید" کلیک کنید.
                    </p>
                </div>
            `;
        }
    }

    // ========================================
    // رندر چک‌ها - فقط از API واقعی
    // ========================================
    renderCheques() {
        const tbody = document.getElementById('chequeTableBody');
        if (!tbody) return;

        const cheques = this.cheques || [];

        if (cheques && cheques.length > 0) {
            let html = '';
            let totalCashed = 0;
            let totalPending = 0;

            cheques.forEach(cheque => {
                const statusLabels = {
                    'PENDING': 'در انتظار بررسی',
                    'APPROVED': 'تایید شده',
                    'REJECTED': 'رد شده',
                    'PAID': 'پرداخت شده'
                };
                
                const statusClass = {
                    'PENDING': 'pending',
                    'APPROVED': 'approved',
                    'REJECTED': 'rejected',
                    'PAID': 'paid'
                };

                if (cheque.status === 'PAID' || cheque.status === 'APPROVED') {
                    totalCashed += Number(cheque.amount);
                } else {
                    totalPending += Number(cheque.amount);
                }

                const info = (cheque.customer_info && typeof cheque.customer_info === 'object')
                    ? cheque.customer_info
                    : (cheque.customer && typeof cheque.customer === 'object' ? cheque.customer : null);
                const issuer = info?.company_name || info?.full_name || cheque.customer_name || '---';
                const regBy = cheque.registered_by_label || (cheque.registered_by === 'CUSTOMER' ? 'مشتری' : 'منشی');
                const imageCell = cheque.image
                    ? `<a href="${this.chequeMediaUrl(cheque.image)}" target="_blank" rel="noopener" title="مشاهده تصویر چک"><img src="${this.chequeMediaUrl(cheque.image)}" alt="چک" style="width:52px;height:34px;object-fit:cover;border-radius:6px;border:1px solid rgba(255,255,255,0.1);" /></a>`
                    : '<span style="color:var(--text-gray);font-size:12px;">—</span>';
                const deleteBtn = cheque.status === 'PENDING'
                    ? `<button class="btn-danger btn-sm delete-cheque" data-id="${cheque.id}" title="حذف چک"><i class="fas fa-trash"></i></button>`
                    : '';
                const actions = `<button class="btn-secondary btn-sm view-cheque" data-id="${cheque.id}">جزئیات</button> ${deleteBtn}`;

                html += `
                    <tr data-status="${cheque.status}">
                        <td>${cheque.check_number || '-'}</td>
                        <td>${this.formatDate(cheque.register_date || cheque.issue_date)}</td>
                        <td>${this.formatPrice(cheque.amount)}</td>
                        <td>${cheque.bank_name || '-'}</td>
                        <td>${issuer}</td>
                        <td>${this.formatDate(cheque.due_date)}</td>
                        <td><span class="cheque-status-badge ${statusClass[cheque.status] || 'pending'}">${cheque.status_label || statusLabels[cheque.status] || cheque.status}</span></td>
                        <td>${regBy}</td>
                        <td>${imageCell}</td>
                        <td>${actions}</td>
                    </tr>
                `;
            });

            tbody.innerHTML = html;

            // به‌روزرسانی آمار
            const total = cheques.length;
            const cashed = cheques.filter(c => c.status === 'PAID' || c.status === 'APPROVED').length;
            const pending = cheques.filter(c => c.status === 'PENDING').length;
            const rejected = cheques.filter(c => c.status === 'REJECTED').length;
            
            const totalEl = document.getElementById('chequeTotalCount');
            const cashedEl = document.getElementById('chequeCashedCount');
            const pendingEl = document.getElementById('chequePendingCount');
            const postdatedEl = document.getElementById('chequePostdatedCount');
            const totalAmountEl = document.getElementById('chequeTotalAmount');
            const cashedAmountEl = document.getElementById('chequeCashedAmount');
            const pendingAmountEl = document.getElementById('chequePendingAmount');
            const badgeEl = document.getElementById('chequeCountBadge');
            
            if (totalEl) totalEl.textContent = total;
            if (cashedEl) cashedEl.textContent = cashed;
            if (pendingEl) pendingEl.textContent = pending;
            if (postdatedEl) postdatedEl.textContent = rejected;
            if (totalAmountEl) totalAmountEl.textContent = this.formatPrice(totalCashed + totalPending);
            if (cashedAmountEl) cashedAmountEl.textContent = this.formatPrice(totalCashed);
            if (pendingAmountEl) pendingAmountEl.textContent = this.formatPrice(totalPending);
            if (badgeEl) badgeEl.textContent = total;

            // رویداد مشاهده جزئیات
            tbody.querySelectorAll('.view-cheque').forEach(btn => {
                btn.addEventListener('click', function() {
                    const id = parseInt(this.dataset.id);
                    const cheque = cheques.find(c => c.id === id);
                    if (cheque) {
                        const statusLabels = {
                            'PENDING': 'در انتظار بررسی',
                            'APPROVED': 'تایید شده',
                            'REJECTED': 'رد شده',
                            'PAID': 'پرداخت شده'
                        };
alert(`📋 جزئیات چک:\n\n` +
                              `شماره: ${cheque.check_number}\n` +
                              `مبلغ: ${this.formatPrice(cheque.amount)}\n` +
                              `بانک: ${cheque.bank_name}\n` +
                              `صاحب چک: ${issuer}\n` +
                              `تاریخ صدور: ${this.formatDate(cheque.issue_date)}\n` +
                              `تاریخ سررسید: ${this.formatDate(cheque.due_date)}\n` +
                              `ثبت توسط: ${regBy}\n` +
                              `وضعیت: ${statusLabels[cheque.status] || cheque.status}`);
                }
            });
        });

        // رویداد حذف چک (فقط چکهای در انتظار)
        tbody.querySelectorAll('.delete-cheque').forEach(btn => {
            btn.addEventListener('click', async function() {
                const id = parseInt(this.dataset.id);
                const cheque = cheques.find(c => c.id === id);
                if (!cheque) return;
                const dash = window.dashboard;
                const amountText = dash ? dash.formatPrice(cheque.amount) : String(Number(cheque.amount).toLocaleString('fa-IR') + ' تومان');
                if (confirm('آیا از حذف این چک اطمینان دارید؟\n' + (cheque.check_number || '') + ' — ' + amountText)) {
                    const res = await apiDelete(`finance/checks/${id}/`);
                    if (res.success) {
                        if (dash) {
                            await dash.loadCheques();
                            dash.renderCheques();
                        }
                        dash?.showToast('چک با موفقیت حذف شد', 'success');
                    } else {
                        dash?.showToast('خطا در حذف چک: ' + (res.data?.detail || res.data?.error || 'خطا'), 'error');
                    }
                }
            });
        });

        } else {
            tbody.innerHTML = `
                <tr>
                    <td colspan="9" style="text-align:center;padding:30px;color:var(--text-gray);">
                        <i class="fas fa-money-check-alt" style="font-size:24px;display:block;margin-bottom:10px;color:var(--mustard-yellow);"></i>
                        هیچ چکی ثبت نشده است.
                        <br>
                        <span style="font-size:12px;margin-top:8px;display:block;color:var(--text-gray);">
                            برای ثبت چک جدید، روی دکمه "افزودن چک" کلیک کنید.
                        </span>
                    </td>
                </tr>
            `;

            const totalEl = document.getElementById('chequeTotalCount');
            const cashedEl = document.getElementById('chequeCashedCount');
            const pendingEl = document.getElementById('chequePendingCount');
            const postdatedEl = document.getElementById('chequePostdatedCount');
            const totalAmountEl = document.getElementById('chequeTotalAmount');
            const cashedAmountEl = document.getElementById('chequeCashedAmount');
            const pendingAmountEl = document.getElementById('chequePendingAmount');
            const badgeEl = document.getElementById('chequeCountBadge');

            if (totalEl) totalEl.textContent = '۰';
            if (cashedEl) cashedEl.textContent = '۰';
            if (pendingEl) pendingEl.textContent = '۰';
            if (postdatedEl) postdatedEl.textContent = '۰';
            if (totalAmountEl) totalAmountEl.textContent = this.formatPrice(0);
            if (cashedAmountEl) cashedAmountEl.textContent = this.formatPrice(0);
            if (pendingAmountEl) pendingAmountEl.textContent = this.formatPrice(0);
            if (badgeEl) badgeEl.textContent = '۰';
        }
    }

    // ========================================
    // بارگذاری تیکت‌ها
    // ========================================
    async loadTickets() {
        const response = await apiGet('tickets/');
        if (response.success) {
            this.tickets = response.data.results || response.data || [];
            console.log('🎫 Tickets:', this.tickets);
            return this.tickets;
        } else {
            console.warn('⚠️ خطا در دریافت تیکت‌ها');
            this.tickets = [];
            return [];
        }
    }

    // ========================================
    // رندر تیکت‌ها
    // ========================================
    renderTickets() {
        const container = document.getElementById('ticketList');
        if (!container) return;

        const tickets = this.tickets || [];
        this.updateTicketStats();

        if (tickets && tickets.length > 0) {
            let html = '';
            const escTicket = (value) => String(value ?? '')
                .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            tickets.forEach(ticket => {
                const preview = (() => {
                    const msgs = Array.isArray(ticket.messages) && ticket.messages.length
                        ? ticket.messages
                        : (ticket.admin_reply || ticket.customer_reply
                            ? [{ sender: (ticket.admin_reply ? 'STAFF' : 'CUSTOMER'), text: ticket.admin_reply || ticket.customer_reply }]
                            : [{ sender: 'CUSTOMER', text: ticket.message || '' }]);
                    const last = msgs[msgs.length - 1];
                    return { text: last.text || '', isStaff: last.sender === 'STAFF' };
                })();

                const statusLabels = {
                    'OPEN': 'باز',
                    'ANSWERED': 'پاسخ داده شده',
                    'CLOSED': 'بسته شده'
                };
                
                const statusClass = {
                    'OPEN': 'processing',
                    'ANSWERED': 'answered',
                    'CLOSED': 'canceled'
                };

                const categoryLabels = {
                    'GENERAL': 'عمومی',
                    'ORDER': 'مشکل سفارش',
                    'PRODUCT': 'سوال درباره محصول',
                    'DELIVERY': 'مشکل ارسال',
                    'PAYMENT': 'مشکل پرداخت',
                    'TECHNICAL': 'مشکل فنی',
                    'SUGGESTION': 'پیشنهاد',
                    'COMPLAINT': 'شکایت'
                };

                html += `
                    <div class="ticket-item" data-ticket="${ticket.id}" data-status="${ticket.status}">
                        <div class="ticket-info">
                            <div class="ticket-title">
                                <i class="fas fa-tag"></i> ${escTicket(ticket.title)}
                                <span style="font-size:11px;font-weight:400;color:var(--mustard-yellow);margin-right:8px;">از طرف: ${escTicket(ticket.sender_label || ticket.user_name || 'مشتری')}</span>
                                ${ticket.recipient_label ? `<span style="font-size:11px;font-weight:400;color:var(--text-gray);margin-right:8px;">به: ${escTicket(ticket.recipient_label)}</span>` : ''}
                            </div>
                            <div class="ticket-meta">
                                <span><i class="fas fa-user"></i> ${escTicket(ticket.sender_label || ticket.user_name || 'مشتری')}</span>
                                <span><i class="fas fa-calendar"></i> ${this.formatDate(ticket.created_at)}</span>
                                <span><i class="fas fa-folder"></i> ${categoryLabels[ticket.category] || ticket.category}</span>
                                <span class="status-badge ${statusClass[ticket.status] || 'processing'}" style="font-size:10px;padding:1px 10px;">
                                    ${statusLabels[ticket.status] || ticket.status}
                                </span>
                            </div>
                            <div style="font-size:13px;color:var(--text-gray);margin-top:4px;max-width:80%;">
                                ${(ticket.message || '').length > 100 ? (ticket.message || '').substring(0, 100) + '...' : (ticket.message || '')}
                            </div>
                            ${preview.isStaff ? `
                                <div style="font-size:12px;color:#4CAF50;margin-top:4px;padding:6px 10px;background:rgba(76,175,80,0.1);border-radius:8px;border-right:3px solid #4CAF50;">
                                    <i class="fas fa-reply"></i> پاسخ: ${preview.text.length > 80 ? preview.text.substring(0, 80) + '...' : preview.text}
                                </div>
                            ` : ''}
                        </div>
                        <div class="ticket-actions">
                            <button class="btn-secondary btn-sm view-ticket" data-ticket="${ticket.id}">مشاهده</button>
                        </div>
                    </div>
                `;
            });

            container.innerHTML = html;

            container.querySelectorAll('.view-ticket').forEach(btn => {
                btn.addEventListener('click', function() {
                    const id = parseInt(this.dataset.ticket);
                    const ticket = tickets.find(t => t.id === id);
                    if (ticket) {
                        openTicketDetail(ticket);
                    }
                });
            });

        } else {
            container.innerHTML = `
                <div style="text-align:center;padding:40px;color:var(--text-gray);">
                    <i class="fas fa-ticket-alt" style="font-size:48px;color:var(--mustard-yellow);display:block;margin-bottom:10px;"></i>
                    <p>هیچ تیکتی ثبت نشده است.</p>
                    <p style="font-size:12px;margin-top:8px;color:var(--text-gray);">
                        برای ارسال تیکت، روی دکمه "تیکت جدید" کلیک کنید.
                    </p>
                </div>
            `;
        }
    }

    // ========================================
    // آمار تیکت‌ها
    // ========================================
    updateTicketStats() {
        const tickets = this.tickets || [];
        const total = tickets.length;
        const answered = tickets.filter(t => t.status === 'ANSWERED').length;
        const open = tickets.filter(t => t.status === 'OPEN').length;
        const closed = tickets.filter(t => t.status === 'CLOSED').length;

        const stats = document.querySelectorAll('.ticket-stat-item .number');
        if (stats[0]) stats[0].textContent = total;
        if (stats[1]) stats[1].textContent = answered;
        if (stats[2]) stats[2].textContent = open;
        if (stats[3]) stats[3].textContent = closed;

        const badge = document.getElementById('ticketCountBadge');
        if (badge) badge.textContent = total;
    }

    // ========================================
    // بارگذاری اعلان‌ها
    // ========================================
    async loadNotifications(page = 1) {
        const requestedPage = Math.max(1, Number(page) || 1);
        const response = await apiGet(`notifications/?page=${requestedPage}&page_size=10`);
        if (response.success) {
            const data = response.data || {};
            this.notifications = Array.isArray(data.results) ? data.results
                : (Array.isArray(data) ? data : []);
            this.notifTotal = Number(data.count || this.notifications.length);
            this.notifPages = Math.max(1, Math.ceil(this.notifTotal / 10));
            this.notifPage = Math.min(requestedPage, this.notifPages);
            await this.loadUnreadCount();
            return this.notifications;
        } else {
            console.warn('⚠️ خطا در دریافت اعلانها');
            this.notifications = [];
            this.notifPage = 1;
            this.notifPages = 1;
            this.notifTotal = 0;
            return [];
        }
    }

    async loadUnreadCount() {
        try {
            const response = await apiGet('notifications/unread_count/');
            this.unreadCount = response && response.success
                ? Number((response.data || {}).count || 0)
                : null;
        } catch (error) {
            this.unreadCount = null;
        }
        this.updateNotificationBadge();
    }

    // ========================================
    // رندر اعلان‌ها
    // ========================================
    renderNotifications() {
        const container = document.getElementById('notifList');
        if (!container) return;

        const notifications = this.notifications || [];

        if (notifications.length > 0) {
            let html = '';
            notifications.forEach(notif => {
                const typeIcon = {
                    'INFO': 'fa-info-circle',
                    'OFFER': 'fa-tag',
                    'WARNING': 'fa-exclamation-triangle',
                    'MESSAGE': 'fa-envelope'
                }[notif.type] || 'fa-bell';

                const isRead = notif.is_read ? 'read' : 'unread';
                
                html += `
                    <div class="notif-item ${isRead}" data-id="${notif.id}" style="${notif.is_read ? 'opacity:0.6;' : ''}">
                        <span class="notif-text">
                            <i class="fas ${typeIcon}"></i>
                            <strong>${notif.title}</strong>
                            <span style="color:var(--text-gray);font-weight:400;display:block;font-size:12px;margin-top:4px;">${notif.message}</span>
                        </span>
                        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                            <span class="notif-time">${this.formatDate(notif.created_at)}</span>
                            <div style="display:flex;gap:4px;">
                                ${!notif.is_read ? `<button class="btn-mark-read btn-secondary btn-sm" data-id="${notif.id}">خوانده شد</button>` : ''}
                                <button class="btn-delete-notif btn-secondary btn-sm" data-id="${notif.id}" style="border-color:#e74c3c;color:#e74c3c;">حذف</button>
                            </div>
                        </div>
                    </div>
                `;
            });

            container.innerHTML = html;

            // رویداد Mark as Read
            container.querySelectorAll('.btn-mark-read').forEach(btn => {
                btn.addEventListener('click', async function(e) {
                    e.stopPropagation();
                    const id = this.dataset.id;
                    await window.dashboard.markNotificationAsRead(id);
                });
            });

            // رویداد Delete
            container.querySelectorAll('.btn-delete-notif').forEach(btn => {
                btn.addEventListener('click', async function(e) {
                    e.stopPropagation();
                    const id = this.dataset.id;
                    await window.dashboard.deleteNotification(id);
                });
            });

        } else {
            container.innerHTML = `
                <div style="text-align:center;padding:40px;color:var(--text-gray);">
                    <i class="fas fa-bell-slash" style="font-size:48px;color:var(--mustard-yellow);display:block;margin-bottom:10px;"></i>
                    <p>هیچ اعلانی وجود ندارد.</p>
                </div>
            `;
            const pagEmpty = document.getElementById('notifPagination');
            if (pagEmpty) pagEmpty.innerHTML = '';
        }

        const pagEl = document.getElementById('notifPagination');
        if (pagEl) {
            const pages = this.notifPages || 1;
            const page = this.notifPage || 1;
            if (pages > 1) {
                let html = `<button type="button" class="prev-btn" data-page="${page > 1 ? page - 1 : 1}" ${page <= 1 ? 'disabled' : ''}>قبلی</button>`;
                for (let i = 1; i <= pages; i++) {
                    if (i === 1 || i === pages || Math.abs(i - page) <= 2) {
                        html += `<button type="button" class="${i === page ? 'active' : ''}" data-page="${i}">${this.toFaNum(i)}</button>`;
                    } else if (i === page - 3 || i === page + 3) {
                        html += '<span style="color:var(--text-gray);padding:0 4px;">…</span>';
                    }
                }
                html += `<button type="button" class="next-btn" data-page="${page < pages ? page + 1 : pages}" ${page >= pages ? 'disabled' : ''}>بعدی</button>`;
                html += `<span class="pagination-info">${this.toFaNum(this.notifTotal)} اعلان</span>`;
                pagEl.innerHTML = html;
            } else {
                pagEl.innerHTML = '';
            }
        }

        // به‌روزرسانی تعداد اعلان‌های خوانده نشده
        this.updateNotificationBadge();
    }

    // ========================================
    // علامت زدن یک اعلان به عنوان خوانده شده
    // ========================================
    async markNotificationAsRead(id) {
        const response = await apiPost(`notifications/${id}/mark_as_read/`);
        if (response.success) {
            await this.loadNotifications(this.notifPage || 1);
            this.renderNotifications();
            showAlert('✅ اعلان به عنوان خوانده شده علامت‌گذاری شد', 'success');
        } else {
            showAlert('❌ خطا در علامت‌گذاری اعلان', 'error');
        }
    }

    // ========================================
    // علامت زدن همه به عنوان خوانده شده
    // ========================================
    async markAllNotificationsAsRead() {
        const response = await apiPost('notifications/mark_all_as_read/');
        if (response.success) {
            await this.loadNotifications(this.notifPage || 1);
            this.renderNotifications();
            showAlert('✅ همه اعلان‌ها به عنوان خوانده شده علامت‌گذاری شدند', 'success');
        } else {
            showAlert('❌ خطا در علامت‌گذاری همه اعلان‌ها', 'error');
        }
    }

    // ========================================
    // حذف یک اعلان
    // ========================================
    async deleteNotification(id) {
        if (!confirm('آیا از حذف این اعلان مطمئن هستید؟')) return;
        
        const response = await apiPost(`notifications/${id}/delete_notification/`);
        if (response.success) {
            await this.loadNotifications(this.notifPage || 1);
            this.renderNotifications();
            showAlert('🗑️ اعلان حذف شد', 'success');
        } else {
            showAlert('❌ خطا در حذف اعلان', 'error');
        }
    }

    // ========================================
    // به‌روزرسانی تعداد اعلان‌های خوانده نشده
    // ========================================
    updateNotificationBadge() {
        const badge = document.getElementById('notificationBadge');
        if (badge) {
            const unreadCount = this.unreadCount != null
                ? this.unreadCount
                : (this.notifications || []).filter(n => !n.is_read).length;
            badge.textContent = unreadCount;
            badge.style.display = unreadCount > 0 ? 'inline-block' : 'none';
        }
    }

    // ========================================
    // رندر سفارش‌ها
    // ========================================
    renderRecentOrders() {
        const tbody = document.getElementById('ordersTableBody');
        if (!tbody) return;

        if (this.recentOrders && this.recentOrders.length > 0) {
            let html = '';
            let totalRemain = 0;

            this.recentOrders.forEach((order) => {
                const paid = order.paid_amount || 0;
                const total = (order.total_price || order.total_amount || 0);
                const remain = this.orderOutstanding(order);
                totalRemain += remain;

                let productNames = [];
                if (order.items && order.items.length > 0) {
                    productNames = order.items.map(item => {
                        const name = item.product?.name || item.product_name || item.name || 'محصول';
                        const unit = item.unit_label || (item.unit === 'carton' ? 'کارتن' : 'بسته');
                        const qty = parseInt(item.quantity) || 0;
                        return qty ? `${name} (${qty.toLocaleString('fa-IR')} ${unit})` : name;
                    });
                }
                
                let description = 'بدون محصول';
                if (productNames.length === 1) {
                    description = productNames[0];
                } else if (productNames.length === 2) {
                    description = `${productNames[0]} و ${productNames[1]}`;
                } else if (productNames.length > 2) {
                    description = `${productNames[0]}، ${productNames[1]} و ${productNames.length - 2} مورد دیگر`;
                }

                html += `
                    <tr data-date="${this.formatDate(order.created_at)}" data-amount="${total}">
                        <td>#${order.id}</td>
                        <td>${this.formatDate(order.created_at)}</td>
                        <td>${description}</td>
                        <td>${this.formatPrice(total)}</td>
                        <td><span class="status-badge ${remain === 0 ? 'paid' : remain > 0 ? 'partial' : 'unpaid'}">${this.formatPrice(paid)}</span></td>
                        <td><span class="remain-amount ${remain === 0 ? 'zero' : 'positive'}">${this.formatPrice(remain)}</span></td>
                        <td><span class="payment-method ${order.payment_method || 'cash'}">${this.getPaymentMethodLabel(order.payment_method)}</span></td>
                        <td><span class="status-badge ${this.statusClass(order.status)}">${this.getStatusLabel(order.status)}</span></td>
                        <td>
                            <button class="btn-secondary btn-sm track-order" data-order-id="${order.id}">
                                <i class="fas fa-map-pin"></i> پیگیری
                            </button>
                            <button class="btn-secondary btn-sm print-order" data-order-id="${order.id}">
                                <i class="fas fa-print"></i> چاپ
                            </button>
                        </td>
                    </tr>
                `;
            });

            html += `
                <tr class="total-remain-row">
                    <td colspan="4" style="text-align:center;color:var(--mustard-yellow);">
                        <i class="fas fa-calculator"></i> جمع کل مانده حساب‌ها
                    </td>
                    <td colspan="6" style="color:var(--mustard-yellow);">
                        <span style="font-size:15px;font-weight:800;" id="ordersTotalRemain">${this.formatPrice(totalRemain)}</span>
                        <span style="font-size:11px;color:var(--text-gray);margin-right:12px;" id="ordersTotalCount">(${this.recentOrders.length} سفارش)</span>
                    </td>
                </tr>
            `;

            tbody.innerHTML = html;
            this.updateOrderStats();

            document.querySelectorAll('.track-order').forEach(btn => {
                btn.addEventListener('click', function() {
                    const orderId = this.dataset.orderId;
                    localStorage.setItem('zamaniTrackingOrderId', orderId);
                    
                    const trackingMenuItem = document.querySelector('.menu-item[data-section="tracking"]');
                    if (trackingMenuItem) {
                        trackingMenuItem.click();
                    }
                    
                    if (window.dashboard) {
                        window.dashboard.renderTracking();
                    }
                    
                    window.dashboard.showToast(`📦 سفارش #${orderId} برای پیگیری انتخاب شد`, 'success');
                });
            });

        } else {
            tbody.innerHTML = `
                <tr>
                    <td colspan="10" style="text-align:center;padding:30px;color:var(--text-gray);">
                        <i class="fas fa-inbox" style="font-size:24px;display:block;margin-bottom:10px;color:var(--mustard-yellow);"></i>
                        هنوز سفارشی ثبت نشده است.
                    </td>
                </tr>
            `;
        }

        document.querySelectorAll('.print-order').forEach(btn => {
            btn.addEventListener('click', function() {
                const orderId = this.dataset.orderId;
                alert(`🖨️ درخواست چاپ فاکتور برای سفارش #${orderId}`);
            });
        });
    }

    // ========================================
    // رندر بخش «سفارشات من» (تأیید/رد شده)
    // ========================================
    renderCustomerOrders(page) {
        const tbody = document.getElementById('customerOrdersTableBody');
        const pager = document.getElementById('customerOrdersPagination');
        if (pager && !pager.dataset.bound) {
            pager.dataset.bound = '1';
            pager.addEventListener('click', (e) => {
                const btn = e.target.closest('.customer-orders-page-btn');
                if (!btn || btn.disabled) return;
                const p = parseInt(btn.getAttribute('data-page') || '1', 10);
                this.renderCustomerOrders(p);
            });
        }
        if (!tbody) return;
        const runningMap = this._runningBalanceMap();

        const approvedStatuses = ['CONFIRMED', 'PREPARING', 'SHIPPED', 'DELIVERED'];
        const rejectedStatuses = ['CANCELLED', 'REJECTED'];

        let orders = (Array.isArray(this.recentOrders) ? this.recentOrders : []).filter(o =>
            approvedStatuses.indexOf(o.status) !== -1 || rejectedStatuses.indexOf(o.status) !== -1
        );

        const statusFilterEl = document.getElementById('customerOrdersStatusFilter');
        const statusFilter = statusFilterEl ? statusFilterEl.value : 'all';
        const searchEl = document.getElementById('customerOrdersSearch');
        const query = searchEl ? searchEl.value.trim() : '';

        const filterKey = statusFilter + '|' + query;
        if (page == null || this._customerOrdersFilterKey !== filterKey) {
            this._customerOrdersPage = 1;
        }
        this._customerOrdersFilterKey = filterKey;

        if (statusFilter === 'approved') {
            orders = orders.filter(o => approvedStatuses.indexOf(o.status) !== -1);
        } else if (statusFilter === 'rejected') {
            orders = orders.filter(o => rejectedStatuses.indexOf(o.status) !== -1);
        }
        if (query) {
            orders = orders.filter(o => String(o.id).includes(query) || String(o.invoice_number || o.tracking_code || '').includes(query));
        }

        const perPage = 6;
        const total = orders.length;
        const pages = Math.max(1, Math.ceil(total / perPage));
        let p = Number(page != null ? page : (this._customerOrdersPage || 1));
        if (!Number.isFinite(p) || p < 1) p = 1;
        if (p > pages) p = pages;
        this._customerOrdersPage = p;

        if (!total) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="13" style="text-align:center;padding:26px;color:var(--text-gray);">
                        <i class="fas fa-inbox" style="font-size:22px;display:block;margin-bottom:8px;color:var(--mustard-yellow);"></i>
                        سفارش مورد نظر یافت نشد.
                    </td>
                </tr>
            `;
            if (pager) { pager.innerHTML = ''; pager.style.display = 'none'; }
            return;
        }

        const startIdx = (p - 1) * perPage;
        const pageOrders = orders.slice(startIdx, startIdx + perPage);

        tbody.innerHTML = pageOrders.map((order, i) => {
            const index = startIdx + i;
            const subtotal = Number(order.subtotal !== undefined ? order.subtotal : (order.total_price || 0));
            const shipping = Number(order.shipping_cost || 0);
            const grand = Number(order.grand_total !== undefined ? order.grand_total : (order.total_price || 0));
            const receipts = this.orderReceipts(order);
            const delivered = order.status === 'DELIVERED' || order.delivery_confirmed === true;

            const remainingRaw = (order.remaining_amount !== undefined && order.remaining_amount !== null)
                ? Number(order.remaining_amount)
                : (order.remaining !== undefined && order.remaining !== null ? Number(order.remaining) : NaN);
            const remainingAmount = Number.isFinite(remainingRaw) ? Math.max(0, Math.round(remainingRaw)) : null;

            const debtRaw = runningMap.has(order.id)
                ? Number(runningMap.get(order.id))
                : ((order.customer_running_balance !== undefined && order.customer_running_balance !== null)
                    ? Number(order.customer_running_balance)
                    : ((order.customer_account_balance !== undefined && order.customer_account_balance !== null)
                        ? Number(order.customer_account_balance)
                        : (order.total_debt !== undefined && order.total_debt !== null ? Number(order.total_debt) : NaN)));
            const totalDebtAmount = Number.isFinite(debtRaw) ? Math.max(0, Math.round(debtRaw)) : null;

            const remainingClass = remainingAmount == null ? '' : (remainingAmount === 0 ? 'zero' : 'positive');
            const remainingCell = remainingAmount == null
                ? '<span style="color:#7f8c8d;">-</span>'
                : `<span class="remain-amount ${remainingClass}">${remainingAmount === 0 ? 'تسویه' : this.formatPrice(remainingAmount)}</span>`;

            const totalDebtClass = totalDebtAmount == null ? '' : (totalDebtAmount === 0 ? 'zero' : 'positive');
            const totalDebtCell = totalDebtAmount == null
                ? '<span style="color:#7f8c8d;">-</span>'
                : `<span class="remain-amount ${totalDebtClass}">${totalDebtAmount === 0 ? 'بدهی ندارد' : this.formatPrice(totalDebtAmount)}</span>`;

            const receiptCell = receipts.length
                ? receipts.slice(0, 2).map(r =>
                    `<a href="${r.url}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;margin:2px;border-radius:8px;background:rgba(52,152,219,0.15);border:1px solid rgba(52,152,219,0.35);color:#3498db;font-size:11px;text-decoration:none;white-space:nowrap;"><i class="fas fa-paperclip"></i> رسید</a>`
                ).join('')
                : '<span style="color:#7f8c8d;">-</span>';

            const deliveryCell = delivered
                ? '<span class="delivery-received"><i class="fas fa-check-circle"></i> تحویل شد</span>'
                : (order.status === 'SHIPPED'
                    ? `<button type="button" class="btn-confirm-delivery" data-order-id="${order.id}" style="background:rgba(46,204,113,0.15);border:1px solid rgba(46,204,113,0.4);color:#2ecc71;padding:6px 10px;border-radius:8px;cursor:pointer;font-size:12px;white-space:nowrap;"><i class="fas fa-check"></i> تایید تحویل</button>`
                    : '<span style="color:#7f8c8d;">-</span>');

            const invoiceNo = '#' + String(order.invoice_number || order.id).replace(/^#/, '');
            return `
                <tr>
                    <td>${index + 1}</td>
                    <td style="color:var(--mustard-yellow);font-weight:700;white-space:nowrap;" dir="ltr">${invoiceNo}</td>
                    <td style="white-space:nowrap;">${this.formatDate(order.created_at)}</td>
                    <td style="color:#f1c40f;font-weight:600;">${this.formatPrice(subtotal)}</td>
                    <td style="color:#3498db;font-weight:600;">${shipping === 0 ? 'رایگان' : this.formatPrice(shipping)}</td>
                    <td style="color:#2ecc71;font-weight:700;">${this.formatPrice(grand)}</td>
                    <td>${remainingCell}</td>
                    <td>${totalDebtCell}</td>
                    <td>${this.getPaymentMethodLabel(order.payment_method)}</td>
                    <td>${receiptCell}</td>
                    <td><span class="status-badge ${this.statusClass(order.status)}">${this.getStatusLabel(order.status)}</span></td>
                    <td>${deliveryCell}</td>
                    <td><button type="button" class="btn-secondary btn-sm print-customer-invoice" data-order-id="${order.id}" title="چاپ فاکتور این سفارش" style="white-space:nowrap;"><i class="fas fa-print"></i> چاپ</button></td>
                </tr>
            `;
        }).join('');

        if (pager) {
            if (pages <= 1) {
                pager.innerHTML = '';
                pager.style.display = 'none';
            } else {
                pager.style.display = 'flex';
                let html = '';
                html += `<button type="button" class="btn-secondary btn-sm customer-orders-page-btn" data-page="${p - 1}" ${p <= 1 ? 'disabled' : ''} style="padding:4px 10px;">قبلی</button>`;
                for (let i = 1; i <= pages; i++) {
                    const active = i === p;
                    html += `<button type="button" class="btn-sm customer-orders-page-btn" data-page="${i}" style="padding:4px 10px;min-width:34px;${active ? 'background:var(--mustard-yellow);color:#1a1a1a;border:none;font-weight:700;' : 'background:rgba(255,255,255,0.06);color:#fff;border:1px solid rgba(255,255,255,0.12);'}">${i}</button>`;
                }
                html += `<button type="button" class="btn-secondary btn-sm customer-orders-page-btn" data-page="${p + 1}" ${p >= pages ? 'disabled' : ''} style="padding:4px 10px;">بعدی</button>`;
                pager.innerHTML = html;
            }
        }

        tbody.querySelectorAll('.print-customer-invoice').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = parseInt(btn.dataset.orderId, 10);
                const order = this.recentOrders.find(o => o.id === id);
                if (order) this.printInvoice(order);
            });
        });

        tbody.querySelectorAll('.btn-confirm-delivery').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = parseInt(btn.dataset.orderId, 10);
                const order = this.recentOrders.find(o => o.id === id);
                if (!order) return;
                if (confirm('آیا تحویل این سفارش را تایید می‌کنید؟')) {
                    try {
                        const response = await apiPost(`orders/${order.id}/confirm_delivery/`);
                        if (response.success) {
                            showAlert('تحویل سفارش با موفقیت ثبت شد', 'success');
                            await this.loadRecentOrders();
                            this.renderCustomerOrders();
                            this.renderTracking();
                            this.renderFinancial();
                        } else {
                            showAlert('خطا در ثبت تحویل سفارش: ' + (response.data?.error || response.data?.detail || 'خطا'), 'error');
                        }
                    } catch (err) {
                        showAlert('خطا در ارتباط با سرور', 'error');
                    }
                }
            });
        });
    }

    orderReceipts(order) {
        const result = [];
        const seen = {};
        const push = (url, name) => {
            if (!url || seen[url]) return;
            seen[url] = true;
            result.push({ url: url, name: name || '' });
        };

        (Array.isArray(order && order.receipts) ? order.receipts : []).forEach(r => push(r.url, r.name));

        (Array.isArray(order && order.payments) ? order.payments : []).forEach(p => {
            if (!p) return;
            if (p.receipt) push(p.receipt, p.receipt_name);
            (Array.isArray(p.receipts_info) ? p.receipts_info : []).forEach(r => push(r.url, r.name));
        });

        return result;
    }
    // ========================================
    // رندر سبد خرید
    // ========================================
    getDashboardCartItems() {
        const rawCart = localStorage.getItem('zamaniCart');
        let cartItems = [];
        try {
            cartItems = rawCart == null ? [] : (JSON.parse(rawCart) || []);
        } catch (e) {
            cartItems = [];
        }
        if (rawCart == null && this.cartData) {
            cartItems = this.cartData.results || this.cartData.items || [];
        }
        return Array.isArray(cartItems) ? cartItems : [];
    }

    getDashboardCartSubtotal(items) {
        const list = Array.isArray(items) ? items : this.getDashboardCartItems();
        return list.reduce((sum, item) => {
            const qty = parseInt(item.quantity || 1) || 1;
            const price = parseInt(item.price || item.unit_price || (item.product && item.product.price) || 0) || 0;
            return sum + (price * qty);
        }, 0);
    }

    _normCouponText(s) {
        const mapFa = '۰۱۲۳۴۵۶۷۸۹';
        const mapAr = '٠١٢٣٤٥٦٧٨٩';
        let out = String(s || '').toLowerCase();
        out = out.replace(/[۰-۹]/g, function(d) { return String(mapFa.indexOf(d)); });
        out = out.replace(/[٠-٩]/g, function(d) { return String(mapAr.indexOf(d)); });
        out = out.replace(/ي/g, 'ی').replace(/ك/g, 'ک');
        out = out.replace(/درصد/g, ' ').replace(/٪/g, ' ').replace(/گرمی/g, ' ').replace(/گرم/g, ' ');
        return out.replace(/[\s\u200c\-_/(){}\[\]؟،,:.|]+/g, '');
    }

    getAppliedCouponDiscount(subtotal, items) {
        const c = this.appliedCoupon;
        const list = Array.isArray(items) ? items : this.getDashboardCartItems();
        const sub = (subtotal != null) ? subtotal : this.getDashboardCartSubtotal(list);
        if (!c || !c.code || sub <= 0) return 0;
        let amount = 0;
        if (c.type === 'ALL') {
            amount = Math.floor(sub * (Number(c.percent) || 0) / 100);
        } else if (c.type === 'PRODUCT') {
            const targetRaw = String(c.productName || '');
            const targetNorm = this._normCouponText(targetRaw);
            const targetNums = targetRaw.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).match(/\d+/g) || [];
            const compactTarget = this._normCouponText(targetRaw.replace(/\d+/g, ''));
            const productSubtotal = list.reduce((sum, item) => {
                const name = item.name || item.product_name || (item.product && item.product.name) || '';
                const nameNorm = this._normCouponText(name);
                if (!targetNorm || !nameNorm) return sum;
                let match = (nameNorm.indexOf(targetNorm) !== -1 || targetNorm.indexOf(nameNorm) !== -1);
                if (!match && targetNums.length) {
                    const nameNums = String(name).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).match(/\d+/g) || [];
                    const sharedNum = targetNums.some(n => nameNums.includes(n));
                    if (sharedNum) {
                        const compactName = this._normCouponText(String(name).replace(/\d+/g, ''));
                        if (compactTarget && compactName && (compactName.indexOf(compactTarget) !== -1 || compactTarget.indexOf(compactName) !== -1)) match = true;
                    }
                }
                if (!match) return sum;
                const qty = parseInt(item.quantity || 1) || 1;
                const price = parseInt(item.price || item.unit_price || (item.product && item.product.price) || 0) || 0;
                return sum + (price * qty);
            }, 0);
            amount = Math.floor(productSubtotal * (Number(c.percent) || 0) / 100);
        }
        return Math.max(0, Math.min(amount, sub));
    }
    updateCartTotalsUI(subtotal, items) {
        const list = Array.isArray(items) ? items : this.getDashboardCartItems();
        const sub = (subtotal != null) ? subtotal : this.getDashboardCartSubtotal(list);
        const discount = this.getAppliedCouponDiscount(sub, list);
        const payable = Math.max(sub - discount, 0);

        const subEl = document.getElementById('dashCartSubtotalAmount');
        const discRow = document.getElementById('dashCartDiscountRow');
        const discEl = document.getElementById('dashCartDiscountAmount');
        const payEl = document.getElementById('dashCartPayableAmount');
        const infoEl = document.getElementById('dashCartCouponInfo');
        const totalEl = document.getElementById('cartTotalAmount');
        const inputEl = document.getElementById('dashCouponInput');
        const removeBtn = document.getElementById('dashRemoveCouponBtn');

        if (subEl) subEl.textContent = this.formatPrice(sub);
        if (payEl) payEl.textContent = this.formatPrice(payable);
        if (discRow) discRow.style.display = discount > 0 ? 'flex' : 'none';
        if (discEl) discEl.textContent = '- ' + this.formatPrice(discount);
        if (totalEl) totalEl.textContent = this.formatPrice(payable);
        if (removeBtn) removeBtn.style.display = (this.appliedCoupon && this.appliedCoupon.code) ? 'inline-flex' : 'none';
        if (inputEl && this.appliedCoupon && this.appliedCoupon.code) inputEl.value = this.appliedCoupon.code;

        if (infoEl) {
            if (this.appliedCoupon && this.appliedCoupon.code && discount > 0) {
                if (this.appliedCoupon.type === 'PRODUCT') {
                    infoEl.style.display = 'block';
                    infoEl.textContent = 'کوپن «' + this.appliedCoupon.code + '» برای محصول «' + (this.appliedCoupon.productName || '-') + '» اعمال شده است. مبلغ ' + this.formatPrice(discount) + ' از هزینه همان محصول کسر می‌شود (در فاکتور چاپی نیز برای همان محصول درج می‌شود).';
                } else {
                    infoEl.style.display = 'block';
                    infoEl.textContent = 'کوپن «' + this.appliedCoupon.code + '» روی کل خرید اعمال شده است. مبلغ ' + this.formatPrice(discount) + ' از مجموع خرید کسر می‌شود (در فاکتور چاپی به‌صورت تخفیف کل ذکر می‌شود).';
                }
            } else if (this.appliedCoupon && this.appliedCoupon.code && discount <= 0) {
                infoEl.style.display = 'block';
                infoEl.textContent = 'کوپن انتخاب‌شده روی اقلام فعلی سبد قابل اعمال نیست.';
            } else {
                infoEl.style.display = 'none';
                infoEl.textContent = '';
            }
        }
        return { subtotal: sub, discount, payable };
    }

    setCartCouponMessage(text, type) {
        const msg = document.getElementById('dashCouponMessage');
        if (!msg) return;
        msg.textContent = text || '';
        if (type === 'success') msg.style.color = '#2ecc71';
        else if (type === 'error') msg.style.color = '#e74c3c';
        else msg.style.color = 'var(--text-gray)';
    }

    async applyDashboardCoupon(codeInput, opts = {}) {
        const silent = !!opts.silent;
        const input = document.getElementById('dashCouponInput');
        const norm = v => String(v == null ? '' : v)
            .replace(/[\u200b-\u200f\u202a-\u202e\ufeff\u00ad\u061c]/g, '')
            .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
            .replace(/[\u06f0-\u06f9]/g, d => String(d.charCodeAt(0) - 0x06f0))
            .replace(/[\u00a0\u2007\u202f]/g, ' ')
            .trim().toUpperCase();
        const code = norm(codeInput || (input ? input.value : ''));
        if (input) input.value = code;
        const items = this.getDashboardCartItems();
        const subtotal = this.getDashboardCartSubtotal(items);

        if (!code) {
            if (!silent) this.setCartCouponMessage('لطفاً کد کوپن را وارد کنید.', 'error');
            return false;
        }
        if (subtotal <= 0) {
            if (!silent) this.setCartCouponMessage('سبد خرید خالی است.', 'error');
            return false;
        }
        if (this._couponApplying) return false;
        this._couponApplying = true;
        try {
            let serverDiscount = null;
            let lookupFailed = false;
            try {
                const res = await apiGet('products/discounts/?code=' + encodeURIComponent(code));
                if (!res.success) {
                    lookupFailed = true;
                } else {
                    const list = (res.data && (res.data.results || res.data)) || [];
                    if (Array.isArray(list) && list.length > 0) {
                        serverDiscount = list.find(d => norm(d.code) === code) || list[0];
                    }
                }
            } catch (e) {
                lookupFailed = true;
                console.warn('dashboard coupon lookup error', e);
            }

            if (lookupFailed) {
                this.appliedCoupon = null;
                this.updateCartTotalsUI(subtotal, items);
                if (!silent) this.setCartCouponMessage('بررسی کد تخفیف ممکن نشد؛ اتصال اینترنت و ورود به حساب خود را بررسی کنید.', 'error');
                return false;
            }

            if (!serverDiscount) {
                this.appliedCoupon = null;
                this.updateCartTotalsUI(subtotal, items);
                if (!silent) this.setCartCouponMessage('کد کوپن نامعتبر است یا قابل استفاده نیست.', 'error');
                return false;
            }

            // اعتبارسنجی وضعیت/تاریخ/استفاده کوپن
            const today = new Date();
            const todayStr = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
            if (serverDiscount.is_active === false) {
                this.appliedCoupon = null;
                this.updateCartTotalsUI(subtotal, items);
                if (!silent) this.setCartCouponMessage('این کد تخفیف غیرفعال است.', 'error');
                return false;
            }
            if (serverDiscount.is_used) {
                this.appliedCoupon = null;
                this.updateCartTotalsUI(subtotal, items);
                if (!silent) this.setCartCouponMessage('این کد تخفیف قبلاً استفاده شده است.', 'error');
                return false;
            }
            if (serverDiscount.start_date && String(serverDiscount.start_date).slice(0, 10) > todayStr) {
                this.appliedCoupon = null;
                this.updateCartTotalsUI(subtotal, items);
                if (!silent) this.setCartCouponMessage('زمان استفاده از این کد تخفیف هنوز شروع نشده است.', 'error');
                return false;
            }
            if (serverDiscount.end_date && String(serverDiscount.end_date).slice(0, 10) < todayStr) {
                this.appliedCoupon = null;
                this.updateCartTotalsUI(subtotal, items);
                if (!silent) this.setCartCouponMessage('این کد تخفیف منقضی شده است.', 'error');
                return false;
            }

            const percent = Number(serverDiscount.percent) || 0;
            const isAll = serverDiscount.discount_type === 'ALL' || !serverDiscount.product_name || serverDiscount.product_name === 'همه محصولات';
            const productName = serverDiscount.product_name || '';
            this.appliedCoupon = {
                code: code,
                percent: percent,
                type: isAll ? 'ALL' : 'PRODUCT',
                productName: isAll ? '' : productName,
            };

            const discount = this.getAppliedCouponDiscount(subtotal, items);
            if (discount <= 0) {
                this.appliedCoupon = null;
                this.updateCartTotalsUI(subtotal, items);
                if (!silent) {
                    if (!isAll) this.setCartCouponMessage('این کوپن برای محصول «' + productName + '» است و روی اقلام سبد شما قابل اعمال نیست.', 'error');
                    else this.setCartCouponMessage('امکان اعمال این کوپن روی سبد فعلی وجود ندارد.', 'error');
                }
                return false;
            }

            this.updateCartTotalsUI(subtotal, items);
            if (!silent) this.setCartCouponMessage('کوپن ' + code + ' با موفقیت اعمال شد (' + percent + '% تخفیف).', 'success');
            return true;
        } finally {
            this._couponApplying = false;
        }
    }

    clearDashboardCoupon(opts = {}) {
        const silent = !!opts.silent;
        this.appliedCoupon = null;
        const input = document.getElementById('dashCouponInput');
        if (input && !opts.keepInput) input.value = '';
        const items = this.getDashboardCartItems();
        this.updateCartTotalsUI(this.getDashboardCartSubtotal(items), items);
        if (!silent) this.setCartCouponMessage('کوپن حذف شد.', '');
    }

    renderCartStatus() {
        const container = document.getElementById('cartItemsList');
        const badge = document.getElementById('cartCountBadge');

        if (!container) return;

        const rawCart = localStorage.getItem('zamaniCart');
        let cartItems = [];
        try {
            cartItems = rawCart == null ? [] : (JSON.parse(rawCart) || []);
        } catch (e) {
            cartItems = [];
        }

        if (rawCart == null && this.cartData) {
            cartItems = this.cartData.results || this.cartData.items || [];
        }

        if (!document.getElementById('cartTypeStyles')) {
            const style = document.createElement('style');
            style.id = 'cartTypeStyles';
            style.textContent = `
                .item-type {
                    font-size: 11px;
                    padding: 2px 10px;
                    border-radius: 20px;
                    display: inline-block;
                    width: fit-content;
                }
                .item-type.package-badge {
                    background: rgba(201, 160, 61, 0.15);
                    color: #c9a03d;
                    border: 1px solid rgba(201, 160, 61, 0.3);
                }
                .item-type.cartoon-badge {
                    background: rgba(230, 126, 34, 0.15);
                    color: #e67e22;
                    border: 1px solid rgba(230, 126, 34, 0.3);
                }
                .cart-item-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 10px 0;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
                    flex-wrap: wrap;
                    gap: 8px;
                }
                .cart-item-row .item-info {
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                    flex: 1;
                    min-width: 120px;
                }
                .cart-item-row .item-name {
                    font-size: 14px;
                    color: var(--text-light);
                }
                .cart-item-row .item-qty {
                    font-size: 13px;
                    color: var(--text-gray);
                }
                .cart-item-row .item-price {
                    font-size: 14px;
                    font-weight: 600;
                    color: var(--mustard-yellow);
                }
                .cart-item-row .item-actions {
                    display: flex;
                    gap: 6px;
                    align-items: center;
                }
                .cart-item-row .item-actions button {
                    padding: 2px 10px;
                    border-radius: 20px;
                    border: none;
                    font-size: 11px;
                    cursor: pointer;
                    transition: 0.3s;
                }
                .cart-item-row .item-actions .btn-qty-local {
                    background: rgba(255, 255, 255, 0.05);
                    color: var(--text-gray);
                }
                .cart-item-row .item-actions .btn-qty-local:hover {
                    background: rgba(255, 255, 255, 0.1);
                }
                .cart-item-row .item-actions .btn-remove-local {
                    background: rgba(231, 76, 60, 0.15);
                    color: #e74c3c;
                }
                .cart-item-row .item-actions .btn-remove-local:hover {
                    background: rgba(231, 76, 60, 0.25);
                }
                @media (max-width: 550px) {
                    .cart-item-row {
                        flex-direction: column;
                        align-items: stretch;
                        gap: 6px;
                    }
                    .cart-item-row .item-info {
                        min-width: auto;
                    }
                    .cart-item-row .item-actions {
                        justify-content: flex-end;
                    }
                }
            `;
            document.head.appendChild(style);
        }

        if (cartItems && cartItems.length > 0) {
            let total = 0;
            let totalQty = 0;

            let html = '';
            cartItems.forEach((item, index) => {
                const qty = item.quantity || 1;
                const price = item.price || item.unit_price || (item.product && item.product.price) || 0;
                const name = item.name || (item.product && item.product.name) || item.product_name || 'محصول';

                const type = item.type || item.unit || 'package';
                const pack = (function() {
                    const explicit = parseInt(item.packPerCarton, 10);
                    if (explicit && explicit > 0) return explicit;
                    if (window.ZamaniProductMap && ZamaniProductMap.ready()) return ZamaniProductMap.packFor(item);
                    return 1;
                })();
                const packNote = pack > 1 ? ' (' + String(pack).replace(/\d/g, function(d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }) + ' بسته)' : '';
                const isCarton = type === 'cartoon' || type === 'carton';
                const typeLabel = isCarton ? '🧺 کارتن' + packNote : '📦 تکی';
                const typeClass = isCarton ? 'cartoon-badge' : 'package-badge';

                const itemTotal = price * qty;
                total += itemTotal;
                totalQty += qty;

                html += `
                    <div class="cart-item-row">
                        <div class="item-info">
                            <span class="item-name">${name}</span>
                            <span class="item-type ${typeClass}">${typeLabel}</span>
                        </div>
                        <span class="item-qty">تعداد: ${qty}</span>
                        <span class="item-price">${this.formatPrice(itemTotal)}</span>
                        <div class="item-actions">
                            <button class="btn-qty-local" data-index="${index}" data-delta="-1"><i class="fas fa-minus"></i></button>
                            <button class="btn-qty-local" data-index="${index}" data-delta="1"><i class="fas fa-plus"></i></button>
                            <button class="btn-remove-local" data-index="${index}"><i class="fas fa-trash"></i></button>
                        </div>
                    </div>
                `;
            });

            container.innerHTML = html;
            if (badge) badge.textContent = totalQty;

            if (this.appliedCoupon && this.appliedCoupon.code) {
                const discount = this.getAppliedCouponDiscount(total, cartItems);
                if (discount <= 0) {
                    const prevCode = this.appliedCoupon.code;
                    this.appliedCoupon = null;
                    this.updateCartTotalsUI(total, cartItems);
                    this.setCartCouponMessage('کوپن «' + prevCode + '» برای سبد فعلی معتبر نیست و حذف شد.', 'error');
                } else {
                    this.updateCartTotalsUI(total, cartItems);
                }
            } else {
                this.updateCartTotalsUI(total, cartItems);
            }

            const dash = this;
            document.querySelectorAll('.btn-qty-local').forEach(btn => {
                btn.addEventListener('click', function() {
                    const index = parseInt(this.dataset.index);
                    const delta = parseInt(this.dataset.delta);
                    let items = cartItems.map(function(item) { return Object.assign({}, item); });
                    if (items[index]) {
                        items[index].quantity = Math.max(1, (items[index].quantity || 1) + delta);
                        localStorage.setItem('zamaniCart', JSON.stringify(items));
                        if (window.dashboard) {
                            window.dashboard.syncCartToServer();
                            window.dashboard.renderCartStatus();
                        } else if (dash) {
                            dash.syncCartToServer();
                            dash.renderCartStatus();
                        }
                    }
                });
            });

            document.querySelectorAll('.btn-remove-local').forEach(btn => {
                btn.addEventListener('click', function() {
                    const index = parseInt(this.dataset.index);
                    if (confirm('آیا از حذف این محصول از سبد خرید مطمئن هستید؟')) {
                        let items = cartItems.map(function(item) { return Object.assign({}, item); });
                        items.splice(index, 1);
                        localStorage.setItem('zamaniCart', JSON.stringify(items));
                        if (window.dashboard) {
                            if (items.length === 0) {
                                window.dashboard.cartData = { results: [] };
                                window.dashboard.cartCount = 0;
                            }
                            window.dashboard.syncCartToServer();
                            window.dashboard.renderCartStatus();
                        } else if (dash) {
                            if (items.length === 0) {
                                dash.cartData = { results: [] };
                                dash.cartCount = 0;
                            }
                            dash.syncCartToServer();
                            dash.renderCartStatus();
                        }
                    }
                });
            });

        } else {
            container.innerHTML = `
                <div style="text-align:center;padding:30px;color:var(--text-gray);">
                    <i class="fas fa-shopping-cart" style="font-size:40px;color:var(--mustard-yellow);display:block;margin-bottom:10px;"></i>
                    <p>سبد خرید شما خالی است.</p>
                    <p style="font-size:12px;margin-top:8px;color:var(--text-gray);">
                        برای افزودن محصول به سبد خرید، به صفحه <a href="index.html" class="shop-link" style="color:var(--mustard-yellow);">فروشگاه</a> بروید.
                    </p>
                </div>
            `;
            if (badge) badge.textContent = '0';
            if (this.appliedCoupon) {
                this.appliedCoupon = null;
            }
            this.updateCartTotalsUI(0, []);
            this.setCartCouponMessage('', '');
        }
    }


    // ========================================
    updateOrderStats() {
        const rows = document.querySelectorAll('#ordersTableBody tr:not(.total-remain-row)');
        let todayTotal = 0, weekTotal = 0, monthTotal = 0, yearTotal = 0;
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const weekStart = new Date(today);
        const weekDay = (today.getDay() === 0) ? 6 : today.getDay() - 1;
        weekStart.setDate(weekStart.getDate() - weekDay);
        const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
        const yearStart = new Date(today.getFullYear(), 0, 1);

        rows.forEach(row => {
            const dateAttr = row.getAttribute('data-date');
            const amountStr = row.getAttribute('data-amount') || row.querySelector('td:nth-child(4)')?.textContent.replace(/,/g, '').replace(' تومان', '');
            const amount = parseInt(amountStr) || 0;
            if (!dateAttr) return;
            const rowDate = this.parsePersianDate(dateAttr);
            if (!rowDate) return;
            if (rowDate >= today) todayTotal += amount;
            if (rowDate >= weekStart) weekTotal += amount;
            if (rowDate >= monthStart) monthTotal += amount;
            if (rowDate >= yearStart) yearTotal += amount;
        });

        const statMap = {
            'orderTodayTotal': todayTotal,
            'orderWeekTotal': weekTotal,
            'orderMonthTotal': monthTotal,
            'orderYearTotal': yearTotal
        };

        Object.entries(statMap).forEach(([id, value]) => {
            const el = document.getElementById(id);
            if (el) el.textContent = this.formatPrice(value);
        });
    }

    // ========================================
    // توابع کمکی
    // ========================================
    updateHeader() {
        if (!this.userData) return;
    }

    getRoleLabel(role) {
        const roles = {
            'CUSTOMER': 'مشتری',
            'DISTRIBUTOR': 'توزیع‌کننده',
            'SECRETARY': 'منشی',
            'ADMIN': 'مدیر',
            'OWNER': 'صاحب شرکت'
        };
        return roles[role] || role || 'کاربر';
    }

    getStatusLabel(status) {
        const statuses = {
            'PENDING': 'در انتظار',
            'AWAITING_APPROVAL': 'در انتظار تأیید پخش‌کننده',
            'CONFIRMED': 'تایید شده',
            'PREPARING': 'در انتظار ارسال',
            'PROCESSING': 'در انتظار ارسال',
            'SHIPPED': 'ارسال شده',
            'DELIVERED': 'تحویل داده شده',
            'REJECTED': 'رد شده',
            'CANCELLED': 'رد / لغو شده',
            'ACTIVE': 'فعال',
            'INACTIVE': 'غیرفعال',
            'PAID': 'پرداخت شده',
            'UNPAID': 'پرداخت نشده',
            'PARTIAL': 'نیمه‌تمام'
        };
        return statuses[status] || status;
    }

    // کلاس CSS وضعیت سفارش (CSS فقط حروف کوچک را استایل می‌دهد)
    statusClass(status) {
        const map = {
            'PENDING': 'pending',
            'AWAITING_APPROVAL': 'awaiting_approval',
            'CONFIRMED': 'confirmed',
            'PREPARING': 'preparing',
            'SHIPPED': 'shipped',
            'DELIVERED': 'delivered',
            'REJECTED': 'rejected',
            'CANCELLED': 'canceled',
            'PAID': 'paid',
            'UNPAID': 'unpaid',
            'PARTIAL': 'partial'
        };
        return map[String(status || '').toUpperCase()] || 'pending';
    }

    // فاکتور رد/لغو شده در جمع خرید و بدهی نمی‌نشیند
    isVoidOrder(order) {
        const status = String((order && order.status) || '').toUpperCase();
        if (status === 'CANCELLED' || status === 'REJECTED' || status === 'RETURNED') return true;
        return !!(order && order.finance_reversed);
    }

    getPaymentMethodLabel(method) {
        const methods = {
            'CASH': 'نقدی',
            'CARD': 'کارت به کارت',
            'ONLINE': 'آنلاین',
            'BALANCE': 'مانده حساب',
            'CHECK': 'پرداخت چکی',
            'WALLET': 'از مانده حساب',
            'CHEQUE': 'چک'
        };
        return methods[method] || method || 'نامشخص';
    }

    formatPrice(price) {
        if (!price && price !== 0) return '۰ تومان';
        return new Intl.NumberFormat('fa-IR').format(price) + ' تومان';
    }

    orderOutstanding(order) {
        if (this.isVoidOrder(order) || order.debt_recorded === false) return 0;
        const remaining = Number(order.remaining_amount);
        if (Number.isFinite(remaining)) return Math.max(remaining, 0);
        return Math.max(Number(order.total_price || 0) - Number(order.paid_amount || 0), 0);
    }

    /** مانده تجمعی خریدها از اولین فاکتور تا آخرین فاکتور (برای همان مشتری) */
    _runningBalanceMap() {
        const map = new Map();
        const sorted = (Array.isArray(this.recentOrders) ? this.recentOrders : [])
            .slice()
            .sort((a, b) => {
                const dateA = new Date(a.created_at || 0).getTime();
                const dateB = new Date(b.created_at || 0).getTime();
                return (dateA - dateB) || ((Number(a.id) || 0) - (Number(b.id) || 0));
            });
        let running = 0;
        sorted.forEach(order => {
            if (!this.isVoidOrder(order) && order.debt_recorded !== false && order.finance_reversed !== true) {
                running += Math.max(this.orderOutstanding(order), 0);
            }
            map.set(order.id, running);
        });
        return map;
    }

    // ========================================
    // تقویم شمسی برای فیلترهای تاریخ
    // ========================================
    jalaliEnhanceCust() {
        const toFaD = (v) => String(v == null ? '' : v).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
        let jCalFmt = null;
        try {
            jCalFmt = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });
        } catch (e) { jCalFmt = null; }
        const jDateParts = (d) => {
            if (!jCalFmt) return [d.getFullYear(), d.getMonth() + 1, d.getDate()];
            const p = {};
            jCalFmt.formatToParts(d).forEach((x) => {
                if (x.type === 'year' || x.type === 'month' || x.type === 'day') p[x.type] = Number(x.value);
            });
            return [p.year, p.month, p.day];
        };
        const jMonths = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
        const jMonthTitle = (jy, jm) => toFaD(jy) + ' ' + (jMonths[jm - 1] || '');
        const gregOfJalali = (jy, jm) => {
            let g = new Date(Date.UTC(jy + 621, 2, 20));
            let cur;
            for (let iter = 0; iter < 6; iter++) {
                cur = jDateParts(g);
                if (cur[0] < jy || (cur[0] === jy && cur[1] < jm)) {
                    const monthsAhead = (jy - cur[0]) * 12 + (jm - cur[1]);
                    if (monthsAhead > 1) {
                        g = new Date(g.getTime() + Math.round(monthsAhead * 30.44) * 86400000);
                        continue;
                    }
                    let guard1 = 0;
                    while ((cur[0] < jy || (cur[0] === jy && cur[1] < jm)) && guard1++ < 400) {
                        g = new Date(g.getTime() + 86400000);
                        cur = jDateParts(g);
                    }
                }
                let guard2 = 0;
                while ((cur[0] > jy || (cur[0] === jy && cur[1] > jm)) && guard2++ < 400) {
                    g = new Date(g.getTime() - 86400000);
                    cur = jDateParts(g);
                }
                break;
            }
            cur = jDateParts(g);
            let guard3 = 0;
            while (cur[2] !== 1 && guard3++ < 40) {
                g = new Date(g.getTime() - 86400000);
                cur = jDateParts(g);
            }
            return g;
        };
        const jMonthLen = (jy, jm) => {
            if (jm <= 6) return 31;
            const ny = jm === 12 ? jy + 1 : jy;
            const nm = jm === 12 ? 1 : jm + 1;
            return Math.round((gregOfJalali(ny, nm).getTime() - gregOfJalali(jy, jm).getTime()) / 86400000);
        };
        document.querySelectorAll('input[type="date"]').forEach((inp) => {
            if (inp.closest('.jdate-wrap')) return;
            const wrap = document.createElement('div');
            wrap.className = 'jdate-wrap';
            inp.parentNode.insertBefore(wrap, inp.nextSibling);
            wrap.appendChild(inp);
            inp.style.display = 'none';
            const show = document.createElement('input');
            show.type = 'text';
            show.className = 'jdate-input';
            show.readOnly = true;
            show.placeholder = 'انتخاب تاریخ شمسی';
            const calIcon = document.createElement('span');
            calIcon.className = 'jcal-icon';
            calIcon.textContent = '📅';
            const pop = document.createElement('div');
            pop.className = 'jcal-pop';
            wrap.appendChild(show);
            wrap.appendChild(calIcon);
            wrap.appendChild(pop);
            const todayJ = jDateParts(new Date());
            const state = { jy: todayJ[0], jm: todayJ[1], open: false };
            const syncDisplay = () => {
                const m = String(inp.value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
                if (m) {
                    const j = jDateParts(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
                    show.value = jMonthTitle(j[0], j[1]) + ' ' + toFaD(j[2]);
                } else {
                    show.value = '';
                }
            };
            const close = () => { state.open = false; pop.classList.remove('open'); };
            const build = () => {
                const len = jMonthLen(state.jy, state.jm);
                const firstG = gregOfJalali(state.jy, state.jm);
                const firstCol = (firstG.getUTCDay() + 1) % 7;
                const cols = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
                let cell = '';
                for (let i = 0; i < firstCol; i++) cell += '<span></span>';
                for (let d = 1; d <= len; d++) {
                    const isToday = d === todayJ[2] && state.jy === todayJ[0] && state.jm === todayJ[1];
                    cell += '<span class="jcal-day' + (isToday ? ' today' : '') + '" data-d="' + d + '">' + toFaD(d) + '</span>';
                }
                const yFrom = todayJ[0] - 30;
                const yTo = todayJ[0] + 5;
                let yearCells = '';
                for (let y = yTo; y >= yFrom; y--) {
                    yearCells += '<span class="jcal-year' + (y === state.jy ? ' active' : '') + '" data-y="' + y + '">' + toFaD(y) + '</span>';
                }
                pop.innerHTML = '<div class="jcal-nav"><button type="button" class="jcal-prev">‹</button><button type="button" class="jcal-title-btn">' + jMonthTitle(state.jy, state.jm) + '</button><button type="button" class="jcal-next">›</button></div>'
                    + '<div class="jcal-years">' + yearCells + '</div>'
                    + '<div class="jcal-grid">' + cols.map((c) => '<span class="jcal-head">' + c + '</span>').join('') + cell + '</div>';
            };
            wrap.addEventListener('click', (e) => {
                const navBtn = e.target.closest('.jcal-prev, .jcal-next');
                const day = e.target.closest('.jcal-day');
                const titleBtn = e.target.closest('.jcal-title-btn');
                const yearBtn = e.target.closest('.jcal-year');
                if (state.open && yearBtn) {
                    state.jy = Number(yearBtn.dataset.y);
                    pop.classList.remove('show-years');
                    build();
                    e.stopPropagation();
                    return;
                }
                if (state.open && titleBtn) {
                    pop.classList.toggle('show-years');
                    e.stopPropagation();
                    return;
                }
                if (state.open && navBtn) {
                    if (navBtn.classList.contains('jcal-prev')) {
                        state.jm--;
                        if (state.jm < 1) { state.jm = 12; state.jy--; }
                    } else {
                        state.jm++;
                        if (state.jm > 12) { state.jm = 1; state.jy++; }
                    }
                    build();
                    e.stopPropagation();
                    return;
                }
                if (state.open && day) {
                    const dd = Number(day.dataset.d);
                    const base = gregOfJalali(state.jy, state.jm);
                    const sel = new Date(base.getTime() + (dd - 1) * 86400000);
                    inp.value = sel.toISOString().slice(0, 10);
                    syncDisplay();
                    close();
                    inp.dispatchEvent(new Event('change', { bubbles: true }));
                    e.stopPropagation();
                    return;
                }
                if (state.open) { close(); e.stopPropagation(); return; }
                const curM = String(inp.value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
                if (curM) {
                    const cj = jDateParts(new Date(Date.UTC(Number(curM[1]), Number(curM[2]) - 1, Number(curM[3]))));
                    state.jy = cj[0];
                    state.jm = cj[1];
                } else {
                    state.jy = todayJ[0];
                    state.jm = todayJ[1];
                }
                build();
                state.open = true;
                pop.classList.add('open');
                e.stopPropagation();
            });
            syncDisplay();
        });
        document.addEventListener('click', () => {
            document.querySelectorAll('.jcal-pop.open').forEach((pop) => pop.classList.remove('open'));
        });
        window.jalaliSyncCust = () => {
            document.querySelectorAll('.jdate-wrap input[type="date"]').forEach((inp) => {
                const show = inp.parentNode.querySelector('.jdate-input');
                if (!show) return;
                const m = String(inp.value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
                if (m) {
                    const j = jDateParts(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
                    show.value = jMonthTitle(j[0], j[1]) + ' ' + toFaD(j[2]);
                } else {
                    show.value = '';
                }
            });
        };
    }

    chequeMediaUrl(path) {
        if (!path) return '';
        if (/^https?:\/\//.test(path)) return path;
        let base = '';
        try {
            base = (typeof API_URL === 'string' ? API_URL : '').replace(/\/api\/?$/, '');
        } catch (e) { /* noop */ }
        return base + (path.startsWith('/') ? path : '/' + path);
    }

    toFaNum(value) {
        return String(value ?? '').replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    }

    formatDate(dateString) {
        if (!dateString) return '---';
        try {
            const date = new Date(dateString);
            return date.toLocaleDateString('fa-IR', {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit'
            });
        } catch {
            return dateString;
        }
    }

    parsePersianDate(dateStr) {
        const parts = dateStr.split('/');
        if (parts.length !== 3) return null;
        try {
            const year = parseInt(parts[0]) + 621;
            const month = parseInt(parts[1]) - 1;
            const day = parseInt(parts[2]);
            return new Date(year, month, day);
        } catch {
            return null;
        }
    }

    hideLoader() {
        const loader = document.querySelector('.loader-overlay');
        if (loader) {
            loader.style.opacity = '0';
            setTimeout(() => {
                loader.style.display = 'none';
            }, 300);
        }
    }

    showToast(message, type = 'info') {
        if (typeof showAlert === 'function') {
            showAlert(message, type);
        } else {
            alert(message);
        }
    }
}

// ========================================
// راه‌اندازی خودکار داشبورد
// ========================================

document.addEventListener('DOMContentLoaded', function() {
    console.log('🚀 Dashboard Auto-Init Started...');
    
    const token = getAccessToken();
    console.log('🔑 Token:', token ? '✅ موجود' : '❌ وجود ندارد');
    
    if (!token) {
        console.warn('⛔ No token, redirecting to login...');
        window.location.href = 'log.html';
        return;
    }

    try {
        window.dashboard = new Dashboard();
        console.log('✅ Dashboard initialized successfully!');
        
        // ========================================
        // رویداد دکمه "همه خوانده شد"
        // ========================================
        const markAllReadBtn = document.getElementById('markAllReadBtn');
        if (markAllReadBtn) {
            markAllReadBtn.addEventListener('click', async function() {
                if (window.dashboard) {
                    await window.dashboard.markAllNotificationsAsRead();
                }
            });
        }

        const notifPag = document.getElementById('notifPagination');
        if (notifPag) {
            notifPag.addEventListener('click', async function(e) {
                const btn = e.target.closest('button[data-page]');
                if (!btn || btn.disabled || !window.dashboard) return;
                const page = parseInt(btn.getAttribute('data-page'), 10);
                if (!page || page === window.dashboard.notifPage) return;
                await window.dashboard.loadNotifications(page);
                window.dashboard.renderNotifications();
            });
        }
        
    } catch (error) {
        console.error('❌ Dashboard init error:', error);
    }
});

// ========================================
// نمایش جزئیات تیکت
// ========================================
function openTicketDetail(ticket) {
    const detail = document.getElementById('ticketDetail');
    const title = document.getElementById('detailTitle');
    const messages = document.getElementById('detailMessages');
    const replyInput = document.getElementById('replyInput');
    const sendReplyBtn = document.getElementById('sendReplyBtn');

    if (!detail || !title || !messages) return;

    const categoryLabels = {
        'GENERAL': 'عمومی',
        'ORDER': 'مشکل سفارش',
        'PRODUCT': 'سوال درباره محصول',
        'DELIVERY': 'مشکل ارسال',
        'PAYMENT': 'مشکل پرداخت',
        'TECHNICAL': 'مشکل فنی',
        'SUGGESTION': 'پیشنهاد',
        'COMPLAINT': 'شکایت'
    };

    const statusLabels = {
        'OPEN': 'باز',
        'ANSWERED': 'پاسخ داده شده',
        'CLOSED': 'بسته شده'
    };

    const escTitle = (text) => String(text === null || text === undefined ? '' : text)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const senderLabel = ticket.sender_label || ticket.user_name || 'مشتری';

    title.innerHTML = `
        <i class="fas fa-ticket-alt"></i> ${escTitle(ticket.title)}
        <span style="display:block;font-size:12px;font-weight:400;color:var(--mustard-yellow);margin-top:4px;">از طرف: ${escTitle(senderLabel)}</span>
        ${ticket.direction_label ? `<span style="display:block;font-size:11px;font-weight:400;color:var(--text-gray);margin-top:2px;">${escTitle(ticket.direction_label)}</span>` : ''}
        <span style="font-size:12px;font-weight:400;color:var(--text-gray);margin-right:12px;">
            ${escTitle(categoryLabels[ticket.category] || ticket.category)} | 
            وضعیت: ${escTitle(statusLabels[ticket.status] || ticket.status)}
        </span>
    `;

    const fmt = (d) => window.dashboard ? window.dashboard.formatDate(d) : d;
    const esc = (text) => String(text === null || text === undefined ? '' : text)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    const items = [];

    const mediaHost = () => {
        let base = '';
        try {
            base = (typeof API_URL === 'string' ? API_URL : '').replace(/\/api\/?$/, '');
        } catch (e) { /* noop */ }
        return base;
    };
    const attachmentBlock = (att) => {
        if (!att || !att.url) return '';
        const full = /^https?:\/\//.test(att.url) ? att.url : mediaHost() + (att.url.startsWith('/') ? att.url : '/' + att.url);
        const isImage = /\.(png|jpe?g|gif|webp|bmp|svg|heic|avif|jpg)$/i.test(att.name || '');
        const link = `<div class="ticket-attach"><a href="${esc(full)}" target="_blank" rel="noopener"><i class="fas ${isImage ? 'fa-image' : 'fa-paperclip'}"></i> ${esc(att.name || 'پیوست')}</a></div>`;
        if (!isImage) return link;
        return `<div class="ticket-attach-img"><a href="${esc(full)}" target="_blank" rel="noopener"><img src="${esc(full)}" alt="${esc(att.name || '')}" /></a></div>`;
    };

    if (Array.isArray(ticket.messages) && ticket.messages.length > 0) {
        ticket.messages.forEach(msg => {
            const isStaff = msg.sender === 'STAFF';
            items.push({
                type: isStaff ? 'admin' : 'user',
                name: msg.sender_label || msg.sender_name || (isStaff ? 'پشتیبانی' : (ticket.user_name || 'شما')),
                text: msg.text || '',
                attaches: Array.isArray(msg.attachments) ? msg.attachments.map(attachmentBlock).join('') : '',
                time: fmt(msg.created_at)
            });
        });
    } else {
        items.push({
            type: 'user',
            name: ticket.sender_label || ticket.user_name || 'شما',
            text: ticket.message,
            attaches: '',
            time: fmt(ticket.created_at)
        });
        if (ticket.admin_reply) {
            items.push({ type: 'admin', name: 'پشتیبانی', text: ticket.admin_reply, attaches: '', time: fmt(ticket.admin_replied_at) });
        }
        if (ticket.customer_reply) {
            items.push({ type: 'user', name: ticket.sender_label || ticket.user_name || 'شما', text: ticket.customer_reply, attaches: '', time: fmt(ticket.customer_replied_at) });
        }
    }

    messages.innerHTML = items.map(m => `
        <div class="ticket-msg ${m.type}">
            <strong>${esc(m.name)}</strong><br>
            ${esc(m.text).replace(/\n/g, '<br>')}
            ${m.attaches}
            <div class="msg-meta">
                <span>${m.time}</span>
            </div>
        </div>
    `).join('') || '<div style="text-align:center;color:var(--text-gray);padding:20px;">هیچ پیامی وجود ندارد</div>';

    messages.scrollTop = messages.scrollHeight;

    detail.classList.add('active');

    const closeDetailBtn = document.getElementById('closeDetailBtn');
    if (closeDetailBtn) {
        closeDetailBtn.onclick = function() {
            detail.classList.remove('active');
        };
    }

    const closeTicketBtn = document.getElementById('closeTicketBtn');
    if (closeTicketBtn) {
        closeTicketBtn.onclick = async function() {
            if (!confirm('آیا از بستن این تیکت مطمئن هستید؟')) return;
            closeTicketBtn.disabled = true;
            const res = await apiPost(`tickets/${ticket.id}/close/`, {});
            closeTicketBtn.disabled = false;
            if (res && res.success) {
                showAlert('✅ تیکت بسته شد', 'success');
                detail.classList.remove('active');
                if (window.dashboard) {
                    await window.dashboard.loadTickets();
                    window.dashboard.renderTickets();
                }
            } else {
                showAlert('❌ خطا در بستن تیکت', 'error');
            }
        };
    }

    sendReplyBtn.onclick = async function() {
        const reply = replyInput.value.trim();
        const replyFilesInput = document.getElementById('replyAttachmentsInput');
        const files = replyFilesInput && replyFilesInput.files ? Array.from(replyFilesInput.files) : [];
        if (!reply && !files.length) {
            showAlert('⚠️ لطفاً متن پاسخ یا فایل پیوست را وارد کنید', 'error');
            return;
        }

        const formData = new FormData();
        if (reply) formData.append('reply_message', reply);
        files.forEach(function(file) {
            formData.append('attachments', file, file.name);
        });

        const response = await apiUpload(`tickets/${ticket.id}/reply/`, formData);

        if (response.success) {
            showAlert('✅ پاسخ شما ارسال شد', 'success');
            replyInput.value = '';
            if (replyFilesInput) replyFilesInput.value = '';
            if (window.dashboard) {
                await window.dashboard.loadTickets();
                window.dashboard.renderTickets();
                const updatedTicket = window.dashboard.tickets.find(t => t.id === ticket.id);
                if (updatedTicket) {
                    openTicketDetail(updatedTicket);
                }
            }
        } else {
            showAlert('❌ خطا در ارسال پاسخ', 'error');
        }
    };

    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
