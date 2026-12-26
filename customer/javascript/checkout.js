// customer/javascript/checkout.js (minimal change: store lastFailedOrder and show failed UI; do NOT clear cart on failure)
document.addEventListener("DOMContentLoaded", () => {
  // ---- HARD GATE: must be logged in to use checkout ----
  if (!window.AuthClient || !window.AuthClient.isLoggedIn()) {
    // send them to login and bring them back here after
    if (window.AuthClient && typeof window.AuthClient.requireLogin === 'function') {
      window.AuthClient.requireLogin('/customer/html/checkout.html');
    } else {
      window.location.href = '/customer/html/login.html';
    }
    return; // stop running the rest of checkout.js
  }
  
  const orderItemsContainer = document.getElementById("order-items");
  const subtotalEl = document.getElementById("subtotal");
  const deliveryEl = document.getElementById("delivery");
  const grandTotalEl = document.getElementById("grand-total");
  const placeOrderBtn = document.getElementById("place-order");
  const emptyMsg = document.getElementById("empty-msg");
  const cartCountEl = document.getElementById("cart-count");

  /* ----------------- simple prefill from local profile (no backend) ----------------- */
  function safeSet(id, val) {
    const el = document.getElementById(id);
    if (!el) return;
    if (!el.value || el.value.trim() === "") el.value = (val || "").toString();
  }

  function getLocalProfile() {
    try { return JSON.parse(localStorage.getItem("profile") || "null"); }
    catch { return null; }
  }

  function prefillFromProfile() {
    const p = getLocalProfile() || {};
    // name/phone from profile (we mapped username -> “full name” in profile UI)
    const fullName = p.username || p.fullname || "";
    const phone = p.phone || "";

    // address line from profile.address only (never put it into city)
    const addressLine = p.address || "";

    safeSet("fullName", fullName);
    safeSet("phone", phone);
    safeSet("addressLine", addressLine);

    // Defaults if empty
    const cityEl = document.getElementById("city");
    if (cityEl && (!cityEl.value || cityEl.value.trim() === "")) {
      cityEl.value = "Srinagar";
    }
    const pinEl = document.getElementById("pincode");
    if (pinEl && (!pinEl.value || pinEl.value.trim() === "")) {
      pinEl.value = "190002"; // 6-digit default so validation passes
    }
  }

  /* ----------------- helpers ----------------- */
  function getCart() {
    try { return JSON.parse(localStorage.getItem("cart")) || []; }
    catch (e) { console.warn("Failed to parse cart from localStorage", e); return []; }
  }

  function calcTotals(cart) {
    const subtotal = cart.reduce((s, it) => s + (Number(it.price || 0) * Number(it.quantity || 1)), 0);
    const delivery = subtotal >= 500 ? 0 : (subtotal === 0 ? 0 : 30);
    const grand = subtotal + delivery;
    return { subtotal, delivery, grand };
  }

  function formatRupee(num) { return `₹${num.toFixed(2)}`; }
  function updateCartCount(n) { if (cartCountEl) cartCountEl.textContent = n; }

  // small toast
  function showToast(text, { type = "info", timeout = 2200 } = {}) {
    let el = document.getElementById("__kash_toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "__kash_toast";
      Object.assign(el.style, {
        position: "fixed",
        top: "18px",
        right: "18px",
        zIndex: 99999,
        padding: "10px 14px",
        borderRadius: "8px",
        color: "#fff",
        fontWeight: 600,
        boxShadow: "0 6px 18px rgba(0,0,0,0.12)",
        maxWidth: "320px",
        display: "none",
        fontFamily: "Poppins, sans-serif",
        fontSize: "14px",
      });
      document.body.appendChild(el);
    }
    el.style.background = type === "success" ? "#16a34a" : type === "error" ? "#dc2626" : "#0ea5e9";
    el.textContent = text;
    el.style.display = "block";
    if (el._timeout) clearTimeout(el._timeout);
    el._timeout = setTimeout(() => { el.style.display = "none"; }, timeout);
  }

  /* ----------------- render cart ----------------- */
  function renderCart() {
    const cart = getCart();
    if (!orderItemsContainer) return;
    orderItemsContainer.innerHTML = "";

    if (!cart.length) {
      if (emptyMsg) emptyMsg.textContent = "Your cart is empty.";
      if (subtotalEl) subtotalEl.textContent = formatRupee(0);
      if (deliveryEl) deliveryEl.textContent = formatRupee(0);
      if (grandTotalEl) grandTotalEl.textContent = formatRupee(0);
      updateCartCount(0);
      return;
    }

    if (emptyMsg) emptyMsg.textContent = "";
    cart.forEach((item) => {
      const price = Number(item.price || 0);
      const qty = Number(item.quantity || 1);
      const line = document.createElement("div");
      line.style.display = "flex";
      line.style.justifyContent = "space-between";
      line.style.alignItems = "center";
      line.style.padding = "8px 0";
      line.style.borderBottom = "1px solid #f1f1f1";

      line.innerHTML = `
        <div style="display:flex; gap:10px; align-items:center;">
          <img src="${item.image || '../images/logo.jpg'}" alt="${item.name}" style="width:56px; height:56px; object-fit:cover; border-radius:6px;">
          <div>
            <div style="font-weight:600;">${item.name}</div>
            <div style="color:#666; font-size:0.9rem;">${formatRupee(price)} × ${qty}</div>
          </div>
        </div>
        <div style="font-weight:600;">${formatRupee(price * qty)}</div>
      `;
      orderItemsContainer.appendChild(line);
    });

    const totals = calcTotals(cart);
    if (subtotalEl) subtotalEl.textContent = formatRupee(totals.subtotal);
    if (deliveryEl) deliveryEl.textContent = formatRupee(totals.delivery);
    if (grandTotalEl) grandTotalEl.textContent = formatRupee(totals.grand);

    const totalItems = cart.reduce((sum, it) => sum + Number(it.quantity || 1), 0);
    updateCartCount(totalItems);
  }

  /* ----------------- validation (unchanged) ----------------- */
  function showError(fieldId, message) { const el = document.getElementById("error-" + fieldId); if (el) el.textContent = message; }
  function clearError(fieldId) { const el = document.getElementById("error-" + fieldId); if (el) el.textContent = ""; }
  function validateFullName() { const el = document.getElementById("fullName"); if (!el) return true; const val = el.value.trim(); const regex = /^[A-Za-z\s]+$/; if (!val) { showError("fullName", "Full name is required"); return false; } if (!regex.test(val)) { showError("fullName", "Only letters and spaces allowed"); return false; } clearError("fullName"); return true; }
  function validatePhone() {
    const el = document.getElementById("phone");
    if (!el) return true;
    const val = el.value.trim();

    // Accept exactly:
    // 10 digits OR "+91 " followed by 5 digits, space, 5 digits
    const regex = /^(\d{10}|\+91\s\d{5}\s\d{5})$/;

    if (!val) {
      showError("phone", "Phone is required");
      return false;
    }

    if (!regex.test(val)) {
      showError("phone", "Must be 10 digits (e.g., +91 98765 43210 or 9876543210)");
      return false;
    }

    clearError("phone");
    return true;
  }
  function validateAddressLine() { const el = document.getElementById("addressLine"); if (!el) return true; const val = el.value.trim(); if (!val) { showError("addressLine", "Address is required"); return false; } clearError("addressLine"); return true; }
  function validateCity() { const el = document.getElementById("city"); if (!el) return true; const val = el.value.trim(); if (!val) { showError("city", "City is required"); return false; } clearError("city"); return true; }
  function validatePincode() { const el = document.getElementById("pincode"); if (!el) return true; const val = el.value.trim(); const regex = /^\d{6}$/; if (!val) { showError("pincode", "Pin code is required"); return false; } if (!regex.test(val)) { showError("pincode", "Must be 6 digits"); return false; } clearError("pincode"); return true; }
  function validateCardNumber() { const el = document.getElementById("card-number"); if (!el) return true; const val = el.value.trim(); const regex = /^\d{16}$/; if (!val) { showError("card-number", "Card number required"); return false; } if (!regex.test(val)) { showError("card-number", "Must be 16 digits"); return false; } clearError("card-number"); return true; }
  function validateCardExp() { const el = document.getElementById("card-exp"); if (!el) return true; const val = el.value.trim(); const regex = /^(0[1-9]|1[0-2])\/\d{2}$/; if (!val) { showError("card-exp", "Expiry required"); return false; } if (!regex.test(val)) { showError("card-exp", "Format MM/YY"); return false; } clearError("card-exp"); return true; }
  function validateCardCVV() { const el = document.getElementById("card-cvv"); if (!el) return true; const val = el.value.trim(); const regex = /^\d{3,4}$/; if (!val) { showError("card-cvv", "CVV required"); return false; } if (!regex.test(val)) { showError("card-cvv", "3–4 digits"); return false; } clearError("card-cvv"); return true; }

  function validateAddressEnhanced() {
    let ok = validateFullName() && validatePhone() && validateAddressLine() && validateCity() && validatePincode();
    const payment = document.querySelector('input[name="payment"]:checked')?.value;
    if (payment === "card") ok = ok && validateCardNumber() && validateCardExp() && validateCardCVV();
    return ok;
  }

  /* attach input listeners (unchanged) */
  const mapInputs = [["fullName", validateFullName], ["phone", validatePhone], ["addressLine", validateAddressLine], ["city", validateCity], ["pincode", validatePincode], ["card-number", validateCardNumber], ["card-exp", validateCardExp], ["card-cvv", validateCardCVV]];
  mapInputs.forEach(([id, fn]) => { const el = document.getElementById(id); if (el) el.addEventListener("input", fn); });
  document.querySelectorAll('input[name="payment"]').forEach(r => { r.addEventListener("change", () => { const card = document.getElementById("card-fields"); if (card) card.style.display = (r.value === "card" && r.checked) ? "block" : "none"; }); });

  /* ----------------- place order handler ----------------- */
  if (placeOrderBtn) {
    placeOrderBtn.addEventListener("click", async (evt) => {
      evt.preventDefault();
      if (!validateAddressEnhanced()) { console.log("Checkout blocked: validation failed"); return; }

      const cart = getCart();
      if (!cart.length) { alert("Your cart is empty."); return; }

      const payment = document.querySelector('input[name="payment"]:checked')?.value || "cod";

      const payload = {
        orderId: "KASH-" + Date.now(),
        cart,
        totals: calcTotals(cart),
        address: {
          fullName: (document.getElementById("fullName")?.value || "").trim(),
          phone: (document.getElementById("phone")?.value || "")
            .trim()
            .replace(/\+91\s?/, '')  // remove "+91 " if present
            .replace(/\s/g, ''),     // remove any spaces inside the number
          addressLine: (document.getElementById("addressLine")?.value || "").trim(),
          city: (document.getElementById("city")?.value || "").trim(),
          pincode: (document.getElementById("pincode")?.value || "").trim()
        },
        payment,
        createdAt: new Date().toISOString()
      };

      // disable + feedback
      placeOrderBtn.disabled = true;
      const origText = placeOrderBtn.textContent;
      placeOrderBtn.textContent = "Placing order...";
      showToast("Placing order…", { type: "info", timeout: 1200 });

      try {
        const API_BASE = (window.__API_BASE__ && String(window.__API_BASE__).trim()) || 'http://127.0.0.1:5001';
        const resp = await window.AuthClient.authFetch(`${API_BASE}/orders`, {
          
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });

        if (resp.ok) {
          // success: prefer server order object if returned
          let serverOrder = null;
          try { serverOrder = await resp.json(); } catch (e) { /* ignore */ }

          const idToUse = serverOrder?.orderId || payload.orderId;

          // store server order locally (optional) so /orders page shows it offline too
          if (serverOrder) {
            try {
              const existing = JSON.parse(localStorage.getItem("orders") || "[]");
              existing.push(serverOrder);
              localStorage.setItem("orders", JSON.stringify(existing));
            } catch (e) { /* no-op */ }
          }

          // success flow: clear cart, notify, redirect to success result page
          localStorage.removeItem("cart");
          updateCartCount(0);
          showToast("Order placed — redirecting...", { type: "success", timeout: 900 });
          window.location.href = `order-result.html?id=${encodeURIComponent(idToUse)}&status=success`;
          return;
        } else {
          // server responded but with error; do NOT clear cart.
          let reason = resp.statusText || `HTTP ${resp.status}`;
          try {
            const j = await resp.clone().json();
            if (j && (j.error || j.message)) reason = j.error || j.message;
            else if (j && j.details && j.details[0] && j.details[0].reason) reason = j.details[0].reason;
          } catch (e) { /* ignore */ }

          // persist failed payload and reason
          try { 
            localStorage.setItem("lastFailedOrder", JSON.stringify(payload)); 
            sessionStorage.setItem("lastOrderError", reason); // 🩵 new line
          } catch (e) { /* ignore */ }

          showToast(`Order failed: ${reason}`, { type: "error", timeout: 2500 });
          window.location.href = `order-result.html?id=${encodeURIComponent(payload.orderId)}&status=failed`;
          return;
        }
      } catch (err) {
        // network error: do NOT clear cart. Save payload for retry and show failed UI.
        console.warn("Checkout request failed — network error", err);
        try { localStorage.setItem("lastFailedOrder", JSON.stringify(payload)); } catch (e) { /* ignore */ }

        showToast("Network error — order not placed. You can retry.", { type: "error", timeout: 1800 });
        window.location.href = `order-result.html?id=${encodeURIComponent(payload.orderId)}&status=failed`;
        return;
      } finally {
        placeOrderBtn.disabled = false;
        placeOrderBtn.textContent = origText;
      }
    });
  } else {
    console.warn("Place order button (#place-order) not found in DOM.");
  }
 // Try to prefill from local profile (no backend calls)
  prefillFromProfile();

  /* initial paint */
  renderCart();
});