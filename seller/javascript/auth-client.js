// seller/javascript/auth-client.js
// Central place to handle auth for ALL pages (dev now, real later)

const DEV_DEFAULT = { id: "2", email: "", role: "seller" };

/** Get the current app user from localStorage (structured). */
export function getUser() {
  try {
    const raw = localStorage.getItem("kc_user");
    if (raw) {
      const u = JSON.parse(raw);
      if (u && (u.id || u.userId)) {
        return {
          id: String(u.id ?? u.userId),
          email: u.email || u.username || "",
          role: String(u.role || "seller").toLowerCase(),
        };
      }
    }
  } catch (_) {}
  return null;
}

/** Dev-only: seed a mock user if none exists. Safe no-op in prod. */
export function seedDevUserIfMissing() {
  if (!getUser()) {
    // also accept older mock keys if present
    const mockId   = localStorage.getItem("mock_user_id");
    const mockRole = localStorage.getItem("mock_user_role");
    const mockMail = localStorage.getItem("mock_user_email");
    const u = {
      id: String(mockId || DEV_DEFAULT.id),
      email: mockMail || DEV_DEFAULT.email,
      role: String(mockRole || DEV_DEFAULT.role).toLowerCase(),
    };
    try { localStorage.setItem("kc_user", JSON.stringify(u)); } catch (_) {}
  }
}

export function buildAuthHeaders(extra = {}, isFormData = false) {
  const headers = { ...extra };
  // Only set JSON content-type when NOT sending FormData
  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

/** A thin wrapper around fetch that always sends auth. */
export async function authFetch(url, options = {}) {
  const isFormData = options.body instanceof FormData;

  const user = getUser(); // 👈 get logged-in user

  const res = await fetch(url, {
    credentials: "include",
    ...options,
    headers: buildAuthHeaders({
      ...(options.headers || {}),
      "x-user-id": user?.id || "", // 👈 ONLY ADD THIS LINE
    }, isFormData),
  });

  return res;
}

/** Require a logged-in user or redirect to login. */
export async function requireUserOrRedirect(loginUrl = "/seller/html/login.html") {
  try {
    const API_BASE = window.__API_BASE__ || 'http://127.0.0.1:5001';

    const res = await fetch(`${API_BASE}/auth/me`, { credentials: 'include' });

    if (res.ok) {
      const u = await res.json().catch(() => null);

      if (u) {
        setUser(u);

        // IMPORTANT: ROLE CHECK
        if (String(u.role).toLowerCase() !== "seller") {
          // ❌ Buyer trying to access seller page

          // clear frontend
          clearUser();

          // clear backend session
          await fetch(`${API_BASE}/auth/logout`, {
            method: 'POST',
            credentials: 'include'
          });

          window.location.href = loginUrl;
          return;
        }

        return; // ✅ seller allowed
      }
    }
  } catch (_) {}

  window.location.href = loginUrl;
}


/** Login helper for your login/register page to set kc_user once. */
export function setUser(userLike) {
  const u = {
    id: String(userLike.id ?? userLike.userId ?? DEV_DEFAULT.id),
    email: userLike.email || userLike.username || "",
    role: String(userLike.role || "seller").toLowerCase(),
  };
  localStorage.setItem("kc_user", JSON.stringify(u));
}

/** Logout helper */
export function clearUser() {
  localStorage.removeItem("kc_user");
  // keep other keys if you want; or clear all in dev:
  // localStorage.clear();
}