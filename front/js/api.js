// ========================================
// ZAMANI API CONFIG - نسخه نهایی
// ========================================

// بک‌اند محلی می‌تواند روی 8001 (run_project.bat) یا 8000 (AGENTS.md) اجرا شود.
// هر دو پورت امتحان می‌شوند تا پنل روی هر دو حالت کار کند.
function _localApiBases() {
    return ['http://127.0.0.1:8001/api', 'http://127.0.0.1:8000/api'];
}

function _isLocalHost() {
    const hostname = window.location.hostname || '';
    return window.location.protocol === 'file:' ||
        hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0';
}

const API_CANDIDATES = _isLocalHost()
    ? _localApiBases()
    : [window.location.origin + '/api'];

function _detectApiBase() {
    return API_CANDIDATES[0];
}

// API_URL در طول اجرا توسط _fetchApi قابل تغییر است (سوییچ خودکار بین 8000/8001)
let API_URL = _detectApiBase();
let _apiBaseConfirmed = API_CANDIDATES.length < 2;

// اگر اولین درخواست با خطای شبکه روبه‌رو شد، پورت دیگر را امتحان می‌کند
async function _fetchApi(buildUrl, options) {
    let lastError = null;

    for (let attempt = 0; attempt < API_CANDIDATES.length; attempt++) {
        const base = API_URL;
        try {
            const response = await fetch(buildUrl(base), options);
            _apiBaseConfirmed = true;
            return response;
        } catch (error) {
            lastError = error;
            if (_apiBaseConfirmed) throw error;

            const index = API_CANDIDATES.indexOf(API_URL);
            const next = API_CANDIDATES[(index + 1) % API_CANDIDATES.length];
            if (next === API_URL) throw error;

            console.warn(`⚠️ API در ${base} پاسخ نداد؛ تلاش با ${next}`);
            API_URL = next;
        }
    }

    throw lastError || new Error('API unreachable');
}

// ========================================
// TOKEN MANAGEMENT
// ========================================

function getAccessToken() {
    return localStorage.getItem("access_token");
}

function getRefreshToken() {
    return localStorage.getItem("refresh_token");
}

function saveTokens(access, refresh = null) {
    localStorage.setItem("access_token", access);
    if (refresh) {
        localStorage.setItem("refresh_token", refresh);
    }
}

function clearTokens() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
}

// ========================================
// ERROR HELPERS
// ========================================

// پیام خوانا از هر شکل پاسخی که سرور ممکن است بدهد
// (JSON استاندارد DRF، متن ساده، یا صفحه HTML خطای Django)
function _messageFromPayload(payload, depth = 0) {
    if (payload == null || depth > 4) return '';
    if (typeof payload === 'string') return payload.trim().slice(0, 300);
    if (Array.isArray(payload)) {
        for (const item of payload) {
            const msg = _messageFromPayload(item, depth + 1);
            if (msg) return msg;
        }
        return '';
    }
    if (typeof payload === 'object') {
        for (const key of ['detail', 'error', 'message', 'non_field_errors']) {
            if (payload[key]) {
                const msg = _messageFromPayload(payload[key], depth + 1);
                if (msg) return msg;
            }
        }
        for (const key of Object.keys(payload)) {
            const msg = _messageFromPayload(payload[key], depth + 1);
            if (msg) return msg;
        }
    }
    return '';
}

function _extractHtmlError(text) {
    if (!text) return '';
    try {
        const doc = new DOMParser().parseFromString(text, 'text/html');
        const exc = doc.querySelector('pre.exception_value');
        if (exc && exc.textContent.trim()) return exc.textContent.trim().slice(0, 220);
        const title = doc.querySelector('title');
        if (title && title.textContent.trim()) {
            return title.textContent.replace(/\s+/g, ' ').trim().slice(0, 180);
        }
    } catch (e) { /* noop */ }
    return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
}

async function _parseApiResponse(response) {
    if (response.status === 204) {
        return { data: null };
    }
    let text = '';
    try {
        text = await response.text();
    } catch (e) {
        text = '';
    }
    if (!text) {
        return { data: response.ok ? {} : { error: 'پاسخی از سرور دریافت نشد.' } };
    }
    try {
        return { data: JSON.parse(text) };
    } catch (e) {
        // پاسخ HTML (خطای 500 جنگو، صفحه 404 سرور و …)
        return { data: { error: _extractHtmlError(text) } };
    }
}

// پیام خطای آماده برای نمایش به کاربر
function apiErrorText(response, fallback) {
    const base = fallback || 'خطا در انجام عملیات';
    const status = response && response.status;

    if (status === 0) return base + ' — ارتباط با سرور برقرار نشد.';
    if (status === 404) {
        return base + ' — این سرویس روی سرور پیدا نشد (نسخه سرور قدیمی است؛ بک‌اند را ری‌استارت کنید).';
    }
    if (status === 401) return base + ' — نشست شما منقضی شده است؛ دوباره وارد شوید.';

    const msg = _messageFromPayload(response && response.data);
    if (status === 403) return base + ' — ' + (msg || 'دسترسی مجاز نیست.');
    if (msg) return base + ' — ' + msg;
    return base + (status ? ' (کد ' + status + ')' : '');
}

// ========================================
// REFRESH TOKEN
// ========================================

