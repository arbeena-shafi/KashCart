// seller/javascript/dashboard.js

//authentication (dev only maybe im not sure)
import {
  requireUserOrRedirect,
  authFetch,
  clearUser
} from "./auth-client.js";

requireUserOrRedirect("/seller/html/login.html");

(function () {
  // small helper
  const $ = (s, ctx = document) => ctx.querySelector(s);
  const $$ = (s, ctx = document) => Array.from(ctx.querySelectorAll(s));

  // API base used by dashboard fetches.
  const API_BASE = window.__API_BASE__ || 'http://127.0.0.1:5001';

  // ---------- Small shared helpers (status-only, no payment) ----------
  function formatCurrency(v) {
    const n = Number(String(v || '').replace(/[^\d.-]/g, '')) || 0;
    return "₹ " + new Intl.NumberFormat('en-IN').format(Math.round(n));
  }

  // convert raw server status string -> canonical key we use in UI
  function canonicalFulfillment(s) {
    const t = String(s || '').trim().toLowerCase();

    // ===== 4 states only =====
    // default (new orders, placed, pending, paid) → PROCESSING
    if (!t) return 'processing';
    if (t === 'placed' || t === 'pending' || t.includes('paid')) return 'processing';

    // explicit
    if (t.includes('process')) return 'processing';
    if (t.includes('ship') || t === 'shipped') return 'shipped';
    if (t.includes('deliver') || t.includes('fulfill') || t === 'delivered' || t === 'fulfilled' || t === 'completed') return 'delivered';

    // anything cancelled/failed/refund → REFUNDED
    if (t.includes('cancel') || t.includes('fail') || t === 'refunded' || t.includes('refund')) return 'refunded';

    // fallback
    return 'processing';
  }

  // map canonical key -> the small class used in your dashboard table markup
  function mapStatusToBadgeClass(key) {
    const k = String(key || '').toLowerCase();
    if (k === 'delivered') return 'status-paid';      // green
    if (k === 'refunded')  return 'status-failed';    // red
    if (k === 'shipped')   return 'status-shipped';   // blue
    if (k === 'processing' || k === 'pending' || k === 'placed' || k === 'paid') return 'status-processing'; // orange
    return 'status-processing';
  }

  // friendly display label for canonical key (keeps wording consistent)
  const statusLabelMap = {
    processing: 'Processing',
    shipped: 'Shipped',
    delivered: 'Delivered',
    refunded: 'Refunded'
  };

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g,'&amp;')
      .replace(/</g,'&lt;')
      .replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;')
      .replace(/'/g,'&#39;');
  }

    // --- Global helper: jump to Products and auto-open Edit for a product ---
    window.__goEditProduct = function (id) {
      const target = String(id ?? '');
      try { sessionStorage.setItem('editProductId', target); } catch (e) {}
      const url = new URL('/seller/html/products.html', window.location.origin);
      url.searchParams.set('editId', target);    // products.js will open the Edit modal
      window.location.href = url.toString();
    };

  /* ===== Helper: render top-products into the main card (first 4 items) ===== */
  function renderMainTopProducts(products = []) {
    try {
      const mainList = document.querySelector('.top-products-card .top-products-list');
      if (!mainList) return;

      // If no products → show empty message but DO NOT break layout
      if (!Array.isArray(products) || products.length === 0) {
        mainList.innerHTML = `
          <li class="tp-empty" style="text-align:center; padding:12px; color:var(--muted); font-size:14px;">
            No top products yet.
          </li>
        `;
        return;
      }

      const slice = products.slice(0, 4);
      const numFmt = new Intl.NumberFormat('en-IN');

      // helpers
      function escapeHtmlAttr(s) {
        return String(s || '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      }
      function escapeHtml(s) {
        return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
      }
      function pickImage(p) {
        const raw = p && (p.image || p.thumbnail || p.imageUrl || p.img);
        const trimmed = raw && String(raw).trim();
        return trimmed || 'http://127.0.0.1:5001/images/category_images/placeholder.png';
      }
      function numberFmt(v) {
        try { return numFmt.format(Math.round(Number(v || 0))); } catch(e){ return String(v||0); }
      }

      mainList.innerHTML = ''; // safe to clear here because we will render server data

      slice.forEach(p => {
        const name = p.name || p.productName || p.title || 'Product';
        const imgUrl = pickImage(p);
        const sold = Number(p.units || p.sold || p.unitsSold || 0) || 0;
        const revenue = Number(p.revenue || p.totalRevenue || p.value || 0) || 0;

        const li = document.createElement('li');
        li.className = 'tp-item';

        li.innerHTML = `
          <div class="thumb-xs">
            <img
              src="${escapeHtmlAttr(imgUrl)}"
              alt="${escapeHtmlAttr(name)}"
              loading="lazy"
              decoding="async"
              onerror="this.onerror=null;this.src='http://127.0.0.1:5001/images/category_images/placeholder.png';"
            />
          </div>
          <div class="tp-meta">
            <div class="tp-name">${escapeHtml(name)}</div>
            <div class="tp-sub">Sold: <strong>${numberFmt(sold)}</strong></div>
          </div>
          <div class="tp-value">₹ ${numberFmt(revenue)}</div>
        `;
        mainList.appendChild(li);
      });
    } catch (err) {
      console.warn('renderMainTopProducts failed', err);
    }
  }

  async function fetchSellerOrderDetail(orderIdRaw) {
    let id = String(orderIdRaw || '').trim().replace(/^#/, '');
    if (!id.toUpperCase().startsWith('KASH-')) id = `KASH-${id}`;
    const res = await authFetch(`${API_BASE}/seller/orders/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`Order detail ${res.status}`);
    return await res.json();
  }

  function prettyAddress(addr = {}) {
    const bits = [
      addr.addressLine,
      addr.city,
      addr.pincode
    ].filter(Boolean);
    return bits.join(', ');
  }

  // make these available to other IIFEs
  window.fetchSellerOrderDetail = fetchSellerOrderDetail;
  window.prettyAddress = prettyAddress;
  window.canonicalFulfillment = canonicalFulfillment;
  window.mapStatusToBadgeClass = mapStatusToBadgeClass;
  window.statusLabelMap = statusLabelMap;

  // Wait until DOM ready
  document.addEventListener("DOMContentLoaded", () => {
    // -----------------------
    // Basic elements (safe getters)
    // -----------------------
    const logoutBtn = $("#logoutBtn");
    const searchBtn = $("#searchBtn");
    let ordersFilter = $("#ordersFilter");
    const ordersSectionSearchInput = $(".orders-section input[type='text']");
    const ordersTable = $(".orders-table");
    const ordersTableBody = ordersTable ? ordersTable.querySelector("tbody") : null;
    const exportBtn = $("#exportCSV");

    // ---- Seller account gate buttons (pending/blocked) ----
    const gateModal   = $("#accountGateModal");
    const gateMsg     = $("#accountGateMsg");
    const gateSupport = $("#accountGateSupport");
    const gateLogout  = $("#accountGateLogout");

    if (gateSupport) {
      gateSupport.addEventListener("click", (e) => {
        e.preventDefault();
        window.location.href = "/seller/html/support.html";
      });
    }
    if (gateLogout) {
      gateLogout.addEventListener("click", async (e) => {
        e.preventDefault();
        try {
          await fetch(`${API_BASE.replace(/\/+$/, '')}/auth/logout`, { method: 'POST', credentials: 'include' });
        } catch (_) { /* ignore */ }
        try { clearUser(); } catch (_) {}
        window.location.replace("/seller/html/login.html");
      });
    }

    // Insert today's date into the hero (exact location in your HTML)
    // Target: <div class="main-top-left"> ... <p class="muted"> ... <strong>Today: <!-- inject --></strong>
    // -----------------------
    (function placeDashboardDate() {
      try {
        const strongEl = document.querySelector('.main-top-left .muted strong');
        if (!strongEl) return;
        const opts = { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' };
        const pretty = new Date().toLocaleDateString(undefined, opts); // e.g. "Thu, Sep 25, 2025"
        // Keep the "Today:" label already present in markup and update the date after it
        // If the strong already contains "Today:" we append the date; otherwise we replace it sensibly.
        const current = strongEl.textContent || '';
        if (current.trim().toLowerCase().startsWith('today')) {
          strongEl.textContent = `Today: ${pretty}`;
        } else {
          // if markup changed, be conservative and put date only
          strongEl.textContent = pretty;
        }
      } catch (err) {
        console.warn('placeDashboardDate failed', err);
      }
    })();

    // -----------------------
    // Fetch backend stats and update KPI cards + quick summary (verbose & safe)
    // -----------------------
    async function loadDashboardStats() {
      const fmt = new Intl.NumberFormat('en-IN'); // Indian grouping/₹ style

      // small helper to show a toast fallback (non-intrusive)
      function showToastOnce(msg) {
        try {
          if (window.showToast) { window.showToast(msg, 2500); return; }
          console.info('TOAST:', msg);
        } catch (e) { console.info('TOAST-FALLBACK', msg); }
      }

      try {
        console.info('Fetching dashboard from', API_BASE + '/seller/dashboard?range=30');
        const res = await authFetch(`${API_BASE}/seller/dashboard?range=30`);

        // Log status for debugging
        console.info('Dashboard fetch status:', res.status, res.statusText);
        const txt = await res.text().catch(() => null);
        let data;
        try {
          data = txt ? JSON.parse(txt) : null;
        } catch (jsonErr) {
          console.error('Dashboard response not valid JSON:', txt);
          showToastOnce('Invalid dashboard response (see console).');
          return;
        }

        if (!res.ok) {
          console.warn('Dashboard fetch returned non-OK:', res.status, data);
          showToastOnce('Server returned error for dashboard; see console.');
          return;
        }

        console.info('Dashboard payload:', data);
        window.__dashboardInitialPayload = data;
        // cache topProducts for modal quick-open
        window.__dashboardTopProducts = (data && (data.topProducts || data.top_products)) ? (data.topProducts || data.top_products) : (window.__dashboardTopProducts || []);
        // render main top-products card (first 4) immediately from server payload (if present)
        try { renderMainTopProducts(window.__dashboardTopProducts || []); } catch(e){ console.warn('Failed to render main top products', e); }

        // ---------- update KPI elements ----------
        if (data && data.stats) {
          // value elements
          const salesEl = document.getElementById("kpiSales");
          const ordersEl = document.getElementById("kpiOrders");
          const custEl = document.getElementById("kpiCustomers");
          const prodEl = document.getElementById("kpiProducts");

          if (salesEl) {
            salesEl.textContent = "₹ " + fmt.format(Number(data.stats.sales || 0));
            salesEl.dataset.lastUpdated = new Date().toISOString();
          }
          if (ordersEl) {
            ordersEl.textContent = fmt.format(Number(data.stats.orders || 0));
            ordersEl.dataset.lastUpdated = new Date().toISOString();
          }
          if (custEl) {
            const cval = data.stats.totalCustomers ?? data.stats.totalCustomersCount ?? 0;
            custEl.textContent = fmt.format(Number(cval || 0));
            custEl.dataset.lastUpdated = new Date().toISOString();
          }
          if (prodEl) {
            const pval = data.stats.totalProducts ?? 0;
            prodEl.textContent = fmt.format(Number(pval || 0));
            prodEl.dataset.lastUpdated = new Date().toISOString();
          }

          // trend elements (backend may return null to indicate "no meaningful change")
          function setTrend(id, pct) {
            const el = document.getElementById(id);
            if (!el) return;
            // if backend didn't provide a numeric value, leave current markup as-is
            if (pct === null || pct === undefined || Number.isNaN(pct)) return;

            // show one decimal place
            const pretty = Math.abs(Number(pct)).toFixed(1);
            const sign = pct > 0 ? "+" : (pct < 0 ? "-" : "+");
            el.textContent = `${sign}${pretty}%`;

            // update classes
            el.classList.remove('positive', 'negative', 'neutral');
            if (pct > 0) el.classList.add('positive');
            else if (pct < 0) el.classList.add('negative');
            else el.classList.add('neutral');
          }

          setTrend('kpiSalesTrend', Number.isFinite(data.stats.salesPctChange) ? data.stats.salesPctChange : null);
          setTrend('kpiOrdersTrend', Number.isFinite(data.stats.ordersPctChange) ? data.stats.ordersPctChange : null);
          setTrend('kpiCustomersTrend', Number.isFinite(data.stats.customersPctChange) ? data.stats.customersPctChange : null);
          setTrend('kpiProductsTrend', Number.isFinite(data.stats.productsPctChange) ? data.stats.productsPctChange : null);

          /* ---------- update Quick Summary (right card) ---------- */
          try {
            // element references (match the IDs in your HTML)
            const elTodays = document.getElementById("summaryTodaysRevenue");
            const elAov = document.getElementById("summaryAOV");
            const elLow = document.getElementById("summaryLowStock");
            const elNewCust = document.getElementById("summaryNewCustomers");
            const elOrdersPerCust = document.getElementById("summaryOrdersPerCustomer");

            // formatters
            const numFmt = new Intl.NumberFormat('en-IN');
            const currencyFmt = v => "₹ " + numFmt.format(Math.round(Number(v || 0)));

            // Data sources (prefer quickSummary then fallback to stats)
            const quick = (data && data.quickSummary) ? data.quickSummary : {};
            const stats = (data && data.stats) ? data.stats : {};

            // Today's revenue (quickSummary.todaysRevenue preferred)
            const todays = quick.todaysRevenue ?? stats.todaysRevenue ?? stats.sales ?? 0;
            if (elTodays) elTodays.textContent = currencyFmt(todays);

            // Average order value (prefer quick.avgOrderValue then stats.aov)
            const aov = quick.avgOrderValue ?? stats.aov ?? stats.avgOrderValue ?? 0;
            if (elAov) elAov.textContent = currencyFmt(aov);

            // Low stock items
            const low = quick.lowStockItems ?? stats.lowStockItems ?? stats.lowStock ?? 0;
            if (elLow) elLow.textContent = numFmt.format(Number(low || 0));

            // New customers (7d)
            const newCust = quick.newCustomers7d ?? stats.newCustomers7d ?? 0;
            if (elNewCust) elNewCust.textContent = numFmt.format(Number(newCust || 0));

            // Avg orders / customer (range): compute from stats.orders and stats.totalCustomers if available.
            let ordersPerCustomer = 0;
            const totalOrders = Number(stats.orders || 0);
            const totalCustomers = Number(stats.totalCustomers ?? stats.totalCustomersCount ?? 0);
            if (totalCustomers > 0) {
              ordersPerCustomer = (totalOrders / totalCustomers);
            }
            // display with 2 decimals (or 0)
            if (elOrdersPerCust) elOrdersPerCust.textContent = (ordersPerCustomer ? ordersPerCustomer.toFixed(2) : "0");

          } catch (err) {
            console.warn("Failed to update quick summary", err);
          }

          /* wire the summary action buttons (optional but convenient) */
          try {
            const bReports = document.getElementById("btnViewReports");
            const bStock = document.getElementById("btnManageStock");
            if (bReports) bReports.onclick = () => { window.location.href = "/seller/html/reports.html"; };
            if (bStock) bStock.onclick = () => { window.location.href = "/seller/html/products.html"; };
          } catch(e) { /* ignore */ }
        } else {
          console.warn('No stats found in dashboard payload', data);
        }

        // ---------- update charts if available ----------
        try {
          if (window.updateDashboardCharts && data) {
            window.updateDashboardCharts({
              sales: data.sales || undefined,
              status: data.status || undefined
            });
          }
        } catch (e) {
          console.warn('Failed to update charts from dashboard payload', e);
        }

      } catch (err) {
        console.error("Failed to load dashboard stats", err);
        // do not spam UI - log to console
      }
    }

    // gate check: if seller status != active, show blocking modal and abort rest
    (async function () {
      try {
        const r = await authFetch(`${API_BASE}/auth/me`);
        if (r && r.ok) {
          const me = await r.json();
          const role   = String(me.role || '').toLowerCase();
          const status = String(me.status || 'active').toLowerCase();

          if (role === 'seller' && status !== 'active') {
            if (gateModal) {
              if (gateMsg) {
                gateMsg.textContent = (status === 'blocked')
                  ? 'Your seller account is blocked. Please contact support for assistance.'
                  : 'Your seller account is pending approval. You will get access once it is activated.';
              }
              gateModal.classList.add('show');
              gateModal.setAttribute('aria-hidden', 'false');
              document.body.classList.add('gate-open');
              document.body.style.overflow = 'hidden';
            }
            // Stop initializing dashboard features while gated
            return;
          }
        }
      } catch (_) {
        // if /auth/me fails, we proceed (requireUserOrRedirect already guards auth)
      }

      // Not gated -> proceed with normal dashboard init
      loadDashboardStats();
    })();

    /* ===== Top Products modal behavior (paste near bottom of dashboard.js) ===== */

    (function initTopProductsModal() {
      const viewBtn = document.querySelector('.top-products-card .btn.small') || document.querySelector('#viewAllProductsBtn');
      const modal = document.getElementById('topProductsModal');
      const modalList = document.getElementById('modalTopProductsList');
      const closeBtn = document.getElementById('topProductsModalClose');
      const gotoProducts = document.getElementById('topProductsModalGotoProducts');

      // safe guard
      if (!modal || !modalList) return;

      // safe render for top-products modal 
      function renderProductsIntoModal(products = []) {
        modalList.innerHTML = '';

        // small utilities (kept local to function for clarity)
        function numberFormatter(v) {
          try { return new Intl.NumberFormat('en-IN').format(Math.round(Number(v || 0))); }
          catch (e) { return String(v || 0); }
        }
        function escapeHtml(s) {
          return String(s || '')
            .replace(/&/g,'&amp;')
            .replace(/</g,'&lt;')
            .replace(/>/g,'&gt;')
            .replace(/"/g,'&quot;')
            .replace(/'/g,'&#39;');
        }
        function pickImage(p) {
          const raw = p && (p.image || p.thumbnail || p.imageUrl || p.img);
          const trimmed = raw && String(raw).trim();
          return trimmed || 'http://127.0.0.1:5001/images/category_images/placeholder.png';
        }

        (products.slice(0, 15)).forEach(p => {
          const name = p.name || p.productName || p.title || 'Product';
          const imgUrl = pickImage(p);
          const sold = (p.units || p.sold || p.unitsSold || 0);
          const revenue = (p.revenue || p.totalRevenue || p.value || 0);

          const li = document.createElement('li');
          li.className = 'tp-item' + (p.clickable ? ' clickable' : '');

          // IMPORTANT: onerror clears itself (this.onerror=null) to avoid infinite retry loops.
          li.innerHTML = `
            <div class="thumb-xs">
              <img
                src="${escapeHtml(imgUrl)}"
                alt="${escapeHtml(name)}"
                loading="lazy"
                decoding="async"
                onerror="this.onerror=null; this.src='http://127.0.0.1:5001/images/category_images/placeholder.png';"
              />
            </div>
            <div class="tp-meta">
              <div class="tp-name">${escapeHtml(name)}</div>
              <div class="tp-sub">Sold: <strong>${numberFormatter(sold)}</strong></div>
            </div>
            <div class="tp-value">₹ ${numberFormatter(revenue)}</div>
          `;
          modalList.appendChild(li);
        });
      }

      // small utilities
      function numberFormatter(v) { try { return new Intl.NumberFormat('en-IN').format(Math.round(Number(v||0))); } catch(e){ return String(v||0);} }
      function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

      // show/hide
      function openModal() { modal.classList.add('show'); modal.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden'; }
      function closeModal() { modal.classList.remove('show'); modal.setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; }

      // click handlers
      if (viewBtn) {
        viewBtn.addEventListener('click', async (e) => {
          e.preventDefault();
          // Use cached topProducts if available
          const cached = window.__dashboardTopProducts;
          if (Array.isArray(cached) && cached.length) {
            renderProductsIntoModal(cached);
            openModal();
            return;
          }
          // otherwise fetch the dashboard endpoint and extract topProducts
          try {
            const r = await authFetch(`${API_BASE}/seller/dashboard?range=30`);
            if (!r.ok) { console.warn('failed to fetch dashboard for top products', r.status); return; }
            const payload = await r.json().catch(()=>null);
            const products = (payload && payload.topProducts) ? payload.topProducts : (payload && payload.top_products) ? payload.top_products : [];
            // cache for later
            window.__dashboardTopProducts = Array.isArray(products) ? products : [];
            renderProductsIntoModal(window.__dashboardTopProducts);
            openModal();
          } catch (err) {
            console.error('Error loading top products for modal', err);
          }
        });
      }

      // close buttons and backdrop click
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      modal.addEventListener('click', (ev) => { if (ev.target === modal) closeModal(); });
      document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && modal.classList.contains('show')) closeModal(); });

      if (gotoProducts) gotoProducts.addEventListener('click', () => { window.location.href = '/seller/html/products.html'; });

      // Integration: when dashboard data arrives we save it so modal can use it immediately.
      // If your loadDashboardStats() already has `data` variable available where it logs payload,
      // add this line there (inside loadDashboardStats after `console.info('Dashboard payload:', data);`):
      // window.__dashboardTopProducts = data.topProducts || data.top_products || [];
      //
      // If you prefer, paste the same one-liner below so it runs after the initial load:
      try {
        // If loadDashboardStats already stored in window (most often true), use it
        if (window.__dashboardInitialPayload && Array.isArray(window.__dashboardInitialPayload.topProducts)) {
          window.__dashboardTopProducts = window.__dashboardInitialPayload.topProducts;
        }
      } catch(e){/* ignore */}
    })();

    (function initLowStockModal() {
  const btn       = document.getElementById('lowStockBtn');
  const modal     = document.getElementById('lowStockModal');
  const closeBtn  = document.getElementById('lowStockClose');
  const tableWrap = document.getElementById('lowStockTableWrap');
  const tbody     = document.querySelector('#lowStockTable tbody');
  const emptyMsg  = document.getElementById('lowStockEmpty');
  const goManage  = document.getElementById('lowStockGoProducts');
  const THRESHOLD = 5; // show items with stock < 5

  if (!btn || !modal) return;

  function openModal() {
    modal.classList.add('show');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('show')) closeModal();
  });
  if (goManage) goManage.onclick = () => { window.location.href = "/seller/html/products.html?filter=low-stock"; };

  // Try a few endpoints; fallback to localStorage or /products.json
  async function fetchLowStockProducts() {
    // helper to normalize product objects
    const normalize = (p) => {
      const rawStock =
        p.stock ??
        p.qty ??
        p.quantity ??
        p.inventory ??
        p.countInStock ??   // common backend field
        p.availableStock ?? // sometimes used
        p.stockQuantity ??  // alternative naming
        0;

      const parsedStock = Number(rawStock);

      return {
        id: p.id || p.productId || '',
        name: p.name || p.title || p.productName || 'Product',
        stock: isNaN(parsedStock) ? 0 : parsedStock,
        image: (p.image || p.thumbnail || p.imageUrl || p.img || 'http://127.0.0.1:5001/images/category_images/placeholder.png')
      };
    };

    const endpoints = [
      `${API_BASE}/seller/inventory/low-stock?threshold=${THRESHOLD}`,
      `${API_BASE}/seller/products?lowStock=${THRESHOLD}`,
      `/products.json`
    ];

    for (const url of endpoints) {
      try {
        const res = await authFetch(url);
        if (!res.ok) continue;
        const data = await res.json();
        let arr = [];
        if (Array.isArray(data)) arr = data;
        else if (Array.isArray(data.products)) arr = data.products;
        else if (Array.isArray(data.data)) arr = data.data;

        arr = arr.map(normalize).filter(p => {
          // include items with stock <= threshold (including 0)
          return Number(p.stock) <= THRESHOLD;
        });
        if (arr.length || url !== '/products.json') return arr; // if API returns empty, keep trying next
      } catch (e) { /* try next */ }
    }

    // localStorage fallback
    try {
      const raw = localStorage.getItem('kc_products');
      if (raw) {
        const arr = JSON.parse(raw).map(normalize).filter(p => {
          return Number(p.stock) <= THRESHOLD;
        });
        return arr;
      }
    } catch(e){ /* ignore */ }

    return [];
  }

  function renderRows(items) {
    tbody.innerHTML = items.map(p => {
      const stockNum = Number(p.stock || 0);
      const dangerClass = stockNum <= 0 ? ' danger' : ''; // red if zero
      return `
        <tr>
          <td style="text-align:left;">
            <div style="display:flex; align-items:center; gap:8px;">
              <img src="${p.image}" alt="${p.name}" width="28" height="28"
                  onerror="this.onerror=null;this.src='http://127.0.0.1:5001/images/category_images/placeholder.png';"
                  style="border-radius:6px; object-fit:cover;">
              <span>${p.name}</span>
            </div>
          </td>
          <td style="text-align:center; font-weight:600;">${stockNum}</td>
          <td class="ls-actions-cell">
            <button class="kc-icon-btn manage-stock${dangerClass}"
                    title="Manage stock"
                    aria-label="Manage stock"
                    onclick="window.__goEditProduct('${String(p.id || '').replace(/'/g, '\\&#39;')}')">
              <i class="fa fa-boxes-stacked" aria-hidden="true"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function openAndLoad() {
    // quick skeleton
    tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; padding:14px; color:var(--muted)">Loading…</td></tr>`;    emptyMsg.style.display = 'none';
    tableWrap.style.display = 'block';

    openModal();

    const items = await fetchLowStockProducts();

    if (!items.length) {
      tableWrap.style.display = 'none';
      emptyMsg.style.display = 'block';
      return;
    }

    renderRows(items);
  }

  btn.addEventListener('click', (e) => { e.preventDefault(); openAndLoad(); });
})();

    // If the orders filter input doesn't have an ID, use the one in the DOM and set id for compatibility
    if (!ordersFilter && ordersSectionSearchInput) {
      ordersSectionSearchInput.id = "ordersFilter";
      ordersFilter = ordersSectionSearchInput;
    }

    /* ===== Orders live filter (real-time) ===== */
    (function wireOrdersFilter() {
      // Ensure we have a reference to the input and tbody
      const input = ordersFilter || document.getElementById('ordersFilter') || document.querySelector('.orders-section input[type="text"]');
      const tbody = document.querySelector('.orders-table tbody');

      if (!input || !tbody) return;

      // normalize text for matching
      function normal(text) {
        return String(text || '').trim().toLowerCase();
      }

      // filter function: checks Order ID, Customer, Items, Total, Date, Status
      function applyFilter() {
        const q = normal(input.value);
        const rows = Array.from(tbody.querySelectorAll('tr'));
        if (!q) {
          rows.forEach(r => r.style.display = '');
          return;
        }

        rows.forEach(row => {
          const cells = row.querySelectorAll('td');
          // adjust indices if your table columns change — here: 0=id,1=customer,2=items,3=total,4=date,5=status
          const id = normal((cells[0] && cells[0].textContent) || '');
          const customer = normal((cells[1] && cells[1].textContent) || '');
          const items = normal((cells[2] && cells[2].textContent) || '');
          const total = normal((cells[3] && cells[3].textContent) || '');
          const date = normal((cells[4] && cells[4].textContent) || '');
          const status = normal((cells[5] && cells[5].textContent) || '');

          const haystack = `${id} ${customer} ${items} ${total} ${date} ${status}`;
          row.style.display = haystack.includes(q) ? '' : 'none';
        });
      }

      // live: on input
      input.addEventListener('input', applyFilter);

      // also allow Enter to focus the first visible row (optional UX)
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const first = tbody.querySelector('tr:not([style*="display: none"])');
          if (first) {
            // put visual focus on first row (or trigger its view button)
            const btn = first.querySelector('.icon-btn');
            if (btn) btn.focus();
          }
        }
      });
    })();

    // -----------------------
    // Charts (Chart.js) — safe init (no toggle dependency)
    // -----------------------
    const COLORS = {
      primary: "#0b5fff",
      success: "#10b981",
      warn: "#f59e0b",
      danger: "#ef4444",
      bgFill: "rgba(11,95,255,0.08)"
    };

    function ensureCanvasSize(canvas, preferredHeightPx) {
      if (!canvas) return;
      const parent = canvas.parentElement;
      const parentRect = parent ? parent.getBoundingClientRect() : null;
      const parentHeight = parentRect ? parentRect.height : 0;
      if (!parentHeight || parentHeight < 10) {
        canvas.style.display = "block";
        canvas.style.height = (preferredHeightPx || 220) + "px";
        canvas.height = preferredHeightPx || 220;
      } else {
        canvas.style.height = parentHeight + "px";
        canvas.height = Math.max(120, Math.round(parentHeight));
      }
    }

    function initChartsOnceAvailable(triesLeft = 40) {
      if (typeof window.Chart === "undefined") {
        if (triesLeft <= 0) {
          console.error("Chart.js not found: charts could not be initialized.");
          return;
        }
        setTimeout(() => initChartsOnceAvailable(triesLeft - 1), 80);
        return;
      }

      const salesCanvas = document.getElementById("salesChart");
      const statusCanvas = document.getElementById("statusChart");
      let salesChart = null;
      let statusChart = null;

      // helper: ensure canvas sizing like before
      function ensureCanvasSizeLocal(canvas, preferredHeightPx) {
        if (!canvas) return;
        const parent = canvas.parentElement;
        const parentRect = parent ? parent.getBoundingClientRect() : null;
        const parentHeight = parentRect ? parentRect.height : 0;
        if (!parentHeight || parentHeight < 10) {
          canvas.style.display = "block";
          canvas.style.height = (preferredHeightPx || 220) + "px";
          canvas.height = preferredHeightPx || 220;
        } else {
          canvas.style.height = parentHeight + "px";
          canvas.height = Math.max(120, Math.round(parentHeight));
        }
      }

      // small label formatter: convert YYYY-MM -> "Mon YYYY" if possible
      function prettyLabel(l) {
      if (!l) return l;
      const s = String(l);

      // detect YYYY-MM-DD
      const dayMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (dayMatch) {
        const y = Number(dayMatch[1]), mo = Number(dayMatch[2]) - 1, dd = Number(dayMatch[3]);
        try {
          const d = new Date(y, mo, dd);
          // show "25 Sep" (omit year to keep x-axis tidy)
          return d.toLocaleString(undefined, { day: '2-digit', month: 'short' });
        } catch (e) { return s; }
      }

      // detect YYYY-MM
      const m = s.match(/^(\d{4})-(\d{2})$/);
      if (m) {
        const y = Number(m[1]), mm = Number(m[2]) - 1;
        try {
          const d = new Date(y, mm, 1);
          return d.toLocaleString(undefined, { month: 'short', year: 'numeric' }); // "Sep 2025"
        } catch (e) { return s; }
      }

      // otherwise return label as-is
      return s;
    }

      // create sales chart with *empty* data (we'll populate from server)
      if (salesCanvas) {
        ensureCanvasSizeLocal(salesCanvas, 240);
        try {
          const ctx = salesCanvas.getContext("2d");
          salesChart = new Chart(ctx, {
            type: 'line',
            data: {
              labels: [],
              datasets: [{
                label: 'Sales (₹)',
                data: [],
                tension: 0.35,
                borderColor: COLORS.primary,
                backgroundColor: COLORS.bgFill,
                fill: true,
                pointRadius: 3,
                pointBackgroundColor: COLORS.primary,
                borderWidth: 2
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                x: { grid: { display: false }, ticks: { color: "#6b7280" } },
                y: {
                  grid: { color: "rgba(15,23,42,0.04)" },
                  ticks: { color: "#6b7280", callback: v => "₹ " + v }
                }
              }
            }
          });
        } catch (err) {
          console.error('Failed to init sales chart:', err);
        }
      }

      // create status doughnut with empty data (will be updated)
      if (statusCanvas) {
        ensureCanvasSizeLocal(statusCanvas, 180);
        try {
          const ctx = statusCanvas.getContext("2d");
          statusChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
              labels: ['Delivered', 'Shipped', 'Refunded', 'Processing'],
              datasets: [{
                data: [0,0,0,0],
                backgroundColor: [
                  COLORS.success,  // Delivered (green)
                  COLORS.primary,  // Shipped   (blue)
                  COLORS.danger,   // Refunded  (red)
                  COLORS.warn      // Processing(orange)
                ],
                borderWidth: 0
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              cutout: '60%',
              plugins: {
                legend: { display: false },
                tooltip: {
                  callbacks: {
                    label: ctx => `${ctx.label}: ${ctx.parsed}`
                  }
                }
              }
            }
          });
        } catch (err) {
          console.error('Failed to init status chart:', err);
        }
      }

      // --- CHART UPDATE (replace the whole window.updateDashboardCharts function) ---
      window.updateDashboardCharts = function (payload = {}) {
        try {
          // Update sales (unchanged)
          if (payload.sales && salesChart) {
            const labels = Array.isArray(payload.sales.labels)
              ? payload.sales.labels.map(prettyLabel)
              : salesChart.data.labels;
            const data = Array.isArray(payload.sales.data)
              ? payload.sales.data.map(v => Number(v || 0))
              : salesChart.data.datasets[0].data;

            salesChart.data.labels = labels;
            salesChart.data.datasets[0].data = data;
            salesChart.update();
          }

          // Update status -> normalize into 4 buckets
          if (statusChart) {
            const s = payload.status || {};

            // helper
            const n = v => Number(v || 0);

            // Accept old keys and new keys and fold them into the 4 buckets:
            // - Delivered: delivered + fulfilled + completed
            // - Shipped: shipped + in_transit + dispatched
            // - Refunded: refunded + cancelled/canceled
            // - Processing: processing + pending + placed + paid
            const delivered  = n(s.delivered) + n(s.fulfilled) + n(s.completed);
            const shipped    = n(s.shipped) + n(s.in_transit) + n(s.dispatched);
            const refunded   = n(s.refunded) + n(s.cancelled) + n(s.canceled);
            const processing = n(s.processing) + n(s.pending) + n(s.placed) + n(s.paid);

            // Fallback: if backend didn't send any status counts, try payload.orders (if present)
            if (!delivered && !shipped && !refunded && !processing && Array.isArray(payload.orders)) {
              let D = 0, S = 0, R = 0, P = 0;

              // Prefer the shared canonical mapper you defined at the top
              const canon = window.canonicalFulfillment
                ? window.canonicalFulfillment
                : (x => {
                    const t = String(x || '').trim().toLowerCase();
                    if (!t) return 'processing';
                    if (t === 'placed' || t === 'pending') return 'processing';
                    if (t.includes('ship') || t === 'shipped' || t === 'dispatched' || t.includes('transit')) return 'shipped';
                    if (t.includes('deliver') || t.includes('fulfill') || t === 'delivered' || t === 'fulfilled' || t === 'completed') return 'delivered';
                    if (t.includes('cancel') || t === 'cancelled' || t === 'canceled' || t.includes('refund') || t === 'refunded') return 'refunded';
                    if (t.includes('process') || t === 'processing') return 'processing';
                    return 'processing';
                  });

              payload.orders.forEach(o => {
                const k = canon(o.status);
                if (k === 'delivered') D++;
                else if (k === 'shipped') S++;
                else if (k === 'refunded') R++;
                else P++; // everything else collapses to processing
              });

              statusChart.data.datasets[0].data = [D, S, R, P];
            } else {
              statusChart.data.datasets[0].data = [delivered, shipped, refunded, processing];
            }

            // lock labels to your 4
            statusChart.data.labels = ['Delivered', 'Shipped', 'Refunded', 'Processing'];
            statusChart.update();
          }
        } catch (err) {
          console.error("updateDashboardCharts error:", err);
        }
      };

      console.info("Charts initialized (empty) — waiting for server data to populate charts.");
    }

    // start chart init
    initChartsOnceAvailable();

    // -----------------------
    // Search button in header: wire to the orders filter input (if present)
    // -----------------------
    if (searchBtn) {
      searchBtn.addEventListener("click", () => {
        const q = ($("#global-search") ? $("#global-search").value.trim().toLowerCase() : "");
        if (ordersFilter) {
          ordersFilter.value = q;
          ordersFilter.dispatchEvent(new Event("input", { bubbles: true }));
        } else {
          if (ordersTableBody) {
            const rows = Array.from(ordersTableBody.querySelectorAll("tr"));
            rows.forEach(tr => {
              const text = tr.textContent.toLowerCase();
              tr.style.display = text.includes(q) ? "" : "none";
            });
          }
        }
      });
    }

    /* ===== Fetch and render recent orders (limit 20) ===== */
    (function loadAndRenderRecentOrders() {
      const tbody = document.querySelector('.orders-table tbody');
      if (!tbody) return;

      const numFmt = new Intl.NumberFormat('en-IN');
      const currency = v => "₹ " + numFmt.format(Math.round(Number(v || 0)));

      // safe text escaper
      function escapeHtml(s) {
        return String(s == null ? '' : s)
          .replace(/&/g,'&amp;')
          .replace(/</g,'&lt;')
          .replace(/>/g,'&gt;')
          .replace(/"/g,'&quot;')
          .replace(/'/g,'&#39;');
      }

      // render a single order row using an order object (shape tolerant)
      function renderOrderRow(order) {
        // id
        const idRaw = order.id || order.orderId || order.order_id || order.orderId || ('#ORD-' + (order._id || Date.now()));
        const id = escapeHtml(idRaw);

        // customer name (try address.fullName -> buyerName -> fallback)
        const customer = escapeHtml(
          (order.address && (order.address.fullName || order.address.name)) ||
          order.customerName ||
          order.customer_name ||
          order.customer ||
          '—'
        );

        // items count
        const itemsCount = Number(order.itemsCount || (order.items && order.items.length) || order.item_count || 0) || 0;

        // total: prefer totals.grand then subtotal then total fields
        const totalRaw = order.total ?? order.amount ?? (order.totals && (order.totals.grand || order.totals.subtotal)) ?? 0;
        const total = escapeHtml(formatCurrency(totalRaw));

        // date (try to pretty-format)
        const dateRaw = order.date || order.createdAt || order.created_at || order.timestamp || '';
        let dateText = String(dateRaw || '');
        try {
          const d = new Date(dateRaw);
          if (!Number.isNaN(d.getTime())) {
            dateText = d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
          }
        } catch (e) { /* ignore */ }
        dateText = escapeHtml(dateText);

        // status: canonicalize then create a badge using the dashboard's status-* classes
        const rawStatus = order.status || order.orderStatus || order.state || '';
        const sKey = canonicalFulfillment(rawStatus);
        const badgeClass = mapStatusToBadgeClass(sKey);
        const displayLabel = escapeHtml(statusLabelMap[sKey] || (rawStatus ? String(rawStatus) : 'Processing'));

        const statusHtml = `<span class="status-badge ${badgeClass}">${displayLabel}</span>`;

        // actions (single view button similar to other pages) - right aligned cell
        const viewIdAttr = escapeHtml(order.orderId || order.id || '');
        const actionsHtml = `
          <div class="actions">
            <button class="icon-btn" title="View" data-id="${viewIdAttr}"><i class="fa fa-eye"></i></button>
          </div>
        `;

        return `
          <tr data-order-id="${escapeHtml(order.orderId || order.id || '')}">
            <td>${id}</td>
            <td style="text-align:center">${customer}</td>
            <td style="text-align:center">${itemsCount}</td>
            <td style="text-align:center">${total}</td>
            <td style="text-align:center">${dateText}</td>
            <td style="text-align:center">${statusHtml}</td>
            <td style="text-align:right">${actionsHtml}</td>
          </tr>
        `;
      }
      // try API first, then orders.json, then fallback sample
      async function fetchOrders() {
        const endpoints = [
          `${API_BASE}/seller/orders?limit=20`,
          `/orders.json`,
        ];

        for (const url of endpoints) {
          try {
            const res = await authFetch(url);
            if (!res.ok) continue;
            const txt = await res.text().catch(() => null);
            if (!txt) continue;

            let payload;
            try { payload = JSON.parse(txt); } catch (e) { continue; }

            if (Array.isArray(payload)) return payload.slice(0, 20);
            if (payload && Array.isArray(payload.orders)) return payload.orders.slice(0, 20);
            if (payload && Array.isArray(payload.data)) return payload.data.slice(0, 20);
          } catch (err) { /* try next url */ }
        }

        // final tiny fallback
        return [
          { id: "#ORD-10030", customer: "Aisha", itemsCount: 3, total: 825, date: "2025-08-24", status: "Delivered" },
          { id: "#ORD-10029", customer: "Bilal", itemsCount: 1, total: 120, date: "2025-08-24", status: "Shipped" },
          { id: "#ORD-10028", customer: "Cyrus", itemsCount: 2, total: 430, date: "2025-08-23", status: "Processing" },
        ];
      }

      // orchestrator: clear, render, and let existing MutationObserver attach view handlers
      (async function orchestrate() {
        try {
          // show a quick "loading" row (optional)
          tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:18px;color:var(--muted)">Loading recent orders…</td></tr>`;

          const orders = await fetchOrders();
          if (!orders || !orders.length) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:18px;color:var(--muted)">No recent orders found.</td></tr>`;
            return;
          }

          // render up to 20 (slice in case API gave more)
          const rowsHtml = orders.slice(0,20).map(o => renderOrderRow(o)).join('');
          tbody.innerHTML = rowsHtml;

          try {
            if (window.updateDashboardCharts) {
              window.updateDashboardCharts({ orders });
            }
          } catch (e) { console.warn('status chart update from orders failed', e); }

          // optionally re-run the row view handler attach (safe if function exists)
          try { if (typeof attachRowViewHandlers === 'function') attachRowViewHandlers(); } catch(e){ /* ignore */ }

        } catch (err) {
          console.error('Failed to load/render recent orders', err);
          tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:18px;color:var(--muted)">Failed to load orders.</td></tr>`;
        }
      })();
    })();

    // -----------------------
    // Export CSV: fallback safe implementation
    // -----------------------
    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        if (!ordersTableBody) {
          alert("No orders table found to export.");
          return;
        }
        const rows = Array.from(ordersTableBody.querySelectorAll("tr"))
          .map(tr => Array.from(tr.querySelectorAll("td")).map(td => `"${(td.textContent||"").replace(/"/g,'""')}"`).join(","));
        if (!rows.length) {
          alert("No order rows found to export.");
          return;
        }
        const headerRow = ["Order ID","Customer","Items/Products","Total","Date","Status"].map(h => `"${h}"`).join(",");
        const csv = [headerRow, ...rows].join("\n");
        const blob = new Blob([csv], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "orders-export.csv";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      });
    }

    console.info("Dashboard JS initialized (toggle removed).");
  }); // DOMContentLoaded
})(); // IIFE

