// customer/javascript/register.js (customer) — POST to backend with role + toast redirect

// Dev API base: prefer __API_BASE__ if present, fallback to 127.0.0.1
const API_BASE = (typeof window !== 'undefined' && window.__API_BASE__) ? window.__API_BASE__ : 'http://127.0.0.1:5001';

// Absolute URL for the customer login using the current origin.
// Avoids relative path confusion with dev servers (Live Server, etc.)
const CUSTOMER_LOGIN_URL = `${window.location.origin}/customer/html/login.html`;
console.log('[KC] CUSTOMER_LOGIN_URL resolved to ->', CUSTOMER_LOGIN_URL);

// Get the form and error message element
const registerForm = document.getElementById('registerForm');
const errorMsg = document.getElementById('error-msg');

/**
 * showToast: small non-blocking message at top-right.
 * type: 'success' | 'error' (affects color)
 * duration in ms (how long it stays visible before redirect)
 */
function showToast(text, type = 'success', duration = 1500) {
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
      ? 'linear-gradient(90deg,#10b981,#059669)' // green
      : 'linear-gradient(90deg,#ef4444,#c92a2a)'; // red

  container.appendChild(toast);

  // animate in
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(0)';
  });

  // remove after duration
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(12px)';
    setTimeout(() => {
      toast.remove();
      if (container && container.children.length === 0) container.remove();
    }, 320);
  }, duration);
}

// --- Form submit handler ---
if (registerForm) {
  registerForm.addEventListener('submit', async function (event) {
    event.preventDefault();

    // Debug
    console.log('[KC] register submit handler FIRED. location.href ->', window.location.href);
    try {
      console.log('[KC] localStorage.selectedRole ->', localStorage.getItem('selectedRole'));
    } catch (e) {
      console.warn('[KC] cannot read localStorage.selectedRole', e);
    }

    // Collect inputs
    const fullname = (document.getElementById('fullname') || {}).value?.trim() || '';
    const username = (document.getElementById('username') || {}).value?.trim() || '';
    const password = (document.getElementById('password') || {}).value || '';
    const confirmPassword = (document.getElementById('confirmPassword') || {}).value || '';

    console.log('[KC] form values ->', {
      fullname,
      username,
      passwordLength: password.length,
      confirmLength: confirmPassword.length
    });

    function showError(text) {
      if (errorMsg) {
        errorMsg.textContent = text;
      } else {
        showToast(text, 'error', 2200);
      }
    }

    // Basic validation
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(username)) {
      showError('Please enter a valid email address!');
      console.log('[KC] validation failed: email');
      return;
    }
    if (password !== confirmPassword) {
      showError('Passwords do not match!');
      console.log('[KC] validation failed: password mismatch');
      return;
    }
    if (password.length < 6) {
      showError('Password should be at least 6 characters!');
      console.log('[KC] validation failed: password length');
      return;
    }

    if (errorMsg) errorMsg.textContent = '';

    // Determine role (from role-select). Default to 'buyer'
    let role = 'buyer';
    try {
      const sel = localStorage.getItem('selectedRole');
      if (sel && typeof sel === 'string') role = sel;
    } catch (e) {
      // ignore
    }
    console.log('[KC] using role ->', role);

    // Build payload for /auth/register
    const payload = {
      email: username.toLowerCase(),
      password: password,
      fullname: fullname
      // role is forced server-side to 'buyer' for this endpoint
    };

    console.log('[KC] about to POST /auth/register with payload ->', { ...payload, password: '***' });

    try {
      const resp = await fetch(`${API_BASE.replace(/\/+$/, '')}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // no credentials needed here; we are not setting cookie on register
        body: JSON.stringify(payload)
      });

      console.log('[KC] fetch completed. status ->', resp.status);

      if (resp.status === 201) {
        // Optional: read response (not required)
        try { await resp.json(); } catch (e) {}

        // Set a one-time flash message for the Login page
        try {
          sessionStorage.setItem('kc_flash', JSON.stringify({
            type: 'success',
            text: 'Registration successful. You may log in now.'
          }));
        } catch (e) {}

        console.log('[KC] Registration succeeded. Redirecting to login:', CUSTOMER_LOGIN_URL);
        window.location.href = CUSTOMER_LOGIN_URL;
        return;
      }

      let body = {};
      try { body = await resp.json(); } catch (e) {}
      const message =
        body && body.error
          ? body.error
          : `Registration failed (status ${resp.status})`;
      showError(message);
      console.log('[KC] server returned error ->', message, body);
    } catch (err) {
      console.error('[KC] Registration error (network) ->', err);
      showError('Network error. Please try again.');
    }
  });
}

// --- Password toggles ---
(function setupPasswordToggles() {
  const toggles = document.querySelectorAll('.toggle-password');
  if (!toggles || !toggles.length) return;

  toggles.forEach(icon => {
    const targetId = icon.getAttribute('data-target');
    const input = document.getElementById(targetId);
    if (!input) return;

    try { input.type = 'password'; } catch (e) {}
    icon.classList.remove('fa-eye');
    icon.classList.add('fa-eye-slash');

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

    icon.setAttribute('role', 'button');
    icon.setAttribute('tabindex', '0');
    icon.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        icon.click();
      }
    });
  });
})();