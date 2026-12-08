// ========================================
// ZAMANI - Secretary Panel (پنل منشی)
// ========================================

class SecretaryPanel {
    constructor() {
        this.dashboardData = null;
        this.customers = [];
        this.orders = [];
        this.purchases = [];
        this.tickets = [];
        this.products = [];
        this.distributors = [];
        this.transactions = [];
        this.checks = [];
        this._checksPage = 1;
        this._checksQuery = '';
        this.inventory = [];
        this.notifications = [];
        this.notifPage = 1;
        this.smsHistory = [];
        this.smsHistoryPage = 1;
        this.smsHistoryPages = 1;
        this.smsHistoryTotal = 0;
        this._replyFiles = [];
        this._addingDistributor = false;
        
        this.init();
    }

    // ========================================
    // INIT
    // ========================================

    async init() {
        const token = localStorage.getItem('access_token');
        if (!token) {
            window.location.href = 'log.html';
            return;
        }

        await this.loadAllData();
        this.setupEventListeners();
    }

    // ========================================
    // LOAD ALL DATA
    // ========================================

    async loadAllData() {
        try {
            await Promise.all([
                this.loadDashboard(),
                this.loadCustomers(),
                this.loadOrders(),
                this.loadPurchases(),
                this.loadTickets(),
                this.loadProducts(),
                this.loadDistributors(),
                this.loadTransactions(),
                this.loadChecks(),
                this.loadInventory(),
                this.loadNotifications(),
                this.loadSmsHistory()
            ]);
            
            this.renderAll();
            console.log('✅ تمام داده‌ها بارگذاری شدند');
        } catch (error) {
            console.error('❌ خطا در بارگذاری داده‌ها:', error);
            this.showError('خطا در بارگذاری داده‌ها. لطفاً صفحه را مجدداً بارگذاری کنید.');
        }
    }

    // ========================================
    // LOAD: DASHBOARD
    // ========================================

    async loadDashboard(opts) {
        try {
            const o = opts || {};
            let endpoint = 'dashboard/';
            if (o.chart_period) {
                endpoint += '?chart_period=' + encodeURIComponent(o.chart_period);
            }
            const response = await apiGet(endpoint);
            if (response.success) {
                this.dashboardData = response.data;
            } else {
                console.error('خطا در دریافت داشبورد:', response.data);
            }
        } catch (error) {
            console.error('Error loading dashboard:', error);
        }
    }

    // ========================================
    // LOAD: CUSTOMERS
    // ========================================

    async loadCustomers() {
        try {
            const response = await apiGet('customers/?page_size=100');
            if (response.success) {
                this.customers = Array.isArray(response.data.results) ? response.data.results : 
                               Array.isArray(response.data) ? response.data : [];
            } else {
                console.error('خطا در دریافت مشتریان:', response.data);
            }
        } catch (error) {
            console.error('Error loading customers:', error);
        }
    }

    // ========================================
    // LOAD: ORDERS
    // ========================================

    async loadOrders() {
        try {
            const response = await apiGet('orders/?page_size=500');
            if (response.success) {
                this.orders = Array.isArray(response.data.results) ? response.data.results : 
                            Array.isArray(response.data) ? response.data : [];
            } else {
                console.error('خطا در دریافت سفارشات:', response.data);
            }
        } catch (error) {
            console.error('Error loading orders:', error);
        }
        await this.loadPendingBalancePayments();
        this.renderPendingBalancePayments();
    }

    // ========================================
    // LOAD: PURCHASES (خرید پخش‌کننده از شرکت)
    // ========================================

    async loadPurchases() {
        try {
            const response = await apiGet('distributors/purchases/');
            if (response.success) {
                this.purchases = Array.isArray(response.data.results) ? response.data.results :
                                Array.isArray(response.data) ? response.data : [];
            } else {
                console.error('خطا در دریافت خریدهای پخش‌کنندگان:', response.data);
            }
        } catch (error) {
            console.error('Error loading purchases:', error);
        }
    }

    // ========================================
    // LOAD: TICKETS
    // ========================================

    async loadTickets() {
        try {
            const response = await apiGet('tickets/');
            if (response.success) {
                this.tickets = Array.isArray(response.data.results) ? response.data.results : 
                             Array.isArray(response.data) ? response.data : [];
            } else {
                console.error('خطا در دریافت تیکت‌ها:', response.data);
            }
        } catch (error) {
            console.error('Error loading tickets:', error);
        }
    }

    // ========================================
    // LOAD: PRODUCTS
    // ========================================

    async loadProducts() {
        try {
            const response = await apiGet('products/products/?page_size=2000');
            if (response.success) {
                this.products = Array.isArray(response.data.results) ? response.data.results : 
                               Array.isArray(response.data) ? response.data : [];
            } else {
                console.error('خطا در دریافت محصولات:', response.data);
                this.products = [];
            }
        } catch (error) {
            console.error('Error loading products:', error);
            this.products = [];
        }
    }

    // ========================================
    // LOAD: DISTRIBUTORS
    // ========================================

    async loadDistributors() {
        try {
            const response = await apiGet('distributors/?page_size=100');
            if (response.success) {
                this.distributors = Array.isArray(response.data.results) ? response.data.results : 
                                   Array.isArray(response.data) ? response.data : [];
            } else {
                console.error('خطا در دریافت توزیع‌کنندگان:', response.data);
            }
        } catch (error) {
            console.error('Error loading distributors:', error);
        }
    }

    // ========================================
    // LOAD: TRANSACTIONS
    // ========================================

    async loadTransactions() {
        try {
            const response = await apiGet('finance/transactions/');
            if (response.success) {
                this.transactions = Array.isArray(response.data.results) ? response.data.results : 
                                   Array.isArray(response.data) ? response.data : [];
            } else {
                console.error('خطا در دریافت تراکنش‌ها:', response.data);
            }
        } catch (error) {
            console.error('Error loading transactions:', error);
        }
    }

    // ========================================
    // LOAD: CHECKS
    // ========================================

    async loadChecks() {
        try {
            const response = await apiGet('finance/checks/');
            if (response.success) {
                this.checks = Array.isArray(response.data.results) ? response.data.results : 
                             Array.isArray(response.data) ? response.data : [];
            } else {
                console.error('خطا در دریافت چک‌ها:', response.data);
            }
        } catch (error) {
            console.error('Error loading checks:', error);
        }
    }

    // ========================================
    // LOAD: INVENTORY
    // ========================================

    async loadInventory() {
        try {
            const response = await apiGet('inventory/?page_size=200');
            if (response.success) {
                this.inventory = Array.isArray(response.data.results) ? response.data.results : 
                                Array.isArray(response.data) ? response.data : [];
                // editor in monshi.html is rendered from database rows only
                if (typeof window.refreshSecretaryInventoryEditor === 'function') {
                    window.refreshSecretaryInventoryEditor(this.inventory);
                }
            } else {
                console.error('خطا در دریافت موجودی:', response.data);
            }
        } catch (error) {
            console.error('Error loading inventory:', error);
        }
    }

    // ========================================
    // LOAD: NOTIFICATIONS
    // ========================================

    async loadNotifications() {
        try {
            const response = await apiGet('notifications/');
            if (response.success) {
                this.notifications = Array.isArray(response.data.results) ? response.data.results : 
                                    Array.isArray(response.data) ? response.data : [];
                this.updateNotificationBadge();
            } else {
                console.error('خطا در دریافت اعلانات:', response.data);
            }
        } catch (error) {
            console.error('Error loading notifications:', error);
        }
    }

    // ========================================
    // LOAD: SMS HISTORY
    // ========================================

