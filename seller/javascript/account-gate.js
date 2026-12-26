// seller/javascript/account-gate.js
import { authFetch, clearUser } from "./auth-client.js";

const API_BASE = window.__API_BASE__ || "http://127.0.0.1:5001";

(async function checkSellerStatus() {
  try {
    const res = await authFetch(`${API_BASE}/auth/me`);
    if (!res.ok) return; // already guarded by requireUserOrRedirect on most pages

    const me = await res.json();
    const role = String(me.role || "").toLowerCase();
    const status = String(me.status || "active").toLowerCase();

    // Only apply gate for sellers
    if (role === "seller" && status !== "active") {
      // Build a lightweight blocking modal dynamically (safe to reuse on any page)
      const modal = document.createElement("div");
      modal.id = "accountGateModal";
      modal.className = "modal show";
      modal.setAttribute("aria-hidden", "false");
      modal.innerHTML = `
        <div class="modal-card" role="document" style="max-width:560px;text-align:center;">
          <h2 style="margin:0 0 8px 0;color:var(--accent);">Account Notice</h2>
          <p style="margin:6px 0 14px 0;color:var(--muted);font-size:14px;">
            ${
              status === "blocked"
                ? "Your seller account is blocked. Please contact support for assistance."
                : "Your seller account is pending approval. You will get access once it is activated."
            }
          </p>
          <div style="display:flex;gap:10px;justify-content:center;margin-top:8px;">
            <button id="accountGateSupport" class="btn">Contact Support</button>
            <button id="accountGateLogout" class="btn danger">Logout</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      document.body.classList.add("gate-open");
      document.body.style.overflow = "hidden";

      // Wire buttons
      document
        .getElementById("accountGateSupport")
        ?.addEventListener("click", () => {
          window.location.href = "/seller/html/support.html";
        });

      document
        .getElementById("accountGateLogout")
        ?.addEventListener("click", async () => {
          try {
            await fetch(`${API_BASE}/auth/logout`, {
              method: "POST",
              credentials: "include",
            });
          } catch (_) {}
          clearUser();
          window.location.replace("/seller/html/login.html");
        });

      // Stop page logic from running any further
      throw new Error("Account gated — aborting page load.");
    }
  } catch (err) {
    console.warn("Account gate check failed:", err.message);
  }
})();