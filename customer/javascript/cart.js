// customer/javascript/cart.js — cleaned single-file version
document.addEventListener("DOMContentLoaded", () => {
  const tbody = document.querySelector(".cart-table tbody");
  const grandTotalEl = document.querySelector(".cart-summary strong");
  const cartCountEl = document.getElementById("cart-count");
  const checkoutBtn = document.querySelector(".checkout-btn");

  const fmt = (n) => `₹${Number(n || 0).toFixed(2)}`;

    // --- Toast helper: prefer global showStockToast if present, else provide a fallback ---
  function showToast(msg, opts = {}) {
    // prefer existing global nicer toast if available
    if (typeof window.showStockToast === 'function') {
      try {
        window.showStockToast(msg, opts);
        return;
      } catch (e) { /* continue to fallback */ }
    }

    // Fallback simple toast (self-contained)
    const dur = opts.duration || 2200;
    const id = 'cart-fallback-toast';
    // remove old if present
    const old = document.getElementById(id);
    if (old) { try { old.remove(); } catch(_) {} }

    const t = document.createElement('div');
    t.id = id;
    t.textContent = msg;
    Object.assign(t.style, {
      position: 'fixed',
      right: '20px',
      bottom: '80px',
      background: opts.bg || '#df3434ff',
      color: opts.color || '#fff',
      padding: '10px 14px',
      borderRadius: '6px',
      zIndex: 100000,
      boxShadow: '0 6px 18px rgba(0,0,0,0.18)',
      opacity: '0',
      transition: 'opacity 0.18s ease, transform 0.18s ease',
      transform: 'translateY(8px)',
      fontSize: '14px'
    });
    document.body.appendChild(t);
    requestAnimationFrame(() => { t.style.opacity = '1'; t.style.transform = 'translateY(0)'; });
    setTimeout(() => {
      try { t.style.opacity = '0'; t.style.transform = 'translateY(8px)'; } catch(_) {}
      setTimeout(() => { try { t.remove(); } catch(_) {} }, 220);
    }, dur);
  }

  // ----- ensure window.products is available on cart page -----
  let __productsLoadedPromise = null;
  function ensureProductsLoaded() {
    if (__productsLoadedPromise) return __productsLoadedPromise;

    __productsLoadedPromise = (async function () {
      try {
        if (Array.isArray(window.products) && window.products.length) {
          return;
        }

        // 1) Try admin cache in localStorage
        try {
          const adminRaw = localStorage.getItem('kashcart_products_v1');
          if (adminRaw) {
            const adminList = JSON.parse(adminRaw);
            if (Array.isArray(adminList) && adminList.length) {
              window.products = adminList.slice();
              return;
            }
          }
        } catch (e) { /* ignore */ }

        // 2) Try API if configured
        const apiBase = (typeof window !== 'undefined' && window.__API_BASE__) ? window.__API_BASE__ : null;
        async function tryFetchJson(url) {
          try {
            const resp = await fetch(url, { cache: 'no-store' });
            if (!resp.ok) return null;
            const json = await resp.json();
            const arr = Array.isArray(json) ? json : (json && Array.isArray(json.items) ? json.items : null);
            return Array.isArray(arr) ? arr : null;
          } catch (err) { return null; }
        }

        if (typeof fetch === 'function' && apiBase) {
          try {
            const apiUrl = `${apiBase.replace(/\/+$/, '')}/products`;
            const list = await tryFetchJson(apiUrl);
            if (Array.isArray(list) && list.length) {
              window.products = list.slice();
              return;
            }
          } catch (e) { /* ignore */ }
        }

        // 3) Try common static file locations
        const origin = (window.location && window.location.origin) ? window.location.origin : '';
        const candidates = [
          `${origin}/products.json`,
          `${origin}/data/products.json`,
          `${origin}/customer/data/products.json`,
          `${origin}/customer/json/products.json`,
          `${origin}/customer/products.json`,
          `${origin}/products`,
          `${origin}/products/list`,
          `${origin}/products/all`
        ];
        for (const url of candidates) {
          const arr = await tryFetchJson(url);
          if (Array.isArray(arr) && arr.length) {
            window.products = arr.slice();
            return;
          }
        }

        window.products = [];
      } catch (err) {
        console.error('ensureProductsLoaded unexpected error', err);
        window.products = [];
      }
    })();

    return __productsLoadedPromise;
  }

  // ----- robust product id matcher (used for local fallback matching) -----
  function matchesProductId(product, cartProductId) {
    try {
      if (!product) return false;
      const rawCartId = String(cartProductId ?? '').trim();
      if (!rawCartId) return false;

      const normalizer = (typeof window.normalizeProductId === 'function')
        ? window.normalizeProductId
        : (s => {
            if (!s) return '';
            s = String(s).trim();
            if (s.includes('-')) return s.split('-').pop().trim();
            return s;
          });

      const normCart = String(normalizer(rawCartId) || rawCartId).trim();
      const pidRaw = String(product.id ?? product._id ?? product.productId ?? '').trim();
      const normProductId = String(normalizer(pidRaw || pidRaw) || pidRaw).trim();

      if (normProductId && normProductId === normCart) return true;
      if (pidRaw && pidRaw === rawCartId) return true;
      if (/^\d+$/.test(pidRaw) && /^\d+$/.test(rawCartId) && Number(pidRaw) === Number(rawCartId)) return true;

      if (rawCartId.includes('-')) {
        const last = rawCartId.split('-').pop();
        if (last && (last === pidRaw || last === normProductId)) return true;
      }

      if (pidRaw.includes('-')) {
        const last = pidRaw.split('-').pop();
        if (last && (last === rawCartId || last === normCart)) return true;
      }

      const numFrom = s => (String(s).match(/(\d+)$/) || [])[1];
      const n1 = numFrom(pidRaw) || numFrom(normProductId);
      const n2 = numFrom(rawCartId) || numFrom(normCart);
      if (n1 && n2 && n1 === n2) return true;

      return false;
    } catch (e) {
      console.warn('matchesProductId error', e, product, cartProductId);
      return false;
    }
  }

  // ---------- validateCart: server-first, then local fallback ----------
  async function validateCart() {
    await ensureProductsLoaded();
    let cart = load();
    if (!cart || !cart.length) return;

    const USE_SERVER = (typeof fetch === 'function') && (typeof window !== 'undefined') && !!window.__API_BASE__;
    let changed = false;

    for (let i = cart.length - 1; i >= 0; i--) {
      const item = cart[i];
      try {
        if (USE_SERVER) {
          const base = (window.__API_BASE__ || '');
          const url = `${base.replace(/\/+$/, '')}/products/${encodeURIComponent(item.productId)}/sellers`;
          let resp;
          try { resp = await fetch(url); } catch (networkErr) {
            console.warn('validateCart: network error fetching sellers (keeping item):', item.productId, networkErr);
            continue; // conserve on network failure
          }

          if (resp.status === 404) {
            cart.splice(i, 1); changed = true; continue;
          }
          if (!resp.ok) { continue; }

          const sellers = await resp.json();
          if (!Array.isArray(sellers) || sellers.length === 0) {
            cart.splice(i, 1); changed = true; continue;
          }

          // seller exists?
          const sellerStillExists = sellers.some(s => String(s.sellerId) === String(item.sellerId));
          if (!sellerStillExists) { cart.splice(i, 1); changed = true; continue; }

          const matched = sellers.find(s => String(s.sellerId) === String(item.sellerId));
          if (matched) {
            const matchedStock = (typeof matched.stock !== 'undefined' && matched.stock !== null) ? Number(matched.stock) : null;
            if (matchedStock !== null && !Number.isNaN(matchedStock)) { if (item.availableStock !== matchedStock) { item.availableStock = matchedStock; changed = true; } }
            const sellerStatus = (typeof matched.status !== 'undefined' && matched.status !== null) ? String(matched.status).toLowerCase() : null;
            const serverInactive = (sellerStatus === 'inactive' || (matched.productStatus && String(matched.productStatus).toLowerCase() === 'inactive'));

            if (serverInactive) {
              if (!item.inactive) { item.inactive = true; changed = true; }
              if ((!item.sellerName || item.sellerName === '') && matched.sellerName) { item.sellerName = matched.sellerName; changed = true; }
              if ((typeof item.price === 'undefined' || item.price === 0) && (typeof matched.price !== 'undefined')) { item.price = Number(matched.price); changed = true; }
            } else {
              // not inactive -> stock handling
              if (matchedStock !== null && matchedStock <= 0) {
                if (!item.outOfStock) { item.outOfStock = true; changed = true; }
                if ((!item.sellerName || item.sellerName === '') && matched.sellerName) { item.sellerName = matched.sellerName; changed = true; }
                if ((typeof item.price === 'undefined' || item.price === 0) && (typeof matched.price !== 'undefined')) { item.price = Number(matched.price); changed = true; }
                if (item.inactive) { delete item.inactive; changed = true; }
              } else {
                if (item.outOfStock) { delete item.outOfStock; changed = true; }
                if (item.inactive) { delete item.inactive; changed = true; }
                if ((!item.sellerName || item.sellerName === '') && matched.sellerName) { item.sellerName = matched.sellerName; changed = true; }
                if ((typeof item.price === 'undefined' || item.price === 0) && (typeof matched.price !== 'undefined')) { item.price = Number(matched.price); changed = true; }
              }
            }
          }
        } else {
          // Local fallback: combine admin products + UI cards
          let localProducts = [];
          try { localProducts = JSON.parse(localStorage.getItem('kashcart_products_v1') || '[]'); } catch (e) { localProducts = []; }

          const uiProducts = Array.from(document.querySelectorAll('.product-card')).map(el => {
            let sellers = [];
            try { sellers = JSON.parse(el.getAttribute('data-sellers') || '[]'); } catch (e) { sellers = []; }
            return {
              id: el.getAttribute('data-product-id') || el.dataset.productId || '',
              name: (el.querySelector && el.querySelector('.product-name') && el.querySelector('.product-name').textContent) ? el.querySelector('.product-name').textContent.trim() : '',
              sellers
            };
          });

          const combined = Array.isArray(localProducts) ? localProducts.slice() : [];
          uiProducts.forEach(up => {
            const exists = combined.some(p => {
              if (!p) return false;
              const pid = String(p.id ?? p._id ?? '').trim();
              if (!pid) return false;
              if (pid === String(up.id)) return true;
              const lastPid = (pid.match(/(\d+)$/) || [])[1];
              const lastUp = (String(up.id).match(/(\d+)$/) || [])[1];
              if (lastPid && lastUp && lastPid === lastUp) return true;
              return false;
            });
            if (!exists) combined.push({ id: up.id || '', name: up.name || '', sellers: up.sellers || [] });
          });

          let found = null;
          try { found = combined.find(p => matchesProductId(p, item.productId)); } catch (e) { found = null; }

          if (!found) {
            cart.splice(i, 1); changed = true;
          } else if (Array.isArray(found.sellers) && found.sellers.length) {
            const matchedSeller = found.sellers.find(s => String(s.sellerId) === String(item.sellerId));
            if (!matchedSeller) { cart.splice(i, 1); changed = true; }
            else {
              const sStock = (typeof matchedSeller.stock !== 'undefined' && matchedSeller.stock !== null) ? Number(matchedSeller.stock) : null;
              const productStatus = (found && found.status) ? String(found.status).trim().toLowerCase() : null;
              const sellerStatusLocal = (matchedSeller && typeof matchedSeller.status !== 'undefined' && matchedSeller.status !== null) ? String(matchedSeller.status).trim().toLowerCase() : null;
              const isInactive = (productStatus === 'inactive') || (sellerStatusLocal === 'inactive');

              if (isInactive) {
                if (!item.inactive) { item.inactive = true; changed = true; }
                if ((!item.sellerName || item.sellerName === '') && matchedSeller.sellerName) { item.sellerName = matchedSeller.sellerName; changed = true; }
                if ((typeof item.price === 'undefined' || item.price === 0) && (typeof matchedSeller.price !== 'undefined')) { item.price = Number(matchedSeller.price); changed = true; }
                if (item.outOfStock) { delete item.outOfStock; changed = true; }
              } else {
                if (sStock !== null && sStock <= 0) {
                  if (!item.outOfStock) { item.outOfStock = true; changed = true; }
                  if ((!item.sellerName || item.sellerName === '') && matchedSeller.sellerName) { item.sellerName = matchedSeller.sellerName; changed = true; }
                  if ((typeof item.price === 'undefined' || item.price === 0) && (typeof matchedSeller.price !== 'undefined')) { item.price = Number(matchedSeller.price); changed = true; }
                  if (item.inactive) { delete item.inactive; changed = true; }
                } else {
                  if (item.outOfStock) { delete item.outOfStock; changed = true; }
                  if (item.inactive) { delete item.inactive; changed = true; }
                  if ((!item.sellerName || item.sellerName === '') && matchedSeller.sellerName) { item.sellerName = matchedSeller.sellerName; changed = true; }
                  if ((typeof item.price === 'undefined' || item.price === 0) && (typeof matchedSeller.price !== 'undefined')) { item.price = Number(matchedSeller.price); changed = true; }
                }
              }
            }
          } else {
            // found but no sellers array -> keep item (can't verify)
          }
        }
      } catch (err) {
        console.warn('validateCart network/parse error — keeping item until next check:', err, item.productId);
        // keep item
      }
    } // end for

    if (changed) {
      save(cart);
    }
  }

  // ---------- Render (single) ----------
  async function render() {
    await validateCart();
    const cart = load() || [];
    tbody.innerHTML = "";

    if (!cart.length) {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td class="empty-cell" colspan="5">🛒 Your cart is empty.</td>`;
      tbody.appendChild(tr);
      if (grandTotalEl) grandTotalEl.textContent = fmt(0);
      updateBadge(cart);
      if (checkoutBtn) checkoutBtn.classList.add("disabled");
      return;
    }

    // Ensure products are loaded (so we can find seller stock locally if API is not used)
    await ensureProductsLoaded();

    cart.forEach((item, idx) => {
      const priceNum = Number(item.price || 0);
      const qtyNum = Math.max(1, Number(item.quantity || 1));
      const rowTotal = priceNum * qtyNum;

      const isInactive = !!item.inactive;
      const isOut = !!item.outOfStock;
      const disabledAttr = (isInactive || isOut) ? 'disabled' : '';

      let availableStock = null;
      if (typeof item.availableStock !== 'undefined' && item.availableStock !== null) {
        availableStock = Number(item.availableStock);
      }

      const statusNote = isInactive
        ? `<div style="font-size:12px;color:#6b7280;margin-top:6px;">Unavailable (inactive)</div>`
        : (isOut ? `<div style="font-size:12px;color:#ef4444;margin-top:6px;">Out of stock</div>` : '');

      const tr = document.createElement("tr");
      tr.dataset.index = String(idx);
      if (availableStock !== null && !Number.isNaN(availableStock)) {
        tr.dataset.productStock = String(availableStock);
      } else {
        tr.dataset.productStock = "";
      }

      // set maxAttr only when availableStock is a number and item is not inactive/out
      const dataMaxAttr = (availableStock !== null && !Number.isNaN(availableStock)) ? ` data-max="${availableStock}"` : '';
      tr.innerHTML = `
        <td>
          <img src="${item.image || item.image_url || '/images/placeholder.jpg'}" alt="${item.name || 'Product'}" class="cart-img">
          <div style="display:inline-block; vertical-align:middle;">
            <div style="color:#000;">${item.name || "Product"}</div>
            ${item.sellerName ? `<div style="font-size:12px; color:#666;">Seller: ${item.sellerName}</div>` : ""}
            ${statusNote}
          </div>
        </td>
        <td>${fmt(priceNum)}</td>
        <td style="vertical-align:middle;">
          <input type="number" min="1" value="${qtyNum}" style="width:60px; padding:5px;" ${disabledAttr}${dataMaxAttr}>
        </td>
        <td class="row-total">${fmt(rowTotal)}</td>
        <td><button class="remove-btn" title="Remove"><i class="fas fa-trash"></i> Remove</button></td>
      `;
      tbody.appendChild(tr);
    });

    // quantity change listeners (only on enabled inputs)
    Array.from(tbody.querySelectorAll('input[type="number"]')).forEach(input => {
      if (input.disabled) return;
      input.addEventListener("input", () => {
        const tr = input.closest("tr");
        const idx = Number(tr.dataset.index);
        const cartNow = load();
        const stockAttr = input.getAttribute('data-max') || tr.dataset.productStock;
        const stockNum = (stockAttr !== undefined && stockAttr !== '') ? Number(stockAttr) : null;
        let val = Math.max(1, Number(input.value || 1));
        // enforce max if stock available (stockNum preferred), else fallback to input.max attribute
        let maxLimit = (stockNum !== null && !Number.isNaN(stockNum)) ? stockNum : null;
        if (maxLimit === null) {
          // read numeric max attribute if present
          const attrMax = input.getAttribute('max');
          if (attrMax !== null && attrMax !== '') {
            const parsed = Number(attrMax);
            if (!Number.isNaN(parsed)) maxLimit = parsed;
          }
        }

        if (maxLimit !== null && val > maxLimit) {
          val = maxLimit;
          input.value = String(val);
          // friendly message
          const prodName = (cartNow[idx] && cartNow[idx].name) ? cartNow[idx].name : 'This item';
          showToast(`${prodName} — only ${maxLimit} available.`, { duration: 2200 });
        } else {
          input.value = String(val);
        }

        if (!cartNow[idx]) return;
        cartNow[idx].quantity = val;
        save(cartNow);
        const rowTotal = Number(cartNow[idx].price || 0) * val;
        const rowEl = tr.querySelector('.row-total');
        if (rowEl) rowEl.textContent = fmt(rowTotal);
        if (grandTotalEl) grandTotalEl.textContent = fmt(computeTotal(cartNow));
        updateBadge(cartNow);
      });
    });

    // remove handlers
    Array.from(tbody.querySelectorAll('.remove-btn')).forEach(btn => {
      btn.addEventListener('click', () => {
        const tr = btn.closest('tr');
        const idx = Number(tr.dataset.index);
        const cartNow = load();
        if (!cartNow) return;
        cartNow.splice(idx, 1);
        save(cartNow);
        render();
      });
    });

    const cartNow = load() || [];
    if (grandTotalEl) grandTotalEl.textContent = fmt(computeTotal(cartNow));
    updateBadge(cartNow);

    const hasProblem = cartNow.some(it => !!it.outOfStock || !!it.inactive);
    if (checkoutBtn) {
      if (hasProblem) checkoutBtn.classList.add('disabled'); else checkoutBtn.classList.remove('disabled');
    }
  }

  // ----- helpers: load/save/update/compute -----
  function load() {
    try { return JSON.parse(localStorage.getItem("cart")) || []; }
    catch { return []; }
  }

  function save(cart) {
    localStorage.setItem("cart", JSON.stringify(cart));
  }

  function updateBadge(cart) {
    const totalItems = (cart || []).reduce((s, it) => s + Number(it.quantity || 0), 0);
    if (cartCountEl) cartCountEl.textContent = totalItems;
  }

  function computeTotal(cart) {
    return (cart || []).reduce((sum, it) => sum + Number(it.price || 0) * Number(it.quantity || 0), 0);
  }

  // initial debug logs and render
  console.log('DEBUG before render, cart raw:', localStorage.getItem('cart'));
  try { console.log('DEBUG before render, parsed:', JSON.parse(localStorage.getItem('cart') || '[]')); } catch(e) { console.error('parse error', e); }

  // --- Session-based checkout guard using AuthClient ---
  if (checkoutBtn) {
    checkoutBtn.addEventListener("click", async (ev) => {
      ev.preventDefault();

      const cart = JSON.parse(localStorage.getItem("cart") || "[]");
      if (!cart.length) {
        alert("Your cart is empty.");
        return;
      }

      // If auth-client is loaded, delegate login check
      if (window.AuthClient && typeof AuthClient.requireLogin === 'function') {
        if (!AuthClient.requireLogin("/customer/html/checkout.html")) {
          return; // it will handle toast + redirect automatically
        }
      }

      // Otherwise fallback to direct fetch
      try {
        const base = window.__API_BASE__ || "http://127.0.0.1:5001";
        const res = await fetch(`${base}/auth/me`, { credentials: "include" });
        if (!res.ok) {
          alert("⚠️ You need to log in first to continue.");
          setTimeout(() => {
            window.location.href = "../html/login.html";
          }, 1000);
          return;
        }

        const user = await res.json();
        if (!user || !user.id) {
          alert("Session expired. Please log in again.");
          setTimeout(() => { window.location.href = "../html/login.html"; }, 1000);
          return;
        }

        console.log("✅ Logged in as", user);
        window.location.href = "../html/checkout.html";
      } catch (err) {
        console.error("Auth check failed:", err);
        alert("Unable to verify login. Please try again.");
      }
    });
  }
  render();
});