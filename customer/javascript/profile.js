// customer/javascript/profile.js (server-first with localStorage fallback)
// Replaces previous profile.js. Designed for demo: works with your file-backed users.json
// and will be simple to switch to a DB later.

document.addEventListener('DOMContentLoaded', function () {
  const card = document.querySelector('.profile-card');
  if (card) card.style.visibility = 'hidden';
  // ---- Utilities ----
  const toastContainer = document.getElementById('supportToastContainer');

  function showToast(message, ms = 1600) {
    if (!toastContainer) return;
    const t = document.createElement('div');
    t.className = 'support-toast';
    t.textContent = message;
    toastContainer.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => t.remove(), 250);
    }, ms);
  }

  // ---- simple config ----
  // Read userId only if logged in. Do NOT default to '1'.
  const userId = (function(){
    try {
      if (window.AuthClient && typeof AuthClient.getUser === 'function') {
        const u = AuthClient.getUser();
        if (u && u.id) return String(u.id);
      }
    } catch {}
    const id = localStorage.getItem('userId');
    return id ? String(id) : null;
  })();
  const API_BASE = (window.__API_BASE__ && String(window.__API_BASE__).trim()) || "http://127.0.0.1:5001";

  // Re-validate session if this page is restored from the Back/Forward cache
  (function revalidateOnBFCache() {
    window.addEventListener('pageshow', (e) => {
      if (!e.persisted) return; // run only when restored from BFCache
      fetch(`${API_BASE.replace(/\/+$/, "")}/auth/me`, { credentials: 'include', cache: 'no-store' })
        .then((res) => {
          if (res.status === 401) {
            // Session is gone → go to login
            window.location.replace('../html/login.html');
          } else if (res.ok) {
            // Optional: refresh client auth object with latest user
            return res.json().then((u) => { if (window.AuthClient?.setUser) AuthClient.setUser(u); });
          }
        })
        .catch(() => {
          // On network error, safest UX is to send to login
          window.location.replace('../html/login.html');
        });
    });
  })();

  // If not logged in, render a simple logged-out card and stop.
  if (!userId) {
    const card = document.querySelector('.profile-card');
    if (card) {
      card.innerHTML = `
        <div class="profile-info" style="text-align:center; width:100%;">
          <h2>You’re not logged in</h2>
          <p style="color:#666; margin:8px 0 16px;">Please log in to view your profile.</p>
          <a href="/customer/html/login.html" class="btn">Login</a>
        </div>
      `;
      card.style.visibility = 'visible';
    }
    return; // exit DOMContentLoaded handler
  }

  // ---- elements ----
  const usernameEl = document.getElementById('profile-username');
  const emailEl = document.getElementById('profile-email');
  const avatarEl = document.getElementById('profileAvatar');
  const bioEl = document.getElementById('profile-bio');

  // modal elements & form
  const editBtn = document.getElementById('editBtn');
  const profileModal = document.getElementById('profileModal');
  const profileForm = document.getElementById('profileModalForm');
  const cancelBtn = document.getElementById('modalCancel');

  const inputName = document.getElementById('modal_fullname'); // labeled "Full name" in HTML
  const inputEmail = document.getElementById('modal_email');
  const inputPhone = document.getElementById('modal_phone');
  const inputAddress = document.getElementById('modal_address');
  const inputPassword = document.getElementById('modal_password');
  const avatarInput = document.getElementById('modal_avatar');
  const avatarPreview = document.getElementById('avatarPreview');

  let avatarFile = null; // currently selected file (not yet saved)

  // ---- helpers to read/write localStorage user object ----
  function readLocalProfile() {
    try {
      return JSON.parse(localStorage.getItem('profile') || 'null') || null;
    } catch (e) { return null; }
  }
  function writeLocalProfile(obj) {
    try { localStorage.setItem('profile', JSON.stringify(obj || {})); } catch (e) {}
  }

    // ---- UI populate ----
    function populateFromData(data) {
      if (!data) return;
      // backend property is 'username' (we'll show it in profile-username)
      if (usernameEl) usernameEl.textContent = data.username || data.fullname || 'User';
      if (emailEl) emailEl.textContent = data.email || '';
      // Only overwrite the page bio if the server/local actually has a non-empty bio.
      // This ensures the static HTML text remains visible when there's no bio in users.json.
      if (bioEl) {
        if (typeof data.bio !== 'undefined' && String(data.bio).trim() !== '') {
          bioEl.textContent = data.bio;
        }
        // else: do nothing — leave the HTML default text
      }
      if (avatarEl && data.avatarUrl) avatarEl.src = data.avatarUrl;

      // Populate modal fields too (map username -> modal_fullname)
      if (inputName) inputName.value = data.username || data.fullname || '';
      if (inputEmail) inputEmail.value = data.email || '';
      if (inputPhone) inputPhone.value = data.phone || '';
      if (inputAddress) inputAddress.value = data.address || '';
      // do not prefill password
      if (avatarPreview && data.avatarUrl) avatarPreview.src = data.avatarUrl;
    }

    // ---- server calls ----
    async function fetchUserFromServer(id) {
      try {
        const url = `${API_BASE.replace(/\/+$/, "")}/users/${encodeURIComponent(id)}`;
        if (window.AuthClient && typeof AuthClient.authFetch === "function") {
          const resp = await AuthClient.authFetch(url, { method: "GET", cache: "no-store" });
          if (!resp.ok) throw new Error("non-ok");
          return await resp.json();
        } else {
          const resp = await fetch(url, { method: "GET", cache: "no-store", credentials: "include" });
          if (!resp.ok) throw new Error("non-ok");
          return await resp.json();
        }
      } catch {
        return null;
      }
    }

    async function putUserToServer(id, payload) {
      try {
        const url = `${API_BASE.replace(/\/+$/, "")}/users/${encodeURIComponent(id)}`;
        let resp;
        if (window.AuthClient && typeof AuthClient.authFetch === "function") {
          resp = await AuthClient.authFetch(url, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
        } else {
          resp = await fetch(url, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            credentials: "include"
          });
        }
        if (resp.ok) return { ok: true, data: await resp.json() };

        let text = "";
        try { const j = await resp.json(); if (j && j.error) text = j.error; } catch {}
        if (!text) { try { text = await resp.text(); } catch {} }
        return { ok: false, error: text || `HTTP ${resp.status}` };
      } catch (e) {
        return { ok: false, error: e.message || "Network error" };
      }
    }

  // ---- load profile (server-first) ----
  async function loadProfile() {
    // 1) try server
    const serverData = await fetchUserFromServer(userId);
    if (serverData) {
      if (serverData.fullname && !serverData.username) serverData.username = serverData.fullname;
      populateFromData(serverData);
      // keep local copy updated for offline/demo
      writeLocalProfile(serverData);
      if (card) card.style.visibility = 'visible';
      return;
    }

    // 2) fallback: localStorage-based profile (existing behaviour)
      const local = readLocalProfile();
      if (local) {
      populateFromData(local);
      showToast('Loaded profile from local demo (offline).', 1200);
      if (card) card.style.visibility = 'visible';
      return;
    }

    // 3) fallback: nothing -> leave defaults
    showToast('No saved profile found.', 1000);

      if (card) card.style.visibility = 'visible';
  }

  // ---- open modal: populate fields ----
  if (editBtn && profileModal) {
    editBtn.addEventListener('click', () => {
      // populate inputs with stored values from current card or localStorage
      const current = readLocalProfile();
      // prefer card UI values if local absent
      const fallback = {
        username: usernameEl ? usernameEl.textContent : '',
        email: emailEl ? emailEl.textContent : '',
        avatarUrl: avatarEl ? avatarEl.src : '/images/avatar-placeholder.png',
        phone: (current && current.phone) || '',
        address: (current && current.address) || ''
      };
      const source = current || fallback;

      inputName.value = source.username || source.fullname || '';
      inputEmail.value = source.email || '';
      inputPhone.value = source.phone || '';
      inputAddress.value = source.address || '';
      inputPassword.value = '';
      avatarPreview.src = source.avatarUrl || '/images/avatar-placeholder.png';
      avatarFile = null;

      // clear validation errors if present
      const errs = profileForm.querySelectorAll('.field-error');
      errs.forEach(e=>e.remove());
      profileModal.classList.add('show');
      profileModal.setAttribute('aria-hidden','false');
    });
  }

  // close modal on cancel or outside click
  if (cancelBtn && profileModal) {
    cancelBtn.addEventListener('click', () => {
      profileModal.classList.remove('show');
      profileModal.setAttribute('aria-hidden', 'true');
    });
  }
  window.addEventListener('click', (e) => {
    if (e.target === profileModal) {
      profileModal.classList.remove('show');
      profileModal.setAttribute('aria-hidden', 'true');
    }
  });

  // ---- simple validation helpers (kept small) ----
  function setFieldError(inputEl, message) {
    if (!inputEl) return;
    inputEl.classList.add('invalid');
    const parent = inputEl.closest('.form-row') || inputEl.parentElement;
    let err = parent.querySelector('.field-error');
    if (!err) {
      err = document.createElement('div');
      err.className = 'field-error';
      parent.appendChild(err);
    }
    err.textContent = message;
  }
  function clearFieldError(inputEl) {
    if (!inputEl) return;
    inputEl.classList.remove('invalid');
    const parent = inputEl.closest('.form-row') || inputEl.parentElement;
    const err = parent.querySelector('.field-error');
    if (err) err.remove();
  }

  function validateName() {
    const v = inputName.value.trim();
    if (!v) { setFieldError(inputName, 'Username is required.'); return false; }
    clearFieldError(inputName);
    return true;
  }
  function validateEmail() {
    const v = inputEmail.value.trim();
    if (!v) { setFieldError(inputEmail, 'Email is required.'); return false; }
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!re.test(v)) { setFieldError(inputEmail, 'Please enter a valid email.'); return false; }
    clearFieldError(inputEmail);
    return true;
  }
  function validatePhone() {
    const v = (inputPhone.value || '').trim();
    if (!v) { clearFieldError(inputPhone); return true; }
    const re = /^[\d+\s()-]{7,15}$/;
    if (!re.test(v)) { setFieldError(inputPhone, 'Enter a valid phone number.'); return false; }
    clearFieldError(inputPhone);
    return true;
  }
  function validatePassword() {
    const v = inputPassword.value || '';
    if (!v) { clearFieldError(inputPassword); return true; }
    if (v.length < 6) { setFieldError(inputPassword, 'Password must be at least 6 characters.'); return false; }
    clearFieldError(inputPassword);
    return true;
  }

  inputName.addEventListener('input', validateName);
  inputEmail.addEventListener('input', validateEmail);
  inputPhone.addEventListener('input', validatePhone);
  inputPassword.addEventListener('input', validatePassword);

  // ---- avatar input: preview + size/type validation (same as before) ----
  avatarInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFieldError(avatarInput, 'Please select a valid image file.');
      avatarInput.value = '';
      return;
    }
    const maxBytes = 1 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFieldError(avatarInput, 'Image too large. Max 1MB.');
      avatarInput.value = '';
      return;
    }
    clearFieldError(avatarInput);
    avatarPreview.src = URL.createObjectURL(file);
    avatarFile = file;
  });

  // ---- save form handler ----
  profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    // simple validations
    const okName = validateName();
    const okEmail = validateEmail();
    const okPhone = validatePhone();
    const okPassword = validatePassword();
    if (!okName || !okEmail || !okPhone || !okPassword) {
      showToast('Please fix the highlighted fields.', 1600);
      return;
    }

    // gather values
    const newUsername = inputName.value.trim(); // map this to 'username' for backend
    const newEmail = inputEmail.value.trim();
    const newPhone = inputPhone.value.trim();
    const newAddress = inputAddress.value.trim();

    // helper to finalize (after avatar processed or not)
    async function finalizeSave(avatarUrl) {
      // build payload using 'username' (server expects this)
      const payload = {
        username: newUsername,
        email: newEmail,
        phone: newPhone,
        address: newAddress
      };
      if (avatarUrl) payload.avatarUrl = avatarUrl;

      // 1) try to update server
      const serverResp = await putUserToServer(userId, payload);

      // If server call succeeded
      if (serverResp && serverResp.ok) {
        const serverResult = serverResp.data;
        // server accepted update — update UI & local cache
        if (serverResult.fullname && !serverResult.username) serverResult.username = serverResult.fullname;
        populateFromData(serverResult);

        // Update local cache but DO NOT write bio (preserve static or server bio)
        const localCopy = Object.assign({}, serverResult);
        if (!localCopy.bio) delete localCopy.bio;
        writeLocalProfile(localCopy);

        profileModal.classList.remove('show');
        profileModal.setAttribute('aria-hidden', 'true');
        showToast('Profile updated on server.', 1400);
        // NOTE: don't store password anywhere client-side
        if (inputPassword.value) {
          console.log('Password changed locally (not stored). Hook to backend to persist securely.');
        }
        return;
      }

      // If server responded but rejected validation / bad input: show the error and keep modal open
      if (serverResp && serverResp.ok === false) {
        showToast(String(serverResp.error || 'Server rejected update'), 2200);
        // do not auto-fallback to local save for validation errors so user can fix inputs
        return;
      }

      // 2) server failed completely (network error or unexpected): fallback to local-only save (demo)
      const local = readLocalProfile() || {};
      local.username = newUsername;
      local.email = newEmail;
      local.phone = newPhone;
      local.address = newAddress;
      // IMPORTANT: do not write/overwrite bio in local fallback
      if (avatarUrl) local.avatarUrl = avatarUrl;
      local.updatedAt = new Date().toISOString();
      writeLocalProfile(local);
      populateFromData(local);
      profileModal.classList.remove('show');
      profileModal.setAttribute('aria-hidden', 'true');
      showToast('Saved locally (server unavailable).', 1600);
    }

    // If a new avatar file chosen, read as dataURL and save (demo friendly)
    if (avatarFile) {
      const reader = new FileReader();
      reader.onload = function (ev) {
        const dataUrl = ev.target.result;
        finalizeSave(dataUrl);
      };
      reader.onerror = function () {
        setFieldError(avatarInput, 'Could not read image. Try another file.');
        showToast('Failed to update avatar.', 1400);
      };
      reader.readAsDataURL(avatarFile);
    } else {
      // no avatar change
      finalizeSave(null);
    }
  });

  // ---- Logout modal + actions (copied from your previous code) ----
  const logoutBtn = document.getElementById('logoutBtn');
  const logoutConfirmModal = document.getElementById('logoutConfirmModal');
  const logoutConfirmBtn = document.getElementById('logoutConfirmBtn');
  const logoutCancelBtn = document.getElementById('logoutCancelBtn');

  function openLogoutModal() {
    if (!logoutConfirmModal) {
      performLogout();
      return;
    }
    logoutConfirmModal.classList.add('show');
    logoutConfirmModal.setAttribute('aria-hidden', 'false');
  }
  function closeLogoutModal() {
    if (!logoutConfirmModal) return;
    logoutConfirmModal.classList.remove('show');
    logoutConfirmModal.setAttribute('aria-hidden', 'true');
  }

  function performLogout() {
    showToast('Logging out...', 900);

    // Clear client-side auth state (unified + legacy)
    if (window.AuthClient && typeof AuthClient.clearUser === 'function') {
      AuthClient.clearUser();
    } else {
      try {
        localStorage.removeItem('kc_user');
        localStorage.removeItem('isLoggedIn');
        localStorage.removeItem('userId');
        localStorage.removeItem('userRole');
      } catch (e) {}
    }
    try { localStorage.removeItem('profile'); } catch (e) {}

    // Ask server to clear the HttpOnly session cookie
    const API_BASE = (window.__API_BASE__ && String(window.__API_BASE__).trim()) || "http://127.0.0.1:5001";
    fetch(`${API_BASE.replace(/\/+$/, "")}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store'
    }).catch(() => { /* ignore */ }).finally(() => {
      // Use replace() so Back won't return to a cached profile page
      window.location.replace('../html/login.html');
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      openLogoutModal();
    });
  }
  if (logoutCancelBtn) logoutCancelBtn.addEventListener('click', closeLogoutModal);
  if (logoutConfirmBtn) logoutConfirmBtn.addEventListener('click', () => {
    closeLogoutModal();
    performLogout();
  });
  window.addEventListener('click', (e) => {
    if (e.target === logoutConfirmModal) closeLogoutModal();
  });

  // initial load
  loadProfile();

  // When returning to this page, double-check with the server (not just localStorage)
  window.addEventListener('pageshow', () => {
    fetch(`${API_BASE.replace(/\/+$/, "")}/auth/me`, { credentials: 'include', cache: 'no-store' })
      .then((res) => {
        if (res.status === 401) {
          // Not authenticated — render logged-out state (guard against stale UI)
          const card = document.querySelector('.profile-card');
          if (card) {
            card.innerHTML = `
              <div class="profile-info" style="text-align:center; width:100%;">
                <h2>You’re not logged in</h2>
                <p style="color:#666; margin:8px 0 16px;">Please log in to view your profile.</p>
                <a href="/customer/html/login.html" class="btn">Login</a>
              </div>
            `;
            card.style.visibility = 'visible';
          }
        } else if (res.ok) {
          // Still authenticated — optionally refresh UI with latest user
          return res.json().then((u) => {
            if (window.AuthClient?.setUser) AuthClient.setUser(u);
            // call loadProfile() again to refresh the card:
            loadProfile();
          });
        }
      })
      .catch(() => {
        // On error, safest is to show logged-out prompt
        const card = document.querySelector('.profile-card');
        if (card) {
          card.innerHTML = `
            <div class="profile-info" style="text-align:center; width:100%;">
              <h2>You’re not logged in</h2>
              <p style="color:#666; margin:8px 0 16px;">Please log in to view your profile.</p>
              <a href="/customer/html/login.html" class="btn">Login</a>
            </div>
          `;
          card.style.visibility = 'visible';
        }
      });
  });
});