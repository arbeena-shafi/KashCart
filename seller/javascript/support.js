// seller/javascript/support.js
// Wires the Support form to backend: POST /seller/support/tickets (multipart/form-data)

import { requireUserOrRedirect, authFetch, buildAuthHeaders, clearUser } from "./auth-client.js";
requireUserOrRedirect("/seller/html/login.html");

(function () {
  // Build API base 
  function apiBase() {
    return (window.__API_BASE__ && String(window.__API_BASE__).trim()) || "http://localhost:5001";
  }
  function buildUrl(path) {
    return new URL(path, apiBase()).toString();
  }

  // ------- small helpers -------
  function showSupportToast(message, type = "info") {
    const container = document.getElementById("supportToastContainer");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `support-toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add("show"));

    setTimeout(() => {
      toast.classList.remove("show");
      setTimeout(() => toast.remove(), 400);
    }, 3000);
  }

  // ------- form submit -> backend -------
  const form = document.getElementById("supportContactForm");
  form?.addEventListener("submit", async function (e) {
    e.preventDefault();

    const subject = document.getElementById("ticket_subject")?.value?.trim() || "(no subject)";
    const priority = document.getElementById("ticket_priority")?.value || "Normal";
    const message = document.getElementById("ticket_message")?.value?.trim() || "";
    const fileInput = document.getElementById("ticket_attach");
    const file = fileInput?.files && fileInput.files[0];

    if (!message) {
      showSupportToast("Please add a short message.", "warning");
      return;
    }

    const btn = document.getElementById("submitTicket");
    const prevText = btn?.textContent;
    if (btn) { btn.disabled = true; btn.textContent = "Submitting…"; }

    try {
      const fd = new FormData();
      fd.append("subject", subject);
      fd.append("priority", priority);
      fd.append("message", message);
      if (file) fd.append("attach", file);

      const hdrs = buildAuthHeaders();   // includes x-user-* values
      delete hdrs["Content-Type"];       // IMPORTANT: let the browser set multipart boundary
      const resp = await fetch(buildUrl("/seller/support/tickets"), {
        method: "POST",
        credentials: "include",
        headers: hdrs,
        body: fd
      });

      if (!resp.ok) {
        let msg = `Failed (${resp.status})`;
        try { const j = await resp.json(); if (j?.error) msg = j.error; } catch {}
        throw new Error(msg);
      }

      const ticket = await resp.json();
      showSupportToast(`Ticket submitted! #${ticket.id}`, "success");
      form.reset();

      // Optional: prepend to the “Recent Support Tickets” list (if present)
      try {
        const list = document.getElementById("ticketList");
        if (list) {
          const li = document.createElement("li");
          li.className = "visible"; // ensure it shows even if collapsed
          li.innerHTML = `<span class="muted">#${ticket.id}</span> ${escapeHtml(subject)} — ${escapeHtml(ticket.status || "open")}`;
          list.prepend(li);
        }
      } catch {}

    } catch (err) {
      console.warn("support submit error:", err);
      showSupportToast(err.message || "Could not submit ticket.", "error");
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = prevText || "Submit Ticket"; }
    }
  });

  // Clear button
  document.getElementById("clearTicket")?.addEventListener("click", function () {
    form?.reset();
  });

  // New ticket button scroll/focus UX
  document.getElementById("newTicketBtn")?.addEventListener("click", function () {
    const el = document.getElementById("ticket_subject");
    if (el) el.focus();
    window.scrollTo({
      top: el ? el.getBoundingClientRect().top + window.scrollY - 100 : 0,
      behavior: "smooth"
    });
  });

  // ------- Load & render my tickets from backend -------
  (function () {
    const DEFAULT_VISIBLE = 4;

      // ------- system status (config-only) -------
      function applyStatus(el, value) {
        if (!el) return;
        el.classList.remove('status-ok', 'status-warn', 'status-na');
        const v = String(value || '').toLowerCase();
        if (v === 'operational') {
          el.classList.add('status-ok');
          el.textContent = 'Operational';
        } else if (v === 'degraded') {
          el.classList.add('status-warn');
          el.textContent = 'Degraded';
        } else {
          el.classList.add('status-na');
          el.textContent = 'N/A';
        }
      }

      async function fetchSystemStatus() {
        try {
          const res = await authFetch(buildUrl("/seller/support/status"));
          if (!res.ok) throw new Error(`Status ${res.status}`);
          const data = await res.json();
          applyStatus(document.getElementById('apiStatus'),       data.api);
          applyStatus(document.getElementById('paymentsStatus'),  data.payments);
          applyStatus(document.getElementById('jobsStatus'),      data.jobs);
          applyStatus(document.getElementById('dbStatus'),        data.database);
        } catch (e) {
          ['apiStatus','paymentsStatus','jobsStatus','dbStatus'].forEach(id => {
            applyStatus(document.getElementById(id), 'na');
          });
          console.warn('Support status fetch failed:', e);
        }
      }

      // kick it off after DOM is ready
      document.addEventListener('DOMContentLoaded', fetchSystemStatus);

    function escapeHtml(s) {
      return String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    }

    function formatStatus(s) {
      const v = (s || "").toLowerCase();
      if (v === "resolved" || v === "closed") return "resolved";
      if (v === "in progress" || v === "progress") return "in progress";
      return s || "open";
    }

    async function fetchTickets() {
      const res = await authFetch(buildUrl("/seller/support/tickets"));
      if (!res.ok) throw new Error(`Failed to load tickets (${res.status})`);
      return res.json(); // array
    }

    function renderTickets(tickets) {
      const list = document.getElementById("ticketList");
      const toggleBtn = document.getElementById("toggleTickets");
      if (!list || !toggleBtn) return;

      // Clear current list
      list.innerHTML = "";

      // Build items (id, subject, status)
      tickets.forEach((t, idx) => {
        const li = document.createElement("li");
        li.innerHTML =
          `<span class="muted">#${escapeHtml(t.id)}</span> ` +
          `${escapeHtml(t.subject || "(no subject)")} — ${escapeHtml(formatStatus(t.status))}`;
        // initial visibility
        if (idx < DEFAULT_VISIBLE) li.classList.add("visible");
        list.appendChild(li);
      });

      // Toggle button behavior
      const items = list.querySelectorAll("li");
      if (items.length <= DEFAULT_VISIBLE) {
        toggleBtn.style.display = "none";
        return;
      }
      toggleBtn.style.display = "";
      let expanded = false;

      function updateList() {
        items.forEach((item, i) => {
          if (expanded || i < DEFAULT_VISIBLE) {
            item.classList.add("visible");
          } else {
            item.classList.remove("visible");
          }
        });
        toggleBtn.textContent = expanded ? "Show less" : "Show more";
      }

      toggleBtn.onclick = () => {
        expanded = !expanded;
        updateList();
      };
      updateList();
    }

    async function initTickets() {
      try {
        const data = await fetchTickets();
        // data is already filtered to “my tickets” by the backend
        renderTickets(data);
      } catch (err) {
        console.warn("Failed to load tickets:", err);
        // Keep UI quiet—optionally show a toast:
        if (typeof showSupportToast === "function") {
          showSupportToast("Could not load recent tickets.", "warning");
        }
      }
    }

    document.addEventListener("DOMContentLoaded", initTickets);
  })();

  // --- tiny HTML escaping for the prepend (defense) ---
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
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

  // ✅ Confirm button (server-side logout + client cleanup)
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