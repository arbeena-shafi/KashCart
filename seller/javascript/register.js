// /seller/javascript/register.js
// Admin register.js modeled after the working customer register.js
// - posts new admin/seller users to backend (uses API_BASE for easy switching)
// - keeps password toggles + accessibility
// - immediate redirect to admin login (no delay)

const API_BASE = window.API_BASE || 'http://localhost:5001';

// Absolute URL for admin login to avoid relative path confusion
const ADMIN_LOGIN_URL = `${window.location.origin}/seller/html/login.html`;console.log('[KC][admin] ADMIN_LOGIN_URL resolved to ->', ADMIN_LOGIN_URL);

document.addEventListener('DOMContentLoaded', () => {
  const registerForm = document.getElementById('registerForm');
  const togglePasswordIcons = document.querySelectorAll('.toggle-password');
  const errorMsg = document.getElementById('error-msg');

  // showToast: non-blocking top-right toast
  function showToast(text, type = 'success', duration = 1200) {
    let container = document.getElementById('kc-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'kc-toast-container';
      container.style.position = 'fixed';
      container.style.top = '20px';
      container.style.right = '20px';
      container.style.zIndex = 99999;
      container.style.display = 'flex';
      container.style.flexDirection = 'column';
      container.style.gap = '10px';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.textContent = text;
    toast.style.padding = '10px 14px';
    toast.style.borderRadius = '8px';
    toast.style.boxShadow = '0 8px 20px rgba(2,6,23,0.12)';
    toast.style.color = '#fff';
    toast.style.fontWeight = '600';
    toast.style.fontSize = '14px';
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(12px)';
    toast.style.transition = 'all 320ms ease';

    toast.style.background =
      type === 'success'
        ? 'linear-gradient(90deg,#10b981,#059669)'
        : 'linear-gradient(90deg,#ef4444,#c92a2a)';

    container.appendChild(toast);

    requestAnimationFrame(() => {
      toast.style.opacity = '1';
      toast.style.transform = 'translateX(0)';
    });

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(12px)';
      setTimeout(() => {
        toast.remove();
        if (container && container.children.length === 0) container.remove();
      }, 320);
    }, duration);
  }

  // Password toggle accessibility & initial state
  togglePasswordIcons.forEach(icon => {
    const targetId = icon.getAttribute('data-target');
    const input = document.getElementById(targetId);
    if (!input) return;

    try { input.type = 'password'; } catch (e) { /* ignore */ }
    icon.classList.remove('fa-eye');
    icon.classList.add('fa-eye-slash');

    icon.setAttribute('role', 'button');
    icon.setAttribute('tabindex', '0');

    icon.addEventListener('click', () => {
      if (input.type === 'password') {
        input.type = 'text';
        icon.classList.remove('fa-eye-slash');
        icon.classList.add('fa-eye');
      } else {
        input.type = 'password';
        icon.classList.remove('fa-eye');
        icon.classList.add('fa-eye-slash');
      }
    });

    icon.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        icon.click();
      }
    });
  });

  // Form submit handling (mirrors customer behavior; immediate redirect)
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      // Debug logs
      console.log('[KC][admin] register submit handler FIRED. location.href ->', window.location.href);
      try { console.log('[KC][admin] localStorage.selectedRole ->', localStorage.getItem('selectedRole')); } catch (err) {}

      const fullname = (document.getElementById('fullname') || {}).value?.trim() || '';
      const username = (document.getElementById('username') || {}).value?.trim() || '';
      const password = (document.getElementById('password') || {}).value || '';
      const confirmPassword = (document.getElementById('confirmPassword') || {}).value || '';

      console.log('[KC][admin] form values ->', { fullname, username, passwordLength: password.length, confirmLength: confirmPassword.length });

      function showError(text) {
        if (errorMsg) {
          errorMsg.textContent = text;
        } else {
          showToast(text, 'error', 2000);
        }
      }

      // Basic validation
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailPattern.test(username)) {
        showError('Please enter a valid email address!');
        console.log('[KC][admin] validation failed: email');
        return;
      }
      if (password !== confirmPassword) {
        showError('Passwords do not match!');
        console.log('[KC][admin] validation failed: password mismatch');
        return;
      }
      if (password.length < 6) {
        showError('Password should be at least 6 characters!');
        console.log('[KC][admin] validation failed: password length');
        return;
      }

      if (errorMsg) errorMsg.textContent = '';

      // Determine role (from role-select). Default to 'seller'
      let role = 'seller';
      try {
        const sel = localStorage.getItem('selectedRole');
        if (sel && typeof sel === 'string') role = sel;
      } catch (err) {
        // ignore
      }
      console.log('[KC][admin] using role ->', role);

      const payload = {
        email: username,
        password: password,
        fullname: fullname,
        role: 'seller'
      };

      console.log('[KC][admin] about to POST /auth/register with payload ->', payload);

      try {
        const resp = await fetch(`${API_BASE}/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        console.log('[KC][admin] fetch completed. status ->', resp.status);

        if (resp.status === 201) {
          try { await resp.json(); } catch (e) { /* ignore parse error */ }

          console.log('[KC][admin] Registration succeeded (201). Showing toast and redirecting to admin login.');
          showToast('Registration successful — going to admin login…', 'success', 400);

          // Immediate redirect (no delay)
          window.location.href = ADMIN_LOGIN_URL;
          return;
        }

        let body = {};
        try { body = await resp.json(); } catch (e) {}
        const message =
          body && body.error
            ? body.error
            : `Registration failed (status ${resp.status})`;
        showError(message);
        console.log('[KC][admin] server returned error ->', message, body);
      } catch (err) {
        console.error('[KC][admin] Registration error (network) ->', err);
        showError('Network error. Please try again.');
      }
    });
  }
});