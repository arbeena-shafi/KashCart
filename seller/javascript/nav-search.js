// /seller/javascript/nav-search.js
(function () {
  const input = document.getElementById("global-search");
  const btn = document.getElementById("searchBtn");
  if (!input || !btn) return;

  function go() {
    const q = (input.value || "").trim();
    if (!q) return;

    // Heuristic: all digits (or starts with #) => Order; otherwise => Product
    const looksLikeOrderId = /^#?\d+$/.test(q);

    if (looksLikeOrderId) {
      const clean = q.replace(/^#/, "");
      window.location.href = `/seller/html/orders.html?search=${encodeURIComponent(clean)}`;
    } else {
      window.location.href = `/seller/html/products.html?search=${encodeURIComponent(q)}`;
    }
  }

  btn.addEventListener("click", go);
  input.addEventListener("keypress", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      go();
    }
  });
})();

(function () {
  const logo = document.querySelector('.navbar .logo');
  if (!logo) return;
  logo.style.cursor = 'pointer';
  logo.setAttribute('role', 'link');
  logo.setAttribute('tabindex', '0');
  logo.setAttribute('aria-label', 'Go to dashboard');

  function go() { window.location.href = '/seller/html/dashboard.html'; }
  logo.addEventListener('click', go);
  logo.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(); });
})();

