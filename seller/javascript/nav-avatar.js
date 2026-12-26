// seller/javascript/nav-avatar.js
// Loads the logged in user's avatar into the navbar

document.addEventListener('DOMContentLoaded', async function loadAndApplyAvatar () {
  const avatarImg = document.querySelector('.profile-avatar');
  if (!avatarImg) return;

  const API_BASE = (window.__API_BASE__ && String(window.__API_BASE__).trim()) || 'http://127.0.0.1:5001';

  // Set default avatar first (so UI never looks broken)
  avatarImg.src = `${API_BASE}/images/uploads/1775744212767-admin-avatar.avif`;
  avatarImg.alt = 'Profile';

  try {
    // IMPORTANT: include credentials so the session cookie is sent
    const res = await fetch(`${API_BASE}/seller/profile`, { credentials: 'include' });

    let data = null;
    if (res.ok) {
      data = await res.json();
    }

    // If no data (pending/blocked), keep default avatar
    if (!data) {
      avatarImg.src = `${API_BASE}/images/uploads/1775744212767-admin-avatar.avif`;
      return;
    }

    const rawUrl =
      data?.avatarUrl || data?.avatar || data?.profile?.avatarUrl;

      // If the URL looks like a custom upload and isn’t already absolute, make it absolute so it resolves correctly
    const url =
      rawUrl &&
      !rawUrl.includes('avatar-placeholder.png') &&
      !rawUrl.includes('admin-avatar.avif')
        ? rawUrl
        : '/images/uploads/1775744212767-admin-avatar.avif';

    // Prefer backend-hosted absolute URL so it always resolves
    const absolute = url.startsWith('http')
      ? url
      : `${API_BASE}${url.startsWith('/') ? url : '/' + url}`;

    avatarImg.src = absolute;
    avatarImg.alt = 'Profile';
  } catch (e) {
    console.warn('nav-avatar: failed to load profile avatar', e);
    // fallback to backend default avatar (absolute URL so 5500 doesn’t 404)
    avatarImg.src = `${API_BASE}/images/uploads/1775744212767-admin-avatar.avif`;
  }
});
