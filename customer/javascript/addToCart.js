// customer/javascript/addToCart.js (permanent version with event delegation)

document.addEventListener("DOMContentLoaded", () => {
  // --- Cart (localStorage)
  let cart = JSON.parse(localStorage.getItem("cart")) || [];
  const cartCountElement = document.getElementById("cart-count");

    // ----------------- matchesProductId helper (paste after normalizeProductId) -----------------
    function matchesProductId(product, cartProductId) {
      try {
        if (!product) return false;
        const rawCartId = String(cartProductId ?? '').trim();
        if (!rawCartId) return false;

        // Use normalizeProductId if present, else fallback that returns last dash segment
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
        if (/^\d+$/.test(pidRaw) && /^\d+$/.test(rawCartId) && pidRaw === rawCartId) return true;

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

    // Replace your existing normalizeProductId with this smarter version.
    // It will try to resolve category-id formats (snacks-70) to the canonical id
    // saved in your admin list (kashcart_products_v1). If it can't find a canonical
    // id, it returns a sensible fallback (last segment).
    function normalizeProductId(raw) {
      try {
        if (raw === null || raw === undefined) return '';

        raw = String(raw).trim();
        if (!raw) return '';

        // If already canonical-looking, return as-is
        if (/^p-/.test(raw) || /^\d+$/.test(raw)) return raw;

        // If it's category-id style like "snacks-70" prefer the last segment
        let candidate = raw;
        if (raw.includes('-')) {
          candidate = raw.split('-').pop();
          candidate = String(candidate).trim();
        }

        // Now attempt to find canonical id in local admin products list
        try {
          const localRaw = localStorage.getItem('kashcart_products_v1') || '[]';
          const localProducts = JSON.parse(localRaw);

          if (Array.isArray(localProducts) && localProducts.length) {
            // Try a few heuristics to find the canonical id for this product
            // 1) exact match by id field
            let found = localProducts.find(p => {
              const pid = String(p.id ?? p._id ?? '').trim();
              return pid && (pid === candidate || pid === raw || pid === p.id || pid === String(p.id));
            });

            // 2) If not found, try numeric suffix comparisons (e.g. last digits)
            if (!found) {
              found = localProducts.find(p => {
                const pid = String(p.id ?? p._id ?? '').trim();
                if (!pid) return false;
                const numA = (String(pid).match(/(\d+)$/) || [])[1];
                const numB = (String(candidate).match(/(\d+)$/) || [])[1];
                return numA && numB && numA === numB;
              });
            }

            // 3) If not found, try p- prefix variants (in case stored as p-... and candidate is numeric)
            if (!found && /^\d+$/.test(candidate)) {
              found = localProducts.find(p => {
                const pid = String(p.id ?? '').trim();
                return pid && pid.endsWith(candidate);
              });
            }

            if (found) {
              // prefer the actual stored id field (string)
              return String(found.id ?? found._id ?? found.productId ?? candidate);
            }
          }
        } catch (e) {
          // local products parse fail -> swallow and continue with fallback
          console.warn('normalizeProductId: local lookup failed', e);
        }

        // fallback: return the candidate (last segment) so something consistent is stored
        return candidate;
      } catch (err) {
        console.warn('normalizeProductId unexpected error', err);
        return String(raw || '');
      }
    }

    // make available to other scripts (cart.js, etc.)
    window.normalizeProductId = normalizeProductId; 
    window.matchesProductId   = matchesProductId;  

    // update cart count badge
    function updateCartCount() {
      try {
        const stored = JSON.parse(localStorage.getItem("cart") || "[]");
        const totalItems = stored.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
        if (cartCountElement) cartCountElement.textContent = totalItems;
        // sync the in-memory cart variable so other code sees latest
        cart = Array.isArray(stored) ? stored : [];
      } catch (e) {
        console.error('updateCartCount parse error', e);
        if (cartCountElement) cartCountElement.textContent = '0';
        cart = [];
      }
    }

  // call once on load to initialize badge
  updateCartCount();

  // small toast
  const message = document.createElement("div");
  message.id = "cart-message";
  Object.assign(message.style, {
    position: "fixed",
    bottom: "20px",
    right: "20px",
    background: "black",
    color: "white",
    padding: "8px 12px",
    borderRadius: "5px",
    display: "none",
    zIndex: "9999"
  });
  document.body.appendChild(message);

  // Dedicated stock toast (unique, won't interfere with other toasts)
  function showStockToast(msg, opts = {}) {
    const dur = opts.duration || 2200;
    const id = 'stock-toast'; // unique id ensures only one exists
    // remove previous if present (gentle replace)
    const prev = document.getElementById(id);
    if (prev) {
      try { prev.remove(); } catch(e) {}
    }

    const t = document.createElement('div');
    t.id = id;
    t.className = 'stock-toast';
    t.textContent = msg;

    Object.assign(t.style, {
      position: 'fixed',
      right: '20px',
      bottom: '80px',
      background: (opts.bg || '#d82020ff'), // red by default for stock warnings
      color: opts.color || '#fff',
      padding: '10px 14px',
      borderRadius: '6px',
      zIndex: 100000,
      boxShadow: '0 6px 18px rgba(0,0,0,0.18)',
      opacity: 0,
      transition: 'opacity 0.18s ease, transform 0.18s ease',
      transform: 'translateY(8px)'
    });

    document.body.appendChild(t);
    // animate in
    requestAnimationFrame(() => {
      t.style.opacity = '1';
      t.style.transform = 'translateY(0)';
    });

    // auto-dismiss
    setTimeout(() => {
      try { t.style.opacity = '0'; t.style.transform = 'translateY(8px)'; } catch(e){}
      setTimeout(() => { try { t.remove(); } catch(e){} }, 200);
    }, dur);
  }
  window.showStockToast = showStockToast;

  // modal elements
  const sellerModal = document.getElementById("sellerModal");
  const sellerList = document.getElementById("sellerList");
  const modalTitle = document.getElementById("bestsellerModalTitle");
  const modalCloseBtn = document.getElementById("sellerModalClose");

  function openModal() {
    if (!sellerModal) return;
    sellerModal.style.display = "flex";
    sellerModal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }
  function closeModal() {
    if (!sellerModal) return;
    sellerModal.style.display = "none";
    sellerModal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    if (sellerList) sellerList.innerHTML = "";
  }

  modalCloseBtn?.addEventListener("click", closeModal);
  sellerModal?.addEventListener("click", (e) => {
    if (e.target === sellerModal) closeModal();
  });

  // ===== Backend + fallback config (ADD) =====
  const API_BASE = (window.__API_BASE__ && String(window.__API_BASE__).trim()) || 'http://127.0.0.1:5001';

  // Fallback sellers if backend is down / not connected
  const dummySellers = [
    { sellerId: "sA", sellerName: "Local Store A",  price: 99,  stock: 20 },
    { sellerId: "sB", sellerName: "Nearby Mart B", price: 109, stock: 12 }
  ];
  // ==========================================

  // helper to normalise stock display and button state
  function parseStockValue(stock) {
    // If missing -> treat as AVAILABLE
    if (stock === undefined || stock === null) {
      return { isOutOfStock: false, label: "Available" };
    }

    // If it's an object, treat as available (you can customize if you later add qty object)
    if (typeof stock === "object") {
      return { isOutOfStock: false, label: "Available" };
    }

    const num = Number(stock);
    if (!Number.isFinite(num)) {
      // non-numeric string -> treat as available and display the string (eg "Available")
      return { isOutOfStock: false, label: String(stock) || "Available" };
    }

    // numeric value
    if (num <= 0) {
      return { isOutOfStock: true, label: "Out of stock" };
    }

    // positive numeric
    return { isOutOfStock: false, label: `${num} available` };
  }

  // Event delegation: listen on container instead of individual buttons
  document.body.addEventListener("click", (e) => {
    const viewBtn = e.target.closest(".add-to-cart"); // check if clicked button
    if (!viewBtn) return;

    // Support cards created by either HTML or JS:
    // - your JS cards have .product-card
    // - your static HTML cards have .category
    const card = viewBtn.closest(".product-card, .category");
    if (!card) return;

    let productId = normalizeProductId(card.dataset.productId || card.getAttribute('data-product-id') || '');
    const name = card.querySelector(".product-name")?.textContent?.trim() || "Product";
    const description = card.querySelector(".product-description")?.textContent?.trim() || "";
    const image = card.querySelector("img")?.src || "/images/placeholder.jpg";

    modalTitle.textContent = `${name} — Choose Seller`;

    // Try backend first; if it fails or returns nothing, fall back to dummy
    fetch(`${API_BASE}/products/${productId}/sellers`)
      .then(res => {
        if (!res.ok) throw new Error("Failed to fetch sellers");
        return res.json();
      })
      .then(sellersData => {
        const sellers = Array.isArray(sellersData) && sellersData.length
          ? sellersData
          : dummySellers;

        renderSellerList(sellers, { productId, name, image });
        openModal();
      })
      .catch(err => {
        console.error("Failed to fetch sellers, using dummy data.", err);
        renderSellerList(dummySellers, { productId, name, image });
        openModal();
      });
  });

  // Render sellers inside modal
  function renderSellerList(sellers, productMeta) {
    if (!sellerList) return;
    sellerList.innerHTML = "";

    // sellers: array of { sellerId, sellerName, price, stock, ... }
    sellers.forEach(s => {
      const li = document.createElement("li");
      li.className = "bestseller-item";

      // Left group: seller-info
      const sellerInfo = document.createElement("div");
      sellerInfo.className = "seller-info";

      const thumb = document.createElement("img");
      thumb.src = productMeta.image || "/images/placeholder.jpg";
      thumb.alt = productMeta.name || "Product";

      const sellerText = document.createElement("div");
      sellerText.className = "seller-text";

      const sellerName = document.createElement("div");
      sellerName.className = "seller-name";
      sellerName.textContent = s.sellerName || `Seller ${s.sellerId}`;

      // Use parseStockValue helper to normalise stock display & state
      const stockData = parseStockValue(s.stock);
      const sellerStock = document.createElement("div");
      sellerStock.className = "seller-stock";
      sellerStock.textContent = stockData.label;

      sellerText.appendChild(sellerName);
      sellerText.appendChild(sellerStock);

      sellerInfo.appendChild(thumb);
      sellerInfo.appendChild(sellerText);

      // Right group: seller-actions
      const sellerActions = document.createElement("div");
      sellerActions.className = "seller-actions";

      const priceSpan = document.createElement("div");
      priceSpan.className = "seller-price";
      priceSpan.textContent = (typeof s.price !== "undefined" && !Number.isNaN(Number(s.price)))
        ? `₹${Number(s.price).toFixed(2)}`
        : (s.price || "Check price");

      const addBtn = document.createElement("button");
      addBtn.className = "modal-add-btn";
      addBtn.textContent = stockData.isOutOfStock ? "Out of Stock" : "Add to Cart";

      // disable when out of stock
      if (stockData.isOutOfStock) {
        addBtn.disabled = true;
        addBtn.style.opacity = "0.7";
        addBtn.style.cursor = "not-allowed";
      } else {
        addBtn.disabled = false;
        addBtn.style.cursor = "pointer";
      }

      // click handler: add to cart with seller info (no-op if disabled)
      addBtn.addEventListener("click", () => {
        if (stockData.isOutOfStock) return;

        // compute numeric stock if provided, else null
        const sellerStock = (typeof s.stock !== 'undefined' && s.stock !== null && !Number.isNaN(Number(s.stock))) ? Number(s.stock) : null;

        // prepare item
        const itemToAdd = {
          productId: normalizeProductId(productMeta.productId),
          name: productMeta.name,
          price: Number(s.price) || 0,
          image: productMeta.image,
          sellerId: s.sellerId,
          sellerName: s.sellerName || (s.sellerId ? `Seller ${s.sellerId}` : "Seller")
        };

        // Use the stock-aware add helper (it will cap quantity if needed)
        addToCartFromModal(Object.assign({}, itemToAdd, { maxStock: sellerStock }));

        closeModal();
      });

      sellerActions.appendChild(priceSpan);
      sellerActions.appendChild(addBtn);

      li.appendChild(sellerInfo);
      li.appendChild(sellerActions);

      sellerList.appendChild(li);
    });
  }

    // Add to cart (with seller info) — stock-aware
    function addToCartFromModal({ productId, name, price, image, sellerId, sellerName, maxStock = null }) {
      // ensure stored id is canonical
      productId = normalizeProductId(productId);
      // Always reload latest cart from storage
      let cart = JSON.parse(localStorage.getItem("cart") || "[]");

      const existing = cart.find(item =>
        String(item.productId) === String(productId) &&
        String(item.sellerId) === String(sellerId)
      );

      // compute current quantity after add attempt
      const currentQty = existing ? Number(existing.quantity || 0) : 0;
      const desiredQty = currentQty + 1;

      if (maxStock !== null && !Number.isNaN(Number(maxStock))) {
        const max = Number(maxStock);
        if (desiredQty > max) {
          // cap to max and show friendly toast
          if (existing) {
            existing.quantity = max;
          } else {
            cart.push({
              productId: String(productId),
              name,
              price: Number(price),
              image,
              quantity: max,
              sellerId: String(sellerId),
              sellerName
            });
          }
          localStorage.setItem("cart", JSON.stringify(cart));
          updateCartCount();
          showStockToast(`${name} — only ${max} available.`, { duration: 2200 });
          return;
        }
      }

      // safe to add one more
      if (existing) {
        existing.quantity = Number(existing.quantity || 0) + 1;
      } else {
        cart.push({
          productId: String(productId),
          name,
          price: Number(price),
          image,
          quantity: 1,
          sellerId: String(sellerId),
          sellerName
        });
      }

      localStorage.setItem("cart", JSON.stringify(cart));
      updateCartCount();

      message.textContent = `${name} added to cart (from ${sellerName})`;
      message.style.display = "block";
      setTimeout(() => message.style.display = "none", 1900);
    }

    // debug helpers that operate on storage (always current)
    window.__KashCart = {
      getCart: () => {
        try { return JSON.parse(localStorage.getItem("cart") || "[]"); } catch { return []; }
      },
      clearCart: () => { cart = []; localStorage.removeItem("cart"); updateCartCount(); }
    };

    // === Backwards-compatible helper: __KashCartAdd(item) ===
    // Adds a single unit of `item` to cart, but respects optional item.maxStock if provided.
    // Usage: window.__KashCartAdd({ productId, sellerId, name, price, image, maxStock })
    window.__KashCartAdd = function (item) {
      try {
        if (!item) return;

        // reuse existing normalizeProductId helper
        const pid = (typeof normalizeProductId === 'function') ? normalizeProductId(item.productId) : String(item.productId || '');
        const sellerId = String(item.sellerId || '');
        const name = item.name || item.productName || 'Product';
        const price = Number(item.price || 0);
        const image = item.image || item.productImage || '/images/placeholder.png';

        // reload cart
        let cur = JSON.parse(localStorage.getItem("cart") || "[]");

        // find existing entry (same product + seller)
        const existing = cur.find(p => String(p.productId) === String(pid) && String(p.sellerId) === String(sellerId));

        // determine maxStock if provided
        const maxStock = (typeof item.maxStock !== 'undefined' && item.maxStock !== null && !Number.isNaN(Number(item.maxStock)))
          ? Number(item.maxStock)
          : null;

        const currentQty = existing ? Number(existing.quantity || 0) : 0;
        const desiredQty = currentQty + 1;

        if (maxStock !== null) {
          if (desiredQty > maxStock) {
            // cap to maxStock (if existing then set to maxStock, else push with maxStock)
            if (existing) {
              existing.quantity = maxStock;
            } else {
              cur.push({
                productId: pid,
                name,
                price,
                image,
                quantity: maxStock,
                sellerId,
                sellerName: item.sellerName || ''
              });
            }
            localStorage.setItem("cart", JSON.stringify(cur));
            updateCartCount();
            // friendly message using the same UI element 'message' you defined earlier
            showStockToast(`${name} — only ${maxStock} available.`, { duration: 2200 });
            return;
          }
        }

        // safe to add one more unit
        if (existing) {
          existing.quantity = Number(existing.quantity || 0) + 1;
        } else {
          cur.push({
            productId: pid,
            name,
            price,
            image,
            quantity: 1,
            sellerId,
            sellerName: item.sellerName || ''
          });
        }

        localStorage.setItem("cart", JSON.stringify(cur));
        updateCartCount();

        if (typeof message !== 'undefined' && message) {
          message.textContent = `${name} added to cart`;
          message.style.display = "block";
          setTimeout(() => message.style.display = "none", 1900);
        }
      } catch (err) {
        console.error('window.__KashCartAdd error', err, item);
      }
    };
});

 