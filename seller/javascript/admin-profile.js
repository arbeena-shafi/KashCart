// /seller/javascript/admin-profile.js
// Loads seller profile + stats, fills the page, and saves edits via the modal.

// Loads seller profile + stats, fills the page, and saves edits via the modal.

import { requireUserOrRedirect, authFetch, buildAuthHeaders, clearUser, getUser } from "./auth-client.js";
requireUserOrRedirect("/seller/html/login.html");

// DEV ONLY: expose helpers for your console sanity checks
if (!window.__authExposed) {
  window.requireUserOrRedirect = requireUserOrRedirect;
  window.authFetch = authFetch;
  window.__authExposed = true;
}

(function () {
  // Build API base like other pages (supports window.__KASHAPI_BASE__)
  function apiBase() {
    return (window.__API_BASE__ && String(window.__API_BASE__).trim()) || "http://localhost:5001";
  }
  function buildUrl(path) {
    return new URL(path, apiBase()).toString();
  }

  function timeAgo(iso) {
    if (!iso) return "—";
    const then = new Date(iso).getTime();
    const now = Date.now();
    const s = Math.max(1, Math.floor((now - then) / 1000));
    const table = [
      ["year",   365*24*3600],
      ["month",  30*24*3600],
      ["day",    24*3600],
      ["hour",   3600],
      ["minute", 60],
      ["second", 1],
    ];
    for (const [label, secs] of table) {
      if (s >= secs) {
        const v = Math.floor(s / secs);
        return v + " " + label + (v > 1 ? "s" : "") + " ago";
      }
    }
    return "just now";
  }

  function titleCase(s) {
    return String(s || "").replace(/\b\w/g, (m) => m.toUpperCase());
  }

  // ---------- toasts ----------
  function showToast(message, type = 'success', timeout = 3000) {
    const region = document.getElementById('toast-region');
    if (!region) return;

    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `
      <span>${message}</span>
      <button class="close" aria-label="Dismiss">&times;</button>
    `;

    const close = () => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 200);
    };

    el.querySelector('.close')?.addEventListener('click', close);
    region.appendChild(el);

    // animate in
    requestAnimationFrame(() => el.classList.add('show'));
    // auto-dismiss
    if (timeout > 0) setTimeout(close, timeout);
  }

  // ---------- DOM refs (from your HTML) ----------
  const avatarImg   = document.querySelector(".profile-avatar-large img");
  const nameEl      = document.querySelector(".profile-name");
  const roleEl      = document.querySelector(".profile-role");
  const emailEl     = document.querySelector(".profile-email");

  // Account details grid cells (by order)
  // 1 Full name, 2 Username, 3 Email, 4 Phone, 5 Role, 6 Joined
  const detailsGrid = document.querySelector(".profile-details-grid");
  const cellFullname = detailsGrid?.children?.[0]?.querySelector(".muted");
  const cellUsername = detailsGrid?.children?.[1]?.querySelector(".muted");
  const cellEmail    = detailsGrid?.children?.[2]?.querySelector(".muted");
  const cellPhone    = detailsGrid?.children?.[3]?.querySelector(".muted");
  const cellRole     = detailsGrid?.children?.[4]?.querySelector(".muted");
  // joined (index 5) we’ll leave as-is for now

  // Stats (Products, Orders, Last login) — they’re the <h3> inside each .stat
  const statNumbers = document.querySelectorAll(".profile-stats .stat h3");

  // Modal bits
  const modal           = document.getElementById("profileModal");
  const modalForm       = document.getElementById("profileModalForm");
  const inputFullname   = document.getElementById("modal_fullname");
  const inputEmail      = document.getElementById("modal_email");
  const inputPhone      = document.getElementById("modal_phone");
  const inputPassword   = document.getElementById("modal_password");
  const inputAvatarFile = document.getElementById("modal_avatar");
  const avatarPreview   = document.getElementById("avatarPreview");
  const btnEdit         = document.getElementById("editProfileBtn");
  const btnCancel       = document.getElementById("modalCancel");
  const fileNameEl    = document.getElementById("fileName");
  // recent activity UI
  const activityListEl   = document.querySelector(".activity-list");
  const activityToggleBtn = document.getElementById("toggleActivity");