async function refreshAccessToken() {
    const refresh = getRefreshToken();
    if (!refresh) {
        console.warn('❌ No refresh token available');
        return false;
    }

    try {
        const response = await _fetchApi(base => `${base}/accounts/refresh/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ refresh: refresh })
        });

        const parsed = await _parseApiResponse(response);
        const data = parsed.data || {};

        if (response.ok && data.access) {
            saveTokens(data.access, refresh);
            console.log('✅ Token refreshed successfully');
            return true;
        } else {
            console.error('❌ Refresh token failed:', data);
            clearTokens();
            if (!window.location.pathname.includes('log.html') &&
                !window.location.pathname.includes('index.html')) {
                window.location.href = 'log.html';
            }
            return false;
        }
    } catch (error) {
        console.error('❌ Refresh token error:', error);
        clearTokens();
        if (!window.location.pathname.includes('log.html') &&
            !window.location.pathname.includes('index.html')) {
            window.location.href = 'log.html';
        }
        return false;
    }
}

// ========================================
// API REQUEST
// ========================================

async function apiRequest(endpoint, options = {}) {
    let token = getAccessToken();

    const headers = { ...options.headers };

    // برای آپلود فایل (FormData) هدر Content-Type را مرورگر خودش تعیین می‌کند
    if (!(options.body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
    }

    if (token) {
        headers["Authorization"] = `Bearer ${token}`;
    }

    try {
        const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        const buildUrl = base => `${base}${cleanEndpoint}`;

        const response = await _fetchApi(buildUrl, {
            ...options,
            headers
        });

        // اگر 401 بود، سعی کن توکن رو Refresh کنی
        if (response.status === 401) {
            console.warn('⚠️ Token expired, attempting refresh...');
            const refreshed = await refreshAccessToken();

            if (refreshed) {
                token = getAccessToken();
                headers["Authorization"] = `Bearer ${token}`;

                const retryResponse = await _fetchApi(buildUrl, {
                    ...options,
                    headers
                });

                const retried = await _parseApiResponse(retryResponse);
                return {
                    success: retryResponse.ok,
                    status: retryResponse.status,
                    data: retried.data
                };
            } else {
                clearTokens();
                if (!window.location.pathname.includes('log.html') &&
                    !window.location.pathname.includes('index.html')) {
                    window.location.href = 'log.html';
                }
                return {
                    success: false,
                    status: 401,
                    data: { detail: 'Session expired. Please login again.' }
                };
            }
        }

        const parsed = await _parseApiResponse(response);

        return {
            success: response.ok,
            status: response.status,
            data: parsed.data
        };

    } catch (error) {
        console.error("API Error:", error);
        return {
            success: false,
            status: 0,
            data: { error: error.message || 'ارتباط با سرور برقرار نشد.' },
            error: error.message
        };
    }
}

// ========================================
// GET
// ========================================

async function apiGet(endpoint) {
    return await apiRequest(endpoint, {
        method: "GET"
    });
}

// ========================================
// POST
// ========================================

async function apiPost(endpoint, body = {}) {
    return await apiRequest(endpoint, {
        method: "POST",
        body: JSON.stringify(body)
    });
}

// ========================================
// UPLOAD (Multipart / FormData)
// ========================================

async function apiUpload(endpoint, formData) {
    return await apiRequest(endpoint, {
        method: "POST",
        body: formData
    });
}

// ========================================
// PUT
// ========================================

async function apiPut(endpoint, body = {}) {
    return await apiRequest(endpoint, {
        method: "PUT",
        body: JSON.stringify(body)
    });
}

// ========================================
// PATCH
// ========================================

async function apiPatch(endpoint, body = {}) {
    return await apiRequest(endpoint, {
        method: "PATCH",
        body: JSON.stringify(body)
    });
}

// ========================================
// DELETE
// ========================================

async function apiDelete(endpoint) {
    return await apiRequest(endpoint, {
        method: "DELETE"
    });
}

// ========================================
// PAGINATION HELPER
// ========================================

// همه صفحه‌های یک لیست صفحه‌بندی‌شده را پشت‌سرهم می‌خواند
// (DRF با PAGE_SIZE=20 لیست‌ها را صفحه‌بندی می‌کند)
async function apiGetAll(endpoint, options = {}) {
    const separator = endpoint.includes('?') ? '&' : '?';
    const pageParam = options.pageParam || 'page';
    const maxPages = options.maxPages || 40;
    const seen = [];
    let page = 1;
    let nextUrl = endpoint;

    while (nextUrl && page <= maxPages) {
        const response = await apiGet(nextUrl);
        if (!response.success) {
            return { success: false, status: response.status, data: response.data, results: seen };
        }
        const payload = response.data;
        if (Array.isArray(payload)) {
            return { success: true, status: response.status, data: payload, results: payload };
        }
        const results = (payload && (payload.results || payload.items || payload.data)) || [];
        seen.push(...results);
        if (payload && payload.next && results.length) {
            page += 1;
            nextUrl = page === 2
                ? endpoint + separator + pageParam + '=2'
                : endpoint + separator + pageParam + '=' + page;
        } else {
            nextUrl = null;
        }
    }

    return { success: true, status: 200, data: seen, results: seen };
}
