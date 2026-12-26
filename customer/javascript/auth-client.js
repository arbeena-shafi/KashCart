// customer/javascript/auth-client.js
// Single, seller-style client for customer auth (role = 'buyer').
// - Stores one object in localStorage: kc_user = { id, email, role, username }
// - Exposes: requireLogin, isLoggedIn, getUser, setUser, clearUser, authFetch
// - Toggles navbar Login/Profile link (id="authLink")
// - Lightly guards Orders / Checkout links & pages

(function () {
  const STORAGE_KEY = 'kc_user';

  // Path-aware URLs (mirror seller approach, but for customer)
  const path = window.location.pathname || '';
  let LOGIN_URL = '/customer/html/role-select.html';
  let PROFILE_URL = '/customer/html/profile.html';

  if (path.includes('/customer/categories/')) {
    LOGIN_URL = '../html/role-select.html';
    PROFILE_URL = '../html/profile.html';
  } else if (path.includes('/customer/html/')) {
    LOGIN_URL = 'role-select.html';
    PROFILE_URL = 'profile.html';
  }

  // ---- core helpers ----
  function getUser() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const u = JSON.parse(raw);
      return (u && typeof u === 'object') ? u : null;
    } catch {
      return null;
    }
  }

  function setUser(user) {
    // Legacy flags (for any old code still reading them)
    if (user && user.id) localStorage.setItem('userId', String(user.id));
    if (user && user.role) localStorage.setItem('userRole', String(user.role));
    if (user) localStorage.setItem('isLoggedIn', 'true');

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        id: user.id || '',
        email: user.email || user.username || '',
        role: user.role || 'buyer',
        username: user.username || ''
      }));
    } catch {}
    syncNavbar();
  }

  function clearUser() {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    localStorage.removeItem('isLoggedIn');
    localStorage.removeItem('userId');
    localStorage.removeItem('userRole');
    syncNavbar();
  }

  function isLoggedIn() {
    const u = getUser();
    if (u && u.id && u.role === 'buyer') return true;

    // If a non-buyer (like seller) is found, clear it to prevent wrong access
    if (u && u.role && u.role !== 'buyer') {
      clearUser();
      return false;
    }

    // legacy fallback (works if old flags were set by older code)
    try {
      const legacyFlag = localStorage.getItem('isLoggedIn') === 'true';
      const legacyId = localStorage.getItem('userId');
      const legacyRole = localStorage.getItem('userRole') || 'buyer';
      if (legacyFlag && legacyId && legacyRole === 'buyer') return true;

      // If legacy role is not buyer, clear it
      if (legacyRole && legacyRole !== 'buyer') {
        clearUser();
        return false;
      }

      return false;
    } catch {
      return false;
    }
  }

  function migrateLegacy() {
    // If kc_user missing but legacy flags exist, create kc_user once.
    if (getUser()) return;
    try {
      const legacyFlag = localStorage.getItem('isLoggedIn') === 'true';
      const id = localStorage.getItem('userId');
      const role = localStorage.getItem('userRole') || 'buyer';
      const email = localStorage.getItem('username') || localStorage.getItem('email') || '';
      if (legacyFlag && id) {
        setUser({ id, email, role, username: email }); // this will also sync the navbar
      }
    } catch {}
  }

  // Require login; optionally take an absolute redirect target (from root)
  function requireLogin(redirectTargetAbs) {
    if (isLoggedIn()) return true;

    // prevent double toasts if a guard just fired
    const now = Date.now();
    const last = Number(sessionStorage.getItem('kc_login_redirect_at') || 0);
    if (last && (now - last) < 1800) {
      // we already showed a toast very recently — just go
      window.location.href = '/customer/html/login.html?role=buyer';
      return false;
    }
    sessionStorage.setItem('kc_login_redirect_at', String(now));

    // Determine absolute target (default: current page)
    let absoluteTarget = redirectTargetAbs || window.location.pathname;
    if (!absoluteTarget.startsWith('/')) {
      const base = window.location.pathname.replace(/\/[^/]*$/, '/');
      absoluteTarget = new URL(absoluteTarget, window.location.origin + base).pathname;
    }
    try { localStorage.setItem('redirectAfterLogin', absoluteTarget); } catch {}

    // single toast + redirect
    showToastThenRedirect('⚠ You need to log in first to continue.', '/customer/html/login.html?role=buyer');
    return false;
  }

  // Small toast + redirect
  function showToastThenRedirect(text, toHref) {
    let wrap = document.getElementById('kc-auth-toast');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'kc-auth-toast';
      Object.assign(wrap.style, { position: 'fixed', top: '20px', right: '20px', zIndex: 99999 });
      document.body.appendChild(wrap);
    }
    const t = document.createElement('div');
    Object.assign(t.style, {
      background: '#ef4444', color: '#fff', padding: '10px 14px',
      borderRadius: '8px', marginBottom: '10px', boxShadow: '0 6px 18px rgba(0,0,0,.15)',
      opacity: '0', transform: 'translateX(12px)', transition: 'all .3s ease',
      fontWeight: '600', fontSize: '14px'
    });
    t.textContent = text;
    wrap.appendChild(t);
    requestAnimationFrame(() => { t.style.opacity = '1'; t.style.transform = 'translateX(0)'; });
    setTimeout(() => {
      t.style.opacity = '0';
      t.style.transform = 'translateX(12px)';
      setTimeout(() => { try { t.remove(); } catch {} window.location.href = toHref; }, 300);
    }, 1300);
  }

  // fetch wrapper that injects x-user-* headers AND sends the session cookie
  async function authFetch(input, init = {}) {
    const u = getUser();

    const headers = new Headers(init.headers || {});
    // Keep x-user-* for now (harmless if backend ignores)
    if (u && u.id) headers.set('x-user-id', String(u.id));
    if (u && (u.role || '').trim()) headers.set('x-user-role', String(u.role));

    // Only set Content-Type if the body isn’t FormData (to avoid breaking multipart)
    if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    return fetch(input, {
      ...init,
      headers,
      credentials: 'include', // <<<<<< IMPORTANT: send session cookie
    });
  }

  // Navbar toggle (id="authLink")
  function syncNavbar() {
    const a = document.getElementById('authLink');
    if (!a) return;
    if (isLoggedIn()) {
      a.textContent = 'Profile';
      a.href = PROFILE_URL;
    } else {
      a.textContent = 'Login';
      a.href = LOGIN_URL;
    }
  }

  // Gentle auto-protection for entire pages
  function protectPages() {
    // Skip auto-protect for cart page, so cart.js handles alerts itself
    if (path.endsWith('/cart.html')) return;

    const absOrders = '/customer/html/orders.html';
    const absCheckout = '/customer/html/checkout.html';
    // const absProfile = '/customer/html/profile.html'; // optional hard gate

    if (path.endsWith('/orders.html')) requireLogin(absOrders);
    if (path.endsWith('/checkout.html')) requireLogin(absCheckout);
    // If you ever want to hard-gate profile:
    // if (path.endsWith('/profile.html')) requireLogin(absProfile);
  }

  // Guard links users click often
  function protectLinks() {
    // Let cart.js own the UX on the Cart page
    if ((window.location.pathname || '').endsWith('/cart.html')) return;

    const guardSelector = [
      'a[href$="orders.html"]',
      'a[href$="checkout.html"]'
    ].join(',');

    document.querySelectorAll(guardSelector).forEach(a => {
      a.addEventListener('click', (ev) => {
        if (isLoggedIn()) return;
        ev.preventDefault();
        const href = a.getAttribute('href') || '';
        let absoluteTarget = href;
        if (!href.startsWith('/')) {
          const base = window.location.pathname.replace(/\/[^/]*$/, '/');
          absoluteTarget = new URL(href, window.location.origin + base).pathname;
        }
        requireLogin(absoluteTarget);
      });
    });
  }

  // Init
  document.addEventListener('DOMContentLoaded', async () => {
    migrateLegacy();

    // --- Session sync with server ---
    try {
      const base = (typeof window !== 'undefined' && window.__API_BASE__) ? window.__API_BASE__ : 'http://127.0.0.1:5001';
      const res = await fetch(`${base.replace(/\/+$/, '')}/auth/me`, { credentials: 'include', cache: 'no-store' });
      if (res.ok) {
        const user = await res.json();
        if (window.AuthClient?.setUser) AuthClient.setUser(user);
      } else {
        if (window.AuthClient?.clearUser) AuthClient.clearUser();
      }
    } catch {
      // ignore network errors; keep current UI
    }

    syncNavbar();
    protectPages();
    protectLinks();
  });

  // Public API
  window.AuthClient = {
    getUser,
    setUser,
    clearUser,
    isLoggedIn,
    requireLogin,
    authFetch,
    LOGIN_URL,
    PROFILE_URL
  };
})();