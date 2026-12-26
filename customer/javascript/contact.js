// customer/javascript/contact.js
// No-inline-message version: top badge only, no redirects, no preview button.
  /* ----------------- Prefill name/email from profile ----------------- */
  function prefillContactForm() {
    const nameInput = document.getElementById("name");
    const emailInput = document.getElementById("email");

    if (!nameInput || !emailInput) return;

    // Try to read from localStorage profile first
    let profile = null;
    try {
      profile = JSON.parse(localStorage.getItem("profile") || "null");
    } catch (e) {}

    // Fallback to kc_user if no full profile
    if (!profile && window.AuthClient && typeof AuthClient.getUser === "function") {
      profile = AuthClient.getUser();
    }
    if (!profile) {
      try {
        const kcUser = JSON.parse(localStorage.getItem("kc_user") || "null");
        if (kcUser) profile = kcUser;
      } catch (e) {}
    }

    if (!profile) return;

    // Fill if empty
    if (profile.username && !nameInput.value) {
      nameInput.value = profile.username;
    }
    if (profile.fullname && !nameInput.value) {
      nameInput.value = profile.fullname;
    }
    if (profile.email && !emailInput.value) {
      emailInput.value = profile.email;
    }
  }

  // Call it right away on DOM load
  prefillContactForm();
  
document.addEventListener("DOMContentLoaded", () => {
  console.info("contact.js loaded (top-badge-only)");

  const form = document.querySelector(".contact-form");
  if (!form) {
    console.warn("contact.js: .contact-form not found");
    return;
  }

  // Defensive: remove any leftover inline message element from earlier experiments
  (function cleanupLegacyInline() {
    const old = document.getElementById("__contact_inline_msg");
    if (old && old.parentNode) old.parentNode.removeChild(old);
  })();

  // Prevent native navigation (defensive)
  try { form.setAttribute("action", "javascript:void(0)"); } catch (e) {}

  // Absolute backend endpoint
  // const API_CONTACT = "http://localhost:5001/contact";
  const API_CONTACT = ((window.__API_BASE__ && String(window.__API_BASE__).trim()) || "http://127.0.0.1:5001").replace(/\/+$/, "") + "/contact";

  // --- Top badge (single notification mechanism) ---
  // opts: { type: "error"|"info"|"success", persist: boolean, timeout: number(ms) }
  function showTopBadge(text, opts = {}) {
    const type = opts.type || "info";
    let el = document.getElementById("__contact_top_badge");
    if (!el) {
      el = document.createElement("div");
      el.id = "__contact_top_badge";
      Object.assign(el.style, {
        position: "fixed",
        top: "16px",
        left: "50%",
        transform: "translateX(-50%) translateY(-10px)", // start slightly up
        zIndex: 2147483647,
        padding: "10px 18px",
        borderRadius: "999px", // pill-shaped
        color: "#fff",
        fontWeight: 600,
        fontSize: "14px",
        letterSpacing: "0.2px",
        boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
        pointerEvents: "none",
        maxWidth: "min(92%, 480px)",
        textAlign: "center",
        opacity: "0",
        transition: "opacity 280ms ease, transform 280ms ease",
      });
      document.body.appendChild(el);
    }

    // COLORS: softer tones
    el.style.background =
      type === "error"
        ? "#ef4444" // red-500
        : type === "success"
        ? "#22c55e" // green-500
        : "#333"; // blue-500 for info

    el.textContent = text;

    // animate in
    requestAnimationFrame(() => {
      el.style.opacity = "1";
      el.style.transform = "translateX(-50%) translateY(0)";
    });

    if (el._timer) {
      clearTimeout(el._timer);
      el._timer = null;
    }

    const duration = opts.persist ? 0 : (typeof opts.timeout === "number" ? opts.timeout : 7000);
    if (!opts.persist) {
      el._timer = setTimeout(() => {
        el.style.opacity = "0";
        el.style.transform = "translateX(-50%) translateY(-8px)"; // slide up
        setTimeout(() => {
          el._timer = null;
        }, 280);
      }, duration);
    }

    return el;
  }

  // small sleep to allow paint
  function pause(ms = 120) { return new Promise(resolve => setTimeout(resolve, ms)); }

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    console.info("contact.js: submit handler entered");

    const name = (document.getElementById("name")?.value || "").trim();
    const email = (document.getElementById("email")?.value || "").trim();
    const subject = (document.getElementById("subject")?.value || "").trim();
    const message = (document.getElementById("message")?.value || "").trim();

    if (!name || !email || !message) {
      // top error badge (compact)
      showTopBadge("Please fill name, email and message.", { type: "error", timeout: 7000 });
      return;
    }

    const payload = { name, email, subject, message, createdAt: new Date().toISOString() };
    const headers = { "Content-Type": "application/json" };

    console.info("contact.js: sending contact payload to", API_CONTACT, payload);

    // Show a persistent "Sending message..." badge so user sees progress while server processes
    const sendingEl = showTopBadge("Sending…", { type: "info", persist: true });

    try {
      let resp;
      if (window.AuthClient && typeof AuthClient.authFetch === "function") {
        resp = await AuthClient.authFetch(API_CONTACT, {
          method: "POST",
          headers,
          body: JSON.stringify(payload)
        });
      } else {
        resp = await fetch(API_CONTACT, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
          credentials: "include" // ensure cookie gets sent even without AuthClient
        });
      }
      console.info("contact.js: fetch returned", resp.status, resp.statusText);

      // remove persistent sending badge (fade)
      if (sendingEl) {
        sendingEl.style.opacity = "0";
        sendingEl.style.transform = "translateX(-50%) translateY(-6px)";
        if (sendingEl._timer) { clearTimeout(sendingEl._timer); sendingEl._timer = null; }
      }

      if (resp.ok) {
        // success: show top success badge (no redirect)
        showTopBadge("Message sent — thank you!", { type: "success", timeout: 3500 });
        // give UI a moment to paint and show the message
        await pause(250);
        // reset form so user sees values cleared
        form.reset();
        return;
      } else {
        // server error: show top error (no redirect)
        let err = `Server error ${resp.status}`;
        try { const j = await resp.json(); if (j && j.error) err = j.error; } catch (e) {}
        console.warn("contact.js: server returned error:", err);
        showTopBadge("Failed to send message. Please try again later.", { type: "error", timeout: 4000 });
        return;
      }
    } catch (err) {
      // network error
      console.error("contact.js: network error", err);
      if (sendingEl) {
        sendingEl.style.opacity = "0";
        sendingEl.style.transform = "translateX(-50%) translateY(-6px)";
      }
      showTopBadge("Network error — please check your connection.", { type: "error", timeout: 4000 });
      return;
    }
  });
});