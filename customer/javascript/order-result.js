// customer/javascript/order-result.js (updated: show "offline demo" note only on localhost/127.*)
document.addEventListener("DOMContentLoaded", () => {
  // ---- HARD GATE: must be logged in to view order result ----
  if (!window.AuthClient || !window.AuthClient.isLoggedIn()) {
    if (window.AuthClient && typeof window.AuthClient.requireLogin === 'function') {
      window.AuthClient.requireLogin('/customer/html/order-result.html' + window.location.search);
    } else {
      window.location.href = '/customer/html/login.html';
    }
    return; // stop script until login
  }

  const $ = (id) => document.getElementById(id);

  const icon      = $("result-icon");
  const title     = $("result-title");
  const subtitle  = $("result-subtitle");
  const orderIdEl = $("order-id-display");
  const listEl    = $("order-items-list");
  const subtotalE = $("summary-subtotal");
  const deliveryE = $("summary-delivery");
  const grandE    = $("summary-grand");
  const extraNote = $("extra-note");

  const btnShop   = $("continue-shopping");
  const btnOrders = $("view-orders");
  const btnRetry  = $("retry");

  const params = new URLSearchParams(location.search);
  const id     = params.get("id") || "";
  const status = params.get("status") || "success";

  // small helper to detect dev/localhost environment
  const isLocalDev = /^(localhost|127\.)/.test(location.hostname);

  // ---------- small helpers ----------
  const fmt = (n) => `₹${Number(n || 0).toFixed(2)}`;

  function computeTotals(items) {
    const subtotal = items.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 1), 0);
    const delivery = subtotal >= 500 ? 0 : (subtotal === 0 ? 0 : 30);
    const grand    = subtotal + delivery;
    return { subtotal, delivery, grand };
  }

  function setStatusUI(s) {
    // s: "success", "simulated", "failed", ...
    if (s === "success") {
      icon.style.background = "#378106";
      icon.innerHTML = '<i class="fas fa-check"></i>';
      title.textContent = "Order Placed Successfully";
      subtitle.textContent = "Thanks — your order is confirmed.";
      if (btnRetry) btnRetry.style.display = "none";
      if (btnOrders) btnOrders.style.display = "inline-block";
    } else if (s === "simulated") {
      // simulated = we fell back to local-only flow
      icon.style.background = "#378106";
      icon.innerHTML = '<i class="fas fa-check"></i>';
      title.textContent = "Order Placed Successfully";

      // show the offline demo note only in development (localhost / 127.*)
      subtitle.textContent = isLocalDev
        ? "Order recorded locally (offline demo)."
        : "Thanks — your order is confirmed.";

      if (btnRetry) btnRetry.style.display = "none";
      if (btnOrders) btnOrders.style.display = "inline-block";
    } else if (s === "failed") {
      icon.style.background = "#d97706";
      icon.innerHTML = '<i class="fas fa-exclamation-triangle"></i>';
      title.textContent = "Order Failed";
      subtitle.textContent = "We couldn't place your order. You can return to cart or continue shopping.";

      // show reason if saved in sessionStorage
      const savedReason = sessionStorage.getItem('lastOrderError');
      if (savedReason) {
        subtitle.textContent = `We couldn't place your order: ${savedReason}`;
        sessionStorage.removeItem('lastOrderError');
      }

      // Show "Return to Cart" button and hide "View Orders"
      if (btnRetry) {
        btnRetry.style.display = "inline-block";
        btnRetry.textContent = "Return to Cart";
      }
      if (btnOrders) btnOrders.style.display = "none";
    } else {
      icon.style.background = "#d93025";
      icon.innerHTML = '<i class="fas fa-times"></i>';
      title.textContent = "Order Failed";
      subtitle.textContent = "Something went wrong while placing your order.";
      if (btnRetry) btnRetry.style.display = "inline-block";
      if (btnOrders) btnOrders.style.display = "none";
    }
  }

  function renderOrder(order) {
    // support both shapes: items[] OR cart[]
    const items = order.items || order.cart || [];
    listEl.innerHTML = "";

    if (!items.length) {
      listEl.innerHTML = `<div class="small-muted">No line items available.</div>`;
    } else {
      items.forEach(it => {
        const line = document.createElement("div");
        line.className = "order-line";
        line.style.cssText = `
          display:flex; justify-content:space-between; align-items:center;
          padding:8px 0; border-bottom:1px solid #f1f1f1;
        `;
        line.innerHTML = `
          <div style="display:flex; gap:10px; align-items:center;">
            <img src="${it.image || '../images/logo.jpg'}" alt="${it.name || 'Item'}"
                 style="width:56px; height:56px; object-fit:cover; border-radius:6px;">
            <div>
              <div style="font-weight:600;">${it.name || 'Item'}</div>
              <div style="color:#666; font-size:0.9rem;">${fmt(it.price)} × ${Number(it.quantity || 1)}</div>
              ${it.sellerName ? `<div style="color:#888; font-size:0.8rem;">Seller: ${it.sellerName}</div>` : ""}
            </div>
          </div>
          <div style="font-weight:600;">${fmt(Number(it.price || 0) * Number(it.quantity || 1))}</div>
        `;
        listEl.appendChild(line);
      });
    }

    const totals = order.totals || computeTotals(items);
    if (subtotalE) subtotalE.textContent = fmt(totals.subtotal);
    if (deliveryE) deliveryE.textContent = fmt(totals.delivery);
    if (grandE) grandE.textContent    = fmt(totals.grand);

    if (orderIdEl) orderIdEl.textContent = order.orderId ? `#${order.orderId}` : (id ? `#${id}` : "");

    // --- show readable order.status (if present) ---
    function humanizeOrderStatus(s) {
      if (!s && s !== 0) return "";
      const t = String(s).trim().toLowerCase();
      if (!t) return "";
      if (t === 'placed' || t === 'placed' || t === 'PLACED') return 'Placed';
      if (t === 'processing') return 'Processing';
      if (t === 'shipped') return 'Shipped';
      if (t === 'in-transit' || t === 'intransit' || t === 'in_transit') return 'In Transit';
      if (t === "delivered" || t === "fulfilled") return "Delivered";  // add fulfilled here
      if (t === 'cancelled' || t === 'canceled') return 'Cancelled';
      if (t === 'refunded') return 'Refunded';
      if (t === 'failed' || t === 'error') return 'Failed';
      // fallback: capitalize first letter
      return String(t.charAt(0).toUpperCase() + t.slice(1));
    }

    const statusEl = document.getElementById('summary-status');
    if (statusEl) {
      const raw = order.status || order.state || order.statusText || '';
      const human = humanizeOrderStatus(raw);
      statusEl.textContent = human || (order.status ? String(order.status) : 'Unknown');
      // small visual tweak: change badge color for delivered/refunded/failed
      if (statusEl) {
        const raw = order.status || order.state || order.statusText || '';
        const human = humanizeOrderStatus(raw);
        statusEl.textContent = human || (order.status ? String(order.status) : 'Unknown');

        // ✅ Only text color (no background)
        if (human === 'Delivered') statusEl.style.color = '#065f46';    // green
        else if (human === 'Processing') statusEl.style.color = '#92400e'; // amber
        else if (human === 'Cancelled' || human === 'Failed') statusEl.style.color = '#991b1b'; // red
        else if (human === 'Refunded') statusEl.style.color = '#e11d48'; // rose
        else if (human === 'Shipped') statusEl.style.color = '#2563eb';  // blue
        else if (human === 'Placed') statusEl.style.color = '#378106';   // darker green
        else statusEl.style.color = '#374151'; // default gray
      }
    }

    // IMPORTANT: when status === "failed" we intentionally DO NOT show payment note.
    if (status === "failed") {
      if (extraNote) extraNote.textContent = "";
    } else {
      if (extraNote) extraNote.textContent =
        order.payment === "cod"
          ? "You'll pay with Cash on Delivery."
          : order.payment
          ? `Payment method: ${order.payment.toUpperCase()}`
          : "";
    }
  }

  // Try to fetch order from backend by id
  async function loadOrderFromServer(orderId) {
    try {
      const API_BASE = (window.__API_BASE__ && String(window.__API_BASE__).trim()) || 'http://127.0.0.1:5001';
      const url = `${API_BASE.replace(/\/+$/, "")}/orders/${encodeURIComponent(orderId)}`;

      let r;
      if (window.AuthClient && typeof window.AuthClient.authFetch === "function") {
        r = await window.AuthClient.authFetch(url, { method: "GET", cache: "no-store" });
      } else {
        r = await fetch(url, { method: "GET", cache: "no-store", credentials: "include" });
      }

      if (!r.ok) {
        if (r.status === 404) {
          console.info('order-result: order not found on server, falling back to local storage');
        } else {
          console.warn('order-result: server error', r.status, r.statusText);
        }
        return null;
      }
      return await r.json();
    } catch (e) {
      return null;
    }
  }

  async function loadOrder() {
    setStatusUI(status);

    // Show id if we have it
    if (orderIdEl && id) orderIdEl.textContent = `#${id}`;

    // 1) Try backend fetch by id (only when we have id)
    if (id && status !== 'simulated' && status !== 'failed') {
      const orderFromServer = await loadOrderFromServer(id);
      if (orderFromServer) { 
        renderOrder(orderFromServer); 
        return; 
      }
    }

    // 2) If failed, try to read lastFailedOrder from localStorage
    if (status === "failed") {
      const last = JSON.parse(localStorage.getItem("lastFailedOrder") || "null");
      if (last && String(last.orderId) === String(id || last.orderId)) {
        renderOrder(last);
        return;
      }
    }

    // 3) fallback to localStorage "orders"
    const orders = JSON.parse(localStorage.getItem("orders") || "[]");
    const found  = id ? orders.find(o => String(o.orderId) === String(id)) : null;
    if (found) { renderOrder(found); return; }

    // 4) last fallback: empty
    renderOrder({ items: [] });
  }

  // Buttons behaviour
  if (btnShop)   btnShop.addEventListener("click", () => (location.href = "../html/index.html"));
  // NOTE: btnOrders intentionally left but we hide it on failed; still safe to wire
  if (btnOrders) btnOrders.addEventListener("click", () => (location.href = "../html/orders.html"));

  // Retry / Return-to-Cart button handler
  if (btnRetry) {
    btnRetry.addEventListener("click", async () => {
      if (status === "failed") {
        location.href = "../html/cart.html";
        return;
      }

      const raw = localStorage.getItem("lastFailedOrder");
      if (!raw) {
        alert("No failed order available to retry. Return to cart and try again.");
        return;
      }

      let payload;
      try { payload = JSON.parse(raw); } catch (e) { alert("Saved order is corrupted."); return; }

      btnRetry.disabled = true;
      const origText = btnRetry.textContent;
      btnRetry.textContent = "Retrying…";

      try {
        const API_BASE = (window.__API_BASE__ && String(window.__API_BASE__).trim()) || 'http://127.0.0.1:5001';
        const url = `${API_BASE.replace(/\/+$/, "")}/orders`;

        let resp;
        if (window.AuthClient && typeof window.AuthClient.authFetch === "function") {
          resp = await window.AuthClient.authFetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
        } else {
          resp = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            credentials: "include"
          });
        }

        if (resp.ok) {
          let serverOrder = null;
          try { serverOrder = await resp.json(); } catch {}

          localStorage.removeItem("lastFailedOrder");
          if (serverOrder) {
            try {
              const existing = JSON.parse(localStorage.getItem("orders") || "[]");
              existing.push(serverOrder);
              localStorage.setItem("orders", JSON.stringify(existing));
            } catch {}
          }

          const idToUse = serverOrder?.orderId || payload.orderId;
          location.href = `order-result.html?id=${encodeURIComponent(idToUse)}&status=success`;
          return;
        } else {
          let msg = resp.statusText || (`HTTP ${resp.status}`);
          try {
            const j = await resp.json();
            if (j && (j.error || j.message)) msg = j.error || j.message;
          } catch {}
          alert("Retry failed: " + msg + "\nYou can return to cart or try again.");
        }
      } catch (err) {
        console.warn("Retry network error:", err);
        alert("Network error while retrying. Please check connection and try again.");
      } finally {
        btnRetry.disabled = false;
        btnRetry.textContent = origText;
      }
    });
  }

  loadOrder();
});