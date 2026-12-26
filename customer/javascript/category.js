// customer/javascript/category.js
// Loads products for the current category from backend and renders product cards

(function () {
  const API_BASE = (window.__API_BASE__ && String(window.__API_BASE__).trim()) || 'http://127.0.0.1:5001';

  // Figure out category name from the current page URL
    function getCategoryFromPath() {
    // Get last part of path (filename) without extension
    const p = window.location.pathname || '';
    const parts = p.split('/').filter(Boolean);
    const last = parts[parts.length - 1] || '';
    let name = last.split('.')[0] || last; // e.g. "dairy" or "Fruits & Vegetables"

    // If CategoryUtils is loaded (you added Scripts/CategoryUtils.js), prefer toSlug to map human labels
    try {
      if (window.CategoryUtils && typeof window.CategoryUtils.toSlug === 'function') {
        const candidate = window.CategoryUtils.toSlug(name);
        if (candidate) return String(candidate).toLowerCase();
      }
    } catch (e) {
      // ignore and fallback
    }

    // fallback: simple slugify of the filename
    return String(name).toLowerCase().trim().replace(/&/g, 'and').replace(/\s+/g, '').replace(/[^\w-]/g, '');
  }
  window.getCategoryFromPath = getCategoryFromPath; // expose for debugging

  // Create a product card element (replace existing createCard)
  function createCard(product) {
    const card = document.createElement('div');
    card.className = 'category dairy-item product-card';

    // --- canonical id assignment---
    // Determine a canonical id for this product in a robust way.
    // Preference order: p-... (canonical), _id, productId, numeric -> map to canonical p-id if available,
    // fallback to category-id so dataset is never blank.
    let canonicalId = '';

    if (product == null) product = {};

    // 🔒 STRICT ID LOCK (force p- format ONLY from backend data)
    const raw = String(product.id ?? '').trim();
    const match = raw.match(/(\d+)/);
    if (match) {
      canonicalId = `p-${match[1]}`;
    }

    // final fallback (never allow empty id)
    if (!canonicalId) {
      canonicalId = `p-${Date.now()}`;
    }

    // assign dataset with canonical id and sellers
    card.dataset.productId = String(canonicalId);
    card.dataset.sellers = JSON.stringify(product.sellers || []);

    const img = document.createElement('img');
    img.src = product.image || '/images/placeholder.jpg';
    img.alt = product.name || 'Product image';

    const nameP = document.createElement('p');
    nameP.className = 'product-name';
    nameP.textContent = product.name || '';

    const descP = document.createElement('p');
    descP.className = 'product-description';
    descP.textContent = product.description || '';


    const btn = document.createElement('button');
    btn.className = 'add-to-cart';
    btn.type = 'button';
    btn.textContent = 'View Sellers';

    // show inactive badge / disable action if product.status === 'inactive'
    const prodStatus = String(product.status || '').trim().toLowerCase();
    if (prodStatus === 'inactive') {
      // small inactive badge
      const badge = document.createElement('div');
      badge.className = 'product-badge inactive';
      badge.textContent = 'Unavailable';
      badge.style.cssText = 'font-size:12px;color:#6b7280;margin-top:6px;';
      // insert badge below name/price (append where appropriate)
      card.appendChild(badge);

      // disable button so user can't "view sellers" or add to cart
      btn.disabled = true;
      btn.textContent = 'Unavailable';
      btn.classList.add('disabled');
    }

    card.appendChild(img);
    card.appendChild(nameP);
    card.appendChild(descP);
    card.appendChild(btn);

    return card;
  }

  // Render products into the container
  function renderProducts(container, products) {
    // remove old cards and spinner, but keep heading
    const oldItems = container.querySelectorAll('.dairy-item, .spinner, .product-card');
    oldItems.forEach(item => item.remove());

    if (!products || !products.length) {
      const msg = document.createElement('p');
      msg.className = 'no-products';
      msg.textContent = 'No products found in this category.';
      container.appendChild(msg);
      return;
    }

    products.forEach((p, index) => {
      const card = createCard(p);
      container.appendChild(card);

      setTimeout(() => {
        card.classList.add("visible");
      }, index * 150);
    });
  }

  // On page load
  document.addEventListener('DOMContentLoaded', () => {
    const category = getCategoryFromPath(); // e.g. dairy, babycare, etc.

    let container = document.querySelector('.categories');
    if (!container) {
      console.warn('Category container not found.');
      return;
    }

    // spinner
    const spinner = document.createElement('div');
    spinner.className = 'spinner';
    container.appendChild(spinner);

  // fetch products for that category
  // encode so names with spaces or & don't break the URL
  fetch(`${API_BASE}/products/category/${encodeURIComponent(category)}`)
    .then(res => {
      if (!res.ok) {
        const err = new Error(`HTTP_${res.status}`);
        err.status = res.status;
        throw err;
      }
      return res.json();
    })
    .then(data => {
      // Support both shapes: array (old) or object with items (new)
      let items = Array.isArray(data) ? data : (data.items || []);

      // Hide inactive products on the category page
      items = items.filter(p => String(p.status || '').trim().toLowerCase() !== 'inactive');

      // expose UI-loaded products
      window.products = Array.isArray(items) ? items.slice() : [];

      // render
      renderProducts(container, items, category);
    })
    .catch(err => {
      console.error("Failed to load:", err);
      container.querySelectorAll('.spinner').forEach(s => s.remove());

      let msg;
      if (navigator && navigator.onLine === false) {
        msg = "You appear to be offline. Please check your internet connection.";
      } else if (typeof err?.status === "number") {
        if (err.status >= 500) {
          msg = `Our server is having an issue (error ${err.status}). Please try again in a moment.`;
        } else if (err.status === 404) {
          msg = "This category could not be found. Please go back or try another.";
        } else {
          msg = `Request failed (error ${err.status}). Please try again.`;
        }
      } else {
        // network/CORS/server down
        msg = "Can't reach the KashCart server right now. It may be down. Please try again shortly.";
      }

      const box = document.createElement("div");
      box.className = "error-box";
      box.innerHTML = `
        <div class="error-title">Couldn't load products</div>
        <div class="error-text">${msg}</div>
        <button class="error-retry" type="button">Retry</button>
      `;

      // Create overlay (dim background)
      const overlay = document.createElement("div");
      overlay.className = "error-overlay";

      // Append overlay first, then error box
      document.body.appendChild(overlay);
      document.body.appendChild(box);

      // When "Retry" clicked, remove overlay + reload
      box.querySelector(".error-retry")?.addEventListener("click", () => {
        overlay.remove();
        box.remove();
        window.location.reload();
      });
    }); // ← closes .catch(...)
  });   // ← closes document.addEventListener('DOMContentLoaded', ...)
})();    // ← closes the outer IIFE