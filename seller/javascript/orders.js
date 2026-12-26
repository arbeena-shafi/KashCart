// seller/javascript/orders.js

//Authentication - same as dashboard
import { requireUserOrRedirect, authFetch, getUser, clearUser } from "./auth-client.js";
requireUserOrRedirect("/seller/html/login.html");

(function () {
  // --- CONFIG: single API base used everywhere (same as dashboard) ---
  const API_BASE = window.__API_BASE__ || "http://127.0.0.1:5001";
  // ---------- Utilities ----------
  function showToast(message, type = "info") {
    // types: info, success, warning, danger
    const toast = document.createElement("div");
    toast.className = `kc-toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    // simple enter animation
    requestAnimationFrame(() => toast.classList.add("kc-toast-show"));

    setTimeout(() => {
      toast.classList.remove("kc-toast-show");
      setTimeout(() => toast.remove(), 350);
    }, 3000);
  }

  function customConfirm(message, callback) {
    const modal = document.createElement("div");
    modal.className = "kc-custom-confirm";
    modal.innerHTML = `
      <div class="kc-confirm-box" role="dialog" aria-modal="true">
        <p style="margin:0 0 14px">${message}</p>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button class="btn btn-secondary kc-confirm-no">No</button>
          <button class="btn btn-danger kc-confirm-yes">Yes</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector(".kc-confirm-no").focus();

    function cleanup() {
      modal.remove();
    }
    modal.querySelector(".kc-confirm-yes").onclick = () => { callback(true); cleanup(); };
    modal.querySelector(".kc-confirm-no").onclick = () => { callback(false); cleanup(); };
  }

  function formatCurrency(v) {
    return v; // keep as-is (strings like "₹ 1,560") — server will normalize later
  }

  // normalize order id for consistent comparisons (same as backend)
  function normalizeOrderIdClient(id) {
  if (!id && id !== 0) return "";
  let s = String(id).trim();
  s = s.replace(/^#/, "");
  s = s.replace(/^KASH-/, "");
  s = s.replace(/\s+/g, "");
  return s;
}

async function apiPatchOrder(orderId, patch) {
  if (!orderId) throw new Error("orderId required");

  let serverId = String(orderId || "").trim().replace(/^#/, "");
  if (!serverId.toUpperCase().startsWith("KASH-")) serverId = `KASH-${serverId}`;

  const url = `${API_BASE}/seller/orders/${encodeURIComponent(serverId)}`;
  const resp = await authFetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch)
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = (data && (data.error || JSON.stringify(data))) || `HTTP ${resp.status}`;
    throw new Error(err);
  }
  return data;
}

// canonicalize fulfillment status returned by server -> our keys (lowercase)
function canonicalFulfillment(s) {
  const t = String(s || '').trim().toLowerCase();
  if (!t) return 'other';
  if (t === 'placed') return 'processing';
  if (t.includes('processing')) return 'processing';
  if (t.includes('shipped')) return 'shipped';
  if (t.includes('delivered') || t.includes('fulfilled')) return 'delivered';
  if (t.includes('cancel') || t.includes('canceled')) return 'cancelled';
  if (t.includes('refund') || t.includes('refunded')) return 'refunded';
  return 'other';
}

// canonicalize payment method -> our keys
function canonicalPayment(s) {
  const t = String(s || '').trim().toLowerCase();
  if (!t) return 'other';
  if (t === 'cod' || t === 'cash' || t === 'cash on delivery') return 'cod';
  if (t.includes('upi')) return 'upi';
  if (t.includes('card') || t.includes('credit') || t.includes('debit')) return 'card';
  if (t.includes('net') || t.includes('bank')) return 'netbanking';
  if (t.includes('paytm') || t.includes('phonepe') || t.includes('google') || t.includes('wallet')) return 'wallet';
  return 'other';
}

  // helper: capitalize first letter, rest lowercase
  function capitalizeFirst(s) {
    s = String(s || '').toString().trim().toLowerCase();
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // ---------------- Payment badge helper ----------------
  // return a class name for the payment method (lowercase compare)
  function paymentClassFor(text) {
    const t = String(text || '').trim().toLowerCase();
    if (!t) return 'payment-unknown';

    if (t === 'cod' || t === 'cash' || t === 'cash on delivery') return 'payment-cod';
    if (t === 'upi') return 'payment-upi';
    if (t === 'card' || t === 'cardpayment' || t === 'credit' || t === 'debit') return 'payment-card';
    if (t === 'netbanking' || t === 'net' || t === 'bank') return 'payment-netbanking';
    if (t === 'wallet' || t === 'paytm' || t === 'phonepe' || t === 'googlepay') return 'payment-wallet';

    return 'payment-other';
  }

  // ---------- DOM refs ----------
  const ordersTbody = document.getElementById("ordersTbody");
  const orderModal = document.getElementById("orderModal");
  const closeOrderModalBtn = document.getElementById("closeOrderModal");
  const modalOrderIdEl = document.getElementById("modalOrderId");
  const modalCustomerEl = document.getElementById("modalCustomer");
  const modalPhoneEl = document.getElementById("modalPhone");
  const modalAddressEl = document.getElementById("modalAddress");
  const modalTotalEl = document.getElementById("modalTotal");
  const modalPaymentEl = document.getElementById("modalPayment");
  const modalStatusEl = document.getElementById("modalStatus");
  const modalItemsEl = document.getElementById("modalItems");
  const modalMarkFulfilledBtn = document.getElementById("modalMarkFulfilled");
  const modalShipBtn = document.getElementById("modalShip");
  const modalRefundBtn = document.getElementById("modalRefund");

  const orderSearchInput = document.getElementById("orderSearch");
  const filterStatus = document.getElementById("filterStatus");
  const filterPayment = document.getElementById("filterPayment");
  const filterDate = document.getElementById("filterDate");
  const globalSearchInput = document.getElementById("global-search");
  const globalSearchBtn = document.getElementById("searchBtn");
  const logoutBtn = document.getElementById("logoutBtn");

  // ---------- In-memory data store (initially seeded from DOM rows) ----------
  // Structure: { "<orderId>": { id, customerName, contact, address, itemsCount, total, payment, fulfillment, date, items: [...] } }
  const ordersData = {};

  function seedOrdersFromDOM() {
    if (!ordersTbody) return;
    ordersTbody.querySelectorAll("tr").forEach(row => {
    const rawId = row.dataset.orderId || (row.querySelector("td:first-child strong")?.textContent?.trim() || null);
    const id = normalizeOrderIdClient(rawId);      

      if (!id) return;

      const customerCell = row.querySelector("td:nth-child(2)");
      const custName = customerCell?.querySelector(".cust-name")?.textContent?.trim() || customerCell?.textContent?.trim() || "-";
      const contact = customerCell?.querySelector(".muted")?.textContent?.trim() || "-";
      const itemsCount = (row.querySelector("td:nth-child(3)")?.textContent || "0").trim();
      const total = (row.querySelector("td:nth-child(4)")?.textContent || "₹ 0").trim();
      const payment = (row.querySelector("td:nth-child(5)")?.textContent || "-").trim();
      const fulfillment = (row.querySelector("td:nth-child(6)")?.textContent || "-").trim();
      const date = (row.querySelector("td:nth-child(7)")?.textContent || "").trim();

      ordersData[id] = {
        id,
        customerName: custName,
        contact,
        address: "-",
        itemsCount,
        total,
        payment,                         // raw text from table cell
        paymentKey: canonicalPayment(payment),
        fulfillment,                     // raw text from table cell
        fulfillmentKey: canonicalFulfillment(fulfillment),
        date,
        items: []
      };
    });
  }

  seedOrdersFromDOM();

  // ---------- Helpers to update DOM row badges ----------
  function normalizeStatusClass(text) {
    const t = (text || "").toString().trim().toLowerCase();
    // canonical keys first (exact matches)
    if (t === 'processing') return "processing";
    if (t === 'shipped') return "shipped"; // shipped uses blue color
    if (t === 'delivered') return "delivered";
    if (t === 'cancelled' || t === 'canceled') return "out";
    if (t === 'refunded' || t === 'refund') return "out";

    // payment / availability
    if (t === 'cod' || t === 'cash' || t === 'cash on delivery') return "available";
    if (t.includes("paid") || t.includes("available")) return "available";

    // fallback keyword checks to handle raw server strings
    if (t.includes("processing")) return "processing";
    if (t.includes("shipped")) return "shipped";
    if (t.includes("delivered") || t.includes("fulfilled")) return "delivered";
    if (t.includes("cancel") || t.includes("canceled")) return "out";
    if (t.includes("refund") || t.includes("refunded")) return "out";

    return "";
  }

  function setRowPaymentBadge(row, paymentText, paymentKey) {
    const cell = row.querySelector("td:nth-child(5)");
    if (!cell) return;
    const display = String(paymentText || '').toUpperCase();
    const cls = paymentClassFor(paymentKey || paymentText);
    cell.innerHTML = `<span class="badge ${cls}">${display}</span>`;
  }

  function setRowFulfillmentBadge(row, statusText, statusKey) {
    const cell = row.querySelector("td:nth-child(6)");
    if (!cell) return;

    // prefer canonical key for consistent display, fallback to raw text
    const key = (statusKey || canonicalFulfillment(statusText || '')).toString().trim().toLowerCase();

    // friendly label from canonical key
    const labelMap = {
      processing: 'Processing',
      shipped: 'Shipped',
      delivered: 'Delivered',
      cancelled: 'Cancelled',
      refunded: 'Refunded',
      other: 'Other'
    };
    const display = labelMap[key] || capitalizeFirst(statusText);

    // class: use normalizeStatusClass on either canonical key or raw text
    const cls = normalizeStatusClass(key || statusText);

    cell.innerHTML = `<span class="badge ${cls}">${display}</span>`;
  }

  // initialize badges in table rows
  function refreshModalActionsFor(orderId) {
    if (!orderModal || activeOrderId !== orderId) return;
    const data = ordersData[orderId];
    const key = (data.fulfillmentKey || canonicalFulfillment(data.fulfillment || '')).toString().trim().toLowerCase();

    if (key === "processing") {
      modalMarkFulfilledBtn.style.display = "";
      modalShipBtn.style.display = "";
      modalRefundBtn.style.display = "";
    } else if (key === "shipped") {
      modalMarkFulfilledBtn.style.display = "";
      modalShipBtn.style.display = "none";
      modalRefundBtn.style.display = "";
    } else if (key === "delivered") {
      modalMarkFulfilledBtn.style.display = "none";
      modalShipBtn.style.display = "none";
      modalRefundBtn.style.display = ""; // or "none" per your policy
    } else {
      modalMarkFulfilledBtn.style.display = "none";
      modalShipBtn.style.display = "none";
      modalRefundBtn.style.display = "none";
    }
  }

  function updateTableRowFromData(orderId) {
    const row = ordersTbody?.querySelector(`tr[data-order-id="${orderId}"]`);
    const data = ordersData[orderId];
    if (!row || !data) return;
    // update totals, payment, fulfillment and date
    const totalCell = row.querySelector("td:nth-child(4)");
    if (totalCell) totalCell.textContent = data.total;

    setRowPaymentBadge(row, data.payment, data.paymentKey);
    setRowFulfillmentBadge(row, data.fulfillment, data.fulfillmentKey);

    const dateCell = row.querySelector("td:nth-child(7)");
    if (dateCell) dateCell.textContent = data.date || "";
  }

  // ---------- Modal open / close / populate ----------
  let activeOrderId = null;

  async function openOrderModalFor(orderId) {
    // try to fetch freshest data from server first (fallbacks to local data)
    const normId = normalizeOrderIdClient(orderId);

    try {
      let serverId = String(orderId || '').trim().replace(/^#/, '');
      if (!serverId.toUpperCase().startsWith('KASH-')) {
        serverId = `KASH-${serverId}`;
      }

      const resp = await authFetch(`${API_BASE}/seller/orders/${encodeURIComponent(serverId)}`);
      if (resp.ok) {
        const o = await resp.json();
        const id = normalizeOrderIdClient(o.orderId || o.id);
        ordersData[id] = {
          id,
          customerName: (o.address && o.address.fullName) || ('id:' + (o.buyerId||'') ),
          contact: (o.address && o.address.phone) || '-',
          address: (o.address && (o.address.addressLine || `${o.address.city||''} ${o.address.pincode||''}`)) || '-',
          itemsCount: (o.items && o.items.length) || 0,
          total: (o.totals && (o.totals.grand || o.totals.subtotal)) || '₹ 0',
          payment: o.payment || '-',
          paymentKey: canonicalPayment(o.payment || ''),
          fulfillment: o.status || '-',
          fulfillmentKey: canonicalFulfillment(o.status || ''),
          date: (o.createdAt ? o.createdAt.split('T')[0] : ''),
          items: o.items || [],
          flagged: !!(o.flagged || o.isFlagged || (o.buyer && (o.buyer.flagged || o.buyer.isFlagged)) || (o.meta && o.meta.flagged)) || !!(ordersData[id]?.flagged)
        };
        orderId = id;
      }
    } catch (err) {
      console.warn('Could not fetch order detail:', err && err.message);
    }

    // continue using local normalized id
    orderId = normalizeOrderIdClient(orderId);
    const data = ordersData[orderId];

    if (!orderModal) { showToast("Order modal not found.", "danger"); return; }
    if (!data) {
      showToast("Order data not found (demo).", "warning");
      return;
    }

    activeOrderId = orderId;

    modalOrderIdEl.textContent = `#${data.id.replace(/^#?/, "")}`;
    modalCustomerEl.textContent = data.customerName || "-";
    if (data.flagged) {
      modalCustomerEl.innerHTML += ' <span class="badge danger">⚠️ Flagged Buyer</span>';
    }
    modalPhoneEl.textContent = data.contact || "-";
    modalAddressEl.textContent = data.address || "-";
    modalTotalEl.textContent = formatCurrency(data.total || "₹ 0");
    modalPaymentEl.textContent = String(data.payment || '-').toUpperCase();

    // canonical fulfillment key (single source of truth for modal)
    const _modalFulKey = (data.fulfillmentKey || canonicalFulfillment(data.fulfillment || '')).toString().trim().toLowerCase();
      const modalFulLabel = {
        processing: 'Processing',
        shipped: 'Shipped',
        delivered: 'Delivered',
        cancelled: 'Cancelled',
        refunded: 'Refunded'
      }[_modalFulKey] || capitalizeFirst(data.fulfillment || '-');

      modalStatusEl.textContent = modalFulLabel;

    // Items list
    modalItemsEl.innerHTML = "";
    if (data.items && data.items.length) {
      const ul = document.createElement("div");
      ul.innerHTML = `<h4>Items (${data.items.length})</h4>`;
      data.items.forEach(it => {
        const r = document.createElement("div");
        r.style.display = "flex";
        r.style.justifyContent = "space-between";
        r.style.padding = "8px 0";
        const qty = it.quantity || it.qty || it.qtyOrdered || 1;
        const price = it.price || it.unitPrice || it.rate || '';
        r.innerHTML = `<div>${it.name} <small class="muted">x${qty}</small></div><div>${price}</div>`;
        ul.appendChild(r);
      });
      modalItemsEl.appendChild(ul);
    } else {
      modalItemsEl.innerHTML = `<div class="muted">Items: ${data.itemsCount}</div>`;
    }

    // ✅ Show/hide buttons based on canonical fulfillment key
    // Rules:
    // processing -> allow Mark Fulfilled, Mark Shipped, Refund
    // shipped    -> allow Mark Fulfilled, Refund (hide Ship)
    // delivered  -> allow Refund only (or hide refund if your policy differs)
    // cancelled / refunded -> hide all actions
    if (_modalFulKey === "processing") {
      modalMarkFulfilledBtn.style.display = "";
      modalShipBtn.style.display = "";
      modalRefundBtn.style.display = "";
      modalRefundBtn.disabled = true; // disable refund until shipped/delivered
    } else if (_modalFulKey === "shipped") {
      modalMarkFulfilledBtn.style.display = "";
      modalShipBtn.style.display = "none";
      modalRefundBtn.style.display = "";
      modalRefundBtn.disabled = true; // disable refund until delivered
    } else if (_modalFulKey === "delivered") {
      modalMarkFulfilledBtn.style.display = "none";
      modalShipBtn.style.display = "none";
      modalRefundBtn.style.display = ""; // set to "none" here if you don't allow refunds after delivery
      modalRefundBtn.disabled = false; // enable refund for delivered orders
    } else if (_modalFulKey === "cancelled" || _modalFulKey === "refunded") {
      modalMarkFulfilledBtn.style.display = "none";
      modalShipBtn.style.display = "none";
      modalRefundBtn.style.display = "none";
      modalRefundBtn.disabled = true;
    } else {
      // safer default: hide actions if state is unknown
      modalMarkFulfilledBtn.style.display = "none";
      modalShipBtn.style.display = "none";
      modalRefundBtn.style.display = "none";
    }

    // show modal
    orderModal.classList.add("show");
    orderModal.setAttribute("aria-hidden", "false");
    setTimeout(() => modalMarkFulfilledBtn?.focus(), 120);
  }

  function closeOrderModal() {
    if (!orderModal) return;
    orderModal.classList.remove("show");
    orderModal.setAttribute("aria-hidden", "true");
    activeOrderId = null;
  }

  // close modal on Esc key
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && orderModal && orderModal.classList.contains("show")) {
      closeOrderModal();
    }
  });

  // close when clicking background
  orderModal?.addEventListener("click", (e) => {
    if (e.target === orderModal) closeOrderModal();
  });

  closeOrderModalBtn?.addEventListener("click", closeOrderModal);

  // ---------- Order action handlers (server-backed) ----------
  async function markOrderAsFulfilled(orderId) {
    const normId = normalizeOrderIdClient(orderId);
    const data = ordersData[normId];
    if (!data) return showToast('Order not found (client).', 'warning');

    try {
      const res = await apiPatchOrder(normId, { status: 'Fulfilled' });
      await loadSellerOrdersFromServer();
      showToast(`Order ${res.orderId || normId} marked as Fulfilled`, 'success');
    } catch (err) {
      showToast(`Failed to mark fulfilled: ${err.message}`, 'danger');
      // fall back to client-only update if you want (commented out)
      // data.fulfillment = 'Fulfilled'; updateTableRowFromData(normId);
    }
  }

  async function shipOrder(orderId) {
    const normId = normalizeOrderIdClient(orderId);
    const data = ordersData[normId];
    if (!data) return showToast('Order not found (client).', 'warning');

    try {
      const res = await apiPatchOrder(normId, { status: 'Shipped' });
      await loadSellerOrdersFromServer();
      showToast(`Order ${res.orderId || normId} marked as Shipped`, 'info');
    } catch (err) {
      showToast(`Failed to mark shipped: ${err.message}`, 'danger');
    }
  }

  function refundOrder(orderId) {
    const normId = normalizeOrderIdClient(orderId);
    const data = ordersData[normId];
    if (!data) return showToast('Order not found (client).', 'warning');

    customConfirm(`Refund order ${normId}? This will mark payment as Refunded.`, async (confirmed) => {
      if (!confirmed) return;
      try {
        const res = await apiPatchOrder(normId, { status: 'Refunded', payment: 'Refunded' });
        await loadSellerOrdersFromServer();
        showToast(`Order ${res.orderId || normId} refunded`, 'warning');
      } catch (err) {
        showToast(`Failed to refund: ${err.message}`, 'danger');
      }
    });
  }

  // modal action buttons
  modalMarkFulfilledBtn?.addEventListener("click", () => {
    if (!activeOrderId) return;
    markOrderAsFulfilled(activeOrderId);
  });
  modalShipBtn?.addEventListener("click", () => {
    if (!activeOrderId) return;
    shipOrder(activeOrderId);
  });
  modalRefundBtn?.addEventListener("click", () => {
    if (!activeOrderId) return;
    refundOrder(activeOrderId);
  });

  // ---------- Event delegation for table action buttons ----------
  ordersTbody?.addEventListener("click", (e) => {
    const viewBtn = e.target.closest(".view-order");
    if (viewBtn) {
      const id = viewBtn.dataset.id || viewBtn.closest("tr")?.dataset.orderId;
      if (id) openOrderModalFor(id);
      return;
    }

    const shipBtn = e.target.closest(".mark-shipped");
    if (shipBtn) {
      const id = shipBtn.dataset.id || shipBtn.closest("tr")?.dataset.orderId;
      if (!id) return;
      const data = ordersData[id] || {};
      const key = (data.fulfillmentKey || canonicalFulfillment(data.fulfillment || '')).toString().trim().toLowerCase();

      if (key === 'processing') {
        // processing -> mark as Shipped
        shipOrder(id);
      } else if (key === 'shipped') {
        // shipped -> mark as Delivered / Fulfilled
        markOrderAsFulfilled(id);
      } else {
        // no-op: state not actionable (delivered/cancelled/refunded/other)
        showToast('Action not available for this order state.', 'info');
      }
      return;
    }

    const refundBtn = e.target.closest(".refund-order");
    if (refundBtn) {
      const id = refundBtn.dataset.id || refundBtn.closest("tr")?.dataset.orderId;

      const data = ordersData[id] || {};
      const key = (data.fulfillmentKey || canonicalFulfillment(data.fulfillment || '')).toLowerCase();

      // 🔒 Only allow refund if delivered
      if (key !== "delivered") {
        showToast("Refund allowed only after delivery.", "warning");
        return;
      }

      if (id) refundOrder(id);
      return;
    }

    // you can add more delegated actions (delete, print, invoice) here
  });

  // ---------- Filtering & Searching ----------
  function normalizeText(s) { return (s || "").toString().toLowerCase(); }

  function applyFilters() {
  const q = normalizeText(orderSearchInput?.value || "");
  const status = normalizeText(filterStatus?.value || "");   // these option values must be canonical keys
  const payment = normalizeText(filterPayment?.value || "");
  const dateVal = (filterDate?.value || "").trim();

  ordersTbody?.querySelectorAll("tr").forEach(row => {
    const id = row.dataset.orderId || "";
    const data = ordersData[id] || {};
    const combinedText = [
      data.id, data.customerName, data.contact, data.total, data.payment, data.fulfillment, data.date
    ].join(" ").toLowerCase();

    const matchesSearch = !q || combinedText.includes(q);

    // use canonical keys
    const matchesStatus = !status || (data.fulfillmentKey || '') === status;
    const matchesPayment = !payment || (data.paymentKey || '') === payment;

    const matchesDate = !dateVal || (data.date || "") === dateVal;

    const show = matchesSearch && matchesStatus && matchesPayment && matchesDate;
    row.style.display = show ? "" : "none";
  });
}

  // debounce helper
  function debounce(fn, wait = 250) {
    let t;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  orderSearchInput?.addEventListener("input", debounce(() => applyFilters(), 180));
  filterStatus?.addEventListener("change", applyFilters);
  filterPayment?.addEventListener("change", applyFilters);
  filterDate?.addEventListener("change", applyFilters);

  // ---------- Global search hook ----------
  globalSearchBtn?.addEventListener("click", () => {
    const q = (globalSearchInput?.value || "").trim();
    if (!q) {
      orderSearchInput?.focus();
      return;
    }
    if (orderSearchInput) {
      orderSearchInput.value = q;
      applyFilters();
      orderSearchInput.focus();
    } else {
      showToast("Search not available on this page.", "info");
    }
  });
  globalSearchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") globalSearchBtn?.click();
  });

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

  // call this on page load to fetch seller's orders from backend
  async function loadSellerOrdersFromServer() {
    try {
      const resp = await authFetch(`${API_BASE}/seller/orders`);
      if (!resp.ok) {
        const txt = await resp.text().catch(()=> '');
        showToast(`Failed to load orders: ${txt || resp.status}`, 'danger');
        return;
      }
      const arr = await resp.json();
      if (!ordersTbody) return;

      // clear current data + table
      Object.keys(ordersData).forEach(k => delete ordersData[k]);
      ordersTbody.innerHTML = '';

      arr.forEach(o => {
        const id = normalizeOrderIdClient(o.orderId || o.id);
        ordersData[id] = {
          id,
          customerName: (o.address && o.address.fullName) || ('id:' + (o.buyerId||'')),
          contact: (o.address && o.address.phone) || '-',
          address: (o.address && (o.address.addressLine || `${o.address.city||''} ${o.address.pincode||''}`)) || '-',
          itemsCount: (o.items && o.items.length) || 0,
          total: (o.totals && (o.totals.grand || o.totals.subtotal)) || '₹ 0',
          payment: o.payment || '-',
          paymentKey: canonicalPayment(o.payment || ''),
          fulfillment: o.status || '-',
          fulfillmentKey: canonicalFulfillment(o.status || ''),
          date: (o.createdAt ? o.createdAt.split('T')[0] : ''),
          items: o.items || [],
          flagged: !!(o.flagged || o.isFlagged || (o.buyer && (o.buyer.flagged || o.buyer.isFlagged)) || (o.meta && o.meta.flagged))
        };

        const tr = document.createElement('tr');
        tr.dataset.orderId = id;

        let actionButtons = `
          <button class="icon-btn view-order" data-id="${id}" title="View Order">
            <i class="fa fa-eye"></i>
          </button>
        `;
        if (ordersData[id].fulfillmentKey === "processing") {
          actionButtons += `
            <button class="icon-btn mark-shipped" data-id="${id}" title="Mark as Shipped">
              <i class="fa fa-truck"></i>
            </button>
            <button class="icon-btn refund-order" data-id="${id}" title="Refund Order">
              <i class="fa fa-undo-alt"></i>
            </button>
          `;
        } else if (ordersData[id].fulfillmentKey === "shipped") {
          actionButtons += `
            <button class="icon-btn mark-shipped" data-id="${id}" title="Mark as Delivered">
              <i class="fa fa-check-circle"></i>
            </button>
            <button class="icon-btn refund-order" data-id="${id}" title="Refund Order">
              <i class="fa fa-undo-alt"></i>
            </button>
          `;
        } else if (ordersData[id].fulfillmentKey === "delivered") {
          actionButtons += `
            <button class="icon-btn refund-order" data-id="${id}" title="Refund Order">
              <i class="fa fa-undo-alt"></i>
            </button>
          `;
        }

        tr.innerHTML = `
          <td class="order-id-cell" style="min-height:56px; vertical-align:middle; padding:12px 8px;">
            <div style="display:flex; align-items:center; gap:6px;">
              <strong>#${id}</strong>
              ${ordersData[id].flagged ? `<i class="fa fa-exclamation-triangle" title="Flagged buyer" style="color:#dc2626;font-size:14px;"></i>` : ''}
            </div>
          </td>

          <td class="cust-td">
            <div class="cust-cell-inner">
              <div class="cust-info">
                <span class="cust-name">${ordersData[id].customerName}</span>
                <span class="muted">${ordersData[id].contact}</span>
              </div>
            </div>
          </td>

          <td>${ordersData[id].itemsCount}</td>
          <td>${ordersData[id].total}</td>
          <td>
            <span class="badge ${paymentClassFor(ordersData[id].paymentKey)}">
              ${String(ordersData[id].payment || '').toUpperCase()}
            </span>
          </td>
          <td>
            <span class="badge ${normalizeStatusClass(ordersData[id].fulfillmentKey)}">
              ${{
                processing: 'Processing',
                shipped: 'Shipped',
                delivered: 'Delivered',
                cancelled: 'Cancelled',
                refunded: 'Refunded'
              }[ordersData[id].fulfillmentKey] || capitalizeFirst(ordersData[id].fulfillment)}
            </span>
          </td>
          <td>${ordersData[id].date}</td>
          <td style="text-align:right">
            <div class="actions">${actionButtons}</div>
          </td>
        `;
        ordersTbody.appendChild(tr);
      });

      initialSyncTable();

      const __qs = new URLSearchParams(window.location.search);
      const __q = (__qs.get('search') || '').trim();
      if (__q && orderSearchInput) {
        orderSearchInput.value = __q;
        applyFilters();
      }
    } catch (err) {
      showToast(`Error loading orders: ${err.message}`, 'danger');
    }
  }

  // ---------- Initial sync (render badges from seeded data) ----------
  function initialSyncTable() {
    Object.keys(ordersData).forEach(id => updateTableRowFromData(id));
  }
  initialSyncTable();

  // --- O: fallback apply of ?search= (in case server load fails) ---
  (function () {
    const __q = (new URLSearchParams(window.location.search).get('search') || '').trim();
    if (__q && orderSearchInput) {
      orderSearchInput.value = __q;
      applyFilters();
    }
  })();

  // ---------- Expose API for debugging / server integration ----------
  window.__KashCartOrders = {
    getOrders: () => ordersData,
    updateOrder: (id, patch) => {
      if (!ordersData[id]) return false;
      Object.assign(ordersData[id], patch);
      updateTableRowFromData(id);
      // if modal open for this order, update modal UI
      if (activeOrderId === id) {
        modalTotalEl.textContent = ordersData[id].total || modalTotalEl.textContent;
        modalPaymentEl.textContent = String(ordersData[id].payment || '-').toUpperCase();

        // ✅ use canonical fulfillment key for consistency
        const key = ordersData[id].fulfillmentKey || canonicalFulfillment(ordersData[id].fulfillment || '');
        const labelMap = {
          processing: 'Processing',
          shipped: 'Shipped',
          delivered: 'Delivered',
          cancelled: 'Cancelled',
          refunded: 'Refunded'
        };
        modalStatusEl.textContent = labelMap[key] || capitalizeFirst(ordersData[id].fulfillment || '-');

        // keep modal buttons in sync if modal is open
        refreshModalActionsFor(id);
      }
      return true;
    },
    openModal: openOrderModalFor
  };

  // ---------- Minimal styles for toast & confirm (in-case not in CSS) ----------
  const injectedStyle = document.createElement("style");
  injectedStyle.textContent = `
    .kc-toast {
      position: fixed;
      right: 18px;
      bottom: 18px;
      background: rgba(17,24,39,0.95);
      color: white;
      padding: 10px 14px;
      border-radius: 8px;
      transform: translateY(8px);
      opacity: 0;
      transition: opacity .22s ease, transform .22s ease;
      z-index: 120000;
      font-size: 13px;
    }
    .kc-toast.kc-toast-show { opacity: 1; transform: translateY(0); }
    .kc-toast.info { background: rgba(55,65,81,0.95); }
    .kc-toast.success { background: rgba(16,185,129,0.95); }
    .kc-toast.warning { background: rgba(245,158,11,0.95); }
    .kc-toast.danger { background: rgba(239,68,68,0.95); }

    .kc-custom-confirm {
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,0.45);
      display:flex;
      align-items:center;
      justify-content:center;
      z-index:120001;
    }
    .badge.danger {
      background: #dc2626;
      color: white;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 11px;
      margin-left: 6px;
    }
    /* Customer column: centered name+phone, flag pinned top-right */
    .cust-td {
      position: relative; /* so the flag can be positioned inside the cell corner */
      padding: 12px 16px;
      vertical-align: middle;
    }

    /* inner wrapper to center content in the cell */
    .cust-cell-inner {
      display: flex;
      align-items: center;
      justify-content: center; /* center horizontally */
      min-height: 44px;        /* comfortable row height */
      position: relative;
      gap: 8px;
    }

    /* stacked name + phone, centered */
    .cust-info {
      display: flex;
      flex-direction: column;
      align-items: center; /* center text horizontally */
      text-align: center;
      min-width: 0; /* allow truncation */
    }

    .cust-name {
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 260px; /* adjust as needed */
    }

    .cust-info .muted {
      font-size: 12px;
      color: #6b7280;
      margin-top: 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 260px;
    }

    /* Flag icon pinned to the top-right corner (inside the cell) */
    .cust-flag {
      position: absolute;
      top: 8px;
      right: 10px;
      pointer-events: none; /* non-interactive for now */
    }

    .cust-flag i.fa {
      color: #dc2626;
      font-size: 16px;
      background: rgba(255,255,255,0.9);
      border-radius: 3px;
      padding: 2px 4px;
      line-height: 1;
    }

    /* Responsive fallback: on small screens, reduce max-width and move flag slightly */
    @media (max-width: 640px) {
      .cust-name, .cust-info .muted { max-width: 160px; }
      .cust-flag { right: 6px; top: 4px; }
    }
    .kc-confirm-box {
      background: white;
      padding: 16px;
      border-radius: 8px;
      max-width: 420px;
      width: 100%;
      box-shadow: 0 8px 24px rgba(0,0,0,0.15);
    }
  `;
  document.head.appendChild(injectedStyle);

  // If you want to load from server, call this:
  loadSellerOrdersFromServer();

})();
