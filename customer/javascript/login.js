// customer/javascript/login.js
document.addEventListener('DOMContentLoaded', function () {
  const loginForm = document.getElementById('loginForm');
  const errorMsg = document.getElementById('error-msg');

  // --- Role intent handling & switch link (moved from inline HTML script) ---
  try {
    const params = new URLSearchParams(window.location.search);
    const role = (params.get('role') || '').toLowerCase();

    // If a seller lands here by mistake, send them to seller login
    if (role === 'seller') {
      window.location.replace('/seller/html/login.html?role=seller');
    } else {
      // Ensure the "Switch to Seller" link points to the right place (if present)
      const switchLink = document.getElementById('switch-role-link');
      if (switchLink) {
        switchLink.href = '/seller/html/login.html?role=seller';
      }
    }
  } catch {}

  // safety checks
  if (!loginForm) {
    console.warn('loginForm not found on this page.');
    return;
  }

  // Clear any previous error
  if (errorMsg) {
    errorMsg.textContent = '';
    errorMsg.style.color = '';        // reset to default
    errorMsg.style.fontWeight = '';   // reset to default
  }
    
  // ---- One-time flash message from registration (shows after redirect) ----
  try {
    const raw = sessionStorage.getItem('kc_flash');
    if (raw) {
      sessionStorage.removeItem('kc_flash');
      const flash = JSON.parse(raw);
      if (flash && flash.text) {
        if (errorMsg) {
          errorMsg.textContent = flash.text;
          errorMsg.style.color = '#16a34a';   // soft pleasant green
          errorMsg.style.fontWeight = 'normal';
          errorMsg.style.fontSize = '13px';
          errorMsg.style.letterSpacing = '0.3px';
          errorMsg.style.transition = 'opacity 0.3s ease';
          errorMsg.style.opacity = '0.95';
        } else {
          alert(flash.text);
        }
      }
    }
  } catch (e) {
    console.warn('Could not read kc_flash', e);
  }

  // replace just the submit listener in login.js
  loginForm.addEventListener('submit', async function (event) {
    event.preventDefault();

    const usernameEl = document.getElementById('username');
    const passwordEl = document.getElementById('password');
    if (!usernameEl || !passwordEl) return;

    const usernameRaw = usernameEl.value.trim();
    const password = passwordEl.value.trim();
    if (!usernameRaw || !password) {
      if (errorMsg) errorMsg.textContent = 'Please fill in both fields.';
      return;
    }

    // If it looks like an email, send lowercased (server can still normalize)
    const looksEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(usernameRaw);
    const email = looksEmail ? usernameRaw.toLowerCase() : undefined;

    const BASE = (typeof window !== 'undefined' && window.__API_BASE__) ? window.__API_BASE__ : 'http://127.0.0.1:5001';

    // disable button during login
    const btn = loginForm.querySelector('button[type="submit"]');
    const original = btn ? btn.textContent : null;
    if (btn) { btn.disabled = true; btn.textContent = 'Signing in…'; }
    if (errorMsg) errorMsg.textContent = '';

    try {
      const res = await fetch(`${BASE.replace(/\/+$/, '')}/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, username: usernameRaw, password, role: 'buyer' })
      });

      if (!res.ok) {
        let msg = 'Invalid username or password. Please try again.';
        try { const err = await res.json(); if (err?.error) msg = err.error; } catch {}
        if (errorMsg) {
          errorMsg.textContent = msg;
          errorMsg.style.color = '';        // ensure error uses default (usually red via CSS)
          errorMsg.style.fontWeight = '';   // normal weight
        }
        return;
      }

      const user = await res.json();
      if (window.AuthClient?.setUser) {
        AuthClient.setUser(user);
      } else {
        localStorage.setItem('isLoggedIn', 'true');
        if (user?.id) localStorage.setItem('userId', String(user.id));
        if (user?.role) localStorage.setItem('userRole', String(user.role));
      }

      const redirectPage = localStorage.getItem('redirectAfterLogin');
      if (redirectPage) {
        localStorage.removeItem('redirectAfterLogin');
        window.location.href = redirectPage;
      } else {
        window.location.href = '../html/profile.html';
      }
    } catch (err) {
      console.error('Login failed:', err);
      if (errorMsg) errorMsg.textContent = 'Unable to log in. Please try again.';
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = original; }
    }
  });

  // Forgot password link (if present)
  const forgotLink = document.getElementById('forgot-password');
  if (forgotLink) {
    forgotLink.addEventListener('click', function (e) {
      e.preventDefault();
      alert('Password reset functionality will be implemented in the next version.');
    });
  }

  // Password toggle (if present)
  const passwordField = document.getElementById('password');
  const togglePassword = document.getElementById('togglePassword');

  if (passwordField && togglePassword) {
    // Ensure consistent starting icon classes
    togglePassword.classList.add('fa-eye-slash');
    togglePassword.classList.remove('fa-eye');

    togglePassword.addEventListener('click', function () {
      const isPassword = passwordField.getAttribute('type') === 'password';
      passwordField.setAttribute('type', isPassword ? 'text' : 'password');

      this.classList.toggle('fa-eye-slash');
      this.classList.toggle('fa-eye');
    });
  }
});