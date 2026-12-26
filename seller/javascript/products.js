//seller/javascript/products.js
// ==== CATEGORY CANON + HELPERS (DROP-IN) ====

// --- AUTH (same pattern as dashboard) ---
import { requireUserOrRedirect, authFetch, getUser, clearUser } from "./auth-client.js";
requireUserOrRedirect("/seller/html/login.html");

// The exact labels you want to show in the UI
const CATEGORY_CANON = [
  "Baby Care",
  "Dairy, Milk and Eggs",
  "Snacks & Munchies",
  "Bakery & Biscuits",
  "Fruits & Vegetables",
  "Personal Care",
  "Cold Drinks & Juices",
  "Breakfast & Instant Food",
  "Atta, Rice & Dal",
  "Masala, Oil & More",
  "Sauces & Spreads",
  "Cleaning Essentials",
];

// Make a normalization key (case/space/punctuation tolerant, &→and)
function catKey(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Known aliases/slugs → canonical
const CATEGORY_ALIASES = [
  // Baby Care
  ["babycare", "Baby Care"],
  ["baby care", "Baby Care"],
  ["baby-care", "Baby Care"],
  ["baby", "Baby Care"],

  // Dairy, Milk and Eggs
  ["dairy", "Dairy, Milk and Eggs"],
  ["milk", "Dairy, Milk and Eggs"],
  ["eggs", "Dairy, Milk and Eggs"],
  ["dairy milk eggs", "Dairy, Milk and Eggs"],
  ["dairy, milk & eggs", "Dairy, Milk and Eggs"],
  ["dairy milk & eggs", "Dairy, Milk and Eggs"],
  ["dairy, milk and eggs", "Dairy, Milk and Eggs"],
  ["dairy-milk-eggs", "Dairy, Milk and Eggs"],
  ["dairy & eggs", "Dairy, Milk and Eggs"],

  // Snacks & Munchies
  ["snacks", "Snacks & Munchies"],
  ["munchies", "Snacks & Munchies"],
  ["snacks-munchies", "Snacks & Munchies"],
  ["snacks & munchies", "Snacks & Munchies"],
  ["chips", "Snacks & Munchies"],
  ["namkeen", "Snacks & Munchies"],

  // Bakery & Biscuits
  ["bakery", "Bakery & Biscuits"],
  ["biscuits", "Bakery & Biscuits"],
  ["cookies", "Bakery & Biscuits"],
  ["bakery-biscuits", "Bakery & Biscuits"],
  ["bakery & biscuits", "Bakery & Biscuits"],

  // Fruits & Vegetables
  ["fruits", "Fruits & Vegetables"],
  ["fruit", "Fruits & Vegetables"],
  ["vegetables", "Fruits & Vegetables"],
  ["veg", "Fruits & Vegetables"],
  ["veggies", "Fruits & Vegetables"],
  ["fruits-vegetables", "Fruits & Vegetables"],
  ["fruits & vegetables", "Fruits & Vegetables"],
  ["fruits & veg", "Fruits & Vegetables"],
  ["produce", "Fruits & Vegetables"],

  // Personal Care
  ["personal", "Personal Care"],
  ["personal-care", "Personal Care"],
  ["hygiene", "Personal Care"],
  ["grooming", "Personal Care"],

  // Cold Drinks & Juices
  ["cold drinks", "Cold Drinks & Juices"],
  ["cold-drinks", "Cold Drinks & Juices"],
  ["juices", "Cold Drinks & Juices"],
  ["juice", "Cold Drinks & Juices"],
  ["beverages", "Cold Drinks & Juices"],
  ["soft drinks", "Cold Drinks & Juices"],
  ["cold-drinks-juices", "Cold Drinks & Juices"],
  ["cold drinks & juices", "Cold Drinks & Juices"],

  // Breakfast & Instant Food
  ["breakfast", "Breakfast & Instant Food"],
  ["instant", "Breakfast & Instant Food"],
  ["instant food", "Breakfast & Instant Food"],
  ["noodles", "Breakfast & Instant Food"],
  ["cereal", "Breakfast & Instant Food"],
  ["oats", "Breakfast & Instant Food"],

  // Atta, Rice & Dal
  ["atta", "Atta, Rice & Dal"],
  ["rice", "Atta, Rice & Dal"],
  ["dal", "Atta, Rice & Dal"],
  ["pulses", "Atta, Rice & Dal"],
  ["grains", "Atta, Rice & Dal"],
  ["flour", "Atta, Rice & Dal"],
  ["atta-rice-dal", "Atta, Rice & Dal"],
  ["atta, rice & dal", "Atta, Rice & Dal"],

  // Masala, Oil & More
  ["masala", "Masala, Oil & More"],
  ["spice", "Masala, Oil & More"],
  ["spices", "Masala, Oil & More"],
  ["oil", "Masala, Oil & More"],
  ["oils", "Masala, Oil & More"],
  ["ghee", "Masala, Oil & More"],
  ["masala-oil", "Masala, Oil & More"],
  ["masala, oil & more", "Masala, Oil & More"],

  // Sauces & Spreads
  ["sauces", "Sauces & Spreads"],
  ["spreads", "Sauces & Spreads"],
  ["sauce-spreads", "Sauces & Spreads"],
  ["ketchup", "Sauces & Spreads"],
  ["mayonnaise", "Sauces & Spreads"],
  ["mayo", "Sauces & Spreads"],
  ["jam", "Sauces & Spreads"],
  ["sauce", "Sauces & Spreads"],
  ["spread", "Sauces & Spreads"],

  // Cleaning Essentials
  ["cleaning", "Cleaning Essentials"],
  ["cleaners", "Cleaning Essentials"],
  ["detergents", "Cleaning Essentials"],
  ["household", "Cleaning Essentials"],
  ["cleaning-essentials", "Cleaning Essentials"],
  ["essentials", "Cleaning Essentials"],
];

const CANON_BY_KEY = (() => {
  const map = new Map();
  // seed with canonical labels
  for (const label of CATEGORY_CANON) map.set(catKey(label), label);
  // add aliases
  for (const [from, to] of CATEGORY_ALIASES) map.set(catKey(from), to);
  return map;
})();

// Convert anything from API/local to a canonical UI label (or keep original if truly unknown)
function toCanonicalCategory(raw) {
  const k = catKey(raw);
  return CANON_BY_KEY.get(k) || raw || "";
}

function setValueSafe(input, value) {
  if (!input) return;
  input.value = (value === undefined || value === null) ? "" : value;
}

/**
 * ensureCategoryOption(selectEl, categoryFromAPI)
 * - Canonicalize the incoming category.
 * - If an option with the same key exists, use it.
 * - Else, if that canonical label exists in CATEGORY_CANON, add it once.
 * - Else (unknown/off-catalog), add the raw label once (but never duplicate keys).
 */
function ensureCategoryOption(selectEl, category) {
  if (!selectEl) return "";

  const canonical = toCanonicalCategory(category);
  const wantKey = catKey(canonical);

  // 1) Try to find existing option by normalized key on value/text
  const opts = Array.from(selectEl.options);
  let found =
    opts.find(o => catKey(o.value || o.textContent) === wantKey) ||
    opts.find(o => catKey(o.textContent || o.value) === wantKey);

  if (found) return found.value || found.textContent;

  // 2) Not found — should we add a canonical or the raw?
  // If the canonical is one of our known labels, add that; else add exactly the raw label.
  const toAdd = CATEGORY_CANON.includes(canonical) ? canonical : (category || canonical);

  // Before adding, if any *other* option has the same key, use it instead (safety)
  found =
    opts.find(o => catKey(o.value || o.textContent) === catKey(toAdd)) ||
    opts.find(o => catKey(o.textContent || o.value) === catKey(toAdd));
  if (found) return found.value || found.textContent;

  const opt = document.createElement("option");
  opt.value = toAdd;
  opt.textContent = toAdd;
  opt.setAttribute("data-temp", "1");
  selectEl.appendChild(opt);

  return opt.value;
}

/** One-time cleanup: collapse duplicates by key and prefer canonical labels */
function dedupeCategoryOptions(selectEl) {
  if (!selectEl) return;

  const byKey = new Map();

  // First pass: remember the "best" option per key
  for (const o of Array.from(selectEl.options)) {
    const label = o.value || o.textContent;
    const k = catKey(label);

    // Prefer canonical label if available; otherwise keep the first encountered
    const canonical = CANON_BY_KEY.get(k);
    const isCanonicalMatch = canonical && catKey(canonical) === k;

    const existing = byKey.get(k);
    if (!existing) {
      byKey.set(k, { option: o, isCanonical: isCanonicalMatch });
    } else if (!existing.isCanonical && isCanonicalMatch) {
      byKey.set(k, { option: o, isCanonical: true });
    }
  }

  // Second pass: remove any option whose key duplicates the chosen one
  for (const o of Array.from(selectEl.options)) {
    const label = o.value || o.textContent;
    const k = catKey(label);
    const keep = byKey.get(k)?.option;
    if (keep !== o) o.remove();
  }

  // Optional: if the kept option is not using the canonical label but we have it, update text/value
  for (const o of Array.from(selectEl.options)) {
    const current = o.value || o.textContent;
    const k = catKey(current);
    const canonical = CANON_BY_KEY.get(k);
    if (canonical && current !== canonical) {
      o.value = canonical;
      o.textContent = canonical;
    }
    o.removeAttribute("data-temp");
  }
}

/** Fill the edit form (now with canonicalized categories) */
function fillProductForm(form, p, previewEl) {
  if (!form || !p) return;

  const $ = (sel) => form.querySelector(sel);
  const inName   = $("#pname");
  const inCat    = $("#pcat");
  const inUnit   = $("#punit");
  const inPrice  = $("#pprice");
  const inStock  = $("#pstock");
  const inStatus = $("#pstatus");
  const inDesc   = $("#pdesc");

  dedupeCategoryOptions(inCat);

  // Make sure the <select> has the canonical/known choice before selecting it
  const catValueToUse = ensureCategoryOption(inCat, p.category);

  setValueSafe(inName,   p.name);
  setValueSafe(inCat,    catValueToUse);
  setValueSafe(inUnit,   p.unit || "kg");
  setValueSafe(inPrice,  (p.price != null ? p.price : ""));
  setValueSafe(inStock,  (p.stock != null ? p.stock : ""));
  setValueSafe(inStatus, p.status || (Number(p.stock) === 0 ? "out" : "available"));
  setValueSafe(inDesc,   p.description);

  if (Number(p.stock) === 0 && inStatus) {
    inStatus.value = "out";
    inStatus.disabled = true;
  } else if (inStatus) {
    inStatus.disabled = false;
  }

  if (previewEl) {
    if (p.image) {
      previewEl.innerHTML = `<img src="${p.image}" alt="preview" style="width:64px;height:64px;object-fit:cover;border-radius:8px">`;
    } else {
      previewEl.textContent = "Preview";
    }
  }
}
// ==== END CATEGORY HELPERS ====

/* ---------- API wrapper: centralizes server vs localStorage ---------- */
/*
  How it works:
  - When window.USE_SERVER === true and window.API_BASE is set, wrapper will call server endpoints.
  - Otherwise it falls back to localStorage (your current behavior) to keep working immediately.
  - It also sends an Authorization header if a token is present (key: 'seller_token' by default).
  - For quick local testing with your requireRole middleware, it will add x-user-id or x-user-email
    headers if localStorage has 'mock_user_id' or 'mock_user_email' keys (you can set these).
*/

// Auto-open product modal when directed from dashboard
document.addEventListener('DOMContentLoaded', () => {
  try {
    const filterCat = document.querySelector('select[aria-label="Filter by category"]');
    const formCat   = document.querySelector('#pcat');
    dedupeCategoryOptions(filterCat);
    dedupeCategoryOptions(formCat);
    // --- A1: support "?openModal" or sessionStorage flag for Add Product
    const shouldOpen =
      sessionStorage.getItem('openProductsModal') === '1' ||
      new URLSearchParams(window.location.search).has('openModal');

    if (shouldOpen) {
      sessionStorage.removeItem('openProductsModal');
      if (typeof openAddProductModal === 'function') {
        openAddProductModal();
      } else {
        const btn = document.getElementById('addProductBtn')
          || document.getElementById('openProductModal')
          || document.querySelector('[data-open-product-modal]');
        if (btn) btn.click();
        else {
          const modal = document.getElementById('productModal') || document.querySelector('.product-modal');
          if (modal) { modal.classList.add('show'); modal.setAttribute('aria-hidden', 'false'); }
        }
      }
    }

    // --- A2: capture edit target from query or session and keep for later
    //if we click on manage button on low stock modal, this helper helps to open the respective product modal
    const qs = new URLSearchParams(location.search);
    const idFromQuery = qs.get('editId');
    let targetId = idFromQuery || '';
    if (!targetId) {
      try { targetId = sessionStorage.getItem('editProductId') || ''; } catch (e) {}
    }
    if (targetId) {
      try { sessionStorage.removeItem('editProductId'); } catch (e) {}
      // store for use after products render
      window.__pendingEditId = String(targetId);
      // if an opener is already available and products are ready, this will run immediately (no harm if not)
      if (typeof window.openEditModalById === 'function') {
        window.openEditModalById(window.__pendingEditId);
        // if products aren't ready yet, openEditModalById will safely no-op; we'll retry after initial load
      }
    }
  } catch (err) {
    console.warn('Products boot hooks failed', err);
  }
});


const API = (function () {
  const USE_SERVER = window.USE_SERVER === true || window.USE_SERVER === 'true';
  const API_BASE = window.API_BASE || ''; // e.g., 'http://localhost:5001'
  const TOKEN_KEY = 'seller_token';
  const MOCK_USER_ID_KEY = 'mock_user_id';
  const MOCK_USER_EMAIL_KEY = 'mock_user_email';

  function makeHeaders(isJson = true) {
    const headers = {};
    if (isJson) headers['Content-Type'] = 'application/json';

    // (optional) bearer token if you add real auth later
    const token = localStorage.getItem('seller_token');
    if (token) headers['Authorization'] = `Bearer ${token}`;

    // pull from kc_user (same as dashboard)
    try {
      const u = getUser();
      if (u?.id)   headers['x-user-id'] = String(u.id);
      if (u?.role) headers['x-user-role'] = String(u.role);
      if (u?.email) headers['x-user-email'] = String(u.email);
    } catch (_) {}

    return headers;
  }

  // helper: filter server list to current mock seller (dev only)
    function filterListForMockSeller(list) {
      try {
        // Prefer real logged-in user
        const u = (typeof getUser === "function" ? getUser() : null) || {};
        const userId = u?.id || localStorage.getItem('mock_user_id');

        if (!userId) return list; // no user -> don't filter

        return list.filter(p => {
          if (!Array.isArray(p.sellers)) return false;
          return p.sellers.some(s =>
            String(s.sellerId) === String(userId) ||
            String(s.sellerId) === ('s' + String(userId))
          );
        });
      } catch (e) {
        console.warn('filterListForMockSeller failed', e);
        return list;
      }
    }
  // expose globally so UI code can see it
  window.filterListForMockSeller = filterListForMockSeller;

  // Local storage helpers (fallback)
  const STORAGE_KEY = 'kashcart_products_v1';
  function loadProductsFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      return JSON.parse(raw);
    } catch (err) {
      console.error('Failed to parse local products', err);
      return [];
    }
  }
  function saveProductsToStorage(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  async function fetchProducts(params = {}) {
    if (USE_SERVER && API_BASE) {
      const qs = new URLSearchParams(params).toString();
      const url = `${API_BASE}/seller/products${qs ? ('?' + qs) : ''}`;
      const resp = await authFetch(url, { headers: makeHeaders(true) });
      if (!resp.ok) throw new Error(`Failed to fetch products: ${resp.status}`);
      return resp.json();
    } else {
      return loadProductsFromStorage();
    }
  }

  async function createProduct(payload) {
    if (USE_SERVER && API_BASE) {
      let options = { method: 'POST', headers: {}, body: null };
      if (payload instanceof FormData) {
        options.body = payload;
        options.headers = makeHeaders(false);
      } else {
        options.body = JSON.stringify(payload);
        options.headers = makeHeaders(true);
      }
      const resp = await authFetch(`${API_BASE}/seller/products`, options);
      if (!resp.ok) throw new Error(`Create product failed: ${resp.status}`);
      return resp.json();
    } else {
      const list = loadProductsFromStorage();
      const newProduct = Object.assign({}, payload);
      newProduct.id = newProduct.id || ('p-' + Date.now() + '-' + Math.floor(Math.random() * 1000));
      if (payload instanceof FormData) {
        const obj = {};
        for (const [k, v] of payload.entries()) {
          if (k === 'image' && v && typeof v !== 'string') obj.image = null;
          else obj[k] = v;
        }
        Object.assign(newProduct, obj);
      }
      list.unshift(newProduct);
      saveProductsToStorage(list);
      return newProduct;
    }
  }

  async function updateProduct(id, payload) {
    if (USE_SERVER && API_BASE) {
      let options = { method: 'PUT', headers: {}, body: null };
      if (payload instanceof FormData) {
        options.body = payload;
        options.headers = makeHeaders(false);
      } else {
        options.body = JSON.stringify(payload);
        options.headers = makeHeaders(true);
      }
      const resp = await authFetch(`${API_BASE}/seller/products/${encodeURIComponent(id)}`, options);
      if (!resp.ok) throw new Error(`Update product failed: ${resp.status}`);
      return resp.json();
    } else {
      const list = loadProductsFromStorage();
      const idx = list.findIndex(p => String(p.id) === String(id));
      if (idx === -1) throw new Error('Product not found for update (local)');
      let updates = payload;
      if (payload instanceof FormData) {
        updates = {};
        for (const [k, v] of payload.entries()) updates[k] = v;
      }
      list[idx] = Object.assign({}, list[idx], updates);
      saveProductsToStorage(list);
      return list[idx];
    }
  }

  async function deleteProduct(id) {
    if (USE_SERVER && API_BASE) {
      const resp = await authFetch(`${API_BASE}/seller/products/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: makeHeaders(true)
      });
      if (!resp.ok) throw new Error(`Delete product failed: ${resp.status}`);
      try { return await resp.json(); } catch(e) { return {}; }
    } else {
      let list = loadProductsFromStorage();
      list = list.filter(p => String(p.id) !== String(id));
      saveProductsToStorage(list);
      return {};
    }
  }

  return {
    fetchProducts,
    createProduct,
    updateProduct,
    deleteProduct,
    _useServer: () => USE_SERVER,
    _apiBase: () => API_BASE
  };
})();
window.API = API;

/* admin/javascript/products.js (single main IIFE — modal + products) */
(function () {
  // Elements (inside main script)
  const addBtn = document.getElementById('addBtn');
  const modal = document.getElementById('productModal');
  const cancelBtn = document.getElementById('cancelModal');
  const form = document.getElementById('productForm');
  const tbody = document.querySelector('table.products tbody');
  const searchInput =
    document.getElementById('productsSearch') ||
    document.querySelector('.card .controls .search input') ||
    document.querySelector('input[type="search"]');  const categoryFilter = document.querySelector('select[aria-label="Filter by category"]');
  const quickFilter = document.querySelector('select[aria-label="Quick filter"]');
  const fileInput = document.getElementById('pimage');
  const previewEl = document.querySelector('#productModal .image-uploader .preview');

  // Initialize similar product modal
  document.addEventListener('DOMContentLoaded', () => {
    initSimilarModal();
  });

  // ==== REAL-TIME PRODUCT NAME MATCH (NEW FEATURE) ====
  let nameCheckTimer = null;

  // Track dismissed suggestions so we don't annoy the user repeatedly
  const dismissedMatches = new Set(); // stores dismissed product names
  let lastShownMatchKey = null;       // prevent duplicate popup for same match
  let isModalOpen = false;            // prevent multiple triggers while open

  async function checkSimilarProduct(name) {
    if (!name || name.length < 2) return null;

    try {
      if (typeof API !== 'undefined' && API._useServer && API._useServer()) {
        const resp = await authFetch(`${API._apiBase()}/seller/products/search?name=${encodeURIComponent(name)}`);
        if (!resp.ok) return null;
        return await resp.json();
      } else {
        // local fallback
        const list = products || [];
        const lower = name.toLowerCase();
        return list.find(p => (p.name || '').toLowerCase().includes(lower));
      }
    } catch (e) {
      console.warn('Similarity check failed', e);
      return null;
    }
  }

  let similarModal = null;
  let similarMessage = null;
  let similarUseBtn = null;
  let similarCancelBtn = null;

  function initSimilarModal() {
    similarModal = document.getElementById('similarProductModal');
    similarMessage = document.getElementById('similarMessage');
    similarUseBtn = document.getElementById('similarUse');
    similarCancelBtn = document.getElementById('similarCancel');

    if (!similarModal) return;

    similarCancelBtn?.addEventListener('click', closeSimilarModal);
    similarModal?.addEventListener('click', (e) => {
      if (e.target === similarModal) closeSimilarModal();
    });
  }

  function openSimilarModal(match, onConfirm) {
    if (!similarModal) return;

    isModalOpen = true;
    lastShownMatchKey = (match.name || '').toLowerCase();

    similarMessage.textContent = `We found "${match.name}". Do you want to use its details?`;

    similarModal.style.display = 'flex';
    similarModal.setAttribute('aria-hidden', 'false');

    similarUseBtn.onclick = () => {
      closeSimilarModal();
      onConfirm();
    };
  }

  function closeSimilarModal() {
    if (!similarModal) return;
    similarModal.style.display = 'none';
    similarModal.setAttribute('aria-hidden', 'true');
    isModalOpen = false;
  }

  function handleNameInput(e) {
    const value = e.target.value.trim();
    const normalizedValue = value.toLowerCase();
    if (isModalOpen) return; // don't trigger again while modal is open
    if (dismissedMatches.has(normalizedValue)) return;

    clearTimeout(nameCheckTimer);
    nameCheckTimer = setTimeout(async () => {
      const match = await checkSimilarProduct(value);
      if (!match) return;

      const matchKey = (match.name || '').toLowerCase();

      // If already dismissed OR already shown once, skip
      if (dismissedMatches.has(matchKey) || lastShownMatchKey === matchKey) return;

      openSimilarModal(match, () => {
        // fill product info
        form.pname.value = match.name || '';
        const catValue = ensureCategoryOption(form.pcat, match.category);
        form.pcat.value = catValue;
        form.punit.value = match.unit || 'kg';
        form.pprice.value = match.price ?? '';
        form.pstock.value = match.stock ?? '';
        form.pdesc.value = match.description || '';
      });

      // If user cancels, remember this name so we don't show again
      similarCancelBtn.onclick = () => {
        const matchKey = (match.name || '').toLowerCase();
        dismissedMatches.add(matchKey);
        closeSimilarModal();
      };
    }, 400); // debounce
  }

  // attach listener safely
  if (form && form.pname) {
    form.pname.addEventListener('input', handleNameInput);
  }
  // ==== END REAL-TIME MATCH ====

  // Keys & sample data (local fallback)
  const STORAGE_KEY = 'kashcart_products_v1';
  const sampleProducts = [
    { id: 'p-1001', name: 'Tomato', description: 'Fresh red tomatoes', category: 'Fruits & Vegetables', unit: 'kg', price: 60, stock: 48, status: 'available', image: null },
    { id: 'p-1002', name: 'Paneer (200g)', description: 'Fresh cottage cheese', category: 'Dairy, Milk and Eggs', unit: 'pack', price: 120, stock: 0, status: 'out', image: null }
  ];

  function loadProducts() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sampleProducts));
        return sampleProducts.slice();
      }
      return JSON.parse(raw);
    } catch (err) {
      console.error('Failed to load products', err);
      return sampleProducts.slice();
    }
  }
  function saveProducts(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  let products = [];
  let modalTriggerButton = null;

  // Utility
  function uid() { return 'p-' + Date.now() + '-' + Math.floor(Math.random() * 1000); }
  function formatPrice(v) {
    if (v === '' || v === null || v === undefined) return '';
    const n = Number(v);
    if (Number.isNaN(n)) return v;
    return '₹ ' + (Number.isInteger(n) ? n : n.toFixed(2));
  }
  function createBadge(status) {
    if (status === 'available') return '<span class="badge available">Available</span>';
    if (status === 'out') return '<span class="badge out">Out of stock</span>';
    return '<span class="badge out">Out of stock</span>'; // fallback
  }

  // normalize product object so front-end uses `image`, `price`, `unit`, `stock`, `status`
  function normalizeProductForUI(p) {
    // ✅ use the real logged-in user; fall back to old mock keys
    const u = (typeof getUser === "function" ? getUser() : null) || {};
    const myId    = u?.id    || localStorage.getItem('mock_user_id')    || null;
    const myEmail = u?.email || localStorage.getItem('mock_user_email') || null;

    let sellerEntry = null;
    if (Array.isArray(p.sellers) && p.sellers.length > 0) {
      if (myId) {
        sellerEntry = p.sellers.find(s =>
          String(s.sellerId) === String(myId) ||
          String(s.sellerId) === ('s' + String(myId))
        );
      }
      if (!sellerEntry && myEmail) {
        sellerEntry = p.sellers.find(s =>
          String(s.sellerEmail) === String(myEmail) ||
          String(s.sellerName)  === String(myEmail)
        );
      }
      if (!sellerEntry) sellerEntry = p.sellers[0];
    }

    const img   = p.image || p.image_url || p.imageUrl || null;
    const unit  = p.unit || (sellerEntry && sellerEntry.unit) || 'kg';
    const price = (sellerEntry && (sellerEntry.price != null ? sellerEntry.price : undefined))
                  ?? (p.price != null ? p.price : null);
    const stock = (sellerEntry && (Number.isFinite(Number(sellerEntry.stock)) ? Number(sellerEntry.stock) : undefined))
                  ?? (Number.isFinite(Number(p.stock)) ? Number(p.stock) : 0);

    let status;
    if (stock > 0) status = 'available';
    else status = 'out';

    // make the category canonical for UI
    const category = toCanonicalCategory(p.category);

    return Object.assign({}, p, { image: img, unit, price, stock, status, category });
  }
  // expose for debug
  window.normalizeProductForUI = normalizeProductForUI;

  // Rendering
  function renderProducts(list = products) {
    if (!tbody) return;
    tbody.innerHTML = '';
    if (!Array.isArray(list) || list.length === 0) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td colspan="7" style="text-align:center;color:var(--muted);padding:18px">No products found.</td>`;
      tbody.appendChild(tr);
      return;
    }
    list.forEach(p => {
      const tr = document.createElement('tr');
      tr.setAttribute('data-id', p.id);
      tr.setAttribute('data-product-id', p.id); // allow both selectors to work

      const imgSrc = p.image || p.image_url || null;
      const imgHtml = imgSrc
        ? `<img src="${imgSrc}" alt="${escapeHtml(p.name)}" style="width:64px;height:64px;object-fit:cover;border-radius:8px"/>`
        : `<svg width="34" height="34" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" fill="#f3f4f6"></circle></svg>`;
      // build actions area conditionally based on seller ownership (UI-level)
      const u = (typeof getUser === "function" ? getUser() : null) || {};
      const myId    = u?.id    || localStorage.getItem('mock_user_id')    || null;
      const myEmail = u?.email || localStorage.getItem('mock_user_email') || null;

      let owned = false;
      if (Array.isArray(p.sellers)) {
        if (myId) {
          owned = p.sellers.some(s =>
            String(s.sellerId) === String(myId) ||
            String(s.sellerId) === ('s' + String(myId))
          );
        }
        if (!owned && myEmail) {
          owned = p.sellers.some(s =>
            String(s.sellerEmail) === String(myEmail) ||
            String(s.sellerName)  === String(myEmail)
          );
        }
      } else {
        // If the API doesn't provide sellers array, allow actions in seller UI
        owned = true;
      }

      // actions HTML: show buttons only if owned
      const actionsHtml = owned ? `
        <div class="actions">
          <button class="icon-btn edit-btn" data-action="edit" title="Edit" aria-label="Edit product ${escapeHtml(p.name)}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M3 21l3-1 11-11 1-3-3 1L4 20z" stroke="#0f172a" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <button class="icon-btn delete-btn" data-action="delete" title="Delete" aria-label="Delete product ${escapeHtml(p.name)}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M3 6h18" stroke="#ef4444" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 6v12a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V6" stroke="#ef4444" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
      ` : `<div class="actions" aria-hidden="true" style="opacity:0.5;pointer-events:none">—</div>`;

      // now set the row HTML (includes actionsHtml)
      tr.innerHTML = `
        <td>
          <div style="display:flex;gap:10px;align-items:center">
            <div class="thumb" aria-hidden="true">${imgHtml}</div>
            <div>
              <div class="product-name">${escapeHtml(p.name)}</div>
              <div style="font-size:12px;color:var(--muted)">${escapeHtml(p.description || '')}</div>
            </div>
          </div>
        </td>
        <td>${escapeHtml(toCanonicalCategory(p.category))}</td>
        <td>${escapeHtml(p.unit)}</td>
        <td>${formatPrice(p.price)}</td>
        <td style="text-align:center">${p.stock != null ? p.stock : '—'}</td>
        <td style="text-align:center">${createBadge(p.status)}</td>
        <td style="text-align:right">
          ${actionsHtml}
        </td>
      `;

      // attach listeners only if owned
      if (owned) {
        const editBtn = tr.querySelector('.edit-btn');
        if (editBtn) editBtn.addEventListener('click', () => openModal('edit', p.id));
        // do NOT attach click handler for delete here — delegated modal script will handle it.
        // ensure delete button remains in DOM with class "delete-btn" and row has data-id (already done)
      }

      tbody.appendChild(tr);
    });
  }

  function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }

  function applyFilters() {
    const q = (searchInput && searchInput.value || '').trim().toLowerCase();
    const cat = (categoryFilter && categoryFilter.value) || '';
    const quick = (quickFilter && quickFilter.value) || '';
    const filtered = products.filter(p => {
      const matchesQ = !q || (p.name && p.name.toLowerCase().includes(q)) || (p.description && p.description.toLowerCase().includes(q));
      const matchesCat = !cat || catKey(p.category) === catKey(cat);
      const matchesQuick = !quick || (quick === 'available' ? p.status === 'available' : quick === 'out' ? p.status === 'out' : true);
      return matchesQ && matchesCat && matchesQuick;
    });
    renderProducts(filtered);
  }

  // Modal logic (single source of truth)
  function openModal(mode = 'create', id = null) {
    if (!modal) return;
    modal.classList.add('show');
    modal.setAttribute('aria-hidden','false');
    if (!modalTriggerButton) modalTriggerButton = addBtn;
    if (mode === 'edit' && id) {
      const p = products.find(x => String(x.id) === String(id));
      if (!p) return;
      form.dataset.editId = String(id);
      // DO NOT reset the form in edit mode; just fill
      fillProductForm(form, p, previewEl);
    } else {
      delete form.dataset.editId;
      form.reset();
      if (form.pstatus) form.pstatus.disabled = false;
      if (previewEl) previewEl.textContent = 'Preview';
    }
    setTimeout(() => { const first = form && form.querySelector('#pname'); if (first) first.focus(); }, 10);
  }

  // Global helper so other pages (or boot code) can open the Edit modal by id
  window.openEditModalById = function (id) {
    // openModal reads from `products`, so only proceed if the product exists
    const pid = String(id || '');
    const exists = Array.isArray(products) && products.some(p => String(p.id) === pid);
    if (!exists) return false; // let initialLoad handle it later
    openModal('edit', pid);
    return true;
  };

  function closeModal() {
    if (!modal) return;
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden','true');
    if (modalTriggerButton && typeof modalTriggerButton.focus === 'function') modalTriggerButton.focus();
    modalTriggerButton = null;
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('File read error'));
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
  }

  // Form submit
  if (form) {
    form.addEventListener('submit', async function (evt) {
      evt.preventDefault();
      const name = form.pname.value.trim();
      const category = toCanonicalCategory(form.pcat.value);
      const unit = form.punit.value || 'kg';
      const price = form.pprice.value === '' ? null : Number(form.pprice.value);
      const stock = form.pstock.value === '' ? 0 : Number(form.pstock.value);
      let status = form.pstatus.value || 'available';
      if (stock === 0) status = "out";
      const description = form.pdesc.value.trim();

      const errors = [];
      if (!name) errors.push("Product name is required.");
      if (!category) errors.push("Please choose a category.");
      if (price === null || isNaN(price) || price < 0) errors.push("Price must be a number ≥ 0.");
      if (!Number.isInteger(stock) || stock < 0) errors.push("Stock must be a whole number ≥ 0.");
      if (errors.length > 0) { alert(errors.join("\n")); return; }

      let imageData = null;
      const file = fileInput && fileInput.files && fileInput.files[0];
      if (file) {
        const maxBytes = 1024 * 1024;
        if (file.size > maxBytes) {
          const proceed = confirm('Image is >1MB. Continue with this image?');
          if (!proceed) return;
        }
        try { imageData = await fileToDataUrl(file); } catch (err) { console.error(err); alert('Failed to read image file.'); }
      }

      const editingId = form.dataset.editId;
      let useFormData = !!file;
      let payload;
      if (useFormData) {
        payload = new FormData();
        payload.append('name', name);
        payload.append('category', category);
        payload.append('unit', unit);
        payload.append('price', price == null ? '' : String(price));
        payload.append('stock', String(stock));
        payload.append('status', status);
        payload.append('description', description);
        payload.append('image', file);
      } else {
        payload = { name, category, unit, price, stock, status, description, image_url: imageData || null };
      }

      try {
        if (editingId) {
          if (typeof API !== 'undefined' && API._useServer && API._useServer()) {
            const updated = await API.updateProduct(editingId, payload);
            const normalized = normalizeProductForUI(updated);
            const idx = products.findIndex(p => p.id === editingId);
            if (idx !== -1) products[idx] = normalized;
          } else {
            const idx = products.findIndex(p => p.id === editingId);
            if (idx === -1) { alert('Could not find product to update.'); return; }
            products[idx] = { ...products[idx], name, category, unit, price, stock, status, description, image: imageData !== null ? imageData : products[idx].image };
            saveProducts(products);
          }
        } else {
          if (typeof API !== 'undefined' && API._useServer && API._useServer()) {
            const created = await API.createProduct(payload);
            const normalized = normalizeProductForUI(created);
            products.unshift(normalized);
            saveProducts(products);
          } else {
            const newProduct = { id: uid(), name, category, unit, price, stock, status, description, image: imageData };
            products.unshift(newProduct);
            saveProducts(products);
          }
        }
        applyFilters();
        closeModal();
      } catch (err) {
        console.error('Error creating/updating product:', err);
        alert('Failed to save product. See console for details.');
      }
    });
  }

  // Image preview handler
  if (fileInput) {
    fileInput.addEventListener('change', async function () {
      const f = fileInput.files && fileInput.files[0];
      if (!f) { previewEl.textContent = 'Preview'; return; }
      try { const data = await fileToDataUrl(f); previewEl.innerHTML = `<img src="${data}" alt="preview" style="width:64px;height:64px;object-fit:cover;border-radius:8px">`; }
      catch (err) { console.error(err); previewEl.textContent = 'Preview'; }
    });
  }

  // stock/status interactions
  if (form && form.pstock) {
    form.pstock.addEventListener('input', function () {
      const stockVal = Number(form.pstock.value);
      if (stockVal === 0) { form.pstatus.value = "out"; form.pstatus.disabled = true; }
      else { form.pstatus.disabled = false; if (form.pstatus.value === "out") form.pstatus.value = "available"; }
    });
  }
  if (form && form.pstatus) {
    form.pstatus.addEventListener('change', function () {
      if (form.pstatus.value === "out") { form.pstock.value = 0; form.pstatus.disabled = true; }
      else if (form.pstock.value === "0") { form.pstock.value = 1; form.pstatus.disabled = false; }
      else form.pstatus.disabled = false;
    });
  }

  if (addBtn && modal) {
    addBtn.addEventListener('click', function (e) { modalTriggerButton = e.currentTarget; openModal('create'); });
  }
  if (cancelBtn) { cancelBtn.addEventListener('click', closeModal); }
  if (modal) {
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal.classList.contains('show')) closeModal(); });
  }
  if (searchInput) searchInput.addEventListener('input', applyFilters);
  if (categoryFilter) categoryFilter.addEventListener('change', applyFilters);
  if (quickFilter) quickFilter.addEventListener('change', applyFilters);

  // Single initial load (normalize server items) — now filters to mock seller (dev)
  (async function initialLoad() {
    try {
      if (typeof API !== 'undefined' && API._useServer && API._useServer()) {
        const list = await API.fetchProducts();
        // normalize for UI
        products = Array.isArray(list) ? list.map(normalizeProductForUI) : [];
        // DEV: filter server list to the mock seller (if set)
        products = filterListForMockSeller(products);
        // cache locally for quick fallback
        saveProducts(products);
      } else {
        products = loadProducts();
      }
    } catch (err) {
      console.error('Error loading products (initial):', err);
      products = loadProducts();
    } finally {
      // --- P: support ?search= from navbar ---
      const __qs = new URLSearchParams(window.location.search);
      const __q = (__qs.get('search') || '').trim();

      renderProducts(products);
      if (__q && searchInput) {
        searchInput.value = __q;

        // remove search param from URL after applying it
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      applyFilters();
      // Force-canonicalize categories in memory (and cache) in case any item still has a slug
      products = products.map(p => ({
        ...p,
        category: toCanonicalCategory(p.category)
      }));

      // 🔥 FORCE overwrite storage
      saveProducts(products);

      // 🔥 re-render AFTER fixing data
      renderProducts(products);
      applyFilters();

      // If dashboard asked us to edit a specific product, do it now
      if (window.__pendingEditId) {
        const ok = (typeof window.openEditModalById === 'function')
          && window.openEditModalById(window.__pendingEditId);
        if (!ok) {
          // try again on the next tick in case the DOM just updated
          setTimeout(() => {
            if (typeof window.openEditModalById === 'function') {
              window.openEditModalById(window.__pendingEditId);
            }
          }, 0);
        }
        window.__pendingEditId = null;
      }
      window.products = products; // debug handle
    }
  })();
})();

