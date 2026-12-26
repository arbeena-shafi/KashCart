// /customer/javascript/orders.js (robust, defensive)
// Shows payment method (COD / UPI / Card) in orders list instead of generic "Placed".
// NOTE (dev): We used to persist successful backend orders into localStorage so a demo survives
// restarts. That persistence has been disabled to avoid stale orders appearing after backend data
// is removed. The file still keeps the helper in case you want to re-enable later.

// /customer/javascript/orders.js (robust, defensive)
// Shows payment method (COD / UPI / Card) in orders list and forces price color so it is visible.

document.addEventListener("DOMContentLoaded", () => {
  const ordersListEl = document.getElementById("orders-list");

  if (!ordersListEl) {
    console.warn("orders.js: #orders-list not found in DOM — aborting render.");
    return;
  }
  // HARD GATE: only logged-in users can view orders
  if (!window.AuthClient || !window.AuthClient.isLoggedIn()) {
    if (window.AuthClient && typeof window.AuthClient.requireLogin === "function") {
      window.AuthClient.requireLogin("/customer/html/orders.html");
    } else {
      window.location.href = "/customer/html/login.html";
    }
    return;
  }

  const ru = (n) => "₹" + Number(n || 0).toFixed(2);
  const API_BASE = (window.__API_BASE__ && String(window.__API_BASE__).trim()) || "http://127.0.0.1:5001";
  const API_ORDERS = `${API_BASE.replace(/\/+$/, "")}/orders`;

  // Read/write local orders
  function getLocalOrders() {
    try { return JSON.parse(localStorage.getItem("orders") || "[]"); }
    catch (e) { console.warn("orders.js: failed parse local orders", e); return []; }
  }
  function setLocalOrders(arr) {
    try { localStorage.setItem("orders", JSON.stringify(arr || [])); }
    catch (e) { console.warn("orders.js: failed to write local orders", e); }
  }

  // Try to fetch backend orders. Normalize different shapes.
  async function getBackendOrders() {
    try {
      // Prefer wrapper (adds x-user-* and keeps cookies); fallback includes credentials
      let r;
      if (window.AuthClient && typeof window.AuthClient.authFetch === "function") {
        r = await window.AuthClient.authFetch(API_ORDERS, { method: "GET", cache: "no-store" });
      } else {
        r = await fetch(API_ORDERS, { method: "GET", cache: "no-store", credentials: "include" });
      }
      if (!r.ok) {
        console.warn("orders.js: backend returned non-OK", r.status, r.statusText);
        // backend responded with an error — treat as authoritative empty result
        return [];
      }
      const json = await r.json();

      if (Array.isArray(json)) return json;
      if (json && typeof json === "object") {
        if (Array.isArray(json.data)) return json.data;
        if (Array.isArray(json.orders)) return json.orders;
        if (Array.isArray(json.items)) return json.items;
        if (json.orderId || json.items || json.cart) return [json];
      }
      console.warn("orders.js: unexpected backend response shape, returning []");
      return [];
    } catch (err) {
      console.warn("orders.js: failed to load backend orders", err);
      // return null to indicate backend is unreachable (network error, server down)
      return null;
    }
  }

  // Items/lines helpers
  function linesFor(ord) {
    return Array.isArray(ord.items) ? ord.items : (ord.cart || []);
  }
  function totalsFor(ord) {
    if (ord.totals && typeof ord.totals === "object") return ord.totals;
    const lines = linesFor(ord);
    const subtotal = lines.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 1), 0);
    const delivery = subtotal === 0 ? 0 : (subtotal >= 500 ? 0 : 30);
    return { subtotal, delivery, grand: subtotal + delivery };
  }

  // Payment / status label helpers
  function paymentLabel(ord) {
    // read possible payment fields
    const p = String((ord && (ord.payment || ord.paymentMethod || ord.payment_type)) || '').toLowerCase();

    // helper: gather status-like fields into one string for checks
    const statusCandidates = [
      ord && ord.status, ord && ord.state, ord && ord.statusText,
      ord && ord.fulfillment, ord && ord.fulfillmentStatus, ord && ord.deliveryStatus
    ];
    const sCombined = String(statusCandidates.filter(Boolean).join(' ')).toLowerCase();

    // COD path: if COD and order is already delivered/refunded -> show COD (interpreted as paid)
    if (p === 'cod' || p === 'cash' || p === 'cash_on_delivery') {
      if (sCombined.includes('delivered') || sCombined.includes('fulfilled') || sCombined.includes('refunded') || sCombined.includes('completed')) {
        return 'COD';
      }
      // otherwise still pending COD
      return 'Pending (COD)';
    }

    // other known payment types
    if (p === 'upi') return 'Paid (UPI)';
    if (p === 'card' || p === 'credit' || p === 'debit') return 'Paid (Card)';

    // fallback: infer from status text
    if (sCombined.includes('delivered') || sCombined.includes('paid') || sCombined.includes('fulfilled')) return 'Paid';
    if (sCombined.includes('placed') || sCombined.includes('confirmed') || sCombined.includes('processing')) return 'Placed';
    if (sCombined.includes('fail') || sCombined.includes('cancel') || sCombined.includes('error') || sCombined.includes('refunded')) return 'Failed';

    return 'Unknown';
  }
  
  function labelClass(lbl) {
    const s = (lbl || '').toString().toLowerCase();

    // failing states first
    if (s.includes('fail') || s.includes('error')) return 'status-failed';

    // explicit pending (keeps "Pending (COD)" as pending)
    if (s.includes('pending')) return 'status-pending';

    // treat 'cod' (final COD) as paid; also treat delivered/paid/fulfilled as paid
    if (s.includes('paid') || s.includes('delivered') || s.includes('fulfilled') || s === 'cod') return 'status-paid';

    // placed -> show as paid-style (historical choice), keep as paid for readability
    if (s.includes('placed')) return 'status-paid';

    // fallback to pending
    return 'status-pending';
  }

  function showLoading() {
    ordersListEl.innerHTML = `<div class="muted">Loading orders…</div>`;
  }

  // Persist remote orders into local storage so demo survives restarts
  // (kept as helper but NOT invoked to avoid stale local cache)
  function persistRemoteOrdersToLocal(remoteOrders) {
    if (!Array.isArray(remoteOrders) || !remoteOrders.length) return;
    try {
      const local = getLocalOrders();
      const byId = new Map();
      local.forEach(o => { if (o && o.orderId) byId.set(String(o.orderId), o); });
      remoteOrders.forEach(o => { if (o && o.orderId) byId.set(String(o.orderId), o); });
      const merged = Array.from(byId.values());
      setLocalOrders(merged);
    } catch (e) {
      console.warn("orders.js: persistRemoteOrdersToLocal failed", e);
    }
  }

  async function render() {
    showLoading();

    // load backend (may return null on network error). We do NOT fetch local in parallel here
    // because we want backend to be authoritative when it responds.
    const remote = await getBackendOrders();

    // exclude lastFailedOrder (do not show failed attempts in Orders list)
    let lastFailed = null;
    try { lastFailed = JSON.parse(localStorage.getItem("lastFailedOrder") || "null"); } catch (e) {}
    const excludeId = lastFailed && lastFailed.orderId ? String(lastFailed.orderId) : null;

    let orders = [];

    if (remote === null) {
      // backend unreachable -> fall back to local cache
      console.info("orders.js: backend unreachable — falling back to local cache");
      const local = getLocalOrders();
      orders = local.filter(o => o && o.orderId && String(o.orderId) !== excludeId);
    } else {
      // backend responded (could be empty array) -> treat as authoritative; DO NOT merge/persist local
      orders = Array.isArray(remote) ? remote.filter(o => o && o.orderId && String(o.orderId) !== excludeId) : [];
    }

    // sort newest first
    orders = orders.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    if (!orders.length) {
      ordersListEl.innerHTML = '<div class="muted">No orders found. Your completed orders will appear here.</div>';
      return;
    }

    // render rows (force price color so it's always readable)
    ordersListEl.innerHTML = "";
    orders.forEach(ord => {
      const date = new Date(ord.createdAt || Date.now());
      const t = totalsFor(ord);
      const items = linesFor(ord);
      const itemCount = items.reduce((s, i) => s + Number(i.quantity || 1), 0);

      function humanizeStatusForList(rawStatus) {
        // Accept many possible fields and shapes
        if (!rawStatus && rawStatus !== 0) return '';
        const s = String(rawStatus).trim().toLowerCase();
        if (!s) return '';

        // direct mappings
        if (s === 'placed' || s === 'created') return 'Placed';
        if (s === 'processing' || s === 'processing' ) return 'Processing';
        if (s === 'shipped' || s === 'in_transit' || s === 'in-transit' || s === 'intransit') return 'Shipped';
        if (s === 'fulfilled' || s === 'delivered' || s === 'completed') return 'Delivered';
        if (s === 'cancelled' || s === 'canceled') return 'Cancelled';
        if (s === 'refunded' || s === 'refund') return 'Refunded';
        if (s === 'failed' || s === 'error') return 'Failed';

        // handle longer strings like "Shipment: Delivered" or "status: Fulfilled"
        if (s.includes('delivered') || s.includes('fulfilled') || s.includes('completed')) return 'Delivered';
        if (s.includes('ship') || s.includes('in transit') || s.includes('shipped')) return 'Shipped';
        if (s.includes('cancel') ) return 'Cancelled';
        if (s.includes('refund') || s.includes('refunded')) return 'Refunded';
        if (s.includes('fail') || s.includes('error')) return 'Failed';
        if (s.includes('process')) return 'Processing';
        if (s.includes('place')) return 'Placed';

        // otherwise unknown
        return '';
      }

      const statusFromBackend = humanizeStatusForList(ord.status || ord.state || ord.statusText);
      const paymentText = paymentLabel(ord);   // e.g. "Paid (UPI)" or "Pending (COD)"
      const statusText = statusFromBackend || "Placed";

      // ✅ define row before using it
      const row = document.createElement("div");
      row.className = "order-row";

      row.innerHTML = `
        <div class="order-meta">
          <div>
            <div class="order-id">${ord.orderId || ("Order-" + (date.getTime()))}</div>
            <div class="order-date">${date.toDateString()}</div>
          </div>
          <div style="margin-left:12px;" class="muted">${itemCount} item(s)</div>
        </div>

        <div style="display:flex; align-items:center; gap:16px;">
          <!-- two badges: payment + status -->
          <div>
            <span class="badge payment-${(ord.payment || 'other').toLowerCase()}">${paymentText}</span>
            <span class="badge status-${statusText.toLowerCase()}">${statusText}</span>
          </div>

          <!-- keep price & actions side by side -->
          <div class="price" style="font-weight:700; color:#222;">${ru(t.grand)}</div>

          <div class="order-actions" style="display:flex; align-items:center;">
            <button class="view-icon-btn view-btn" data-id="${encodeURIComponent(ord.orderId)}" title="View Order Details">
              <i class="fas fa-receipt"></i>
            </button>
          </div>
        </div>
      `;

      row.style.display = "flex";
      row.style.justifyContent = "space-between";
      row.style.alignItems = "center";
      row.style.gap = "18px";

      ordersListEl.appendChild(row);
    });

    // attach handlers: open order-result with correct status param
    ordersListEl.querySelectorAll(".view-btn, .view-icon-btn").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const id = decodeURIComponent(e.currentTarget.getAttribute("data-id") || "");
        const isRemote = Array.isArray(remote) && remote.some(r => String(r.orderId) === String(id));
        const statusParam = isRemote ? "success" : "simulated";
        window.location.href = `order-result.html?id=${encodeURIComponent(id)}&status=${statusParam}`;
      });
    });
  }

  // initial render
  render();
});