// recent activity state
let activityItems = [];      // fetched (max 20) from backend
let activityExpanded = false; // false => show first 4
  // quick action buttons
  const exportBtn = document.getElementById('exportBtn');
  const auditBtn  = document.getElementById('auditBtn');
  const twofaBtn  = document.getElementById('twofaBtn');

  // ---------- state ----------
  let currentProfile = null; // { name, email, phone, avatarUrl }
  let currentUser    = null; // { id, username, role }

  // ---------- load & render ----------
  async function loadProfile() {
    const res = await authFetch(buildUrl("/seller/profile"));
    if (!res.ok) throw new Error(`Profile ${res.status}`);
    const data = await res.json();
    currentProfile = data.profile || {};
    currentUser = data.user || {};
    // keep this inside loadProfile(), right after setting currentProfile/currentUser
    window.__kcCurrentUser = currentUser; // DEBUG: always reflect the latest response
    console.log('admin-profile: /seller/profile payload', { profile: currentProfile, user: currentUser });
  }

  function renderProfile() {
    if (!currentProfile) return;

    // Hero
    if (avatarImg) {
      avatarImg.src = currentProfile.avatarUrl || `${apiBase()}/images/uploads/1775744212767-admin-avatar.avif`;
    }
    if (emailEl) emailEl.textContent = currentProfile.email || "";

    // Role: if backend role= "seller" show "Seller", if "admin" show "Administrator"
    const roleText = currentUser?.role
      ? (currentUser.role.toLowerCase() === "admin" ? "Administrator" : titleCase(currentUser.role))
      : "Seller";
    if (roleEl) roleEl.textContent = roleText;

    // Details grid
    if (cellFullname) cellFullname.textContent = currentProfile.name || "—";
    const username = (currentUser?.username ?? "").trim() 
      || (currentProfile?.email ? currentProfile.email.split("@")[0] : "");
    if (cellUsername) cellUsername.textContent = username || "Not set";
    if (cellEmail)    cellEmail.textContent    = currentProfile.email || "—";
    if (cellPhone)    cellPhone.textContent    = currentProfile.phone || "—";
    if (cellRole)     cellRole.textContent     = roleText;

    // Joined (index 5 in your grid)
    const cellJoined = detailsGrid?.children?.[5]?.querySelector(".muted");
    if (cellJoined) {
      const iso = currentProfile.joinedDate;
      try {
        const d = iso ? new Date(iso) : null;
        cellJoined.textContent = d && !isNaN(d) 
          ? d.toLocaleDateString(undefined, { year:'numeric', month:'short', day:'numeric' })
          : '—';
      } catch {
        cellJoined.textContent = '—';
      }
    }

    // Modal defaults (so when opened, fields are prefilled)
    if (inputFullname) inputFullname.value = currentProfile.name || "";
    if (inputEmail)    inputEmail.value    = currentProfile.email || "";
    if (inputPhone)    inputPhone.value    = currentProfile.phone || "";
    if (avatarPreview && currentProfile.avatarUrl) avatarPreview.src = currentProfile.avatarUrl;
    if (inputPassword) inputPassword.value = ""; // never prefill passwords
  }

  async function loadStats() {
    const res = await authFetch(buildUrl("/seller/profile/stats"));
    if (!res.ok) throw new Error(`Stats ${res.status}`);
    return res.json();
  }

  function renderStats(stats) {
    // stat order in your HTML: Products, Orders, Last login
    if (statNumbers?.[0]) statNumbers[0].textContent = String(stats.products ?? 0);
    if (statNumbers?.[1]) statNumbers[1].textContent = String(stats.orders ?? 0);
    if (statNumbers?.[2]) statNumbers[2].textContent = stats.lastLogin ? timeAgo(stats.lastLogin) : "—";
  }

  async function loadActivity() {
    const res = await authFetch(buildUrl("/seller/profile/activity"));
    if (!res.ok) throw new Error(`Activity ${res.status}`);
    return res.json();
  }

  function renderActivity(items) {
    // store and draw (default collapsed)
    activityItems = Array.isArray(items) ? items : [];
    activityExpanded = false;
    renderActivityList();
  }

  function renderActivityList() {
    if (!activityListEl) return;

    activityListEl.innerHTML = "";

    const total = activityItems.length;
    const visibleCount = activityExpanded ? total : Math.min(4, total);

    for (let i = 0; i < visibleCount; i++) {
      const it = activityItems[i];
      const li = document.createElement("li");
      const date = (it?.date || "").slice(0, 10);
      li.innerHTML = `<span class="muted">${date}</span> ${escapeHtml(it?.text || "")}`;
      activityListEl.appendChild(li);
    }

    // If nothing to show, display a friendly line
    if (total === 0) {
      const li = document.createElement("li");
      li.className = "muted";
      li.style.padding = "8px 0";
      li.textContent = "No recent activity.";
      activityListEl.appendChild(li);
    }

    // Toggle button visibility + label
    if (activityToggleBtn) {
      if (total > 4) {
        activityToggleBtn.style.display = "";
        activityToggleBtn.textContent = activityExpanded ? "Show less" : "Show more";
        activityToggleBtn.classList.toggle("secondary", !activityExpanded); // keep style consistent
      } else {
        activityToggleBtn.style.display = "none";
      }
    }
  }

  // tiny escape util
  function escapeHtml(s){
    return String(s)
      .replace(/&/g,"&amp;")
      .replace(/</g,"&lt;")
      .replace(/>/g,"&gt;");
  }

  async function init() {
    try {
      await loadProfile();
      renderProfile();
    } catch (e) {
      console.warn("Failed to load profile:", e);
    }

    try {
      const stats = await loadStats();
      renderStats(stats);
      try {
        const activity = await loadActivity();
        renderActivity(activity);
      } catch (e) {
        console.warn("Failed to load activity:", e);
      }
    } catch (e) {
      console.warn("Failed to load stats:", e);
    }

    try {
      const res = await authFetch(buildUrl("/seller/profile/security"));
      if (res.ok) {
        const { twoFactorEnabled } = await res.json();
        if (twofaBtn) {
          twofaBtn.textContent = twoFactorEnabled ? 'Disable' : 'Enable';
          if (twoFactorEnabled) {
            twofaBtn.classList.remove('secondary');
            twofaBtn.classList.add('danger');
          } else {
            twofaBtn.classList.remove('danger');
            twofaBtn.classList.add('secondary');
          }
        }
      }
    } catch (e) {
      console.warn("Failed to load 2FA state:", e);
    }
  }

  document.addEventListener("DOMContentLoaded", init);

  // ---------- modal: open prefilled ----------
  btnEdit?.addEventListener("click", () => {
    // (Your separate modal script opens it; we just ensure fields are fresh)
    renderProfile();
  });

  // ---------- save (submit) ----------
  modalForm?.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name  = inputFullname?.value?.trim() || "";
    const email = inputEmail?.value?.trim() || "";
    const phone = inputPhone?.value?.trim() || "";
    const pwd   = inputPassword?.value || ""; // optional

    // 1) If avatar file chosen, upload it first
    try {
      const file = inputAvatarFile?.files && inputAvatarFile.files[0];
      if (file) {
        const fd = new FormData();
        fd.append("avatar", file);
        // multipart: build auth headers but remove JSON content-type
        const hdrs = buildAuthHeaders();
        delete hdrs["Content-Type"];
        const resUp = await fetch(buildUrl("/seller/profile/avatar"), {
          method: "POST",
          credentials: "include",
          headers: hdrs,
          body: fd
        });
        if (!resUp.ok) throw new Error(`Avatar upload ${resUp.status}`);

        const updatedProfile = await resUp.json(); // full profile
        currentProfile = updatedProfile;

        if (avatarPreview) avatarPreview.src = updatedProfile.avatarUrl || `${apiBase()}/images/uploads/1775744212767-admin-avatar.avif`;
        if (avatarImg)     avatarImg.src     = updatedProfile.avatarUrl || `${apiBase()}/images/uploads/1775744212767-admin-avatar.avif`;

        showToast('Avatar updated', 'success', 5000);

        // optional tidy-up
        if (inputAvatarFile) inputAvatarFile.value = "";
        const nameEl = document.getElementById('fileName');
        if (nameEl) nameEl.textContent = 'No file chosen';
      }
    } catch (err) {
      console.warn("Avatar upload failed (continuing without new avatar):", err);
      showToast('Avatar upload failed. Continuing without new avatar.', 'error', 7000);
    }

    // 2) Save profile
    try {
      const body = { name, email, phone };
      // optional: include password if filled
      if (pwd) body.password = pwd;

      // Only send PUT if form fields changed from currentProfile
      const changed = {};
      if (name  !== (currentProfile.name  || "")) changed.name  = name;
      if (email !== (currentProfile.email || "")) changed.email = email;
      if (phone !== (currentProfile.phone || "")) changed.phone = phone;

      if (Object.keys(changed).length === 0) {
        // Nothing to save (maybe user only changed avatar which we already persisted)
        showToast("Profile updated successfully"); // optional, if you added the toast helper
        btnCancel?.click();
        return;
      }

      const res = await authFetch(buildUrl("/seller/profile"), {
        method: "PUT",
        body: JSON.stringify(changed)
      });
      if (!res.ok) throw new Error(`Save ${res.status}`);
      const saved = await res.json();

      // Update local state + UI
      currentProfile = { ...currentProfile, ...saved };
      renderProfile();
      showToast('Profile updated', 'success', 5000);

      // close modal nicely (use your existing cancel logic)
      btnCancel?.click();

      // tiny confirmation (use your toast system if you have one)
      console.log("Profile updated.");
    } catch (err) {
      console.error("Failed to save profile:", err);
      alert("Could not save profile. Please try again.");
      showToast('Could not save profile. Please try again.', 'error', 7000);
    }
  });
  
    // ---------- modal open/close ----------
    (function(){
      const modal = document.getElementById('profileModal');
      const modalForm = document.getElementById('profileModalForm');
      const openBtns = [
        document.getElementById('editProfileBtn'),
        document.getElementById('editProfileBtn2'),
        document.getElementById('changeAvatar'),
        document.getElementById('changePass'),
        document.getElementById('changePasswordBtn2')
      ].filter(Boolean);

      const cancelBtn = document.getElementById('modalCancel');

      function openModal(focusFieldId){
        modal.classList.add('show');
        modal.setAttribute('aria-hidden','false');
        if(focusFieldId){
          const el = document.getElementById(focusFieldId);
          if(el) el.focus();
        }
      }
      function closeModal(){
        modal.classList.remove('show');
        modal.setAttribute('aria-hidden','true');
      }

      openBtns.forEach(btn => btn.addEventListener('click', (e)=>{
        // if changePassword was clicked focus password; changeAvatar -> avatar input; default -> fullname
        const id = e.currentTarget.id;
        if(id === 'changePass' || id === 'changePasswordBtn2') openModal('modal_password');
        else if(id === 'changeAvatar') openModal('modal_avatar');
        else openModal('modal_fullname');
      }));

      cancelBtn?.addEventListener('click', closeModal);

      // close when clicking backdrop
      modal.addEventListener('click', (e)=>{
        if(e.target === modal) closeModal();
      });

      // close on ESC
      document.addEventListener('keydown', (e)=>{
        if(e.key === 'Escape' && modal.classList.contains('show')) closeModal();
      });

      // avatar preview + show chosen file name
      const avatarInput = document.getElementById('modal_avatar');
      const avatarPreview = document.getElementById('avatarPreview');
      const fileNameElLocal = document.getElementById('fileName'); // local lookup also fine

      avatarInput?.addEventListener('change', (e)=>{
        const f = e.target.files && e.target.files[0];
        if(!f) {
          if (fileNameElLocal) fileNameElLocal.textContent = 'No file chosen';
          return;
        }
        const url = URL.createObjectURL(f);
        if (avatarPreview) avatarPreview.src = url;
        if (fileNameElLocal) fileNameElLocal.textContent = f.name;
      });
  })();

  // ---------- logout modal ----------
  (function () {
    const logoutBtn = document.getElementById("logoutBtn");
    const logoutModal = document.getElementById("logoutModal");
    if (!logoutBtn || !logoutModal) return;

    logoutBtn.addEventListener("click", () => {
      logoutModal.classList.add("show");
      logoutModal.setAttribute("aria-hidden", "false");
    });

    const cancelLogout = logoutModal.querySelector("#cancelLogout");
    cancelLogout?.addEventListener("click", () => {
      logoutModal.classList.remove("show");
      logoutModal.setAttribute("aria-hidden", "true");
    });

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
  // ---------- Export data ----------
  exportBtn?.addEventListener('click', async () => {
    try {
      const res = await authFetch(buildUrl("/seller/profile/export"));
      if (!res.ok) throw new Error(`Export ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kashcart-profile-${(getUser()?.id || 'me')}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Export ready — downloaded.', 'success', 5000);
    } catch (e) {
      console.error(e);
      showToast('Export failed. Please try again.', 'error', 6000);
    }
  });

  // ---------- audit logs modal ----------
  (function(){
    const modal = document.getElementById('auditModal');
    const list  = document.getElementById('auditList');
    const btnOpen  = auditBtn;
    const btnClose = document.getElementById('auditClose');

    async function openModal(){
      try {
        const res = await authFetch(buildUrl("/seller/profile/activity"));
        if (!res.ok) throw new Error(`Activity ${res.status}`);
        const items = await res.json();

        // fill list
        list.innerHTML = '';
        if (!items.length) {
          list.innerHTML = '<li class="muted" style="padding:8px 0">No recent activity.</li>';
        } else {
          items.forEach(it => {
            const li = document.createElement('li');
            const date = (it.date || '').slice(0,10);
            li.innerHTML = `<span class="muted">${date}</span> ${escapeHtml(it.text || '')}`;
            list.appendChild(li);
          });
        }

        modal.classList.add('show');
        modal.setAttribute('aria-hidden','false');
      } catch (e) {
        console.warn(e);
        showToast('Could not load activity.', 'error', 6000);
      }
    }
    function closeModal(){
      modal.classList.remove('show');
      modal.setAttribute('aria-hidden','true');
    }

    btnOpen?.addEventListener('click', openModal);
    btnClose?.addEventListener('click', closeModal);
    modal?.addEventListener('click', (e)=>{ if(e.target === modal) closeModal(); });
    document.addEventListener('keydown', (e)=>{ if(e.key==='Escape' && modal.classList.contains('show')) closeModal(); });
  })();

  // ---------- 2FA toggle (minimal) ----------
  twofaBtn?.addEventListener('click', async () => {
    try {
      const wantEnable = (twofaBtn.textContent || '').trim().toLowerCase() === 'enable';
      const res = await authFetch(buildUrl("/seller/profile/security/toggle"), {
        method: "POST",
        body: JSON.stringify({ enable: wantEnable })
      });
      if (!res.ok) throw new Error(`2FA toggle ${res.status}`);
      const data = await res.json();

      const enabled = !!data.twoFactorEnabled;
      twofaBtn.textContent = enabled ? 'Disable' : 'Enable';

      // style logic
      if (enabled) {
        twofaBtn.classList.remove('secondary');
        twofaBtn.classList.add('danger');
      } else {
        twofaBtn.classList.remove('danger');
        twofaBtn.classList.add('secondary');
      }

      showToast(enabled ? '2FA enabled (demo state)' : '2FA disabled', 'success', 5000);
    } catch (e) {
      console.error(e);
      showToast('Could not update 2FA.', 'error', 6000);
    }
  });
  // ---------- recent activity: show more/less ----------
  activityToggleBtn?.addEventListener("click", () => {
    activityExpanded = !activityExpanded;
    renderActivityList();
  });
})();