// JS for add product button — set flag then navigate so products page can open modal
document.addEventListener("DOMContentLoaded", () => {
  const addProductBtn = document.getElementById("addProductBtn");
  if (!addProductBtn) return;

  addProductBtn.addEventListener("click", (e) => {
    e.preventDefault();
    try {
      // short-lived signal for the products page to auto-open modal
      sessionStorage.setItem('openProductsModal', '1');
    } catch (err) {
      // fallback to query param if sessionStorage fails
      console.warn('sessionStorage not available, falling back to query param', err);
    }
    // navigate (also keep query param for backward compatibility)
    window.location.href = "/seller/html/products.html?openModal=true";
  });
});

/* Order view modal JS ------------------------------------------------- */
(function () {
  document.addEventListener("DOMContentLoaded", () => {
    const orderModal = document.getElementById("orderModal");
    const closeOrderBtn = document.getElementById("closeOrderBtn");
    const orderStatusBadgeContainer = document.getElementById("orderStatusBadgeContainer");

    // Display fields (left side only)
    const viewOrderId = document.getElementById("viewOrderId");
    const viewOrderDate = document.getElementById("viewOrderDate");
    const viewCustomerName = document.getElementById("viewCustomerName");
    const viewCustomerContact = document.getElementById("viewCustomerContact");
    const viewCustomerAddress = document.getElementById("viewCustomerAddress");
    const viewItemsCount = document.getElementById("viewItemsCount");
    const viewOrderTotal = document.getElementById("viewOrderTotal");
    const viewItemsTableBody = document.querySelector("#viewItemsTable tbody");

    // helper: return markup for badge
    function statusBadge(rawStatus) {
    // normalize using the same logic as the table
    const key = (window.canonicalFulfillment
      ? window.canonicalFulfillment(rawStatus)
      : String(rawStatus || '').trim().toLowerCase());

    const cls = window.mapStatusToBadgeClass
      ? window.mapStatusToBadgeClass(key)
      : (key === 'pending' ? 'status-pending'
        : key === 'paid' || key === 'delivered' ? 'status-paid'
        : key === 'cancelled' || key === 'refunded' ? 'status-failed'
        : 'status-processing');

    const label = (window.statusLabelMap && window.statusLabelMap[key])
      ? window.statusLabelMap[key]
      : (rawStatus ? String(rawStatus) : 'Processing');

    return `<span class="status-badge ${cls}">${label}</span>`;
  }

    // get orders from localStorage
    function getStoredOrders() {
      try {
        const raw = localStorage.getItem("kc_orders");
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.warn("kc_orders not readable", e);
      }
      return [];
    }

    // render modal UI
    function renderOrderModal(order) {
      viewOrderId.textContent = order.id || "—";
      // helper: format date into "22 Sep 2025, 2:20 PM"
      function formatOrderDate(dateStr) {
        if (!dateStr) return "—";
        try {
          const d = new Date(dateStr);
          if (!isNaN(d.getTime())) {
            return d.toLocaleString(undefined, {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              hour12: true
            });
          }
        } catch (e) {
          return dateStr; // fallback
        }
        return dateStr;
      }
      viewOrderDate.textContent = formatOrderDate(order.date || order.createdAt);
      viewCustomerName.textContent =
        (order.customer && order.customer.name) || order.customerName || "—";
      viewCustomerContact.textContent =
        (order.customer && (order.customer.phone || order.customer.email)) ||
        order.customerContact ||
        "";
      viewCustomerAddress.textContent =
        (order.customer && order.customer.address) || order.customerAddress || "";

      const items = Array.isArray(order.items) && order.items.length ? order.items : [];
      viewItemsCount.textContent = items.length || 0;
      viewOrderTotal.textContent = order.total
        ? "₹ " + Number(order.total).toFixed(2)
        : "₹ 0.00";

      // status badge
      if (orderStatusBadgeContainer) {
        orderStatusBadgeContainer.innerHTML = statusBadge(order.status || "Pending");
      }

      // clear + fill table
      viewItemsTableBody.innerHTML = "";
      if (items.length) {
        items.forEach((it) => {
          const tr = document.createElement("tr");
          const price = Number(it.price || 0);
          const qty = Number(it.qty || it.quantity || 1);
          const subtotal = price * qty;
          tr.innerHTML = `
            <td>${it.name || "Product"}</td>
            <td style="text-align:center">${qty}</td>
            <td>₹ ${price.toFixed(2)}</td>
            <td>₹ ${subtotal.toFixed(2)}</td>
          `;
          viewItemsTableBody.appendChild(tr);
        });
      } else {
        const placeholderCount = order.itemsCount || 1;
        for (let i = 0; i < placeholderCount; i++) {
          const tr = document.createElement("tr");
          tr.innerHTML = `<td>Item ${i + 1}</td><td style="text-align:center">1</td><td>₹ 0.00</td><td>₹ 0.00</td>`;
          viewItemsTableBody.appendChild(tr);
        }
      }
    }

    // open/close modal
    function openModal() {
      if (!orderModal) return;
      orderModal.classList.add("show");
      orderModal.setAttribute("aria-hidden", "false");
    }
    function closeModal() {
      if (!orderModal) return;
      orderModal.classList.remove("show");
      orderModal.setAttribute("aria-hidden", "true");
    }

    if (closeOrderBtn) closeOrderBtn.addEventListener("click", closeModal);

    // close when clicking outside card
    if (orderModal) {
      orderModal.addEventListener("click", (e) => {
        if (e.target === orderModal) closeModal();
      });
    }

    // attach view button handler
    function attachRowViewHandlers() {
      const viewButtons = document.querySelectorAll(".orders-table .icon-btn");
      viewButtons.forEach((btn) => {
        if (!btn.querySelector(".fa-eye") && !btn.querySelector("svg")) {
          return;
        }
        if (btn.dataset.orderViewAttached) return;
        btn.dataset.orderViewAttached = "1";

        btn.addEventListener("click", async (e) => {
          e.preventDefault();
          const tr = btn.closest("tr");
          if (!tr) return;

          const cells = tr.querySelectorAll("td");
          const idText = (cells[0] && cells[0].textContent.trim()) || ""; // e.g. "#KASH-17586..."
          const fallbackCustomer = (cells[1] && cells[1].textContent.trim()) || "—";
          const fallbackItems = (cells[2] && parseInt(cells[2].textContent.trim(), 10)) || 0;
          const totalText = (cells[3] && cells[3].textContent.trim()) || "₹ 0.00";
          const dateText = (cells[4] && cells[4].textContent.trim()) || "";
          const statusText = (cells[5] && cells[5].textContent.trim()) || "Pending";

          // 1) Try server detail (has address + phone)
          try {
            const detail = await window.fetchSellerOrderDetail(idText);
            const normId = (detail.orderId || '').replace(/^#?/, '').replace(/^KASH-/, '');
            const items = Array.isArray(detail.items) ? detail.items : [];
            const grand = (detail.totals && (detail.totals.grand || detail.totals.subtotal)) || 0;

            const orderObj = {
              id: `#${normId}`,
              date: detail.createdAt || dateText,
              customer: { name: (detail.address && detail.address.fullName) || fallbackCustomer },
              customerName: (detail.address && detail.address.fullName) || fallbackCustomer,
              customerContact: (detail.address && detail.address.phone) || "",
              customerAddress: window.prettyAddress(detail.address || {}),
              itemsCount: items.length || fallbackItems,
              items,
              total: grand,
              status: detail.status || statusText
            };

            renderOrderModal(orderObj);
            openModal();
            return;
          } catch (err) {
            // continue to fallback
            console.warn('Order detail fetch failed, using fallback:', err);
          }

          // 2) Fallback (old behavior): fabricate object from row
          const numericTotal = Number(totalText.replace(/[^\d.-]/g, "") || 0);
          const fallback = {
            id: idText || "#ORD-" + Date.now(),
            date: dateText || new Date().toLocaleString(),
            customer: { name: fallbackCustomer },
            customerName: fallbackCustomer,
            customerContact: "",
            customerAddress: "",
            itemsCount: fallbackItems,
            items: Array.from({ length: Math.max(1, fallbackItems) }).map((_, i) => ({
              name: `Item ${i + 1}`, qty: 1, price: (numericTotal / Math.max(1, fallbackItems)) || 0
            })),
            total: numericTotal,
            status: statusText
          };

          renderOrderModal(fallback);
          openModal();
        });
      });
    }

    attachRowViewHandlers();

    const ordersTbody = document.querySelector(".orders-table tbody");
    if (ordersTbody) {
      const mo = new MutationObserver(() => attachRowViewHandlers());
      mo.observe(ordersTbody, { childList: true, subtree: true });
    }
  });
})();

/* admin/javascript/logout.js
   Reusable logout modal logic (same style as orders page).
*/
(function () {
  const logoutBtn = document.getElementById("logoutBtn");
  const logoutModal = document.getElementById("logoutModal");

  if (!logoutBtn || !logoutModal) return;

  // Show modal
  logoutBtn.addEventListener("click", () => {
    logoutModal.classList.add("show");
    logoutModal.setAttribute("aria-hidden", "false");
  });

  // Cancel button inside modal
  const cancelLogout = logoutModal.querySelector("#cancelLogout");
  if (cancelLogout) {
    cancelLogout.addEventListener("click", () => {
      logoutModal.classList.remove("show");
      logoutModal.setAttribute("aria-hidden", "true");
    });
  }

    // Confirm button inside modal  ✅ server-side logout + client cleanup
    const confirmLogout = logoutModal.querySelector("#confirmLogout");
    if (confirmLogout) {
      confirmLogout.addEventListener("click", async () => {
        // prevent double clicks
        confirmLogout.disabled = true;

        const API_BASE = window.__API_BASE__ || 'http://127.0.0.1:5001';
        try {
          await fetch(`${API_BASE.replace(/\/+$/, '')}/auth/logout`, {
            method: 'POST',
            credentials: 'include',
            cache: 'no-store'
          });
        } catch (_) {
          // ignore network errors; still clear client state
        }

        try {
          clearUser();                                // remove kc_user
          localStorage.removeItem('isAdminLoggedIn'); // legacy flag, safe to remove
        } catch (_) {}

        // hard redirect so the old page isn't kept in bfcache
        window.location.replace("/seller/html/login.html");
      });
    }

  // Close modal on backdrop click
  logoutModal.addEventListener("click", (e) => {
    if (e.target === logoutModal) {
      logoutModal.classList.remove("show");
      logoutModal.setAttribute("aria-hidden", "true");
    }
  });

  // Close modal on Esc key
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && logoutModal.classList.contains("show")) {
      logoutModal.classList.remove("show");
      logoutModal.setAttribute("aria-hidden", "true");
    }
  });
})();