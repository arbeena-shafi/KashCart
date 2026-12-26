// seller/javascript/settings.js — wired to backend
// - Fetch settings on load (GET /seller/settings)
// - Save each section (PUT /seller/settings/{profile|store|payment|delivery})
// - Keeps your existing modal logic, toast, logout modal

import { requireUserOrRedirect, authFetch, buildAuthHeaders, clearUser } from "./auth-client.js";
requireUserOrRedirect("/seller/html/login.html");

(function () {
  // ====== CONFIG (auth-aware) ======
  function apiBase() {
    return (window.__API_BASE__ && String(window.__API_BASE__).trim()) || 'http://localhost:5001';
  }
  function buildUrl(path) {
    return new URL(path, apiBase()).toString();
  }

  async function api(path, { method = 'GET', body } = {}) {
    const res = await authFetch(buildUrl(path), {
      method,
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      try {
        const j = await res.json();
        if (j && j.error) msg = j.error;
      } catch (_) {}
      throw new Error(msg);
    }
    return res.json();
  }

  const apiGetSettings = () => api('/seller/settings');
  const apiPut = (section, payload) => api(`/seller/settings/${section}`, { method: 'PUT', body: payload });

  // ====== TOAST (unchanged, with fallback) ======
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
      t.style.pointerEvents = 'none';
      document.body.appendChild(t);
    }
    window.showToast = function (msg, duration = 2800) {
      const toast = document.getElementById('toast');
      if (!toast) return;
      toast.textContent = msg;
      toast.style.opacity = '1';
      setTimeout(() => { toast.style.opacity = '0'; }, duration);
    };
  }

  // ====== UTIL ======
  const safeText = v => (v === undefined || v === null) ? '' : String(v).trim();

  // cache the last loaded settings so modals can read raw 24h values
  let _settingsCache = null;

  // "HH:MM" (24h) -> "h:MM AM/PM"
  function to12h(hhmm) {
    if (!hhmm) return '';
    const m = String(hhmm).match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return hhmm;
    let h = parseInt(m[1], 10);
    const min = m[2];
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12; // 0 -> 12
    return `${h}:${min} ${ampm}`;
  }

  // Populate summary cards from a settings object
  function renderSettingsToSummary(s) {
    try {
      // Profile
      document.getElementById('summaryAdminName').textContent  = safeText(s.profile?.name || '');
      document.getElementById('summaryAdminEmail').textContent = safeText(s.profile?.email || '');
      document.getElementById('summaryAdminPhone').textContent = safeText(s.profile?.phone || '');
      const avatar = document.getElementById('summaryAdminAvatar');
      if (avatar && s.profile?.avatarUrl) avatar.src = s.profile.avatarUrl;

      // Store
      document.getElementById('summaryStoreName').textContent = safeText(s.store?.name || '');
      document.getElementById('summaryStoreDesc').textContent = safeText(s.store?.description || '');
      document.getElementById('summaryZones').textContent     = safeText(s.store?.deliveryZones || '');
      const open12  = to12h(safeText(s.store?.openTime || ''));
      const close12 = to12h(safeText(s.store?.closeTime || ''));
      const hours = [open12, close12].filter(Boolean).join(' — ');
      document.getElementById('summaryHours').textContent = hours;

      // Payment
      document.getElementById('summaryBank').textContent        = safeText(s.payment?.bankName || '');
      document.getElementById('summaryAccount').textContent     = safeText(s.payment?.accountNumber || '');
      document.getElementById('summaryPayMethods').textContent  = Array.isArray(s.payment?.methods) ? s.payment.methods.join(', ') : '';

      // Delivery
      const money = n => (n === null || n === undefined || n === '') ? '' : `₹ ${n}`;
      document.getElementById('summaryMinOrder').textContent      = money(s.delivery?.minOrder);
      document.getElementById('summaryCharge').textContent        = money(s.delivery?.charge);
      document.getElementById('summaryFreeThreshold').textContent = money(s.delivery?.freeThreshold);
    } catch (err) {
      console.warn('renderSettingsToSummary error', err);
    }
  }

  // ====== MODALS (existing) ======
  function openModalById(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add('show');
    modal.setAttribute('aria-hidden', 'false');

    // populate fields from summary when opening
    if (id === 'profileModal') {
      const name = document.getElementById('summaryAdminName')?.textContent?.trim() || '';
      const email = document.getElementById('summaryAdminEmail')?.textContent?.trim() || '';
      const phone = document.getElementById('summaryAdminPhone')?.textContent?.trim() || '';
      const avatarSrc = document.getElementById('summaryAdminAvatar')?.src || '';

      document.getElementById('mAdminName').value = name;
      document.getElementById('mAdminEmail').value = email;
      document.getElementById('mAdminPhone').value = phone;
      document.getElementById('mAdminPassword').value = ''; // never prefill passwords
      const preview = document.getElementById('mAvatarPreview');
      if (preview && avatarSrc) preview.src = avatarSrc;

      setTimeout(() => document.getElementById('mAdminName')?.focus(), 80);
    } else if (id === 'storeModal') {
      document.getElementById('mStoreName').value        = safeText(document.getElementById('summaryStoreName')?.textContent);
      document.getElementById('mStoreDescription').value = safeText(document.getElementById('summaryStoreDesc')?.textContent);
      document.getElementById('mDeliveryZones').value    = safeText(document.getElementById('summaryZones')?.textContent);

      // Use raw 24h values from cache so the <input type="time"> is correct
      document.getElementById('mOpenTime').value  = safeText(_settingsCache?.store?.openTime || '');
      document.getElementById('mCloseTime').value = safeText(_settingsCache?.store?.closeTime || '');

      setTimeout(() => document.getElementById('mStoreName')?.focus(), 80);
    } else if (id === 'paymentModal') {
      document.getElementById('mBankName').value       = safeText(document.getElementById('summaryBank')?.textContent);
      document.getElementById('mAccountNumber').value  = safeText(document.getElementById('summaryAccount')?.textContent);

      const pmText = (document.getElementById('summaryPayMethods')?.textContent || '').toLowerCase();
      document.querySelectorAll('input[name="mPayMethod"]').forEach(ch => {
        ch.checked = pmText.includes(ch.value.toLowerCase());
      });

      setTimeout(() => document.getElementById('mBankName')?.focus(), 80);
    } else if (id === 'deliveryModal') {
      document.getElementById('mMinOrder').value       = safeText((document.getElementById('summaryMinOrder')?.textContent || '').replace(/[^\d]/g, ''));
      document.getElementById('mDeliveryCharge').value = safeText((document.getElementById('summaryCharge')?.textContent || '').replace(/[^\d]/g, ''));
      document.getElementById('mFreeThreshold').value  = safeText((document.getElementById('summaryFreeThreshold')?.textContent || '').replace(/[^\d]/g, ''));

      setTimeout(() => document.getElementById('mMinOrder')?.focus(), 80);
    }
  }

  function closeModalById(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
  }

  document.querySelectorAll('[data-open-modal]').forEach(btn => {
    btn.addEventListener('click', function () {
      const id = this.getAttribute('data-open-modal');
      if (!id) return;
      openModalById(id);
    });
  });
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', function () {
      const id = this.getAttribute('data-close-modal');
      if (!id) return;
      closeModalById(id);
    });
  });
  document.querySelectorAll('.modal').forEach(modal => {
    modal.addEventListener('click', function (e) {
      if (e.target === modal) {
        modal.classList.remove('show');
        modal.setAttribute('aria-hidden', 'true');
      }
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal.show').forEach(m => {
        m.classList.remove('show');
        m.setAttribute('aria-hidden', 'true');
      });
    }
  });

  // ====== Avatar preview (unchanged) ======
  const profileImageInput = document.getElementById('mProfileImage');
  profileImageInput?.addEventListener('change', function () {
    const file = this.files && this.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('Please select an image file (PNG/JPG).'); return; }
    if (file.size && file.size > 2 * 1024 * 1024) { showToast('Image is too large. Max 2MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => { const preview = document.getElementById('mAvatarPreview'); if (preview) preview.src = reader.result; };
    reader.readAsDataURL(file);
  });

  // ====== FORM SUBMITS — now call backend then update UI ======
  // Profile
  const profileForm = document.getElementById('profileForm');
  profileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name:  safeText(document.getElementById('mAdminName')?.value),
      email: safeText(document.getElementById('mAdminEmail')?.value),
      phone: safeText(document.getElementById('mAdminPhone')?.value),
      avatarUrl: safeText(document.getElementById('mAvatarPreview')?.src)
    };
    try {
      const updated = await apiPut('profile', payload);
      // reflect on UI
      document.getElementById('summaryAdminName').textContent  = updated.name || '';
      document.getElementById('summaryAdminEmail').textContent = updated.email || '';
      document.getElementById('summaryAdminPhone').textContent = updated.phone || '';
      if (updated.avatarUrl) document.getElementById('summaryAdminAvatar').src = updated.avatarUrl;
      closeModalById('profileModal');
      showToast('Profile updated.');
    } catch (err) {
      showToast(err.message || 'Failed to save profile');
    }
  });

  // Store
  const storeForm = document.getElementById('storeFormModal');
  storeForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name:         safeText(document.getElementById('mStoreName')?.value),
      description:  safeText(document.getElementById('mStoreDescription')?.value),
      deliveryZones:safeText(document.getElementById('mDeliveryZones')?.value),
      openTime:     safeText(document.getElementById('mOpenTime')?.value),
      closeTime:    safeText(document.getElementById('mCloseTime')?.value)
    };
    try {
      const updated = await apiPut('store', payload);
      _settingsCache = { ..._settingsCache, store: { ..._settingsCache?.store, ...updated } };
      document.getElementById('summaryStoreName').textContent = updated.name || '';
      document.getElementById('summaryStoreDesc').textContent = updated.description || '';
      document.getElementById('summaryZones').textContent     = updated.deliveryZones || '';
      const hours = [updated.openTime, updated.closeTime].filter(Boolean).join(' — ');
      document.getElementById('summaryHours').textContent = hours;
      closeModalById('storeModal');
      showToast('Store settings saved.');
    } catch (err) {
      showToast(err.message || 'Failed to save store');
    }
  });

  // Payment
  const payForm = document.getElementById('paymentFormModal');
  payForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const methods = Array.from(document.querySelectorAll('input[name="mPayMethod"]:checked')).map(i => i.value);
    const payload = {
      bankName:      safeText(document.getElementById('mBankName')?.value),
      accountNumber: safeText(document.getElementById('mAccountNumber')?.value),
      methods
    };
    try {
      const updated = await apiPut('payment', payload);
      document.getElementById('summaryBank').textContent       = updated.bankName || '';
      document.getElementById('summaryAccount').textContent    = updated.accountNumber || '';
      document.getElementById('summaryPayMethods').textContent = Array.isArray(updated.methods) ? updated.methods.join(', ') : '';
      closeModalById('paymentModal');
      showToast('Payment details updated.');
    } catch (err) {
      showToast(err.message || 'Failed to save payment');
    }
  });

  // Delivery
  const delForm = document.getElementById('deliveryFormModal');
  delForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const toNum = v => (v === '' || v == null) ? null : Number(v);
    const payload = {
      minOrder:     toNum(document.getElementById('mMinOrder')?.value),
      charge:       toNum(document.getElementById('mDeliveryCharge')?.value),
      freeThreshold:toNum(document.getElementById('mFreeThreshold')?.value)
    };
    try {
      const updated = await apiPut('delivery', payload);
      const money = n => (n === null || n === undefined || n === '') ? '' : `₹ ${n}`;
      document.getElementById('summaryMinOrder').textContent      = money(updated.minOrder);
      document.getElementById('summaryCharge').textContent        = money(updated.charge);
      document.getElementById('summaryFreeThreshold').textContent = money(updated.freeThreshold);
      closeModalById('deliveryModal');
      showToast('Delivery settings saved.');
    } catch (err) {
      showToast(err.message || 'Failed to save delivery');
    }
  });

  // ====== GLOBAL SEARCH  ======
  const globalSearchInput = document.getElementById('global-search');
  const globalSearchBtn = document.getElementById('searchBtn');
  globalSearchBtn?.addEventListener('click', () => {
    const q = safeText(globalSearchInput?.value);
    if (!q) { showToast('Type a query to search.'); return; }
    showToast('Search not available on Settings page yet. Use Store or Orders pages.');
  });
  globalSearchInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') globalSearchBtn?.click(); });

  // ====== INITIAL LOAD ======
  (async function init() {
    try {
      const settings = await apiGetSettings();

      // 🔥 Fetch profile separately from admin profile API
      try {
        const profileRes = await api('/seller/profile');
        if (profileRes && profileRes.profile) {
          settings.profile = profileRes.profile; // override settings profile
        }
      } catch (e) {
        console.warn('Profile fetch failed, using settings profile fallback');
      }

      _settingsCache = settings;
      renderSettingsToSummary(settings);
    } catch (err) {
      console.warn('Failed to load settings:', err);
      // Fallback to your previous default filler so UI isn’t empty
      const checks = [
        ['summaryAdminName', 'Admin name'],
        ['summaryAdminEmail', 'admin@example.com'],
        ['summaryAdminPhone', '+91 98765 43210'],
        ['summaryStoreName', 'FreshMart Grocery']
      ];
      checks.forEach(([id, def]) => {
        const el = document.getElementById(id);
        if (el && !el.textContent.trim()) el.textContent = def;
      });
      showToast(err.message || 'Could not load settings');
    }
  })();

})();

/* admin/javascript/logout.js */
(function () {
  const logoutBtn = document.getElementById("logoutBtn");
  const logoutModal = document.getElementById("logoutModal");
  if (!logoutBtn || !logoutModal) return;

  logoutBtn.addEventListener("click", () => {
    logoutModal.classList.add("show");
    logoutModal.setAttribute("aria-hidden", "false");
  });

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

  logoutModal.addEventListener("click", (e) => {
    if (e.target === logoutModal) {
      logoutModal.classList.remove("show");
      logoutModal.setAttribute("aria-hidden", "true");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && logoutModal.classList.contains("show")) {
      logoutModal.classList.remove("show");
      logoutModal.setAttribute("aria-hidden", "true");
    }
  });
})();