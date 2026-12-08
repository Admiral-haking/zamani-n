// ================================================================
// پنل پخش‌کننده (Distributor Panel) - نسخه واقعی متصل به API
// ================================================================
(function () {
    'use strict';

    // ---------------- ابزارهای کمکی ----------------
    function $id(id) {
        return document.getElementById(id);
    }

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function faNum(v) {
        var n = Number(v) || 0;
        return n.toLocaleString('fa-IR');
    }

    function toFaDigits(value) {
        return String(value == null ? '' : value).replace(/[0-9]/g, function (d) {
            return '۰۱۲۳۴۵۶۷۸۹'[Number(d)];
        });
    }

    // حساب پیشفرض شرکت؛ فاکتور خرید ازcompany و مشتریان مستقیم منشی از این استفاده میکنند.
    var COMPANY_CARD = {
        card_number: '5041721056972384',
        card_holder_name: 'محسن زمانی',
        card_bank_name: 'بانک رسالت',
        sheba_number: '400700001000116124329001'
    };

    function toman(v) {
        return faNum(v) + ' تومان';
    }

    function orderPaid(o) {
        return Number(o && o.paid_amount != null ? o.paid_amount : 0) || 0;
    }

    function orderTotal(o) {
        return Number(o && o.total_price != null ? o.total_price : 0) || 0;
    }

    function orderRemaining(o) {
        if (!o) return 0;
        var status = String(o.status || '').toUpperCase();
        if (
            status === 'CANCELLED'
            || status === 'REJECTED'
            || o.finance_reversed === true
            || o.debt_recorded === false
        ) return 0;
        if (o.remaining_amount != null) return Number(o.remaining_amount) || 0;
        if (o.balance != null) return Number(o.balance) || 0;
        return Math.max(orderTotal(o) - orderPaid(o), 0);
    }

    function faDate(iso) {
        if (!iso) return '—';
        try {
            var d = parseLocalDate(iso);
            if (!d || isNaN(d.getTime())) return String(iso);
            return d.toLocaleDateString('fa-IR');
        } catch (e) {
            return String(iso);
        }
    }

    // تاریخ‌های فقط‌تاریخی (YYYY-MM-DD) باید در وقت محلی تفسیر شوند تا روز جابه‌جا نشود
    function parseLocalDate(iso) {
        if (iso instanceof Date) return iso;
        var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        return new Date(iso);
    }

    function faDateTime(iso) {
        if (!iso) return '—';
        try {
            var d = new Date(iso);
            if (isNaN(d.getTime())) return String(iso);
            return d.toLocaleDateString('fa-IR') + ' − ' + d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
        } catch (e) {
            return String(iso);
        }
    }

    function isoDate(d) {
        var t = d || new Date();
        return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    }

    function errMsg(res) {
        if (!res) return 'خطای ارتباط با سرور.';
        var d = res.data;
        if (!d) return 'خطای ارتباط با سرور.';
        if (typeof d === 'string') return d;
        if (typeof d === 'object') {
            if (d.detail) return d.detail;
            if (d.message) return d.message;
            var keys = Object.keys(d);
            if (keys.length) {
                var k = keys[0];
                var v = d[k];
                if (Array.isArray(v)) return String(v[0]);
                if (typeof v === 'object') {
                    var kk = Object.keys(v);
                    if (kk.length) return String(v[kk[0]] && v[kk[0]][0] ? v[kk[0]][0] : v[kk[0]]);
                }
                return String(v);
            }
        }
        return 'خطای ناشناخته.';
    }

    function msgBox(msg, ok) {
        if (!msg) return;
        var box = document.createElement('div');
        box.style.cssText = 'margin-top:12px;padding:10px 14px;border-radius:10px;font-size:13px;color:#fff;background:' +
            (ok ? 'rgba(46,204,113,0.18);border:1px solid rgba(46,204,113,0.3)' : 'rgba(231,76,60,0.18);border:1px solid rgba(231,76,60,0.3)');
        box.textContent = msg;
        return box;
    }

    function isVoidOrder(o) {
        var status = String((o && o.status) || '').toUpperCase();
        return status === 'CANCELLED' || status === 'REJECTED' || status === 'RETURNED' || !!(o && o.finance_reversed);
    }

    function statusBadge(key, map) {
        var item = map[key];
        if (item) {
            return '<span class="status-badge ' + item[1] + '">' + item[0] + '</span>';
        }
        return '<span class="status-badge waiting">' + esc(key) + '</span>';
    }

    var PURCHASE_STATUS = {
        PENDING: ['در انتظار تایید', 'waiting'],
        CONFIRMED: ['تایید شده', 'confirmed'],
        PREPARING: ['در حال آماده‌سازی', 'preparing'],
        SHIPPED: ['ارسال شده', 'shipped'],
        DELIVERED: ['تحویل شده', 'delivered'],
        REJECTED: ['رد شده', 'rejected'],
        CANCELLED: ['لغو شده', 'cancelled']
    };

    var ORDER_STATUS = {
        PENDING: ['در انتظار', 'pending'],
        AWAITING_APPROVAL: ['در انتظار تأیید شما', 'waiting'],
        CONFIRMED: ['تایید شده', 'confirmed'],
        PREPARING: ['در حال آماده‌سازی', 'preparing'],
        SHIPPED: ['ارسال شده', 'shipped'],
        DELIVERED: ['تحویل شده', 'delivered'],
        REJECTED: ['رد شده', 'rejected'],
        CANCELLED: ['لغو شده', 'cancelled'],
        RETURNED: ['مرجوع', 'rejected']
    };
    var CHECK_STATUS = {
        PENDING: ['در انتظار نقد شدن', 'uncashed'],
        APPROVED: ['در انتظار نقد شدن', 'uncashed'],
        REJECTED: ['رد شده', 'rejected'],
        PAID: ['نقد شده', 'cashed']
    };

    var TICKET_STATUS = {
        OPEN: 'پاسخ داده نشده',
        ANSWERED: 'پاسخ داده شده',
        CLOSED: 'بسته شده'
    };

    // ================================================================
    // کلاس اصلی پنل
    // ================================================================
    function DistributorPanel() {
        this.products = [];
        this.productsLoaded = false;
        this.priceMap = {};          // productId -> قیمت خرید از شرکت (DistributorPrice)
        this.customers = [];
        this.custMap = {};           // customerId -> customer
        this.orders = [];
        this.purchases = [];
        this.tickets = [];
        this.checks = [];
        this.discounts = [];
        this.transactions = [];
        this.reminders = [];
        this.smsHistory = [];
        this.reportState = { customers: [], personId: null, person: null, debtors: [], debtorPage: 1, debtorSearch: '', generalRows: [], genSalesPage: 1, genPurchasesPage: 1 };
        this.customerBalancePage = 1;
        this.companyBalancePage = 1;
        this.financialData = null;
        this.financialState = { period: 'month', from: '', to: '', granularity: 'daily', customerName: '', invoiceNumber: '' };
        this.me = null;
        this.distributor = null;
        this.dashboard = null;
        this.pendingCustomerPrices = {};
        this.modalPrices = [];
        this.notifications = [];
        this.activeCustPriceTarget = null;
        this.checksQuery = '';
        this.checksPage = 1;
        this.checksPageSize = 5;
        this.discountsPage = 1;
        this.discountsPageSize = 5;
    }

    DistributorPanel.prototype._priceFor = function (productId) {
        var p = this.priceMap[productId];
        if (p != null && p > 0) return Number(p);
        return Number(this.productsById[productId] ? (this.productsById[productId].base_price || 0) : 0);
    };

    // تعداد بسته در هر کارتن (قیمت کارتن = قیمت بسته × این عدد)
    DistributorPanel.prototype._packFor = function (productId) {
        var p = this.productsById[productId];
        var pack = p ? Number(p.pack_per_carton != null ? p.pack_per_carton : p.carton_size) : 0;
        return pack > 0 ? pack : 1;
    };

    DistributorPanel.prototype._linePriceFor = function (productId, unit) {
        var price = this._priceFor(productId) || 0;
        if (unit === 'carton') price = price * this._packFor(productId);
        return price;
    };

    // ================================================================
    // راه‌اندازی
    // ================================================================
    DistributorPanel.prototype.init = function () {
        var me = this;
        var stored = {};
        try { stored = JSON.parse(localStorage.getItem('zamaniCurrentUser') || '{}'); } catch (e) { }

        if (stored.role !== 'DISTRIBUTOR') {
            window.location.href = 'log.html';
            return;
        }
        this.bindings();
        this.loadAll();
    };

    DistributorPanel.prototype.loadAll = function () {
        var me = this;
        this.loadMe();
        this.loadProducts();
        this.loadDashboard();
        this.loadCustomers();
        this.loadOrders();
        this.loadPurchases();
        this.loadTickets();
        this.loadChecks();
        this.loadDiscounts();
        this.loadTransactions();
        this.loadNotifications();
        this.renderInventory();
        this.startInventoryPolling();
    };

    // موجودی انبار شرکت باید نزدیک به لحظه باشد؛ تغییرات منشی حداکثر
    // ۱۵ ثانیه بعد در پنل پخش‌کننده دیده می‌شود.
    DistributorPanel.prototype.startInventoryPolling = function () {
        var me = this;
        if (me._inventoryPoll) return;
        me._inventoryPoll = setInterval(function () {
            if (document.hidden) return;
            var section = $id('section-dashboard');
            if (section && !section.classList.contains('active')) return;
            me.renderInventory();
        }, 15000);
    };

    DistributorPanel.prototype.loadMe = function () {
        var me = this;
        apiGet('/accounts/me/').then(function (res) {
            if (res.success) {
                me.me = res.data;
                localStorage.setItem('zamaniCurrentUser', JSON.stringify(res.data));
            } else {
                console.warn('loadMe', errMsg(res));
            }
        });
    };

    // ---------------- محصولات و قیمت‌ها ----------------
    DistributorPanel.prototype.loadProducts = function () {
        var me = this;
        apiGet('/products/products/?page_size=2000').then(function (res) {
            if (!res.success) {
                console.warn('products', errMsg(res));
                me.productsLoaded = true;
                me.rebuildCustomerPriceList();
                return;
            }
            var list = res.data.results || res.data || [];
            me.products = list.filter(function (p) {
                var ok = p.is_active !== false;
                if (!ok) return false;
                var code = (p.code || '').toString().toUpperCase();
                var name = (p.name || '').toString();
                // Show only the requested 9 products for customer manual pricing context
                if (code.startsWith('ZB-') || code.startsWith('HAM-') || code.startsWith('STK-') || code.startsWith('RST-')) return true;
                // Also allow specific IDs if any
                return ok;
            });
            // Sort for consistency: HAM-90, HAM-60, STK, RST
            me.products.sort(function (a, b) {
                var ca = (a.code || '').toUpperCase();
                var cb = (b.code || '').toUpperCase();
                return ca.localeCompare(cb);
            });
            me.productsLoaded = true;
            me.productsById = {};
            me.products.forEach(function (p) { me.productsById[p.id] = p; });
            apiGet('/pricing/?page_size=500').then(function (pr) {
                if (pr.success) {
                    var plist = pr.data.results || pr.data || [];
                    me.priceMap = {};
                    plist.forEach(function (row) {
                        var pid = row.product != null ? row.product : row.product_id;
                        if (pid != null) me.priceMap[pid] = Number(row.price || 0);
                    });
                }
                me.renderPurchaseSelects();
                me.renderDiscountProductSelect();
                me.renderPriceProductMeta();
                me.loadAllAfterProducts();
            });
        });
    };

    DistributorPanel.prototype.loadAllAfterProducts = function () {
        // آماده‌سازی فرم‌های خرید/فروش با محصولات واقعی
        this._renderPriceSelect();
        this.renderReportProductSelect();
        this.rebuildCustomerPriceList();
    };

    // ---------------- داشبورد ----------------
    DistributorPanel.prototype._periodRange = function (period) {
        var now = new Date();
        var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        var from;
        if (period === 'weekly') {
            var day = (today.getDay() === 0) ? 6 : today.getDay() - 1;
            from = new Date(today);
            from.setDate(today.getDate() - day);
        } else if (period === 'monthly') {
            from = new Date(today.getFullYear(), today.getMonth(), 1);
        } else if (period === 'yearly') {
            from = new Date(today.getFullYear(), 0, 1);
        } else {
            from = today;
        }
        var key = function (d) {
            return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        };
        return { from: key(from), to: key(today) };
    };

    DistributorPanel.prototype._localDateKey = function (value) {
        if (!value) return '';
        if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
            return value.trim();
        }
        var d = value instanceof Date ? value : new Date(value);
        if (isNaN(d.getTime())) return String(value).slice(0, 10);
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    };

    DistributorPanel.prototype.renderDashboardTotalSales = function () {
        var el = $id('dashboardTotalSales');
        if (!el) return;
        var filter = $id('financialChartFilter');
        var period = filter ? filter.value : 'monthly';
        var range = this._periodRange(period);
        var salesStatuses = ['CONFIRMED', 'PREPARING', 'SHIPPED', 'DELIVERED'];
        var total = (Array.isArray(this.orders) ? this.orders : []).reduce(function (sum, order) {
            var dateKey = this._localDateKey(order.created_at);
            if (dateKey < range.from || dateKey > range.to) return sum;
            if (salesStatuses.indexOf(String(order.status || '')) === -1) return sum;
            return sum + Number(order.total_price || 0);
        }.bind(this), 0);
        el.textContent = toman(total);
    };

    DistributorPanel.prototype.loadDashboard = function () {
        var me = this;
        apiGet('/distributors/dashboard/').then(function (res) {
            if (!res.success) {
                console.warn('dashboard', errMsg(res));
                return;
            }
            me.dashboard = res.data;
            me.distributor = res.data.distributor || null;
            me.renderDashboard();
            me.renderSettings();
        });
    };

    DistributorPanel.prototype._setCompanyDebtDisplay = function (amount) {
        amount = Math.max(Number(amount) || 0, 0);
        ['debtToCompanyCard', 'debtToCompany'].forEach(function (id) {
            var el = $id(id);
            if (!el) return;
            el.textContent = toman(amount);
            el.classList.toggle('red', amount > 0);
            el.classList.toggle('green', amount === 0);
        });
        var hint = $id('debtToCompanyHint');
        if (hint) {
            hint.textContent = amount === 0
                ? 'تسویه است — نیازی به پرداخت نیست'
                : '(کلیک برای مشاهده تراکنشها)';
        }
    };

    DistributorPanel.prototype.renderDashboard = function () {
        var d = this.dashboard;
        if (!d) return;

        var setTxt = function (el, txt) {
            if (el) el.textContent = txt;
        };
        setTxt($id('debtorBalance'), toman(d.debtor_balance));
        setTxt($id('todaySales'), toman(d.today_sales));
        setTxt($id('weekSales'), toman(d.week_sales));
        setTxt($id('monthSales'), toman(d.month_sales));
        var computedDebt = this._debtToCompanyFromPurchases();
        this._setCompanyDebtDisplay(computedDebt != null ? computedDebt : d.debt_to_company);

        var openCount = (d.new_tickets || 0) + (d.ticket_answered || 0);
        setTxt($id('ticketBadge'), d.new_tickets || 0);

        // نمایش نمودار مالی در داشبورد
        this.loadDashboardChart();
        this.renderDashboardTotalSales();
    };

    DistributorPanel.prototype.loadDashboardChart = function (period) {
        var me = this;
        var p = period || ($id('financialChartFilter') ? $id('financialChartFilter').value : 'monthly') || 'monthly';
        apiGet('/finance/transactions/summary/?period=' + encodeURIComponent(p) + '&granularity=' + encodeURIComponent(p)).then(function (res) {
            if (res.success && res.data && res.data.chart) {
                me.renderFinancialChart(res.data.chart, 'financialChart');
            }
        });
    };

    // ---------------- انبار شرکت (اتصال مستقیم به بک‌اند) ----------------
    DistributorPanel.prototype._inventoryDisplayName = function (item) {
        var name = (item && (item.product_name || item.name)) ? String(item.product_name || item.name) : '';
        // normalize DB names to panel display
        name = name.replace(/90 درصد/g, '۹۰٪').replace(/60 درصد/g, '۶۰٪');
        if (/^رست بیف\s*$/.test(name)) name = 'رست بیف یک کیلویی';
        return name;
    };

    DistributorPanel.prototype._inventoryCategory = function (item) {
        var code = String(item.product_code || item.code || '').toUpperCase();
        var name = String(item.product_name || item.name || '');
        var meat = Number(item.meat_percent || 0);
        if (code.indexOf('ZB-90-') === 0 || (meat === 90 && /همبرگر/.test(name))) return '90';
        if (code.indexOf('ZB-60-') === 0 || (meat === 60 && /همبرگر/.test(name))) return '60';
        if (/استیک|STK|ST-SP/.test(code) || /استیک/.test(name)) return 'steak';
        if (/رست|RST|RB/.test(code) || /رست/.test(name)) return 'roast';
        return '';
    };

    DistributorPanel.prototype.renderInventory = function () {
        var me = this;
        var grid = $id('companyInventoryGrid');
        var low = $id('lowStockBody');

        var render = function (all) {
            if (grid) {
                if (!all.length) {
                    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:var(--text-gray);padding:18px;font-size:13px;">داده‌ای از انبار شرکت در دسترس نیست.</div>';
                } else {
                    grid.innerHTML = all.map(function (p) {
                        return '<div class="inventory-summary-card">' +
                            '<div class="summary-product-name"><i class="fas fa-cube"></i> ' + esc(p.name) + '</div>' +
                            '<div class="summary-values">' +
                            '<div class="summary-item"><span class="summary-label">📦 بسته‌ای</span><span class="summary-value package">' + faNum(p.pkg) + '</span></div>' +
                            '<div class="summary-item"><span class="summary-label">📦 کارتنی</span><span class="summary-value carton">' + faNum(p.carton) + '</span></div>' +
                            '</div></div>';
                    }).join('');
                }
            }

            if (low) {
                var filtered = all.filter(function (p) { return p.total < 75; });
                if (!filtered.length) {
                    low.innerHTML = '<tr><td colspan="4" style="opacity:0.6;">همه محصولات موجودی کافی دارند.</td></tr>';
                } else {
                    low.innerHTML = filtered.map(function (p, i) {
                        var badge = p.total < 50
                            ? '<span class="status-badge high">در حال اتمام</span>'
                            : '<span class="status-badge medium">نزدیک به اتمام</span>';
                        return '<tr><td>' + faNum(i + 1) + '</td><td>' + esc(p.name) + '</td><td>' +
                            faNum(p.pkg) + ' بسته / ' + faNum(p.carton) + ' کارتن</td><td>' + badge + '</td></tr>';
                    }).join('');
                }
            }
        };

        // Primary: backend inventory
        apiGet('/inventory/?page_size=200').then(function (res) {
            var items = (res && res.success) ? (Array.isArray(res.data) ? res.data : (res.data.results || [])) : [];
            var catOrder = { '90': 1, '60': 2, 'steak': 3, 'roast': 4 };
            var all = items
                .filter(function (it) {
                    var cat = me._inventoryCategory(it);
                    return !!catOrder[cat];
                })
                .map(function (it) {
                    var pkg = Number(it.package_qty || 0);
                    var carton = Number(it.carton_qty || 0);
                    return {
                        name: me._inventoryDisplayName(it),
                        pkg: pkg,
                        carton: carton,
                        total: pkg + carton,
                        cat: me._inventoryCategory(it),
                        weight: Number(it.product_weight || 0)
                    };
                })
                .sort(function (a, b) {
                    if (catOrder[a.cat] !== catOrder[b.cat]) return catOrder[a.cat] - catOrder[b.cat];
                    return a.weight - b.weight;
                });

            // پخشکننده فقط موجودی ذخیرهشده در دیتابیس را میبیند (بدون fallback محلی).
            render(all);
        }).catch(function () {
            render([]);
        });
    };

    // ================================================================
    // خرید از شرکت
    // ================================================================
    DistributorPanel.prototype.renderPurchaseSelects = function () {
        var me = this;
        var opts = '<option value="">انتخاب محصول...</option>' + this.products.map(function (p) {
            var price = me._priceFor(p.id);
            return '<option value="' + p.id + '">' + esc(p.name) + ' − ' + faNum(price) + ' تومان</option>';
        }).join('');
        window.purchaseOpts = opts;
    };

    DistributorPanel.prototype._purchaseRow = function () {
        var me = this;
        var sel = document.createElement('select');
        sel.className = 'purchase-product-select';
        sel.style.flex = '1';
        sel.innerHTML = window.purchaseOpts || '<option value="">—</option>';

        var qty = document.createElement('input');
        qty.type = 'number';
        qty.className = 'purchase-qty';
        qty.value = '1';
        qty.min = '1';
        qty.style.width = '80px';

        var unit = document.createElement('select');
        unit.className = 'purchase-unit';
        unit.style.width = '90px';
        unit.innerHTML = '<option value="package">بسته</option><option value="carton">کارتن</option>';

        var price = document.createElement('span');
        price.className = 'product-price';

        var remove = document.createElement('button');
        remove.className = 'remove-product-btn';
        remove.style.cssText = 'background:#e74c3c;border:none;color:#fff;width:26px;height:26px;border-radius:50%;cursor:pointer;font-size:14px;';
        remove.textContent = '×';
        remove.addEventListener('click', function () {
            wrap.parentNode.removeChild(wrap);
            me.recalcPurchase();
        });

        var wrap = document.createElement('div');
        wrap.className = 'product-select-item';
        wrap.appendChild(sel);
        wrap.appendChild(unit);
        wrap.appendChild(qty);
        wrap.appendChild(price);
        wrap.appendChild(remove);

        var refresh = function () {
            var pid = Number(sel.value);
            var u = unit.value || 'package';
            var linePrice = me._linePriceFor(pid, u);
            price.textContent = faNum(linePrice) + ' تومان' +
                (u === 'carton' ? ' (هر کارتن ' + faNum(me._packFor(pid)) + ' بسته)' : '');
            me.recalcPurchase();
        };
        sel.addEventListener('change', refresh);
        unit.addEventListener('change', refresh);
        qty.addEventListener('input', function () { me.recalcPurchase(); });
        refresh();
        return wrap;
    };

    DistributorPanel.prototype.recalcPurchase = function () {
        var subtotal = 0;
        var rows = document.querySelectorAll('#purchaseProductsContainer .product-select-item');
        rows.forEach(function (row) {
            var qty = Number(row.querySelector('.purchase-qty').value) || 0;
            var pid = Number(row.querySelector('.purchase-product-select').value);
            var uSel = row.querySelector('.purchase-unit');
            var u = uSel ? (uSel.value || 'package') : 'package';
            subtotal += qty * (this._linePriceFor(pid, u) || 0);
        }, this);

        var shipping = subtotal > 0 ? (subtotal >= 3000000 ? 0 : 130000) : 0;
        var subEl = $id('purchaseSubtotal');
        var shipEl = $id('purchaseShipping');
        var el = $id('purchaseTotalPrice');
        if (subEl) subEl.textContent = toman(subtotal);
        if (shipEl) shipEl.textContent = shipping === 0 ? 'رایگان' : toman(shipping);
        if (el) el.textContent = toman(subtotal + shipping);
    };

    DistributorPanel.prototype.submitPurchase = function () {
        var me = this;
        var mb = $id('purchaseMsg');
        var container = $id('purchaseProductsContainer');
        var items = [];
        var rows = container.querySelectorAll('.product-select-item');
        rows.forEach(function (row) {
            var sel = row.querySelector('.purchase-product-select');
            var pid = Number(sel.value);
            var qty = Number(row.querySelector('.purchase-qty').value) || 0;
            var uSel = row.querySelector('.purchase-unit');
            var unit = uSel ? (uSel.value || 'package') : 'package';
            if (pid && qty > 0) {
                var product = me.productsById[pid];
                items.push({
                    product_id: pid,
                    product_name: product ? product.name : '',
                    unit: unit,
                    quantity: qty,
                    price: me._linePriceFor(pid, unit)
                });
            }
        });

        if (!items.length) {
            if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox('حداقل یک قلم محصول با تعداد بیشتر از صفر انتخاب کنید.', false)); }
            return;
        }

        var methodEl = $id('purchasePaymentMethod');
        var method = methodEl ? methodEl.value : 'CARD';
        var receiptInput = $id('purchaseReceipts');
        var files = receiptInput && receiptInput.files ? Array.prototype.slice.call(receiptInput.files) : [];

        if (['CARD', 'CASH', 'CHECK'].indexOf(method) !== -1 && !files.length) {
            if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox('بارگذاری رسید پرداخت (هر نوع فایلی) برای این روش پرداخت الزامی است.', false)); }
            return;
        }

        var subtotal = items.reduce(function (sum, it) { return sum + (Number(it.price) * Number(it.quantity)); }, 0);
        if (method === 'BALANCE' && subtotal <= 3000000) {
            if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox('امکان خرید با «مانده حساب» فقط برای خریدهای بالای ۳٫۰۰۰٫۰۰۰ تومان وجود دارد؛ لطفاً روش پرداخت دیگری را انتخاب کنید.', false)); }
            return;
        }

        var form = new FormData();
        form.append('items', JSON.stringify(items));
        form.append('payment_method', method);
        files.forEach(function (f) { form.append('receipts', f); });

        if (mb) mb.innerHTML = '<div style="opacity:0.7;">در حال ثبت سفارش...</div>';

        apiUpload('/distributors/purchases/', form).then(function (res) {
            var box = $id('purchaseMsg');
            if (box) box.innerHTML = '';
            if (res.success) {
                $id('purchaseForm').style.display = 'none';
                if (box) box.appendChild(msgBox('سفارش خرید شما ثبت شد و برای تأیید منشی ارسال گردید.', true));
                if (receiptInput) receiptInput.value = '';
                var prev = $id('purchaseReceiptPreview');
                if (prev) prev.textContent = '';
                me.loadPurchases();
                me.loadDashboard();
            } else {
                if (box) box.appendChild(msgBox(errMsg(res), false));
            }
        });
    };

    DistributorPanel.prototype.loadPurchases = function () {
        var me = this;
        apiGet('/distributors/purchases/?page_size=100').then(function (res) {
            if (!res.success) return;
            me.purchases = res.data.results || res.data || [];
            me.renderPurchases();
            // مانده حساب شما به شرکت بر اساس همان فاکتورها بهروز شود (حتی اگر داشبورد قدیمی باشد)
            me.renderBalance();
        });
    };

    DistributorPanel.prototype._receiptCell = function (list) {
        if (!list || !list.length) return '<span style="opacity:0.5;">—</span>';
        return '<div style="display:flex;gap:4px;flex-wrap:wrap;">' + list.slice(0, 2).map(function (r) {
            var isImg = /\.(png|jpe?g|gif|webp|bmp)(\?|$)/i.test(r.url || '');
            if (isImg) {
                return '<a href="' + esc(r.url) + '" target="_blank" rel="noopener" title="مشاهده رسید"><img src="' + esc(r.url) + '" alt="رسید" style="width:38px;height:38px;object-fit:cover;border-radius:6px;border:1px solid rgba(255,255,255,0.15);"></a>';
            }
            return '<a href="' + esc(r.url) + '" target="_blank" rel="noopener" class="btn-secondary btn-sm" title="' + esc(r.name || 'رسید') + '"><i class="fas fa-file"></i></a>';
        }).join('') + (list.length > 2 ? '<span style="opacity:0.7;font-size:11px;">+' + faNum(list.length - 2) + '</span>' : '') + '</div>';
    };

    DistributorPanel.prototype.renderPurchases = function (filterText, fromDate, toDate, page) {
        var me = this;
        var body = $id('purchaseHistoryBody');
        var pager = $id('purchaseHistoryPagination');
        if (!body) return;

        // Preserve filter args for pagination; if called as renderPurchases(pageNumber) treat as page only.
        if (arguments.length === 1 && typeof filterText === 'number') {
            page = filterText;
            filterText = me._purchaseHistoryFilterText;
            fromDate = me._purchaseHistoryFrom;
            toDate = me._purchaseHistoryTo;
        } else if (page == null && arguments.length <= 3) {
            // new filter/render call without explicit page -> reset to first page
            me._purchaseHistoryPage = 1;
        }

        if (filterText !== undefined) me._purchaseHistoryFilterText = filterText;
        if (fromDate !== undefined) me._purchaseHistoryFrom = fromDate;
        if (toDate !== undefined) me._purchaseHistoryTo = toDate;

        filterText = (me._purchaseHistoryFilterText == null ? '' : me._purchaseHistoryFilterText);
        fromDate = (me._purchaseHistoryFrom == null ? '' : me._purchaseHistoryFrom);
        toDate = (me._purchaseHistoryTo == null ? '' : me._purchaseHistoryTo);

        var fText = String(filterText || '').trim().toLowerCase();
        var fTextClean = fText.replace(/^#/, '').trim();
        var fTextEn = fText.replace(/[۰-۹]/g, function (d) { return String.fromCharCode(d.charCodeAt(0) - 1728); })
                           .replace(/[٠-٩]/g, function (d) { return String.fromCharCode(d.charCodeAt(0) - 1584); })
                           .replace(/^#/, '').trim();

        var list = (me.purchases || []).filter(function (p) {
            var itemsTxt = (p.items || []).map(function (i) { return i.product_name; }).join(' ').toLowerCase();
            var pIdStr = String(p.id || '');
            var trackStr = String(p.tracking_code || p.invoice_number || '').toLowerCase();
            var payLabel = String(p.payment_method_label || '').toLowerCase();

            var okTxt = true;
            if (fText) {
                okTxt = (itemsTxt.indexOf(fText) !== -1) ||
                        (pIdStr.indexOf(fTextClean) !== -1 || pIdStr.indexOf(fTextEn) !== -1) ||
                        (trackStr && (trackStr.indexOf(fTextClean) !== -1 || trackStr.indexOf(fTextEn) !== -1)) ||
                        (payLabel && payLabel.indexOf(fText) !== -1);
            }

            var okDate = true;
            var pDate = p.created_at ? p.created_at.substring(0, 10) : '';
            if (fromDate && pDate) {
                if (pDate < fromDate) okDate = false;
            }
            if (toDate && pDate && okDate) {
                if (pDate > toDate) okDate = false;
            }
            return okTxt && okDate;
        });

        var perPage = 6;
        var total = list.length;
        var pages = Math.max(1, Math.ceil(total / perPage));
        var pnum = Number(page != null ? page : (me._purchaseHistoryPage || 1));
        if (!isFinite(pnum) || pnum < 1) pnum = 1;
        if (pnum > pages) pnum = pages;
        me._purchaseHistoryPage = pnum;

        if (!total) {
            body.innerHTML = '<tr><td colspan="11" style="opacity:0.6;text-align:center;padding:20px;">موردی یافت نشد.</td></tr>';
            if (pager) { pager.innerHTML = ''; pager.style.display = 'none'; }
            return;
        }

        var startIdx = (pnum - 1) * perPage;
        var pageList = list.slice(startIdx, startIdx + perPage);

        body.innerHTML = pageList.map(function (p, idx) {
            var i = startIdx + idx;
            var itemsTxt = (p.items || []).map(function (it) {
                return esc(it.product_name) + ' (' + faNum(it.quantity) + ' ' + (it.unit === 'carton' ? 'کارتن' : 'عدد') + ')';
            }).join('، ');
            var shipping = Number(p.shipping_cost || 0);
            var invNo = '#' + String(p.invoice_number || p.id).replace(/^#/, '');
            return '<tr>' +
                '<td>' + faNum(i + 1) + '</td>' +
                '<td dir="ltr">' + esc(invNo) + '</td>' +
                '<td>' + faDateTime(p.created_at) + '</td>' +
                '<td>' + itemsTxt + '</td>' +
                '<td>' + toman(p.subtotal) + '</td>' +
                '<td>' + (shipping === 0 ? 'رایگان' : toman(shipping)) + '</td>' +
                '<td style="font-weight:700;color:var(--mustard-yellow);">' + toman(p.total_amount) + '</td>' +
                '<td>' + esc(p.payment_method_label || '-') + '</td>' +
                '<td>' + me._receiptCell(p.receipts) + '</td>' +
                '<td>' + statusBadge(p.status, PURCHASE_STATUS) + '</td>' +
                '<td><button class="btn-secondary btn-sm view-purchase-invoice" data-id="' + p.id + '">مشاهده فاکتور</button></td>' +
                '</tr>';
        }).join('');

        if (pager) {
            if (pages <= 1) {
                pager.innerHTML = '';
                pager.style.display = 'none';
            } else {
                pager.style.display = 'flex';
                var html = '';
                html += '<button type="button" class="ph-page-btn prev-btn" data-page="' + (pnum - 1) + '" ' + (pnum <= 1 ? 'disabled' : '') + '>قبلی</button>';
                for (var pi = 1; pi <= pages; pi++) {
                    html += '<button type="button" class="ph-page-btn' + (pi === pnum ? ' active' : '') + '" data-page="' + pi + '">' + faNum(pi) + '</button>';
                }
                html += '<button type="button" class="ph-page-btn next-btn" data-page="' + (pnum + 1) + '" ' + (pnum >= pages ? 'disabled' : '') + '>بعدی</button>';
                pager.innerHTML = html;
                if (!pager.dataset.bound) {
                    pager.dataset.bound = '1';
                    pager.addEventListener('click', function (e) {
                        var btn = e.target.closest('.ph-page-btn');
                        if (!btn || btn.disabled) return;
                        var np = parseInt(btn.getAttribute('data-page') || '1', 10);
                        me.renderPurchases(me._purchaseHistoryFilterText, me._purchaseHistoryFrom, me._purchaseHistoryTo, np);
                    });
                }
            }
        }
    };

    DistributorPanel.prototype._findPurchase = function (id) {
        var list = this.purchases || [];
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].id) === String(id)) return list[i];
        }
        return null;
    };

    DistributorPanel.prototype._printPurchase = function (p) {
        if (!p) return;
        var pitems = (p.items || []).map(function (it) {
            return {
                name: it.product_name,
                qty: it.quantity,
                price: it.price,
                unit: it.unit === 'carton' ? 'کارتن' : 'بسته',
                total: it.total
            };
        });
        var paid = Number(p.paid_amount || 0);
        var total = Number(p.total_amount || 0);
        var remain = p.remaining_amount != null ? Number(p.remaining_amount) : Math.max(total - paid, 0);
        var totalDebt = p.distributor_total_balance != null ? Number(p.distributor_total_balance) : remain;
        this.printFormattedInvoice({
            title: 'فاکتور خرید از شرکت',
            invoiceNumber: p.invoice_number || p.id,
            date: faDateTime(p.created_at),
            customerName: this._distributorProfile().full_name || 'پخش‌کننده',
            paymentMethod: p.payment_method_label || p.payment_method,
            statusLabel: (PURCHASE_STATUS[p.status] ? PURCHASE_STATUS[p.status][0] : p.status),
            items: pitems,
            subtotal: p.subtotal != null ? p.subtotal : Math.max(total - Number(p.shipping_cost || 0), 0),
            discount: p.discount || 0,
            shipping: p.shipping_cost,
            total: total,
            paid: paid,
            remain: remain,
            totalDebt: totalDebt,
            card: COMPANY_CARD
        });
    };

    DistributorPanel.prototype.printPurchaseInvoice = function (id) {
        var me = this;
        var p = me._findPurchase(id);
        if (p) { me._printPurchase(p); return; }
        apiGet('/distributors/purchases/' + encodeURIComponent(id) + '/').then(function (res) {
            if (res.success && res.data && res.data.id != null) {
                me.purchases = me.purchases || [];
                me.purchases.push(res.data);
                me._printPurchase(res.data);
            } else {
                me.reportMsg('⚠️ فاکتور خرید #' + esc(id) + ' یافت نشد یا در دسترس نیست.', 'error');
            }
        });
    };

    DistributorPanel.prototype.openPurchaseInvoice = function (id) {
        var me = this;
        var p = null;
        for (var i = 0; i < (me.purchases || []).length; i++) {
            if (String(me.purchases[i].id) === String(id)) { p = me.purchases[i]; break; }
        }
        if (!p) {
            apiGet('/distributors/purchases/' + encodeURIComponent(id) + '/').then(function (res) {
                if (res.success && res.data && res.data.id != null) {
                    me.purchases = me.purchases || [];
                    me.purchases.push(res.data);
                    me.openPurchaseInvoice(res.data.id);
                } else {
                    var mb = $id('purchaseMsg');
                    if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox('⚠️ فاکتور خرید یافت نشد.', false)); }
                }
            });
            return;
        }
        var box = $id('purchaseInvoiceBox');
        var content = $id('purchaseInvoiceContent');
        if (!box || !content) return;

        var rows = (p.items || []).map(function (it) {
            return '<tr><td>' + esc(it.product_name) + '</td><td>' + faNum(it.quantity) + ' ' +
                (it.unit === 'carton' ? 'کارتن' : 'بسته') + '</td><td>' + toman(it.price) + '</td><td>' + toman(it.total) + '</td></tr>';
        }).join('');

        content.innerHTML =
            '<div style="padding:4px 0 12px;">' +
            '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
            '<div><strong>شماره سفارش:</strong> #' + esc(p.id) + '</div>' +
            '<div><strong>تاریخ:</strong> ' + faDateTime(p.created_at) + '</div>' +
            '<div><strong>وضعیت:</strong> ' + statusBadge(p.status, PURCHASE_STATUS) + '</div>' +
            '<div><strong>روش پرداخت:</strong> ' + esc(p.payment_method_label || '—') + '</div>' +
            '</div>' +
            '<table class="data-table" style="min-width:520px;"><thead><tr><th>محصول</th><th>تعداد</th><th>قیمت واحد</th><th>جمع</th></tr></thead>' +
            '<tbody>' + rows + '</tbody></table>' +
            '<div style="margin-top:14px;display:flex;flex-direction:column;gap:6px;align-items:flex-start;font-size:14px;">' +
            '<div>هزینه خرید: <strong>' + toman(p.subtotal) + '</strong></div>' +
            '<div>هزینه ارسال: <strong>' + (Number(p.shipping_cost || 0) === 0 ? 'رایگان' : toman(p.shipping_cost)) + '</strong></div>' +
            '<div style="font-size:16px;font-weight:700;color:var(--mustard-yellow);">جمع کل: ' + toman(p.total_amount) + '</div>' +
            '<div>پرداخت شده: <strong>' + toman(p.paid_amount || 0) + '</strong></div>' +
            '<div>مانده این خرید: <strong style="color:#d35400;">' + toman(p.remaining_amount != null ? p.remaining_amount : Math.max(Number(p.total_amount || 0) - Number(p.paid_amount || 0), 0)) + '</strong></div>' +
            '<div>مانده حساب کل: <strong style="color:#c0392b;">' + toman(p.distributor_total_balance != null ? p.distributor_total_balance : p.remaining_amount) + '</strong></div>' +
            '</div>' +
            '<div style="margin-top:12px;"><strong>رسید پرداخت:</strong> ' + me._receiptCell(p.receipts) + '</div>' +
            (p.review_note ? '<div style="margin-top:10px;color:#e74c3c;">یادداشت بررسی: ' + esc(p.review_note) + '</div>' : '') +
            (p.reviewed_at_label ? '<div style="margin-top:6px;opacity:0.7;font-size:12px;">زمان بررسی: ' + esc(p.reviewed_at_label) + '</div>' : '') +
            '<div style="margin-top:16px;"><button class="btn-primary btn-sm print-purchase-inv-btn" data-id="' + p.id + '"><i class="fas fa-print"></i> چاپ رسمی فاکتور</button></div>' +
            '</div>';

        var printBtn = content.querySelector('.print-purchase-inv-btn');
        if (printBtn) {
            printBtn.addEventListener('click', function () { me._printPurchase(p); });
        }
        box.style.display = 'block';
        box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    // ================================================================
    // سفارش مشتریان (فروش)
    // ================================================================
    DistributorPanel.prototype._renderPriceSelect = function () {
        var me = this;
        var priceProducts = this.products.filter(function (p) {
            var code = (p.code || '').toString().toUpperCase();
            if (code.startsWith('ZB-') || code.startsWith('HAM-') || code.startsWith('STK-') || code.startsWith('RST-')) return true;
            return false;
        });
        if (!priceProducts.length) {
            priceProducts = this.products;
        }
        var opts = '<option value="">OU+O�OrOO" U.O-O�U^U,...</option>' + priceProducts.map(function (p) {
            var base = Number(p.base_price) || 0;
            return '<option value="' + p.id + '" data-id="' + p.id + '">' + esc(p.name) + (base ? " (" + faNum(base) + ")" : "") + '</option>';
        }).join('');
        var el2 = $id('priceProductSelectModal');
        if (el2) el2.innerHTML = opts;
    };

    DistributorPanel.prototype.loadOrders = function () {
        var me = this;
        apiGet('/orders/?page_size=100').then(function (res) {
            if (!res.success) return;
            me.orders = res.data.results || res.data || [];
            me.renderOrders();
            me.renderInvoiceApprovals();
            me.renderLedgerIfOpen();
            me.renderDashboardTotalSales();
            me.loadPendingBalancePayments();
        });
    };

    // ================================================================
    // تأیید فاکتورهای مشتریان (خرید از پخش‌کننده)
    // ================================================================
    DistributorPanel.prototype.renderInvoiceApprovals = function (page) {
        var me = this;
        var body = $id('approvalTableBody');
        var pager = $id('approvalPagination');
        if (!body) return;

        var list = (this.orders || []).filter(function (o) {
            return o.status === 'PENDING' || o.status === 'AWAITING_APPROVAL';
        });

        var perPage = 6;
        var total = list.length;
        var pages = Math.max(1, Math.ceil(total / perPage));
        var pnum = Number(page != null ? page : (me._approvalPage || 1));
        if (!isFinite(pnum) || pnum < 1) pnum = 1;
        if (pnum > pages) pnum = pages;
        me._approvalPage = pnum;

        if (!total) {
            body.innerHTML = '<tr><td colspan="15" style="opacity:0.6;text-align:center;padding:20px;">فاکتوری در انتظار تایید وجود ندارد.</td></tr>';
            if (pager) { pager.innerHTML = ''; pager.style.display = 'none'; }
            return;
        }

        var startIdx = (pnum - 1) * perPage;
        var pageList = list.slice(startIdx, startIdx + perPage);
        var runningMap = me._runningBalanceMap();

        body.innerHTML = pageList.map(function (o, idx) {
            var i = startIdx + idx;
            var shipping = Number(o.shipping_cost || 0);
            var receipts = Array.isArray(o.receipts) ? o.receipts : [];
            var subtotal = Number(o.subtotal || 0);
            var ownDebt = Math.max(orderRemaining(o), 0);
            var cumulativeDebt = runningMap[o.id] !== undefined
                ? Number(runningMap[o.id])
                : (Number(o.customer_total_debt != null ? o.customer_total_debt : o.customer_account_balance) || 0);
            var prevDebt = Math.max(cumulativeDebt - ownDebt, 0);
            var grandDebt = cumulativeDebt;
            var settlementRequested = Number(o.settlement_amount || 0);
            var settlementConfirmed = Number(o.settlement_confirmed_amount || 0);

            var settlementCell;
            if (settlementRequested > 0) {
                settlementCell = '<div style="display:flex;flex-direction:column;gap:4px;">' +
                    '<span style="font-size:11px;color:var(--mustard-yellow);">درخواست: ' + toman(settlementRequested) + '</span>' +
                    '<input type="number" class="settlement-confirm-input" data-id="' + o.id + '" ' +
                    'min="0" step="10000" value="' + settlementRequested + '" ' +
                    'placeholder="مبلغ تاییدی" dir="ltr" ' +
                    'style="width:110px;padding:4px 8px;border-radius:6px;border:1px solid rgba(255,255,255,0.2);background:rgba(0,0,0,0.25);color:#fff;font-size:12px;" />' +
                    '</div>';
            } else {
                settlementCell = '<span style="color:var(--text-gray);">-</span>';
            }

            var invNo = '#' + String(o.invoice_number || o.id).replace(/^#/, '');
            return '<tr>' +
                '<td>' + faNum(i + 1) + '</td>' +
                '<td dir="ltr">' + esc(invNo) + '</td>' +
                '<td>' + esc(o.customer_name || me._customerName(o.customer)) + '</td>' +
                '<td>' + faDateTime(o.created_at) + '</td>' +
                '<td>' + toman(o.subtotal) + '</td>' +
                '<td>' + (shipping === 0 ? 'رایگان' : toman(shipping)) + '</td>' +
                '<td style="font-weight:700;color:var(--mustard-yellow);">' + toman(o.grand_total != null ? o.grand_total : o.total_price) + '</td>' +
                '<td style="color:' + (prevDebt > 0 ? '#e74c3c' : 'var(--text-gray)') + ';">' + (prevDebt > 0 ? toman(prevDebt) : 'بدون بدهی') + '</td>' +
                '<td>' + toman(subtotal) + '</td>' +
                '<td style="font-weight:700;">' + toman(grandDebt) + '</td>' +
                '<td>' + settlementCell + '</td>' +
                '<td>' + esc(o.payment_method_label || '-') + '</td>' +
                '<td>' + me._receiptCell(receipts) + '</td>' +
                '<td>' + statusBadge(o.status, ORDER_STATUS) + '</td>' +
                '<td><div class="action-cell">' +
                '<button class="btn-secondary btn-sm print-sale-invoice" data-id="' + o.id + '" title="چاپ فاکتور"><i class="fas fa-print"></i></button>' +
                '<button class="btn-success btn-sm approve-customer-invoice" data-id="' + o.id + '" title="تایید فاکتور"><i class="fas fa-check"></i></button>' +
                '<button class="btn-danger btn-sm reject-customer-invoice" data-id="' + o.id + '" title="رد فاکتور"><i class="fas fa-times"></i></button>' +
                '</div></td>' +
                '</tr>';
        }).join('');

        if (pager) {
            if (pages <= 1) {
                pager.innerHTML = '';
                pager.style.display = 'none';
            } else {
                pager.style.display = 'flex';
                var html = '';
                html += '<button type="button" class="ap-page-btn prev-btn" data-page="' + (pnum - 1) + '" ' + (pnum <= 1 ? 'disabled' : '') + '>قبلی</button>';
                for (var pi = 1; pi <= pages; pi++) {
                    html += '<button type="button" class="ap-page-btn' + (pi === pnum ? ' active' : '') + '" data-page="' + pi + '">' + faNum(pi) + '</button>';
                }
                html += '<button type="button" class="ap-page-btn next-btn" data-page="' + (pnum + 1) + '" ' + (pnum >= pages ? 'disabled' : '') + '>بعدی</button>';
                pager.innerHTML = html;
                if (!pager.dataset.bound) {
                    pager.dataset.bound = '1';
                    pager.addEventListener('click', function (e) {
                        var btn = e.target.closest('.ap-page-btn');
                        if (!btn || btn.disabled) return;
                        var np = parseInt(btn.getAttribute('data-page') || '1', 10);
                        me.renderInvoiceApprovals(np);
                    });
                }
            }
        }
    };

    DistributorPanel.prototype.approveCustomerInvoice = function (id) {
        var me = this;
        // خواندن مبلغ تسویه تأییدی از ورودی دستی
        var settlementInput = document.querySelector('.settlement-confirm-input[data-id="' + id + '"]');
        var body = {};
        if (settlementInput && settlementInput.value) {
            var v = parseInt(settlementInput.value, 10);
            if (!isNaN(v) && v >= 0) body.settlement_confirmed_amount = v;
        }
        if (!confirm('آیا از تأیید فاکتور #' + id + ' اطمینان دارید؟ با تأیید، مبلغ فاکتور در حساب مشتری ثبت می‌شود.')) return;
        apiPost('/orders/' + id + '/approve_invoice/', body).then(function (res) {
            var mb = $id('approvalMsg');
            if (mb) mb.innerHTML = '';
            if (res.success) {
                if (mb) mb.appendChild(msgBox('فاکتور #' + id + ' تأیید و به‌صورت رسمی ثبت شد.', true));
                me.loadOrders();
                me.loadDashboard();
                me.loadTransactions();
                me.loadCustomers();
            } else if (mb) {
                mb.appendChild(msgBox(errMsg(res), false));
            }
        });
    };

    DistributorPanel.prototype.rejectCustomerInvoice = function (id) {
        var me = this;
        var reason = prompt('دلیل رد فاکتور #' + id + ' را وارد کنید (اختیاری):', '');
        if (reason === null) return;
        apiPost('/orders/' + id + '/reject_invoice/', { reason: reason }).then(function (res) {
            var mb = $id('approvalMsg');
            if (mb) mb.innerHTML = '';
            if (res.success) {
                if (mb) mb.appendChild(msgBox('فاکتور #' + id + ' رد شد.', true));
                me.loadOrders();
            } else if (mb) {
                mb.appendChild(msgBox(errMsg(res), false));
            }
        });
    };

    DistributorPanel.prototype.loadPendingBalancePayments = function () {
        var me = this;
        apiGet('/payments/?page_size=200').then(function (res) {
            if (!res || !res.success) {
                me.pendingBalancePayments = [];
                me.renderPendingBalancePayments();
                return;
            }
            var rows = res.data.results || res.data || [];
            var pendingInvoiceStatuses = { PENDING: 1, AWAITING_APPROVAL: 1 };
            me.pendingBalancePayments = (rows || []).filter(function (p) {
                if (!p || p.status !== 'PENDING') return false;
                var orderId = (p.order && typeof p.order === 'object') ? p.order.id : p.order;
                var ord = (me.orders || []).find(function (o) { return String(o.id) === String(orderId); });
                if (ord && pendingInvoiceStatuses[ord.status]) return false; // handled by invoice approval
                return true;
            });
            me.renderPendingBalancePayments();
        }).catch(function () {
            me.pendingBalancePayments = [];
            me.renderPendingBalancePayments();
        });
    };

    DistributorPanel.prototype.renderPendingBalancePayments = function (page) {
        var body = $id('pendingBalancePaymentsBody');
        var pager = $id('pendingBalancePaymentsPagination');
        if (!body) return;
        var list = this.pendingBalancePayments || [];

        var perPage = 6;
        var total = list.length;
        var pages = Math.max(1, Math.ceil(total / perPage));
        var pnum = Number(page != null ? page : (this._pendingBalancePaymentsPage || 1));
        if (!isFinite(pnum) || pnum < 1) pnum = 1;
        if (pnum > pages) pnum = pages;
        this._pendingBalancePaymentsPage = pnum;

        if (!total) {
            body.innerHTML = '<tr><td colspan="10" style="opacity:0.6;text-align:center;padding:20px;">پرداختی در انتظار تایید وجود ندارد.</td></tr>';
            if (pager) { pager.innerHTML = ''; pager.style.display = 'none'; }
            return;
        }
        var me = this;
        var startIdx = (pnum - 1) * perPage;
        var pageList = list.slice(startIdx, startIdx + perPage);
        body.innerHTML = pageList.map(function (p, idx) {
            var i = startIdx + idx;
            var orderId = (p.order && typeof p.order === 'object') ? p.order.id : p.order;
            var ord = (me.orders || []).find(function (o) { return String(o.id) === String(orderId); });
            var customerName = ord ? (ord.customer_name || me._customerName(ord.customer)) : '-';
            var receiptUrl = p.receipt_url || (Array.isArray(p.receipts_info) && p.receipts_info[0] && p.receipts_info[0].url) || '';
            var receiptHtml = receiptUrl
                ? '<a href="' + esc(receiptUrl) + '" target="_blank" rel="noopener" title="مشاهده رسید"><i class="fas fa-receipt"></i></a>'
                : '<span style="color:var(--text-gray);">-</span>';
            var methodLabel = p.method_label || p.method || '-';
            return '<tr>' +
                '<td>' + faNum(i + 1) + '</td>' +
                '<td><strong>#' + esc(p.id) + '</strong></td>' +
                '<td dir="ltr">#' + esc(String(orderId || '-').replace(/^#/, '')) + '</td>' +
                '<td>' + esc(customerName) + '</td>' +
                '<td style="color:var(--mustard-yellow);font-weight:700;">' + toman(p.amount) + '</td>' +
                '<td>' + esc(methodLabel) + '</td>' +
                '<td>' + faDateTime(p.created_at) + '</td>' +
                '<td>' + receiptHtml + '</td>' +
                '<td><span class="status-badge pending">در انتظار تایید</span></td>' +
                '<td>' +
                    '<button class="btn-success btn-sm approve-balance-payment" data-id="' + esc(p.id) + '" title="تایید پرداخت"><i class="fas fa-check"></i></button> ' +
                    '<button class="btn-danger btn-sm reject-balance-payment" data-id="' + esc(p.id) + '" title="رد پرداخت" style="margin-right:6px;"><i class="fas fa-times"></i></button>' +
                '</td>' +
                '</tr>';
        }).join('');

        if (pager) {
            if (pages <= 1) {
                pager.innerHTML = '';
                pager.style.display = 'none';
            } else {
                pager.style.display = 'flex';
                var html = '';
                html += '<button type="button" class="pbp-page-btn prev-btn" data-page="' + (pnum - 1) + '" ' + (pnum <= 1 ? 'disabled' : '') + '>قبلی</button>';
                for (var pi = 1; pi <= pages; pi++) {
                    html += '<button type="button" class="pbp-page-btn' + (pi === pnum ? ' active' : '') + '" data-page="' + pi + '">' + faNum(pi) + '</button>';
                }
                html += '<button type="button" class="pbp-page-btn next-btn" data-page="' + (pnum + 1) + '" ' + (pnum >= pages ? 'disabled' : '') + '>بعدی</button>';
                pager.innerHTML = html;
                if (!pager.dataset.bound) {
                    pager.dataset.bound = '1';
                    pager.addEventListener('click', function (e) {
                        var btn = e.target.closest('.pbp-page-btn');
                        if (!btn || btn.disabled) return;
                        var np = parseInt(btn.getAttribute('data-page') || '1', 10);
                        me.renderPendingBalancePayments(np);
                    });
                }
            }
        }
    };

    DistributorPanel.prototype.approveBalancePayment = function (paymentId) {
        var me = this;
        if (!paymentId) return;
        if (!confirm('آیا از تأیید این پرداخت اطمینان دارید؟ مبلغ پرداخت از مانده همان فاکتور کسر می‌شود.')) return;
        apiPost('/payments/' + paymentId + '/approve/', {}).then(function (res) {
            var mb = $id('pendingBalancePaymentsMsg');
            if (mb) mb.innerHTML = '';
            if (res.success) {
                if (mb) mb.appendChild(msgBox('پرداخت با موفقیت تأیید شد.', true));
                me.loadOrders();
                me.loadDashboard && me.loadDashboard();
                me.loadTransactions && me.loadTransactions();
                me.loadCustomers && me.loadCustomers();
            } else if (mb) {
                mb.appendChild(msgBox(errMsg(res), false));
            }
        });
    };

    DistributorPanel.prototype.rejectBalancePayment = function (paymentId) {
        var me = this;
        if (!paymentId) return;
        var reason = prompt('دلیل رد پرداخت (اختیاری):', '');
        if (reason === null) return;
        apiPost('/payments/' + paymentId + '/reject/', { reason: reason || '' }).then(function (res) {
            var mb = $id('pendingBalancePaymentsMsg');
            if (mb) mb.innerHTML = '';
            if (res.success) {
                if (mb) mb.appendChild(msgBox('پرداخت رد شد.', true));
                me.loadOrders();
            } else if (mb) {
                mb.appendChild(msgBox(errMsg(res), false));
            }
        });
    };

    DistributorPanel.prototype._customerName = function (id) {
        var c = this.custMap[id];
        if (c) return c.full_name || c.company_name || c.username || '—';
        return 'مشتری #' + id;
    };

    DistributorPanel.prototype.renderOrders = function (filterInvoice, filterName, fromDate, toDate) {
        var me = this;
        var body = $id('salesHistoryBody');
        if (!body) return;

        var fInv = (filterInvoice == null ? '' : filterInvoice).trim();
        var fName = (filterName == null ? '' : filterName).trim();

        var list = me.orders.filter(function (o) {
            var okInv = !fInv || String(o.order_number || o.id).indexOf(fInv) !== -1;
            var okName = !fName || (me._customerName(o.customer) || '').indexOf(fName) !== -1;
            var okDate = true;
            if (fromDate) {
                var d = new Date(o.created_at);
                if (d.getTime() < new Date(fromDate).getTime()) okDate = false;
            }
            if (toDate && okDate) {
                var d2 = new Date(o.created_at);
                if (d2.getTime() > new Date(toDate).getTime() + 86399999) okDate = false;
            }
            return okInv && okName && okDate;
        });

        if (!list.length) {
            body.innerHTML = '<tr><td colspan="11" style="opacity:0.6;">فاکتوری یافت نشد.</td></tr>';
            return;
        }

        body.innerHTML = list.map(function (o, i) {
            var itemsTxt = (o.items || []).map(function (it) {
                var unit = it.unit === 'carton' ? 'کارتن' : 'بسته';
                return esc(it.product_name || it.name || '') + ' (' + faNum(it.quantity) + ' ' + unit + ')';
            }).join('، ');
            var paid = orderPaid(o);
            var total = orderTotal(o);
            var remain = Math.max(orderRemaining(o), 0);
            var discount = Number(o.total_discount || o.discount_amount || 0);
            var runningMap = me._runningBalanceMap();
            var totalCustDebt = runningMap[o.id] !== undefined
                ? Math.round(Number(runningMap[o.id]))
                : ((o.customer_running_balance != null && o.customer_running_balance !== '')
                    ? Math.round(Number(o.customer_running_balance))
                    : ((o.customer_account_balance != null && o.customer_account_balance !== '')
                        ? Math.round(Number(o.customer_account_balance))
                        : (me.custMap && me.custMap[o.customer] ? Math.round(Number(me.custMap[o.customer].account_balance || 0)) : remain)));

            return '<tr>' +
                '<td>' + faNum(i + 1) + '</td>' +
                '<td>' + esc('#' + (o.order_number || o.id)) + '</td>' +
                '<td>' + esc(me._customerName(o.customer)) + '</td>' +
                '<td>' + faDateTime(o.created_at) + '</td>' +
                '<td>' + itemsTxt + '</td>' +
                '<td>' + toman(total) + '</td>' +
                '<td>' + toman(paid) + '</td>' +
                '<td>' + (discount > 0 ? toman(discount) : '۰') + '</td>' +
                '<td style="color:' + (remain > 0 ? '#e67e22' : '#2ecc71') + ';font-weight:600;">' + toman(remain) + '</td>' +
                '<td style="font-weight:700;color:' + (totalCustDebt > 0 ? '#e74c3c' : 'inherit') + ';">' + (totalCustDebt > 0 ? toman(totalCustDebt) : '۰ تومان') + '</td>' +
                '<td>' + statusBadge(o.status, ORDER_STATUS) + '</td>' +
                '<td><button class="btn-secondary btn-sm print-sale-invoice" data-id="' + o.id + '"><i class="fas fa-print"></i> چاپ</button></td>' +
                '</tr>';
        }).join('');
    };

    DistributorPanel.prototype.printFormattedInvoice = function (inv) {
        var w = window.open('', '_blank', 'width=900,height=750');
        if (!w) {
            alert('پنجره چاپ باز نشد. لطفاً اجازه پاپ‌آپ را فعال کنید.');
            return;
        }
        var fa = function (n) {
            if (n === null || n === undefined || isNaN(Number(n))) return '۰';
            return Math.round(Number(n)).toLocaleString('fa-IR');
        };
        var money = function (n) { return '<span class="money"><span class="cur">تومان</span><span class="amt">' + fa(n) + '</span></span>'; };
        var itemRows = (inv.items || []).map(function (it, i) {
            return '<tr>' +
                '<td style="text-align:center;">' + fa(i + 1) + '</td>' +
                '<td>' + esc(it.name) + '</td>' +
                '<td style="text-align:center;">' + esc(it.unit || 'عدد') + '</td>' +
                '<td style="text-align:center;">' + fa(it.qty) + '</td>' +
                '<td class="num">' + money(it.price) + '</td>' +
                '<td class="num">' + money(it.discount || 0) + '</td>' +
                '<td class="num">' + money(it.total) + '</td>' +
                '</tr>';
        }).join('') || '<tr><td colspan="7" style="text-align:center;color:#777;">-</td></tr>';

        var title = inv.title || 'فاکتور فروش';
        var invNum = inv.invoiceNumber || '-';
        var date = inv.date || '-';
        var custName = inv.customerName || '-';
        var payMethod = inv.paymentMethod || '-';
        var statusLabel = inv.statusLabel || 'ثبت شده';
        var total = Number(inv.total || 0);
        var subtotal = Number(inv.subtotal != null ? inv.subtotal : total);
        var discount = Number(inv.discount || 0);
        var shipping = Number(inv.shipping || 0);
        var paid = Number(inv.paid || 0);
        var remain = Number(inv.remain != null ? inv.remain : Math.max(total - paid, 0));
        var totalDebt = Number(inv.totalDebt != null ? inv.totalDebt : remain);
        if (!(totalDebt > 0) && remain > 0) totalDebt = remain;
        var printTime = new Date().toLocaleString('fa-IR');

        var cardInfo = inv.card || COMPANY_CARD;
        var cardNumber = cardInfo.card_number || cardInfo.number || '';
        var cardHolder = cardInfo.card_holder_name || cardInfo.holder || '';
        var cardBank = cardInfo.card_bank_name || cardInfo.bank || '';
        var cardSheba = cardInfo.sheba_number || cardInfo.sheba || '';
        var cardOwnerText = [cardHolder, cardBank].filter(function (x) { return x; }).join(' — ');
        var cardLine = cardNumber
            ? 'شماره کارت: <span dir="ltr">' + esc(toFaDigits(cardNumber)) + '</span>' + (cardOwnerText ? ' - ' + esc(cardOwnerText) : '')
            : 'شماره کارت پخش‌کننده تنظیم نشده است.';
        var shebaLine = cardSheba
            ? 'شماره شبا: <span dir="ltr">' + esc(toFaDigits(cardSheba)) + '</span>' + (cardOwnerText ? ' - ' + esc(cardOwnerText) : '')
            : 'شماره شبا پخش‌کننده تنظیم نشده است.';

        var printZoom = (inv.items || []).length > 16 ? 0.72 : (inv.items || []).length > 13 ? 0.8 : (inv.items || []).length > 10 ? 0.9 : 1;

        var html = '<!DOCTYPE html>' +
            '<html lang="fa" dir="rtl">' +
            '<head>' +
            '<meta charset="UTF-8">' +
            '<title>' + esc(title) + ' #' + esc(invNum) + '</title>' +
            '<style>' +
            '@page { size: A5 portrait; margin: 3mm; }' +
            '* { box-sizing: border-box; margin: 0; padding: 0; }' +
            'body { font-family: Tahoma, "Segoe UI", Arial, sans-serif; color: #1a1a1a; background: #fff; padding: 3px; font-size: 10.5px; line-height: 1.3; }' +
            '.invoice { width: 100%; max-width: 148mm; margin: 0 auto; border: 1.5px solid #1f3864; background: #fff; }' +
            '.invoice-header { text-align: center; padding: 4px 6px 3px; background: #f7f9fc; border-bottom: 1.5px solid #f5c518; }' +
            '.invoice-header .logo { height: 34px; max-width: 110px; object-fit: contain; }' +
            '.brand-name { font-size: 15px; font-weight: 800; color: #1f3864; letter-spacing: .5px; margin-top: 1px; }' +
            '.head-strip { display: flex; justify-content: space-between; align-items: center; gap: 6px; background: #1f3864; color: #fff; padding: 5px 8px; font-size: 11px; flex-wrap: nowrap; }' +
            '.head-strip .side { font-size: 10.5px; line-height: 1.5; white-space: nowrap; }' +
            '.head-strip .side b { font-size: 12.5px; font-weight: 800; color: #ffe27a; }' +
            '.head-strip .doc-title { background: #f5c518; color: #111; font-weight: 800; font-size: 11.5px; padding: 2px 10px; border-radius: 3px; white-space: nowrap; }' +
            '.meta { display: grid; grid-template-columns: 1fr 1fr; gap: 1px 10px; padding: 5px 8px; font-size: 10.5px; border-bottom: 1.5px solid #e6e8ee; }' +
            '.meta-item { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; padding: 1.5px 0; border-bottom: 1px dotted #e1e5ec; min-width: 0; }' +
            '.meta-item .k { color: #1f3864; font-weight: 700; white-space: nowrap; }' +
            '.meta-item .v { color: #222; text-align: left; min-width: 0; word-break: break-word; }' +
            '.table-wrap { width: 100%; overflow: hidden; }' +
            'table { width: 100%; border-collapse: collapse; }' +
            '.items th { background: #1f3864; color: #fff; padding: 3px 3px; font-size: 10px; border: 1px solid #1f3864; white-space: nowrap; }' +
            '.items td { padding: 2.5px 3px; font-size: 10px; border: 1px solid #33415e; vertical-align: middle; }' +
            '.items tbody tr:nth-child(even) td { background: #f5f7fb; }' +
            '.num, .val { white-space: nowrap; direction: ltr; unicode-bidi: isolate; text-align: left; font-variant-numeric: tabular-nums; }' +
            '.money { display: inline-flex; align-items: baseline; gap: 3px; direction: ltr; unicode-bidi: isolate; white-space: nowrap; font-variant-numeric: tabular-nums; }' +
            '.money .amt { font-weight: 600; }' +
            '.money .cur { font-size: 9px; color: #555; }' +
            '.totals { width: 62%; margin-right: auto; margin-top: 5px; border: 1px solid #33415e; }' +
            '.totals td { padding: 3px 6px; font-size: 10.5px; border: 1px solid #33415e; }' +
            '.totals .final { background: #fff3cd; font-weight: bold; font-size: 11.5px; }' +
            '.sign { display: flex; justify-content: space-between; gap: 14px; margin-top: 10px; padding: 0 10px; font-size: 10.5px; color: #333; }' +
            '.sign .box { text-align: center; width: 44%; border-top: 1.5px solid #444; padding-top: 3px; font-weight: bold; }' +
            '.terms { margin: 6px 8px 0; padding: 5px 7px; border: 1px dashed #1f3864; background: #f8fafd; font-size: 9.5px; line-height: 1.55; }' +
            '.terms .card { font-weight: 700; color: #1f3864; font-size: 10px; }' +
            '.terms .legal { color: #333; text-align: justify; margin-top: 3px; }' +
            '.terms .thanks { text-align: center; font-weight: 700; color: #1f3864; margin-top: 3px; }' +
            '.btn-print { display: block; margin: 8px auto; padding: 6px 16px; font-size: 12px; cursor: pointer; background: #1f3864; color: #fff; border: none; border-radius: 6px; }' +
            '@media print { .btn-print { display: none !important; } * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } html, body { width: auto !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; } .invoice { max-width: 100% !important; width: 100% !important; border-width: 1px; page-break-inside: auto; overflow: visible !important; } .table-wrap { overflow: visible !important; } table { width: 100% !important; max-width: 100% !important; table-layout: fixed !important; } td, th { overflow-wrap: break-word; word-break: break-word; } .num, .val, .money { white-space: nowrap !important; word-break: normal !important; overflow-wrap: normal !important; } thead { display: table-header-group; } tfoot { display: table-footer-group; } tr, .totals, .terms, .sign, .meta-item { page-break-inside: avoid; page-break-after: auto; } .items th { font-size: 9px !important; padding: 2px 2px !important; } .items td { font-size: 9px !important; padding: 2px 2px !important; } .totals td { font-size: 9.5px !important; padding: 2px 5px !important; } .terms { font-size: 9px !important; } }' +
            '</style>' +
            '</head>' +
            '<body>' +
            '<button class="btn-print" onclick="window.print()">چاپ فاکتور</button>' +
            '<div class="invoice" style="zoom:' + printZoom + '">' +
            '<div class="invoice-header">' +
            '<img src="image/sarfactor.jpg" alt="لوگو فاکتور" class="logo" onerror="this.onerror=null;var d=this.dataset;if(!d.f){d.f=1;this.src=\'image/logo.jpg\';}if(!d.s){d.s=1;this.src=\'image/log/logo.jpg\';}">' +
            '<div class="brand-name">پخش زمانی</div>' +
            '</div>' +
            '<div class="head-strip">' +
            '<div class="side" style="text-align:right;">شماره فاکتور: <b dir="ltr">#' + esc(invNum) + '</b></div>' +
            '<div class="doc-title">' + esc(title) + '</div>' +
            '<div class="side" style="text-align:left;">زمان چاپ: <b>' + esc(printTime) + '</b></div>' +
            '</div>' +
            '<div class="meta">' +
            '<div class="meta-item"><span class="k">نام مشتری:</span><span class="v">' + esc(custName) + '</span></div>' +
            '<div class="meta-item"><span class="k">شماره سفارش:</span><span class="v" dir="ltr">#' + esc(invNum) + '</span></div>' +
            '<div class="meta-item"><span class="k">تاریخ فاکتور:</span><span class="v">' + esc(date) + '</span></div>' +
            '<div class="meta-item"><span class="k">روش پرداخت:</span><span class="v">' + esc(payMethod) + '</span></div>' +
            '<div class="meta-item"><span class="k">وضعیت:</span><span class="v">' + esc(statusLabel) + '</span></div>' +
            '</div>' +
            '<table class="items">' +
            '<thead>' +
            '<tr>' +
            '<th style="width:6%;">ردیف</th>' +
            '<th>نام کالا</th>' +
            '<th style="width:12%;">نوع بسته</th>' +
            '<th style="width:10%;">تعداد</th>' +
            '<th style="width:18%;">قیمت واحد</th>' +
            '<th style="width:14%;">تخفیف</th>' +
            '<th style="width:18%;">قیمت کل</th>' +
            '</tr>' +
            '</thead>' +
            '<tbody>' + itemRows + '</tbody>' +
            '</table>' +
            '<table class="totals">' +
            '<tr><td>جمع کل اقلام:</td><td class="val">' + money(subtotal) + '</td></tr>' +
            (discount > 0 ? '<tr><td>تخفیف کل:</td><td class="val">' + money(discount) + '</td></tr>' : '') +
            (shipping > 0 ? '<tr><td>هزینه ارسال:</td><td class="val">' + money(shipping) + '</td></tr>' : '') +
            '<tr style="background:#f9f9f9;font-weight:600;"><td>مبلغ کل فاکتور:</td><td class="val">' + money(total) + '</td></tr>' +
            '<tr><td>پرداختی جدید:</td><td class="val">' + money(paid) + '</td></tr>' +
            '<tr><td style="color:#d35400;font-weight:600;">مانده بدهی این خرید:</td><td class="val" style="color:#d35400;font-weight:600;">' + money(remain) + '</td></tr>' +
            '<tr class="final"><td style="color:#c0392b;font-weight:bold;">مانده حساب کل (جمع کل بدهی ها):</td><td class="val final" style="color:#c0392b;font-weight:bold;">' + money(totalDebt) + '</td></tr>' +
            '</table>' +
            '<div class="sign">' +
            '<div class="box">امضای خریدار</div>' +
            '<div class="box">امضا و مهر فروشنده</div>' +
            '</div>' +
            '<div class="terms">' +
            '<div class="card">' + cardLine + '</div>' +
            '<div class="card">' + shebaLine + '</div>' +
            '<div class="legal">این فاکتور پس از امضاء اینجانب یا نماینده ام سند تجاری تلقی شده و اجناس این فاکتور را صحیح و سالم تحویل گرفته و متعهد به پرداخت کل مانده حساب می باشم</div>' +
            '<div class="thanks">باتشکر از شما ، پخش زمانی</div>' +
            '</div>' +
            '</div>' +
            '<script>window.onload=function(){setTimeout(function(){window.print();},300);};<\/script>' +
            '</body>' +
            '</html>';

        w.document.open();
        w.document.write(html);
        w.document.close();
    };

    DistributorPanel.prototype.printInvoice = function (title, headLines, items, footerLines) {
        var invNum = '';
        var custName = '';
        var dateStr = '';
        (headLines || []).forEach(function (l) {
            if (l.indexOf('مشتری:') !== -1) custName = l.replace('مشتری:', '').trim();
            if (l.indexOf('شماره فاکتور:') !== -1 || l.indexOf('شماره:') !== -1) invNum = l.replace(/[^0-9]/g, '');
            if (l.indexOf('تاریخ:') !== -1) dateStr = l.replace('تاریخ:', '').trim();
        });
        var total = 0;
        var paid = 0;
        var remain = 0;
        (footerLines || []).forEach(function (l) {
            if (l.indexOf('جمع کل:') !== -1) total = Number(l.replace(/[^0-9]/g, '')) || 0;
            if (l.indexOf('پرداخت شده:') !== -1) paid = Number(l.replace(/[^0-9]/g, '')) || 0;
            if (l.indexOf('مانده:') !== -1 || l.indexOf('مانده حساب:') !== -1) remain = Number(l.replace(/[^0-9]/g, '')) || 0;
        });

        this.printFormattedInvoice({
            title: title || 'فاکتور فروش',
            invoiceNumber: invNum,
            date: dateStr,
            customerName: custName,
            items: items || [],
            total: total,
            paid: paid,
            remain: remain,
            totalDebt: remain,
            card: this._cardInfo()
        });
    };

    DistributorPanel.prototype._findOrderById = function (orderId) {
        var list = this.orders || [];
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].id) === String(orderId)) return list[i];
        }
        return null;
    };

    DistributorPanel.prototype._openSaleInvoice = function (o) {
        var me = this;
        var items = (o.items || []).map(function (it) {
            var total = (it.total != null && it.total !== '') ? Number(it.total) : Number(it.price) * Number(it.quantity);
            return {
                name: it.product_name || it.name || '',
                qty: it.quantity,
                price: it.price,
                discount: it.discount || 0,
                total: isNaN(total) ? 0 : total,
                unit: it.unit === 'carton' ? 'کارتن' : 'بسته'
            };
        });

        var customerName = me._customerName(o.customer);
        var orderNum = o.tracking_code || o.invoice_number || o.order_number || o.id;
        var dateStr = faDateTime(o.created_at);
        var total = orderTotal(o);
        var paid = orderPaid(o);
        var remain = Math.max(orderRemaining(o), 0);
        var runningMap = me._runningBalanceMap();
        var totalCustDebt = runningMap[o.id] !== undefined
            ? Math.round(Number(runningMap[o.id]))
            : ((o.customer_running_balance != null && o.customer_running_balance !== '')
                ? Math.round(Number(o.customer_running_balance))
                : ((o.customer_account_balance != null && o.customer_account_balance !== '')
                    ? Math.round(Number(o.customer_account_balance))
                    : (me.custMap && me.custMap[o.customer] ? Math.round(Number(me.custMap[o.customer].account_balance || 0)) : remain)));

        var paymentLabels = {
            'ONLINE': 'آنلاین', 'CARD': 'کارت به کارت', 'CASH': 'نقدی', 'CHEQUE': 'چکی', 'CHECK': 'چکی', 'BALANCE': 'مانده حساب', 'CREDIT': 'اعتباری'
        };
        var method = paymentLabels[o.payment_method] || o.payment_method_label || o.payment_method || '—';
        var statusLabel = (ORDER_STATUS[o.status] ? ORDER_STATUS[o.status][0] : o.status) || 'تأیید شده';

        me.printFormattedInvoice({
            title: 'فاکتور فروش',
            invoiceNumber: orderNum,
            date: dateStr,
            customerName: customerName,
            paymentMethod: method,
            statusLabel: statusLabel,
            items: items,
            subtotal: o.subtotal != null ? o.subtotal : total,
            discount: o.total_discount || o.discount_amount || 0,
            shipping: o.shipping_cost || 0,
            total: total,
            paid: paid,
            remain: remain,
            totalDebt: totalCustDebt,
            card: me._cardInfo()
        });
    };

    DistributorPanel.prototype.openSaleInvoice = function (orderId) {
        var me = this;
        var o = me._findOrderById(orderId);
        if (o) {
            me._openSaleInvoice(o);
            return;
        }
        // گزارشات ممکن است شامل سفارشی باشند که در کش ۱۰۰ تای اخیر نیست؛
        // در این صورت جزئیات را مستقیماً از سرور میخوانیم.
        apiGet('/orders/' + encodeURIComponent(orderId) + '/').then(function (res) {
            if (res.success && res.data && res.data.id != null) {
                me.orders = me.orders || [];
                var idx = -1;
                for (var i = 0; i < me.orders.length; i++) {
                    if (String(me.orders[i].id) === String(res.data.id)) { idx = i; break; }
                }
                if (idx >= 0) me.orders[idx] = res.data;
                else me.orders.push(res.data);
                me._openSaleInvoice(res.data);
            } else {
                me.reportMsg('⚠️ فاکتور #' + esc(orderId) + ' یافت نشد یا در دسترس نیست.', 'error');
            }
        });
    };

    // ================================================================
    // مشتریان
    // ================================================================
    DistributorPanel.prototype.loadCustomers = function () {
        var me = this;
        apiGet('/distributors/customers/?page_size=200').then(function (res) {
            if (!res.success) {
                console.warn('customers', errMsg(res));
                return;
            }
            me.customers = res.data.results || res.data || [];
            me.custMap = {};
            me.customers.forEach(function (c) { me.custMap[c.id] = c; });
            me.renderCustomerList();
            me.renderReminderCustomerSelect();
        });
    };

    DistributorPanel.prototype.renderCustomerList = function (search) {
        var me = this;
        var list = $id('customerList');
        if (!list) return;
        var q = (search || '').trim();

        var filtered = me.customers.filter(function (c) {
            if (!q) return true;
            var name = (c.full_name || c.company_name || c.username || '');
            var phone = c.phone || '';
            var nat = c.national_id || '';
            return name.indexOf(q) !== -1 || phone.indexOf(q) !== -1 || nat.indexOf(q) !== -1;
        });

        if (!filtered.length) {
            list.innerHTML = '<div class="customer-card"><div class="customer-info"><div class="name" style="opacity:0.6;">مشتری‌ای یافت نشد.</div></div></div>';
            return;
        }

        list.innerHTML = filtered.map(function (c) {
            var name = c.full_name || c.company_name || c.username || ('مشتری #' + c.id);
            var details =
                (c.phone ? '<span><i class="fas fa-phone"></i> ' + esc(c.phone) + '</span>' : '') +
                (c.email ? '<span><i class="fas fa-envelope"></i> ' + esc(c.email) + '</span>' : '') +
                '<span><i class="fas fa-shopping-cart"></i> ' + faNum(c.order_count != null ? c.order_count : 0) + ' سفارش</span>' +
                '<span><i class="fas fa-credit-card"></i> ' + toman(c.account_balance) + '</span>' +
                (c.address ? '<span><i class="fas fa-home"></i> ' + esc(c.address) + '</span>' : '');
            var badge = Number(c.account_balance) > 0
                ? '<span class="tag vip">بدهکار</span>'
                : '<span class="tag loyal">تسویه</span>';
            return '<div class="customer-card" data-customer="' + c.id + '">' +
                '<div class="customer-info"><div class="name">' + esc(name) + '</div>' +
                '<div class="detail">' + details + '</div></div>' +
                '<div class="customer-badges">' + badge + '</div>' +
                '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                '<button class="btn-primary btn-sm view-customer" data-id="' + c.id + '">پروفایل</button>' +
                '<button class="btn-secondary btn-sm msg-customer" data-id="' + c.id + '">پیام</button>' +
                '<button class="btn-secondary btn-sm view-customer-debt" data-id="' + c.id + '">بدهی</button>' +
                '<button class="btn-secondary btn-sm set-customer-price" data-id="' + c.id + '">ثبت قیمت دستی</button>' +
                '</div></div>';
        }).join('');
    };

    DistributorPanel.prototype.saveCustomerPrices = function (customerId, map, done) {
        var me = this;
        var keys = Object.keys(map || {});
        if (!customerId || !keys.length) {
            if (done) done(true, 0);
            return;
        }
        // ذخیره همزمان همه قیمت‌ها در یک درخواست (سرور همزمان در حساب مشتری سینک می‌کند)
        var prices = keys.map(function (pid) {
            return {
                product: Number(pid),
                price: Number((map[pid] || {}).price) || 0
            };
        }).filter(function (it) { return it.product > 0 && it.price > 0; });
        if (!prices.length) {
            if (done) done(true, 0);
            return;
        }
        apiPost('/pricing/customer-prices/bulk/', {
            customer: customerId,
            prices: prices
        }).then(function (res) {
            if (res.success) {
                var n = 0;
                if (res.data) n = (Number(res.data.created) || 0) + (Number(res.data.updated) || 0);
                if (done) done(true, n || prices.length);
                return;
            }
            // fallback: تک‌تک (برای سازگاری با سرور قدیمی)
            var chain = Promise.resolve();
            var saved = 0;
            keys.forEach(function (pid) {
                chain = chain.then(function () {
                    return apiPost('/pricing/customer-prices/', {
                        customer: customerId,
                        product: Number(pid),
                        price: Number((map[pid] || {}).price) || 0
                    }).then(function (r) {
                        if (r.success) saved++;
                        return r;
                    });
                });
            });
            chain.then(function () {
                if (done) done(true, saved);
            });
        });
    };

    DistributorPanel.prototype.submitNewCustomer = function () {
        var me = this;
        var name = ($id('newCustomerName').value || '').trim();
        var username = ($id('newCustomerUsername').value || '').trim();
        var pass = $id('newCustomerPassword').value || '';
        var phone = ($id('newCustomerPhone').value || '').trim();
        var nationalId = ($id('newCustomerNationalId') ? $id('newCustomerNationalId').value : '').trim();
        var address = ($id('newCustomerAddress').value || '').trim();
        var shopName = ($id('newCustomerShopName') ? $id('newCustomerShopName').value : '').trim();
        var province = ($id('newCustomerProvince') ? $id('newCustomerProvince').value : '').trim();
        var city = ($id('newCustomerCity') ? $id('newCustomerCity').value : '').trim();
        var postalCode = ($id('newCustomerPostalCode') ? $id('newCustomerPostalCode').value : '').trim();
        var tagSel = $id('newCustomerTag');
        var tag = tagSel ? tagSel.value : 'normal';

        var mb = $id('addCustomerMsg');
        var showErr = function (m) {
            if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox(m, false)); }
        };
        if (!name) return showErr('نام کامل را وارد کنید.');
        if (!username) return showErr('نام کاربری را وارد کنید.');
        if (pass.length < 8) return showErr('رمز عبور باید حداقل ۸ کاراکتر باشد.');
        if (!phone) return showErr('شماره تماس را وارد کنید.');

        // جمع‌آوری قیمت‌های اختصاصی و تخفیف‌ها از جدول فرم
        var priceList = {};
        var discountList = {};
        var grid = $id('productListGrid');
        if (grid) {
            grid.querySelectorAll('.product-item-row').forEach(function (row) {
                var pInp = row.querySelector('.product-price-input');
                var dToggle = row.querySelector('.product-discount-toggle');
                var dInp = row.querySelector('.product-discount-input');
                var pName = (pInp ? pInp.getAttribute('data-product') : '') || '';
                var pVal = pInp && pInp.value ? (window.AmountInput ? window.AmountInput.parse(pInp.value) : Number(String(pInp.value).replace(/[^0-9]/g,''))) : null;
                if (pName && pVal && pVal > 0) {
                    priceList[pName] = pVal;
                }
                if (pName && dToggle && dToggle.checked && dInp && dInp.value) {
                    var dVal = (window.AmountInput ? window.AmountInput.parse(dInp.value) : Number(String(dInp.value||'').replace(/[^0-9]/g,'')));
                    if (dVal && dVal > 0) {
                        discountList[pName] = dVal;
                    }
                }
            });
        }

        apiPost('/distributors/customers/', {
            username: username,
            password: pass,
            first_name: name,
            company_name: name,
            phone: phone,
            national_id: nationalId,
            address: address,
            shop_name: shopName,
            state: province,
            city: city,
            postal_code: postalCode,
            tag: tag,
            price_list: priceList,
            discount_list: discountList
        }).then(function (res) {
            if (!res.success) {
                if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox(errMsg(res), false)); }
                return;
            }
            var cust = res.data;
            $id('addCustomerForm').style.display = 'none';
            // پاکسازی فیلدهای فرم
            $id('newCustomerName').value = '';
            $id('newCustomerUsername').value = '';
            $id('newCustomerPassword').value = '';
            $id('newCustomerPhone').value = '';
            if ($id('newCustomerNationalId')) $id('newCustomerNationalId').value = '';
            $id('newCustomerAddress').value = '';
            if ($id('newCustomerShopName')) $id('newCustomerShopName').value = '';
            if ($id('newCustomerProvince')) $id('newCustomerProvince').value = '';
            if ($id('newCustomerCity')) $id('newCustomerCity').value = '';
            if ($id('newCustomerPostalCode')) $id('newCustomerPostalCode').value = '';
            if (grid) {
                grid.querySelectorAll('.product-price-input').forEach(function (inp) { inp.value = ''; });
                grid.querySelectorAll('.product-discount-input').forEach(function (inp) { inp.value = ''; inp.disabled = true; });
                grid.querySelectorAll('.product-discount-toggle').forEach(function (chk) { chk.checked = false; });
            }
            if (mb) {
                mb.innerHTML = '';
                var nPrices = Object.keys(priceList).length;
                var note = 'مشتری «' + esc(name) + '» با موفقیت ایجاد شد.';
                if (nPrices) note += ' (' + faNum(nPrices) + ' قیمت اختصاصی برای او ثبت و فعال شد.)';
                mb.appendChild(msgBox(note, true));
            }
            me.loadCustomers();
        });
    };

    DistributorPanel.prototype._resetCustomerUIPrices = function () {
        this.pendingCustomerPrices = {};
        this.rebuildCustomerPriceList();
    };

    DistributorPanel.prototype.rebuildCustomerPriceList = function () {
        var me = this;
        var box = $id('customerPriceGrid');
        if (!box) return;
        if (!this.productsLoaded) {
            box.innerHTML = '<div style="opacity:0.6;font-size:12px;padding:8px;">O_O� O-OU, O"OO�U_O�OO�UO U.O-O�U^U,OO�...</div>';
            return;
        }
        var priceProducts = this.products.filter(function (p) {
            var code = (p.code || '').toString().toUpperCase();
            if (code.startsWith('ZB-') || code.startsWith('HAM-') || code.startsWith('STK-') || code.startsWith('RST-')) return true;
            return false;
        });
        if (!priceProducts.length) {
            priceProducts = this.products;
        }
        if (!priceProducts.length) {
            box.innerHTML = '<div style="opacity:0.6;font-size:12px;padding:8px;">محصولی وجود ندارد.</div>';
            return;
        }
        var map = this.pendingCustomerPrices || {};
        box.innerHTML = priceProducts.map(function (p) {
            var cur = map[p.id];
            var val = cur ? cur.price : '';
            var base = Number(p.base_price) || 0;
            return '<div class="price-grid-row' + (val !== '' ? ' filled' : '') + '" data-id="' + p.id + '">' +
                '<span class="price-grid-name">' + esc(p.name) + (base ? ' <small>(U_OUOU�: ' + faNum(base) + ')</small>' : '') + '</span>' +
                '<input type="text" class="price-grid-input" data-id="' + p.id + '" value="' + val + '" placeholder="U,UOU.O� O_O3O�UO (O�U^U.OU+)"  inputmode="numeric"  autocomplete="off"  dir="ltr"  data-amount-input="1" />' +
                '</div>';
        }).join('');
    };

    DistributorPanel.prototype.openCustomerProfile = function (id) {
        var me = this;
        var c = this.custMap[id];
        if (!c) return;

        var box = $id('customerProfileBox');
        var content = $id('customerProfileContent');
        if (!box || !content) return;

        var tagMap = { normal: 'عادی', vip: 'VIP', loyal: 'وفادار', wholesale: 'عمده‌فروش' };
        var bal = Number(c.account_balance) || 0;
        var row = function (label, value, valClass) {
            return '<tr><td style="width:160px;color:var(--text-gray);font-size:13px;">' + label + '</td>' +
                '<td class="' + (valClass || '') + '" style="color:var(--text-light);font-size:13px;font-weight:500;">' + value + '</td></tr>';
        };
        var info =
            '<div class="table-wrap"><table class="data-table" style="min-width:480px;">' +
            '<thead><tr><th colspan="2" style="text-align:right;">👤 پروفایل مشتری — ' + esc(c.full_name || c.company_name || c.username || '—') + '</th></tr></thead><tbody>' +
            row('نام کامل', esc(c.full_name || '—')) +
            row('نام شرکت', esc(c.company_name || '—')) +
            row('نام مغازه', esc(c.shop_name || '—')) +
            row('کد مشتری', esc(c.customer_code || '—')) +
            row('شماره تماس', esc(c.phone || '—')) +
            row('کد ملی', esc(c.national_id || '—')) +
            row('ایمیل', esc(c.email || '—')) +
            row('شهر', esc(c.city || '—')) +
            row('آدرس', esc(c.address || '—')) +
            row('کد پستی', esc(c.postal_code || '—')) +
            row('برچسب', '<span class="status-badge answered">' + esc(tagMap[c.tag] || 'عادی') + '</span>') +
            row('وضعیت', c.is_active === false ? '<span class="status-badge waiting">غیرفعال</span>' : '<span class="status-badge paid">فعال</span>') +
            row('مانده حساب', bal > 0 ? '<span style="color:#e74c3c;font-weight:700;">' + toman(bal) + '</span>' : toman(0)) +
            row('تعداد سفارش', faNum(c.order_count != null ? c.order_count : 0)) +
            row('مجموع خرید', toman(c.total_purchased != null ? c.total_purchased : 0)) +
            row('عضویت از', faDate(c.created_at)) +
            '</tbody></table></div>';

        content.innerHTML = info;
        this.activeCustomerId = id;
        this.renderLedger(id);
        this.renderCustomerChecks(id);

        box.style.display = 'block';
        box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    DistributorPanel.prototype.renderLedger = function (id) {
        var me = this;
        var c = this.custMap[id];
        var balEl = $id('ledgerBalanceDisplay');
        if (balEl && c) balEl.textContent = toman(c.account_balance || 0);

        var invBody = $id('ledgerInvoicesBody');
        var prfBody = $id('ledgerProfitBody');
        if (invBody) {
            var runningMap = this._runningBalanceMap();
            var orders = this.orders.filter(function (o) { return o.customer === id && !isVoidOrder(o); });
            if (!orders.length) {
                invBody.innerHTML = '<tr><td colspan="7" style="opacity:0.6;">فاکتوری ثبت نشده است.</td></tr>';
            } else {
                invBody.innerHTML = orders.map(function (o) {
                    var running = runningMap[o.id] !== undefined ? runningMap[o.id] : orderRemaining(o);
                    return '<tr><td>' + esc('#' + (o.order_number || o.id)) + '</td><td>' + faDate(o.created_at) + '</td>' +
                        '<td>' + toman(o.total_price) + '</td><td>' + toman(o.paid_amount) + '</td>' +
                        '<td>' + toman(orderRemaining(o)) + '</td>' +
                        '<td style="font-weight:700;color:' + (running > 0 ? '#e74c3c' : 'inherit') + ';">' + toman(running) + '</td>' +
                        '<td>' + statusBadge(o.status, ORDER_STATUS) + '</td></tr>';
                }).join('');
            }
        }
        if (prfBody) {
            var txns = this.transactions.filter(function (t) {
                return t.customer === id && (t.transaction_type === 'PAYMENT' || t.transaction_type === 'ORDER_DEBT');
            });
            if (!txns.length) {
                prfBody.innerHTML = '<tr><td colspan="5" style="opacity:0.6;">تراکنشی ثبت نشده است.</td></tr>';
            } else {
                prfBody.innerHTML = txns.map(function (t) {
                    var isDebt = t.transaction_type === 'ORDER_DEBT';
                    return '<tr><td>#' + t.id + '</td><td>' + faDateTime(t.created_at) + '</td>' +
                        '<td>' + (isDebt ? toman(t.amount) : '۰ تومان') + '</td>' +
                        '<td>' + (isDebt ? '۰ تومان' : toman(t.amount)) + '</td>' +
                        '<td class="tx-amount ' + (isDebt ? 'minus' : 'plus') + '">' + (isDebt ? toman(t.amount) : toman(t.amount)) + '</td></tr>';
                }).join('');
            }
        }
    };

    DistributorPanel.prototype.renderLedgerIfOpen = function () {
        if (this.activeCustomerId) this.renderLedger(this.activeCustomerId);
    };

    DistributorPanel.prototype.renderCustomerChecks = function (id) {
        var me = this;
        var body = $id('checksReceivedBody');
        if (body) {
            var list = this.checks.filter(function (c) { return c.customer === id; });
            if (!list.length) {
                body.innerHTML = '<tr><td colspan="6" style="opacity:0.6;">چکی برای این مشتری ثبت نشده است.</td></tr>';
            } else {
                body.innerHTML = list.map(function (c, i) {
                    return '<tr><td>' + faNum(i + 1) + '</td><td>' + esc(c.check_number) + '</td><td>' + toman(c.amount) + '</td>' +
                        '<td>' + faDate(c.issue_date) + '</td><td>' + faDate(c.due_date) + '</td>' +
                        '<td>' + statusBadge(c.status, CHECK_STATUS) + '</td></tr>';
                }).join('');
            }
        }
        var paidBody = $id('checksPaidBody');
        if (paidBody) {
            var paid = this.checks.filter(function (c) { return c.customer === id && c.status === 'PAID'; });
            if (!paid.length) {
                paidBody.innerHTML = '<tr><td colspan="6" style="opacity:0.6;">چک پرداخت‌شده‌ای ثبت نشده است.</td></tr>';
            } else {
                paidBody.innerHTML = paid.map(function (c, i) {
                    return '<tr><td>' + faNum(i + 1) + '</td><td>' + esc(c.check_number) + '</td><td>' + toman(c.amount) + '</td>' +
                        '<td>' + faDate(c.issue_date) + '</td><td>' + esc(c.company_name || me._customerName(c.customer)) + '</td>' +
                        '<td>' + statusBadge('PAID', CHECK_STATUS) + '</td></tr>';
                }).join('');
            }
        }
    };

    DistributorPanel.prototype.openCustomerDebt = function (id) {
        var me = this;
        var c = this.custMap[id];
        var box = $id('debtModal');
        var content = $id('debtContent');
        if (!box || !content || !c) return;

        var runningMap = this._runningBalanceMap();
        var bal = Number(c.account_balance) || 0;
        (this.orders || []).forEach(function (o) {
            if (o.customer === id && runningMap[o.id] !== undefined && runningMap[o.id] > bal) bal = runningMap[o.id];
        });
        var html = '<div class="table-wrap"><table class="data-table" style="min-width:640px;">' +
            '<thead><tr><th colspan="8" style="text-align:right;">💳 بدهی <strong>' + esc(c.full_name || c.company_name || c.username) + '</strong> — مانده کل: ' +
            '<span style="color:#e74c3c;font-weight:700;">' + toman(bal) + '</span></th></tr></thead><tbody>';

        if (bal <= 0) {
            html += '<tr><td colspan="8" style="text-align:center;padding:20px;color:var(--text-gray);">این مشتری مانده بدهی ندارد. 🙂</td></tr>';
            content.innerHTML = html + '</tbody></table></div>';
            box.style.display = 'flex';
            return;
        }

        var overdueInvoices = this.orders.filter(function (o) {
            return o.customer === id && !isVoidOrder(o) && orderRemaining(o) > 0;
        });

        if (!overdueInvoices.length) {
            html += '<tr><td colspan="8" style="text-align:center;padding:20px;color:var(--text-gray);">فاکتور معوقی یافت نشد؛ مانده از تراکنش‌های دیگر است.</td></tr>';
        } else {
            html += '<tr style="background:rgba(212,160,23,0.06);"><td style="font-weight:700;">#</td><td style="font-weight:700;">شماره فاکتور</td><td style="font-weight:700;">تاریخ</td><td style="font-weight:700;">مبلغ کل</td><td style="font-weight:700;">پرداخت شده</td><td style="font-weight:700;">مانده</td><td style="font-weight:700;">جمع کل بدهی</td><td style="font-weight:700;">وضعیت</td></tr>';
            html += overdueInvoices.map(function (o, i) {
                var total = orderTotal(o);
                var rem = orderRemaining(o);
                var paid = Math.max(total - rem, 0);
                var running = runningMap[o.id] !== undefined ? runningMap[o.id] : rem;
                var invNo = '#' + (o.id);
                return '<tr><td>' + faNum(i + 1) + '</td><td><span dir="ltr" style="color:var(--mustard-yellow);font-weight:600;">' + esc(invNo) + '</span></td>' +
                    '<td>' + faDateTime(o.created_at) + '</td>' +
                    '<td>' + toman(total) + '</td><td class="tx-amount plus">' + toman(paid) + '</td>' +
                    '<td class="tx-amount minus">' + toman(rem) + '</td>' +
                    '<td class="tx-amount minus" style="font-weight:700;">' + toman(running) + '</td>' +
                    '<td>' + statusBadge(o.status, ORDER_STATUS) + '</td></tr>';
            }).join('');
        }
        content.innerHTML = html + '</tbody></table></div>';
        box.style.display = 'flex';
    };

    // ================================================================
    // تیکت‌ها
    // ================================================================
    DistributorPanel.prototype.loadTickets = function () {
        var me = this;
        apiGet('/tickets/?page_size=500').then(function (res) {
            if (!res.success) {
                console.warn('tickets', errMsg(res));
                return;
            }
            me.tickets = res.data.results || res.data || [];
            me.renderTickets();
            var openCount = me.tickets.filter(function (t) {
                return t.status === 'OPEN' || t.status === 'ANSWERED';
            }).length;
            var badge = $id('ticketBadge');
            if (badge) badge.textContent = String(openCount);
        });
    };

    DistributorPanel.prototype.renderTickets = function (typeFilter, statusFilter, searchName) {
        var me = this;
        var list = $id('ticketList');
        if (!list) return;

        var fType = typeFilter || 'all';
        var fStatus = statusFilter || 'all';
        var fName = (searchName || '').trim();

        var filtered = me.tickets.filter(function (t) {
            var isCustomer = t.user_role === 'CUSTOMER';
            var isSecretary = t.user_role === 'SECRETARY' || t.user_role === 'ADMIN';
            var isOwner = !isCustomer && !isSecretary;
            var typeKey = isCustomer ? 'customer' : (isSecretary ? 'secretary' : 'owner');
            var stKey = t.status === 'ANSWERED' ? 'answered' : 'unanswered';
            // جستجو بر اساس نام مشتری/فرستنده/گیرنده
            var names = [
                String(t.user_name || ''),
                String(t.sender_name || t.created_by_name || ''),
                String(t.sender_label || ''),
                String(t.recipient_name || ''),
                String(t.recipient_label || '')
            ];
            var okType = fType === 'all' || typeKey === fType;
            var okSt = fStatus === 'all' || stKey === fStatus;
            var okName = !fName || names.some(function (n) { return n.indexOf(fName) !== -1; });
            return okType && okSt && okName;
        });

        if (!filtered.length) {
            list.innerHTML = '<div style="opacity:0.6;padding:20px 0;">تیکتی یافت نشد.</div>';
            return;
        }

        var slotClass = function (t) {
            var role = t.sender_role || t.created_by_role || t.user_role;
            if (role === 'CUSTOMER') return 'from-customer';
            if (role === 'SECRETARY' || role === 'ADMIN') return 'from-secretary';
            return 'from-owner';
        };

        // برچسب کامل تیکت: مشخص می کند از طرف کیست و به کیست
        me._ticketPartyLabel = function (t) {
            if (t.direction_label) return t.direction_label;
            var roleName = { CUSTOMER: 'مشتری', DISTRIBUTOR: 'پخش کننده', SECRETARY: 'منشی', ADMIN: 'مدیر' };
            var senderRole = t.sender_role || t.created_by_role || t.user_role;
            var senderName = t.sender_name || t.created_by_name || t.user_name || '';
            var sender = t.sender_label || ((roleName[senderRole] || 'پخش کننده') + ': ' + senderName);
            var recipient = t.recipient_label || '';
            return recipient ? ('از ' + sender + ' به ' + recipient) : ('از طرف: ' + sender);
        };

        list.innerHTML = filtered.map(function (t) {
            var isAnswered = t.status === 'ANSWERED';
            var isOpen = t.status === 'OPEN';
            var stLabel = TICKET_STATUS[t.status] || t.status;
            var stClass = isAnswered ? 'answered' : (isOpen ? 'pending' : 'closed');
            var badge = t.status === 'CLOSED'
                ? '<span class="status-badge paid">' + stLabel + '</span>'
                : '<span class="status-badge ' + stClass + '">' + stLabel + '</span>';

            var actions = '';
            if (t.status !== 'CLOSED') {
                actions += '<button class="btn-primary btn-sm answer-ticket" data-id="' + t.id + '">پاسخ</button>';
                actions += '<button class="btn-secondary btn-sm close-ticket" data-id="' + t.id + '">بستن</button>';
            }

            return '<div class="ticket-item ' + slotClass(t) + (isAnswered ? ' answered' : ' unanswered') + '" data-ticket="' + t.id + '">' +
                '<div class="ticket-info">' +
                '<div class="ticket-title"><i class="fas fa-tag"></i> ' + esc(t.title) + ' — ' + esc(t.sender_label || me._ticketPartyLabel(t)) + '</div>' +
                '<div class="ticket-meta">' +
                '<span><i class="fas fa-user"></i> ' + esc(me._ticketPartyLabel(t)) + '</span>' +
                '<span><i class="fas fa-clock"></i> ' + faDateTime(t.created_at) + '</span>' +
                badge + '</div></div>' +
                '<div class="ticket-actions"><button class="btn-secondary btn-sm view-ticket" data-id="' + t.id + '">مشاهده</button>' +
                actions + '</div></div>';
        }).join('');
    };

    DistributorPanel.prototype.openTicket = function (id) {
        var me = this;
        var t = null;
        for (var i = 0; i < me.tickets.length; i++) {
            if (me.tickets[i].id === id) { t = me.tickets[i]; break; }
        }
        if (!t) return;

        var box = $id('ticketDetail');
        var title = $id('detailTitle');
        var msgs = $id('detailMessages');
        if (!box || !title || !msgs) return;

        title.innerHTML = esc(t.title) +
            (t.sender_label
                ? '<span style="display:block;font-size:12px;font-weight:400;color:var(--mustard-yellow);margin-top:4px;">از طرف: ' + esc(t.sender_label) + '</span>'
                : '') +
            (t.direction_label
                ? '<span style="display:block;font-size:11px;font-weight:400;color:var(--text-gray);margin-top:2px;">' + esc(t.direction_label) + '</span>'
                : '');
        this.activeTicketId = id;

        var messages = (t.messages || []).slice();
        // پیام اولیه اگر در messages نبود
        if (!messages.length && t.message) {
            messages = [{ sender_name: t.user_name, sender_label: t.sender_label, text: t.message, created_at: t.created_at, sender: 'CUSTOMER' }];
        }

        msgs.innerHTML = messages.map(function (m) {
            var staff = m.sender === 'STAFF';
            var cust = (!staff && m.sender !== 'GUEST');
            return '<div class="ticket-msg ' + (staff ? 'admin' : 'customer') + '">' +
                '<div class="ticket-msg-meta"><strong>' + esc(m.sender_label || m.sender_name || '') + '</strong> − ' + faDateTime(m.created_at) + '</div>' +
                '<div class="msg-text">' + esc(m.text) + '</div>' +
                ((m.attachments && m.attachments.length)
                    ? '<div>' + m.attachments.map(function (a) {
                        return '<a href="' + esc(a.url) + '" target="_blank" style="color:var(--mustard-yellow);font-size:12px;">📎 ' + esc(a.name) + '</a>';
                    }).join(' ') + '</div>'
                    : '') +
                '</div>';
        }).join('') || '<div style="opacity:0.6;">پیامی ثبت نشده است.</div>';

        box.style.display = 'block';
        box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    DistributorPanel.prototype.openTicketReplyModal = function () {
        var el = $id('ticketReplyModal');
        if (el) el.style.display = 'flex';
        $id('replyModalText').value = '';
        var m = $id('modalReplyMsg');
        if (m) m.textContent = '';
    };

    DistributorPanel.prototype.sendTicketReply = function () {
        var me = this;
        if (!this.activeTicketId) return;
        var text = ($id('replyModalText').value || '').trim();
        var filesInput = $id('replyAttachmentsInput');
        var files = filesInput && filesInput.files ? Array.from(filesInput.files) : [];
        if (!text && !files.length) {
            var m = $id('modalReplyMsg');
            if (m) m.textContent = 'متن پاسخ یا فایل پیوست را وارد کنید.';
            return;
        }
        var formData = new FormData();
        if (text) formData.append('reply_message', text);
        files.forEach(function (file) {
            formData.append('attachments', file, file.name);
        });
        $id('sendReplyModalBtn').disabled = true;
        apiUpload('/tickets/' + me.activeTicketId + '/reply/', formData).then(function (res) {
            $id('sendReplyModalBtn').disabled = false;
            var m = $id('modalReplyMsg');
            if (!res.success) {
                if (m) { m.style.color = '#e74c3c'; m.textContent = errMsg(res); }
                return;
            }
            var el = $id('ticketReplyModal');
            if (el) el.style.display = 'none';
            if (filesInput) filesInput.value = '';
            me.loadTickets();
            me.openTicket(me.activeTicketId);
            // بستن مودال و نمایش پیام تایید
            var list = $id('ticketList');
            if (list) {
                var note = document.createElement('div');
                note.style.cssText = 'margin-top:10px;padding:10px 14px;border-radius:10px;font-size:13px;background:rgba(46,204,113,0.15);border:1px solid rgba(46,204,113,0.3);color:#fff;';
                note.textContent = 'پاسخ شما ارسال شد و تیکت دوباره در صف پاسخ شرکت قرار گرفت.';
                list.parentNode.insertBefore(note, list);
                setTimeout(function () { if (note.parentNode) note.parentNode.removeChild(note); }, 4000);
            }
        });
    };

    DistributorPanel.prototype.closeTicket = function (id) {
        var me = this;
        apiPost('/tickets/' + id + '/close/').then(function (res) {
            if (!res.success) {
                console.warn('close ticket', errMsg(res));
                return;
            }
            me.loadTickets();
        });
    };

    // ---------------- انتخاب گیرنده تیکت ----------------
    DistributorPanel.prototype.resetTicketRecipientPicker = function () {
        var search = $id('ticketCustomerSearch');
        var results = $id('ticketCustomerResults');
        var hidden = $id('ticketRecipientId');
        if (search) search.value = '';
        if (hidden) hidden.value = '';
        var files = $id('ticketAttachmentsInput');
        if (files) files.value = '';
        if (results) { results.style.display = 'none'; results.innerHTML = ''; }
    };

    DistributorPanel.prototype.renderTicketCustomerResults = function (query) {
        var me = this;
        var box = $id('ticketCustomerResults');
        if (!box) return;
        var q = (query || '').trim();
        box.style.display = 'block';
        box.innerHTML = '<div style="padding:10px 14px;color:var(--text-gray);font-size:13px;"><i class="fas fa-spinner fa-spin"></i> در حال جستجو در دیتابیس...</div>';

        apiGet('/distributors/customers/?search=' + encodeURIComponent(q)).then(function (res) {
            var customers = (res && res.success) ? (res.data.results || res.data || []) : (me.customers || []);
            if (!customers.length) {
                box.innerHTML = '<div style="padding:10px 14px;color:var(--text-gray);font-size:13px;">مشتری‌ای یافت نشد.</div>';
                return;
            }
            box.innerHTML = customers.slice(0, 30).map(function (c) {
                var name = c.company_name || c.full_name || c.username || ('مشتری #' + c.id);
                return '<div class="ticket-customer-option" data-id="' + c.id + '" data-name="' + esc(name) + '"' +
                    ' style="padding:9px 14px;cursor:pointer;border-bottom:1px solid rgba(255,255,255,0.05);font-size:13px;">' +
                    '<i class="fas fa-user" style="color:var(--mustard-yellow);margin-left:8px;"></i>' + esc(name) +
                    (c.phone ? ' <span dir="ltr" style="color:var(--text-gray);font-size:12px;">' + esc(c.phone) + '</span>' : '') +
                    '</div>';
            }).join('');

            box.querySelectorAll('.ticket-customer-option').forEach(function (opt) {
                opt.addEventListener('click', function () {
                    var hidden = $id('ticketRecipientId');
                    var search = $id('ticketCustomerSearch');
                    if (hidden) hidden.value = opt.getAttribute('data-id');
                    if (search) search.value = opt.getAttribute('data-name');
                    box.style.display = 'none';
                });
            });
        });
    };

    DistributorPanel.prototype.submitNewTicket = function () {
        var me = this;
        var title = ($id('ticketSubjectInput').value || '').trim();
        var message = ($id('ticketMessageInput').value || '').trim();
        var type = ($id('ticketRecipientType') || {}).value || 'secretary';
        var recipientId = type === 'customer' ? ($id('ticketRecipientId').value || '') : '';
        var mb = $id('ticketFormMsg');

        if (!title) { mb.innerHTML = ''; mb.appendChild(msgBox('موضوع را وارد کنید.', false)); return; }
        if (!message) { mb.innerHTML = ''; mb.appendChild(msgBox('متن تیکت را وارد کنید.', false)); return; }
        if (type === 'customer' && !recipientId) {
            mb.innerHTML = '';
            mb.appendChild(msgBox('مشتری گیرنده را از جستجو انتخاب کنید.', false));
            return;
        }

        var formData = new FormData();
        formData.append('title', title);
        formData.append('message', message);
        if (type === 'customer' && recipientId) {
            formData.append('customer_id', recipientId);
        } else {
            formData.append('target_role', 'secretary');
        }
        var filesInput = $id('ticketAttachmentsInput');
        var files = filesInput && filesInput.files ? Array.from(filesInput.files) : [];
        files.forEach(function (file) {
            formData.append('attachments', file, file.name);
        });

        apiUpload('/tickets/', formData).then(function (res) {
            if (!res.success) {
                mb.innerHTML = '';
                mb.appendChild(msgBox(errMsg(res), false));
                return;
            }
            $id('ticketForm').style.display = 'none';
            me.resetTicketRecipientPicker();
            mb.innerHTML = '';
            mb.appendChild(msgBox('تیکت شما با موفقیت ثبت شد و به دست مسئول مربوطه خواهد رسید.', true));
            me.loadTickets();
        });
    };

    // ================================================================
    // چک‌ها
    // ================================================================
    DistributorPanel.prototype.loadChecks = function () {
        var me = this;
        apiGet('/finance/checks/?page_size=100').then(function (res) {
            if (!res.success) {
                console.warn('checks', errMsg(res));
                return;
            }
            me.checks = res.data.results || res.data || [];
            me.renderChecks();
        });
    };

    DistributorPanel.prototype.renderChecks = function () {
        var me = this;
        var body = $id('checksTableBody');
        if (!body) return;

        var q = (this.checksQuery || '').trim();
        var list = this.checks.filter(function (c) {
            if (!q) return true;
            var nm = c.customer_name || (c.customer_info && c.customer_info.full_name) || c.company_name || '';
            var ph = c.customer_phone || '';
            var cn = c.check_number || '';
            return String(nm).indexOf(q) !== -1 || String(ph).indexOf(q) !== -1 || String(cn).indexOf(q) !== -1;
        });

        var countEl = $id('checksMsg');
        if (countEl) {
            countEl.innerHTML = q
                ? '<span style="color:var(--text-gray);font-size:12px;">🔍 ' + faNum(list.length) + ' نتیجه یافت شد.</span>'
                : '';
        }

        if (!list.length) {
            body.innerHTML = '<tr><td colspan="13" style="text-align:center;padding:20px;color:var(--text-gray);">چکی ثبت نشده است.</td></tr>';
            var pg = $id('checksPagination');
            if (pg) pg.innerHTML = '';
            return;
        }

        var per = this.checksPageSize;
        var total = list.length;
        var totalPages = Math.max(1, Math.ceil(total / per));
        if (this.checksPage > totalPages) this.checksPage = totalPages;
        if (this.checksPage < 1) this.checksPage = 1;
        var start = (this.checksPage - 1) * per;
        var pageData = list.slice(start, start + per);

        body.innerHTML = pageData.map(function (c, i) {
            var files = '—';
            if (c.image) {
                var src = /^https?:\/\//.test(c.image) ? c.image : (window.location.origin + c.image);
                files = '<a href="' + src + '" target="_blank" title="مشاهده فایل" style="color:var(--mustard-yellow);font-size:18px;text-decoration:none;">📎</a>';
            }
            return '<tr><td>' + faNum(start + i + 1) + '</td>' +
                '<td>' + esc(c.customer_name || me._customerName(c.customer) || '—') + '</td>' +
                '<td>' + esc(c.customer_phone || '—') + '</td>' +
                '<td>' + esc(c.customer_national_id || '—') + '</td>' +
                '<td>' + esc(c.check_number || '—') + '</td>' +
                '<td>' + esc(c.bank_name || '—') + '</td>' +
                '<td>' + toman(c.amount) + '</td>' +
                '<td>' + faDate(c.issue_date) + '</td>' +
                '<td>' + faDate(c.due_date) + '</td>' +
                '<td>' + files + '</td>' +
                '<td>' + statusBadge(c.status, CHECK_STATUS) + '</td>' +
                '<td>' + esc(c.registered_by_label || '—') + '</td>' +
                '<td>' + (c.status !== 'PAID' ? '<button class="btn-primary btn-sm cash-check" data-id="' + c.id + '" style="margin-left:4px;"><i class="fas fa-money-bill-wave"></i> نقد شد</button>' : '') +
                '<button class="btn-secondary btn-sm print-check" data-id="' + c.id + '">چاپ</button></td></tr>';
        }).join('');

        this.renderChecksPagination(totalPages);
    };

    DistributorPanel.prototype.renderChecksPagination = function (totalPages) {
        var me = this;
        var container = $id('checksPagination');
        if (!container) return;
        var cur = this.checksPage;
        var html = '<button class="prev-btn" ' + (cur === 1 ? 'disabled' : '') + ' data-page="' + (cur - 1) + '">قبلی</button>';
        for (var i = 1; i <= totalPages; i++) {
            html += '<button class="' + (i === cur ? 'active' : '') + '" data-page="' + i + '">' + faNum(i) + '</button>';
        }
        html += '<button class="next-btn" ' + (cur === totalPages ? 'disabled' : '') + ' data-page="' + (cur + 1) + '">بعدی</button>';
        container.innerHTML = html;
        container.querySelectorAll('button[data-page]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var page = Number(this.getAttribute('data-page'));
                if (page >= 1 && page <= totalPages && page !== cur) {
                    me.checksPage = page;
                    me.renderChecks();
                }
            });
        });
    };

    DistributorPanel.prototype.submitCheck = function () {
        var me = this;
        var name = ($id('checkName').value || '').trim();
        var phone = ($id('checkPhone').value || '').trim();
        var nationalId = ($id('checkNationalId').value || '').trim();
        var amountRaw = ($id('checkAmount').value || '').trim();
        var amount = (window.AmountInput ? String(window.AmountInput.parse(amountRaw || '')) : String(amountRaw || '').replace(/[^0-9]/g, '')).trim();
        var receiveDate = $id('checkReceiveDate').value;
        var dueDate = $id('checkDueDate').value;

        var mb = $id('addCheckMsg');
        var showErr = function (m) {
            if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox(m, false)); }
        };
        if (!name) return showErr('لطفاً نام و نام خانوادگی صاحب چک را وارد کنید.');
        if (!phone) return showErr('لطفاً شماره تماس را وارد کنید.');
        if (!amount) return showErr('لطفاً مبلغ چک را وارد کنید.');
        if (!receiveDate) return showErr('لطفاً تاریخ دریافت چک را وارد کنید.');
        if (!dueDate) return showErr('لطفاً تاریخ سررسید چک را وارد کنید.');

        var existing = null;
        for (var i = 0; i < me.customers.length; i++) {
            if (me.customers[i].phone === phone) { existing = me.customers[i]; break; }
        }

        var afterCustomer = function (custId) {
            if (!custId) return showErr('خطا در ایجاد مشتری جدید');
            var fileInput = $id('checkFile');
            var imageFile = null;
            if (fileInput && fileInput.files && fileInput.files.length > 0) {
                imageFile = fileInput.files[0];
                if (!/^image\//.test(imageFile.type || '')) {
                    return showErr('فقط فایل تصویری (JPG / PNG / و...) مجاز است');
                }
            }
            var fd = new FormData();
            fd.append('customer', custId);
            fd.append('check_number', 'CHK-' + Date.now());
            fd.append('bank_name', 'بانک ملی');
            fd.append('amount', parseInt(amount, 10) || 0);
            fd.append('issue_date', receiveDate);
            fd.append('due_date', dueDate);
            if (imageFile) fd.append('image', imageFile);

            apiUpload('/finance/checks/', fd).then(function (res) {
                if (!res.success) {
                    if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox(errMsg(res), false)); }
                    return;
                }
                if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox('چک با موفقیت ثبت شد.', true)); }
                var form = $id('addCheckForm');
                if (form) form.classList.remove('active');
                var toggleBtn = $id('showAddCheckBtn');
                if (toggleBtn) toggleBtn.innerHTML = '<i class="fas fa-plus"></i> افزودن چک جدید';
                var fi = $id('checkFile');
                if (fi) fi.value = '';
                var preview = $id('checkFileList');
                if (preview) preview.innerHTML = '';
                var si = $id('checkSearchInput');
                if (si) si.value = '';
                me.checksQuery = '';
                me.checksPage = 1;
                me.loadChecks();
            });
        };

        if (existing) {
            afterCustomer(existing.id);
            return;
        }

        apiPost('/distributors/customers/', {
            username: 'cust_' + String(phone).replace(/[^A-Za-z0-9]/g, '') + '_' + Math.floor(Math.random() * 100000),
            password: 'Cust@' + (Date.now() % 1000000),
            first_name: name,
            company_name: name,
            phone: phone,
            national_id: nationalId
        }).then(function (res) {
            if (!res.success) {
                var again = null;
                for (var j = 0; j < me.customers.length; j++) {
                    if (me.customers[j].phone === phone) { again = me.customers[j]; break; }
                }
                if (again) { afterCustomer(again.id); return; }
                if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox(errMsg(res), false)); }
                return;
            }
            me.customers.push(res.data);
            me.custMap[res.data.id] = res.data;
            afterCustomer(res.data.id);
        });
    };

    DistributorPanel.prototype.printCheck = function (id) {
        var me = this;
        var c = null;
        for (var i = 0; i < (me.checks || []).length; i++) {
            if (String(me.checks[i].id) === String(id)) { c = me.checks[i]; break; }
        }
        if (!c) {
            console.warn('چک یافت نشد:', id);
            return;
        }
        var head = ['شماره چک: ' + c.check_number, 'بانک: ' + (c.bank_name || '—'), 'مشتری: ' + (c.customer_name || '')];
        var items = [{ name: 'مبلغ چک', qty: 1, price: c.amount, total: c.amount }];
        var foot = ['تاریخ دریافت: ' + faDate(c.issue_date), 'تاریخ سررسید: ' + faDate(c.due_date), 'وضعیت: ' + (CHECK_STATUS[c.status] ? CHECK_STATUS[c.status][0] : c.status)];
        me.printInvoice('چک مشتری', head, items, foot);
    };

    // ================================================================
    // مانده حساب
    // ================================================================
    DistributorPanel.prototype.loadTransactions = function () {
        var me = this;
        apiGet('/finance/transactions/?page_size=200').then(function (res) {
            if (!res.success) {
                console.warn('transactions', errMsg(res));
                return;
            }
            me.transactions = res.data.results || res.data || [];
            me.renderBalance();
            me.renderLedgerIfOpen();
        });
    };

    DistributorPanel.prototype._runningBalanceForCustomer = function (custId) {
        var me = this;
        var map = {};
        var txns = this.transactions.filter(function (t) { return t.customer === custId; });
        txns.sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
        var run = 0;
        txns.forEach(function (t) {
            if (t.transaction_type === 'ORDER_DEBT') run += Number(t.amount) || 0;
            else if (t.transaction_type === 'PAYMENT' || t.transaction_type === 'RETURN') run -= Number(t.amount) || 0;
            else if (t.transaction_type === 'ADJUSTMENT') run += Number(t.amount) || 0;
            map[t.id] = run;
        });
        return map;
    };

    /** مانده تجمعی فاکتورها برای هر مشتری، از اولین خرید تا آخرین خرید */
    DistributorPanel.prototype._runningBalanceMap = function () {
        var map = {};
        var byCustomer = {};
        (Array.isArray(this.orders) ? this.orders : []).forEach(function (o) {
            var key = o.customer != null ? o.customer : (o.customer_name || 'unknown');
            (byCustomer[key] || (byCustomer[key] = [])).push(o);
        });
        Object.keys(byCustomer).forEach(function (key) {
            byCustomer[key].sort(function (a, b) {
                var da = new Date(a.created_at || 0).getTime();
                var db = new Date(b.created_at || 0).getTime();
                return (da - db) || (Number(a.id || 0) - Number(b.id || 0));
            });
            var run = 0;
            byCustomer[key].forEach(function (o) {
                if (!isVoidOrder(o) && o.finance_reversed !== true) {
                    run += Math.max(orderRemaining(o), 0);
                }
                map[o.id] = run;
            });
        });
        return map;
    };

    DistributorPanel.prototype._debtToCompanyFromPurchases = function () {
        if (!Array.isArray(this.purchases)) return null;
        var total = 0;
        this.purchases.forEach(function (p) {
            if (!p || (p.status !== 'PENDING' && p.status !== 'CONFIRMED')) return;
            var remain = p.remaining_amount != null
                ? Math.max(Number(p.remaining_amount) || 0, 0)
                : Math.max((Number(p.total_amount) || 0) - (Number(p.paid_amount) || 0), 0);
            total += remain;
        });
        return total;
    };

    DistributorPanel.prototype.renderBalance = function (search, fromDate, toDate) {
        var me = this;

        var custBalEl = $id('customerDebtToDistributor');
        if (custBalEl && this.dashboard) custBalEl.textContent = toman(this.dashboard.debtor_balance);
        var computedDebt = this._debtToCompanyFromPurchases();
        this._setCompanyDebtDisplay(computedDebt != null
            ? computedDebt
            : (this.dashboard ? this.dashboard.debt_to_company : 0));

        var q = (search || '').trim().toLowerCase();
        var qClean = q.replace(/^#/, '').trim();
        var qEn = q.replace(/[۰-۹]/g, function (d) { return String.fromCharCode(d.charCodeAt(0) - 1728); })
                   .replace(/[٠-٩]/g, function (d) { return String.fromCharCode(d.charCodeAt(0) - 1584); })
                   .replace(/^#/, '').trim();

        // --- تراکنش‌های مشتریان ---
        var cBody = $id('customerBalanceBody');
        var cPag = $id('customerBalancePagination');
        if (cBody) {
            var runningByTxn = {};
            var byCust = {};
            this.transactions.forEach(function (t) {
                if (t.customer != null) {
                    (byCust[t.customer] = byCust[t.customer] || []).push(t);
                }
            });
            Object.keys(byCust).forEach(function (cid) {
                Object.assign(runningByTxn, me._runningBalanceForCustomer(Number(cid)) || {});
            });

            var list = this.transactions.filter(function (t) {
                if (t.customer == null) return false;
                var okSearch = true;
                if (q) {
                    var c = me.custMap[t.customer] || {};
                    var custName = me._customerName(t.customer).toLowerCase();
                    var companyName = (c.company_name || '').toLowerCase();
                    var shopName = (c.shop_name || '').toLowerCase();
                    var phone = (c.phone || '').toLowerCase();
                    var natId = (c.national_id || '').toLowerCase();
                    var custCode = (c.customer_code || '').toLowerCase();
                    var ordId = String(t.order_id || '');
                    var desc = (t.description || '').toLowerCase();

                    okSearch = (custName.indexOf(q) !== -1) ||
                               (companyName.indexOf(q) !== -1) ||
                               (shopName.indexOf(q) !== -1) ||
                               (phone.indexOf(q) !== -1) ||
                               (natId.indexOf(q) !== -1) ||
                               (custCode.indexOf(q) !== -1) ||
                               (ordId && (ordId.indexOf(qClean) !== -1 || ordId.indexOf(qEn) !== -1)) ||
                               (desc.indexOf(q) !== -1);
                }
                var okDate = true;
                var tDate = t.created_at ? t.created_at.substring(0, 10) : '';
                if (fromDate && tDate) {
                    if (tDate < fromDate) okDate = false;
                }
                if (toDate && tDate && okDate) {
                    if (tDate > toDate) okDate = false;
                }
                return okSearch && okDate;
            });

            // نوار خلاصه بدهکاران: اسم مشتریان بدهکار + تعداد + جمع مانده
            var sumBox = $id('customerBalanceSummary');
            if (sumBox) {
                var balByCust = {};
                list.forEach(function (t) {
                    var isDebt = t.transaction_type === 'ORDER_DEBT' || t.transaction_type === 'ADJUSTMENT';
                    var run = runningByTxn[t.id] != null ? runningByTxn[t.id]
                        : ((isDebt ? Number(t.amount) || 0 : 0) - (!isDebt ? Number(t.amount) || 0 : 0));
                    balByCust[t.customer] = run;
                });
                var debtorIds = Object.keys(balByCust).filter(function (cid) { return Number(balByCust[cid]) > 0; });
                var totalDebt = debtorIds.reduce(function (s, cid) { return s + Number(balByCust[cid] || 0); }, 0);
                if (!list.length) {
                    sumBox.innerHTML = '';
                } else if (!debtorIds.length) {
                    sumBox.innerHTML = '<div style="background:rgba(46,204,113,0.08);border:1px solid rgba(46,204,113,0.3);border-radius:10px;padding:10px 14px;font-size:13px;color:#2ecc71;">✅ بدهکاری در این بازه یافت نشد — همه تسویه هستند.</div>';
                } else {
                    var names = debtorIds.slice(0, 20).map(function (cid) { return esc(me._customerName(Number(cid))); });
                    var more = debtorIds.length > 20 ? ' و ' + faNum(debtorIds.length - 20) + ' نفر دیگر' : '';
                    sumBox.innerHTML = '<div style="background:rgba(231,76,60,0.06);border:1px solid rgba(231,76,60,0.25);border-radius:10px;padding:10px 14px;font-size:13px;line-height:2;">'
                        + '<span style="color:var(--text-gray);">مشتریان بدهکار (' + faNum(debtorIds.length) + ' نفر): </span>'
                        + '<span style="color:var(--text-light);font-weight:600;">' + names.join('، ') + more + '</span>'
                        + ' <span style="color:var(--text-gray);">• جمع مانده بدهی: </span>'
                        + '<span style="color:#e74c3c;font-weight:700;">' + toman(totalDebt) + '</span></div>';
                }
            }

            if (!list.length) {
                cBody.innerHTML = '<tr><td colspan="10" style="opacity:0.6;">تراکنشی یافت نشد.</td></tr>';
                if (cPag) cPag.innerHTML = '';
            } else {
                var perC = 10;
                var totalPagesC = Math.max(1, Math.ceil(list.length / perC));
                if (me.customerBalancePage > totalPagesC) me.customerBalancePage = totalPagesC;
                if (me.customerBalancePage < 1) me.customerBalancePage = 1;
                var curC = me.customerBalancePage;
                var startC = (curC - 1) * perC;
                var pageList = list.slice(startC, startC + perC);

                cBody.innerHTML = pageList.map(function (t, idx) {
                    var i = startC + idx;
                    var isDebt = t.transaction_type === 'ORDER_DEBT' || t.transaction_type === 'ADJUSTMENT';
                    var debt = isDebt ? Number(t.amount) || 0 : 0;
                    var credit = (!isDebt) ? Number(t.amount) || 0 : 0;
                    var run = runningByTxn[t.id] != null ? runningByTxn[t.id] : (debt - credit);
                    var printBtn = t.order_id
                        ? '<button class="btn-secondary btn-sm print-sale-invoice" data-id="' + t.order_id + '">چاپ</button>'
                        : '<span style="opacity:0.4;">—</span>';
                    return '<tr><td>' + faNum(i + 1) + '</td>' +
                        '<td>' + faDateTime(t.created_at) + '</td>' +
                        '<td>' + esc(me._customerName(t.customer)) + '</td>' +
                        '<td>#' + esc(t.order_id || '—') + '</td>' +
                        '<td>' + esc(t.description || '—') + '</td>' +
                        '<td class="tx-amount minus">' + (debt ? toman(debt) : '۰ تومان') + '</td>' +
                        '<td class="tx-amount plus">' + (credit ? toman(credit) : '۰ تومان') + '</td>' +
                        '<td>' + toman(run) + '</td>' +
                        '<td>' + (run > 0 ? '<span class="status-badge partial">بدهکار</span>' : '<span class="status-badge paid">تسویه</span>') + '</td>' +
                        '<td>' + printBtn + '</td></tr>';
                }).join('');

                if (cPag) {
                    if (totalPagesC <= 1) {
                        cPag.innerHTML = '';
                    } else {
                        var phtmlC = '<button class="prev-btn" ' + (curC === 1 ? 'disabled' : '') + ' data-page="' + (curC - 1) + '">قبلی</button>';
                        for (var pc = 1; pc <= totalPagesC; pc++) {
                            phtmlC += '<button class="' + (pc === curC ? 'active' : '') + '" data-page="' + pc + '">' + faNum(pc) + '</button>';
                        }
                        phtmlC += '<button class="next-btn" ' + (curC === totalPagesC ? 'disabled' : '') + ' data-page="' + (curC + 1) + '">بعدی</button>';
                        cPag.innerHTML = phtmlC;
                        cPag.querySelectorAll('button[data-page]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                var page = Number(this.getAttribute('data-page'));
                                if (page >= 1 && page <= totalPagesC && page !== curC) {
                                    me.customerBalancePage = page;
                                    me.renderBalance(search, fromDate, toDate);
                                }
                            });
                        });
                    }
                }
            }
        }

        // --- تراکنش‌های شرکت (خریدها از دید شرکت) ---
        var coBody = $id('companyBalanceBody');
        var coPag = $id('companyBalancePagination');
        if (coBody) {
            var rawList2 = this.purchases.slice().reverse(); // قدیمی‌تر اول
            var list2 = rawList2.filter(function (p) {
                var pIdStr = String(p.id || '');
                var trackStr = String(p.tracking_code || '').toLowerCase();
                var okSearch = true;
                if (q) {
                    var itemsTxt = (p.items || []).map(function (it) { return it.product_name; }).join(' ').toLowerCase();
                    okSearch = (pIdStr.indexOf(qClean) !== -1 || pIdStr.indexOf(qEn) !== -1) ||
                               (trackStr.indexOf(qClean) !== -1 || trackStr.indexOf(qEn) !== -1) ||
                               (itemsTxt.indexOf(q) !== -1);
                }
                var okDate = true;
                var pDate = p.created_at ? p.created_at.substring(0, 10) : '';
                if (fromDate && pDate) {
                    if (pDate < fromDate) okDate = false;
                }
                if (toDate && pDate && okDate) {
                    if (pDate > toDate) okDate = false;
                }
                return okSearch && okDate;
            });

            if (!list2.length) {
                coBody.innerHTML = '<tr><td colspan="9" style="opacity:0.6;">خریدی از شرکت ثبت نشده است.</td></tr>';
                if (coPag) coPag.innerHTML = '';
            } else {
                var perCo = 10;
                var totalPagesCo = Math.max(1, Math.ceil(list2.length / perCo));
                if (me.companyBalancePage > totalPagesCo) me.companyBalancePage = totalPagesCo;
                if (me.companyBalancePage < 1) me.companyBalancePage = 1;
                var curCo = me.companyBalancePage;
                var startCo = (curCo - 1) * perCo;
                var pageList2 = list2.slice(startCo, startCo + perCo);

                // مانده واقعی هر فاکتور: پرداخت کارت به کارت تاییدشده نباید بدهی نشان دهد.
                var purchaseRemain = function (p) {
                    if (p.remaining_amount != null) return Math.max(Number(p.remaining_amount) || 0, 0);
                    return Math.max((Number(p.total_amount) || 0) - (Number(p.paid_amount) || 0), 0);
                };

                var run2 = 0;
                for (var rIdx = 0; rIdx < startCo; rIdx++) {
                    var rp = list2[rIdx];
                    if (rp.status === 'PENDING' || rp.status === 'CONFIRMED') {
                        run2 += purchaseRemain(rp);
                    }
                }

                coBody.innerHTML = pageList2.map(function (p, idx) {
                    var i = startCo + idx;
                    var counted = p.status === 'PENDING' || p.status === 'CONFIRMED';
                    var remain = purchaseRemain(p);
                    var paidAmount = Math.max(Number(p.paid_amount) || 0, 0);
                    var settleText = 'در انتظار پرداخت';
                    var settleClass = 'unpaid';
                    if (p.status === 'REJECTED' || p.status === 'CANCELLED') {
                        settleText = 'رد / لغو شده';
                        settleClass = 'canceled';
                    } else if (remain <= 0) {
                        settleText = 'تسویه شده';
                        settleClass = 'paid';
                    } else if (paidAmount > 0) {
                        settleText = 'تسویه جزئی';
                        settleClass = 'partial';
                    }
                    if (counted) run2 += remain;
                    return '<tr><td>' + faNum(i + 1) + '</td>' +
                        '<td>' + faDateTime(p.created_at) + '</td>' +
                        '<td>Zamani Burger</td>' +
                        '<td>#' + esc(p.id) + '</td>' +
                        '<td>' + esc((p.items || [])[0] ? (p.items[0].product_name + (p.items.length > 1 ? ' و ' + (p.items.length - 1) + ' قلم دیگر' : '')) : '—') + '</td>' +
                        '<td class="tx-amount minus">' + toman(remain) + '</td>' +
                        '<td>' + toman(run2) + '</td>' +
                        '<td class="tx-status"><span class="status-badge ' + settleClass + '">' + settleText + '</span></td>' +
                        '<td class="tx-print"><button type="button" class="btn-secondary btn-sm print-purchase-invoice" data-id="' + p.id + '" title="چاپ فاکتور خرید"><i class="fas fa-print"></i> چاپ فاکتور</button></td></tr>';
                }).join('');

                if (coPag) {
                    if (totalPagesCo <= 1) {
                        coPag.innerHTML = '';
                    } else {
                        var phtmlCo = '<button class="prev-btn" ' + (curCo === 1 ? 'disabled' : '') + ' data-page="' + (curCo - 1) + '">قبلی</button>';
                        for (var pco = 1; pco <= totalPagesCo; pco++) {
                            phtmlCo += '<button class="' + (pco === curCo ? 'active' : '') + '" data-page="' + pco + '">' + faNum(pco) + '</button>';
                        }
                        phtmlCo += '<button class="next-btn" ' + (curCo === totalPagesCo ? 'disabled' : '') + ' data-page="' + (curCo + 1) + '">بعدی</button>';
                        coPag.innerHTML = phtmlCo;
                        coPag.querySelectorAll('button[data-page]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                var page = Number(this.getAttribute('data-page'));
                                if (page >= 1 && page <= totalPagesCo && page !== curCo) {
                                    me.companyBalancePage = page;
                                    me.renderBalance(search, fromDate, toDate);
                                }
                            });
                        });
                    }
                }
            }
        }
    };

    // ================================================================
    // تخفیف‌ها
    // ================================================================
    DistributorPanel.prototype.renderPriceProductMeta = function () {
        // متای قیمت محصولات (سلکت‌های قیمت دستی مشتری)
        this._renderPriceSelect();
    };

    function syncDiscountAllField() {
        var cb = $id('discountAllProducts');
        var sel = $id('discountProduct');
        if (!cb || !sel) return;
        var wrap = cb.parentNode;
        if (wrap && wrap.classList) wrap.classList.toggle('is-active', cb.checked);
        if (cb.checked) {
            sel.value = '__ALL__';
            sel.disabled = true;
        } else {
            sel.disabled = false;
            if (sel.value === '__ALL__') sel.value = '';
        }
    }

    function resetDiscountAllField() {
        var cb = $id('discountAllProducts');
        if (cb) cb.checked = false;
        syncDiscountAllField();
    }

    DistributorPanel.prototype.renderDiscountProductSelect = function () {
        var el = $id('discountProduct');
        if (!el) return;
        el.innerHTML = '<option value="">انتخاب محصول...</option>' +
            '<option value="__ALL__">همه محصولات</option>' +
            this.products.map(function (p) {
                return '<option value="' + esc(p.name) + '">' + esc(p.name) + '</option>';
            }).join('');
    };

    DistributorPanel.prototype.loadDiscounts = function () {
        var me = this;
        apiGet('/products/discounts/?page_size=100').then(function (res) {
            if (!res.success) {
                console.warn('discounts', errMsg(res));
                return;
            }
            me.discounts = res.data.results || res.data || [];
            me.renderDiscounts();
        });
    };

    DistributorPanel.prototype.renderDiscounts = function () {
        var me = this;
        var body = $id('discountsTableBody');
        var countEl = $id('discountCount');
        if (!body) return;

        if (!this.discounts.length) {
            body.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-gray);padding:30px;">' +
                '<i class="fas fa-tags" style="font-size:30px;display:block;margin-bottom:10px;opacity:0.5;"></i>' +
                'هنوز هیچ تخفیفی ثبت نشده است.</td></tr>';
            var pg0 = $id('discountPagination');
            if (pg0) pg0.innerHTML = '';
            if (countEl) countEl.textContent = '۰ مورد';
            return;
        }

        var today = new Date();
        today.setHours(0, 0, 0, 0);
        var per = this.discountsPageSize;
        var total = this.discounts.length;
        var totalPages = Math.max(1, Math.ceil(total / per));
        if (this.discountsPage > totalPages) this.discountsPage = totalPages;
        if (this.discountsPage < 1) this.discountsPage = 1;
        var start = (this.discountsPage - 1) * per;
        var pageData = this.discounts.slice(start, start + per);
        if (countEl) countEl.textContent = faNum(total) + ' مورد';

        body.innerHTML = pageData.map(function (d, i) {
            var s = d.start_date ? parseLocalDate(d.start_date) : null;
            var e = d.end_date ? parseLocalDate(d.end_date) : null;
            var statusClass = 'active';
            var statusText = 'فعال';
            if (e && e < today) { statusClass = 'expired'; statusText = 'منقضی'; }
            else if (s && s > today) { statusClass = 'upcoming'; statusText = 'در انتظار شروع'; }
            if (d.is_active === false) { statusClass = 'expired'; statusText = 'غیرفعال'; }
            return '<tr><td>' + faNum(start + i + 1) + '</td>' +
                '<td><strong style="color:var(--text-light);">' + esc(d.product_name || 'همه محصولات') + '</strong></td>' +
                '<td><span class="discount-percent-cell">' + faNum(d.percent) + '٪</span></td>' +
                '<td><span class="discount-code-cell">' + esc(d.code) + '</span></td>' +
                '<td>' + faDate(d.start_date) + '</td>' +
                '<td>' + faDate(d.end_date) + '</td>' +
                '<td><span class="discount-badge ' + statusClass + '">' + statusText + '</span></td>' +
                '<td><button class="btn-danger btn-sm delete-discount" data-id="' + d.id + '" title="حذف"><i class="fas fa-trash"></i></button></td></tr>';
        }).join('');

        this.renderDiscountPagination(totalPages);
    };

    DistributorPanel.prototype.renderDiscountPagination = function (totalPages) {
        var me = this;
        var container = $id('discountPagination');
        if (!container) return;
        var cur = this.discountsPage;
        var html = '<button class="prev-btn" ' + (cur === 1 ? 'disabled' : '') + ' data-page="' + (cur - 1) + '">قبلی</button>';
        for (var i = 1; i <= totalPages; i++) {
            html += '<button class="' + (i === cur ? 'active' : '') + '" data-page="' + i + '">' + faNum(i) + '</button>';
        }
        html += '<button class="next-btn" ' + (cur === totalPages ? 'disabled' : '') + ' data-page="' + (cur + 1) + '">بعدی</button>';
        container.innerHTML = html;
        container.querySelectorAll('button[data-page]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var page = Number(this.getAttribute('data-page'));
                if (page >= 1 && page <= totalPages && page !== cur) {
                    me.discountsPage = page;
                    me.renderDiscounts();
                }
            });
        });
    };

    DistributorPanel.prototype.resetDiscountCustomerPicker = function () {
        var search = $id('discountCustomerSearch');
        var results = $id('discountCustomerResults');
        var hidden = $id('discountCustomerId');
        var hiddenNat = $id('discountCustomerNationalId');
        var hiddenName = $id('discountCustomerName');
        if (search) search.value = '';
        if (hidden) hidden.value = '';
        if (hiddenNat) hiddenNat.value = '';
        if (hiddenName) hiddenName.value = '';
        if (results) { results.style.display = 'none'; results.innerHTML = ''; }
        var scopeSel = $id('discountScopeType');
        if (scopeSel) scopeSel.value = 'ALL';
        var grp = $id('discountProductGroup');
        if (grp) grp.style.display = 'none';
    };

    DistributorPanel.prototype.renderDiscountCustomerResults = function (query) {
        var me = this;
        var box = $id('discountCustomerResults');
        if (!box) return;
        var q = (query || '').trim();
        box.style.display = 'block';
        box.innerHTML = '<div style="padding:10px 14px;color:var(--text-gray);font-size:13px;"><i class="fas fa-spinner fa-spin"></i> در حال جستجو در مشتریان...</div>';

        apiGet('/distributors/customers/?search=' + encodeURIComponent(q)).then(function (res) {
            var customers = (res && res.success) ? (res.data.results || res.data || []) : (me.customers || []);
            if (!customers.length) {
                box.innerHTML = '<div style="padding:10px 14px;color:var(--text-gray);font-size:13px;">مشتری‌ای یافت نشد.</div>';
                return;
            }
            box.innerHTML = customers.slice(0, 30).map(function (c) {
                var name = c.company_name || c.full_name || c.username || ('مشتری #' + c.id);
                var nat = c.national_id || '';
                var ph = c.phone || '';
                return '<div class="discount-customer-option" data-id="' + c.id + '" data-nat="' + esc(nat) + '" data-name="' + esc(name) + '"' +
                    ' style="padding:9px 14px;cursor:pointer;border-bottom:1px solid rgba(255,255,255,0.05);font-size:13px;">' +
                    '<i class="fas fa-user" style="color:var(--mustard-yellow);margin-left:8px;"></i>' + esc(name) +
                    (nat ? ' <span style="color:var(--text-gray);font-size:12px;margin-right:6px;">(کد ملی: ' + esc(nat) + ')</span>' : '') +
                    (ph ? ' <span dir="ltr" style="color:var(--text-gray);font-size:12px;margin-right:6px;">' + esc(ph) + '</span>' : '') +
                    '</div>';
            }).join('');

            box.querySelectorAll('.discount-customer-option').forEach(function (opt) {
                opt.addEventListener('click', function () {
                    var hidden = $id('discountCustomerId');
                    var hiddenNat = $id('discountCustomerNationalId');
                    var hiddenName = $id('discountCustomerName');
                    var search = $id('discountCustomerSearch');
                    if (hidden) hidden.value = opt.getAttribute('data-id');
                    if (hiddenNat) hiddenNat.value = opt.getAttribute('data-nat');
                    if (hiddenName) hiddenName.value = opt.getAttribute('data-name');
                    var disp = opt.getAttribute('data-name');
                    var n = opt.getAttribute('data-nat');
                    if (n) disp += ' (' + n + ')';
                    if (search) search.value = disp;
                    box.style.display = 'none';
                });
            });
        });
    };

    DistributorPanel.prototype.submitDiscount = function () {
        var me = this;
        var scopeSel = $id('discountScopeType');
        var scopeType = scopeSel ? scopeSel.value : 'ALL';
        var prodSel = $id('discountProduct');
        var productRaw = scopeType === 'PRODUCT' ? (prodSel ? prodSel.value : '') : 'همه محصولات';
        var product = scopeType === 'PRODUCT' ? productRaw : 'همه محصولات';
        var percent = Number($id('discountPercent').value) || 0;
        var startDate = $id('discountStartDate').value;
        var endDate = $id('discountEndDate').value;
        var code = ($id('discountCode').value || '').trim().toUpperCase();
        var custId = $id('discountCustomerId') ? $id('discountCustomerId').value : '';
        var custNatId = $id('discountCustomerNationalId') ? $id('discountCustomerNationalId').value : '';
        var custName = $id('discountCustomerName') ? $id('discountCustomerName').value : '';

        var mb = $id('discountFormMsg');
        var showErr = function (m) {
            if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox(m, false)); }
        };
        if (!custId) return showErr('لطفاً مشتری مورد نظر را انتخاب کنید.');
        if (scopeType === 'PRODUCT' && (!productRaw || productRaw === '__ALL__')) return showErr('لطفاً محصول مورد نظر را انتخاب کنید.');
        if (percent < 1 || percent > 100) return showErr('درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.');
        if (!startDate) return showErr('لطفاً تاریخ شروع را وارد کنید.');
        if (!endDate) return showErr('لطفاً تاریخ انقضا را وارد کنید.');
        if (new Date(startDate) > new Date(endDate)) return showErr('تاریخ شروع نمی‌تواند بعد از تاریخ انقضا باشد.');
        if (!code) return showErr('لطفاً کد تخفیف را وارد کنید.');
        for (var k = 0; k < me.discounts.length; k++) {
            if (me.discounts[k].code === code) return showErr('این کد تخفیف قبلاً استفاده شده است.');
        }

        apiPost('/products/discounts/', {
            customer: custId ? Number(custId) : null,
            customer_national_id: custNatId,
            customer_name: custName,
            discount_type: scopeType,
            product_name: product,
            percent: percent,
            start_date: startDate,
            end_date: endDate,
            code: code
        }).then(function (res) {
            if (!res.success) {
                if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox(errMsg(res), false)); }
                return;
            }
            if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox('کد تخفیف با موفقیت اعمال شد.', true)); }
            me.discountsPage = 1;
            me.loadDiscounts();
            me.resetDiscountCustomerPicker();
            var form = $id('discountForm');
            if (form) form.style.display = 'none';
            var tb = $id('showAddDiscountBtn');
            if (tb) tb.innerHTML = '<i class="fas fa-plus"></i> تخفیف جدید';
        });
    };

    DistributorPanel.prototype.deleteDiscount = function (id) {
        var me = this;
        apiDelete('/products/discounts/' + id + '/').then(function (res) {
            if (!res.success) {
                console.warn('delete discount', errMsg(res));
                return;
            }
            me.loadDiscounts();
        });
    };

    // ================================================================
    // تنظیمات پروفایل
    // ================================================================
    DistributorPanel.prototype._distributorProfile = function () {
        var d = this.distributor || {};
        var me = this.me || {};
        return {
            full_name: d.full_name || ((me.first_name ? me.first_name + ' ' + (me.last_name || '') : '') || me.username || ''),
            email: d.email != null ? d.email : (me.email || ''),
            phone: d.phone || me.phone || '',
            city: d.city || '',
            address: d.address || '',
            card_number: d.card_number || '',
            card_holder_name: d.card_holder_name || '',
            card_bank_name: d.card_bank_name || '',
            sheba_number: d.sheba_number || ''
        };
    };

    DistributorPanel.prototype._cardInfo = function () {
        var p = this._distributorProfile();
        return {
            card_number: p.card_number || '',
            card_holder_name: p.card_holder_name || p.full_name || '',
            card_bank_name: p.card_bank_name || '',
            sheba_number: p.sheba_number || ''
        };
    };

    DistributorPanel.prototype.renderSettings = function () {
        var me = this;
        var p = this._distributorProfile();
        var username = (this.me && this.me.username) || '';
        var el;
        el = $id('profileName'); if (el) el.textContent = p.full_name || '—';
        el = $id('profileEmail'); if (el) el.textContent = p.email || '—';
        el = $id('profilePhone'); if (el) el.textContent = p.phone || '—';
        el = $id('profileCity'); if (el) el.textContent = p.city || '—';
        el = $id('profileAddress'); if (el) el.textContent = p.address || '—';
        el = $id('profileUsernameCard'); if (el) el.textContent = username || '—';
        el = $id('profileFullName'); if (el) el.textContent = p.full_name || '—';
        el = $id('profileUsername'); if (el) el.textContent = username ? '@' + username : '@—';
        el = $id('profileCityLine'); if (el) el.textContent = [p.city, p.phone].filter(function (x) { return x; }).join(' • ') || '—';
        el = $id('profileAvatar');
        if (el) {
            var nm = p.full_name || username || '؟';
            el.textContent = nm.trim().charAt(0);
        }

        el = $id('editName'); if (el) el.value = p.full_name;
        el = $id('editUsername'); if (el) el.value = username;
        el = $id('editEmail'); if (el) el.value = p.email || '';
        el = $id('editPhone'); if (el) el.value = p.phone || '';
        el = $id('editCity'); if (el) el.value = p.city || '';

        var addr = $id('editAddress');
        if (addr) addr.value = p.address || '';

        el = $id('profileCardNumber'); if (el) el.textContent = p.card_number ? toFaDigits(p.card_number) : '—';
        el = $id('profileCardHolder'); if (el) el.textContent = p.card_holder_name || '—';
        el = $id('profileCardBank'); if (el) el.textContent = p.card_bank_name || '—';
        el = $id('profileShebaNumber'); if (el) el.textContent = p.sheba_number ? toFaDigits(p.sheba_number) : '—';

        el = $id('editCardNumber'); if (el) el.value = p.card_number || '';
        el = $id('editCardHolder'); if (el) el.value = p.card_holder_name || '';
        el = $id('editCardBank'); if (el) el.value = p.card_bank_name || '';
        el = $id('editShebaNumber'); if (el) el.value = p.sheba_number || '';
    };

    DistributorPanel.prototype.saveProfile = function () {
        var me = this;
        var fullName = ($id('editName').value || '').trim();
        var username = ($id('editUsername').value || '').trim();
        var email = ($id('editEmail').value || '').trim();
        var phone = ($id('editPhone').value || '').trim();
        var city = ($id('editCity').value || '').trim();
        var addr = $id('editAddress') ? ($id('editAddress').value || '').trim() : '';

        var ml = $id('profileModalResult');
        if (ml) { ml.textContent = ''; ml.style.color = '#e74c3c'; }
        if (!username) {
            if (ml) ml.textContent = 'نام کاربری نمی‌تواند خالی باشد.';
            return;
        }

        var parts = fullName.split(' ');
        var first = parts.shift() || '';
        var last = parts.join(' ');

        var ml = $id('profileModalResult');
        if (ml) ml.textContent = '';

        var done = 0;
        var totalReq = (this.distributor && this.distributor.id) ? 2 : 1;
        var lastErr = '';
        var allOk = true;

        var userDone = function (res) {
            done++;
            if (res.success && me.me) {
                me.me = Object.assign({}, me.me, res.data);
                localStorage.setItem('zamaniCurrentUser', JSON.stringify(res.data));
            } else if (!res.success) {
                allOk = false;
                lastErr = errMsg(res);
            }
            if (done >= totalReq) finalize(allOk);
        };

        var distDone = function (res) {
            done++;
            if (res.success) me.loadDashboard();
            else { allOk = false; if (!lastErr) lastErr = errMsg(res); }
            if (done >= totalReq) finalize(allOk);
        };

        var finalize = function (ok) {
            var el = $id('profileModal');
            if (ok && el) el.style.display = 'none';
            var sm = $id('settingsMsg');
            if (sm) {
                sm.innerHTML = '';
                sm.appendChild(msgBox(ok ? 'پروفایل با موفقیت به‌روزرسانی شد.' : ('خطا در ذخیره پروفایل. ' + lastErr), ok));
            }
            if (ok) me.renderSettings();
        };

        apiPatch('/accounts/me/', { first_name: first, last_name: last, username: username, email: email, phone: phone }).then(userDone);

        if (this.distributor && this.distributor.id) {
            apiPatch('/distributors/' + this.distributor.id + '/', {
                full_name: fullName,
                phone: phone,
                city: city,
                address: addr
            }).then(distDone);
        }
    };

    DistributorPanel.prototype.savePaymentCard = function () {
        var me = this;
        if (!this.distributor || !this.distributor.id) {
            var noMl = $id('cardModalResult');
            if (noMl) noMl.textContent = 'اطلاعات پخش‌کننده بارگذاری نشده است.';
            return;
        }

        var payload = {
            card_number: (($id('editCardNumber') || {}).value || '').trim(),
            card_holder_name: (($id('editCardHolder') || {}).value || '').trim(),
            card_bank_name: (($id('editCardBank') || {}).value || '').trim(),
            sheba_number: (($id('editShebaNumber') || {}).value || '').trim()
        };
        var ml = $id('cardModalResult');
        if (ml) { ml.textContent = ''; ml.style.color = '#e74c3c'; }

        apiPatch('/distributors/' + this.distributor.id + '/', payload).then(function (res) {
            if (!res.success) {
                if (ml) ml.textContent = errMsg(res) || 'خطا در ذخیره شماره کارت.';
                return;
            }
            me.distributor = Object.assign({}, me.distributor || {}, {
                card_number: res.data.card_number != null ? res.data.card_number : payload.card_number,
                card_holder_name: res.data.card_holder_name != null ? res.data.card_holder_name : payload.card_holder_name,
                card_bank_name: res.data.card_bank_name != null ? res.data.card_bank_name : payload.card_bank_name,
                sheba_number: res.data.sheba_number != null ? res.data.sheba_number : payload.sheba_number
            });
            var m = $id('cardModal');
            if (m) m.style.display = 'none';
            var sm = $id('settingsMsg');
            if (sm) {
                sm.innerHTML = '';
                sm.appendChild(msgBox('شماره کارت پخش‌کننده با موفقیت ذخیره شد و در تسویه حساب مشتریان نمایش داده میشود.', true));
            }
            me.renderSettings();
            me.loadDashboard();
        });
    };

    DistributorPanel.prototype.changePassword = function () {
        var oldP = $id('oldPassword').value || '';
        var newP = $id('newPassword').value || '';
        var conf = $id('confirmPassword').value || '';
        var ml = $id('passwordModalResult');

        if (!oldP || !newP) { ml.textContent = 'همه فیلدها را پر کنید.'; return; }
        if (newP.length < 6) { ml.textContent = 'رمز جدید باید حداقل ۶ کاراکتر باشد.'; return; }
        if (newP !== conf) { ml.textContent = 'تکرار رمز جدید مطابقت ندارد.'; return; }

        apiPost('/accounts/change-password/', { old_password: oldP, new_password: newP }).then(function (res) {
            if (!res.success) {
                ml.textContent = errMsg(res) || 'خطا در تغییر رمز.';
                ml.style.color = '#e74c3c';
                return;
            }
            ml.textContent = '';
            var el = $id('passwordModal');
            if (el) el.style.display = 'none';
            var sm = $id('settingsMsg');
            if (sm) {
                sm.innerHTML = '';
                sm.appendChild(msgBox('رمز عبور با موفقیت تغییر کرد.', true));
            }
        });
    };

    // ================================================================
    // ارتباط با مشتریان (به‌صورت واقعی: پیام از طریق تیکت)
    // ================================================================
    DistributorPanel.prototype.openCustomerMsgModal = function (id) {
        var c = this.custMap[id];
        if (!c) return;
        var elName = $id('msgCustomerName');
        var elPhone = $id('msgCustomerPhone');
        if (elName) elName.textContent = c.full_name || c.company_name || c.username;
        if (elPhone) elPhone.textContent = c.phone || '—';
        this.activeMsgCustomerId = id;
        $id('msgSubject').value = 'پیام از پخش‌کننده';
        $id('msgContent').value = '';
        $id('msgType').value = 'ticket';
        var m = $id('msgModalResult');
        if (m) m.textContent = '';
        var el = $id('customerMsgModal');
        if (el) el.style.display = 'flex';
    };

    DistributorPanel.prototype.sendCustomerMsg = function () {
        var me = this;
        var c = this.custMap[this.activeMsgCustomerId];
        if (!c) return;
        var content = ($id('msgContent').value || '').trim();
        var m = $id('msgModalResult');
        if (!content) { m.textContent = 'متن پیام را وارد کنید.'; return; }

        // ارسال پیام به مشتری فقط از مسیر تیکت ممکن است
        apiPost('/tickets/', {
            title: ($id('msgSubject').value || 'پیام از پخش‌کننده'),
            message: content
        }).then(function (res) {
            if (!res.success) {
                m.style.color = '#e74c3c';
                m.textContent = errMsg(res);
                return;
            }
            $id('customerMsgModal').style.display = 'none';
            me.loadTickets();
            var list = $id('ticketList');
            if (list) {
                var note = document.createElement('div');
                note.style.cssText = 'margin-top:10px;padding:10px 14px;border-radius:10px;font-size:13px;background:rgba(46,204,113,0.15);border:1px solid rgba(46,204,113,0.3);color:#fff;';
                note.textContent = 'پیام شما در قالب تیکت ثبت شد تا توسط شرکت به مشتری منتقل شود.';
                list.parentNode.insertBefore(note, list);
                setTimeout(function () { if (note.parentNode) note.parentNode.removeChild(note); }, 5000);
            }
        });
    };

    // ================================================================
    // ارتباط با مشتریان: پیامک تکی/گروهی + یادآوری (بک‌اند واقعی)
    // ================================================================
    DistributorPanel.prototype.renderReminderCustomerSelect = function () {
        var el = $id('reminderCustomerSelect');
        if (!el) return;
        el.innerHTML = '<option value="">انتخاب مشتری...</option>' + this.customers.map(function (c) {
            var name = c.full_name || c.company_name || c.username || ('مشتری #' + c.id);
            return '<option value="' + c.id + '">' + esc(name) + ' (' + esc(c.phone || '—') + ')</option>';
        }).join('');
    };

    DistributorPanel.prototype.loadReminders = function () {
        var me = this;
        apiGet('/reminders/').then(function (res) {
            if (!res.success) return;
            me.reminders = res.data.results || res.data || [];
            me.renderReminders();
        });
    };

    DistributorPanel.prototype.renderReminders = function () {
        var body = $id('reminderTableBody');
        if (!body) return;
        if (!this.reminders.length) {
            body.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:16px;color:var(--text-gray);">یادآوری ثبت نشده است.</td></tr>';
            return;
        }
        var now = new Date().getTime();
        body.innerHTML = this.reminders.map(function (r, i) {
            var overdue = !r.is_done && r.remind_at && new Date(r.remind_at).getTime() < now;
            var badge = r.is_done
                ? '<span class="status-badge paid">انجام شده</span>'
                : (overdue
                    ? '<span class="status-badge rejected">سررسید شده</span>'
                    : '<span class="status-badge waiting">در انتظار</span>');
            var ops = r.is_done
                ? '<button class="btn-secondary btn-sm done-reminder" data-id="' + r.id + '" data-done="0">بازگشایی</button> '
                : '<button class="btn-primary btn-sm done-reminder" data-id="' + r.id + '" data-done="1">انجام شد</button> ';
            ops += '<button class="btn-danger btn-sm delete-reminder" data-id="' + r.id + '">حذف</button>';

            var lastBuyTxt = '<span style="color:var(--text-gray);">بدون خرید</span>';
            if (r.customer_last_purchase_days !== null && r.customer_last_purchase_days !== undefined) {
                var d = Number(r.customer_last_purchase_days);
                if (d === 0) {
                    lastBuyTxt = '<span style="color:#2ecc71;font-weight:600;">امروز</span>';
                } else if (d === 1) {
                    lastBuyTxt = '<span style="color:#f39c12;font-weight:600;">دیروز (۱ روز پیش)</span>';
                } else {
                    lastBuyTxt = '<span style="color:var(--mustard-yellow);font-weight:600;">' + faNum(d) + ' روز پیش</span>';
                }
            }

            return '<tr><td>' + faNum(i + 1) + '</td>' +
                '<td>' + esc(r.customer_name || '—') + '</td>' +
                '<td>' + lastBuyTxt + '</td>' +
                '<td>' + esc(r.customer_phone || '—') + '</td>' +
                '<td>' + esc(r.title || '—') + (r.message ? '<br><span style="color:var(--text-gray);font-size:11px;">' + esc(r.message) + '</span>' : '') + '</td>' +
                '<td>' + faDateTime(r.remind_at) + '</td>' +
                '<td>' + badge + '</td>' +
                '<td>' + ops + '</td></tr>';
        }).join('');
    };

    DistributorPanel.prototype.submitReminder = function () {
        var me = this;
        var custId = Number($id('reminderCustomerSelect').value) || 0;
        var title = ($id('reminderTitle').value || '').trim();
        var at = $id('reminderAt').value;
        var message = ($id('reminderMessage').value || '').trim();
        var mb = $id('reminderFormMsg');
        var showErr = function (m) { if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox(m, false)); } };
        if (!custId) return showErr('لطفاً مشتری را انتخاب کنید.');
        if (!title) return showErr('لطفاً عنوان یادآوری را وارد کنید.');
        if (!at) return showErr('لطفاً زمان یادآوری را وارد کنید.');
        if (at.length === 16) at += ':00';
        apiPost('/reminders/', { customer: custId, title: title, message: message, remind_at: at }).then(function (res) {
            if (!res.success) {
                if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox(errMsg(res), false)); }
                return;
            }
            if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox('یادآوری با موفقیت ثبت شد.', true)); }
            $id('reminderTitle').value = '';
            $id('reminderAt').value = '';
            $id('reminderMessage').value = '';
            me.loadReminders();
        });
    };

    DistributorPanel.prototype.doneReminder = function (id, done) {
        var me = this;
        apiPost('/reminders/' + id + '/' + (done ? 'done' : 'undone') + '/', {}).then(function (res) {
            if (res.success) me.loadReminders();
        });
    };

    DistributorPanel.prototype.deleteReminder = function (id) {
        var me = this;
        apiDelete('/reminders/' + id + '/').then(function (res) {
            if (res.success) me.loadReminders();
        });
    };

    DistributorPanel.prototype.sendSingleSms = function () {
        var me = this;
        var phone = ($id('singleSmsRecipient').value || '').trim();
        var subject = ($id('singleSmsSubject').value || '').trim();
        var body = ($id('singleSmsMessage').value || '').trim();
        var box = $id('singleSmsResult');
        apiPost('/sms/send/', { phone: phone, subject: subject, body: body }).then(function (res) {
            if (box) box.innerHTML = '';
            if (!res.success) {
                if (box) box.appendChild(msgBox(errMsg(res), false));
                return;
            }
            if (box) box.appendChild(msgBox('پیامک با موفقیت ارسال شد.', true));
            $id('singleSmsMessage').value = '';
            me.loadSmsHistory();
        });
    };

    DistributorPanel.prototype.sendBulkSms = function () {
        var me = this;
        var group = $id('bulkGroupSelect').value || 'all';
        var subject = ($id('bulkSmsSubject').value || '').trim();
        var body = ($id('bulkSmsMessage').value || '').trim();
        var box = $id('bulkSmsResult');
        apiPost('/sms/send_bulk/', { group: group, subject: subject, body: body }).then(function (res) {
            if (box) box.innerHTML = '';
            if (!res.success) {
                if (box) box.appendChild(msgBox(errMsg(res), false));
                return;
            }
            var n = res.data && res.data.count != null ? res.data.count : '';
            var failed = (res.data && res.data.failed) || 0;
            if (box) box.appendChild(msgBox('پیامک برای ' + faNum(n) + ' مخاطب ارسال شد.' + (failed ? ' ' + faNum(failed) + ' مورد ناموفق بود.' : ''), true));
            $id('bulkSmsMessage').value = '';
            me.loadSmsHistory();
        });
    };

    DistributorPanel.prototype.loadSmsHistory = function () {
        var me = this;
        apiGet('/sms/?page_size=50').then(function (res) {
            if (!res.success) return;
            me.smsHistory = res.data.results || res.data || [];
            me.renderSmsHistory();
        });
    };

    DistributorPanel.prototype.renderSmsHistory = function () {
        var body = $id('smsHistoryBody');
        if (!body) return;
        if (!this.smsHistory.length) {
            body.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:16px;color:var(--text-gray);">پیامکی ثبت نشده است.</td></tr>';
            return;
        }
        body.innerHTML = this.smsHistory.map(function (m, i) {
            var badge = m.status === 'sent'
                ? '<span class="status-badge paid">ارسال شده</span>'
                : (m.status === 'failed'
                    ? '<span class="status-badge rejected">ناموفق</span>'
                    : '<span class="status-badge waiting">' + esc(m.status_label || 'ثبت شد') + '</span>');
            return '<tr><td>' + faNum(i + 1) + '</td>' +
                '<td>' + esc(m.phone || '—') + '</td>' +
                '<td>' + esc(m.customer_name || '—') + '</td>' +
                '<td>' + esc(m.subject || '—') + '</td>' +
                '<td>' + esc((m.body || '').slice(0, 80)) + ((m.body || '').length > 80 ? '…' : '') + '</td>' +
                '<td>' + badge + '</td>' +
                '<td>' + faDateTime(m.created_at) + '</td></tr>';
        }).join('');
    };

    // ================================================================
    // قیمت دستی مشتری (ذخیره روی سرور + سینک با پنل مشتری)
    // ================================================================
    DistributorPanel.prototype._modalProducts = function () {
        var list = (this.products || []).filter(function (p) {
            var code = (p.code || '').toString().toUpperCase();
            return code.startsWith('ZB-') || code.startsWith('HAM-') || code.startsWith('STK-') || code.startsWith('RST-');
        });
        if (!list.length) list = (this.products || []).slice();
        return list;
    };

    DistributorPanel.prototype.openSetPriceModal = function (id) {
        var c = this.custMap[id];
        if (!c) return;
        var elName = $id('priceCustomerName');
        if (elName) elName.value = c.full_name || c.company_name || c.username;
        this.activeCustPriceTarget = id;
        var m = $id('priceModalResult');
        if (m) m.textContent = '';
        var el = $id('setPriceModal');
        if (el) el.style.display = 'flex';
        this.loadModalPrices();
    };

    DistributorPanel.prototype.loadModalPrices = function () {
        var me = this;
        var cid = this.activeCustPriceTarget;
        var box = $id('modalPriceGrid');
        if (!box) return;
        if (!cid) { box.innerHTML = ''; return; }
        box.innerHTML = '<div style="opacity:0.6;font-size:12px;padding:8px;">در حال بارگذاری...</div>';
        apiGet('/pricing/customer-prices/?customer=' + cid + '&page_size=200').then(function (res) {
            var rows = [];
            if (res && res.success) rows = res.data.results || res.data || [];
            me.modalPrices = rows;
            me.modalOriginal = {};
            rows.forEach(function (r) {
                me.modalOriginal[String(r.product)] = {
                    price: Number(r.price) || 0,
                    discount: r.discount_price != null ? (Number(r.discount_price) || 0) : 0
                };
            });
            me.renderModalPrices();
        });
    };

    DistributorPanel.prototype.renderModalPrices = function () {
        var box = $id('modalPriceGrid');
        if (!box) return;
        var rows = this.modalPrices || [];
        var byPid = {};
        rows.forEach(function (r) { byPid[String(r.product)] = r; });
        var products = this._modalProducts();
        var listed = {};
        products.forEach(function (p) { listed[String(p.id)] = true; });
        rows.forEach(function (r) {
            var pid = String(r.product);
            if (!listed[pid]) {
                listed[pid] = true;
                products = products.concat([{ id: r.product, name: r.product_name, base_price: r.base_price }]);
            }
        });
        if (!products.length) {
            box.innerHTML = '<div style="opacity:0.6;font-size:12px;padding:8px;">محصولی موجود نیست.</div>';
            return;
        }
        box.innerHTML = products.map(function (p) {
            var pid = String(p.id);
            var cur = byPid[pid];
            var price = cur ? (Number(cur.price) || '') : '';
            var disc = (cur && cur.discount_price != null) ? (Number(cur.discount_price) || '') : '';
            var base = Number(p.base_price) || 0;
            var hasDisc = disc !== '' && Number(disc) > 0;
            return '<div class="price-grid-row' + ((price !== '' || hasDisc) ? ' filled' : '') + '" data-id="' + pid + '">' +
                '<span class="price-grid-name">' + esc(p.name) + (base ? ' <small>(قیمت پایه: ' + faNum(base) + ')</small>' : '') + '</span>' +
                '<input type="text" class="price-grid-input modal-price-input" data-id="' + pid + '" value="' + price + '" placeholder="قیمت"  inputmode="numeric"  autocomplete="off"  dir="ltr"  data-amount-input="1" />' +
                '<label style="display:flex;align-items:center;gap:5px;font-size:12px;white-space:nowrap;color:var(--text-gray);">' +
                '<input type="checkbox" class="modal-discount-toggle" data-id="' + pid + '"' + (hasDisc ? ' checked' : '') + ' /> تخفیف</label>' +
                '<input type="text" class="price-grid-input modal-discount-input" data-id="' + pid + '" value="' + disc + '" placeholder="قیمت با تخفیف"' + (hasDisc ? '' : ' disabled') + '  inputmode="numeric"  autocomplete="off"  dir="ltr"  data-amount-input="1" />' +
                '</div>';
        }).join('');
    };

    DistributorPanel.prototype.deleteModalPrice = function (id) {
        var me = this;
        apiDelete('/pricing/customer-prices/' + id + '/').then(function (res) {
            if (res && res.success) me.loadModalPrices();
        });
    };

    DistributorPanel.prototype.saveCustPriceModal = function () {
        var me = this;
        var cid = this.activeCustPriceTarget;
        if (!cid) return;
        var m = $id('priceModalResult');
        var box = $id('modalPriceGrid');
        if (!box) return;
        var prices = [];
        var toDelete = [];
        box.querySelectorAll('.price-grid-row').forEach(function (row) {
            var pid = Number(row.getAttribute('data-id')) || 0;
            if (!pid) return;
            var priceEl = row.querySelector('.modal-price-input');
            var discEl = row.querySelector('.modal-discount-input');
            var priceVal = priceEl ? ((window.AmountInput ? window.AmountInput.parse(priceEl.value) : Number(String(priceEl.value||'').replace(/[^0-9]/g,''))) || 0) : 0;
            var discVal = discEl ? ((window.AmountInput ? window.AmountInput.parse(discEl.value) : Number(String(discEl.value||'').replace(/[^0-9]/g,''))) || 0) : 0;
            if (priceVal > 0 && discVal > 0 && discVal < priceVal) {
                prices.push({ product: pid, price: priceVal, discount_price: discVal });
            } else if (priceVal > 0) {
                prices.push({ product: pid, price: priceVal });
            } else if (discVal > 0) {
                prices.push({ product: pid, price: discVal, discount_price: discVal });
            } else if (me.modalOriginal[String(pid)]) {
                toDelete.push(pid);
            }
        });
        if (!prices.length && !toDelete.length) {
            if (m) m.textContent = 'مقداری وارد نشده است.';
            return;
        }
        var savedCount = 0;
        var chain = Promise.resolve();
        if (prices.length) {
            chain = chain.then(function () {
                return apiPost('/pricing/customer-prices/bulk/', { customer: cid, prices: prices }).then(function (res) {
                    if (res && res.success) {
                        savedCount = prices.length;
                        return;
                    }
                    var c2 = Promise.resolve();
                    prices.forEach(function (it) {
                        c2 = c2.then(function () {
                            return apiPost('/pricing/customer-prices/', {
                                customer: cid,
                                product: it.product,
                                price: it.price,
                                discount_price: it.discount_price || null
                            }).then(function (r) { if (r && r.success) savedCount++; });
                        });
                    });
                    return c2;
                });
            });
        }
        toDelete.forEach(function (pid) {
            chain = chain.then(function () {
                var orig = me.modalOriginal[String(pid)];
                if (!orig || !orig.price) return;
                return apiGet('/pricing/customer-prices/?customer=' + cid + '&product=' + pid + '&page_size=5').then(function (res) {
                    var rows = (res && res.success) ? (res.data.results || res.data || []) : [];
                    var target = rows[0];
                    if (!target) return;
                    return apiDelete('/pricing/customer-prices/' + target.id + '/');
                });
            });
        });
        chain.then(function () {
            if (m) m.textContent = '';
            var sm = $id('settlementMsg');
            if (sm && savedCount) {
                sm.innerHTML = '';
                var cn = me.custMap[cid] ? (me.custMap[cid].full_name || me.custMap[cid].company_name) : 'مشتری';
                sm.appendChild(msgBox(faNum(savedCount) + ' قیمت دستی برای «' + cn + '» ثبت شد.', true));
            }
            me.loadModalPrices();
        });
    };

    // ================================================================
    // منو و UI
    // ================================================================
    DistributorPanel.prototype.showSection = function (name) {
        var me = this;
        document.querySelectorAll('.panel-section').forEach(function (sec) {
            sec.classList.toggle('active', sec.id === 'section-' + name);
        });
        document.querySelectorAll('.menu-item[data-section]').forEach(function (mi) {
            mi.classList.toggle('active', mi.getAttribute('data-section') === name);
        });

        // بستن منوی موبایل پس از انتخاب سکشن
        if (window.innerWidth <= 768) {
            var sidebar = $id('mainSidebar') || document.querySelector('.panel-sidebar');
            var overlay = $id('sidebarOverlay');
            if (sidebar) sidebar.classList.remove('open');
            if (overlay) overlay.classList.remove('active');
        }

        // بستن فرم‌ها و باکس‌های باز هنگام تعویض سکشن
        ['purchaseForm', 'saleForm', 'addCustomerForm', 'ticketForm'].forEach(function (f) {
            var el = $id(f);
            if (el) el.style.display = 'none';
        });
        ['ticketDetail', 'customerProfileBox', 'purchaseInvoiceBox', 'debtorDetailBox', 'ticketHistoryDetail'].forEach(function (b) {
            var el = $id(b);
            if (el) el.style.display = 'none';
        });
        var openPersonBox = $id('personDetailBox');
        if (openPersonBox) openPersonBox.classList.remove('active');

        if (name === 'reports') this.renderReports();
        jalaliSync();
        if (name === 'purchase') this.renderPurchases();
        if (name === 'sales') this.renderOrders();
        if (name === 'checks') this.renderChecks();
        if (name === 'settlement') this.renderBalance();
        if (name === 'customers') this.renderCustomerList();
        if (name === 'tickets') this.renderTickets();
        if (name === 'notifications') this.loadNotifications();
        if (name === 'discounts') this.renderDiscounts();
        if (name === 'settings') this.renderSettings();
        if (name === 'dashboard') { this.renderDashboard(); this.renderInventory(); }
        if (name === 'communication') {
            me.renderReminderCustomerSelect();
            me.loadReminders();
            me.loadSmsHistory();
            var cm = $id('communicationMsg');
            if (cm) cm.innerHTML = '';
        }
    };

    // ================================================================
    // اعلان‌ها (خرید نسیه مشتریان و رویدادهای مهم)
    // ================================================================
    DistributorPanel.prototype.loadNotifications = function () {
        var me = this;
        apiGet('/notifications/?page_size=100').then(function (res) {
            if (!res.success) return;
            me.notifications = res.data.results || res.data || [];
            var pages = Math.max(1, Math.ceil(me.notifications.length / 10));
            if (Number(me._notifPage || 1) > pages) me._notifPage = pages;
            me.renderNotifications();
            me.renderNotifBadge();
        });
    };

    DistributorPanel.prototype.renderNotifBadge = function () {
        var el = $id('notifBadge');
        if (!el) return;
        var n = (this.notifications || []).filter(function (x) { return !x.is_read; }).length;
        el.style.display = n ? '' : 'none';
        el.textContent = faNum(n);
    };

    DistributorPanel.prototype.renderNotifications = function () {
        var box = $id('notifList');
        var pager = $id('notifPagination');
        if (!box) return;
        var list = this.notifications || [];
        if (!list.length) {
            box.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-gray);">اعلانی وجود ندارد.</div>';
            if (pager) { pager.innerHTML = ''; pager.style.display = 'none'; }
            return;
        }

        // صفحه‌بندی اعلان‌ها: ۱۰ مورد در هر صفحه
        var pageSize = 10;
        var total = list.length;
        var pages = Math.max(1, Math.ceil(total / pageSize));
        var pnum = Number(this._notifPage || 1);
        if (!isFinite(pnum) || pnum < 1) pnum = 1;
        if (pnum > pages) pnum = pages;
        this._notifPage = pnum;

        var start = (pnum - 1) * pageSize;
        var slice = list.slice(start, start + pageSize);
        box.innerHTML = slice.map(function (n) {
            return '<div class="notif-item" data-id="' + n.id + '" style="' + (n.is_read ? 'opacity:0.65;' : '') + '">' +
                '<div class="notif-text"><i class="fas fa-bell"></i><strong>' + esc(n.title || 'اعلان') + '</strong><br>' +
                '<span style="font-size:12px;">' + esc(n.message || '') + '</span><br>' +
                '<span class="notif-time">' + faDateTime(n.created_at) + '</span></div>' +
                (n.is_read ? '' : '<button class="btn-secondary btn-sm mark-notif-read" data-id="' + n.id + '">خواندم</button>') +
                '</div>';
        }).join('');

        if (!pager) return;
        if (pages <= 1) {
            pager.innerHTML = '';
            pager.style.display = 'none';
            return;
        }
        var parts = [];
        parts.push('<button class="prev-btn" data-page="' + Math.max(1, pnum - 1) + '"' + (pnum <= 1 ? ' disabled' : '') + '>قبلی</button>');
        for (var i = 1; i <= pages; i++) {
            parts.push('<button data-page="' + i + '"' + (i === pnum ? ' class="active"' : '') + '>' + faNum(i) + '</button>');
        }
        parts.push('<button class="next-btn" data-page="' + Math.min(pages, pnum + 1) + '"' + (pnum >= pages ? ' disabled' : '') + '>بعدی</button>');
        pager.innerHTML = parts.join('');
        pager.style.display = 'flex';
    };

    DistributorPanel.prototype.markNotificationRead = function (id) {
        var me = this;
        apiPost('/notifications/' + id + '/mark_as_read/', {}).then(function (res) {
            if (res.success) me.loadNotifications();
        });
    };

    // ================================================================
    // تقویم شمسی برای همه فیلترهای تاریخ (مثل پنل منشی)
    // ورودی اصلی دست نخورده می‌ماند (میلادی برای API) و فقط نمایش شمسی است
    // ================================================================
    var jCalFmt = null;
    try {
        jCalFmt = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });
    } catch (e) { jCalFmt = null; }

    function jDateParts(d) {
        if (!jCalFmt) return [d.getFullYear(), d.getMonth() + 1, d.getDate()];
        var p = {};
        jCalFmt.formatToParts(d).forEach(function (x) {
            if (x.type === 'year' || x.type === 'month' || x.type === 'day') p[x.type] = Number(x.value);
        });
        return [p.year, p.month, p.day];
    }

    function jMonthTitle(jy, jm) {
        var jMonths = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
        return toFa(jy) + ' ' + (jMonths[jm - 1] || '');
    }

    function gregOfJalali(jy, jm) {
        var g = new Date(Date.UTC(jy + 621, 2, 20));
        var cur;
        for (var iter = 0; iter < 6; iter++) {
            cur = jDateParts(g);
            if (cur[0] < jy || (cur[0] === jy && cur[1] < jm)) {
                var monthsAhead = (jy - cur[0]) * 12 + (jm - cur[1]);
                if (monthsAhead > 1) {
                    g = new Date(g.getTime() + Math.round(monthsAhead * 30.44) * 86400000);
                    continue;
                }
                var guard1 = 0;
                while ((cur[0] < jy || (cur[0] === jy && cur[1] < jm)) && guard1++ < 400) {
                    g = new Date(g.getTime() + 86400000);
                    cur = jDateParts(g);
                }
            }
            var guard2 = 0;
            while ((cur[0] > jy || (cur[0] === jy && cur[1] > jm)) && guard2++ < 400) {
                g = new Date(g.getTime() - 86400000);
                cur = jDateParts(g);
            }
            break;
        }
        cur = jDateParts(g);
        var guard3 = 0;
        while (cur[2] !== 1 && guard3++ < 40) {
            g = new Date(g.getTime() - 86400000);
            cur = jDateParts(g);
        }
        return g;
    }

    function jMonthLen(jy, jm) {
        if (jm <= 6) return 31;
        var ny = jm === 12 ? jy + 1 : jy;
        var nm = jm === 12 ? 1 : jm + 1;
        return Math.round((gregOfJalali(ny, nm).getTime() - gregOfJalali(jy, jm).getTime()) / 86400000);
    }

    function jalaliEnhance() {
        document.querySelectorAll('input[type="date"]').forEach(function (inp) {
            if (inp.closest('.jdate-wrap')) return;
            var wrap = document.createElement('div');
            wrap.className = 'jdate-wrap';
            inp.parentNode.insertBefore(wrap, inp.nextSibling);
            wrap.appendChild(inp);
            inp.style.display = 'none';
            var show = document.createElement('input');
            show.type = 'text';
            show.className = 'jdate-input';
            show.readOnly = true;
            show.placeholder = 'انتخاب تاریخ شمسی';
            var calIcon = document.createElement('span');
            calIcon.className = 'jcal-icon';
            calIcon.textContent = '📅';
            var pop = document.createElement('div');
            pop.className = 'jcal-pop';
            wrap.appendChild(show);
            wrap.appendChild(calIcon);
            wrap.appendChild(pop);
            var todayJ = jDateParts(new Date());
            var state = { jy: todayJ[0], jm: todayJ[1], open: false };

            var syncDisplay = function () {
                var m = String(inp.value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
                if (m) {
                    var j = jDateParts(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
                    show.value = jMonthTitle(j[0], j[1]) + ' ' + toFa(j[2]);
                } else {
                    show.value = '';
                }
            };

            var close = function () {
                state.open = false;
                pop.classList.remove('open');
            };

            var build = function () {
                var len = jMonthLen(state.jy, state.jm);
                var firstG = gregOfJalali(state.jy, state.jm);
                var firstDow = firstG.getUTCDay();
                var firstCol = (firstDow + 1) % 7;
                var cols = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
                var cell = '';
                var i, d;
                for (i = 0; i < firstCol; i++) cell += '<span></span>';
                for (d = 1; d <= len; d++) {
                    var isToday = d === todayJ[2] && state.jy === todayJ[0] && state.jm === todayJ[1];
                    cell += '<span class="jcal-day' + (isToday ? ' today' : '') + '" data-d="' + d + '">' + toFa(d) + '</span>';
                }
                var yFrom = todayJ[0] - 30;
                var yTo = todayJ[0] + 5;
                var yearCells = '';
                for (var y = yTo; y >= yFrom; y--) {
                    yearCells += '<span class="jcal-year' + (y === state.jy ? ' active' : '') + '" data-y="' + y + '">' + toFa(y) + '</span>';
                }
                pop.innerHTML = '<div class="jcal-nav"><button type="button" class="jcal-prev">‹</button><button type="button" class="jcal-title-btn">' + jMonthTitle(state.jy, state.jm) + '</button><button type="button" class="jcal-next">›</button></div>'
                    + '<div class="jcal-years">' + yearCells + '</div>'
                    + '<div class="jcal-grid">' + cols.map(function (c) { return '<span class="jcal-head">' + c + '</span>'; }).join('') + cell + '</div>';
            };

            wrap.addEventListener('click', function (e) {
                var navBtn = e.target.closest('.jcal-prev, .jcal-next');
                var day = e.target.closest('.jcal-day');
                var titleBtn = e.target.closest('.jcal-title-btn');
                var yearBtn = e.target.closest('.jcal-year');
                if (state.open && yearBtn) {
                    state.jy = Number(yearBtn.getAttribute('data-y'));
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
                    var dd = Number(day.getAttribute('data-d'));
                    var base = gregOfJalali(state.jy, state.jm);
                    var sel = new Date(base.getTime() + (dd - 1) * 86400000);
                    inp.value = sel.toISOString().slice(0, 10);
                    syncDisplay();
                    close();
                    inp.dispatchEvent(new Event('change', { bubbles: true }));
                    e.stopPropagation();
                    return;
                }
                if (state.open) { close(); e.stopPropagation(); return; }
                var curM = String(inp.value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
                if (curM) {
                    var cj = jDateParts(new Date(Date.UTC(Number(curM[1]), Number(curM[2]) - 1, Number(curM[3]))));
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
    }

    function jalaliSync() {
        document.querySelectorAll('.jdate-wrap input[type="date"]').forEach(function (inp) {
            var show = inp.parentNode.querySelector('.jdate-input');
            if (!show) return;
            var m = String(inp.value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
            if (m) {
                var j = jDateParts(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
                show.value = jMonthTitle(j[0], j[1]) + ' ' + toFa(j[2]);
            } else {
                show.value = '';
            }
        });
    }

    // ================================================================
    // گزارشات (پرونده اشخاص / بدهکاران / عمومی / مالی) — مثل پنل منشی
    // ================================================================
    function toFa(v) {
        return String(v == null ? '' : v).replace(/[0-9]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; });
    }

    function finStatusClass(status) {
        var map = { DELIVERED: 'delivered', CONFIRMED: 'processing', PREPARING: 'processing', SHIPPED: 'shipped', CANCELLED: 'canceled', PENDING: 'waiting', SUCCESS: 'paid', FAILED: 'canceled', PAID: 'paid' };
        return map[status] || 'waiting';
    }

    function faBucketLabel(label) {
        if (!label) return '-';
        if (/^\d{4}-\d{2}-\d{2}$/.test(label)) {
            var p = label.split('-');
            var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
            return d.toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' });
        }
        if (/^\d{4}-\d{2}$/.test(label)) {
            var p2 = label.split('-');
            var d2 = new Date(+p2[0], +p2[1] - 1, 1);
            return d2.toLocaleDateString('fa-IR', { year: 'numeric', month: 'short' });
        }
        if (/^\d{4}$/.test(label)) {
            var d3 = new Date(+label, 0, 1);
            return d3.toLocaleDateString('fa-IR', { year: 'numeric' });
        }
        return label;
    }

    DistributorPanel.prototype.reportMsg = function (html, type) {
        var el = $id('reportMsg');
        if (!el) return;
        el.innerHTML = '';
        var box = msgBox(html, type === 'success');
        if (box) el.appendChild(box);
    };

    DistributorPanel.prototype.downloadCsv = function (filename, rows, msgId) {
        var csv = rows.map(function (r) {
            return r.map(function (cell) {
                return '"' + String(cell == null ? '' : cell).replace(/"/g, '""') + '"';
            }).join(',');
        }).join('\r\n');
        var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 100);
        var el = $id(msgId || 'reportMsg');
        if (el) { el.innerHTML = ''; el.appendChild(msgBox('📥 فایل CSV دانلود شد.', true)); }
    };

    // گزارشات از داده واقعی
    DistributorPanel.prototype.renderReports = function () {
        this.renderReportProductSelect();
        this.loadPersonList();
        this.loadDebtorsReport('', '', this.reportState.debtorSearch || '');
        this.loadGeneralReport();
    };

    // ---------------- گزارش مالی ----------------
DistributorPanel.prototype.renderFinancialChart = function (chartData, targetId) {
        var chartEl = $id(targetId || 'financialChart');
        if (!chartEl) return;
        if (!chartData || !chartData.length) {
            chartEl.innerHTML = '<div style="width:100%;text-align:center;color:var(--text-gray);font-size:13px;padding:20px;">داده‌ای برای نمودار وجود ندارد.</div>';
            return false;
        }
        var max = 0;
        chartData.forEach(function (b) { var t = Number(b.total || 0); if (t > max) max = t; });
        var barArea = Math.max(((chartEl.clientHeight || 190) - 34), 60);
        chartEl.innerHTML = chartData.map(function (b) {
            var pct = max > 0 ? Number(b.total) / max : 0;
            return '<div class="bar-item"><div class="bar" style="height:' + Math.max(4, Math.round(pct * barArea)) + 'px;"></div><div class="bar-value">' + faNum(b.total || 0) + '</div><div class="bar-label">' + esc(faBucketLabel(b.label)) + '</div></div>';
        }).join('');
        return max;
    };

    DistributorPanel.prototype.renderFinancialInvoices = function (invoices) {
        var body = $id('financialTableBody');
        if (!body) return;
        if (!invoices || !invoices.length) {
            body.innerHTML = '<tr><td colspan="12" style="text-align:center;padding:20px;color:var(--text-gray);">فاکتوری در این بازه یافت نشد.</td></tr>';
            return;
        }
        var runningMap = this._runningBalanceMap();
        body.innerHTML = invoices.map(function (inv, i) {
            var receipts = inv.receipts || [];
            var receiptHtml = receipts.length
                ? receipts.map(function (r) {
                    return '<a href="' + r.url + '" target="_blank" rel="noopener" title="دانلود رسید" class="btn-secondary btn-sm" style="text-decoration:none;margin:2px;"><i class="fas fa-paperclip"></i> رسید</a>';
                }).join('')
                : '<span style="color:var(--text-gray);">---</span>';
            var invNo = '#' + (inv.invoice_number || inv.id);
            var running = runningMap[inv.id] !== undefined ? runningMap[inv.id] : inv.remaining;
            return '<tr>'
                + '<td>' + toFa(i + 1) + '</td>'
                + '<td><span dir="ltr" style="color:var(--mustard-yellow);">' + esc(invNo) + '</span></td>'
                + '<td>' + faDate(inv.date) + '</td>'
                + '<td>' + esc(inv.description || '---') + '</td>'
                + '<td>' + faNum(inv.amount) + '</td>'
                + '<td>' + faNum(inv.paid) + '</td>'
                + '<td class="' + (inv.remaining > 0 ? 'red' : 'green') + '">' + faNum(inv.remaining) + '</td>'
                + '<td style="font-weight:700;color:' + (Number(running) > 0 ? '#e74c3c' : 'inherit') + ';">' + faNum(running) + '</td>'
                + '<td>' + esc(inv.method || '---') + '</td>'
                + '<td><span class="status-badge ' + finStatusClass(inv.status) + '">' + esc(inv.status_label || inv.status) + '</span></td>'
                + '<td>' + receiptHtml + '</td>'
                + '<td><button class="btn-secondary btn-sm print-sale-invoice" data-id="' + inv.id + '"><i class="fas fa-print"></i> چاپ</button></td>'
                + '</tr>';
        }).join('');
    };

    DistributorPanel.prototype.renderFinancialDebtors = function (debtors) {
        var body = $id('debtorTableBody');
        if (!body) return;
        if (!debtors || !debtors.length) {
            body.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:20px;color:var(--text-gray);">بدهکاری ثبت نشده است.</td></tr>';
            return;
        }
        body.innerHTML = debtors.map(function (d, i) {
            return '<tr>'
                + '<td>' + toFa(i + 1) + '</td>'
                + '<td>' + esc(d.name || '---') + '</td>'
                + '<td>' + esc(d.phone || '---') + '</td>'
                + '<td class="red">' + faNum(d.total_debt) + '</td>'
                + '<td>' + toFa(d.orders_count) + '</td>'
                + '<td>' + toFa(d.open_tickets) + '</td>'
                + '<td><span class="status-badge unpaid">بدهی فعال</span></td>'
                + '</tr>';
        }).join('');
    };

    DistributorPanel.prototype.renderFinancialSettlements = function (settlements) {
        var body = $id('settlementTableBody');
        if (!body) return;
        if (!settlements || !settlements.length) {
            body.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:20px;color:var(--text-gray);">تسویه‌ای ثبت نشده است.</td></tr>';
            return;
        }
        body.innerHTML = settlements.map(function (d, i) {
            var cls = d.status === 'settled' ? 'paid' : 'unpaid';
            var txt = d.status === 'settled' ? 'تسویه شده' : 'دارای مانده';
            return '<tr>'
                + '<td>' + toFa(i + 1) + '</td>'
                + '<td>' + esc(d.name || '---') + '</td>'
                + '<td>' + esc(d.city || '---') + '</td>'
                + '<td>' + faNum(d.total_amount) + '</td>'
                + '<td class="green">' + faNum(d.settled) + '</td>'
                + '<td class="' + (d.balance > 0 ? 'red' : 'green') + '">' + faNum(d.balance) + '</td>'
                + '<td>' + (d.last_settlement ? faDate(d.last_settlement) : '—') + '</td>'
                + '<td><span class="status-badge ' + cls + '">' + txt + '</span></td>'
                + '</tr>';
        }).join('');
    };

    DistributorPanel.prototype.renderFinancialPage = function () {
        if (!this.financialData) return;
        var s = this.financialData.summary || {};
        var cardSales = $id('cardTotalSales');
        var cardDiscount = $id('cardDiscounts');
        var cardBalance = $id('cardBalanceFinancial');
        if (cardSales) cardSales.innerHTML = '<div class="label">فروش کل</div><div class="value green">' + toman(s.total_sales) + '</div>';
        if (cardDiscount) cardDiscount.innerHTML = '<div class="label">تخفیف‌ها</div><div class="value red">' + toman(s.total_discount) + '</div>';
        if (cardBalance) {
            var bal = Number(s.total_balance || 0);
            cardBalance.innerHTML = '<div class="label">مانده حساب</div><div class="value gold">' + (bal < 0 ? '−' : '') + faNum(Math.abs(bal)) + ' تومان</div>';
        }
        this.renderFinancialChart(this.financialData.chart);
        this.renderFinancialInvoices(this.financialData.invoices);
        this.renderFinancialDebtors(this.financialData.debtors);
        this.renderFinancialSettlements(this.financialData.settlements);
    };

    DistributorPanel.prototype.loadFinancialData = function () {
        var me = this;
        var st = this.financialState;
        var q = '/finance/transactions/summary/?period=' + encodeURIComponent(st.period) + '&granularity=' + encodeURIComponent(st.granularity);
        if (st.from) q += '&from_date=' + encodeURIComponent(st.from);
        if (st.to) q += '&to_date=' + encodeURIComponent(st.to);
        if (st.customerName) q += '&customer_name=' + encodeURIComponent(st.customerName);
        if (st.invoiceNumber) q += '&invoice_number=' + encodeURIComponent(st.invoiceNumber);
        apiGet(q).then(function (res) {
            var mb = $id('financialMsg');
            if (res.success && res.data) {
                me.financialData = res.data;
                me.renderFinancialPage();
                if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox('✅ گزارش مالی به‌روزرسانی شد.', true)); }
            } else {
                if (mb) { mb.innerHTML = ''; mb.appendChild(msgBox('⚠️ خطا در دریافت گزارش مالی — ' + errMsg(res), false)); }
            }
        });
    };

    DistributorPanel.prototype.exportFinancialCsv = function () {
        var invoices = (this.financialData && this.financialData.invoices) || [];
        var rows = [['#', 'شماره فاکتور', 'تاریخ', 'شرح', 'مبلغ کل', 'پرداخت شده', 'مانده', 'روش پرداخت', 'وضعیت']];
        invoices.forEach(function (inv) {
            rows.push([inv.id, '#' + (inv.invoice_number || inv.id), inv.date, inv.description, inv.amount, inv.paid, inv.remaining, inv.method, inv.status_label || inv.status]);
        });
        this.downloadCsv('financial-report.csv', rows, 'financialMsg');
    };

    // ---------------- پرونده اشخاص ----------------
    DistributorPanel.prototype.loadPersonList = function () {
        this.reportState.personPage = 1;
        this.reportState.customers = this.customers.slice();
        this.renderPersonList(this.reportState.customers);
    };

    DistributorPanel.prototype.searchPeople = function (q) {
        this.reportState.personPage = 1;
        var query = (q || '').trim();
        if (!query) {
            this.renderPersonList(this.reportState.customers);
            return;
        }
        var list = this.reportState.customers.filter(function (c) {
            return (c.full_name || c.company_name || c.username || '').indexOf(query) !== -1 ||
                (c.phone || '').indexOf(query) !== -1 || (c.national_id || '').indexOf(query) !== -1;
        });
        this.renderPersonList(list);
    };

    DistributorPanel.prototype.renderPersonList = function (list) {
        var container = $id('personList');
        if (!container) return;
        this.reportState.personRows = list || [];
        var pag = $id('personPagination');
        if (!list.length) {
            container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-gray);"><i class="fas fa-user-slash" style="font-size:40px;display:block;margin-bottom:12px;"></i>شخصی یافت نشد.</div>';
            if (pag) pag.innerHTML = '';
            return;
        }
        var pageSize = 10;
        var total = list.length;
        var pages = Math.max(1, Math.ceil(total / pageSize));
        var page = Number(this.reportState.personPage || 1);
        if (page > pages) page = pages;
        if (page < 1) page = 1;
        this.reportState.personPage = page;
        var slice = list.slice((page - 1) * pageSize, page * pageSize);
        container.innerHTML = slice.map(function (c) {
            return '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 16px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:10px;margin-bottom:8px;">'
                + '<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">'
                + '<i class="fas fa-user-circle" style="font-size:26px;color:var(--mustard-yellow);"></i>'
                + '<div><strong style="color:var(--text-light);display:block;">' + esc(c.full_name || c.company_name || c.username || '—') + '</strong>'
                + '<span style="color:var(--text-gray);font-size:12px;">' + esc(c.phone || '—') + (c.national_id ? ' • کد ملی: ' + esc(c.national_id) : '') + '</span></div>'
                + '</div>'
                + '<div><button class="btn-primary btn-sm view-person-report" data-id="' + c.id + '"><i class="fas fa-folder-open"></i> مشاهده پرونده</button></div>'
                + '</div>';
        }).join('');
        if (pag) {
            if (pages <= 1) { pag.innerHTML = ''; }
            else {
                var html = '<button type="button" class="prev-btn" data-page="' + (page > 1 ? page - 1 : 1) + '"' + (page <= 1 ? ' disabled' : '') + '>قبلی</button>';
                for (var i = 1; i <= pages; i++) {
                    if (i === 1 || i === pages || Math.abs(i - page) <= 2) {
                        html += '<button type="button" class="' + (i === page ? 'active' : '') + '" data-page="' + i + '">' + toFa(i) + '</button>';
                    } else if (i === page - 3 || i === page + 3) {
                        html += '<span style="color:var(--text-gray);padding:0 4px;">…</span>';
                    }
                }
                html += '<button type="button" class="next-btn" data-page="' + (page < pages ? page + 1 : pages) + '"' + (page >= pages ? ' disabled' : '') + '>بعدی</button>';
                html += '<span class="pagination-info">' + toFa(total) + ' نفر</span>';
                pag.innerHTML = html;
            }
        }
    };

    DistributorPanel.prototype.renderPersonInfo = function (info, purchases) {
        var bal = Number(info.account_balance || 0);
        var purchaseAmount = info.total_purchase_amount != null
            ? info.total_purchase_amount
            : info.total_spent;
        var orderCount = info.total_order_count != null
            ? info.total_order_count
            : (Array.isArray(purchases) ? purchases.length : info.total_orders);
        var fields = [
            ['نام کامل', esc(info.name || '—')],
            ['نام مغازه', esc(info.shop_name || '—')],
            ['کد مشتری', toFa(info.customer_code || '—')],
            ['شماره تماس', toFa(info.phone || '—')],
            ['ایمیل', esc(info.email || '—')],
            ['کد ملی', toFa(info.national_id || '—')],
            ['کد پستی', toFa(info.postal_code || '—')],
            ['آدرس', esc(info.address || '—')],
            ['شهر', esc(info.city || '—')],
            ['پخش‌کننده', esc(info.distributor_name || '—')],
            ['مانده حساب', '<span style="color:' + (bal < 0 ? '#e74c3c' : '#2ecc71') + ';font-weight:600;">' + toman(bal) + '</span>'],
            ['تعداد کل سفارشات', toFa(orderCount)],
            ['مجموع مبلغ خرید', '<span style="color:var(--mustard-yellow);">' + toman(purchaseAmount) + '</span>'],
            ['امتیاز', toFa(info.points)],
            ['تاریخ عضویت', faDate(info.created_at)]
        ];
        return '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px;">'
            + fields.map(function (f) {
                return '<div class="profile-field"><span class="field-label">' + f[0] + '</span><span class="field-value">' + f[1] + '</span></div>';
            }).join('') + '</div>';
    };

    DistributorPanel.prototype.renderPersonPurchases = function (purchases) {
        var body = $id('purchasesBody');
        if (!body) return;
        if (!purchases.length) {
            body.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:25px;color:var(--text-gray);">خریدی ثبت نشده است.</td></tr>';
            return;
        }
        body.innerHTML = purchases.map(function (p) {
            return '<tr>'
                + '<td>' + toFa(p.invoice_number ? '#' + p.invoice_number : '') + '</td>'
                + '<td>' + faDate(p.date) + '</td>'
                + '<td>' + toFa(p.items_count) + ' قلم</td>'
                + '<td>' + faNum(p.total_price) + '</td>'
                + '<td>' + statusBadge(p.status, ORDER_STATUS) + '</td>'
                + '</tr>';
        }).join('');
    };

    DistributorPanel.prototype.renderPersonItems = function (from, to) {
        var body = $id('itemsBody');
        if (!body) return;
        var items = ((this.reportState.person && this.reportState.person.items) || []).slice();
        if (from) items = items.filter(function (it) { return String(it.date || '') >= from; });
        if (to) items = items.filter(function (it) { return String(it.date || '') <= to; });
        if (!items.length) {
            body.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:25px;color:var(--text-gray);">قلمی ثبت نشده است.</td></tr>';
            return;
        }
        body.innerHTML = items.map(function (it) {
            return '<tr>'
                + '<td>' + toFa(it.invoice_number ? '#' + it.invoice_number : '') + '</td>'
                + '<td>' + esc(it.product_name || '—') + '</td>'
                + '<td>' + toFa(it.quantity) + '</td>'
                + '<td>' + faNum(it.price) + '</td>'
                + '<td>' + faNum(it.total) + '</td>'
                + '</tr>';
        }).join('');
    };

    DistributorPanel.prototype.renderPersonInvoices = function (invoices) {
        var body = $id('personInvoicesBody');
        if (!body) return;
        var invQ = (($id('personInvoiceSearch') || {}).value || '').trim();
        var prodQ = (($id('personProductSearch') || {}).value || '').trim();
        var rows = (invoices || []).slice();
        if (invQ) rows = rows.filter(function (inv) { return String(inv.invoice_number || '').indexOf(invQ) !== -1; });
        if (prodQ) rows = rows.filter(function (inv) {
            return (inv.products || []).some(function (p) { return String(p.name || '').indexOf(prodQ) !== -1; });
        });
        if (!rows.length) {
            body.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:25px;color:var(--text-gray);">فاکتوری یافت نشد.</td></tr>';
            return;
        }
        body.innerHTML = rows.map(function (inv, i) {
            var prods = (inv.products || []).map(function (p) {
                var unit = p.unit_label || (p.unit === 'carton' ? 'کارتن' : 'بسته');
                return esc(p.name || '') + (p.quantity ? ' <span style="color:var(--text-gray);font-size:11px;">' + toFa(p.quantity) + ' ' + unit + '</span>' : '');
            }).join('<br>');
            return '<tr>'
                + '<td>' + toFa(i + 1) + '</td>'
                + '<td>' + toFa(inv.invoice_number ? '#' + inv.invoice_number : '') + '</td>'
                + '<td style="min-width:170px;">' + (prods || '—') + '</td>'
                + '<td>' + faDate(inv.date) + '</td>'
                + '<td>' + faNum(inv.amount) + '</td>'
                + '<td class="green">' + faNum(inv.paid) + '</td>'
                + '<td class="' + (Number(inv.remaining || 0) > 0 ? 'red' : 'green') + '">' + faNum(inv.remaining) + '</td>'
                + '<td>' + esc(inv.method || '---') + '</td>'
                + '<td>' + statusBadge(inv.status, ORDER_STATUS) + '</td>'
                + '<td><button class="btn-secondary btn-sm print-sale-invoice" data-id="' + inv.id + '"><i class="fas fa-print"></i> چاپ</button></td>'
                + '</tr>';
        }).join('');
    };

    DistributorPanel.prototype.renderPersonChecks = function (checks) {
        var rec = $id('personChecksReceived');
        var paid = $id('personChecksPaid');
        if (rec) {
            if (!checks.length) {
                rec.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text-gray);">چکی ثبت نشده است.</td></tr>';
            } else {
                rec.innerHTML = checks.map(function (ch, i) {
                    return '<tr>'
                        + '<td>' + toFa(i + 1) + '</td>'
                        + '<td>' + esc(ch.check_number || '---') + '</td>'
                        + '<td>' + faNum(ch.amount) + '</td>'
                        + '<td>' + faDate(ch.issue_date) + '</td>'
                        + '<td>' + faDate(ch.due_date) + '</td>'
                        + '<td>' + statusBadge(ch.status, CHECK_STATUS) + '</td>'
                        + '</tr>';
                }).join('');
            }
        }
        if (paid) {
            paid.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text-gray);">چک پرداختی برای این شخص ثبت نشده است.</td></tr>';
        }
    };

    DistributorPanel.prototype.loadPersonDetail = function (customerId, fromDate, toDate) {
        var me = this;
        if (!customerId) return;
        var q = '/reports/person/?customer_id=' + encodeURIComponent(customerId);
        if (fromDate) q += '&from_date=' + encodeURIComponent(fromDate);
        if (toDate) q += '&to_date=' + encodeURIComponent(toDate);
        apiGet(q).then(function (res) {
            if (res.success && res.data) {
                me.reportState.person = res.data;
                me.reportState.personId = customerId;
                var info = res.data.info || {};
                var title = $id('personDetailTitle');
                if (title) title.innerHTML = '<i class="fas fa-folder-open" style="color:var(--mustard-yellow);"></i> پرونده کامل - ' + esc(info.name || '');
                var infoBox = $id('personInfoContent');
                if (infoBox) infoBox.innerHTML = me.renderPersonInfo(info, res.data.purchases || []);
                me.renderPersonPurchases(res.data.purchases || []);
                me.renderPersonItems($id('itemsFromDate').value, $id('itemsToDate').value);
                me.renderPersonInvoices(res.data.invoices || []);
                me.renderPersonChecks(res.data.checks || []);
                var box = $id('personDetailBox');
                if (box) {
                    box.classList.remove('active');
                    box.classList.add('active');
                }
                me.reportMsg('✅ پرونده شخص بارگذاری شد.', 'success');
            } else {
                me.reportMsg('⚠️ خطا در دریافت پرونده شخص — ' + errMsg(res), 'error');
            }
        });
    };

    DistributorPanel.prototype.reloadPersonForActiveTab = function () {
        var activeTab = document.querySelector('.person-sub-content.active');
        var from = '', to = '';
        if (activeTab) {
            var inputs = activeTab.querySelectorAll('input[type="date"]');
            if (inputs[0]) from = inputs[0].value;
            if (inputs[1]) to = inputs[1].value;
        }
        this.loadPersonDetail(this.reportState.personId, from, to);
    };

    // ---------------- لیست بدهکاران ----------------
    DistributorPanel.prototype.loadDebtorsReport = function (fromDate, toDate, searchText) {
        var me = this;
        var el = $id('debtorList');
        if (el) el.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-gray);"><i class="fas fa-spinner fa-spin" style="font-size:40px;display:block;margin-bottom:12px;"></i>در حال بارگذاری...</div>';
        var params = [];
        if (fromDate) params.push('from_date=' + encodeURIComponent(fromDate));
        if (toDate) params.push('to_date=' + encodeURIComponent(toDate));
        me.reportState.debtorSearch = searchText || '';
        if (me.reportState.debtorSearch) params.push('search=' + encodeURIComponent(me.reportState.debtorSearch));
        var q = '/reports/debtors/' + (params.length ? '?' + params.join('&') : '');
        apiGet(q).then(function (res) {
            if (res.success && res.data) {
                me.reportState.debtors = res.data.debtors || [];
                me.reportState.debtorPage = 1;
                me.renderDebtorsReport(res.data);
                me.reportMsg('✅ گزارش بدهکاران به‌روزرسانی شد.', 'success');
            } else {
                me.reportState.debtors = [];
                me.renderDebtorsReport(null);
                me.reportMsg('⚠️ خطا در دریافت گزارش بدهکاران — ' + errMsg(res), 'error');
            }
        });
    };

    DistributorPanel.prototype.renderDebtorPagination = function () {
        var pageSize = 10;
        var total = this.reportState.debtors.length;
        var pages = Math.max(1, Math.ceil(total / pageSize));
        var page = this.reportState.debtorPage;
        if (page > pages) page = pages;
        if (page < 1) page = 1;
        this.reportState.debtorPage = page;
        var el = $id('debtorPagination');
        if (!el) return;
        var html = '';
        if (pages > 1) {
            html += '<button class="prev-btn" data-page="' + (page > 1 ? page - 1 : 1) + '">قبلی</button>';
            for (var i = 1; i <= pages; i++) {
                html += '<button class="' + (i === page ? 'active' : '') + '" data-page="' + i + '">' + toFa(i) + '</button>';
            }
            html += '<button class="next-btn" data-page="' + (page < pages ? page + 1 : pages) + '">بعدی</button>';
        }
        html += '<span class="pagination-info">' + toFa(total) + ' بدهکار</span>';
        el.innerHTML = html;
    };

    DistributorPanel.prototype.renderDebtorsReport = function (data) {
        var el = $id('debtorList');
        if (!el) return;
        var totalCount = data ? Number(data.total_debtors || 0) : 0;
        var totalAmount = data ? Number(data.total_debt_amount || 0) : 0;
        var html = '<div class="info-grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr));margin-bottom:16px;">'
            + '<div class="info-card" style="margin:0;"><div class="label">تعداد بدهکاران</div><div class="value red">' + toFa(totalCount) + ' نفر</div></div>'
            + '<div class="info-card" style="margin:0;"><div class="label">مجموع بدهی</div><div class="value red">' + toman(totalAmount) + '</div></div>'
            + '</div>';
        if (!this.reportState.debtors.length) {
            html += '<div style="text-align:center;padding:40px;color:var(--text-gray);">بدهکاری ثبت نشده است.</div>';
        } else {
            var pageSize = 10;
            var total = this.reportState.debtors.length;
            var pages = Math.max(1, Math.ceil(total / pageSize));
            var page = this.reportState.debtorPage;
            if (page > pages) page = pages;
            if (page < 1) page = 1;
            this.reportState.debtorPage = page;
            var start = (page - 1) * pageSize;
            var slice = this.reportState.debtors.slice(start, start + pageSize);
            html += slice.map(function (d) {
                return '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 16px;background:rgba(255,255,255,0.03);border:1px solid rgba(231,76,60,0.25);border-radius:10px;margin-bottom:8px;">'
                    + '<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">'
                    + '<i class="fas fa-user-tag" style="font-size:26px;color:#e74c3c;"></i>'
                    + '<div><strong style="color:var(--text-light);display:block;">' + esc(d.name || '—') + '</strong>'
                    + '<span style="color:var(--text-gray);font-size:12px;">' + esc(d.phone || '—') + ' • بدهی: <span style="color:#e74c3c;font-weight:600;">' + toman(d.total_debt) + '</span>' + (d.open_tickets ? ' • تیکت باز: ' + toFa(d.open_tickets) : '') + '</span></div>'
                    + '</div>'
                    + '<button class="btn-secondary btn-sm view-debtor" data-id="' + d.id + '"><i class="fas fa-search-dollar"></i> جزئیات حسابداری</button>'
                    + '</div>';
            }).join('');
            this.renderDebtorPagination();
        }
        el.innerHTML = html;
    };

    DistributorPanel.prototype.openDebtorDetail = function (id) {
        var debtor = null;
        for (var i = 0; i < this.reportState.debtors.length; i++) {
            if (String(this.reportState.debtors[i].id) === String(id)) { debtor = this.reportState.debtors[i]; break; }
        }
        if (!debtor) return;
        var title = $id('debtorDetailTitle');
        if (title) title.innerHTML = '<i class="fas fa-exclamation-triangle" style="color:#e74c3c;"></i> جزئیات حسابداری - ' + esc(debtor.name || '');
        var checksHtml = '';
        if ((debtor.checks || []).length) {
            checksHtml = '<div style="background:rgba(255,255,255,0.03);padding:10px 14px;border-radius:10px;margin-top:8px;"><span style="color:var(--text-gray);">چک‌های نقد نشده: </span><span style="color:var(--mustard-yellow);font-weight:600;">' + toman(debtor.total_checks) + '</span></div>';
        }
        var infoBox = $id('debtorInfoContent');
        if (infoBox) {
            infoBox.innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;background:rgba(231,76,60,0.05);padding:14px;border-radius:10px;border:1px solid rgba(231,76,60,0.2);">'
                + '<div><span style="color:var(--text-gray);">نام:</span> <span style="color:var(--text-light);font-weight:600;">' + esc(debtor.name || '—') + '</span></div>'
                + '<div><span style="color:var(--text-gray);">شماره تماس:</span> <span style="color:var(--text-light);">' + esc(debtor.phone || '—') + '</span></div>'
                + '<div><span style="color:var(--text-gray);">کد ملی:</span> <span style="color:var(--text-light);">' + esc(debtor.national_id || '—') + '</span></div>'
                + '<div><span style="color:var(--text-gray);">تعداد سفارشات:</span> <span style="color:var(--text-light);">' + toFa(debtor.orders_count) + '</span></div>'
                + '<div><span style="color:var(--text-gray);">تیکت‌های باز:</span> <span style="color:var(--text-light);">' + toFa(debtor.open_tickets) + '</span></div>'
                + '<div><span style="color:var(--text-gray);">مجموع بدهی:</span> <span style="color:#e74c3c;font-size:20px;font-weight:700;">' + toman(debtor.total_debt) + '</span></div>'
                + '</div>' + checksHtml;
        }
        var invBody = $id('debtorInvoicesBody');
        if (invBody) {
            var runningMap = this._runningBalanceMap();
            if (!(debtor.invoices || []).length) {
                invBody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:20px;color:var(--text-gray);">فاکتور معوقی در این بازه یافت نشد.</td></tr>';
            } else {
            invBody.innerHTML = debtor.invoices.map(function (inv, idx) {
                var running = runningMap[inv.id] !== undefined ? runningMap[inv.id] : (inv.running_balance != null ? inv.running_balance : inv.remaining);
                return '<tr>'
                    + '<td>' + toFa(idx + 1) + '</td>'
                    + '<td>' + toFa(inv.invoice_number ? '#' + inv.invoice_number : '') + '</td>'
                        + '<td>' + faDate(inv.date) + '</td>'
                        + '<td>' + faNum(inv.amount) + '</td>'
                        + '<td>' + faNum(inv.paid) + '</td>'
                        + '<td class="red">' + faNum(inv.remaining) + '</td>'
                        + '<td class="red" style="font-weight:700;">' + faNum(running) + '</td>'
                        + '<td>' + statusBadge(inv.status, ORDER_STATUS) + '</td>'
                        + '</tr>';
                }).join('');
            }
        }
        var box = $id('debtorDetailBox');
        if (box) {
            box.classList.remove('active');
            box.classList.add('active');
        }
    };

    // ---------------- گزارش عمومی ----------------
    DistributorPanel.prototype.renderReportProductSelect = function () {
        var sel = $id('reportProductFilter');
        if (!sel) return;
        var current = sel.value;
        sel.innerHTML = '<option value="all">همه کالاها</option>' + this.products.map(function (p) {
            return '<option value="' + p.id + '">' + esc(p.name || ('محصول #' + p.id)) + '</option>';
        }).join('');
        if (current) sel.value = current;
    };

    DistributorPanel.prototype.loadGeneralReport = function () {
        var me = this;
        var from = ($id('reportFromDate') || {}).value || '';
        var to = ($id('reportToDate') || {}).value || '';
        var product = ($id('reportProductFilter') || {}).value || 'all';
        var invNum = (($id('reportInvoiceNumber') || {}).value || '').trim();
        var saleType = ($id('reportSaleType') || {}).value || 'all';
        if (from && to && from > to) {
            me.reportMsg('⚠️ تاریخ شروع نباید از تاریخ پایان بزرگتر باشد.', 'error');
            return;
        }
        var body = $id('reportSalesTable') ? $id('reportSalesTable').querySelector('tbody') : null;
        if (body) body.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:25px;color:var(--text-gray);"><i class="fas fa-spinner fa-spin"></i> در حال بارگذاری...</td></tr>';
        var params = [];
        if (from) params.push('from_date=' + encodeURIComponent(from));
        if (to) params.push('to_date=' + encodeURIComponent(to));
        if (product && product !== 'all') params.push('product_id=' + encodeURIComponent(product));
        if (invNum) params.push('invoice_number=' + encodeURIComponent(invNum));
        if (saleType && saleType !== 'all') params.push('sale_type=' + encodeURIComponent(saleType));
        apiGet('/reports/invoices/' + (params.length ? '?' + params.join('&') : '')).then(function (res) {
            var rows = (res.success && Array.isArray(res.data)) ? res.data : [];
            me.reportState.generalRows = rows;
            me.renderGeneralReport(rows);
            if (!res.success) me.reportMsg('⚠️ خطا در دریافت گزارش عمومی — ' + errMsg(res), 'error');
        });
    };

    DistributorPanel.prototype.renderGeneralReport = function (rows) {
        var me = this;
        var runningMap = me._runningBalanceMap();
        var purchaseRunning = {};
        var byDistributor = {};
        (Array.isArray(me.purchases) ? me.purchases : []).forEach(function (p) {
            var key = String(p.distributor != null ? p.distributor : (p.distributor_name || 'unknown'));
            (byDistributor[key] || (byDistributor[key] = [])).push(p);
        });
        Object.keys(byDistributor).forEach(function (key) {
            byDistributor[key].sort(function (a, b) {
                var da = new Date(a.created_at || 0).getTime();
                var db = new Date(b.created_at || 0).getTime();
                return (da - db) || (Number(a.id || 0) - Number(b.id || 0));
            });
            var run = 0;
            byDistributor[key].forEach(function (p) {
                if (String(p.status || '') !== 'REJECTED' && String(p.status || '') !== 'CANCELLED') {
                    run += Math.max(Number(p.remaining_amount != null ? p.remaining_amount : 0), 0);
                }
                purchaseRunning[p.id] = run;
            });
        });
        var today = new Date();
        today.setHours(0, 0, 0, 0);
        var startOfWeek = new Date(today);
        startOfWeek.setDate(today.getDate() - ((today.getDay() + 6) % 7));

        var daily = 0, weekly = 0, monthly = 0, yearly = 0;
        rows.forEach(function (r) {
            var amt = Number(r.amount || 0);
            var d = new Date(String(r.date));
            if (String(r.date) === isoDate(today)) daily += amt;
            if (d.getTime() >= startOfWeek.getTime()) weekly += amt;
            if (d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth()) monthly += amt;
            if (d.getFullYear() === today.getFullYear()) yearly += amt;
        });

        var setCard = function (id, val, label) {
            var el = $id(id);
            if (el) el.innerHTML = '<div class="label">' + label + '</div><div class="value gold">' + toman(val) + '</div>';
        };
        setCard('reportDailySales', daily, 'فروش روزانه');
        setCard('reportWeeklySales', weekly, 'فروش هفتگی');
        setCard('reportMonthlySales', monthly, 'فروش ماهانه');
        setCard('reportYearlySales', yearly, 'فروش سالانه');

        var saleBody = $id('reportSalesTable') ? $id('reportSalesTable').querySelector('tbody') : null;
        var salePag = $id('reportSalesPagination');
        if (saleBody) {
            if (!rows.length) {
                saleBody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:25px;color:var(--text-gray);">فاکتوری با این فیلترها یافت نشد.</td></tr>';
                if (salePag) salePag.innerHTML = '';
            } else {
                var perS = 10;
                var totalPagesS = Math.max(1, Math.ceil(rows.length / perS));
                if (me.reportState.genSalesPage > totalPagesS) me.reportState.genSalesPage = totalPagesS;
                if (me.reportState.genSalesPage < 1) me.reportState.genSalesPage = 1;
                var curS = me.reportState.genSalesPage;
                var startS = (curS - 1) * perS;
                var pageRows = rows.slice(startS, startS + perS);

                saleBody.innerHTML = pageRows.map(function (r, idx) {
                    var i = startS + idx;
                    return '<tr><td>' + toFa(i + 1) + '</td>' +
                        '<td>' + toFa(r.invoice_number ? '#' + r.invoice_number : '') + '</td>' +
                        '<td>' + esc(r.customer_name || '—') + '</td>' +
                        '<td>' + faDate(r.date) + '</td>' +
                        '<td>' + faNum(r.amount) + '</td>' +
                        '<td class="' + (Number(r.remaining || 0) > 0 ? 'red' : 'green') + '">' + faNum(r.remaining) + '</td>' +
                        '<td style="font-weight:700;color:' + (Number(runningMap[r.id] || 0) > 0 ? '#e74c3c' : 'inherit') + ';">' + faNum(runningMap[r.id] != null ? runningMap[r.id] : r.remaining) + '</td>' +
                        '<td>' + statusBadge(r.status, ORDER_STATUS) + '</td>' +
                        '<td><button class="btn-secondary btn-sm print-sale-invoice" data-id="' + r.id + '">چاپ</button></td></tr>';
                }).join('');

                if (salePag) {
                    if (totalPagesS <= 1) {
                        salePag.innerHTML = '';
                    } else {
                        var phtmlS = '<button class="prev-btn" ' + (curS === 1 ? 'disabled' : '') + ' data-page="' + (curS - 1) + '">قبلی</button>';
                        for (var ps = 1; ps <= totalPagesS; ps++) {
                            phtmlS += '<button class="' + (ps === curS ? 'active' : '') + '" data-page="' + ps + '">' + faNum(ps) + '</button>';
                        }
                        phtmlS += '<button class="next-btn" ' + (curS === totalPagesS ? 'disabled' : '') + ' data-page="' + (curS + 1) + '">بعدی</button>';
                        salePag.innerHTML = phtmlS;
                        salePag.querySelectorAll('button[data-page]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                var page = Number(this.getAttribute('data-page'));
                                if (page >= 1 && page <= totalPagesS && page !== curS) {
                                    me.reportState.genSalesPage = page;
                                    me.renderGeneralReport(rows);
                                }
                            });
                        });
                    }
                }
            }
        }

        var purBody = $id('purchaseReportBody');
        var purPag = $id('reportPurchasesPagination');
        if (purBody) {
            if (!me.purchases.length) {
                purBody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:20px;color:var(--text-gray);">خریدی از شرکت ثبت نشده است.</td></tr>';
                if (purPag) purPag.innerHTML = '';
            } else {
                var perP = 10;
                var totalPagesP = Math.max(1, Math.ceil(me.purchases.length / perP));
                if (me.reportState.genPurchasesPage > totalPagesP) me.reportState.genPurchasesPage = totalPagesP;
                if (me.reportState.genPurchasesPage < 1) me.reportState.genPurchasesPage = 1;
                var curP = me.reportState.genPurchasesPage;
                var startP = (curP - 1) * perP;
                var pagePurchases = me.purchases.slice(startP, startP + perP);

                purBody.innerHTML = pagePurchases.map(function (p, idx) {
                    var i = startP + idx;
                    return '<tr><td>' + toFa(i + 1) + '</td>' +
                        '<td>#' + esc(p.id) + '</td>' +
                        '<td>' + faDateTime(p.created_at) + '</td>' +
                        '<td>' + toman(p.total_amount) + '</td>' +
                        '<td style="font-weight:700;color:' + (Number(purchaseRunning[p.id] || 0) > 0 ? '#e74c3c' : 'inherit') + ';">' + toman(purchaseRunning[p.id] != null ? purchaseRunning[p.id] : (p.remaining_amount || 0)) + '</td>' +
                        '<td>' + statusBadge(p.status, PURCHASE_STATUS) + '</td>' +
                        '<td><button class="btn-secondary btn-sm print-purchase-invoice" data-id="' + p.id + '">چاپ</button></td></tr>';
                }).join('');

                if (purPag) {
                    if (totalPagesP <= 1) {
                        purPag.innerHTML = '';
                    } else {
                        var phtmlP = '<button class="prev-btn" ' + (curP === 1 ? 'disabled' : '') + ' data-page="' + (curP - 1) + '">قبلی</button>';
                        for (var pp = 1; pp <= totalPagesP; pp++) {
                            phtmlP += '<button class="' + (pp === curP ? 'active' : '') + '" data-page="' + pp + '">' + faNum(pp) + '</button>';
                        }
                        phtmlP += '<button class="next-btn" ' + (curP === totalPagesP ? 'disabled' : '') + ' data-page="' + (curP + 1) + '">بعدی</button>';
                        purPag.innerHTML = phtmlP;
                        purPag.querySelectorAll('button[data-page]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                var page = Number(this.getAttribute('data-page'));
                                if (page >= 1 && page <= totalPagesP && page !== curP) {
                                    me.reportState.genPurchasesPage = page;
                                    me.renderGeneralReport(rows);
                                }
                            });
                        });
                    }
                }
            }
        }
    };

    DistributorPanel.prototype.exportGeneralCsv = function () {
        var rows = [['شماره', 'تاریخ', 'مشتری', 'مبلغ فاکتور', 'پرداخت شده', 'مانده', 'نوع پرداخت', 'وضعیت']];
        this.reportState.generalRows.forEach(function (r) {
            rows.push([r.invoice_number ? '#' + r.invoice_number : '', r.date, r.customer_name, r.amount, r.paid, r.remaining, r.method, r.status]);
        });
        if (!this.reportState.generalRows.length) {
            this.reportMsg('⚠️ گزارشی برای خروجی وجود ندارد.', 'warning');
            return;
        }
        this.downloadCsv('general-report.csv', rows, 'reportMsg');
    };

    // ================================================================
    // اتصال رویدادها
    // ================================================================
    DistributorPanel.prototype.bindings = function () {
        var me = this;

        // منو
        document.querySelectorAll('.menu-item[data-section]').forEach(function (mi) {
            mi.addEventListener('click', function () {
                me.showSection(mi.getAttribute('data-section'));
            });
        });

        // منوی موبایل (سایدبار کشویی)
        var menuToggleBtn = $id('menuToggleBtn');
        var sidebarOverlay = $id('sidebarOverlay');
        var mainSidebar = $id('mainSidebar') || document.querySelector('.panel-sidebar');
        function openMobileSidebar() {
            if (mainSidebar) mainSidebar.classList.add('open');
            if (sidebarOverlay) sidebarOverlay.classList.add('active');
        }
        function closeMobileSidebar() {
            if (mainSidebar) mainSidebar.classList.remove('open');
            if (sidebarOverlay) sidebarOverlay.classList.remove('active');
        }
        if (menuToggleBtn) {
            menuToggleBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                if (mainSidebar && mainSidebar.classList.contains('open')) closeMobileSidebar();
                else openMobileSidebar();
            });
        }
        if (sidebarOverlay) {
            sidebarOverlay.addEventListener('click', closeMobileSidebar);
        }
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') closeMobileSidebar();
        });

        // خروج (پاکسازی کامل نشست)
        var lo = $id('logoutBtn');
        if (lo) {
            lo.addEventListener('click', function () {
                if (window.__loggingOut) return;
                if (!confirm('آیا از خروج از حساب کاربری مطمئن هستید؟')) return;
                window.__loggingOut = true;
                if (typeof logout === 'function') {
                    try { logout(); return; } catch (e) {}
                }
                [
                    'access_token', 'refresh_token',
                    'zamaniCurrentUser', 'zamaniUserLoggedIn',
                    'zamaniSavedInfo', 'zamaniSavedPriceList',
                    'zz_pending_save_prompt', 'saveInfoPromptCard',
                    'zamaniCart', 'zamaniTrackingOrderId', 'pendingCouponCode'
                ].forEach(function(k){ try { localStorage.removeItem(k); } catch (e) {} });
                window.location.href = 'log.html';
            });
        }

        // دکمه ضربدر: فقط از پنل خارج می‌شود (بدون خروج از حساب)
        var cp = $id('closePanelBtn');
        if (cp) {
            cp.addEventListener('click', function () {
                window.location.href = 'index.html';
            });
        }

        // فیلتر بازه نمودار مالی داشبورد
        var fcf = $id('financialChartFilter');
        if (fcf) {
            fcf.addEventListener('change', function () {
                me.loadDashboardChart(this.value);
                me.renderDashboardTotalSales();
            });
        }

        // ---------- خرید ----------
        var nb = $id('newPurchaseBtn');
        if (nb) {
            nb.addEventListener('click', function () {
                var form = $id('purchaseForm');
                form.style.display = form.style.display === 'none' ? 'block' : 'none';
                if (form.style.display === 'block') {
                    document.querySelector('#purchaseProductsContainer').innerHTML = '';
                    document.querySelector('#purchaseProductsContainer').appendChild(me._purchaseRow());
                    me.recalcPurchase();
                    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            });
        }
        var addP = $id('addPurchaseProductBtn');
        if (addP) addP.addEventListener('click', function () {
            document.querySelector('#purchaseProductsContainer').appendChild(me._purchaseRow());
            me.recalcPurchase();
        });
        var subP = $id('submitPurchaseBtn');
        if (subP) subP.addEventListener('click', function () { me.submitPurchase(); });
        var canP = $id('cancelPurchaseBtn');
        if (canP) canP.addEventListener('click', function () { $id('purchaseForm').style.display = 'none'; });
        var apf = $id('applyPurchaseFilterBtn');
        if (apf) apf.addEventListener('click', function () {
            me.renderPurchases($id('purchaseProductSearch').value, $id('purchaseFromDateFilter').value, $id('purchaseToDateFilter').value);
        });
        var pps = $id('purchaseProductSearch');
        if (pps) {
            pps.addEventListener('keyup', function (e) {
                if (e.key === 'Enter') {
                    me.renderPurchases(pps.value, $id('purchaseFromDateFilter').value, $id('purchaseToDateFilter').value);
                }
            });
        }
        var rpf = $id('resetPurchaseFilterBtn');
        if (rpf) rpf.addEventListener('click', function () {
            $id('purchaseProductSearch').value = '';
            $id('purchaseFromDateFilter').value = '';
            $id('purchaseToDateFilter').value = '';
            jalaliSync();
            me.renderPurchases();
        });

        document.addEventListener('click', function (e) {
            var t = e.target.closest('.view-purchase-invoice');
            if (t) me.openPurchaseInvoice(Number(t.getAttribute('data-id')));
            var ppi = e.target.closest('.print-purchase-invoice');
            if (ppi) me.printPurchaseInvoice(Number(ppi.getAttribute('data-id')));
            var p = e.target.closest('.print-sale-invoice');
            if (p) me.openSaleInvoice(Number(p.getAttribute('data-id')));
            var c = e.target.closest('.print-check');
            if (c) me.printCheck(Number(c.getAttribute('data-id')));
            var cc = e.target.closest('.cash-check');
            if (cc) {
                var chkId = Number(cc.getAttribute('data-id'));
                if (confirm('آیا از اعلام نقد شدن این چک و کسر مبلغ آن از بدهی مشتری مطمئن هستید؟')) {
                    apiPost('/finance/checks/' + chkId + '/cash_check/', {}).then(function (res) {
                        if (res.success) {
                            me.loadChecks();
                            me.loadTransactions();
                            me.loadCustomers();
                            me.loadDashboard();
                        } else {
                            alert(errMsg(res) || 'خطا در نقد کردن چک.');
                        }
                    });
                }
            }
            var ai = e.target.closest('.approve-customer-invoice');
            if (ai) me.approveCustomerInvoice(Number(ai.getAttribute('data-id')));
            var ri = e.target.closest('.reject-customer-invoice');
            if (ri) me.rejectCustomerInvoice(Number(ri.getAttribute('data-id')));
            var abp = e.target.closest('.approve-balance-payment');
            if (abp) me.approveBalancePayment(abp.getAttribute('data-id'));
            var rbp = e.target.closest('.reject-balance-payment');
            if (rbp) me.rejectBalancePayment(rbp.getAttribute('data-id'));
        });

        // روش پرداخت خرید از شرکت: رسید فقط برای روش‌های دستی الزامی است
        var ppm = $id('purchasePaymentMethod');
        var prg = $id('purchaseReceiptGroup');
        function syncPurchaseReceipt() {
            if (!ppm || !prg) return;
            prg.style.display = ppm.value === 'BALANCE' ? 'none' : 'block';
        }
        if (ppm) {
            ppm.addEventListener('change', syncPurchaseReceipt);
            syncPurchaseReceipt();
        }
        var pri = $id('purchaseReceipts');
        if (pri) pri.addEventListener('change', function () {
            var prev = $id('purchaseReceiptPreview');
            if (!prev) return;
            prev.textContent = Array.prototype.map.call(this.files || [], function (f) { return f.name; }).join('، ');
        });

        // بستن باکس‌ها با دکمه‌های close-detail-btn
        document.querySelectorAll('.close-detail-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var target = btn.getAttribute('data-target');
                if (target) {
                    var el = $id(target);
                    if (el) el.style.display = 'none';
                } else {
                    var box = btn.closest('[class*="-detail-box"], .ticket-detail, [id$="Box"], .profile-detail-box');
                    if (box) box.style.display = 'none';
                }
            });
        });

        // ---------- فروش (فقط فیلتر و تاریخچه) ----------
        var asc = $id('applySaleFilter');
        if (asc) asc.addEventListener('click', function () {
            me.renderOrders($id('saleSearchInvoice').value, $id('saleSearchName').value, $id('saleFromDate').value, $id('saleToDate').value);
        });
        var rsc = $id('resetSaleFilter');
        if (rsc) rsc.addEventListener('click', function () {
            $id('saleSearchInvoice').value = '';
            $id('saleSearchName').value = '';
            $id('saleFromDate').value = '';
            $id('saleToDate').value = '';
            jalaliSync();
            me.renderOrders();
        });

        // ---------- مشتریان ----------
        var sac = $id('showAddCustomerBtn');
        if (sac) {
            sac.addEventListener('click', function () {
                var form = $id('addCustomerForm');
                var open = form.style.display !== 'block';
                sac.textContent = open ? 'بستن فرم' : 'افزودن مشتری جدید';
                sac.innerHTML = '';
                sac.appendChild(document.createTextNode(open ? '✕ بستن فرم' : '+ افزودن مشتری جدید'));
                form.style.display = open ? 'block' : 'none';
                me._resetCustomerUIPrices();
                if (open) form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
        }
        document.addEventListener('input', function (e) {
            var inp = e.target.closest ? e.target.closest('.price-grid-input') : null;
            if (!inp || inp.closest('#modalPriceGrid')) return;
            var pid = Number(inp.getAttribute('data-id'));
            var v = (window.AmountInput ? window.AmountInput.parse(inp.value) : Number(String(inp.value||'').replace(/[^0-9]/g,''))) || 0;
            var row = inp.closest('.price-grid-row');
            if (v > 0 && me.productsById[pid]) {
                me.pendingCustomerPrices[pid] = { name: me.productsById[pid].name, price: v };
                if (row) row.classList.add('filled');
            } else {
                delete me.pendingCustomerPrices[pid];
                if (row) row.classList.remove('filled');
            }
        });
        document.addEventListener('change', function (e) {
            var t = e.target.closest ? (e.target.closest('.modal-discount-toggle') || e.target.closest('.product-discount-toggle')) : null;
            if (!t) return;
            var row = t.closest('.price-grid-row') || t.closest('.product-item-row');
            if (!row) return;
            var di = row.querySelector('.modal-discount-input') || row.querySelector('.product-discount-input');
            if (di) {
                di.disabled = !t.checked;
                if (t.checked) {
                    di.focus();
                } else {
                    di.value = '';
                }
            }
        });
        var snc = $id('saveNewCustomerBtn');
        if (snc) snc.addEventListener('click', function () { me.submitNewCustomer(); });
        var cac = $id('cancelAddCustomerBtn');
        if (cac) cac.addEventListener('click', function () { $id('addCustomerForm').style.display = 'none'; });

        var scc = $id('searchCustomerBtn');
        if (scc) scc.addEventListener('click', function () { me.renderCustomerList($id('customerSearchInput').value); });
        var sperson = $id('personSearchInput'); // (گزارش اشخاص)
        var sci = $id('customerSearchInput');

        document.addEventListener('click', function (e) {
            var vc = e.target.closest('.view-customer');
            if (vc) me.openCustomerProfile(Number(vc.getAttribute('data-id')));
            var mc = e.target.closest('.msg-customer');
            if (mc) me.openCustomerMsgModal(Number(mc.getAttribute('data-id')));
            var dc = e.target.closest('.view-customer-debt');
            if (dc) me.openCustomerDebt(Number(dc.getAttribute('data-id')));
            var sp = e.target.closest('.set-customer-price');
            if (sp) me.openSetPriceModal(Number(sp.getAttribute('data-id')));
        });

        var cpb = $id('closeProfileBtn');
        if (cpb) cpb.addEventListener('click', function () { $id('customerProfileBox').style.display = 'none'; });

        // تب‌های پروفایل مشتری
        document.querySelectorAll('.profile-tabs .tab-btn').forEach(function (tb) {
            tb.addEventListener('click', function () {
                document.querySelectorAll('.profile-tabs .tab-btn').forEach(function (x) { x.classList.remove('active'); });
                tb.classList.add('active');
                var tab = tb.getAttribute('data-tab');
                ['profile-info', 'profile-ledger', 'profile-checks'].forEach(function (id) {
                    var el = $id(id);
                    if (el) el.classList.toggle('active', tab === id);
                });
            });
        });
        var alf = $id('applyLedgerFilter');
        if (alf) alf.addEventListener('click', function () {
            if (me.activeCustomerId) me.renderLedger(me.activeCustomerId);
        });
        var rlf = $id('resetLedgerFilter');
        if (rlf) rlf.addEventListener('click', function () {
            $id('ledgerFromDate').value = '';
            $id('ledgerToDate').value = '';
            jalaliSync();
            if (me.activeCustomerId) me.renderLedger(me.activeCustomerId);
        });

        // ---------- تیکت‌ها ----------
        var nt = $id('newTicketBtn');
        if (nt) {
            nt.addEventListener('click', function () {
                var form = $id('ticketForm');
                var open = form.style.display !== 'block';
                form.style.display = open ? 'block' : 'none';
                if (open) form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
        }
        var st = $id('submitTicketBtn');
        if (st) st.addEventListener('click', function () { me.submitNewTicket(); });
        var ct = $id('cancelTicketBtn');
        if (ct) ct.addEventListener('click', function () {
            $id('ticketForm').style.display = 'none';
            me.resetTicketRecipientPicker();
        });

        // انتخاب نوع گیرنده تیکت (منشی / مشتری) + جستجوی مشتریان زیرمجموعه
        var rt = $id('ticketRecipientType');
        if (rt) rt.addEventListener('change', function () {
            var picker = $id('ticketCustomerPicker');
            var isCustomer = this.value === 'customer';
            picker.style.display = isCustomer ? 'block' : 'none';
            if (!isCustomer) me.resetTicketRecipientPicker();
        });

        var csearch = $id('ticketCustomerSearch');
        if (csearch) {
            csearch.addEventListener('input', function () {
                me.renderTicketCustomerResults(this.value);
            });
            csearch.addEventListener('focus', function () {
                me.renderTicketCustomerResults(this.value);
            });
        }

        // بستن لیست نتایج با کلیک بیرون
        document.addEventListener('click', function (e) {
            var box = $id('ticketCustomerResults');
            if (box && box.style.display === 'block' &&
                !e.target.closest('#ticketCustomerPicker')) {
                box.style.display = 'none';
            }
            var vt = e.target.closest('.view-ticket');
            if (vt) me.openTicket(Number(vt.getAttribute('data-id')));
            var at = e.target.closest('.answer-ticket');
            if (at) {
                me.activeTicketId = Number(at.getAttribute('data-id'));
                me.openTicketReplyModal();
            }
            var clt = e.target.closest('.close-ticket');
            if (clt) me.closeTicket(Number(clt.getAttribute('data-id')));
        });

        var cd = $id('closeDetailBtn');
        if (cd) cd.addEventListener('click', function () { $id('ticketDetail').style.display = 'none'; });

        var atf = $id('applyTicketFilter');
        if (atf) atf.addEventListener('click', function () {
            me.renderTickets($id('ticketTypeFilter').value, $id('ticketStatusFilter').value, $id('ticketSearchName').value);
        });
        var rtf = $id('resetTicketFilter');
        if (rtf) rtf.addEventListener('click', function () {
            $id('ticketTypeFilter').value = 'all';
            $id('ticketStatusFilter').value = 'all';
            $id('ticketSearchName').value = '';
            me.renderTickets();
        });

        // پاسخ به تیکت (مودال)
        var srm = $id('sendReplyModalBtn');
        if (srm) srm.addEventListener('click', function () { me.sendTicketReply(); });
        var crm = $id('cancelReplyModalBtn');
        if (crm) crm.addEventListener('click', function () { $id('ticketReplyModal').style.display = 'none'; });
        var rmr = $id('replyModalText');
        if (rmr) rmr.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) me.sendTicketReply();
        });

        // ---------- چک‌ها ----------
        var sac2 = $id('showAddCheckBtn');
        if (sac2) {
            sac2.addEventListener('click', function () {
                var form = $id('addCheckForm');
                if (!form) return;
                var open = !form.classList.contains('active');
                var toggleBtn = $id('showAddCheckBtn');
                if (toggleBtn) toggleBtn.innerHTML = open ? '<i class="fas fa-check"></i> بستن فرم' : '<i class="fas fa-plus"></i> افزودن چک جدید';
                form.classList.toggle('active', open);
                if (open) {
                    var today = new Date();
                    var plus30 = new Date(today.getTime() + 30 * 86400000);
                    var rd = $id('checkReceiveDate');
                    var dd = $id('checkDueDate');
                    if (rd) rd.value = isoDate(today);
                    if (dd) dd.value = isoDate(plus30);
                    jalaliSync();
                    var mb = $id('addCheckMsg');
                    if (mb) mb.innerHTML = '';
                    var fl = $id('checkFileList');
                    if (fl) fl.innerHTML = '';
                    var fi = $id('checkFile');
                    if (fi) fi.value = '';
                    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            });
        }
        var saveC = $id('saveCheckBtn');
        if (saveC) saveC.addEventListener('click', function () { me.submitCheck(); });
        var cancelC = $id('cancelAddCheckBtn');
        if (cancelC) cancelC.addEventListener('click', function () {
            var form = $id('addCheckForm');
            if (form) form.classList.remove('active');
            var toggleBtn = $id('showAddCheckBtn');
            if (toggleBtn) toggleBtn.innerHTML = '<i class="fas fa-plus"></i> افزودن چک جدید';
        });
        var scf = $id('searchCheckBtn');
        if (scf) scf.addEventListener('click', function () {
            me.checksQuery = $id('checkSearchInput').value || '';
            me.checksPage = 1;
            me.renderChecks();
        });
        var csi = $id('checkSearchInput');
        if (csi) {
            csi.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') {
                    me.checksQuery = csi.value || '';
                    me.checksPage = 1;
                    me.renderChecks();
                }
            });
            csi.addEventListener('input', function () {
                if (!csi.value) {
                    me.checksQuery = '';
                    me.checksPage = 1;
                    me.renderChecks();
                }
            });
        }
        var cf = $id('checkFile');
        if (cf) cf.addEventListener('change', function () {
            var list = $id('checkFileList');
            if (!list) return;
            list.innerHTML = '';
            var files = cf.files || [];
            if (files.length) {
                var names = [];
                for (var fi2 = 0; fi2 < files.length; fi2++) names.push(esc(files[fi2].name));
                list.innerHTML = '<div class="check-file-name">📎 ' + names.join(', ') + '</div>';
            }
        });

        // ---------- ارتباط با مشتریان (پیامک + یادآوری) ----------
        var sss = $id('sendSingleSmsBtn');
        if (sss) sss.addEventListener('click', function () {
            var d = $id('singleSmsDialog');
            var b = $id('bulkSmsDialog');
            if (b) b.classList.remove('active');
            if (d) {
                d.classList.toggle('active');
                var r = $id('singleSmsResult');
                if (r) r.innerHTML = '';
            }
        });
        var sbs = $id('sendBulkSmsBtn');
        if (sbs) sbs.addEventListener('click', function () {
            var d = $id('bulkSmsDialog');
            var s = $id('singleSmsDialog');
            if (s) s.classList.remove('active');
            if (d) {
                d.classList.toggle('active');
                var r = $id('bulkSmsResult');
                if (r) r.innerHTML = '';
            }
        });
        var srb = $id('setReminderBtn');
        if (srb) srb.addEventListener('click', function () {
            var w = $id('reminderTableWrap');
            if (!w) return;
            var open = w.style.display !== 'block';
            w.style.display = open ? 'block' : 'none';
            if (open) {
                me.renderReminderCustomerSelect();
                me.loadReminders();
                w.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        });
        var css1 = $id('closeSingleSmsDialog');
        if (css1) css1.addEventListener('click', function () { $id('singleSmsDialog').classList.remove('active'); });
        var ccs1 = $id('cancelSingleSmsDialog');
        if (ccs1) ccs1.addEventListener('click', function () { $id('singleSmsDialog').classList.remove('active'); });
        var css2 = $id('closeBulkSmsDialog');
        if (css2) css2.addEventListener('click', function () { $id('bulkSmsDialog').classList.remove('active'); });
        var ccs2 = $id('cancelBulkSmsDialog');
        if (ccs2) ccs2.addEventListener('click', function () { $id('bulkSmsDialog').classList.remove('active'); });
        var ssa = $id('sendSingleSmsBtnAction');
        if (ssa) ssa.addEventListener('click', function () { me.sendSingleSms(); });
        var sba = $id('sendBulkSmsBtnAction');
        if (sba) sba.addEventListener('click', function () { me.sendBulkSms(); });
        var svr = $id('saveReminderBtn');
        if (svr) svr.addEventListener('click', function () { me.submitReminder(); });
        document.addEventListener('click', function (e) {
            var dn = e.target.closest('.done-reminder');
            if (dn) me.doneReminder(Number(dn.getAttribute('data-id')), dn.getAttribute('data-done') === '1');
            var dr = e.target.closest('.delete-reminder');
            if (dr && confirm('آیا از حذف این یادآوری مطمئن هستید؟')) me.deleteReminder(Number(dr.getAttribute('data-id')));
            var mn = e.target.closest('.mark-notif-read');
            if (mn) me.markNotificationRead(Number(mn.getAttribute('data-id')));
            var np = e.target.closest('#notifPagination button[data-page]');
            if (np && !np.disabled) {
                me._notifPage = Number(np.getAttribute('data-page')) || 1;
                me.renderNotifications();
            }
        });

        // ---------- گزارشات ----------
        document.querySelectorAll('.person-sub-tabs .sub-tab-btn').forEach(function (tb) {
            tb.addEventListener('click', function () {
                document.querySelectorAll('.person-sub-tabs .sub-tab-btn').forEach(function (x) { x.classList.remove('active'); });
                tb.classList.add('active');
                document.querySelectorAll('.person-sub-content').forEach(function (c) { c.classList.remove('active'); });
                var el = $id(tb.getAttribute('data-subtab'));
                if (el) el.classList.add('active');
            });
        });
        var spb = $id('searchPersonBtn');
        if (spb) spb.addEventListener('click', function () { me.searchPeople($id('personSearchInput').value); });
        var psi = $id('personSearchInput');
        if (psi) psi.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') me.searchPeople(psi.value);
        });
        var cpd = $id('closePersonDetail');
        if (cpd) cpd.addEventListener('click', function () {
            var box = $id('personDetailBox');
            if (box) box.classList.remove('active');
        });
        var apf = $id('applyPurchaseFilter');
        if (apf) apf.addEventListener('click', function () { me.reloadPersonForActiveTab(); });
        var rpf = $id('resetPurchaseFilter');
        if (rpf) rpf.addEventListener('click', function () {
            $id('purchaseFromDate').value = '';
            $id('purchaseToDate').value = '';
            jalaliSync();
            me.reloadPersonForActiveTab();
        });
        var aif = $id('applyItemsFilter');
        if (aif) aif.addEventListener('click', function () {
            me.renderPersonItems($id('itemsFromDate').value, $id('itemsToDate').value);
        });
        var rif = $id('resetItemsFilter');
        if (rif) rif.addEventListener('click', function () {
            $id('itemsFromDate').value = '';
            $id('itemsToDate').value = '';
            jalaliSync();
            me.renderPersonItems('', '');
        });
        var aipf = $id('applyInvoicePersonFilter');
        if (aipf) aipf.addEventListener('click', function () { me.reloadPersonForActiveTab(); });
        var ripf = $id('resetInvoicePersonFilter');
        if (ripf) ripf.addEventListener('click', function () {
            $id('invoicePersonFromDate').value = '';
            $id('invoicePersonToDate').value = '';
            jalaliSync();
            me.reloadPersonForActiveTab();
        });
        var pis = $id('personInvoiceSearch');
        if (pis) pis.addEventListener('input', function () {
            me.renderPersonInvoices((me.reportState.person && me.reportState.person.invoices) || []);
        });
        var pps = $id('personProductSearch');
        if (pps) pps.addEventListener('input', function () {
            me.renderPersonInvoices((me.reportState.person && me.reportState.person.invoices) || []);
        });
        var plist = $id('personList');
        if (plist) plist.addEventListener('click', function (e) {
            var viewBtn = e.target.closest('.view-person-report');
            if (viewBtn) {
                me.loadPersonDetail(viewBtn.getAttribute('data-id'), '', '');
                return;
            }
            var pageBtn = e.target.closest('button[data-page]');
            if (pageBtn) {
                me.reportState.personPage = Number(pageBtn.getAttribute('data-page')) || 1;
                me.renderPersonList(me.reportState.personRows || []);
            }
        });
        var dl = $id('debtorList');
        if (dl) dl.addEventListener('click', function (e) {
            var btn = e.target.closest('.view-debtor');
            if (btn) me.openDebtorDetail(Number(btn.getAttribute('data-id')));
        });
        var adf = $id('applyDebtorFilter');
        if (adf) adf.addEventListener('click', function () {
            var from = $id('debtorFromDate').value;
            var to = $id('debtorToDate').value;
            if (from && to && from > to) { me.reportMsg('⚠️ تاریخ شروع نباید از تاریخ پایان بزرگتر باشد.', 'error'); return; }
            me.loadDebtorsReport(from, to, me.reportState.debtorSearch);
        });
        var rdf = $id('resetDebtorFilter');
        if (rdf) rdf.addEventListener('click', function () {
            $id('debtorFromDate').value = '';
            $id('debtorToDate').value = '';
            jalaliSync();
            me.loadDebtorsReport('', '', me.reportState.debtorSearch);
        });
        var ads = $id('applyDebtorSearch');
        if (ads) ads.addEventListener('click', function () {
            me.reportState.debtorSearch = $id('debtorSearchInput').value.trim();
            me.loadDebtorsReport($id('debtorFromDate').value, $id('debtorToDate').value, me.reportState.debtorSearch);
        });
        var dsi = $id('debtorSearchInput');
        if (dsi) dsi.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                me.reportState.debtorSearch = dsi.value.trim();
                me.loadDebtorsReport($id('debtorFromDate').value, $id('debtorToDate').value, me.reportState.debtorSearch);
            }
        });
        var rds = $id('resetDebtorSearch');
        if (rds) rds.addEventListener('click', function () {
            $id('debtorSearchInput').value = '';
            me.reportState.debtorSearch = '';
            me.loadDebtorsReport($id('debtorFromDate').value, $id('debtorToDate').value, '');
        });
        var dp = $id('debtorPagination');
        if (dp) dp.addEventListener('click', function (e) {
            var btn = e.target.closest('button[data-page]');
            if (!btn) return;
            var page = Number(btn.getAttribute('data-page'));
            if (!page || page === me.reportState.debtorPage) return;
            me.reportState.debtorPage = page;
            me.renderDebtorsReport({
                total_debtors: me.reportState.debtors.length,
                total_debt_amount: me.reportState.debtors.reduce(function (s, d) { return s + Number(d.total_debt || 0); }, 0)
            });
        });
        var aff = $id('applyFinancialFilter');
        if (aff) aff.addEventListener('click', function () {
            me.financialState.period = $id('financialPeriod').value;
            me.financialState.from = $id('financialFrom').value;
            me.financialState.to = $id('financialTo').value;
            me.financialState.customerName = $id('financeCustomerSearch').value.trim();
            me.financialState.invoiceNumber = $id('financeInvoiceSearch').value.trim();
            me.loadFinancialData();
        });
        var rff = $id('resetFinancialFilter');
        if (rff) rff.addEventListener('click', function () {
            $id('financialPeriod').value = 'month';
            $id('financialFrom').value = '';
            $id('financialTo').value = '';
            $id('financeCustomerSearch').value = '';
            $id('financeInvoiceSearch').value = '';
            me.financialState = { period: 'month', from: '', to: '', granularity: me.financialState.granularity, customerName: '', invoiceNumber: '' };
            jalaliSync();
            me.loadFinancialData();
        });
        var fcs = $id('financeCustomerSearch');
        if (fcs) fcs.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { var b = $id('applyFinancialFilter'); if (b) b.click(); }
        });
        var fis = $id('financeInvoiceSearch');
        if (fis) fis.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { var b = $id('applyFinancialFilter'); if (b) b.click(); }
        });
        var efb = $id('exportFinancialBtn');
        if (efb) efb.addEventListener('click', function () { me.exportFinancialCsv(); });
        var vdb = $id('viewDebtorsBtn');
        if (vdb) vdb.addEventListener('click', function () {
            var box = $id('debtorBox');
            if (!box) return;
            box.classList.toggle('active');
            if (box.classList.contains('active')) {
                var dm = $id('debtorMsg');
                if (dm) dm.innerHTML = '';
                var sb = $id('settlementBox');
                if (sb) sb.classList.remove('active');
                if (me.financialData) me.renderFinancialDebtors(me.financialData.debtors);
            }
        });
        var cdb = $id('closeDebtorBtn');
        if (cdb) cdb.addEventListener('click', function () {
            var box = $id('debtorBox');
            if (box) box.classList.remove('active');
        });
        var vsb = $id('viewDistributorSettlementBtn');
        if (vsb) vsb.addEventListener('click', function () {
            var box = $id('settlementBox');
            if (!box) return;
            box.classList.toggle('active');
            if (box.classList.contains('active')) {
                var db = $id('debtorBox');
                if (db) db.classList.remove('active');
                var dm = $id('debtorMsg');
                if (dm) dm.innerHTML = '';
                if (me.financialData) me.renderFinancialSettlements(me.financialData.settlements);
            }
        });
        var csb = $id('closeSettlementBtn');
        if (csb) csb.addEventListener('click', function () {
            var box = $id('settlementBox');
            if (box) box.classList.remove('active');
        });
        var fcf = $id('financialChartFilter');
        if (fcf) fcf.addEventListener('change', function () {
            me.financialState.granularity = fcf.value;
            me.loadFinancialData();
        });

        jalaliEnhance();
        document.addEventListener('click', function () {
            document.querySelectorAll('.jcal-pop.open').forEach(function (pop) { pop.classList.remove('open'); });
        });

        // ---------- مانده حساب ----------
        var cardCust = $id('cardSettlementDebt');
        var cardComp = $id('cardSettlementCompanyDebt');
        var boxCust = $id('customerBalanceBox');
        var boxComp = $id('companyBalanceBox');
        if (cardCust && cardComp) {
            cardCust.addEventListener('click', function () {
                cardCust.classList.add('active');
                cardCust.style.border = '2px solid var(--mustard-yellow)';
                cardCust.style.background = 'rgba(212,160,23,0.12)';
                cardComp.classList.remove('active');
                cardComp.style.border = '2px solid transparent';
                cardComp.style.background = 'rgba(255,255,255,0.03)';
                if (boxCust) boxCust.style.display = 'block';
                if (boxComp) boxComp.style.display = 'none';
            });
            cardComp.addEventListener('click', function () {
                cardComp.classList.add('active');
                cardComp.style.border = '2px solid var(--mustard-yellow)';
                cardComp.style.background = 'rgba(212,160,23,0.12)';
                cardCust.classList.remove('active');
                cardCust.style.border = '2px solid transparent';
                cardCust.style.background = 'rgba(255,255,255,0.03)';
                if (boxComp) boxComp.style.display = 'block';
                if (boxCust) boxCust.style.display = 'none';
            });
        }
        var abs = $id('applyBalanceSearchBtn');
        if (abs) {
            abs.addEventListener('click', function () {
                me.customerBalancePage = 1;
                me.companyBalancePage = 1;
                var sVal = $id('balanceSearchInput') ? $id('balanceSearchInput').value : '';
                var fVal = $id('balanceFromDate') ? $id('balanceFromDate').value : '';
                var tVal = $id('balanceToDate') ? $id('balanceToDate').value : '';
                me.renderBalance(sVal, fVal, tVal);
            });
        }
        var rbs = $id('resetBalanceSearchBtn');
        if (rbs) {
            rbs.addEventListener('click', function () {
                if ($id('balanceSearchInput')) $id('balanceSearchInput').value = '';
                if ($id('balanceFromDate')) $id('balanceFromDate').value = '';
                if ($id('balanceToDate')) $id('balanceToDate').value = '';
                jalaliSync();
                me.customerBalancePage = 1;
                me.companyBalancePage = 1;
                me.renderBalance();
            });
        }
        var bsi = $id('balanceSearchInput');
        if (bsi) {
            bsi.addEventListener('keyup', function (e) {
                if (e.key === 'Enter') {
                    me.customerBalancePage = 1;
                    me.companyBalancePage = 1;
                    var fVal = $id('balanceFromDate') ? $id('balanceFromDate').value : '';
                    var tVal = $id('balanceToDate') ? $id('balanceToDate').value : '';
                    me.renderBalance(bsi.value, fVal, tVal);
                }
            });
        }

        // ---------- تخفیف‌ها ----------
        var dst = $id('discountScopeType');
        var dpg = $id('discountProductGroup');
        if (dst && dpg) {
            dst.addEventListener('change', function () {
                dpg.style.display = this.value === 'PRODUCT' ? 'block' : 'none';
                if (this.value === 'ALL') {
                    var p = $id('discountProduct');
                    if (p) p.value = '';
                }
            });
        }

        var dcs = $id('discountCustomerSearch');
        if (dcs) {
            var dcsTimer = null;
            dcs.addEventListener('input', function () {
                clearTimeout(dcsTimer);
                dcsTimer = setTimeout(function () {
                    me.renderDiscountCustomerResults(dcs.value);
                }, 250);
            });
            dcs.addEventListener('focus', function () {
                me.renderDiscountCustomerResults(this.value);
            });
        }
        document.addEventListener('click', function (e) {
            var box = $id('discountCustomerResults');
            if (box && box.style.display === 'block' && !e.target.closest('#discountCustomerSearch') && !e.target.closest('#discountCustomerResults')) {
                box.style.display = 'none';
            }
        });

        var ad = $id('showAddDiscountBtn');
        if (ad) {
            ad.addEventListener('click', function () {
                var me2 = me;
                var form = $id('discountForm');
                if (!form) return;
                var open = form.style.display !== 'block';
                form.style.display = open ? 'block' : 'none';
                var tb = $id('showAddDiscountBtn');
                if (tb) tb.innerHTML = open ? '<i class="fas fa-x"></i> بستن فرم' : '<i class="fas fa-plus"></i> تخفیف جدید';
                if (open) {
                    me2.editingDiscountId = null;
                    me2.resetDiscountCustomerPicker();
                    var p = $id('discountProduct');
                    if (p) p.value = '';
                    var pc = $id('discountPercent');
                    if (pc) pc.value = '';
                    var cd = $id('discountCode');
                    if (cd) cd.value = '';
                    var sd2 = $id('discountStartDate');
                    var ed2 = $id('discountEndDate');
                    if (sd2) sd2.value = isoDate(new Date());
                    var plus30d = new Date(new Date().getTime() + 30 * 86400000);
                    if (ed2) ed2.value = isoDate(plus30d);
                    jalaliSync();
                    resetDiscountAllField();
                    var m = $id('discountFormMsg');
                    if (m) m.innerHTML = '';
                    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            });
        }
        var sd = $id('saveDiscountBtn');
        if (sd) sd.addEventListener('click', function () { me.submitDiscount(); });
        var allCb = $id('discountAllProducts');
        if (allCb) allCb.addEventListener('change', syncDiscountAllField);
        var prodSel = $id('discountProduct');
        if (prodSel) prodSel.addEventListener('change', function () {
            if (allCb) allCb.checked = (this.value === '__ALL__');
            syncDiscountAllField();
        });
        var cdd = $id('cancelDiscountBtn');
        if (cdd) cdd.addEventListener('click', function () {
            $id('discountForm').style.display = 'none';
            me.editingDiscountId = null;
            me.resetDiscountCustomerPicker();
            var tb = $id('showAddDiscountBtn');
            if (tb) tb.innerHTML = '<i class="fas fa-plus"></i> تخفیف جدید';
        });
        document.addEventListener('click', function (e) {
            var dd = e.target.closest('.delete-discount');
            if (dd && confirm('آیا از حذف این کد تخفیف مطمئن هستید؟')) me.deleteDiscount(Number(dd.getAttribute('data-id')));
        });

        // ---------- تنظیمات ----------
        var ep = $id('editProfileBtn');
        if (ep) ep.addEventListener('click', function () {
            var m = $id('profileModalResult');
            if (m) m.textContent = '';
            me.renderSettings();
            $id('profileModal').style.display = 'flex';
        });
        var sp = $id('saveProfileBtn');
        if (sp) sp.addEventListener('click', function () { me.saveProfile(); });
        var cp = $id('cancelProfileBtn');
        if (cp) cp.addEventListener('click', function () { $id('profileModal').style.display = 'none'; });
        var ec = $id('editCardBtn');
        if (ec) ec.addEventListener('click', function () {
            me.renderSettings();
            var m = $id('cardModalResult');
            if (m) m.textContent = '';
            $id('cardModal').style.display = 'flex';
        });
        var sc = $id('saveCardBtn');
        if (sc) sc.addEventListener('click', function () { me.savePaymentCard(); });
        var cc = $id('cancelCardBtn');
        if (cc) cc.addEventListener('click', function () { $id('cardModal').style.display = 'none'; });
        var cpe = $id('changePasswordBtn');
        if (cpe) cpe.addEventListener('click', function () {
            $id('oldPassword').value = '';
            $id('newPassword').value = '';
            $id('confirmPassword').value = '';
            var m = $id('passwordModalResult');
            if (m) { m.textContent = ''; m.style.color = '#e74c3c'; }
            $id('passwordModal').style.display = 'flex';
        });
        var spw = $id('savePasswordBtn');
        if (spw) spw.addEventListener('click', function () { me.changePassword(); });
        var cpw = $id('cancelPasswordBtn');
        if (cpw) cpw.addEventListener('click', function () { $id('passwordModal').style.display = 'none'; });
        $id('cancelMsgBtn').addEventListener('click', function () { $id('customerMsgModal').style.display = 'none'; });
        var smg = $id('sendMsgBtn');
        if (smg) smg.addEventListener('click', function () { me.sendCustomerMsg(); });
        var cdm = $id('closeDebtModal');
        if (cdm) cdm.addEventListener('click', function () { $id('debtModal').style.display = 'none'; });

        var spm = $id('savePriceModalBtn');
        if (spm) spm.addEventListener('click', function () { me.saveCustPriceModal(); });
        document.addEventListener('click', function (e) {
            var dp = e.target.closest('.delete-modal-price');
            if (dp && confirm('آیا از حذف این قیمت دستی مطمئن هستید؟')) me.deleteModalPrice(Number(dp.getAttribute('data-id')));
        });
        var cpm = $id('cancelPriceModalBtn');
        if (cpm) cpm.addEventListener('click', function () { $id('setPriceModal').style.display = 'none'; });

        // نمایش/عدم نمایش رمزها
        document.querySelectorAll('.toggle-password').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var target = $id(btn.getAttribute('data-target'));
                if (!target) return;
                var isPassword = target.type === 'password';
                target.type = isPassword ? 'text' : 'password';
                btn.querySelector('i').className = isPassword ? 'fas fa-eye-slash' : 'fas fa-eye';
            });
        });

        // دکمه‌های فیلد گزارش فروش به مشتریان / خرید از شرکت
        var grsBtn = $id('genReportSalesBtn');
        var grpBtn = $id('genReportPurchasesBtn');
        var grsWrap = $id('genReportSalesWrap');
        var grpWrap = $id('genReportPurchasesWrap');
        if (grsBtn && grpBtn) {
            grsBtn.addEventListener('click', function () {
                grsBtn.className = 'btn-primary tab-sub-btn active';
                grpBtn.className = 'btn-secondary tab-sub-btn';
                if (grsWrap) grsWrap.style.display = 'block';
                if (grpWrap) grpWrap.style.display = 'none';
            });
            grpBtn.addEventListener('click', function () {
                grpBtn.className = 'btn-primary tab-sub-btn active';
                grsBtn.className = 'btn-secondary tab-sub-btn';
                if (grpWrap) grpWrap.style.display = 'block';
                if (grsWrap) grsWrap.style.display = 'none';
            });
        }

        // تب‌های گزارشات
        document.querySelectorAll('.report-tabs .tab-btn').forEach(function (tb) {
            tb.addEventListener('click', function () {
                document.querySelectorAll('.report-tabs .tab-btn').forEach(function (x) { x.classList.remove('active'); });
                tb.classList.add('active');
                var tab = tb.getAttribute('data-tab');
                ['report-debtors', 'report-people', 'report-general'].forEach(function (id) {
                    var el = $id(id);
                    if (el) el.classList.toggle('active', tab === id);
                });
                if (tab === 'report-debtors') me.loadDebtorsReport($id('debtorFromDate').value, $id('debtorToDate').value, me.reportState.debtorSearch || '');
                if (tab === 'report-people') me.loadPersonList();
                if (tab === 'report-general') me.loadGeneralReport();
            });
        });

        // گزارش بدهکاران (سرور) + خروجی عمومی
        var applyReportF = $id('applyReportFilter');
        if (applyReportF) applyReportF.addEventListener('click', function () {
            me.reportState.genSalesPage = 1;
            me.reportState.genPurchasesPage = 1;
            me.loadGeneralReport();
        });
        var resetReportF = $id('resetReportFilter');
        if (resetReportF) resetReportF.addEventListener('click', function () {
            $id('reportFromDate').value = '';
            $id('reportToDate').value = '';
            var pf = $id('reportProductFilter');
            if (pf) pf.value = 'all';
            var in2 = $id('reportInvoiceNumber');
            if (in2) in2.value = '';
            var st2 = $id('reportSaleType');
            if (st2) st2.value = 'all';
            me.reportState.genSalesPage = 1;
            me.reportState.genPurchasesPage = 1;
            me.loadGeneralReport();
        });
        var exportExcel = $id('exportReportExcel');
        if (exportExcel) exportExcel.addEventListener('click', function () {
            me.exportGeneralCsv();
        });

        var closeDebtor = $id('closeDebtorDetail');
        if (closeDebtor) closeDebtor.addEventListener('click', function () {
            var box = $id('debtorDetailBox');
            if (box) box.classList.remove('active');
        });
    };

    // جستجوی مشتری با Enter
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
            var t = e.target;
            if (t && t.id === 'customerSearchInput') {
                var panel = window.__distributorPanel;
                if (panel) panel.renderCustomerList(t.value);
            }
        }
    });

    // ================================================================
    // راه‌اندازی
    // ================================================================
    window.DistributorPanel = DistributorPanel;

    var started = false;
    var start = function () {
        if (started) return;
        started = true;
        var panel = new DistributorPanel();
        window.__distributorPanel = panel;
        panel.init();
    };

    document.addEventListener('DOMContentLoaded', start);
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        start();
    }
})();