/* admin/javascript/logout.js
   Reusable logout modal logic (same style as orders page).
*/
(function () {
  const logoutBtn = document.getElementById("logoutBtn");
  const logoutModal = document.getElementById("logoutModal");

  if (!logoutBtn || !logoutModal) return;

  // Show modal
  logoutBtn.addEventListener("click", () => {
    logoutModal.classList.add("show");
    logoutModal.setAttribute("aria-hidden", "false");
  });

  // Cancel button inside modal
  const cancelLogout = logoutModal.querySelector("#cancelLogout");
  if (cancelLogout) {
    cancelLogout.addEventListener("click", () => {
      logoutModal.classList.remove("show");
      logoutModal.setAttribute("aria-hidden", "true");
    });
  }

  // Confirm button inside modal  ✅ server-side logout + client cleanup
  const confirmLogout = logoutModal.querySelector("#confirmLogout");
  if (confirmLogout) {
    confirmLogout.addEventListener("click", async () => {
      // prevent double clicks
      confirmLogout.disabled = true;

      const API_BASE = window.__API_BASE__ || 'http://127.0.0.1:5001';
      try {
        await fetch(`${API_BASE.replace(/\/+$/, '')}/auth/logout`, {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store'
        });
      } catch (_) {
        // ignore network errors; still clear client state
      }

      try {
        clearUser();                                // remove kc_user
        localStorage.removeItem('isAdminLoggedIn'); // legacy flag, safe to remove
      } catch (_) {}

      // hard redirect so the old page isn't kept in bfcache
      window.location.replace("/seller/html/login.html");
    });
  }

  // Close modal on backdrop click
  logoutModal.addEventListener("click", (e) => {
    if (e.target === logoutModal) {
      logoutModal.classList.remove("show");
      logoutModal.setAttribute("aria-hidden", "true");
    }
  });

  // Close modal on Esc key
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && logoutModal.classList.contains("show")) {
      logoutModal.classList.remove("show");
      logoutModal.setAttribute("aria-hidden", "true");
    }
  });
})();

