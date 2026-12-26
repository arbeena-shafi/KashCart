// seller/javascript/customers.js (server-backed version)

// Authentication (same pattern as dashboard/orders)
import { requireUserOrRedirect, authFetch, getUser, clearUser } from "./auth-client.js";
requireUserOrRedirect("/seller/html/login.html");
const API_BASE = window.__API_BASE__ || "http://localhost:5001";

(function () {
  // --- In-memory map of customers keyed by buyerId (populated from server) ---
  const customersData = {}; // will be populated by loadCustomers()

  // --- Helper DOM references ---
  const customerModal = document.getElementById('customerModal');
  const closeCustomerModalBtn = document.getElementById('closeCustomerModal');
  const btnBlockCustomer = document.getElementById('btnBlockCustomer');
  const customersTbody = document.getElementById('customersTbody');
  const customerSearchInput = document.getElementById('customerSearch');
  const filterSelect = document.getElementById('filterCustomerStatus');
  const globalSearchInput = document.getElementById('global-search');
  const globalSearchBtn = document.getElementById('searchBtn');
  const logoutBtn = document.getElementById('logoutBtn');

  let activeModalCustomerId = null;

  // --- Small utilities ---
  function normalizeStatus(s) { return (s || '').toString().trim().toLowerCase(); }

  function showToast(message) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.className = "show";
    setTimeout(() => { toast.className = toast.className.replace("show", ""); }, 3000);
  }

  // --- Render helpers ---
  function createTableRow(cust) {
    // cust: { buyerId, name, email, phone, totalOrders, totalSpent, status, recentOrders }
    const tr = document.createElement('tr');
    tr.setAttribute('data-customer-id', String(cust.buyerId || cust.buyerId));
    tr.innerHTML = `
      <td class="customer-col" style="padding-left:14px;">
        <div class="cust-row" style="display:flex;align-items:center;gap:12px;">
          <!-- fixed thumbnail column -->
          <div class="thumb" style="flex:0 0 48px; width:48px; height:48px; border-radius:8px; overflow:hidden;">
            <img src="/images/default-avatar.jpg"
                alt="${escapeHtml(cust.name||'')}"
                style="width:100%; height:100%; object-fit:cover; display:block;" />
          </div>

          <!-- flexible text column -->
          <div class="cust-info" style="flex:1 1 auto; min-width:0; display:flex; flex-direction:column; justify-content:center;">
            <strong class="cust-name" style="font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(cust.name || '-')}</strong>
            <span class="muted" style="font-size:12px; color:#6b7280; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(cust.address||'')}</span>
          </div>
        </div>
      </td>

      <td class="cust-email">
        <span>${escapeHtml(cust.email || '')}</span>
      </td>
      <td>${escapeHtml(cust.phone || '')}</td>
      <td>${Number(cust.totalOrders || 0)}</td>
      <td>₹ ${Number(cust.totalSpent || 0)}</td>
      <td><span class="badge ${badgeClassFor(cust.status)}">${badgeTextFor(cust.status)}</span></td>
      <td style="text-align:center">
        <div class="actions">
          <button class="icon-btn view-customer" title="View customer" data-id="${escapeAttr(cust.buyerId)}">
            <i class="fa fa-eye"></i>
          </button>
        </div>
      </td>
    `;
    return tr;
  }

  function escapeHtml(s) {
    if (!s && s !== 0) return '';
    return String(s).replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  }
  function escapeAttr(s) { return escapeHtml(String(s || '')); }

  function badgeClassFor(status) {
    const ns = normalizeStatus(status);
    if (ns === 'active' || ns === 'available') return 'available';
    if (ns === 'blocked' || ns === 'out') return 'out';
    if (ns === 'vip') return 'vip';
    return '';
  }
  function badgeTextFor(status) {
    const ns = normalizeStatus(status);
    if (ns === 'active' || ns === 'available') return 'Active';
    if (ns === 'blocked' || ns === 'out') return 'Blocked';
    if (ns === 'vip') return 'VIP';
    return status || '-';
  }

  function clearTable() {
    if (!customersTbody) return;
    customersTbody.innerHTML = '';
  }

  function renderTableFromMap() {
    if (!customersTbody) return;
    clearTable();
    // convert values to array and sort by totalOrders desc
    const arr = Object.values(customersData).sort((a,b) => (b.totalOrders || 0) - (a.totalOrders || 0));
    arr.forEach(c => {
      customersTbody.appendChild(createTableRow(c));
    });
  }

  // --- Fetch customers from backend for current seller ---
  async function loadCustomers() {
    try {
      const r = await authFetch(`${API_BASE}/seller/customers`);      
      if (!r.ok) {
        console.warn('Failed to load customers', r.status);
        showToast('Unable to load customers from server.');
        return;
      }
      const list = await r.json(); // expected array of aggregated customers
      // populate map keyed by buyerId
      Object.keys(customersData).forEach(k => delete customersData[k]); // clear
      (list || []).forEach(c => {
        // ensure consistent keys we use later
        const key = String(c.buyerId || c.buyer_id || c.id || '');
        customersData[key] = {
          buyerId: key,
          name: c.name || '',
          email: c.email || '',
          phone: c.phone || '',
          address: c.address || '',
          totalOrders: Number(c.totalOrders || 0),
          totalSpent: Number(c.totalSpent || 0),
          status: c.status || '',
          recentOrders: c.recentOrders || c.orders || []
        };
      });

      renderTableFromMap();
    } catch (err) {
      console.error('loadCustomers error', err);
      showToast('Network error while loading customers.');
    }
  }

  // --- Modal/helpers for rendering a single customer (uses customersData) ---
  function renderRecentOrdersInModal(containerEl, orders) {
    containerEl.innerHTML = '<h4>Recent orders</h4>';
    if (!orders || !orders.length) {
      containerEl.innerHTML += '<div class="muted" style="padding-top:6px">No recent orders</div>';
      return;
    }
    orders.forEach(o => {
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.justifyContent = 'space-between';
      row.style.padding = '8px 0';
      const left = `<div><strong>${escapeHtml(o.orderId || o.id || '')}</strong> <span class="muted" style="font-size:13px">• ${escapeHtml((o.createdAt||o.date||'').toString())}</span></div>`;
      const right = `<div>₹ ${Number(((o.totals && (o.totals.grand || o.totals.subtotal)) || 0))}</div>`;
      row.innerHTML = left + right;
      containerEl.appendChild(row);
    });
  }

  function openModalForCustomer(buyerId) {
    const data = customersData[buyerId];
    if (!data) {
      showToast('Customer data not found.');
      return;
    }

    activeModalCustomerId = buyerId;

    document.getElementById('modalCustomerName').textContent = data.name || '-';
    document.getElementById('modalCustomerEmail').textContent = data.email || '-';
    document.getElementById('modalCustomerPhone').textContent = data.phone || '-';
    document.getElementById('modalCustomerAddress').textContent = data.address || '-';
    document.getElementById('modalCustomerOrders').textContent = data.totalOrders ?? 0;
    document.getElementById('modalCustomerSpent').textContent = `₹ ${data.totalSpent ?? 0}`;
    document.getElementById('modalCustomerStatus').textContent = data.status || '-';

    const recent = document.getElementById('modalCustomerRecent');
    renderRecentOrdersInModal(recent, data.recentOrders || []);

    configureBlockButtonFor(data);

    // show modal
    if (!customerModal) return;
    customerModal.classList.add('show');
    customerModal.setAttribute('aria-hidden', 'false');
    setTimeout(() => { btnBlockCustomer?.focus(); }, 120);
  }

  function configureBlockButtonFor(customerData) {
    if (!btnBlockCustomer) return;
    btnBlockCustomer.classList.remove('block-btn', 'secondary');
    btnBlockCustomer.removeAttribute('data-customer-id');

    const isBlocked = normalizeStatus(customerData.status) === 'blocked';
    if (isBlocked) {
       btnBlockCustomer.textContent = 'Unblock';
       btnBlockCustomer.classList.add('unblock-btn'); 
    } else {
      btnBlockCustomer.textContent = 'Block';
      btnBlockCustomer.classList.add('block-btn');
    }
    btnBlockCustomer.setAttribute('data-customer-id', customerData.buyerId);
  }

  // --- Block/unblock: send PATCH to backend and update UI on success ---
  async function patchCustomerStatus(buyerId, newStatus) {
    try {
      const resp = await authFetch(`${API_BASE}/seller/customers/${encodeURIComponent(buyerId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus })
      });
      if (!resp.ok) {
        const txt = await resp.text().catch(()=>null);
        showToast('Failed to update status: ' + (txt || resp.statusText));
        return false;
      }
      // success -> update local map and re-render table & modal
      if (customersData[buyerId]) {
        customersData[buyerId].status = newStatus;
        renderTableFromMap();
        if (activeModalCustomerId === buyerId) {
          document.getElementById('modalCustomerStatus').textContent = newStatus;
          configureBlockButtonFor(customersData[buyerId]);
        }
      }
      return true;
    } catch (err) {
      console.error('patchCustomerStatus error', err);
      showToast('Network error while updating status.');
      return false;
    }
  }

  // toggle handler attached to modal button
  btnBlockCustomer?.addEventListener('click', async () => {
    const buyerId = btnBlockCustomer.getAttribute('data-customer-id') || activeModalCustomerId;
    if (!buyerId) return;
    const current = customersData[buyerId] && customersData[buyerId].status;
    const newStatus = (normalizeStatus(current) === 'blocked') ? 'Active' : 'Blocked';
    btnBlockCustomer.disabled = true;
    const ok = await patchCustomerStatus(buyerId, newStatus);
    btnBlockCustomer.disabled = false;
    if (ok) showToast(`${newStatus} ${buyersText(buyerId)}`);
  });

  function buyersText(bid) { return (customersData[bid] && customersData[bid].name) ? customersData[bid].name : 'customer'; }

  // --- Event delegation for "View customer" action buttons ---
  customersTbody?.addEventListener('click', (e) => {
    const btn = e.target.closest('.view-customer');
    if (!btn) return;
    const id = btn.dataset.id;
    if (!id) return;
    openModalForCustomer(id);
  });

  // --- Filtering and Searching --- //
  function rowMatchesFilters(row, searchQ, statusFilter) {
    const text = row.textContent.toLowerCase();
    const matchesSearch = !searchQ || text.includes(searchQ);
    if (!matchesSearch) return false;
    if (!statusFilter) return true;
    const statusSpan = row.querySelector('td:nth-child(6) .badge');
    const rowStatus = statusSpan ? normalizeStatus(statusSpan.textContent) : '';
    return rowStatus === statusFilter;
  }

  function applyFilters() {
    const q = (customerSearchInput?.value || '').toLowerCase().trim();
    const status = normalizeStatus(filterSelect?.value || '');
    document.querySelectorAll('#customersTbody tr').forEach(row => {
      const show = rowMatchesFilters(row, q, status);
      row.style.display = show ? '' : 'none';
    });
  }

  customerSearchInput?.addEventListener('input', applyFilters);
  filterSelect?.addEventListener('change', applyFilters);

  // --- Global search in header ---
  globalSearchBtn?.addEventListener('click', () => {
    const q = (globalSearchInput?.value || '').trim();
    if (!q) {
      customerSearchInput?.focus();
      return;
    }
    if (customerSearchInput) {
      customerSearchInput.value = q;
      applyFilters();
      customerSearchInput.focus();
    } else {
      showToast('Search feature not available on this page.');
    }
  });
  globalSearchInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') globalSearchBtn?.click(); });

  // --- Modal close handlers ---
  function closeCustomerModal() {
    if (!customerModal) return;
    customerModal.classList.remove('show');
    customerModal.setAttribute('aria-hidden', 'true');
    activeModalCustomerId = null;
  }
  closeCustomerModalBtn?.addEventListener('click', closeCustomerModal);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && customerModal && customerModal.classList.contains('show')) closeCustomerModal(); });
  customerModal?.addEventListener('click', (e) => { if (e.target === customerModal) closeCustomerModal(); });

  // --- small helper to render initial table (called after load) ---
  function initialRender() {
    // apply badges/styling (table rows will be rendered from map)
    renderTableFromMap();
  }

  // --- Public API (kept similar to before) ---
  window.__KashCartCustomers = {
    getData: () => customersData,
    setCustomerStatus: (id, status) => {
      if (!customersData[id]) return false;
      customersData[id].status = status;
      renderTableFromMap();
      if (activeModalCustomerId === id) {
        document.getElementById('modalCustomerStatus').textContent = status;
        configureBlockButtonFor(customersData[id]);
      }
      return true;
    },
    openModalFor: openModalForCustomer
  };

  // --- init: load from server then render ---
  loadCustomers().then(initialRender);

})();

// --- Toast utility ---
function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = "show";
  setTimeout(() => {
    toast.className = toast.className.replace("show", "");
  }, 3000);
}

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

  // Confirm button inside modal
  const confirmLogout = logoutModal.querySelector("#confirmLogout");
  if (confirmLogout) {
    confirmLogout.addEventListener("click", async () => {
      confirmLogout.disabled = true;

      const API_BASE = window.__API_BASE__ || 'http://127.0.0.1:5001';
      try {
        await fetch(`${API_BASE.replace(/\/+$/, '')}/auth/logout`, {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store'
        });
      } catch (_) {
        // ignore network errors
      }

      try {
        clearUser();
        localStorage.removeItem('isAdminLoggedIn'); // legacy flag if any
      } catch (_) {}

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