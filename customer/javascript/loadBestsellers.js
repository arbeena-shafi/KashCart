// loadBestsellers.js
// Fetch bestsellers from backend and:
//  - render FIRST 4 items into the page lists (non-modal .bestseller-list)
//  - render ALL items into the modal list (#bestsellerModal .bestseller-list)
// Safe: does nothing if fetch fails (keeps your static fallback)

document.addEventListener("DOMContentLoaded", () => {
  const API = (window.__API_BASE__ || "http://127.0.0.1:5001") + "/products/bestsellers";

  // helper escape
  function escapeHtml(s) {
    if (s === undefined || s === null) return "";
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function makeListItem(product) {
    const li = document.createElement("li");
    li.className = "bestseller-item";
    // attach product id so other code can use it later
    if (product.id !== undefined) li.dataset.productId = String(product.id);
    li.innerHTML = `
      <img src="${escapeHtml(product.image || '/images/placeholder.png')}" alt="${escapeHtml(product.name)}">
      <div class="b-item-info">
        <div class="b-item-title">${escapeHtml(product.name)}</div>
        <div class="b-item-desc">${escapeHtml(product.description || "")}</div>
      </div>
      <button class="btn-view-sellers" type="button">View sellers</button>
    `;
    return li;
  }

  function renderLists(items) {
    if (!Array.isArray(items) || items.length === 0) return;

    const lists = Array.from(document.querySelectorAll(".bestseller-list"));
    lists.forEach((ul) => {
      // if the list is inside the modal, render all items; otherwise render only first 4
      const insideModal = !!ul.closest("#bestsellerModal");
      const toRender = insideModal ? items : items.slice(0, 4);

      // clear before writing (only if fetch succeeded)
      ul.innerHTML = "";
      toRender.forEach(p => ul.appendChild(makeListItem(p)));
    });

    // notify other scripts (sellerSearch.js has mutation observer but this helps)
    document.dispatchEvent(new Event("bestsellers:loaded"));
  }

  // Fetch bestsellers (will not throw if CORS is configured on backend)
  fetch(API, { credentials: "include" })
    .then(res => {
      if (!res.ok) throw new Error("Fetch failed");
      return res.json();
    })
    .then(data => {
      // data expected: array of product objects with { id, name, description, image, sellers: [...] }
      renderLists(data);
    })
    .catch(err => {
      console.warn("Could not load bestsellers (kept static fallback):", err);
      // DO NOTHING — keep the static four items present in the HTML
    });
});