// products-delete-confirm.js
// Delegated delete button handler + styled confirmation modal logic.
// Drop this into your seller JS bundle or include it after other scripts.

(function () {
  // Wait for DOM ready
  document.addEventListener('DOMContentLoaded', () => {
    // Try to find modal elements; if not found, create them dynamically (safe fallback)
    let overlay = document.getElementById('confirmOverlay');
    let titleEl = document.getElementById('confirmTitle');
    let msgEl = document.getElementById('confirmMessage');
    let cancelBtn = document.getElementById('confirmCancel');
    let deleteBtn = document.getElementById('confirmDelete');

    if (!overlay) {
      // Create minimal modal markup (in case you didn't paste the HTML)
      overlay = document.createElement('div');
      overlay.id = 'confirmOverlay';
      overlay.className = 'confirm-overlay';
      overlay.innerHTML = `
        <div class="confirm-modal" role="document" aria-labelledby="confirmTitle">
          <h3 id="confirmTitle">Delete product</h3>
          <p id="confirmMessage">Are you sure you want to delete this product? This action cannot be undone.</p>
          <div class="confirm-actions">
            <button id="confirmCancel" class="btn-cancel">Cancel</button>
            <button id="confirmDelete" class="btn-delete-confirm">Delete</button>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);
      titleEl = overlay.querySelector('#confirmTitle');
      msgEl = overlay.querySelector('#confirmMessage');
      cancelBtn = overlay.querySelector('#confirmCancel');
      deleteBtn = overlay.querySelector('#confirmDelete');
    }

    // State holder for the product we are about to delete
    let current = { id: null, rowElement: null };

    function openConfirm({ id, name, rowEl }) {
      current.id = id;
      current.rowElement = rowEl || null;
      titleEl.textContent = name ? `Delete "${String(name)}"?` : 'Delete product';
      msgEl.textContent = 'This action cannot be undone.';
      overlay.style.display = 'flex';
      overlay.setAttribute('aria-hidden', 'false');
      if (deleteBtn) {
        deleteBtn.disabled = false;
        deleteBtn.textContent = 'Delete';
        deleteBtn.focus();
      }
      // lock scroll
      document.body.style.overflow = 'hidden';
    }

    function closeConfirm() {
      overlay.style.display = 'none';
      overlay.setAttribute('aria-hidden', 'true');
      current = { id: null, rowElement: null };
      document.body.style.overflow = '';
    }

    // Cancel handlers
    cancelBtn?.addEventListener('click', closeConfirm);
    overlay?.addEventListener('click', (ev) => {
      if (ev.target === overlay) closeConfirm();
    });

    // Actual delete action (replace existing handler with this)
    deleteBtn?.addEventListener('click', async () => {
      if (!current.id) return;
      deleteBtn.disabled = true;
      deleteBtn.textContent = 'Deleting...';

      try {
        // Prefer using central API wrapper which knows API_BASE and mock headers.
        if (typeof API !== 'undefined' && API._useServer && API._useServer()) {
          // call helper that already builds correct URL + headers
          await API.deleteProduct(current.id);
        } else if (typeof API !== 'undefined') {
          // If API wrapper exists but not using server, call it (fallback)
          await API.deleteProduct(current.id);
        } else {
          // Fallback: local removal without server
          // NOTE: this path will only run if API isn't present at all.
          // Try to remove row from UI and storage if possible.
          // Find product list in local storage key used by admin script
          const STORAGE_KEY = 'kashcart_products_v1';
          try {
            const raw = localStorage.getItem(STORAGE_KEY);
            const list = raw ? JSON.parse(raw) : [];
            const filtered = list.filter(p => String(p.id) !== String(current.id));
            localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
          } catch (e) {
            console.warn('Local fallback delete failed', e);
          }
        }

        // Remove rowElement if present, else refresh
        if (current.rowElement && current.rowElement.remove) {
          current.rowElement.remove();
        } else {
          window.location.reload();
        }
        closeConfirm();
      } catch (err) {
        console.error('Delete failed:', err);
        deleteBtn.disabled = false;
        deleteBtn.textContent = 'Delete';

        // Try to show a helpful message coming from server (err.message may already include it)
        msgEl.textContent = `Failed to delete: ${err.message || 'server error'}`;
        setTimeout(() => { msgEl.textContent = 'This action cannot be undone.'; }, 2500);
      }
    });

    // Delegated click listener for delete buttons.
    // Adjust selector list if your delete buttons use different classes.
    document.body.addEventListener('click', (ev) => {
      // common class names: .delete-product, .btn-delete, .product-delete, .trash-btn
      const btn = ev.target.closest('.delete-product, .btn-delete, .product-delete, .trash-btn, .trash-icon, .delete-btn');
      if (!btn) return;

      // Try to read product id and name from button data attributes
      let id = btn.dataset?.id || btn.getAttribute('data-id') || null;
      let name = btn.dataset?.name || btn.getAttribute('data-name') || null;

      // fallback: search closest row/container that might have dataset or a .product-name
      const row = btn.closest('[data-product-id], tr, li, .product-row, .product-card, .product-item, .product') || null;
      if ((!id || !name) && row) {
        id = id || row.dataset?.productId || row.dataset?.id || row.getAttribute('data-product-id') || row.getAttribute('data-id');
        // Try to extract a visible product name
        name = name || (row.querySelector && (row.querySelector('.product-name')?.textContent?.trim())) || row.dataset?.productName || row.getAttribute('data-product-name');
      }

      if (!id) {
        // can't find id — warn and bail
        console.warn('Delete clicked but no product id found. Add data-id to the button or data-product-id to the row.');
        return;
      }

      openConfirm({ id, name: name || 'this product', rowEl: row });
    });
  });
})();