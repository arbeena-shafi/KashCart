// sellerSearch.js
// Enhances index.html without modifying the existing index.js
// - Implements the top search (filters visible product lists)
// - Opens the seller modal (smaller width) when any "View sellers" button is clicked
// - Ensures seller modal stacks above other modals (z-index handling)
// - Populates a small seller list for the clicked product
// Safe: checks DOM elements and won't conflict with existing index.js

document.addEventListener("DOMContentLoaded", function () {
  // Helpers
  const safeGet = (sel) => document.querySelector(sel);
  const safeGetAll = (sel) => Array.from(document.querySelectorAll(sel));

  // ----- 1) Search bar functionality -----
  const searchInput = safeGet("nav.navbar .search input");
  const searchButton = safeGet("nav.navbar .search button");

  // searches for the query inside product titles and descriptions on the page and in bestseller modal
  function performSearch(query) {
    query = String(query || "").trim().toLowerCase();
    // targets: all elements that use .b-item-title and .b-item-desc
    const items = safeGetAll(".bestseller-item");

    if (!items.length) return;

    let anyVisible = false;
    items.forEach((item) => {
      const titleEl = item.querySelector(".b-item-title");
      const descEl = item.querySelector(".b-item-desc");
      const title = titleEl ? titleEl.textContent.trim().toLowerCase() : "";
      const desc = descEl ? descEl.textContent.trim().toLowerCase() : "";
      const match = !query || title.includes(query) || desc.includes(query);

      if (match) {
        item.style.display = ""; // show
        anyVisible = true;
      } else {
        item.style.display = "none"; // hide
      }
    });

    // If the search was performed while user is viewing the Bestseller modal, keep it open and scroll to first match
    const bestsellerModal = safeGet("#bestsellerModal");
    if (bestsellerModal && bestsellerModal.style.display === "flex") {
      // find first visible inside modal and scroll to it
      const first = bestsellerModal.querySelector(".bestseller-item:not([style*='display: none'])");
      if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    // visual feedback when nothing found (small temporary message inside nav)
    showSearchFeedback(anyVisible, query);
  }

  let feedbackTimer = null;
  function showSearchFeedback(anyVisible, query) {
    // remove existing feedback if present
    let fb = safeGet("#searchFeedback");
    if (!fb) {
      fb = document.createElement("div");
      fb.id = "searchFeedback";
      fb.style.position = "absolute";
      fb.style.top = "110px";
      fb.style.right = "24px";
      fb.style.padding = "8px 12px";
      fb.style.borderRadius = "8px";
      fb.style.boxShadow = "0 6px 18px rgba(0,0,0,0.12)";
      fb.style.fontSize = "13px";
      fb.style.zIndex = 9999;
      document.body.appendChild(fb);
    }

    if (!query) {
      fb.style.display = "none";
      return;
    }

    if (anyVisible) {
      fb.textContent = `Showing results for "${query}"`;
      fb.style.background = "#e9f7ef";
      fb.style.color = "#0a3d06";
    } else {
      fb.textContent = `No results for "${query}"`;
      fb.style.background = "#fff4f4";
      fb.style.color = "#5a0303";
    }
    fb.style.display = "block";

    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      if (fb) fb.style.display = "none";
    }, 2400);
  }

  if (searchInput) {
    // search on Enter key
    searchInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        performSearch(searchInput.value);
      }
    });
  }
  if (searchButton) {
    searchButton.addEventListener("click", function (e) {
      e.preventDefault();
      performSearch(searchInput ? searchInput.value : "");
    });
  }

  // ----- 2) Seller modal behavior & stacking -----
  const sellerModal = safeGet("#sellerModal");
  const sellerModalContent = sellerModal ? sellerModal.querySelector(".seller-modal-content") : null;
  const sellerListEl = safeGet("#sellerList");
  const closeSellerBtn = safeGet("#closeSellerModal");
  const sellerDoneBtn = safeGet("#sellerModalDone");

  // Make seller modal visually smaller (width) and ensure it's above other modals
  if (sellerModalContent) {
    // apply styles only if not already applied inline
    sellerModalContent.style.maxWidth = sellerModalContent.style.maxWidth || "520px";
    sellerModalContent.style.width = sellerModalContent.style.width || "520px";
    sellerModalContent.style.boxSizing = "border-box";
  }
  if (sellerModal) {
    // set base z-index higher than default .modal (which is 1500 in your CSS)
    sellerModal.style.zIndex = 1605; // ensure it stacks above bestsellerModal (1500)
  }

  // sample sellers mapping (replace/load from real API later)
  // keys should match the product titles used in .b-item-title (case-insensitive match)
  const sampleSellers = {
    "apples": [
      { name: "Green Farms", price: "120/kg", rating: "4.5" },
      { name: "Nature's Basket", price: "140/kg", rating: "4.3" },
    ],
    "fresh bread": [
      { name: "Bakery Delight", price: "80/loaf", rating: "4.6" },
      { name: "Daily Bakes", price: "75/loaf", rating: "4.2" },
    ],
    "milk": [
      { name: "Local Dairy", price: "80/L", rating: "4.7" },
      { name: "Farm Fresh", price: "85/L", rating: "4.4" },
    ],
    "potatoes": [
      { name: "Veggie Hub", price: "40/kg", rating: "4.1" },
      { name: "Green Farms", price: "45/kg", rating: "4.0" },
    ],
    // fallback
    "_default": [
      { name: "Nearby Grocery", price: "Check price", rating: "—" }
    ]
  };

  // helper to normalize product key
  function keyFromTitle(title) {
    return String(title || "").trim().toLowerCase();
  }

  /// render sellers into sellerListEl
  // accepts: productTitle (string), productId (string|undefined), productImgSrc (string)
  function renderSellerListFor(productTitle, productId, productImgSrc) {
    if (!sellerListEl) return;
    sellerListEl.innerHTML = ""; // clear

    // title header
    const header = document.createElement("li");
    header.style.listStyle = "none";
    header.style.padding = "8px 0 6px 0";
    header.innerHTML = `<strong style="font-size:16px;">Sellers for "${escapeHtml(productTitle)}"</strong>`;
    sellerListEl.appendChild(header);

    // helper to render sellers
    function renderSellersArray(sellers, productImgSrc) {
      if (!Array.isArray(sellers) || sellers.length === 0) {
        const li = document.createElement("li");
        li.style.padding = "10px 8px";
        li.textContent = "No sellers found for this product.";
        sellerListEl.appendChild(li);
        return;
      }

      sellers.forEach((s) => {
        const priceNum = Number(s.price);
        const priceText = Number.isFinite(priceNum)
          ? `₹${priceNum.toFixed(2)}`
          : (s.price || "Check price");

        const li = document.createElement("li");
        li.className = "seller-row";
        li.style.padding = "10px 8px";
        li.style.borderBottom = "1px solid #eee";
        li.style.display = "flex";
        li.style.justifyContent = "space-between";
        li.style.alignItems = "center";

        // normalize stock -> treat numbers, numeric-strings, true/false consistently
        const rawStock = s.stock;
        const stockNum = (rawStock === undefined || rawStock === null) ? null : Number(rawStock);
        const hasNumericStock = Number.isFinite(stockNum);

        // Determine out-of-stock
        const isOutOfStock = hasNumericStock ? (stockNum === 0) : false;

        // Friendly stock label
        const stockLabel = hasNumericStock
          ? (stockNum === 0 ? "Out of stock" : `${stockNum} available`)
          : (rawStock ? String(rawStock) : "Available");

        li.innerHTML = `
          <div style="display:flex;align-items:center;gap:10px;">
            <img src="${escapeHtml(productImgSrc || '/images/placeholder.jpg')}" alt="" 
                style="width:44px;height:44px;object-fit:cover;border-radius:8px;border:1px solid #eee;">
            <div>
              <div style="font-weight:600;">${escapeHtml(s.sellerName || s.name)}</div>
              <div style="font-size:12px;color:#666;">
                ${escapeHtml(stockLabel)}
              </div>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:10px; justify-content:flex-end;">
            <div style="font-weight:700;color:#1b7f1b;">${escapeHtml(priceText)}</div>
            <button class="btn-add-to-cart" 
              data-seller="${escapeHtml(s.sellerId || s.sellerName || s.name)}"
              ${isOutOfStock ? "disabled" : ""}
              style="padding:4px 10px;border-radius:6px;border:1px solid #333;
                    background:${isOutOfStock ? '#ccc' : '#fff'};
                    color:${isOutOfStock ? '#666' : '#111'};
                    cursor:${isOutOfStock ? 'not-allowed' : 'pointer'};">
              ${isOutOfStock ? "Out of Stock" : "Add To Cart"}
            </button>
          </div>
        `;
        sellerListEl.appendChild(li);

        const addBtn = li.querySelector(".btn-add-to-cart");
        if (addBtn) {
          addBtn.addEventListener("click", function (e) {
            e.preventDefault();
            const stockNum = (typeof s.stock !== 'undefined' && s.stock !== null && !Number.isNaN(Number(s.stock)))
              ? Number(s.stock)
              : null;

            const itemToAdd = {
              productId: productId || String(productTitle).trim(),
              name: String(productTitle).trim(),
              price: Number.isFinite(priceNum) ? priceNum : 0,
              image: productImgSrc || s.image || "/images/placeholder.jpg",
              sellerId: String(s.sellerId || s.sellerName || s.name || "").trim(),
              sellerName: String(s.sellerName || s.name || "").trim(),
              maxStock: stockNum
            };
            if (window && typeof window.__KashCartAdd === "function") {
              try {
                window.__KashCartAdd(itemToAdd);
              } catch (err) {
                console.warn("Error calling __KashCartAdd:", err);
                if (typeof showToast === "function") showToast("Couldn't add to cart. Try again.");
              }
            } else {
              console.warn("__KashCartAdd not available");
              if (typeof showToast === "function") showToast("Cart unavailable. Please try again.");
            }
          });
        }
      });
    }

    // If we have productId, fetch sellers from backend
    if (productId) {
      // Detect if this product is from bestsellers (IDs like "dairy-1", "fruits-34", etc.)
      const isBestseller = !!document.querySelector(`#bestsellerModal [data-product-id="${CSS.escape(productId)}"]`);
      const url = isBestseller
        ? `http://localhost:5001/products/bestsellers/${encodeURIComponent(productId)}/sellers`
        : `http://localhost:5001/products/${encodeURIComponent(productId)}/sellers`;

      fetch(url, { credentials: "include" })
        .then((res) => {
          if (!res.ok) throw new Error("Failed to fetch sellers");
          return res.json();
        })
        .then((sellersFromBackend) => {
          renderSellersArray(sellersFromBackend, productImgSrc);
        })
        .catch((err) => {
          console.warn("Failed to load sellers from backend, using sample:", err);
          const key = keyFromTitle(productTitle);
          renderSellersArray(sampleSellers[key] || sampleSellers["_default"], productImgSrc);
        });
    } else {
      const key = keyFromTitle(productTitle);
      renderSellersArray(sampleSellers[key] || sampleSellers["_default"], productImgSrc);
    }
  }

  // attach click handlers to all "View sellers" buttons (on page & in modal)
  function attachViewSellerHandlers() {
    const viewBtns = safeGetAll(".btn-view-sellers");
    viewBtns.forEach((btn) => {
      if (btn.__sellerHandlerAttached) return; // idempotent
      btn.__sellerHandlerAttached = true;

      btn.addEventListener("click", function (e) {
        e.preventDefault();
        // find the closest .bestseller-item ancestor and get its title
        const item = btn.closest(".bestseller-item");
        if (!item) return;

        const titleEl = item.querySelector(".b-item-title");
        const productTitle = titleEl ? titleEl.textContent.trim() : "Product";

        // try to read an explicit productId from the item (fallback to undefined)
        const productId = item.dataset && item.dataset.productId ? String(item.dataset.productId).trim() : undefined;

        // NEW: read product image from the clicked item (works for your bestseller <li>)
        const imgEl = item.querySelector("img");
        const productImgSrc = imgEl ? (imgEl.currentSrc || imgEl.src) : "/images/placeholder.jpg";

        // open seller modal, pass productId AND productImgSrc
        openSellerModal(productTitle, productId, productImgSrc);
      });
    });
  }

  // open seller modal (ensures it stacks above other modals)
  function openSellerModal(productTitle, productId, productImgSrc) {
    if (!sellerModal) return;

    // If another modal is open (like bestsellerModal) don't hide it; we simply overlay the sellerModal above
    // but we lock page scroll to avoid background scroll
    sellerModal.style.display = "flex";
    sellerModal.style.zIndex = 1605; // ensure on top
    document.body.style.overflow = "hidden";

    // populate sellers
    renderSellerListFor(productTitle, productId, productImgSrc);

    // focus: first contact button or close
    setTimeout(() => {
      const firstContact = sellerModal.querySelector(".btn-add-to-cart");
      if (firstContact) firstContact.focus();
      else if (closeSellerBtn) closeSellerBtn.focus();
    }, 60);
  }

  // close seller modal
  function closeSellerModal() {
    if (!sellerModal) return;
    sellerModal.style.display = "none";

    // restore scroll if no other modal is visible
    const otherModal = safeGet("#bestsellerModal");
    const otherOpen = otherModal && otherModal.style.display === "flex";
    if (!otherOpen) document.body.style.overflow = "";
    else document.body.style.overflow = "hidden"; // keep locked if other modal is open
  }

  // overlay click to close (only when clicking outside modal-content)
  if (sellerModal) {
    sellerModal.addEventListener("mousedown", function (e) {
      if (e.target === sellerModal) closeSellerModal();
    });
  }

  // close buttons
  if (closeSellerBtn) closeSellerBtn.addEventListener("click", function (e) {
    e.preventDefault();
    closeSellerModal();
  });
  if (sellerDoneBtn) sellerDoneBtn.addEventListener("click", function (e) {
    e.preventDefault();
    closeSellerModal();
  });

  // ESC to close
  window.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && sellerModal && sellerModal.style.display === "flex") {
      closeSellerModal();
    }
  });

  // contact-seller click (demo action)
  document.body.addEventListener("click", function (e) {
    const btn = e.target.closest && e.target.closest(".btn-contact-seller");
    if (!btn) return;
    const sellerName = btn.getAttribute("data-seller") || "Seller";
    // For now show a small alert-style feedback and close modal — replace with actual behavior later
    showToast(`Requested contact with ${sellerName}.`);
    // Optionally close seller modal
    // closeSellerModal();
  });

  // small toast helper
  function showToast(msg) {
    let t = safeGet("#simpleToast");
    if (!t) {
      t = document.createElement("div");
      t.id = "simpleToast";
      t.style.position = "fixed";
      t.style.bottom = "22px";
      t.style.left = "50%";
      t.style.transform = "translateX(-50%)";
      t.style.padding = "10px 16px";
      t.style.borderRadius = "8px";
      t.style.boxShadow = "0 8px 24px rgba(0,0,0,0.12)";
      t.style.zIndex = 99999;
      t.style.fontSize = "14px";
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.background = "#0f1724";
    t.style.color = "#fff";
    t.style.display = "block";
    setTimeout(() => {
      if (t) t.style.display = "none";
    }, 1800);
  }

  // small escape-HTML to avoid minimal XSS in injected text
  function escapeHtml(s) {
    if (s === undefined || s === null) return "";
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  // initialize handlers
  attachViewSellerHandlers();

  // also watch for future dynamic additions (if you inject more items later)
  // a tiny mutation observer to auto-attach to newly added .btn-view-sellers
  try {
    const heroRight = safeGet(".hero-right") || document.body;
    const mo = new MutationObserver((mutList) => {
      attachViewSellerHandlers();
    });
    mo.observe(heroRight, { childList: true, subtree: true });
  } catch (err) {
    // ignore if observer not available
  }

  // If user clicks "View all bestselling items" (openBestsellerModal) the .btn-view-sellers inside the modal
  // will already be matched by attachViewSellerHandlers above because we watch the document on load.

  // Done — friendly note:
  // This file intentionally does NOT modify or remove any existing listeners in your other JS files.
});