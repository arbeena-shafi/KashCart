// seller/javascript/login.js 
// Keeps password hidden on load (eye closed) and toggles reliably.

import { setUser } from "./auth-client.js"; // same folder? adjust if needed

document.addEventListener('DOMContentLoaded', function () {
  // --- Handle role and switching between Buyer/Seller login pages ---
  try {
    const params = new URLSearchParams(window.location.search);
    const role = (params.get('role') || '').toLowerCase();

    // if buyer accidentally lands on seller login → redirect to buyer login
    if (role === 'buyer') {
      window.location.replace('/customer/html/login.html?role=buyer');
      return;
    }

    // update the "Switch to Buyer" link if it exists
    const switchLink = document.getElementById('switch-role-link');
    if (switchLink) {
      switchLink.href = '/customer/html/login.html?role=buyer';
    }
  } catch (err) {
    console.warn('role handling failed', err);
  }
  
  const loginForm = document.getElementById('adminLoginForm');
  const errorMsg = document.getElementById('error-msg');

  // Make sure form exists
  if (!loginForm) {
    console.warn('adminLoginForm not found on this page.');
    return;
  }

  // Clear any previous error
  if (errorMsg) errorMsg.textContent = '';

  // Get fields & icon
  const usernameEl = document.getElementById('username');
  const passwordField = document.getElementById('password');
  const togglePassword = document.getElementById('togglePassword');

  // Ensure the password field starts as type="password"
  if (passwordField) {
    passwordField.setAttribute('type', 'password');
  }

  // Ensure the eye icon starts in the CLOSED state (fa-eye-slash)
  if (togglePassword) {
    // remove both eye classes if present and then set the closed-eye class
    togglePassword.classList.remove('fa-eye', 'fa-eye-slash');
    togglePassword.classList.add('fa-solid', 'fa-eye-slash', 'toggle-password');
    // optional accessibility label
    togglePassword.setAttribute('aria-hidden', 'false');
    togglePassword.setAttribute('role', 'button');
    togglePassword.setAttribute('title', 'Show password');
  }

  // Toggle password visibility when the icon is clicked
  if (passwordField && togglePassword) {
    togglePassword.addEventListener('click', function () {
      const isHidden = passwordField.getAttribute('type') === 'password';
      passwordField.setAttribute('type', isHidden ? 'text' : 'password');

      // swap icon classes reliably
      if (isHidden) {
        // now visible -> show open eye
        if (togglePassword.classList.contains('fa-eye-slash')) {
          togglePassword.classList.replace('fa-eye-slash', 'fa-eye');
        } else {
          togglePassword.classList.add('fa-eye');
        }
        togglePassword.setAttribute('title', 'Hide password');
      } else {
        // now hidden -> show closed eye
        if (togglePassword.classList.contains('fa-eye')) {
          togglePassword.classList.replace('fa-eye', 'fa-eye-slash');
        } else {
          togglePassword.classList.add('fa-eye-slash');
        }
        togglePassword.setAttribute('title', 'Show password');
      }
    });
  }

  // Form submit handling (REAL backend login)
  loginForm.addEventListener('submit', async function (event) {
    event.preventDefault();

    if (!usernameEl || !passwordField) {
      console.error('username or password input missing');
      return;
    }

    const email = usernameEl.value.trim();    // field id is "username" but we send as email
    const password = passwordField.value.trim();

    if (email === '' || password === '') {
      if (errorMsg) errorMsg.textContent = 'Please fill in both fields.';
      return;
    }

    try {
      const API_BASE = window.__API_BASE__ || 'http://127.0.0.1:5001';
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',                      // IMPORTANT for cookie
        body: JSON.stringify({ email, password, role: 'seller' }) // explicitly send role for backend check
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        errorMsg.textContent = data?.error || 'Invalid seller credentials. Please try again.';
        return;
      }

      // data = { id, email, role, username }
      setUser(data);                                 // keep UI header/avatar in sync
      window.location.href = '/seller/html/dashboard.html';
    } catch (e) {
      console.error('login error', e);
      errorMsg.textContent = 'Network error. Please try again.';
    }
  });

  // Forgot password placeholder
  const forgotLink = document.getElementById('forgot-password');
  if (forgotLink) {
    forgotLink.addEventListener('click', function (e) {
      e.preventDefault();
      alert('Seller password reset will be implemented later.');
    });
  }
});