    async loadSmsHistory(page = 1) {
        try {
            const response = await apiGet(`sms/?page=${page}&page_size=10`);
            if (!response.success) throw new Error('SMS history unavailable');
            const data = response.data || {};
            this.smsHistory = Array.isArray(data.results) ? data.results
                : (Array.isArray(data) ? data : []);
            this.smsHistoryTotal = Number(data.count || this.smsHistory.length);
            this.smsHistoryPages = Math.max(1, Math.ceil(this.smsHistoryTotal / 10));
            this.smsHistoryPage = Math.min(Math.max(1, Number(page) || 1), this.smsHistoryPages);
            this.renderSmsHistory();
        } catch (error) {
            console.error('Error loading sms history:', error);
            const body = document.getElementById('smsHistoryBody');
            if (body) {
                body.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-gray);">تاریخچهای در دسترس نیست.</td></tr>';
            }
        }
    }

    renderSmsHistory() {
        const body = document.getElementById('smsHistoryBody');
        if (!body) return;
        const pag = document.getElementById('smsHistoryPagination');
        const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const rows = Array.isArray(this.smsHistory) ? this.smsHistory : [];

        if (!rows.length) {
            body.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-gray);padding:24px;">هیچ پیامکی ارسال نشده است.</td></tr>';
            if (pag) pag.innerHTML = '';
            return;
        }

        body.innerHTML = rows.map((m, i) => {
            const num = (this.smsHistoryPage - 1) * 10 + i + 1;
            const statusColor = m.status === 'sent' ? '#2ecc71'
                : m.status === 'failed' ? '#e74c3c' : '#ff9800';
            const statusLabel = esc(m.status_label || m.status || '—');
            const recipient = esc(m.customer_name || '—')
                + (m.phone ? `<br><span dir="ltr" style="font-size:10px;color:var(--text-gray);">${esc(m.phone)}</span>` : '');
            const text = esc(m.body || '');
            return `
                <tr>
                    <td>${this.toFaNum(num)}</td>
                    <td style="white-space:nowrap;">${this.formatDate(m.created_at)}</td>
                    <td>${recipient}</td>
                    <td>${esc(m.subject || '—')}</td>
                    <td style="max-width:260px;" title="${text}"><div style="max-height:38px;overflow:hidden;">${text}</div></td>
                    <td><span style="color:${statusColor};font-weight:700;">${statusLabel}</span></td>
                    <td>${esc(m.sender_name || '—')}</td>
                </tr>
            `;
        }).join('');

        if (pag) {
            const pages = this.smsHistoryPages;
            const page = this.smsHistoryPage;
            if (pages <= 1) {
                pag.innerHTML = `<span class="pagination-info">${this.toFaNum(this.smsHistoryTotal)} پیامک</span>`;
            } else {
                let html = `<button type="button" class="prev-btn" data-page="${page > 1 ? page - 1 : 1}" ${page <= 1 ? 'disabled' : ''}>قبلی</button>`;
                for (let i = 1; i <= pages; i++) {
                    if (i === 1 || i === pages || Math.abs(i - page) <= 2) {
                        html += `<button type="button" class="${i === page ? 'active' : ''}" data-page="${i}">${this.toFaNum(i)}</button>`;
                    } else if (i === page - 3 || i === page + 3) {
                        html += '<span style="color:var(--text-gray);padding:0 4px;">…</span>';
                    }
                }
                html += `<button type="button" class="next-btn" data-page="${page < pages ? page + 1 : pages}" ${page >= pages ? 'disabled' : ''}>بعدی</button>`;
                html += `<span class="pagination-info">${this.toFaNum(this.smsHistoryTotal)} پیامک</span>`;
                pag.innerHTML = html;
            }
        }
    }

    // ========================================
    // RENDER ALL
    // ========================================

    renderAll() {
        this.renderDashboard();
        this.renderCustomers();
        this.renderOrders();
        this.renderPurchaseApprovals();
        this.renderTickets();
        this.renderRequests();
        this.renderProducts();
        this.renderDistributors();
        this.renderTransactions();
        this.renderChecks();
        this.renderInventory();
        this.renderNotifications();
        this.renderSmsHistory();
        this.renderDashboardDetails();
        this.updateHeaderStats();
    }

    // ========================================
    // RENDER: DASHBOARD
    // ========================================

    renderDashboard() {
        if (!this.dashboardData) return;

        const data = this.dashboardData;
        const toFa = v => String(v).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);

        const setBox = (sel, val) => { const el = document.querySelector(sel); if (el) el.textContent = val; };
        setBox('#cardNewCustomers .value', toFa(data.today?.new_customers || 0));
        setBox('#cardOrdersToday .value', toFa(data.today?.orders_count || 0));
        setBox('#cardIncomeToday .value', this.formatPrice(data.today?.income || 0));
        setBox('#balanceValue', this.formatPrice(Math.max(0, Number(data.summary?.total_balance || 0))));

        if (data.sales_chart && Array.isArray(data.sales_chart)) {
            this.renderSalesChart(data.sales_chart);
        }

        if (data.recent_tickets && Array.isArray(data.recent_tickets)) {
            this.renderRecentTickets(data.recent_tickets);
        }

        if (data.recent_orders && Array.isArray(data.recent_orders)) {
            this.renderRecentNotifications(data.recent_orders);
        }
    }

    renderSalesChart(chartData) {
        const chart = document.getElementById('salesChart');
        if (!chart || !Array.isArray(chartData) || chartData.length === 0) return;

        const maxValue = Math.max(...chartData.map(d => Number(d.total || 0)), 1);
        const barArea = Math.max((chart.clientHeight || 200) - 38, 60);

        chart.innerHTML = chartData.map(item => {
            const val = Number(item.total || 0);
            const heightPx = Math.max(4, Math.round(val / maxValue * barArea));
            const price = this.formatPrice(val);
            const label = item.label || item.day_name || '';
            const dayName = this.formatChartLabel(label);
            return `
                <div class="bar-item">
                    <div class="bar" style="height:${heightPx}px;"></div>
                    <div class="bar-value">${price}</div>
                    <div class="bar-label">${dayName}</div>
                </div>
            `;
        }).join('');
    }

    formatChartLabel(label) {
        if (!label) return '-';
        if (/^\d{4}-\d{2}-\d{2}$/.test(label)) {
            const p = label.split('-');
            return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' });
        }
        if (/^\d{4}-\d{2}$/.test(label)) {
            const p = label.split('-');
            return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('fa-IR', { year: 'numeric', month: 'short' });
        }
        if (/^\d{4}$/.test(label)) {
            return new Date(+label, 0, 1).toLocaleDateString('fa-IR', { year: 'numeric' });
        }
        return String(label);
    }

    // ========================================
    // DASHBOARD: جزئیات باکس‌ها (امروز/درآمد/تراکنش‌ها)
    // ========================================

    _periodRange(period) {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        let from;
        if (period === 'weekly') {
            const day = (today.getDay() === 0) ? 6 : today.getDay() - 1;
            from = new Date(today);
            from.setDate(today.getDate() - day);
        } else if (period === 'monthly') {
            from = new Date(today.getFullYear(), today.getMonth(), 1);
        } else if (period === 'yearly') {
            from = new Date(today.getFullYear(), 0, 1);
        } else {
            from = today;
        }
        const to = today;
        return {
            from: from.getFullYear() + '-' + String(from.getMonth() + 1).padStart(2, '0') + '-' + String(from.getDate()).padStart(2, '0'),
            to: to.getFullYear() + '-' + String(to.getMonth() + 1).padStart(2, '0') + '-' + String(to.getDate()).padStart(2, '0')
        };
    }

    _localDateKey(value) {
        if (!value) return '';
        if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
            return value.trim();
        }
        const d = value instanceof Date ? value : new Date(value);
        if (isNaN(d.getTime())) return String(value).slice(0, 10);
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    _latestFive(list, predicate) {
        return (Array.isArray(list) ? list : [])
            .filter(item => item && (!predicate || predicate(item)))
            .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
            .slice(0, 5);
    }

    _orderInvoiceNumber(order) {
        if (!order) return '—';
        const v = order.invoice_number || order.id;
        return v ? ('#' + v) : '—';
    }

    _statusBadgeHtml(status, label) {
        const cls = this.getOrderStatusClass ? this.getOrderStatusClass(status) : (status === 'CANCELLED' ? 'canceled' : '');
        const lbl = (this.getOrderStatusLabel ? this.getOrderStatusLabel(status) : status) || label || status || '—';
        return '<span class="status-badge ' + cls + '">' + lbl + '</span>';
    }

    _orderItemsHtml(order) {
        const items = Array.isArray(order.items) ? order.items : [];
        if (!items.length) return '-';
        const labels = items
            .map(it => {
                const name = it.product_name || (it.name && it.name) || ('#' + (it.product || it.id));
                const unit = it.unit_label || (it.unit === 'carton' ? 'کارتن' : 'عدد');
                const qty = (it.quantity !== undefined && it.quantity !== null && it.quantity !== '') ? ` (${it.quantity} ${unit})` : '';
                return name ? String(name) + qty : '';
            })
            .filter(Boolean);
        if (labels.length <= 3) return labels.join('، ');
        const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        const full = labels.map(l => `<div style="padding:2px 0;">• ${esc(l)}</div>`).join('');
        const count = labels.length;
        return `<button type="button" class="btn-secondary btn-sm" style="padding:3px 10px;font-size:12px;" onclick="var n=this.nextElementSibling;var open=n.style.display!=='none';n.style.display=open?'none':'block';this.textContent=open?'مشاهده (${count} قلم)':'بستن';">مشاهده (${count} قلم)</button><div style="display:none;margin-top:6px;line-height:1.9;text-align:right;">${full}</div>`;
    }

    _orderRemaining(order) {
        if (!order) return 0;
        const status = String(order.status || '').toUpperCase();
        if (
            status === 'CANCELLED'
            || status === 'REJECTED'
            || order.finance_reversed === true
            || order.debt_recorded === false
        ) return 0;
        if (order.remaining_amount !== undefined && order.remaining_amount !== null) {
            return Math.max(Number(order.remaining_amount) || 0, 0);
        }
        return Math.max(Number(order.balance || 0), 0);
    }

    _ordersTodayRowHtml(order, runningMap) {
        const printBtn = '<button class="btn-secondary btn-sm print-invoice-btn" data-id="' + order.id + '" title="چاپ فاکتور"><i class="fas fa-print"></i> چاپ</button>';
        const method = this.getPaymentMethodLabel ? this.getPaymentMethodLabel(order.payment_method) : (order.payment_method || '---');
        const running = runningMap && runningMap.has(order.id) ? runningMap.get(order.id) : this._orderRemaining(order);
        return '<tr>'
            + '<td><span dir="ltr" style="display:inline-block;">' + this._orderInvoiceNumber(order) + '</span></td>'
            + '<td>' + (this.formatDate ? this.formatDate(order.created_at) : (order.created_at || '—')) + '</td>'
            + '<td>' + this._orderItemsHtml(order) + '</td>'
            + '<td>' + this.formatPrice(order.total_price) + '</td>'
            + '<td>' + this.formatPrice(order.paid_amount || 0) + '</td>'
            + '<td>' + this.formatPrice(this._orderRemaining(order)) + '</td>'
            + '<td style="font-weight:700;color:' + (running > 0 ? '#e74c3c' : 'var(--text-gray)') + ';">' + this.formatPrice(running) + '</td>'
            + '<td>' + method + '</td>'
            + '<td>' + this._statusBadgeHtml(order.status) + '</td>'
            + '<td>' + printBtn + '</td>'
            + '</tr>';
    }

    _balanceRowHtml(order, index) {
        const printBtn = '<button class="btn-secondary btn-sm print-invoice-btn" data-id="' + order.id + '" title="چاپ فاکتور"><i class="fas fa-print"></i> چاپ</button>';
        const method = this.getPaymentMethodLabel ? this.getPaymentMethodLabel(order.payment_method) : (order.payment_method || '---');
        return '<tr>'
            + '<td>' + (index + 1) + '</td>'
            + '<td><span dir="ltr" style="display:inline-block;">' + this._orderInvoiceNumber(order) + '</span></td>'
            + '<td>' + (this.formatDate ? this.formatDate(order.created_at) : (order.created_at || '—')) + '</td>'
            + '<td>' + (order.customer_name || 'نامشخص') + '</td>'
            + '<td>' + this._orderItemsHtml(order) + '</td>'
            + '<td>' + this.formatPrice(order.total_price) + '</td>'
            + '<td>' + this.formatPrice(order.paid_amount || 0) + '</td>'
            + '<td>' + this.formatPrice(this._orderRemaining(order)) + '</td>'
            + '<td>' + method + '</td>'
            + '<td>' + this._statusBadgeHtml(order.status) + '</td>'
            + '<td>' + printBtn + '</td>'
            + '</tr>';
    }

    renderDashboardDetails(kind) {
        const todayKey = this._localDateKey(new Date());

        // ===== مشتریان جدید امروز (۵ مورد اخیر) =====
        if (!kind || kind === 'newCustomers') {
            const body = document.getElementById('newCustomersTableBody');
            if (body) {
                const list = this._latestFive(this.customers, c => this._localDateKey(c.created_at) === todayKey);
                if (!list.length) {
                    body.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text-gray);">مشتری جدیدی امروز ثبت نشده است.</td></tr>';
                } else {
                    body.innerHTML = list.map(c => '<tr>'
                        + '<td>' + (c.company_name || c.full_name || c.username || 'مشتری #' + c.id) + '</td>'
                        + '<td>' + (c.phone || '—') + '</td>'
                        + '<td>' + (c.state || '—') + '</td>'
                        + '<td>' + (c.city || '—') + '</td>'
                        + '<td>' + (c.address || '—') + '</td>'
                        + '<td>' + (this.formatDate ? this.formatDate(c.created_at) : '—') + '</td>'
                        + '</tr>').join('');
                }
            }
        }

        // ===== سفارشات امروز (۵ مورد اخیر) =====
        if (!kind || kind === 'ordersToday') {
            const body = document.getElementById('ordersTodayTableBody');
            if (body) {
                const runningMap = this._runningBalanceMap();
                const list = this._latestFive(this.orders, o => this._localDateKey(o.created_at) === todayKey);
                if (!list.length) {
                    body.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:20px;color:var(--text-gray);">سفارشی امروز ثبت نشده است.</td></tr>';
                } else {
                    body.innerHTML = list.map(o => this._ordersTodayRowHtml(o, runningMap)).join('');
                }
            }
        }

        // ===== جزئیات مانده حساب (۵ فاکتور اخیر دارای مانده) =====
        if (!kind || kind === 'balance') {
            const body = document.getElementById('balanceDetailBody');
            if (body) {
                const list = this._latestFive(this.orders, o => this._orderRemaining(o) > 0);
                if (!list.length) {
                    body.innerHTML = '<tr><td colspan="11" style="text-align:center;padding:20px;color:var(--text-gray);">فاکتوری با مانده حساب ثبت نشده است.</td></tr>';
                } else {
                    body.innerHTML = list.map((o, i) => this._balanceRowHtml(o, i)).join('');
                }
            }
        }

        // ===== لیست درآمد واقعی (۵ پرداخت موفق اخیر در بازه انتخابی) =====
        if (!kind || kind === 'income') {
            const body = document.getElementById('incomeTableBody');
            if (body) {
                const period = this._detailPeriods && this._detailPeriods.income ? this._detailPeriods.income : 'daily';
                const range = this._periodRange(period);

                // جمع کل فروش های بازه انتخابی (جدا از مبلغ درآمد/پرداخت های واقعی)
                const totalSalesEl = document.getElementById('incomeTotalSales');
                if (totalSalesEl) {
                    const salesStatuses = ['CONFIRMED', 'PREPARING', 'SHIPPED', 'DELIVERED'];
                    const totalSales = (Array.isArray(this.orders) ? this.orders : []).reduce((sum, order) => {
                        const dateKey = this._localDateKey(order.created_at);
                        if (dateKey < range.from || dateKey > range.to) return sum;
                        if (salesStatuses.indexOf(String(order.status || '')) === -1) return sum;
                        return sum + Number(order.total_price || 0);
                    }, 0);
                    totalSalesEl.textContent = this.formatPrice(totalSales);
                }

                const renderIncome = (payments) => {
                    // پنل منشی فقط باید پرداخت مشتریان اختصاصی خودش را نشان دهد.
                    const secretaryCustomerIds = new Set(
                        (Array.isArray(this.customers) ? this.customers : []).map(c => Number(c.id))
                    );
                    const list = this._latestFive(payments, p => {
                        const d = this._localDateKey(p.created_at);
                        if (d < range.from || d > range.to) return false;
                        if (!secretaryCustomerIds.size) return true;
                        return secretaryCustomerIds.has(Number(p.customer_id));
                    });
                    if (!list.length) {
                        body.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:20px;color:var(--text-gray);">درآمدی در این بازه ثبت نشده است.</td></tr>';
                    } else {
                        body.innerHTML = list.map(p => '<tr>'
                            + '<td>' + (p.customer_name || p.order?.customer_name || 'نامشخص') + '</td>'
                            + '<td style="color:#2ecc71;font-weight:700;">' + this.formatPrice(p.amount || 0) + '</td>'
                            + '<td><span dir="ltr">#' + (p.order_id || (typeof p.order === "object" ? p.order?.id : p.order) || p.id || '—') + '</span></td>'
                            + '<td><span class="status-badge paid">پرداخت موفق</span></td>'
                            + '</tr>').join('');
                    }
                };
                const cached = Array.isArray(this.dashboardData?.recent_payments) ? this.dashboardData.recent_payments : [];
                renderIncome(cached);
                if (typeof apiGet === 'function') {
                    apiGet('payments/?status=SUCCESS&page_size=100').then(res => {
                        const rows = res && res.success ? (Array.isArray(res.data?.results) ? res.data.results : Array.isArray(res.data) ? res.data : []) : [];
                        if (rows.length) {
                            this.dashboardData = this.dashboardData || {};
                            this.dashboardData.recent_payments = rows.map(p => ({
                                id: p.id,
                                order_id: (typeof p.order === 'object' && p.order) ? p.order.id : p.order,
                                customer_id: p.customer_id,
                                customer_name: p.order?.customer_name || p.customer_name || 'نامشخص',
                                amount: Number(p.amount || 0),
                                created_at: p.created_at,
                                status: p.status
                            }));
                            renderIncome(this.dashboardData.recent_payments);
                        }
                    }).catch(() => {});
                }
            }
        }
    }

    async setChartPeriod(period) {
        this._chartPeriod = period;
        await this.loadDashboard({ chart_period: period });
        this.renderDashboard();
        this.renderDashboardDetails();
    }

    setDetailPeriod(kind, period) {
        if (!this._detailPeriods) this._detailPeriods = {};
        this._detailPeriods[kind] = period;
        this.renderDashboardDetails(kind);
    }

    renderRecentTickets(tickets) {
        const container = document.getElementById('dashboardTickets');
        if (!container) return;

        if (!Array.isArray(tickets) || tickets.length === 0) {
            container.innerHTML = `
                <div class="ticket-item" style="justify-content:center;color:var(--text-gray);">
                    <span>هیچ تیکت باز و نیازمند پاسخی وجود ندارد.</span>
                </div>
            `;
            return;
        }

        container.innerHTML = tickets.map(ticket => `
            <div class="ticket-item" data-ticket="${ticket.id}">
                <div class="ticket-info">
                    <div class="ticket-title"><i class="fas fa-tag"></i> ${ticket.title}</div>
                    <div class="ticket-meta">
                        <span><i class="fas fa-user"></i> ${ticket.user || 'کاربر'}</span>
                        <span><i class="fas fa-clock"></i> ${this.formatDate(ticket.created_at)}</span>
                        ${ticket.status === 'ANSWERED' ? '<span class="status-badge answered">پاسخ داده شده</span>' : '<span class="status-badge pending">پاسخ داده نشده</span>'}
                    </div>
                </div>
                <div class="ticket-actions">
                    <button class="btn-primary btn-sm answer-ticket" data-id="${ticket.id}">پاسخ</button>
                </div>
            </div>
        `).join('');
    }

    renderRecentNotifications(orders) {
        const container = document.querySelector('.notif-list');
        if (!container || !Array.isArray(orders)) return;

        const notifications = orders.slice(0, 3).map(order => `
            <div class="notif-item">
                <span class="notif-text"><i class="fas fa-box"></i> سفارش جدید #${order.id} - ${order.customer}</span>
                <span class="notif-time">${this.formatDate(order.created_at)}</span>
            </div>
        `).join('');

        if (notifications) {
            container.innerHTML = notifications + container.innerHTML;
        }
    }

    // ========================================
    // RENDER: CUSTOMERS
    // ========================================

    renderCustomers() {
        const container = document.getElementById('customerList');
        if (!container) return;
        if (container.dataset.inlineRendered === '1') return;

        if (!Array.isArray(this.customers) || this.customers.length === 0) {
            container.innerHTML = `
                <div style="text-align:center;padding:40px;color:var(--text-gray);">
                    <i class="fas fa-users" style="font-size:40px;display:block;margin-bottom:12px;"></i>
                    هیچ مشتری‌ای ثبت نشده است.
                </div>
            `;
            return;
        }

        container.innerHTML = this.customers.map(customer => `
            <div class="customer-card" data-customer="${customer.id}">
                <div class="customer-info">
                    <div class="name">${customer.company_name || customer.full_name || 'بدون نام'}</div>
                    <div class="detail">
                        <span><i class="fas fa-phone"></i> ${customer.phone || 'نامشخص'}</span>
                        <span><i class="fas fa-shopping-cart"></i> ${customer.total_orders || 0} سفارش</span>
                        <span><i class="fas fa-star"></i> ${customer.points || 0} امتیاز</span>
                        <span><i class="fas fa-id-card"></i> ${customer.customer_code || '---'}</span>
                    </div>
                </div>
                <div class="customer-badges">
                    ${customer.is_active ? '<span class="tag vip">فعال</span>' : '<span class="tag complaint">غیرفعال</span>'}
                    ${customer.account_balance > 0 ? `<span class="tag wholesale">${this.formatPrice(customer.account_balance)}</span>` : ''}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn-primary btn-sm view-customer" data-id="${customer.id}">پروفایل</button>
                    <button class="btn-secondary btn-sm msg-customer" data-id="${customer.id}">پیام</button>
                </div>
            </div>
        `).join('');
    }

    // ========================================
    // RENDER: ORDERS
    // ========================================

    /**
     * مانده تجمعی هر فاکتور را از ابتدای خریدهای همان مشتری حساب میکند.
     * ازthis.orders (همه فاکتورها) استفاده میشود، نه فقط صفحه/فیلتر جاری.
     * حتی اگر بکاند قدیمی فیلد customer_running_balance نفرستد، جدول درست میشود.
     */
    _runningBalanceMap() {
        const map = new Map();
        const byCustomer = new Map();
        (Array.isArray(this.orders) ? this.orders : []).forEach(order => {
            const key = order.customer !== undefined && order.customer !== null
                ? order.customer
                : (order.customer_name || 'unknown');
            if (!byCustomer.has(key)) byCustomer.set(key, []);
            byCustomer.get(key).push(order);
        });

        byCustomer.forEach(list => {
            list.sort((a, b) => {
                const dateA = new Date(a.created_at || 0).getTime();
                const dateB = new Date(b.created_at || 0).getTime();
                return (dateA - dateB) || ((Number(a.id) || 0) - (Number(b.id) || 0));
            });
            let running = 0;
            list.forEach(order => {
                running += this._orderRemaining(order);
                map.set(order.id, running);
            });
        });
        return map;
    }

    /** آخرین مانده تجمعی هر مشتری (برای جدول بکاپ و کارتهای حساب) */
    _customerRunningTotals() {
        const totals = new Map();
        this._runningBalanceMap().forEach((running, orderId) => {
            const order = (Array.isArray(this.orders) ? this.orders : [])
                .find(o => o.id === orderId);
            if (!order) return;
            const key = order.customer !== undefined && order.customer !== null
                ? order.customer
                : (order.customer_name || 'unknown');
            if (!totals.has(key) || running > totals.get(key)) totals.set(key, running);
        });
        return totals;
    }

    renderOrders() {
        const container = document.getElementById('invoiceTableBody');
        if (!container) return;

        const runningMap = this._runningBalanceMap();
        let orders = Array.isArray(this.orders) ? this.orders.slice() : [];

        // فیلتر وضعیت و جستجو
        const statusFilter = this._invoiceStatusFilter || 'all';
        const query = (this._invoiceSearch || '').trim();
        if (query) {
            orders = orders.filter(o =>
                (o.customer_name || '').includes(query) ||
                String(o.id).includes(query)
            );
        }
        const groups = {
            pending: ['PENDING', 'AWAITING_APPROVAL'],
            approved: ['CONFIRMED', 'PREPARING', 'SHIPPED', 'DELIVERED'],
            rejected: ['CANCELLED', 'REJECTED']
        };
        if (statusFilter !== 'all' && groups[statusFilter]) {
            orders = orders.filter(o => groups[statusFilter].indexOf(o.status) !== -1);
        }

        // اولویت نمایش: منتظر تأیید
        const rank = s => (s === 'PENDING' ? 0 : s === 'AWAITING_APPROVAL' ? 1 : 2);
        orders.sort((a, b) => rank(a.status) - rank(b.status));

        if (orders.length === 0) {
            container.innerHTML = `
                <tr>
                    <td colspan="15" style="text-align:center;padding:30px;color:var(--text-gray);">
                        هیچ فاکتوری مطابق فیلتر وجود ندارد.
                    </td>
                </tr>
            `;
            return;
        }

        const pageSize = 10;
        const total = orders.length;
        const pages = Math.max(1, Math.ceil(total / pageSize));
        let page = Number(this._invoicePage || 1);
        if (page > pages) page = pages;
        if (page < 1) page = 1;
        this._invoicePage = page;
        const pageOrders = orders.slice((page - 1) * pageSize, page * pageSize);

        container.innerHTML = pageOrders.map((order, index) => {
            const subtotal = Number(order.subtotal !== undefined ? order.subtotal : (order.total_price || 0));
            const shipping = Number(order.shipping_cost || 0);
            const grand = Number(order.grand_total !== undefined ? order.grand_total : (order.total_price || 0));
            const isPending = order.status === 'PENDING';
            const isAwaiting = order.status === 'AWAITING_APPROVAL';
            const canReview = isPending || isAwaiting;
            // فاکتور رد/لغو شده هیچ بدهی‌ای برای مشتری ایجاد نمی‌کند
            const isVoid = order.status === 'REJECTED' || order.status === 'CANCELLED' || order.finance_reversed;

            // ===== ستون مانده حساب این خرید و جمع کل بدهی ها =====
            // فقط فاکتور دارای بدهی ثبت‌شده مانده حساب دارد؛ فاکتور در انتظار/رد/لغو صفر است.
            const invoiceBalance = this._orderRemaining(order);
            // «جمع کل بدهی ها» در هر ردیف = مانده این خرید + مانده خریدهای قبلی
            // (برای خرید اول 10M، دوم 20M، سوم 20.990M)
            const computedRunning = runningMap.get(order.id);
            const customerTotalDebt = Number(
                computedRunning !== undefined
                    ? computedRunning
                    : (order.customer_running_balance !== undefined && order.customer_running_balance !== null
                        ? order.customer_running_balance
                        : (order.customer_total_debt !== undefined && order.customer_total_debt !== null
                            ? order.customer_total_debt
                            : (order.customer_account_balance || 0)))
            );
            const settlementRequested = Number(order.settlement_amount || 0);
            const settlementConfirmed = Number(order.settlement_confirmed_amount || 0);

            // ورودی دستی مبلغ پرداختی برای فاکتورهای در انتظار تأیید
            let settlementCell = '';
            if (canReview) {
                const requestedLabel = settlementRequested > 0
                    ? `<span style="font-size:11px;color:var(--mustard-yellow);">درخواستی: ${this.formatPrice(settlementRequested)}</span>`
                    : `<span style="font-size:11px;color:var(--text-gray);">پرداختی ثبت نشده</span>`;
                settlementCell = `<div style="display:flex;flex-direction:column;gap:4px;">
                    ${requestedLabel}
                    <input type="number" class="settlement-confirm-input" data-id="${order.id}"
                        min="0" step="10000" value="${settlementRequested || ''}"
                        placeholder="مبلغ تأییدی" dir="ltr"
                        style="width:110px;padding:4px 8px;border-radius:6px;border:1px solid rgba(255,255,255,0.2);background:rgba(0,0,0,0.25);color:#fff;font-size:12px;" />
                </div>`;
            } else if (settlementConfirmed > 0) {
                settlementCell = `<span style="color:#2ecc71;font-weight:700;">${this.formatPrice(settlementConfirmed)}</span>
                    <br><small style="color:var(--text-gray);">تأیید شده</small>`;
            } else if (settlementRequested > 0) {
                settlementCell = `<span style="color:var(--mustard-yellow);">${this.formatPrice(settlementRequested)}</span>`;
            } else {
                settlementCell = '<span style="color:var(--text-gray);">—</span>';
            }

            // ===== ستون تخفیف (از کوپن مشتری یا اعمال دستی منشی روی فاکتور منتظر تأیید) =====
            const discountAmount = Number(order.total_discount || order.discount_amount || 0);
            const discountCode = String(order.discount_code || '').trim();
            const escDiscountCode = this.escapeHtml ? this.escapeHtml(discountCode) : discountCode;
            let discountCell = '';
            if (discountAmount > 0) {
                discountCell = `<div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start;">
                    <span style="color:#2ecc71;font-weight:700;">- ${this.formatPrice(discountAmount)}</span>
                    ${discountCode ? `<small dir="ltr" style="color:var(--text-gray);font-size:10px;max-width:110px;overflow:hidden;text-overflow:ellipsis;">${escDiscountCode}</small>` : ''}
                    ${canReview ? `<button class="btn-danger btn-sm clear-discount-btn" data-id="${order.id}" title="حذف تخفیف"><i class="fas fa-times"></i> حذف</button>` : ''}
                </div>`;
            } else if (canReview) {
                discountCell = `<div style="display:flex;gap:4px;align-items:center;">
                    <input type="number" class="discount-amount-input" data-id="${order.id}"
                        min="0" step="10000" placeholder="تومان" dir="ltr"
                        style="width:100px;padding:4px 8px;border-radius:6px;border:1px solid rgba(255,255,255,0.2);background:rgba(0,0,0,0.25);color:#fff;font-size:12px;" />
                    <button class="btn-success btn-sm apply-discount-btn" data-id="${order.id}" title="اعمال تخفیف"><i class="fas fa-percentage"></i></button>
                </div>`;
            } else {
                discountCell = '<span style="color:var(--text-gray);">—</span>';
            }

            const actions = canReview
                ? `<button class="btn-success btn-sm approve-invoice" data-id="${order.id}" title="تأیید فاکتور"><i class="fas fa-check"></i></button>
                   <button class="btn-danger btn-sm reject-invoice" data-id="${order.id}" title="رد فاکتور"><i class="fas fa-times"></i></button>`
                : '';

            return `
            <tr data-status="${order.status || ''}">
                <td class="row-index">${(page - 1) * pageSize + index + 1}</td>
                <td><strong style="color:var(--mustard-yellow);">#${order.id}</strong></td>
                <td>${order.customer_name || 'نامشخص'}</td>
                <td>${this.formatDate(order.created_at)}</td>
                <td class="amount-buy">${this.formatPrice(subtotal)}</td>
                <td class="amount-ship ${shipping === 0 ? 'free' : ''}">${shipping === 0 ? 'رایگان' : this.formatPrice(shipping)}</td>
                <td class="amount-discount">${discountCell}</td>
                <td class="amount-total">${this.formatPrice(grand)}</td>
                <td>${settlementCell}</td>
                <td style="color:${invoiceBalance > 0 ? '#e74c3c' : 'var(--text-gray)'};">${isVoid ? '<span style="color:var(--text-gray);">—</span>' : (invoiceBalance > 0 ? this.formatPrice(invoiceBalance) : '۰ تومان')}</td>
                <td style="font-weight:700;color:${customerTotalDebt > 0 ? '#e74c3c' : 'var(--text-gray)'};">${isVoid ? '<span style="color:var(--text-gray);">—</span>' : (customerTotalDebt > 0 ? this.formatPrice(customerTotalDebt) : '۰ تومان')}</td>
                <td>${this.getPaymentMethodLabel(order.payment_method)}</td>
                <td>${this.receiptsCellHtml(order)}</td>
                <td>
                    <span class="status-badge ${this.getOrderStatusClass(order.status)}">${this.getOrderStatusLabel(order.status)}</span>
                    ${order.review_note ? `<div style="font-size:10px;color:var(--text-gray);margin-top:4px;max-width:150px;white-space:normal;">${this.escapeHtml ? this.escapeHtml(order.review_note) : order.review_note}</div>` : ''}
                </td>
                <td>
                    <div class="action-cell">
                        ${actions}
                        <button class="btn-secondary btn-sm print-invoice-btn" data-id="${order.id}" title="چاپ فاکتور"><i class="fas fa-print"></i></button>
                    </div>
                </td>
            </tr>
            `;
        }).join('');

        this.renderInvoicePagination(total, pages, page);
    }

    renderInvoicePagination(total, pages, page) {
        const el = document.getElementById('invoicePagination');
        if (!el) return;
        if (pages <= 1 && total <= 10) {
            el.innerHTML = '';
            return;
        }
        let html = '';
        html += `<button type="button" class="prev-btn" data-page="${page > 1 ? page - 1 : 1}" ${page <= 1 ? 'disabled' : ''}>قبلی</button>`;
        const windowSize = 2;
        for (let i = 1; i <= pages; i++) {
            if (i === 1 || i === pages || Math.abs(i - page) <= windowSize) {
                html += `<button type="button" class="${i === page ? 'active' : ''}" data-page="${i}">${i.toLocaleString('fa-IR')}</button>`;
            } else if (i === page - windowSize - 1 || i === page + windowSize + 1) {
                html += '<span style="color:var(--text-gray);padding:0 4px;">…</span>';
            }
        }
        html += `<button type="button" class="next-btn" data-page="${page < pages ? page + 1 : pages}" ${page >= pages ? 'disabled' : ''}>بعدی</button>`;
        html += `<span class="pagination-info">${total.toLocaleString('fa-IR')} فاکتور</span>`;
        el.innerHTML = html;
    }

    async loadPendingBalancePayments() {
        try {
            const response = await apiGet('payments/?page_size=200');
            if (!response || !response.success) {
                this.pendingBalancePayments = [];
                return;
            }
            const rows = Array.isArray(response.data?.results) ? response.data.results :
                         Array.isArray(response.data) ? response.data : [];
            const pendingInvoiceStatuses = new Set(['PENDING', 'AWAITING_APPROVAL']);
            this.pendingBalancePayments = rows.filter(p => {
                if (!p || p.status !== 'PENDING') return false;
                const orderId = (typeof p.order === 'object' && p.order) ? p.order.id : p.order;
                const ord = (this.orders || []).find(o => String(o.id) === String(orderId));
                // پرداخت‌های مربوط به فاکتورهای در انتظار تأیید از مسیر تأیید فاکتور مدیریت می‌شوند
                if (ord && pendingInvoiceStatuses.has(ord.status)) return false;
                return true;
            });
        } catch (e) {
            console.error('Error loading pending balance payments:', e);
            this.pendingBalancePayments = [];
        }
    }

    renderPendingBalancePayments() {
        const body = document.getElementById('pendingBalancePaymentsBody');
        if (!body) return;
        const list = Array.isArray(this.pendingBalancePayments) ? this.pendingBalancePayments : [];
        if (!list.length) {
            body.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:20px;color:var(--text-gray);">پرداخت در انتظار تأییدی وجود ندارد.</td></tr>';
            return;
        }

        const esc = (v) => (this.escapeHtml ? this.escapeHtml(String(v ?? '')) : String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'));
        body.innerHTML = list.map((p, i) => {
            const orderId = (typeof p.order === 'object' && p.order) ? p.order.id : p.order;
            const ord = (this.orders || []).find(o => String(o.id) === String(orderId));
            const customerName = ord ? (ord.customer_name || '-') : '-';
            const receiptUrl = p.receipt_url || (Array.isArray(p.receipts_info) && p.receipts_info[0] && p.receipts_info[0].url) || '';
            const receiptHtml = receiptUrl
                ? `<a href="${esc(receiptUrl)}" target="_blank" rel="noopener" class="receipt-link" title="مشاهده رسید"><i class="fas fa-receipt"></i></a>`
                : '<span style="color:var(--text-gray);">—</span>';
            return `<tr>
                <td>${(i + 1).toLocaleString('fa-IR')}</td>
                <td><strong>#${esc(p.id)}</strong></td>
                <td>#${esc(orderId || '-')}</td>
                <td>${esc(customerName)}</td>
                <td style="color:var(--mustard-yellow);font-weight:700;">${this.formatPrice(p.amount || 0)}</td>
                <td>${esc(p.method_label || p.method || '-')}</td>
                <td>${this.formatDate(p.created_at)}</td>
                <td>${receiptHtml}</td>
                <td><span class="status-badge pending">در انتظار تأیید</span></td>
                <td>
                    <button class="btn-success btn-sm approve-balance-payment" data-id="${p.id}" title="تأیید پرداخت">
                        <i class="fas fa-check"></i>
                    </button>
                    <button class="btn-danger btn-sm reject-balance-payment" data-id="${p.id}" title="رد پرداخت" style="margin-right:6px;">
                        <i class="fas fa-times"></i>
                    </button>
                </td>
            </tr>`;
        }).join('');
    }

    async approveBalancePayment(paymentId) {
        if (!paymentId) return;
        if (!confirm('آیا از تأیید این پرداخت اطمینان دارید؟ مبلغ پرداخت از مانده همان فاکتور کسر می‌شود.')) return;
        try {
            const response = await apiPost(`payments/${paymentId}/approve/`, {});
            const msgEl = document.getElementById('pendingBalancePaymentsMsg');
            if (response && response.success) {
                if (msgEl) {
                    msgEl.innerHTML = '<div class="success-msg">پرداخت با موفقیت تأیید شد.</div>';
                    setTimeout(() => { if (msgEl) msgEl.innerHTML = ''; }, 4000);
                }
                await this.loadOrders();
                this.renderOrders();
                if (typeof this.loadCustomers === 'function') await this.loadCustomers().catch(()=>{});
                if (typeof this.renderCustomers === 'function') this.renderCustomers();
                if (typeof this.loadDashboard === 'function') await this.loadDashboard().catch(()=>{});
                // مانده کل شرکت / گزارش مالی هم بلافاصله با پرداخت تأییدشده هم‌خوان شود
                try {
                    if (typeof window.loadFinancialData === 'function') window.loadFinancialData({});
                } catch (_) {}
            } else {
                const err = (response && response.data && (response.data.error || response.data.detail)) || 'خطا در تأیید پرداخت.';
                if (msgEl) msgEl.innerHTML = `<div class="error-msg">${err}</div>`;
                else alert(err);
            }
        } catch (e) {
            console.error('approveBalancePayment error', e);
            alert('خطا در ارتباط با سرور.');
        }
    }

    async rejectBalancePayment(paymentId) {
        if (!paymentId) return;
        const reason = prompt('دلیل رد پرداخت (اختیاری):', '');
        if (reason === null) return;
        try {
            const response = await apiPost(`payments/${paymentId}/reject/`, { reason: reason || '' });
            const msgEl = document.getElementById('pendingBalancePaymentsMsg');
            if (response && response.success) {
                if (msgEl) {
                    msgEl.innerHTML = '<div class="success-msg">پرداخت رد شد.</div>';
                    setTimeout(() => { if (msgEl) msgEl.innerHTML = ''; }, 4000);
                }
                await this.loadOrders();
                this.renderOrders();
                try {
                    if (typeof window.loadFinancialData === 'function') window.loadFinancialData({});
                } catch (_) {}
            } else {
                const err = (response && response.data && (response.data.error || response.data.detail)) || 'خطا در رد پرداخت.';
                if (msgEl) msgEl.innerHTML = `<div class="error-msg">${err}</div>`;
                else alert(err);
            }
        } catch (e) {
            console.error('rejectBalancePayment error', e);
            alert('خطا در ارتباط با سرور.');
        }
    }

    // ========================================
    // RENDER: خرید پخش‌کننده از شرکت
    // ========================================

    renderPurchaseApprovals(page) {
        const container = document.getElementById('purchaseApprovalBody');
        const pager = document.getElementById('purchaseApprovalPagination');
        if (!container) return;

        let purchases = Array.isArray(this.purchases) ? this.purchases.slice() : [];
        if (purchases.length === 0) {
            container.innerHTML = `
                <tr>
                    <td colspan="12" style="text-align:center;padding:26px;color:var(--text-gray);">
                        هیچ خریدی از طرف نمایندگی‌ها ثبت نشده است.
                    </td>
                </tr>
            `;
            if (pager) { pager.innerHTML = ''; pager.style.display = 'none'; }
            return;
        }

        const rank = s => (s === 'PENDING' ? 0 : s === 'CONFIRMED' ? 2 : 1);
        purchases.sort((a, b) => rank(a.status) - rank(b.status));

        const perPage = 6;
        const total = purchases.length;
        const pages = Math.max(1, Math.ceil(total / perPage));
        let p = Number(page != null ? page : (this._purchaseApprovalPage || 1));
        if (!Number.isFinite(p) || p < 1) p = 1;
        if (p > pages) p = pages;
        this._purchaseApprovalPage = p;

        const startIdx = (p - 1) * perPage;
        const pageRows = purchases.slice(startIdx, startIdx + perPage);

        container.innerHTML = pageRows.map((purchase, idx) => {
            const index = startIdx + idx;
            const subtotal = Number(purchase.subtotal || 0);
            const shipping = Number(purchase.shipping_cost || 0);
            const grand = Number(purchase.total_amount || 0);
            const isPending = purchase.status === 'PENDING';
            const methodLabel = purchase.payment_method_label || '-';

            const actions = isPending
                ? `<button class="btn-success btn-sm approve-purchase" data-id="${purchase.id}" title="تایید خرید"><i class="fas fa-check"></i></button>
                   <button class="btn-danger btn-sm reject-purchase" data-id="${purchase.id}" title="رد خرید"><i class="fas fa-times"></i></button>`
                : '';

            const invNo = '#' + String(purchase.invoice_number || purchase.id).replace(/^#/, '');
            return `
            <tr data-status="${purchase.status || ''}">
                <td class="row-index">${index + 1}</td>
                <td><strong style="color:var(--mustard-yellow);" dir="ltr">${invNo}</strong></td>
                <td>${purchase.distributor_name || 'نامشخص'}</td>
                <td>${this.formatDate(purchase.created_at)}</td>
                <td class="amount-buy">${this.formatPrice(subtotal)}</td>
                <td class="amount-ship ${shipping === 0 ? 'free' : ''}">${shipping === 0 ? 'رایگان' : this.formatPrice(shipping)}</td>
                <td class="amount-total">${this.formatPrice(grand)}</td>
                <td>${methodLabel}</td>
                <td>${this.purchaseReceiptsCellHtml(purchase)}</td>
                <td><span class="status-badge ${this.getOrderStatusClass(purchase.status)}">${this.getOrderStatusLabel(purchase.status)}</span></td>
                <td><button type="button" class="btn-secondary btn-sm print-purchase-invoice" data-id="${purchase.id}" title="چاپ فاکتور خرید"><i class="fas fa-print"></i> چاپ فاکتور</button></td>
                <td><div class="action-cell">${actions}</div></td>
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
                html += `<button type="button" class="btn-secondary btn-sm pa-page-btn" data-page="${p - 1}" ${p <= 1 ? 'disabled' : ''} style="padding:4px 10px;">قبلی</button>`;
                for (let i = 1; i <= pages; i++) {
                    const active = i === p;
                    html += `<button type="button" class="btn-sm pa-page-btn" data-page="${i}" style="padding:4px 10px;min-width:34px;${active ? 'background:var(--mustard-yellow);color:#1a1a1a;border:none;font-weight:700;' : 'background:rgba(255,255,255,0.06);color:#fff;border:1px solid rgba(255,255,255,0.12);'}">${i}</button>`;
                }
                html += `<button type="button" class="btn-secondary btn-sm pa-page-btn" data-page="${p + 1}" ${p >= pages ? 'disabled' : ''} style="padding:4px 10px;">بعدی</button>`;
                pager.innerHTML = html;
                if (!pager.dataset.bound) {
                    pager.dataset.bound = '1';
                    pager.addEventListener('click', (e) => {
                        const btn = e.target.closest('.pa-page-btn');
                        if (!btn || btn.disabled) return;
                        const np = parseInt(btn.getAttribute('data-page') || '1', 10);
                        this.renderPurchaseApprovals(np);
                    });
                }
            }
        }
    }

    receiptsCellHtml(order) {
        const receipts = this.getOrderReceipts(order);
        if (!receipts.length) {
            return '<span style="color:#7f8c8d;">—</span>';
        }
        const shown = receipts.slice(0, 2).map(receipt => {
            const url = receipt.url || '';
            if (this.isImageUrl(url)) {
                return `<img class="receipt-thumb view-receipt" data-order="${order.id}" src="${url}" alt="رسید" title="مشاهده رسید" />`;
            }
            return `<button type="button" class="receipt-file-chip view-receipt" data-order="${order.id}" title="مشاهده فایل"><i class="fas fa-paperclip"></i> فایل</button>`;
        }).join('');
        const more = receipts.length > 2
            ? `<span class="receipt-more view-receipt" data-order="${order.id}">+${receipts.length - 2} بیشتر</span>`
            : '';
        return `<div class="receipt-cell">${shown}${more}</div>`;
    }

    getPurchaseReceipts(purchase) {
        const rows = Array.isArray(purchase && purchase.receipts) ? purchase.receipts : [];
        return rows.filter(r => r && r.url).map(r => ({ url: r.url, name: r.name || '' }));
    }

    purchaseReceiptsCellHtml(purchase) {
        const receipts = this.getPurchaseReceipts(purchase);
        if (!receipts.length) {
            return '<span style="color:#7f8c8d;">—</span>';
        }
        const shown = receipts.slice(0, 2).map(receipt => {
            const url = receipt.url || '';
            if (this.isImageUrl(url)) {
                return `<img class="receipt-thumb view-purchase-receipt" data-id="${purchase.id}" src="${url}" alt="رسید" title="مشاهده رسید" />`;
            }
            return `<button type="button" class="receipt-file-chip view-purchase-receipt" data-id="${purchase.id}" title="مشاهده فایل"><i class="fas fa-paperclip"></i> فایل</button>`;
        }).join('');
        const more = receipts.length > 2
            ? `<span class="receipt-more view-purchase-receipt" data-id="${purchase.id}">+${receipts.length - 2} بیشتر</span>`
            : '';
        return `<div class="receipt-cell">${shown}${more}</div>`;
    }


    // ========================================
    // PRINT: چاپ فاکتور (سبک حسابداری)
    // ========================================

    async printOrderInvoice(order) {
        if (!order) return;

        let full = order;
        if (!Array.isArray(order.items) || !order.items.length) {
            try {
                const res = await apiGet(`orders/${order.id}/`);
                if (res && res.success && res.data) full = res.data;
            } catch (e) { /* noop */ }
        }

        const fa = (n) => {
            if (n === null || n === undefined || isNaN(Number(n))) return '۰';
            return Math.round(Number(n)).toLocaleString('fa-IR');
        };
        const money = (n) => `<span class="money"><span class="cur">تومان</span><span class="amt">${fa(n)}</span></span>`;
        const fmt = (d) => this.formatDate ? this.formatDate(d) : (d || '-');
        const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

        const items = Array.isArray(full.items) ? full.items : [];
        const paid = Number(full.paid_amount || 0);
        const total = Number(full.total_price || 0);
        const shipping = Number(full.shipping_cost || 0);
        const subtotal = Number(full.subtotal !== undefined ? full.subtotal : Math.max(total - shipping, 0));
        const couponDiscount = Math.max(0, Number(full.total_discount || full.discount_amount || 0));
        const isDebtInvoice = full.debt_recorded !== false
            && full.finance_reversed !== true
            && full.status !== 'CANCELLED'
            && full.status !== 'REJECTED';
        const remainingRaw = (full.remaining_amount !== undefined && full.remaining_amount !== null)
            ? Number(full.remaining_amount)
            : Math.max(total - paid, 0);
        const remain = isDebtInvoice ? Math.max(remainingRaw, 0) : 0;
        let totalCustDebt = (full.customer_account_balance !== undefined && full.customer_account_balance !== null)
            ? Math.max(0, Math.round(Number(full.customer_account_balance)))
            : ((full.customer_total_debt !== undefined && full.customer_total_debt !== null)
                ? Math.max(0, Math.round(Number(full.customer_total_debt)))
                : remain);

        const paymentLabels = {
            'ONLINE': 'آنلاین', 'CARD': 'کارت به کارت', 'CASH': 'نقدی',
            'CHEQUE': 'چک', 'CHECK': 'چک', 'BALANCE': 'کیف پول/مانده', 'CREDIT': 'اعتباری'
        };
        const method = paymentLabels[full.payment_method] || full.payment_method || '-';

        const itemRows = items.length ? items.map((it, i) => {
            const name = esc((it && (it.product_name || it.name)) || 'کالا');
            const qty = parseInt(it.quantity) || 1;
            const price = Number(it.price) || 0;
            const unit = esc((it && (it.unit_label || (it.unit === 'carton' ? 'کارتن' : 'عدد'))) || 'عدد');
            return `<tr>
                <td style="text-align:center;">${fa(i + 1)}</td>
                <td>${name}</td>
                <td style="text-align:center;">${unit}</td>
                <td style="text-align:center;">${fa(qty)}</td>
                <td class="num">${money(price)}</td>
                <td class="num">${money(it.discount || 0)}</td>
                <td class="num">${money(price * qty)}</td>
            </tr>`;
        }).join('') : '<tr><td colspan="7" style="text-align:center;color:#777;">-</td></tr>';

        const statusLabel = this.getOrderStatusLabel ? this.getOrderStatusLabel(full.status) : (full.status || '-');
        const printTime = new Date().toLocaleString('fa-IR');
        const invoiceNo = esc(full.invoice_number || full.id);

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
                 onerror="this.onerror=null;var d=this.dataset;if(!d.f){d.f=1;this.src='image/logo.jpg';}if(!d.s){d.s=1;this.src='image/log/logo.jpg';}">
            <div class="brand-name">پخش زمانی</div>
        </div>
        <div class="head-strip">
            <div class="side" style="text-align:right;">شماره فاکتور: <b dir="ltr">#${invoiceNo}</b></div>
            <div class="doc-title">فاکتور فروش</div>
            <div class="side" style="text-align:left;">زمان چاپ: <b>${esc(printTime)}</b></div>
        </div>
        <div class="meta">
            <div class="meta-item"><span class="k">نام مشتری:</span><span class="v">${esc(full.customer_name || '-')}</span></div>
            <div class="meta-item"><span class="k">شماره سفارش:</span><span class="v" dir="ltr">#${esc(full.id)}</span></div>
            <div class="meta-item"><span class="k">تاریخ فاکتور:</span><span class="v">${esc(fmt(full.created_at))}</span></div>
            <div class="meta-item"><span class="k">روش پرداخت:</span><span class="v">${esc(method)}</span></div>
            <div class="meta-item"><span class="k">وضعیت:</span><span class="v">${esc(statusLabel)}</span></div>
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
            <tr><td>جمع اقلام:</td><td class="val">${money(subtotal)}</td></tr>
            ${shipping > 0 ? `<tr><td>هزینه ارسال:</td><td class="val">${money(shipping)}</td></tr>` : ''}
            ${couponDiscount > 0 ? `<tr><td>تخفیف کوپن:</td><td class="val">${money(couponDiscount)}</td></tr>` : ''}
            <tr style="background:#f9f9f9;font-weight:600;"><td>مبلغ نهایی فاکتور:</td><td class="val">${money(total)}</td></tr>
            <tr><td>پرداختی جدید:</td><td class="val">${money(paid)}</td></tr>
            <tr><td style="color:#d35400;font-weight:600;">مانده بدهی این خرید:</td><td class="val" style="color:#d35400;font-weight:600;">${money(remain)}</td></tr>
            <tr class="final"><td style="color:#c0392b;font-weight:bold;">مانده حساب کل (جمع کل بدهی ها):</td><td class="val final" style="color:#c0392b;font-weight:bold;">${money(totalCustDebt)}</td></tr>
        </table>
        <div class="sign">
            <div class="box">امضای خریدار</div>
            <div class="box">امضا و مهر فروشنده</div>
        </div>
        <div class="terms">
            <div class="card">شماره کارت: <span dir="ltr">۵۰۴۱۷۲۱۰۵۶۹۷۲۳۸۴</span> - محسن زمانی (بانک رسالت)</div>
            <div class="card">شماره شبا: <span dir="ltr">۴۰۰۷۰۰۰۰۱۰۰۰۱۱۶۱۲۴۳۲۹۰۰۱</span> - محسن زمانی (بانک رسالت)</div>
            <div class="legal">این فاکتور پس از امضاء اینجانب یا نماینده ام سند تجاری تلقی شده و اجناس این فاکتور را صحیح و سالم تحویل گرفته و متعهد به پرداخت کل مانده حساب می باشم</div>
            <div class="thanks">باتشکر از شما ، پخش زمانی</div>
        </div>
    </div>
</body>
</html>`;

        const win = window.open('', '_blank', 'width=900,height=700');
        if (!win) {
            alert('پنجره چاپ باز نشد. لطفاً اجازه پاپ‌آپ را فعال کنید.');
            return;
        }
        win.document.open();
        win.document.write(html);
        win.document.close();
    }

    async printPurchaseInvoice(purchaseOrId) {
        let purchase = purchaseOrId;

        if (purchaseOrId && typeof purchaseOrId !== 'object') {
            try {
                const res = await apiGet(`distributors/purchases/${encodeURIComponent(purchaseOrId)}/`);
                if (res && res.success && res.data) purchase = res.data;
            } catch (e) { /* noop */ }
        } else if (purchase && (!Array.isArray(purchase.items) || !purchase.items.length)) {
            try {
                const res = await apiGet(`distributors/purchases/${encodeURIComponent(purchase.id)}/`);
                if (res && res.success && res.data) purchase = res.data;
            } catch (e) { /* noop */ }
        }

        if (!purchase || purchase.id == null) {
            this.showError('اطلاعات فاکتور خرید در دسترس نیست.');
            return;
        }

        const fa = (n) => {
            if (n === null || n === undefined || isNaN(Number(n))) return '۰';
            return Math.round(Number(n)).toLocaleString('fa-IR');
        };
        const money = (n) => `<span class="money"><span class="cur">تومان</span><span class="amt">${fa(n)}</span></span>`;
        const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        const fmt = (d) => this.formatDate ? this.formatDate(d) : (d || '-');

        const items = Array.isArray(purchase.items) ? purchase.items : [];
        const total = Number(purchase.total_amount || 0);
        const paid = Number(purchase.paid_amount || 0);
        const remain = purchase.remaining_amount != null
            ? Math.max(Number(purchase.remaining_amount), 0)
            : Math.max(total - paid, 0);
        const totalDebt = purchase.distributor_total_balance != null
            ? Math.max(Number(purchase.distributor_total_balance), 0)
            : remain;
        const subtotal = purchase.subtotal != null
            ? Number(purchase.subtotal)
            : Math.max(total - Number(purchase.shipping_cost || 0), 0);
        const shipping = Number(purchase.shipping_cost || 0);
        const method = purchase.payment_method_label
            || (this.getPaymentMethodLabel ? this.getPaymentMethodLabel(purchase.payment_method) : (purchase.payment_method || '-'));
        const statusLabel = purchase.status_label
            || (this.getOrderStatusLabel ? this.getOrderStatusLabel(purchase.status) : (purchase.status || '-'));

        const itemRows = items.length ? items.map((it, i) => {
            const name = esc((it && (it.product_name || it.name)) || 'کالا');
            const qty = parseInt(it && it.quantity) || 1;
            const price = Number(it && it.price) || 0;
            const unit = esc((it && (it.unit_label || (it.unit === 'carton' ? 'کارتن' : 'بسته'))) || 'بسته');
            return `<tr>
                <td style="text-align:center;">${fa(i + 1)}</td>
                <td>${name}</td>
                <td style="text-align:center;">${unit}</td>
                <td style="text-align:center;">${fa(qty)}</td>
                <td class="num">${money(price)}</td>
                <td class="num">${money(0)}</td>
                <td class="num">${money(price * qty)}</td>
            </tr>`;
        }).join('') : '<tr><td colspan="7" style="text-align:center;color:#777;">-</td></tr>';

        const printTime = new Date().toLocaleString('fa-IR');
        const invoiceNo = esc(purchase.invoice_number || purchase.id);
        const printZoom = items.length > 16 ? 0.72 : items.length > 13 ? 0.8 : items.length > 10 ? 0.9 : 1;
        const distName = esc(purchase.distributor_name || 'پخشکننده');

        const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8">
<title>فاکتور خرید از شرکت #${invoiceNo}</title>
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
    table { width: 100%; border-collapse: collapse; }
    .items th { background: #1f3864; color: #fff; padding: 3px 3px; font-size: 10px; border: 1px solid #1f3864; white-space: nowrap; }
    .items td { padding: 2.5px 3px; font-size: 10px; border: 1px solid #33415e; vertical-align: middle; }
    .items tbody tr:nth-child(even) td { background: #f5f7fb; }
    .num, .val { white-space: nowrap; direction: ltr; unicode-bidi: isolate; text-align: left; font-variant-numeric: tabular-nums; }
    .money { display: inline-flex; align-items: baseline; gap: 3px; direction: ltr; unicode-bidi: isolate; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .money .amt { font-weight: 600; }
    .money .cur { font-size: 9px; color: #555; }
    .totals { width: 66%; margin-right: auto; margin-top: 5px; border: 1px solid #33415e; }
    .totals td { padding: 3px 6px; font-size: 10.5px; border: 1px solid #33415e; }
    .totals .final { background: #fff3cd; font-weight: bold; font-size: 11.5px; }
    .sign { display: flex; justify-content: space-between; gap: 14px; margin-top: 10px; padding: 0 10px; font-size: 10.5px; color: #333; }
    .sign .box { text-align: center; width: 44%; border-top: 1.5px solid #444; padding-top: 3px; font-weight: bold; }
    .terms { margin: 6px 8px 0; padding: 5px 7px; border: 1px dashed #1f3864; background: #f8fafd; font-size: 9.5px; line-height: 1.55; }
    .terms .card { font-weight: 700; color: #1f3864; font-size: 10px; }
    .terms .legal { color: #333; text-align: justify; margin-top: 3px; }
    .terms .thanks { text-align: center; font-weight: 700; color: #1f3864; margin-top: 3px; }
    .btn-print { display: block; margin: 8px auto; padding: 6px 16px; font-size: 12px; cursor: pointer; background: #1f3864; color: #fff; border: none; border-radius: 6px; }
    @media print { .btn-print { display: none !important; } * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } html, body { width: auto !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; } .invoice { max-width: 100% !important; width: 100% !important; border-width: 1px; page-break-inside: auto; overflow: visible !important; } table { width: 100% !important; max-width: 100% !important; table-layout: fixed !important; } td, th { overflow-wrap: break-word; word-break: break-word; } .num, .val, .money { white-space: nowrap !important; word-break: normal !important; overflow-wrap: normal !important; } thead { display: table-header-group; } tr, .totals, .terms, .sign, .meta-item { page-break-inside: avoid; page-break-after: auto; } .items th { font-size: 9px !important; padding: 2px 2px !important; } .items td { font-size: 9px !important; padding: 2px 2px !important; } .totals td { font-size: 9.5px !important; padding: 2px 5px !important; } .terms { font-size: 9px !important; } }
</style>
</head>
<body>
<button class="btn-print" onclick="window.print()">چاپ فاکتور</button>
<div class="invoice" style="zoom:${printZoom}">
    <div class="invoice-header">
        <img src="image/sarfactor.jpg" alt="لوگو فاکتور" class="logo"
             onerror="this.onerror=null;var d=this.dataset;if(!d.f){d.f=1;this.src='image/logo.jpg';}if(!d.s){d.s=1;this.src='image/log/logo.jpg';}">
        <div class="brand-name">پخش زمانی</div>
    </div>
    <div class="head-strip">
        <div class="side" style="text-align:right;">شماره فاکتور: <b dir="ltr">#${invoiceNo}</b></div>
        <div class="doc-title">فاکتور خرید از شرکت</div>
        <div class="side" style="text-align:left;">زمان چاپ: <b>${esc(printTime)}</b></div>
    </div>
    <div class="meta">
        <div class="meta-item"><span class="k">نام پخشکننده:</span><span class="v">${distName}</span></div>
        <div class="meta-item"><span class="k">شماره خرید:</span><span class="v" dir="ltr">#${esc(purchase.id)}</span></div>
        <div class="meta-item"><span class="k">تاریخ خرید:</span><span class="v">${esc(fmt(purchase.created_at))}</span></div>
        <div class="meta-item"><span class="k">روش پرداخت:</span><span class="v">${esc(method)}</span></div>
        <div class="meta-item"><span class="k">وضعیت:</span><span class="v">${esc(statusLabel)}</span></div>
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
        <tr><td>جمع اقلام:</td><td class="val">${money(subtotal)}</td></tr>
        ${shipping > 0 ? `<tr><td>هزینه ارسال:</td><td class="val">${money(shipping)}</td></tr>` : ''}
        <tr style="background:#f9f9f9;font-weight:600;"><td>مبلغ کل فاکتور:</td><td class="val">${money(total)}</td></tr>
        <tr><td>تسویه شده:</td><td class="val">${money(paid)}</td></tr>
        <tr><td style="color:#d35400;font-weight:600;">مانده بدهی این خرید:</td><td class="val" style="color:#d35400;font-weight:600;">${money(remain)}</td></tr>
        <tr class="final"><td style="color:#c0392b;font-weight:bold;">مانده حساب کل پخشکننده:</td><td class="val final" style="color:#c0392b;font-weight:bold;">${money(totalDebt)}</td></tr>
    </table>
    <div class="sign">
        <div class="box">امضای پخشکننده</div>
        <div class="box">امضا و مهر شرکت</div>
    </div>
    <div class="terms">
        <div class="card">شماره کارت: <span dir="ltr">۵۰۴۱۷۲۱۰۵۶۹۷۲۳۸۴</span> - محسن زمانی (بانک رسالت)</div>
        <div class="card">شماره شبا: <span dir="ltr">۴۰۰۷۰۰۰۰۱۰۰۰۱۱۶۱۲۴۳۲۹۰۰۱</span> - محسن زمانی (بانک رسالت)</div>
        <div class="legal">این فاکتور خرید از شرکت پس از امضاء اینجانب یا نماینده ام سند تجاری تلقی شده و اجناس آن را صحیح و سالم تحویل گرفتهام.</div>
        <div class="thanks">باتشکر از شما ، پخش زمانی</div>
    </div>
</div>
</body>
</html>`;

        const win = window.open('', '_blank', 'width=900,height=700');
        if (!win) {
            alert('پنجره چاپ باز نشد. لطفاً اجازه پاپآپ را فعال کنید.');
            return;
        }
        win.document.open();
        win.document.write(html);
        win.document.close();
    }

    // ========================================
    // ORDER DETAIL MODAL (تایید فاکتور با جزئیات کامل خرید)
    // ========================================

    openOrderDetail(order) {
        let modal = document.getElementById('orderDetailModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.className = 'modal-overlay';
            modal.id = 'orderDetailModal';
            modal.innerHTML = `
                <div class="modal-box" style="max-width:660px;width:100%;">
                    <h3><i class="fas fa-file-invoice"></i> جزئیات فاکتور خرید</h3>
                    <div style="max-height:65vh;overflow-y:auto;padding:2px;" id="orderDetailBody"></div>
                    <div class="modal-actions" id="orderDetailActions"></div>
                </div>
            `;
            document.body.appendChild(modal);
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    modal.classList.remove('active');
                    document.body.style.overflow = '';
                }
            });
        }

        const methodLabels = this.getPaymentMethodLabel.bind(this);

        const items = Array.isArray(order.items) ? order.items : [];
        const itemsHtml = items.length ? items.map(it => {
            const qty = Number(it.quantity) || 0;
            const price = Number(it.price) || 0;
            const unit = it.unit_label || (it.unit === 'carton' ? 'کارتن' : 'بسته');
            return `
                <tr style="border-bottom:1px solid rgba(255,255,255,0.06);">
                    <td style="padding:8px;text-align:right;">${it.product_name || ('محصول #' + it.product)}</td>
                    <td style="padding:8px;text-align:center;">${unit}</td>
                    <td style="padding:8px;text-align:center;">${qty}</td>
                    <td style="padding:8px;text-align:center;">${this.formatPrice(price)}</td>
                    <td style="padding:8px;text-align:center;"><strong>${this.formatPrice(price * qty)}</strong></td>
                </tr>`;
        }).join('') : '<tr><td colspan="5" style="text-align:center;color:var(--text-gray);padding:14px;">آیتمی ثبت نشده است</td></tr>';

        const body = document.getElementById('orderDetailBody');
        body.innerHTML = `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px 18px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);border-radius:12px;padding:16px;margin-bottom:14px;font-size:13px;">
                <div><span style="color:var(--text-gray);">شماره فاکتور:</span> <strong>#${order.invoice_number || order.id}</strong></div>
                <div><span style="color:var(--text-gray);">مبلغ کل:</span> <strong>${this.formatPrice(order.grand_total !== undefined ? order.grand_total : order.total_price)}</strong></div>
                <div><span style="color:var(--text-gray);">تخفیف:</span> <strong style="color:#2ecc71;">${Number(order.total_discount || order.discount_amount || 0) > 0 ? '- ' + this.formatPrice(Number(order.total_discount || order.discount_amount || 0)) : '—'}</strong></div>
                <div><span style="color:var(--text-gray);">مشتری:</span> <strong>${order.customer_name || 'نامشخص'}</strong></div>
                <div><span style="color:var(--text-gray);">تاریخ ثبت:</span> <strong>${this.formatDate(order.created_at)}</strong></div>
                <div><span style="color:var(--text-gray);">روش پرداخت:</span> <strong>${methodLabels(order.payment_method)}</strong></div>
                <div><span style="color:var(--text-gray);">وضعیت:</span> <span class="status-badge ${this.getOrderStatusClass(order.status)}">${this.getOrderStatusLabel(order.status)}</span></div>
            </div>
            <div style="font-size:13px;font-weight:bold;margin-bottom:8px;">📦 محصولات خریداری‌شده</div>
            <table style="width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:14px;">
                <thead>
                    <tr style="color:var(--text-gray);border-bottom:1px solid rgba(255,255,255,0.1);">
                        <th style="padding:8px;text-align:right;">نام محصول</th>
                        <th style="padding:8px;text-align:center;">نوع بسته</th>
                        <th style="padding:8px;text-align:center;">تعداد</th>
                        <th style="padding:8px;text-align:center;">قیمت واحد</th>
                        <th style="padding:8px;text-align:center;">جمع</th>
                    </tr>
                </thead>
                <tbody>${itemsHtml}</tbody>
            </table>
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:13px;">
                <div style="background:rgba(241,196,15,0.10);border:1px solid rgba(241,196,15,0.25);border-radius:10px;padding:10px 14px;flex:1;min-width:130px;">هزینه خرید: <strong style="color:#f1c40f;">${this.formatPrice(order.subtotal !== undefined ? order.subtotal : order.total_price)}</strong></div>
                <div style="background:rgba(52,152,219,0.10);border:1px solid rgba(52,152,219,0.25);border-radius:10px;padding:10px 14px;flex:1;min-width:130px;">هزینه ارسال: <strong style="color:#3498db;">${Number(order.shipping_cost || 0) === 0 ? 'رایگان' : this.formatPrice(order.shipping_cost)}</strong></div>
                <div style="background:rgba(46,204,113,0.10);border:1px solid rgba(46,204,113,0.25);border-radius:10px;padding:10px 14px;flex:1;min-width:130px;">جمع کل: <strong style="color:#2ecc71;">${this.formatPrice(order.grand_total !== undefined ? order.grand_total : order.total_price)}</strong></div>
            </div>
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:13px;margin-top:8px;">
                <div style="background:rgba(255,255,255,0.03);border-radius:10px;padding:10px 14px;flex:1;min-width:130px;">پرداخت شده: <strong style="color:#2ecc71;">${this.formatPrice(order.paid_amount || 0)}</strong></div>
                <div style="background:rgba(255,255,255,0.03);border-radius:10px;padding:10px 14px;flex:1;min-width:130px;">مانده بدهی: <strong style="color:#e74c3c;">${this.formatPrice(this._orderRemaining(order))}</strong></div>
            </div>
            ${(() => {
                const receipts = this.getOrderReceipts(order);
                if (!receipts.length) return '';
                return `
                    <div style="font-size:13px;font-weight:bold;margin:14px 0 8px;"><i class="fas fa-paperclip"></i> رسید پرداخت</div>
                    <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;">
                        ${receipts.map(r => `
                            <button class="btn-secondary btn-sm view-receipt" data-order="${order.id}"><i class="fas fa-paperclip"></i> ${r.name || 'مشاهده رسید'}</button>
                        `).join('')}
                    </div>
                `;
            })()}
        `;

        let actionsHtml = '<button class="btn-secondary" id="closeOrderDetailModal">بستن</button><button class="btn-primary" id="printOrderFromDetail"><i class="fas fa-print"></i> چاپ فاکتور</button>';
        if (order.status === 'PENDING' || order.status === 'AWAITING_APPROVAL') {
            actionsHtml = '<button class="btn-primary" id="approveOrderFromDetail"><i class="fas fa-check"></i> تایید فاکتور</button>' + actionsHtml + '<button class="btn-danger" id="rejectOrderFromDetail"><i class="fas fa-times"></i> رد فاکتور</button>';
        }
        document.getElementById('orderDetailActions').innerHTML = actionsHtml;

        document.getElementById('closeOrderDetailModal').addEventListener('click', () => {
            modal.classList.remove('active');
            document.body.style.overflow = '';
        });
        const printBtn = document.getElementById('printOrderFromDetail');
        if (printBtn) {
            printBtn.addEventListener('click', () => { this.printOrderInvoice(order); });
        }
        const approveBtn = document.getElementById('approveOrderFromDetail');
        if (approveBtn) {
            approveBtn.addEventListener('click', async () => {
                const ok = await this.performConfirm(order.id);
                if (ok) { modal.classList.remove('active'); document.body.style.overflow = ''; }
            });
        }
        const rejectBtn = document.getElementById('rejectOrderFromDetail');
        if (rejectBtn) {
            rejectBtn.addEventListener('click', async () => {
                const ok = await this.performRejectInvoice(order.id);
                if (ok) { modal.classList.remove('active'); document.body.style.overflow = ''; }
            });
        }

        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    async performConfirm(id) {
        // خواندن مبلغ تسویه تأییدی از ورودی دستی منشی (اگر وجود داشته باشد)
        const settlementInput = document.querySelector(`.settlement-confirm-input[data-id="${id}"]`);
        const body = {};
        if (settlementInput && settlementInput.value) {
            const v = parseInt(settlementInput.value, 10);
            if (!isNaN(v) && v >= 0) body.settlement_confirmed_amount = v;
        }
        if (!confirm(`آیا از تایید فاکتور #${id} اطمینان دارید؟`)) return false;
        const response = await apiPost(`orders/${id}/confirm/`, body);
        if (response.success) {
            this.showSuccess(`فاکتور #${id} تأیید و به‌صورت رسمی در حساب مشتری ثبت شد`);
            await this.refreshAfterOrderAction();
            return true;
        }
        this.showError(apiErrorText(response, `تایید فاکتور #${id} انجام نشد`));
        return false;
    }

    async performRejectInvoice(id) {
        const reason = await this.askRejectReason(id);
        if (reason === null) return false;

        const response = await apiPost(`orders/${id}/reject_invoice/`, { reason: reason });
        if (response.success) {
            const note = (response.data && response.data.review_note)
                ? ` — دلیل ثبت‌شده: ${response.data.review_note}`
                : '';
            this.showSuccess(`فاکتور #${id} رد شد؛ هیچ بدهی یا پرداختی در حساب مشتری ثبت نشد${note}`);
            await this.refreshAfterOrderAction();
            return true;
        }
        this.showError(apiErrorText(response, `رد فاکتور #${id} انجام نشد`));
        return false;
    }

    // ===== اعمال/حذف تخفیف روی فاکتور (فقط تا پیش از تأیید نهایی) =====
    async applyInvoiceDiscount(id) {
        const input = document.querySelector(`.discount-amount-input[data-id="${id}"]`);
        const raw = input ? String(input.value || '').replace(/[,\s]/g, '').trim() : '';
        const amount = Number(raw);
        if (!raw || isNaN(amount) || amount <= 0) {
            this.showError('مبلغ تخفیف را به تومان وارد کنید');
            if (input) input.focus();
            return false;
        }
        const response = await apiPost(`orders/${id}/apply_discount/`, {
            discount_amount: Math.round(amount)
        });
        if (response.success) {
            this.showSuccess(`تخفیف ${this.formatPrice(Math.round(amount))} روی فاکتور #${id} اعمال شد`);
            await this.refreshAfterOrderAction();
            return true;
        }
        this.showError(apiErrorText(response, `اعمال تخفیف فاکتور #${id} انجام نشد`));
        return false;
    }

    async clearInvoiceDiscount(id) {
        const response = await apiPost(`orders/${id}/apply_discount/`, { clear: true });
        if (response.success) {
            this.showSuccess(`تخفیف فاکتور #${id} حذف شد`);
            await this.refreshAfterOrderAction();
            return true;
        }
        this.showError(apiErrorText(response, `حذف تخفیف فاکتور #${id} انجام نشد`));
        return false;
    }

    // مودال دلیل رد فاکتور (به‌جای prompt مرورگر) با دلایل آماده
    askRejectReason(id) {
        return new Promise((resolve) => {
            const presets = [
                'رسید پرداخت نامعتبر است',
                'مبلغ رسید با فاکتور نمی‌خواند',
                'به درخواست خود مشتری',
                'کالا موجود نیست',
            ];
            const overlay = document.createElement('div');
            overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.68);z-index:11000;display:flex;align-items:center;justify-content:center;padding:16px;';
            overlay.innerHTML = `
                <div style="background:#1b1f24;border:1px solid rgba(255,255,255,.12);border-radius:16px;max-width:460px;width:100%;padding:22px;box-shadow:0 24px 70px rgba(0,0,0,.55);">
                    <div style="display:flex;align-items:center;gap:8px;font-size:16px;font-weight:700;color:#e74c3c;margin-bottom:6px;">
                        <i class="fas fa-times-circle"></i> رد فاکتور #${id}
                    </div>
                    <div style="font-size:12px;color:#9aa5b1;line-height:1.9;margin-bottom:14px;">
                        با رد فاکتور هیچ بدهی، موجودی یا پرداختی در حساب مشتری ثبت نمی‌شود و مبلغ پرداخت‌شده (اگر باشد) به‌عنوان اعتبار مشتری باقی می‌ماند.
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
                        ${presets.map((p) => `<button type="button" class="reject-reason-chip" data-reason="${p}" style="font-size:11px;padding:6px 10px;border-radius:20px;border:1px solid rgba(241,196,15,.35);background:rgba(241,196,15,.08);color:#f1c40f;cursor:pointer;font-family:inherit;">${p}</button>`).join('')}
                    </div>
                    <textarea class="reject-reason-input" rows="3" placeholder="دلیل رد فاکتور (اختیاری) — به مشتری نشان داده می‌شود" style="width:100%;box-sizing:border-box;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.15);border-radius:10px;color:#fff;padding:10px;font-family:inherit;font-size:13px;resize:vertical;"></textarea>
                    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;">
                        <button type="button" class="reject-cancel" style="padding:9px 18px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#cfd8e3;cursor:pointer;font-family:inherit;">انصراف</button>
                        <button type="button" class="reject-confirm" style="padding:9px 18px;border-radius:10px;border:none;background:#e74c3c;color:#fff;font-weight:700;cursor:pointer;font-family:inherit;">رد فاکتور</button>
                    </div>
                </div>`;

            const textarea = overlay.querySelector('.reject-reason-input');
            const finish = (value) => {
                overlay.remove();
                document.removeEventListener('keydown', onKey);
                resolve(value);
            };
            const onKey = (e) => {
                if (e.key === 'Escape') finish(null);
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) finish(textarea.value.trim());
            };

            overlay.querySelectorAll('.reject-reason-chip').forEach((chip) => {
                chip.addEventListener('click', () => {
                    textarea.value = chip.dataset.reason || '';
                    textarea.focus();
                });
            });
            overlay.querySelector('.reject-cancel').addEventListener('click', () => finish(null));
            overlay.querySelector('.reject-confirm').addEventListener('click', () => finish(textarea.value.trim()));
            overlay.addEventListener('click', (e) => { if (e.target === overlay) finish(null); });
            document.addEventListener('keydown', onKey);

            document.body.appendChild(overlay);
            textarea.focus();
        });
    }

    async performCancel(id) {
        if (!confirm(`آیا از لغو فاکتور #${id} اطمینان دارید؟`)) return false;
        const response = await apiPost(`orders/${id}/cancel/`);
        if (response.success) {
            this.showSuccess(`فاکتور #${id} با موفقیت لغو شد`);
            await this.refreshAfterOrderAction();
            return true;
        }
        this.showError('خطا در لغو فاکتور');
        return false;
    }

    async performPurchaseAction(id, action, label, body) {
        if (!confirm(`آیا از ${label} خرید #${id} اطمینان دارید؟`)) return false;
        const response = await apiPost(`distributors/purchases/${id}/${action}/`, body || {});
        if (response.success) {
            this.showSuccess(`خرید #${id} با موفقیت ${label} شد`);
            await this.loadPurchases();
            this.renderPurchaseApprovals();
            // جدول حسابداری پخشکنندگان و مانده حساب بلافاصله بعد از تأیید/رد بهروز شوند
            try {
                if (typeof window.loadDistributorAccountingReport === 'function') {
                    await window.loadDistributorAccountingReport({ silent: true });
                }
            } catch (_) { /* noop */ }
            try {
                await this.loadDashboard();
                this.renderDashboard();
            } catch (_) { /* noop */ }
            return true;
        }
        this.showError(`خطا در ${label} خرید: ` + ((response.data && (response.data.detail || response.data.error)) || 'خطا'));
        return false;
    }

    // به‌روزرسانی همزمان تمام بخش‌های پنل منشی (فاکتورها، مشتریان، گزارش مالی و داشبورد)
    async refreshAfterOrderAction() {
        try {
            if (typeof window.loadFinancialData === 'function') window.loadFinancialData();
        } catch (e) { /* noop */ }
        try {
            if (typeof window.loadCustomersData === 'function') window.loadCustomersData();
        } catch (e) { /* noop */ }
        try {
            await this.loadOrders();
            this.renderOrders();
        } catch (e) { /* noop */ }
        try {
            await this.loadTransactions();
            this.renderTransactions();
        } catch (e) { /* noop */ }
        try {
            await this.loadDashboard();
            this.renderDashboard();
            this.renderDashboardDetails();
        } catch (e) { /* noop */ }
    }

    getOrderReceipts(order) {
        const seen = {};
        const result = [];
        const push = (url, name, extra) => {
            if (!url || seen[url]) return;
            seen[url] = true;
            result.push(Object.assign({ url: url, name: name || '' }, extra || {}));
        };

        // رسیدهای چندفایلی جدید
        (Array.isArray(order && order.receipts) ? order.receipts : []).forEach(r => {
            push(r.url, r.name, { payment: r.payment });
        });

        // سازگاری با ساختار پرداخت‌ها (نسخه قبلی + receipts_info)
        const payments = Array.isArray(order && order.payments) ? order.payments : [];
        payments.forEach(p => {
            if (!p) return;
            if (p.receipt) {
                push(p.receipt, p.receipt_name, { status: p.status, method: p.method });
            }
            (Array.isArray(p.receipts_info) ? p.receipts_info : []).forEach(r => {
                push(r.url, r.name, { status: p.status, method: p.method });
            });
        });

        return result;
    }

    isImageUrl(url) {
        return /\.(png|jpe?g|gif|webp|bmp)$/i.test((url || '').split('?')[0]);
    }

    receiptBlockHtml(receipt) {
        const url = receipt.url;
        const name = receipt.name || 'رسید';
        const preview = this.isImageUrl(url)
            ? `<img src="${url}" alt="${name}" style="max-width:100%;max-height:320px;border-radius:10px;border:1px solid rgba(255,255,255,0.1);display:block;margin:0 auto;">`
            : `<div style="padding:22px;text-align:center;color:var(--text-gray);border:1px dashed rgba(255,255,255,0.2);border-radius:10px;"><i class="fas fa-file-pdf" style="font-size:34px;display:block;margin-bottom:8px;color:#e74c3c;"></i>فایل PDF قابل دانلود است</div>`;
        const statusLabel = receipt.status === 'SUCCESS' ? 'تایید شده' : 'در انتظار تایید';
        return `
            <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);border-radius:12px;padding:12px;margin-bottom:12px;">
                <div style="font-size:12.5px;color:var(--text-gray);margin-bottom:10px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
                    <span><i class="fas fa-paperclip"></i> ${name}</span>
                    <span class="status-badge ${receipt.status === 'SUCCESS' ? 'paid' : 'waiting'}">${statusLabel}</span>
                </div>
                ${preview}
                <div style="text-align:center;margin-top:10px;">
                    <a href="${url}" target="_blank" rel="noopener" class="btn-secondary btn-sm" download="${name}"><i class="fas fa-download"></i> دانلود فایل</a>
                </div>
            </div>
        `;
    }

    openReceiptModal(receipts) {
        if (!Array.isArray(receipts) || receipts.length === 0) {
            this.showError('رسیدی برای این سفارش ثبت نشده است.');
            return;
        }
        let modal = document.getElementById('receiptModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.className = 'modal-overlay';
            modal.id = 'receiptModal';
            modal.innerHTML = `
                <div class="modal-box" style="max-width:520px;width:100%;">
                    <h3><i class="fas fa-receipt"></i> رسید پرداخت</h3>
                    <div style="max-height:65vh;overflow-y:auto;padding:2px;" id="receiptModalBody"></div>
                    <div class="modal-actions"><button class="btn-secondary" id="closeReceiptModal">بستن</button></div>
                </div>
            `;
            document.body.appendChild(modal);
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    modal.classList.remove('active');
                    document.body.style.overflow = '';
                }
            });
        }
        document.getElementById('receiptModalBody').innerHTML = receipts.map(r => this.receiptBlockHtml(r)).join('');
        document.getElementById('closeReceiptModal').addEventListener('click', () => {
            modal.classList.remove('active');
            document.body.style.overflow = '';
        });
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    // ========================================
    // RENDER: TICKETS
    // ========================================

    renderTickets() {
        const container = document.getElementById('ticketList');
        if (!container) return;

        if (!Array.isArray(this.tickets) || this.tickets.length === 0) {
            container.innerHTML = `
                <div style="text-align:center;padding:40px;color:var(--text-gray);">
                    <i class="fas fa-ticket-alt" style="font-size:40px;display:block;margin-bottom:12px;"></i>
                    هیچ تیکتی وجود ندارد.
                </div>
            `;
            return;
        }

        const roleLabels = {
            'CUSTOMER': 'مشتری',
            'DISTRIBUTOR': 'پخش کننده',
            'ADMIN': 'ادمین',
            'SECRETARY': 'منشی',
            'GUEST': 'مهمان',
            'STAFF': 'پشتیبان'
        };
        const esc = (value) => this.escapeHtml(value);
        const filterKey = (role) => {
            if (role === 'CUSTOMER') return 'customer';
            if (role === 'DISTRIBUTOR') return 'distributor';
            if (role === 'SECRETARY') return 'secretary';
            if (role === 'ADMIN') return 'owner';
            return 'guest';
        };

        container.innerHTML = this.tickets.map(ticket => {
            const senderRoleCode = ticket.sender_role || ticket.created_by_role || ticket.user_role || ticket.user?.role || 'CUSTOMER';
            const senderName = ticket.sender_name || ticket.created_by_name || ticket.user_name || ticket.user?.username || (ticket.guest_name || 'کاربر');
            const senderLabel = ticket.sender_label || `${roleLabels[senderRoleCode] || 'مشتری'}: ${senderName}`;
            const recipientLabel = ticket.recipient_label || '';
            const senderPhone = ticket.user_phone || ticket.guest_phone || '—';
            const senderCompany = ticket.user_company || '';
            const senderRole = roleLabels[senderRoleCode] || 'مشتری';
            const lastMsg = Array.isArray(ticket.messages) && ticket.messages.length
                ? ticket.messages[ticket.messages.length - 1].text
                : (ticket.message || '');
            return `
            <div class="ticket-item" data-ticket="${ticket.id}" data-status="${ticket.status}" data-sender="${filterKey(senderRoleCode)}">
                <div class="ticket-info">
                    <div class="ticket-title">
                        <i class="fas fa-tag"></i> ${esc(ticket.title)}
                        <span style="font-size:11px;font-weight:400;color:var(--mustard-yellow);margin-right:8px;">از طرف: ${esc(senderLabel)}</span>
                        ${recipientLabel ? `<span style="font-size:11px;font-weight:400;color:var(--text-gray);margin-right:8px;">به: ${esc(recipientLabel)}</span>` : ''}
                    </div>
                    <div class="ticket-meta">
                        <span title="فرستنده"><i class="fas fa-user"></i> ${esc(senderLabel)}</span>
                        ${senderCompany ? `<span title="نام شرکت"><i class="fas fa-building"></i> ${esc(senderCompany)}</span>` : ''}
                        <span title="تلفن"><i class="fas fa-phone"></i> ${esc(senderPhone)}</span>
                        <span class="status-badge pending" style="font-size:10px;">${esc(senderRole)}</span>
                        <span><i class="fas fa-calendar"></i> ${this.formatDate(ticket.created_at)}</span>
                        <span class="status-badge ${ticket.status === 'ANSWERED' ? 'answered' : 'pending'}">${ticket.status === 'ANSWERED' ? 'پاسخ داده شده' : 'پاسخ داده نشده'}</span>
                    </div>
                    <div style="font-size:12px;color:var(--text-gray);margin-top:4px;max-width:85%;">
                        ${esc(lastMsg.length > 80 ? lastMsg.substring(0, 80) + '...' : lastMsg)}
                    </div>
                </div>
                <div class="ticket-actions">
                    <button class="btn-secondary btn-sm view-ticket" data-id="${ticket.id}">مشاهده</button>
                    <button class="btn-primary btn-sm answer-ticket" data-id="${ticket.id}">پاسخ</button>
                    <button class="btn-secondary btn-sm note-ticket" data-id="${ticket.id}"><i class="fas fa-sticky-note"></i></button>
                </div>
            </div>`;
        }).join('');

        this.updateTicketBadge();
    }

    updateTicketBadge() {
        const openTickets = Array.isArray(this.tickets) ? this.tickets.filter(t => t.status !== 'CLOSED').length : 0;
        const badge = document.getElementById('ticketBadge');
        if (badge) {
            badge.textContent = openTickets;
            badge.style.display = openTickets > 0 ? '' : 'none';
        }
    }

    // ========================================
    // RENDER: REQUESTS (درخواست‌ها و شکایات)
    // ========================================

    renderRequests() {
        const tbody = document.getElementById('requestsTableBody');
        if (!tbody) return;

        const categoryLabels = {
            'COMPLAINT': 'شکایت',
            'ACCOUNT_REQUEST': 'درخواست حساب',
            'SUGGESTION': 'پیشنهاد'
        };
        const requestTypes = ['COMPLAINT', 'ACCOUNT_REQUEST', 'SUGGESTION'];
        const all = Array.isArray(this.tickets)
            ? this.tickets.filter(t => requestTypes.indexOf(t.category) !== -1)
            : [];

        const pageSize = 15;
        let currentPage = 1;
        const totalPages = Math.max(1, Math.ceil(all.length / pageSize));

        if (all.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--text-gray);">پیامی یافت نشد.</td></tr>`;
            const pagination = document.getElementById('requestsPagination');
            if (pagination) pagination.innerHTML = '';
            return;
        }

        const renderPage = () => {
            const start = (currentPage - 1) * pageSize;
            const end = Math.min(start + pageSize, all.length);
            const pageData = all.slice(start, end);

            tbody.innerHTML = pageData.map(ticket => {
                const statusText = ticket.status === 'ANSWERED' ? 'پاسخ داده شده' : ticket.status === 'CLOSED' ? 'بسته شده' : 'باز';
                const customer = ticket.user_name || ticket.user?.username || '—';
                return `<tr>
                    <td>${ticket.id}</td>
                    <td>${categoryLabels[ticket.category] || ticket.category}</td>
                    <td>${this.escapeHtml(customer)}</td>
                    <td>${this.formatDate(ticket.created_at)}</td>
                    <td><span class="status-badge ${ticket.status === 'ANSWERED' ? 'answered' : 'pending'}">${statusText}</span></td>
                    <td><button class="btn-danger btn-sm delete-request" data-id="${ticket.id}" title="حذف پیام"><i class="fas fa-trash"></i> حذف</button></td>
                </tr>`;
            }).join('');
        };

        const renderPagination = () => {
            const pagination = document.getElementById('requestsPagination');
            if (!pagination) return;
            let html = '';
            html += `<button class="prev-btn" ${currentPage === 1 ? 'disabled' : ''} data-page="${currentPage - 1}">قبلی</button>`;
            for (let i = 1; i <= totalPages; i++) {
                html += `<button class="${i === currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
            }
            html += `<button class="next-btn" ${currentPage === totalPages ? 'disabled' : ''} data-page="${currentPage + 1}">بعدی</button>`;
            pagination.innerHTML = html;
        };

        renderPage();
        renderPagination();

        const pagination = document.getElementById('requestsPagination');
        if (pagination) {
            pagination.querySelectorAll('button[data-page]').forEach(btn => {
                btn.addEventListener('click', function() {
                    const page = Number(this.dataset.page);
                    if (page < 1 || page > totalPages) return;
                    currentPage = page;
                    renderPage();
                    renderPagination();
                    pagination.querySelectorAll('button[data-page]').forEach(b => {
                        b.replaceWith(b.cloneNode(true));
                    });
                });
            });
        }

        const tbodyPending = tbody;
        const self = this;
        Array.from(tbodyPending.querySelectorAll('.delete-request')).forEach(btn => {
            btn.addEventListener('click', async function() {
                const id = this.dataset.id;
                if (!confirm('آیا از حذف این پیام مطمئن هستید؟')) return;
                const response = await apiDelete(`tickets/${id}/`);
                if (response && response.success) {
                    self.tickets = (self.tickets || []).filter(t => t.id != id);
                    self.renderRequests();
                    self.renderTickets();
                    self.updateTicketBadge();
                    self.showSuccess('پیام با موفقیت حذف شد.');
                } else {
                    self.showError((response && response.data && response.data.detail) || 'خطا در حذف پیام.');
                }
            });
        });
    }

    // ========================================
    // RENDER: PRODUCTS
    // ========================================

    renderProducts() {
        const container = document.querySelector('#section-products .data-table tbody');
        if (!container) return;

        if (!Array.isArray(this.products) || this.products.length === 0) {
            container.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align:center;padding:30px;color:var(--text-gray);">
                        هیچ محصولی وجود ندارد.
                    </td>
                </tr>
            `;
            return;
        }

        container.innerHTML = this.products.map(product => `
            <tr>
                <td>${product.name || 'بدون نام'}</td>
                <td>${this.formatPrice(product.base_price || 0)}</td>
                <td>${this.getProductStock(product.id) || 0}</td>
                <td><span class="status-badge ${product.is_active ? 'paid' : 'canceled'}">${product.is_active ? 'فعال' : 'غیرفعال'}</span></td>
                <td>
                    <button class="btn-secondary btn-sm edit-product" data-id="${product.id}">ویرایش</button>
                    <button class="btn-danger btn-sm delete-product" data-id="${product.id}">حذف</button>
                </td>
            </tr>
        `).join('');
    }

    getProductStock(productId) {
        if (!Array.isArray(this.inventory)) return 0;
        const inv = this.inventory.find(i => i.product === productId || i.product?.id === productId);
        return inv?.quantity || 0;
    }

    // ========================================
    // RENDER: DISTRIBUTORS
    // ========================================

    renderDistributors() {
        this.renderDistributorList(this.distributors);
    }

    renderDistributorList(list) {
        const container = document.getElementById('distributorTableBody');
        if (!container) return;
        if (container.dataset.inlineRendered === '1') return;

        if (!Array.isArray(list) || list.length === 0) {
            container.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align:center;padding:30px;color:var(--text-gray);">
                        هیچ توزیع‌کننده‌ای وجود ندارد.
                    </td>
                </tr>
            `;
            return;
        }

        const me = this;
        container.innerHTML = list.map(distributor => `
            <tr data-distributor="${distributor.id}">
                <td>${distributor.full_name}</td>
                <td>${distributor.city || '---'}</td>
                <td>${distributor.today_orders || 0}</td>
                <td>${distributor.shipping_orders || 0}</td>
                <td>
                    <button class="btn-secondary btn-sm view-distributor-purchases" data-id="${distributor.id}" data-name="${distributor.full_name || distributor.name || ''}" title="تاریخچه خریدها">تاریخچه</button>
                    <button class="btn-primary btn-sm distributor-ticket-btn" data-id="${distributor.id}" data-name="${distributor.full_name || distributor.name || ''}" title="تیکت">تیکت</button>
                    <button class="btn-secondary btn-sm edit-distributor" data-id="${distributor.id}" data-name="${distributor.full_name || distributor.name || ''}" data-city="${distributor.city || ''}" data-phone="${distributor.phone || ''}" title="ویرایش پخش‌کننده و قیمت محصولات">ویرایش</button>
                    <button class="btn-danger btn-sm delete-distributor" data-id="${distributor.id}" data-name="${distributor.full_name || distributor.name || ''}" title="حذف پخش‌کننده">حذف</button>
                </td>
            </tr>
        `).join('');

        container.querySelectorAll('.view-distributor-purchases').forEach(btn => {
            btn.addEventListener('click', function() {
                const id = parseInt(this.dataset.id);
                const name = this.dataset.name || '';
                if (typeof window.openDistributorPurchases === 'function') {
                    window.openDistributorPurchases(id, name);
                }
            });
        });

        container.querySelectorAll('.distributor-ticket-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                const id = parseInt(this.dataset.id);
                const name = this.dataset.name || '';
                if (typeof window.openDistributorTicket === 'function') {
                    window.openDistributorTicket(id, name);
                }
            });
        });

        container.querySelectorAll('.edit-distributor').forEach(btn => {
            btn.addEventListener('click', function() {
                const id = parseInt(this.dataset.id);
                const name = this.dataset.name || '';
                const nameEl = document.getElementById('newDistributorName');
                const userEl = document.getElementById('newDistributorUsername');
                const passEl = document.getElementById('newDistributorPassword');
                const cityEl = document.getElementById('newDistributorCity');
                const phoneEl = document.getElementById('newDistributorPhone');
                if (nameEl) nameEl.value = name;
                if (userEl) { userEl.value = ''; }
                if (passEl) { passEl.value = ''; }
                if (cityEl) cityEl.value = this.dataset.city || '';
                if (phoneEl) phoneEl.value = this.dataset.phone || '';
                if (typeof window.openDistributorPriceEditor === 'function') {
                    window.openDistributorPriceEditor(id, name);
                }
            });
        });

        container.querySelectorAll('.delete-distributor').forEach(btn => {
            btn.addEventListener('click', function() {
                const id = parseInt(this.dataset.id);
                const name = this.dataset.name || '';
                if (!confirm('آیا از حذف پخش‌کننده «' + name + '» مطمئن هستید؟')) return;
                apiDelete('distributors/' + id + '/').then(function(res) {
                    if (res && res.success) {
                        if (typeof window.showMsg === 'function') {
                            window.showMsg('addDistributorMsg', '✅ پخش‌کننده ' + name + ' حذف شد.', 'success');
                        } else {
                            me.showMessage('✅ پخش‌کننده ' + name + ' حذف شد.', 'success');
                        }
                        if (typeof window.loadDistributors === 'function') {
                            window.loadDistributors();
                        }
                        me.loadDistributors().then(function() { me.renderDistributors(); });
                    } else {
                        const err = (typeof window.extractApiError === 'function') ? window.extractApiError(res) : 'خطا در حذف';
                        if (typeof window.showMsg === 'function') {
                            window.showMsg('addDistributorMsg', '⚠️ ' + err, 'error');
                        } else {
                            me.showMessage('⚠️ ' + err, 'error');
                        }
                    }
                }).catch(function() {
                    if (typeof window.showMsg === 'function') {
                        window.showMsg('addDistributorMsg', '⚠️ خطا در ارتباط با سرور.', 'error');
                    } else {
                        me.showMessage('⚠️ خطا در ارتباط با سرور.', 'error');
                    }
                });
            });
        });
    }

    searchDistributors() {
        const query = (document.getElementById('distributorSearchInput')?.value || '').trim();
        const source = Array.isArray(this.distributors) ? this.distributors : [];

        if (!query) {
            this.renderDistributorList(source);
            return;
        }

        const filtered = source.filter(d => {
            const hay = `${d.full_name || ''} ${d.city || ''} ${d.phone || ''}`;
            return hay.includes(query);
        });

        if (filtered.length === 0) {
            const container = document.getElementById('distributorTableBody');
            if (container) {
                container.innerHTML = `
                    <tr>
                        <td colspan="5" style="text-align:center;padding:30px;color:var(--text-gray);">
                            هیچ پخش‌کننده‌ای برای «${query}» یافت نشد.
                        </td>
                    </tr>
                `;
            }
            return;
        }

        this.renderDistributorList(filtered);
    }

    // ========================================
    // RENDER: TRANSACTIONS
    // ========================================

    renderTransactions() {
        const container = document.getElementById('financialTableBody');
        if (!container) return;

        // مالی و حسابداری توسط اسکریپت inline خودش (گزارش مالی واقعی) مدیریت می‌شود.
        if (container.dataset.inlineRendered === '1') return;

        if (!Array.isArray(this.transactions) || this.transactions.length === 0) {
            container.innerHTML = `
                <tr>
                    <td colspan="9" style="text-align:center;padding:30px;color:var(--text-gray);">
                        هیچ تراکنشی وجود ندارد.
                    </td>
                </tr>
            `;
            return;
        }

        container.innerHTML = this.transactions.slice(0, 20).map(transaction => `
            <tr>
                <td>#${transaction.id}</td>
                <td>${this.formatDate(transaction.created_at)}</td>
                <td>${transaction.description || '---'}</td>
                <td class="${transaction.transaction_type === 'ORDER_DEBT' ? 'tx-amount minus' : 'tx-amount plus'}">${this.formatPrice(Math.abs(transaction.amount))}</td>
                <td>${transaction.paid_amount ? this.formatPrice(transaction.paid_amount) : '---'}</td>
                <td class="${transaction.balance && transaction.balance > 0 ? 'tx-amount minus' : ''}">${this.formatPrice(transaction.balance || 0)}</td>
                <td>${transaction.payment_method || '---'}</td>
                <td><span class="status-badge ${transaction.status === 'SUCCESS' ? 'paid' : 'waiting'}">${transaction.status_label || transaction.status || 'در انتظار'}</span></td>
                <td>${transaction.payment_receipt ? `<a href="${transaction.payment_receipt}" target="_blank" rel="noopener" style="text-decoration:none;" class="btn-secondary btn-sm"><i class="fas fa-paperclip"></i> رسید</a>` : '---'}</td>
            </tr>
        `).join('');
    }

    // ========================================
    // RENDER: CHECKS
    // ========================================

    renderChecks() {
        const container = document.getElementById('checksTableBody');
        if (!container) return;

        const all = Array.isArray(this.checks) ? this.checks : [];
        const query = (this._checksQuery || '').toString().trim();

        let filtered = all;
        if (query) {
            const q = query.toLowerCase();
            filtered = all.filter(check => {
                const cust = this._checkCustomer(check);
                const hay = [
                    cust?.company_name, cust?.full_name, cust?.phone,
                    cust?.national_id, check.check_number, check.bank_name
                ].filter(Boolean).join(' ').toLowerCase();
                return hay.includes(q);
            });
        }

        this._checksFiltered = filtered;

        if (!Array.isArray(filtered) || filtered.length === 0) {
            container.innerHTML = `
                <tr>
                    <td colspan="13" style="text-align:center;padding:30px;color:var(--text-gray);">
                        <i class="fas fa-money-check-alt" style="font-size:24px;display:block;margin-bottom:10px;color:var(--mustard-yellow);"></i>
                        هیچ چکی ثبت نشده است.
                    </td>
                </tr>
            `;
            const pag = document.getElementById('checksPagination');
            if (pag) pag.innerHTML = '';
            return;
        }

        const pageSize = 8;
        const totalPages = Math.ceil(filtered.length / pageSize);
        if (this._checksPage > totalPages) this._checksPage = totalPages;
        if (this._checksPage < 1) this._checksPage = 1;
        const start = (this._checksPage - 1) * pageSize;
        const pageData = filtered.slice(start, start + pageSize);

        container.innerHTML = pageData.map((check, index) => {
            const cust = this._checkCustomer(check);
            const cname = cust?.company_name || cust?.full_name || 'نامشخص';
            const cphone = cust?.phone || '---';
            const cnid = cust?.national_id || '---';
            const statusMeta = this._checkStatusMeta(check.status);
            let actions = '';
            if (check.status !== 'PAID') {
                actions += `<button class="btn-primary btn-sm cash-check" data-id="${check.id}"><i class="fas fa-money-bill-wave"></i> نقد شد</button> `;
            }
            if (check.status !== 'PAID') {
                actions += `<button class="btn-secondary btn-sm delete-check" data-id="${check.id}"><i class="fas fa-trash"></i> حذف</button> `;
            }
            actions += `<button class="btn-secondary btn-sm view-check-files" data-id="${check.id}" title="مشاهده فایل"><i class="fas fa-eye"></i></button>`;
            return `
            <tr data-check-id="${check.id}">
                <td>${start + index + 1}</td>
                <td><strong style="color:var(--text-light);">${cname}</strong></td>
                <td>${cphone}</td>
                <td>${cnid}</td>
                <td>${check.check_number || '---'}</td>
                <td>${check.bank_name || '---'}</td>
                <td>${this.formatPrice(check.amount)}</td>
                <td>${this.formatDate(check.register_date || check.issue_date || check.created_at)}</td>
                <td>${this.formatDate(check.due_date)}</td>
                <td>${check.order_invoice || (check.order ? ('#' + check.order) : '---')}</td>
                <td>${check.image ? `<span class="file-item"><i class="fas fa-image"></i> تصویر</span><img src="${this.mediaUrl(check.image)}" alt="چک" style="width:56px;height:38px;object-fit:cover;border-radius:6px;margin-top:4px;" />` : '<span style="color:var(--text-gray);font-size:12px;">بدون تصویر</span>'}</td>
                <td><span class="status-badge" style="background:${statusMeta.color};color:#fff;padding:3px 10px;border-radius:20px;font-size:11px;">${statusMeta.label}</span></td>
                <td>${check.registered_by_label || 'منشی'}</td>
                <td>${actions}</td>
            </tr>
            `;
        }).join('');

        this.renderChecksPagination(totalPages);
    }

    renderChecksPagination(totalPages) {
        const container = document.getElementById('checksPagination');
        if (!container) return;
        if (totalPages <= 1) {
            container.innerHTML = '';
            return;
        }
        let html = `<button class="prev-btn" ${this._checksPage === 1 ? 'disabled' : ''} data-page="${this._checksPage - 1}">قبلی</button>`;
        for (let i = 1; i <= totalPages; i++) {
            html += `<button class="${i === this._checksPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
        }
        html += `<button class="next-btn" ${this._checksPage === totalPages ? 'disabled' : ''} data-page="${this._checksPage + 1}">بعدی</button>`;
        container.innerHTML = html;
        container.querySelectorAll('button[data-page]').forEach(btn => {
            btn.addEventListener('click', () => {
                const page = parseInt(btn.dataset.page);
                if (page >= 1 && page <= totalPages && page !== this._checksPage) {
                    this._checksPage = page;
                    this.renderChecks();
                }
            });
        });
    }

    _checkCustomer(check) {
        if (check && check.customer && typeof check.customer === 'object') return check.customer;
        if (check && check.customer_info && typeof check.customer_info === 'object') return check.customer_info;
        if (check && check.customer && Array.isArray(this.customers)) {
            return this.customers.find(c => c.id === check.customer) || null;
        }
        return null;
    }

    _checkStatusMeta(status) {
        const map = {
            'PENDING':  { label: 'در انتظار نقد شدن', color: '#f1c40f' },
            'APPROVED': { label: 'در انتظار نقد شدن', color: '#f1c40f' },
            'REJECTED': { label: 'رد شده',            color: '#e74c3c' },
            'PAID':     { label: 'نقد شده',           color: '#27ae60' }
        };
        return map[status] || { label: status || '---', color: '#95a5a6' };
    }

    async refreshFinancialAfterCheque() {
        try {
            if (typeof window.loadFinancialData === 'function') window.loadFinancialData();
        } catch (e) { /* noop */ }
        try {
            await this.loadDashboard();
            this.renderDashboard();
        } catch (e) { /* noop */ }
        try {
            await this.loadTransactions();
            this.renderTransactions();
        } catch (e) { /* noop */ }
    }

    // ========================================
    // RENDER: INVENTORY
    // ========================================

    renderInventory() {
        const lowStockItems = Array.isArray(this.inventory) ? this.inventory.filter(item => item.quantity <= item.minimum_stock) : [];
        const lowStockCount = lowStockItems.length;
        
        const badge = document.querySelector('.panel-badge .low-stock-count');
        if (badge) {
            badge.textContent = lowStockCount;
        }
    }

    // ========================================
    // RENDER: NOTIFICATIONS
    // ========================================

    renderNotifications() {
        const container = document.getElementById('notifList');
        if (!container) return;
        const pag = document.getElementById('notifPagination');

        if (!Array.isArray(this.notifications) || this.notifications.length === 0) {
            container.innerHTML = `
                <div style="text-align:center;padding:30px;color:var(--text-gray);">
                    <i class="fas fa-bell-slash" style="font-size:30px;display:block;margin-bottom:12px;"></i>
                    هیچ اعلانی وجود ندارد.
                </div>
            `;
            if (pag) pag.innerHTML = '';
            return;
        }

        const pageSize = 10;
        const total = this.notifications.length;
        const pages = Math.max(1, Math.ceil(total / pageSize));
        let page = Number(this.notifPage || 1);
        if (page > pages) page = pages;
        if (page < 1) page = 1;
        this.notifPage = page;
        const slice = this.notifications.slice((page - 1) * pageSize, page * pageSize);

        container.innerHTML = slice.map(notif => `
            <div class="notif-item" data-notif="${notif.id}" style="${notif.is_read ? '' : 'border-right-color: #e74c3c;'}">
                <span class="notif-text">
                    <i class="fas ${this.getNotificationIcon(notif.type)}"></i>
                    ${notif.title}
                </span>
                <span class="notif-time">${this.formatDate(notif.created_at)}</span>
                ${!notif.is_read ? `<button class="btn-secondary btn-sm mark-read" data-id="${notif.id}">خوانده شد</button>` : ''}
            </div>
        `).join('');

        if (pag) {
            if (pages <= 1) { pag.innerHTML = total ? `<span class="pagination-info">${total} اعلان</span>` : ''; }
            else {
                let html = `<button type="button" class="prev-btn" data-page="${page > 1 ? page - 1 : 1}" ${page <= 1 ? 'disabled' : ''}>قبلی</button>`;
                for (let i = 1; i <= pages; i++) {
                    if (i === 1 || i === pages || Math.abs(i - page) <= 2) {
                        html += `<button type="button" class="${i === page ? 'active' : ''}" data-page="${i}">${this.toFaNum(i)}</button>`;
                    } else if (i === page - 3 || i === page + 3) {
                        html += `<span style="color:var(--text-gray);padding:0 4px;">…</span>`;
                    }
                }
                html += `<button type="button" class="next-btn" data-page="${page < pages ? page + 1 : pages}" ${page >= pages ? 'disabled' : ''}>بعدی</button>`;
                html += `<span class="pagination-info">${this.toFaNum(total)} اعلان</span>`;
                pag.innerHTML = html;
            }
        }
    }

    // ========================================
    // UPDATE: HEADER STATS
    // ========================================

    updateHeaderStats() {
        const data = this.dashboardData;
        if (!data) return;

        this.updateElement('ordersTodayCount', data.today?.orders_count || 0);
        this.updateElement('newCustomersCount', data.today?.new_customers || 0);
        this.updateElement('incomeToday', this.formatPrice(data.today?.income || 0));
        this.updateElement('openTicketsBadge', data.summary?.open_tickets || 0);
    }

    // ========================================
    // UPDATE: NOTIFICATION BADGE
    // ========================================

    updateNotificationBadge() {
        const unreadCount = Array.isArray(this.notifications) ? this.notifications.filter(n => !n.is_read).length : 0;
        const badge = document.getElementById('notifBadge');
        if (badge) {
            badge.textContent = unreadCount;
            badge.style.display = unreadCount > 0 ? '' : 'none';
        }
    }

    // ========================================
    // EVENT LISTENERS (همون قبلی)
    // ========================================

    setupEventListeners() {
        // ===== تیکت‌ها =====
        document.addEventListener('click', async (e) => {
            if (e.target.closest('.answer-ticket')) {
                const btn = e.target.closest('.answer-ticket');
                const id = btn.dataset.id;
                const ticket = Array.isArray(this.tickets) ? this.tickets.find(t => t.id == id) : null;
                if (ticket) {
                    this.showTicketDetail(ticket);
                    const replyInput = document.getElementById('replyInput');
                    if (replyInput) {
                        setTimeout(() => replyInput.focus(), 100);
                    }
                }
            }

            if (e.target.closest('.view-ticket')) {
                const btn = e.target.closest('.view-ticket');
                const id = btn.dataset.id;
                const ticket = Array.isArray(this.tickets) ? this.tickets.find(t => t.id == id) : null;
                if (ticket) {
                    this.showTicketDetail(ticket);
                }
            }

            if (e.target.closest('.note-ticket')) {
                const btn = e.target.closest('.note-ticket');
                const id = btn.dataset.id;
                const note = prompt('متن یادداشت را وارد کنید:');
                if (note && note.trim()) {
                    const response = await apiPost(`tickets/${id}/add_note/`, {
                        note: note.trim()
                    });
                    if (response.success) {
                        this.showSuccess('یادداشت با موفقیت ذخیره شد');
                    } else {
                        this.showError('خطا در ذخیره یادداشت');
                    }
                }
            }
        });

        // ===== پرداخت‌ها =====
        const notifPagEl = document.getElementById('notifPagination');
        if (notifPagEl) notifPagEl.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-page]');
            if (!btn) return;
            const p = parseInt(btn.getAttribute('data-page'), 10);
            if (!p || p === this.notifPage) return;
            this.notifPage = p;
            this.renderNotifications();
        });

        // ===== تاریخچه پیامکها =====
        const smsPagEl = document.getElementById('smsHistoryPagination');
        if (smsPagEl) smsPagEl.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-page]');
            if (!btn || btn.disabled) return;
            const p = parseInt(btn.getAttribute('data-page'), 10);
            if (p && p !== this.smsHistoryPage) this.loadSmsHistory(p);
        });

        // ===== مشتریان =====
        document.addEventListener('click', (e) => {
            if (e.target.closest('.view-customer')) {
                const listEl = document.getElementById('customerList');
                if (listEl && listEl.dataset.inlineRendered === '1') return;
                const btn = e.target.closest('.view-customer');
                const id = btn.dataset.id;
                const customer = Array.isArray(this.customers) ? this.customers.find(c => c.id == id) : null;
                if (customer) {
                    this.showCustomerProfile(customer);
                }
            }
        });

        // ===== سفارشات =====
        document.addEventListener('click', async (e) => {
            if (e.target.closest('.view-order')) {
                const btn = e.target.closest('.view-order');
                const id = btn.dataset.id;
                const order = Array.isArray(this.orders) ? this.orders.find(o => String(o.id) === String(id)) : null;
                if (order) {
                    this.openOrderDetail(order);
                } else {
                    const response = await apiGet(`orders/${id}/`);
                    if (response.success) {
                        this.openOrderDetail(response.data);
                    } else {
                        this.showError('خطا در دریافت جزئیات فاکتور');
                    }
                }
            }

            if (e.target.closest('.view-receipt')) {
                const btn = e.target.closest('.view-receipt');
                const id = btn.dataset.order;
                const order = Array.isArray(this.orders) ? this.orders.find(o => String(o.id) === String(id)) : null;
                if (order) {
                    this.openReceiptModal(this.getOrderReceipts(order));
                } else {
                    const response = await apiGet(`orders/${id}/`);
                    if (response.success) {
                        this.openReceiptModal(this.getOrderReceipts(response.data));
                    }
                }
            }

            if (e.target.closest('.approve-invoice')) {
                const btn = e.target.closest('.approve-invoice');
                await this.performConfirm(btn.dataset.id);
            }

            if (e.target.closest('.apply-discount-btn')) {
                const btn = e.target.closest('.apply-discount-btn');
                await this.applyInvoiceDiscount(btn.dataset.id);
            }

            if (e.target.closest('.clear-discount-btn')) {
                const btn = e.target.closest('.clear-discount-btn');
                await this.clearInvoiceDiscount(btn.dataset.id);
            }

            if (e.target.closest('.reject-invoice')) {
                const btn = e.target.closest('.reject-invoice');
                await this.performRejectInvoice(btn.dataset.id);
            }

            if (e.target.closest('.approve-balance-payment')) {
                const btn = e.target.closest('.approve-balance-payment');
                await this.approveBalancePayment(btn.dataset.id);
            }

            if (e.target.closest('.reject-balance-payment')) {
                const btn = e.target.closest('.reject-balance-payment');
                await this.rejectBalancePayment(btn.dataset.id);
            }

            if (e.target.closest('.print-invoice-btn')) {
                const btn = e.target.closest('.print-invoice-btn');
                const id = btn.dataset.id;
                let order = Array.isArray(this.orders) ? this.orders.find(o => String(o.id) === String(id)) : null;
                if (!order) {
                    const response = await apiGet(`orders/${id}/`);
                    if (response.success) order = response.data;
                }
                if (order) this.printOrderInvoice(order);
            }

            if (e.target.closest('.print-purchase-invoice')) {
                const btn = e.target.closest('.print-purchase-invoice');
                const id = btn.dataset.id;
                if (!id) return;
                const purchase = Array.isArray(this.purchases)
                    ? this.purchases.find(p => String(p.id) === String(id))
                    : null;
                await this.printPurchaseInvoice(purchase || id);
            }

            if (e.target.closest('.view-purchase-receipt')) {
                const btn = e.target.closest('.view-purchase-receipt');
                const id = btn.dataset.id;
                const purchase = Array.isArray(this.purchases)
                    ? this.purchases.find(p => String(p.id) === String(id))
                    : null;
                if (purchase) {
                    this.openReceiptModal(this.getPurchaseReceipts(purchase));
                }
            }

            if (e.target.closest('.approve-purchase')) {
                const btn = e.target.closest('.approve-purchase');
                await this.performPurchaseAction(btn.dataset.id, 'confirm', 'تأیید');
            }

            if (e.target.closest('.reject-purchase')) {
                const btn = e.target.closest('.reject-purchase');
                const reason = prompt('دلیل رد خرید پخش‌کننده را وارد کنید (اختیاری):', '');
                if (reason === null) return;
                await this.performPurchaseAction(btn.dataset.id, 'reject', 'رد', { reason: reason });
            }
        });

        // ===== فیلتر و جستجوی فاکتورها =====
        const applyInvoiceFilter = document.getElementById('applyInvoiceFilter');
        if (applyInvoiceFilter) {
            applyInvoiceFilter.addEventListener('click', () => {
                const statusEl = document.getElementById('invoiceStatusFilter');
                this._invoiceStatusFilter = statusEl ? statusEl.value : 'all';
                this._invoicePage = 1;
                this.renderOrders();
            });
        }

        const resetInvoiceFilter = document.getElementById('resetInvoiceFilter');
        if (resetInvoiceFilter) {
            resetInvoiceFilter.addEventListener('click', () => {
                const statusEl = document.getElementById('invoiceStatusFilter');
                const searchEl = document.getElementById('invoiceSearchInput');
                if (statusEl) statusEl.value = 'all';
                if (searchEl) searchEl.value = '';
                this._invoiceStatusFilter = 'all';
                this._invoiceSearch = '';
                this._invoicePage = 1;
                this.renderOrders();
            });
        }

        const searchInvoiceBtn = document.getElementById('searchInvoiceBtn');
        if (searchInvoiceBtn) {
            searchInvoiceBtn.addEventListener('click', () => {
                const searchEl = document.getElementById('invoiceSearchInput');
                this._invoiceSearch = searchEl ? searchEl.value : '';
                this._invoicePage = 1;
                this.renderOrders();
            });
        }

        const invoiceSearchInput = document.getElementById('invoiceSearchInput');
        if (invoiceSearchInput) {
            invoiceSearchInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this._invoiceSearch = invoiceSearchInput.value;
                    this._invoicePage = 1;
                    this.renderOrders();
                }
            });
        }

        // ===== صفحه‌بندی فاکتورها =====
        const invoicePagination = document.getElementById('invoicePagination');
        if (invoicePagination) {
            invoicePagination.addEventListener('click', (e) => {
                const btn = e.target.closest('button[data-page]');
                if (!btn || btn.disabled) return;
                const page = parseInt(btn.getAttribute('data-page'), 10);
                if (!page) return;
                this._invoicePage = page;
                this.renderOrders();
            });
        }

        // ===== چک‌ها (فقط اعلام نقد شدن و حذف چک) =====
        document.addEventListener('click', async (e) => {
            if (e.target.closest('.cash-check')) {
                const btn = e.target.closest('.cash-check');
                const id = btn.dataset.id;
                if (confirm('آیا از نقد شدن این چک اطمینان دارید؟')) {
                    const response = await apiPost(`finance/checks/${id}/cash_check/`);
                    if (response.success) {
                        this.showSuccess('چک با موفقیت نقد شد');
                        await this.loadChecks();
                        this.renderChecks();
                        this.refreshFinancialAfterCheque();
                    } else {
                        this.showError('خطا در نقد کردن چک');
                    }
                }
            }

            if (e.target.closest('.delete-check')) {
                const btn = e.target.closest('.delete-check');
                const id = btn.dataset.id;
                if (confirm('آیا از حذف این چک اطمینان دارید؟')) {
                    const response = await apiDelete(`finance/checks/${id}/`);
                    if (response.success) {
                        this.showSuccess('چک با موفقیت حذف شد');
                        await this.loadChecks();
                        this.renderChecks();
                    } else {
                        this.showError('خطا در حذف چک');
                    }
                }
            }

            if (e.target.closest('.view-check-files')) {
                const btn = e.target.closest('.view-check-files');
                const id = parseInt(btn.dataset.id);
                const cheque = (Array.isArray(this.checks) ? this.checks : []).find(c => Number(c.id) === Number(id));
                const modal = document.getElementById('checkFilesModal');
                const list = document.getElementById('checkFilesList');
                if (!modal || !list) return;
                if (cheque && cheque.image) {
                    list.innerHTML = `<div class="file-item"><i class="fas fa-image"></i> تصویر چک</div><img src="${this.mediaUrl(cheque.image)}" alt="چک" style="max-width:100%;border-radius:8px;margin-top:8px;" />`;
                } else {
                    list.innerHTML = `<div style="color:var(--text-gray);font-size:13px;">فایلی برای این چک ثبت نشده است.</div>`;
                }
                modal.classList.add('active');
                document.body.style.overflow = 'hidden';
            }
        });

        // ===== اعلانات =====
        document.addEventListener('click', async (e) => {
            if (e.target.closest('.mark-read')) {
                const btn = e.target.closest('.mark-read');
                const id = btn.dataset.id;
                const response = await apiPost(`notifications/${id}/mark_as_read/`);
                if (response.success) {
                    await this.loadNotifications();
                    this.renderNotifications();
                    this.updateNotificationBadge();
                }
            }
        });

        // ===== دکمه بستن پنل =====
        document.getElementById('closePanelBtn')?.addEventListener('click', () => {
            window.location.href = 'index.html';
        });

        // ===== دکمه خروج (پاکسازی کامل نشست؛ جلوگیری از تکرار با هندلر inline) =====
        document.getElementById('logoutBtn')?.addEventListener('click', () => {
            if (window.__loggingOut) return;
            if (confirm('آیا از خروج از حساب کاربری مطمئن هستید؟')) {
                window.__loggingOut = true;
                if (typeof logout === 'function') {
                    try { logout(); return; } catch (e) {}
                }
                if (typeof clearTokens === 'function') { try { clearTokens(); } catch (e) {} }
                else {
                    try { localStorage.removeItem('access_token'); } catch (e) {}
                    try { localStorage.removeItem('refresh_token'); } catch (e) {}
                }
                [
                    'zamaniCurrentUser', 'zamaniUserLoggedIn',
                    'zamaniSavedInfo', 'zamaniSavedPriceList',
                    'zz_pending_save_prompt', 'saveInfoPromptCard',
                    'zamaniCart', 'zamaniTrackingOrderId', 'pendingCouponCode'
                ].forEach(function(k){ try { localStorage.removeItem(k); } catch (e) {} });
                window.location.href = 'log.html';
            }
        });

        // ===== فیلتر تیکت =====
        document.getElementById('applyTicketFilter')?.addEventListener('click', () => {
            this.filterTickets();
        });
        document.getElementById('resetTicketFilter')?.addEventListener('click', () => {
            document.getElementById('ticketStatusFilter').value = 'all';
            document.getElementById('ticketSenderFilter').value = 'all';
            document.querySelectorAll('#ticketList .ticket-item').forEach(item => {
                item.style.display = '';
            });
            this.showSuccess('فیلتر تیکت حذف شد');
        });

        // ===== افزودن توزیع‌کننده =====
        document.getElementById('saveNewDistributorBtn')?.addEventListener('click', async () => {
            // جلوگیری از ارسال دوباره با کلیک مکرر؛ علت خطای duplicate key همین بود.
            if (this._addingDistributor) return;

            const btn = document.getElementById('saveNewDistributorBtn');
            const originalHtml = btn ? btn.innerHTML : '';
            const name = document.getElementById('newDistributorName')?.value?.trim();
            const username = document.getElementById('newDistributorUsername')?.value?.trim();
            const password = document.getElementById('newDistributorPassword')?.value?.trim();
            const city = document.getElementById('newDistributorCity')?.value?.trim();
            const phone = document.getElementById('newDistributorPhone')?.value?.trim();

            if (!name || !username || !password || !city || !phone) {
                this.showError('لطفاً تمام فیلدهای الزامی را پر کنید');
                return;
            }

            if (password.length < 8) {
                this.showError('رمز عبور باید حداقل ۸ کاراکتر باشد');
                return;
            }

            this._addingDistributor = true;
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال ذخیره...';
            }

            try {
                const response = await apiPost('distributors/', {
                    username: username,
                    password: password,
                    full_name: name,
                    city: city,
                    phone: phone || ''
                });

                if (response.success) {
                    this.showSuccess('توزیع کننده با موفقیت اضافه شد');
                    await this.loadDistributors();
                    this.renderDistributors();
                    const form = document.getElementById('addDistributorForm');
                    if (form) form.classList.remove('active');
                    const toggleBtn = document.getElementById('showAddDistributorBtn');
                    if (toggleBtn) toggleBtn.innerHTML = '<i class="fas fa-plus"></i> افزودن پخش کننده';
                    ['newDistributorName', 'newDistributorUsername', 'newDistributorPassword', 'newDistributorCity', 'newDistributorPhone'].forEach(id => {
                        const el = document.getElementById(id);
                        if (el) el.value = '';
                    });
                } else {
                    const msg = typeof apiErrorText === 'function'
                        ? apiErrorText(response, 'خطا در افزودن توزیع کننده')
                        : ('خطا در افزودن توزیع کننده: ' + JSON.stringify(response.data));
                    this.showError(msg);
                }
            } catch (e) {
                this.showError('خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.');
            } finally {
                this._addingDistributor = false;
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = originalHtml;
                }
            }
        });

        // ===== جستجوی توزیع‌کننده =====
        document.getElementById('searchDistributorBtn')?.addEventListener('click', () => {
            this.searchDistributors();
        });
        document.getElementById('distributorSearchInput')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this.searchDistributors();
        });
        document.getElementById('distributorSearchInput')?.addEventListener('input', (e) => {
            if (!e.target.value) this.renderDistributors();
        });

        // ===== افزودن چک =====
        document.getElementById('saveCheckBtn')?.addEventListener('click', async () => {
            const name = document.getElementById('checkName')?.value?.trim();
            const phone = document.getElementById('checkPhone')?.value?.trim();
            const nationalId = document.getElementById('checkNationalId')?.value?.trim();
            const amountRaw = document.getElementById('checkAmount')?.value?.trim();
            const amount = (window.AmountInput ? String(window.AmountInput.parse(amountRaw || '')) : String(amountRaw || '').replace(/[^0-9]/g, '')).trim();
            const registerDate = document.getElementById('checkRegisterDate')?.value || '';
            const receiveDate = document.getElementById('checkReceiveDate')?.value || '';
            const dueDate = document.getElementById('checkDueDate')?.value || '';
            const manualCheckNumber = document.getElementById('checkNumberManual')?.value?.trim() || '';

            if (!name || !phone || !nationalId || !amount || !registerDate || !dueDate) {
                this.showError('لطفاً تمام فیلدهای الزامی را پر کنید');
                return;
            }

            const customer = Array.isArray(this.customers) ? this.customers.find(c => c.phone === phone) : null;
            let customerId = customer ? customer.id : null;

            if (!customerId) {
                const createResp = await apiPost('customers/', {
                    username: 'cust_' + phone.replace(/[^A-Za-z0-9]/g, '') + '_' + Math.floor(Math.random() * 100000),
                    password: 'Cust@' + Date.now() % 1000000,
                    company_name: name,
                    phone: phone,
                    national_id: nationalId
                });

                if (!createResp.success || !createResp.data?.id) {
                    await this.loadCustomers();
                    const again = Array.isArray(this.customers) ? this.customers.find(c => c.phone === phone) : null;
                    customerId = again ? again.id : null;
                } else {
                    customerId = createResp.data.id;
                    await this.loadCustomers();
                }

                if (!customerId) {
                    this.showError('خطا در ایجاد مشتری جدید');
                    return;
                }
            }

            const fileInput = document.getElementById('checkFile');
            let imageFile = null;
            if (fileInput && fileInput.files && fileInput.files.length > 0) {
                imageFile = fileInput.files[0];
                if (imageFile && !/^image\//.test(imageFile.type || '')) {
                    this.showError('فقط فایل تصویری (JPG / PNG / و...) مجاز است');
                    return;
                }
            }

            const fd = new FormData();
            fd.append('customer', customerId);
            fd.append('check_number', `CHK-${Date.now()}`);
            fd.append('bank_name', 'بانک ملی');
            fd.append('amount', parseInt(amount));
            fd.append('register_date', registerDate);
            fd.append('issue_date', receiveDate || registerDate);
            fd.append('due_date', dueDate);
            fd.append('status', 'PENDING');
            if (imageFile) fd.append('image', imageFile);

            const response = await apiUpload('finance/checks/', fd);

            if (response.success) {
                this.showSuccess('چک با موفقیت ثبت شد');
                this._checksPage = 1;
                await this.loadChecks();
                this.renderChecks();
                document.getElementById('addCheckForm').classList.remove('active');
                const toggleBtn = document.getElementById('showAddCheckBtn');
                if (toggleBtn) toggleBtn.innerHTML = '<i class="fas fa-plus"></i> افزودن چک جدید';
                if (fileInput) fileInput.value = '';
                const preview = document.getElementById('checkFileList');
                if (preview) preview.innerHTML = '';
            } else {
                this.showError('خطا در ثبت چک: ' + JSON.stringify(response.data));
            }
        });

        // ===== جستجوی چک =====
        document.getElementById('searchCheckBtn')?.addEventListener('click', () => {
            this._checksQuery = document.getElementById('checkSearchInput')?.value?.trim() || '';
            this._checksPage = 1;
            this.renderChecks();
            const msg = document.getElementById('checksMsg');
            if (msg) {
                const count = Array.isArray(this._checksFiltered) ? this._checksFiltered.length : 0;
                msg.innerHTML = `<span style="color:var(--text-gray);font-size:12px;">🔍 ${count} نتیجه یافت شد.</span>`;
            }
        });
        document.getElementById('checkSearchInput')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') document.getElementById('searchCheckBtn')?.click();
        });
        document.getElementById('checkSearchInput')?.addEventListener('input', (e) => {
            if (!e.target.value) {
                this._checksQuery = '';
                this._checksPage = 1;
                this.renderChecks();
            }
        });

        // ===== نمایش/بستن فرم افزودن چک =====
        document.getElementById('showAddCheckBtn')?.addEventListener('click', function() {
            const form = document.getElementById('addCheckForm');
            if (!form) return;
            form.classList.toggle('active');
            this.innerHTML = form.classList.contains('active') ? '<i class="fas fa-times"></i> بستن فرم' : '<i class="fas fa-plus"></i> افزودن چک جدید';
            const msg = document.getElementById('addCheckMsg');
            if (msg) msg.innerHTML = '';
            const today = new Date().toISOString().split('T')[0];
            const reg = document.getElementById('checkRegisterDate');
            if (reg) reg.value = today;
            const recv = document.getElementById('checkReceiveDate');
            if (recv) recv.value = today;
            const due = new Date();
            due.setDate(due.getDate() + 30);
            const dueEl = document.getElementById('checkDueDate');
            if (dueEl) dueEl.value = due.toISOString().split('T')[0];
        });
        document.getElementById('cancelAddCheckBtn')?.addEventListener('click', function() {
            document.getElementById('addCheckForm')?.classList.remove('active');
            const toggleBtn = document.getElementById('showAddCheckBtn');
            if (toggleBtn) toggleBtn.innerHTML = '<i class="fas fa-plus"></i> افزودن چک جدید';
            const msg = document.getElementById('addCheckMsg');
            if (msg) msg.innerHTML = '';
        });

        // ===== پیش‌نمایش فایل‌های چک =====
        document.getElementById('checkFile')?.addEventListener('change', function() {
            const list = document.getElementById('checkFileList');
            if (!list) return;
            list.innerHTML = '';
            const files = this.files || [];
            for (let i = 0; i < files.length; i++) {
                const span = document.createElement('span');
                span.className = 'file-item';
                span.innerHTML = `<i class="fas fa-paperclip"></i> ${files[i].name}`;
                list.appendChild(span);
            }
        });

        // ===== بستن مودال فایل‌های چک =====
        document.getElementById('closeCheckFilesModal')?.addEventListener('click', function() {
            document.getElementById('checkFilesModal')?.classList.remove('active');
            document.body.style.overflow = '';
        });
        const checkFilesModal = document.getElementById('checkFilesModal');
        if (checkFilesModal) {
            checkFilesModal.addEventListener('click', function(e) {
                if (e.target === this) {
                    this.classList.remove('active');
                    document.body.style.overflow = '';
                }
            });
        }

        // ===== اضافه کردن محصول =====
        document.getElementById('addProductBtn')?.addEventListener('click', () => {
            this.showAddProductModal();
        });

        // ===== اضافه کردن تخفیف =====
        document.getElementById('addDiscountBtn')?.addEventListener('click', () => {
            this.showAddDiscountModal();
        });
    }

    // ========================================
    // UTILITY FUNCTIONS
    // ========================================

    updateElement(id, value) {
        const el = document.querySelector(id.startsWith('#') || id.startsWith('.') ? id : '#' + id);
        if (el) el.textContent = value;
    }

    formatPrice(price) {
        if (!price && price !== 0) return '۰';
        return Math.round(price).toLocaleString('fa-IR') + ' تومان';
    }

    toFaNum(value) {
        return String(value ?? '').replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    }

    formatDate(date) {
        if (!date) return '---';
        try {
            const d = new Date(date);
            return d.toLocaleDateString('fa-IR') + ' ' + d.toLocaleTimeString('fa-IR');
        } catch {
            return date;
        }
    }

    mediaUrl(path) {
        if (!path) return '';
        if (/^https?:\/\//.test(path)) return path;
        let base = '';
        try {
            base = (typeof API_URL === 'string' ? API_URL : '').replace(/\/api\/?$/, '');
        } catch (e) { /* noop */ }
        return base + (path.startsWith('/') ? path : '/' + path);
    }

    getDayName(day) {
        const days = {
            'Saturday': 'شنبه',
            'Sunday': 'یکشنبه',
            'Monday': 'دوشنبه',
            'Tuesday': 'سه‌شنبه',
            'Wednesday': 'چهارشنبه',
            'Thursday': 'پنجشنبه',
            'Friday': 'جمعه'
        };
        return days[day] || day;
    }

    getOrderStatusClass(status) {
        const map = {
            'PENDING': 'waiting',
            'AWAITING_APPROVAL': 'waiting',
            'CONFIRMED': 'processing',
            'PREPARING': 'processing',
            'SHIPPED': 'shipped',
            'DELIVERED': 'delivered',
            'REJECTED': 'canceled',
            'CANCELLED': 'canceled'
        };
        return map[status] || 'waiting';
    }

    getPaymentMethodLabel(method) {
        const map = {
            'ONLINE': 'پرداخت آنلاین',
            'CARD': 'کارت به کارت',
            'CASH': 'پرداخت نقدی',
            'CHECK': 'پرداخت چکی',
            'BALANCE': 'مانده حساب'
        };
        return map[method] || method || '---';
    }

    getOrderStatusLabel(status) {
        const map = {
            'PENDING': 'در انتظار تأیید',
            'AWAITING_APPROVAL': 'در انتظار تأیید فروشنده',
            'CONFIRMED': 'تایید شده',
            'PREPARING': 'در حال آماده‌سازی',
            'SHIPPED': 'ارسال شده',
            'DELIVERED': 'تحویل شده',
            'REJECTED': 'رد شده',
            'CANCELLED': 'رد / لغو شده'
        };
        return map[status] || status;
    }

    getNotificationIcon(type) {
        const map = {
            'INFO': 'fa-info-circle',
            'OFFER': 'fa-tag',
            'WARNING': 'fa-exclamation-triangle',
            'MESSAGE': 'fa-envelope'
        };
        return map[type] || 'fa-bell';
    }

    // ========================================
    // MODALS
    // ========================================

    showTicketDetail(ticket) {
        const detail = document.getElementById('ticketDetail');
        if (!detail) return;

        this.currentTicket = ticket;

        const roleLabels = {
            'CUSTOMER': 'مشتری',
            'DISTRIBUTOR': 'پخش کننده',
            'ADMIN': 'ادمین',
            'SECRETARY': 'منشی',
            'GUEST': 'مهمان',
            'STAFF': 'پشتیبان'
        };
        const senderRoleCode = ticket.sender_role || ticket.created_by_role || ticket.user_role || ticket.user?.role || 'CUSTOMER';
        const senderName = ticket.sender_name || ticket.created_by_name || ticket.user_name || ticket.user?.username || (ticket.guest_name || 'مهمان');
        const senderLabel = ticket.sender_label || `${roleLabels[senderRoleCode] || 'مشتری'}: ${senderName}`;
        const directionLabel = ticket.direction_label || '';
        const senderPhone = ticket.user_phone || ticket.guest_phone || '—';
        const senderCompany = ticket.user_company || '';
        const senderRole = roleLabels[senderRoleCode] || 'مشتری';

        document.getElementById('detailTitle').innerHTML = `
            <i class="fas fa-ticket-alt"></i> ${this.escapeHtml(ticket.title)}
            <span style="font-size:12px;font-weight:400;color:var(--text-gray);margin-right:10px;display:block;margin-top:4px;">
                <strong style="color:var(--mustard-yellow);">از طرف: ${this.escapeHtml(senderLabel)}</strong>
                ${directionLabel ? ` <span>(${this.escapeHtml(directionLabel)})</span>` : ''}
                <br>
                <i class="fas fa-user"></i> ${this.escapeHtml(senderName)}
                ${senderCompany ? ` <i class="fas fa-building"></i> ${this.escapeHtml(senderCompany)}` : ''}
                <i class="fas fa-phone"></i> ${this.escapeHtml(senderPhone)}
                <span class="status-badge pending" style="font-size:10px;margin-right:6px;">${this.escapeHtml(senderRole)}</span>
            </span>`;

        const messages = document.getElementById('detailMessages');
        const items = this.buildTicketThread(ticket);
        messages.innerHTML = items.map(m => {
            const attaches = (Array.isArray(m.attachments) ? m.attachments : [])
                .map(a => this._attachmentBlockHtml(a && a.name, a && a.url, a && a.size))
                .join('');
            return `
            <div class="ticket-msg ${m.type}">
                <strong>${this.escapeHtml(m.name)}</strong><br>
                ${this.escapeHtml(m.text).replace(/\n/g, '<br>')}
                ${attaches}
                <div class="msg-meta">
                    <span>${m.time}</span>
                </div>
            </div>
        `;
        }).join('') || '<div style="text-align:center;color:var(--text-gray);padding:20px;">هیچ پیامی وجود ندارد</div>';

        messages.scrollTop = messages.scrollHeight;

        detail.classList.add('active');
    }

    _attachmentBlockHtml(name, url, size) {
        if (!url) return '';
        const full = this.mediaUrl(url);
        const isImage = /\.(png|jpe?g|gif|webp|bmp|svg|heic|avif|jpg)$/i.test(name || '');
        const sizeTxt = size ? ' (' + this.formatFileSize(size) + ')' : '';
        const label = `<i class="fas ${isImage ? 'fa-image' : 'fa-paperclip'}"></i> ${this.escapeHtml(name || 'پیوست')}${sizeTxt ? `<span class="attach-size">${sizeTxt}</span>` : ''}`;
        const link = `<div class="ticket-attach"><a href="${this.escapeHtml(full)}" target="_blank" rel="noopener">${label}</a></div>`;
        if (!isImage) return link;
        return `<div class="ticket-attach-img"><a href="${this.escapeHtml(full)}" target="_blank" rel="noopener"><img src="${this.escapeHtml(full)}" alt="${this.escapeHtml(name || '')}" /></a></div>`;
    }

    formatFileSize(bytes) {
        bytes = Number(bytes) || 0;
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    buildTicketThread(ticket) {
        const fmt = (d) => this.formatDate(d);
        const items = [];

        if (Array.isArray(ticket.messages) && ticket.messages.length > 0) {
            ticket.messages.forEach(msg => {
                const isStaff = msg.sender === 'STAFF';
                items.push({
                    type: isStaff ? 'admin' : 'user',
                    name: msg.sender_label || msg.sender_name || (isStaff ? 'پشتیبانی' : 'مشتری'),
                    text: msg.text || '',
                    attachments: msg.attachments || [],
                    time: fmt(msg.created_at)
                });
            });
            return items;
        }

        if (ticket.message) {
            items.push({
                type: 'user',
                name: ticket.sender_label || ticket.user_name || ticket.user?.username || 'مشتری',
                text: ticket.message,
                time: fmt(ticket.created_at)
            });
        }
        if (ticket.admin_reply) {
            items.push({
                type: 'admin',
                name: 'پشتیبانی',
                text: ticket.admin_reply,
                time: fmt(ticket.admin_replied_at)
            });
        }
        if (ticket.customer_reply) {
            items.push({
                type: 'user',
                name: ticket.sender_label || ticket.user_name || ticket.user?.username || 'مشتری',
                text: ticket.customer_reply,
                time: fmt(ticket.customer_replied_at)
            });
        }
        return items;
    }

    async sendReplyFromChat() {
        const replyInput = document.getElementById('replyInput');
        const msgBox = document.getElementById('replyMsg');
        const reply = replyInput ? replyInput.value.trim() : '';
        const files = Array.isArray(this._replyFiles) ? this._replyFiles : [];
        await this._submitTicketReply(reply, files, msgBox);
        if (replyInput) replyInput.value = '';
        this._replyFiles = [];
        this._refreshReplyFiles();
    }

    async sendReplyFromModal() {
        const textInput = document.getElementById('replyModalText');
        const modalInput = document.getElementById('replyFileInput');
        const msgBox = document.getElementById('modalReplyMsg');
        const reply = textInput ? textInput.value.trim() : '';
        const files = modalInput && modalInput.files ? Array.from(modalInput.files) : [];
        const ok = await this._submitTicketReply(reply, files, msgBox);
        if (ok) {
            if (textInput) textInput.value = '';
            if (modalInput) modalInput.value = '';
            const modal = document.getElementById('ticketReplyModal');
            if (modal) {
                modal.classList.remove('active');
                document.body.style.overflow = '';
            }
        }
    }

    setReplyFiles(fileList) {
        this._replyFiles = fileList ? Array.from(fileList) : [];
        this._refreshReplyFiles();
    }

    _refreshReplyFiles() {
        const el = document.getElementById('detailAttachments');
        if (!el) return;
        const files = Array.isArray(this._replyFiles) ? this._replyFiles : [];
        el.innerHTML = files.length
            ? files.map(f => `<span class="file-item"><i class="fas fa-paperclip"></i> ${this.escapeHtml(f.name)}</span>`).join('')
            : '';
    }

    async _submitTicketReply(reply, files, msgBox) {
        const showMsgInBox = (html) => {
            if (msgBox) msgBox.innerHTML = `<div class="operation-msg ${html.type}">${html.text}</div>`;
        };

        const hasFiles = Array.isArray(files) && files.length > 0;
        if (!reply && !hasFiles) {
            showMsgInBox({ type: 'error', text: '⚠️ لطفاً متن پاسخ یا فایل پیوست را وارد کنید.' });
            return false;
        }

        const ticket = this.currentTicket;
        if (!ticket) {
            showMsgInBox({ type: 'error', text: '⚠️ ابتدا یک تیکت را باز کنید.' });
            return false;
        }

        const formData = new FormData();
        if (reply) formData.append('reply_message', reply);
        (files || []).forEach(f => formData.append('attachments', f, f.name));

        const response = await apiUpload(`tickets/${ticket.id}/reply/`, formData);

        if (response && response.success) {
            showMsgInBox({ type: 'success', text: '✅ پاسخ با موفقیت ارسال شد.' });
            await this.loadTickets();
            this.renderTickets();
            this.renderRequests();
            const updated = Array.isArray(this.tickets) ? this.tickets.find(t => t.id == ticket.id) : null;
            if (updated) this.showTicketDetail(updated);
            return true;
        } else {
            const detail = (response && response.data && (response.data.error || response.data.detail)) || '';
            showMsgInBox({ type: 'error', text: '❌ خطا در ارسال پاسخ.' + (detail ? ' ' + detail : '') });
            return false;
        }
    }

    escapeHtml(text) {
        if (text === null || text === undefined) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    showCustomerProfile(customer) {
        alert(`پروفایل مشتری: ${customer.company_name || customer.full_name}\nتلفن: ${customer.phone}\nکد: ${customer.customer_code}`);
    }

    // ========================================
    // showAddProductModal - اصلاح شده
    // ========================================

    showAddProductModal() {
        const name = prompt('نام محصول:');
        if (name && name.trim()) {
            const price = prompt('قیمت پایه (تومان):');
            if (price && !isNaN(price) && parseInt(price) > 0) {
                const weight = prompt('وزن (گرم):');
                const meatPercent = prompt('درصد گوشت:');
                
                apiPost('products/', {
                    name: name.trim(),
                    base_price: parseInt(price),
                    weight: parseInt(weight) || 100,
                    meat_percent: parseInt(meatPercent) || 90,
                    code: `PRD-${Date.now()}`,
                    is_active: true
                }).then(async response => {
                    if (response.success) {
                        this.showSuccess(`محصول ${name} با موفقیت اضافه شد`);
                        await this.loadProducts();
                        this.renderProducts();
                    } else {
                        this.showError('خطا در افزودن محصول');
                    }
                });
            }
        }
    }

    showAddDiscountModal() {
        const code = prompt('کد تخفیف:');
        if (code && code.trim()) {
            const percent = prompt('درصد تخفیف:');
            if (percent && !isNaN(percent) && parseInt(percent) > 0) {
                this.showSuccess(`کد تخفیف ${code.trim()} با ${percent}% ایجاد شد`);
            }
        }
    }

    // ========================================
    // FILTERS
    // ========================================

    filterTickets() {
        const status = document.getElementById('ticketStatusFilter').value;
        const sender = document.getElementById('ticketSenderFilter').value;

        document.querySelectorAll('#ticketList .ticket-item').forEach(item => {
            let show = true;
            const itemStatus = item.dataset.status || 'unanswered';
            const itemSender = item.dataset.sender || 'customer';

            if (status !== 'all') {
                if (status === 'answered' && itemStatus !== 'ANSWERED') show = false;
                if (status === 'unanswered' && itemStatus === 'ANSWERED') show = false;
            }
            if (sender !== 'all' && itemSender !== sender) show = false;

            item.style.display = show ? '' : 'none';
        });

        this.showSuccess('فیلتر تیکت اعمال شد');
    }

    // ========================================
    // NOTIFICATIONS
    // ========================================

    showSuccess(message) {
        this.showMessage(message, 'success');
    }

    showError(message) {
        this.showMessage(message, 'error');
    }

    showMessage(message, type) {
        const container = document.getElementById('globalMessage');
        if (!container) {
            const div = document.createElement('div');
            div.id = 'globalMessage';
            div.style.cssText = `
                position: fixed;
                top: 20px;
                right: 20px;
                z-index: 10000;
                padding: 16px 24px;
                border-radius: 12px;
                font-size: 14px;
                font-weight: 500;
                min-width: 300px;
                max-width: 500px;
                box-shadow: 0 8px 32px rgba(0,0,0,0.3);
                transition: all 0.3s ease;
                opacity: 0;
                transform: translateY(-20px);
            `;
            document.body.appendChild(div);
        }

        const el = document.getElementById('globalMessage');
        el.textContent = message;
        el.style.background = type === 'success' ? '#2ecc71' : '#e74c3c';
        el.style.color = '#fff';
        el.style.opacity = '1';
        el.style.transform = 'translateY(0)';

        clearTimeout(el._timeout);
        el._timeout = setTimeout(() => {
            el.style.opacity = '0';
            el.style.transform = 'translateY(-20px)';
        }, 3000);
    }
}

// ========================================
// INIT
// ========================================

document.addEventListener('DOMContentLoaded', () => {
    window.secretaryPanel = new SecretaryPanel();
});

console.log('✅ پنل منشی بارگذاری شد!');