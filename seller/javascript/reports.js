// seller/javascript/reports.js

import { requireUserOrRedirect, authFetch, getUser, clearUser } from "./auth-client.js";
requireUserOrRedirect("/seller/html/login.html");

(function () {
  // lightweight toast (uses existing showToast if available)
  if (typeof window.showToast !== 'function') {
    if (!document.getElementById('toast')) {
      const t = document.createElement('div');
      t.id = 'toast';
      t.style.position = 'fixed';
      t.style.bottom = '20px';
      t.style.right = '20px';
      t.style.minWidth = '220px';
      t.style.background = '#111827';
      t.style.color = '#fff';
      t.style.padding = '10px 14px';
      t.style.borderRadius = '8px';
      t.style.zIndex = '1200';
      t.style.opacity = '0';
      t.style.transition = 'opacity 0.35s';
      document.body.appendChild(t);
    }
    window.showToast = function (msg, duration = 3000) {
      const toast = document.getElementById('toast');
      if (!toast) return;
      toast.textContent = msg;
      toast.style.opacity = '1';
      setTimeout(() => {
        toast.style.opacity = '0';
      }, duration);
    };
  }

  // Element refs
  const reportRangeEl = document.getElementById('reportRange');
  const exportBtn = document.getElementById('exportCsv');
  const salesCanvas = document.getElementById('salesChart');
  const paymentsCanvas = document.getElementById('paymentsChart');

  // stat elems
  const statSales = document.getElementById('statSales');
  const statOrders = document.getElementById('statOrders');
  const statAOV = document.getElementById('statAOV');
  const statRefunds = document.getElementById('statRefunds');

  // tables
  const topProductsTableBodySelector = '.tables-row .table-card:nth-child(1) .reports-table tbody';
  const topCustomersTableBodySelector = '.tables-row .table-card:nth-child(2) .reports-table tbody';

  // Chart instances
  let salesChart = null;
  let paymentsChart = null;

  // minimal demo fallback (keeps your previous demo behavior)
  const demoFallback = {
    stats: { sales: '₹ 124,240', orders: '2,340', aov: '₹ 530', refunds: '₹ 4,120' },
    monthly: { labels: ['Sep','Oct','Nov','Dec','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug'], data: [8200,9100,10400,12000,11000,9800,12500,13200,14000,15000,16000,12440] },
    payments: { card: 45, upi: 30, cod: 18, wallet: 7, other: 0 },
    topProducts: [],
    topCustomers: []
  };

  // Format currency (simple)
  function formatCurrency(v) {
    if (v === null || v === undefined) return '₹ 0';
    if (typeof v === 'number') return '₹ ' + v.toLocaleString();
    return String(v);
  }

  // Render functions
  function updateStatCards(stats) {
    if (!stats) return;
    statSales && (statSales.textContent = typeof stats.sales === 'number' ? `₹ ${stats.sales.toLocaleString()}` : stats.sales || '₹ 0');
    statOrders && (statOrders.textContent = stats.orders ?? 0);
    statAOV && (statAOV.textContent = typeof stats.aov === 'number' ? `₹ ${stats.aov.toLocaleString()}` : stats.aov || '₹ 0');
    statRefunds && (statRefunds.textContent = typeof stats.refunds === 'number' ? `₹ ${stats.refunds.toLocaleString()}` : stats.refunds || '₹ 0');
  }

  function renderTopProducts(rows) {
    const tbody = document.querySelector(topProductsTableBodySelector);
    if (!tbody) return;
    tbody.innerHTML = '';
    if (!Array.isArray(rows) || rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" class="muted">No product data</td></tr>';
      return;
    }
    rows.forEach(r => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${escapeHtml(r.name || r.productId || '')}</td>
        <td>${Number(r.units || 0)}</td>
        <td>${formatCurrency(r.revenue || 0)}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function renderTopCustomers(rows) {
    const tbody = document.querySelector(topCustomersTableBodySelector);
    if (!tbody) return;
    tbody.innerHTML = '';
    if (!Array.isArray(rows) || rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" class="muted">No customer data</td></tr>';
      return;
    }
    rows.forEach(r => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${escapeHtml(r.name || r.buyerId || '')}</td>
        <td>${Number(r.orders || 0)}</td>
        <td>${formatCurrency(r.spent || 0)}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[&<>"']/g, (m) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  }

  function upsertSalesChart(labels, data) {
    if (!salesCanvas) return;
    const ctx = salesCanvas.getContext('2d');
    if (salesChart) {
      salesChart.data.labels = labels;
      salesChart.data.datasets[0].data = data;
      salesChart.update();
      return;
    }
    salesChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Sales (₹)',
          data,
          fill: true,
          tension: 0.3,
          backgroundColor: 'rgba(11,95,255,0.08)',
          borderColor: '#0b5fff',
          pointRadius: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false } },
          y: { ticks: { callback: v => '₹ ' + v }, grid: { color: 'rgba(15,23,42,0.04)' } }
        }
      }
    });
  }

  function upsertPaymentsChart(paymentsObj) {
    if (!paymentsCanvas) return;
    const ctx = paymentsCanvas.getContext('2d');
    const labels = ['Card','UPI','Cash on Delivery','Wallet','Other'];
    const keys = ['card','upi','cod','wallet','other'];
    const data = keys.map(k => Number(paymentsObj && paymentsObj[k] ? paymentsObj[k] : 0));

    if (paymentsChart) {
      paymentsChart.data.datasets[0].data = data;
      paymentsChart.update();
      return;
    }
    paymentsChart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{ data, backgroundColor: ['#0b5fff','#10b981','#f59e0b','#ef4444','#9ca3af'] }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } }
      }
    });
  }

  // Build request URL using API base 
  function buildReportsUrl(rangeDays) {
    const base = (window.__API_BASE__ && String(window.__API_BASE__).trim()) || 'http://127.0.0.1:5001';
    return new URL(`/seller/reports?range=${encodeURIComponent(rangeDays)}`, base).toString();
  }

  // fetch reports from backend, fall back to demo if network fails
  async function loadReports(rangeDays = 365) {
    const url = buildReportsUrl(rangeDays);
    try {
      const resp = await authFetch(url);
      if (!resp.ok) {
        const txt = await resp.text().catch(()=>null);
        showToast('Failed to load reports from server. Using demo data.');
        console.warn('reports fetch failed:', resp.status, txt);
        applyReportData(demoFallback);
        return;
      }
      const json = await resp.json();
      applyReportData(json || demoFallback);
    } catch (err) {
      console.error('reports fetch error', err);
      showToast('Network error while fetching reports. Using demo data.');
      applyReportData(demoFallback);
    }
  }

  function applyReportData(payload) {
    if (!payload) payload = demoFallback;
    updateStatCards(payload.stats);
    const labels = (payload.monthly && payload.monthly.labels) ? payload.monthly.labels : [];
    const data = (payload.monthly && payload.monthly.data) ? payload.monthly.data : [];
    const numericData = (data || []).map(v => Number(v || 0));
    upsertSalesChart(labels, numericData);
    upsertPaymentsChart(payload.payments || {});
    renderTopProducts(payload.topProducts || []);
    renderTopCustomers(payload.topCustomers || []);
  }

  function tableToCSV(tableEl) {
    if (!tableEl) return '';
    const rows = Array.from(tableEl.querySelectorAll('tr'));
    const csv = rows.map(row => {
      const cols = Array.from(row.querySelectorAll('th, td'));
      return cols.map(c => `"${(c.textContent || '').trim().replace(/"/g,'""')}"`).join(',');
    }).join('\n');
    return csv;
  }
  function downloadCSV(text, filename) {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // attach export button
  exportBtn?.addEventListener('click', () => {
    const productTable = document.querySelector('.tables-row .table-card:nth-child(1) .reports-table');
    if (!productTable) {
      showToast('No table found to export.');
      return;
    }
    const csv = tableToCSV(productTable);
    const range = (reportRangeEl?.value) ? `-${reportRangeEl.value}days` : '';
    const filename = `top-products${range}.csv`;
    downloadCSV(csv, filename);
    showToast('Top selling products exported as CSV.');
  });

  // handle range select
  reportRangeEl?.addEventListener('change', (e) => {
    const val = Number(e.target.value) || 365;
    loadReports(val);
    showToast(`Loading reports for last ${val} days...`);
  });

  // initial load: use selected range or default 365
  const initialRange = Number(reportRangeEl?.value) || 365;
  loadReports(initialRange);

  function ensureCanvases() {
    if (!salesCanvas || !paymentsCanvas) {
      showToast('Charts not available on this page.');
    }
  }
  ensureCanvases();

  // --- Logout modal logic preserved (same as other pages) ---
  (function () {
    const logoutBtn = document.getElementById("logoutBtn");
    const logoutModal = document.getElementById("logoutModal");

    if (!logoutBtn || !logoutModal) return;

    // Open modal
    logoutBtn.addEventListener("click", () => {
      logoutModal.classList.add("show");
      logoutModal.setAttribute("aria-hidden", "false");
    });

    // Cancel logout
    const cancelLogout = logoutModal.querySelector("#cancelLogout");
    if (cancelLogout) {
      cancelLogout.addEventListener("click", () => {
        logoutModal.classList.remove("show");
        logoutModal.setAttribute("aria-hidden", "true");
      });
    }

    // ✅ Confirm button (server-side logout + client cleanup)
    const confirmLogout = logoutModal.querySelector("#confirmLogout");
    if (confirmLogout) {
      confirmLogout.addEventListener("click", async () => {
        confirmLogout.disabled = true;

        const API_BASE = window.__API_BASE__ || "http://127.0.0.1:5001";
        try {
          await fetch(`${API_BASE.replace(/\/+$/, "")}/auth/logout`, {
            method: "POST",
            credentials: "include",
            cache: "no-store",
          });
        } catch (_) {
          // ignore network errors
        }

        try {
          clearUser();
          localStorage.removeItem("isAdminLoggedIn");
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

    // Close modal on Escape
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && logoutModal.classList.contains("show")) {
        logoutModal.classList.remove("show");
        logoutModal.setAttribute("aria-hidden", "true");
      }
    });
  })();
  
})();