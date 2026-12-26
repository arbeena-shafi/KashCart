// customer/javascript/search.js
(function () {
  const API_BASE = 'http://localhost:5001';

  function getParam(name) {
    const params = new URLSearchParams(window.location.search);
    return params.get(name) || "";
  }

  function createCard(product) {
    const card = document.createElement('div');
    // keep your styling classes
    card.className = 'category dairy-item product-card';
    card.dataset.productId = String(product.id || '');

    const img = document.createElement('img');
    img.src = product.image || '/images/placeholder.png';
    img.alt = product.name || 'Product image';

    const nameP = document.createElement('p');
    nameP.className = 'product-name';
    nameP.textContent = product.name || '';

    const descP = document.createElement('p');
    descP.className = 'product-description';
    descP.textContent = product.description || '';

    const priceP = document.createElement('p');
    priceP.className = 'product-price';
    if (product.sellers?.length) {
      priceP.textContent = `₹${product.sellers[0].price}`;
    }

    const btn = document.createElement('button');
    btn.className = 'add-to-cart';
    btn.type = 'button';
    btn.textContent = 'View Sellers';

    card.append(img, nameP, descP, priceP, btn);
    return card;
  }

  function render(list, q) {
    const container = document.querySelector('.categories');
    const heading = document.getElementById('resultsHeading');

    // clear old items only (keep heading)
    container.querySelectorAll('.dairy-item, .product-card, .spinner, .no-products, .error').forEach(el => el.remove());

    if (heading) {
      heading.textContent = q ? `Search Results for "${q}"` : 'Search Results';
    }

    if (!list || !list.length) {
      const p = document.createElement('p');
      p.className = 'no-products';
      p.textContent = 'No products found.';
      container.appendChild(p);
      return;
    }

    // add new items with a slight delay for animation
    list.forEach((p, i) => {
      const card = createCard(p);
      container.appendChild(card);
      // make it visible like category pages
      setTimeout(() => card.classList.add('visible'), i * 150);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    const q = getParam('q').trim();

    const container = document.querySelector('.categories');
    if (!container) return;

    const spinner = document.createElement('div');
    spinner.className = 'spinner';
    container.appendChild(spinner);

    // fetch across all categories
    fetch(`${API_BASE}/products/search?q=${encodeURIComponent(q)}`)
      .then(r => {
        if (!r.ok) throw new Error('Network error');
        return r.json();
      })
      .then(data => render(data, q))
      .catch(err => {
        console.error("Failed to load results:", err);
        container.querySelectorAll('.spinner').forEach(s => s.remove());

        const p = document.createElement('p');
        p.className = 'error';
        p.textContent = '⚠️ Sorry, something went wrong. Please try again later.';
        container.appendChild(p);
      });
  });
})();