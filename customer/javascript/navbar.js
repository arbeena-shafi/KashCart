//customer/javascript/navbar.js
// Creates a compact modal-style mobile nav when hamburger is clicked.
// - clones existing nav links (but removes .search)
// - shows backdrop and modal, handles ESC & backdrop click, focuses first link

document.addEventListener("DOMContentLoaded", function () {
  const breakpoint = 960;
  const hamburger = document.querySelector(".hamburger");
  if (!hamburger) return;

  // Create backdrop + modal elements once
  const backdrop = document.createElement("div");
  backdrop.className = "nav-backdrop";
  backdrop.setAttribute("aria-hidden", "true");

  const modal = document.createElement("div");
  modal.className = "nav-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Main navigation");

  // header
  const header = document.createElement("div");
  header.className = "nav-modal-header";
  const title = document.createElement("div");
  title.className = "nav-modal-title";
  title.textContent = "Menu";
  const closeBtn = document.createElement("button");
  closeBtn.className = "nav-modal-close";
  closeBtn.innerHTML = "&times;";
  closeBtn.setAttribute("aria-label", "Close menu");
  header.appendChild(title);
  header.appendChild(closeBtn);
  modal.appendChild(header);

  // container for cloned links
  const listWrap = document.createElement("ul");
  listWrap.className = "nav-links";
  modal.appendChild(listWrap);

  // append to body (hidden by default)
  document.body.appendChild(backdrop);
  document.body.appendChild(modal);

  // helper to clone nav items (excluding .search)
  function buildModalLinks() {
    listWrap.innerHTML = "";
    // prefer existing .nav-links inside nav, else try fallback
    const source = document.querySelector("nav.navbar .nav-links");
    if (!source) return;

    // clone each LI or anchor; skip elements with .search inside
    Array.from(source.children).forEach(child => {
      // if it's the search block (has .search) skip it
      if (child.classList && child.classList.contains("search")) return;

      // clone node shallowly and adapt
      const clone = child.cloneNode(true);

      // If clone contains any .search, remove it
      const searchInside = clone.querySelector && clone.querySelector(".search");
      if (searchInside) searchInside.remove();

      // convert non-li nodes (like a div.search) into li wrapper for uniformity
      let liNode;
      if (clone.tagName && clone.tagName.toLowerCase() === "li") {
        liNode = clone;
      } else {
        liNode = document.createElement("li");
        liNode.appendChild(clone);
      }

      // ensure links are keyboard-focusable
      const link = liNode.querySelector("a, button");
      if (link) link.setAttribute("tabindex", "0");

      listWrap.appendChild(liNode);
    });

    // guarantee Login/Cart order — if they weren't present make them
    const hasCart = Array.from(listWrap.querySelectorAll("a")).some(a => a.getAttribute("href") && a.getAttribute("href").includes("cart"));
    if (!hasCart) {
      const li = document.createElement("li");
      li.innerHTML = `<a href="/customer/html/cart.html" class="cart-icon"><span class="cart-text">Cart</span> <i class="fas fa-shopping-cart"></i></a>`;
      listWrap.appendChild(li);
    }
  }

  // open/close helpers
  function openModal() {
    // only do mobile
    if (window.innerWidth > breakpoint) return;
    buildModalLinks();
    backdrop.classList.add("open");
    modal.classList.add("open");
    backdrop.setAttribute("aria-hidden", "false");
    // lock scroll
    document.body.style.overflow = "hidden";

    // focus first link
    const firstLink = modal.querySelector("a, button, [tabindex='0']");
    if (firstLink) firstLink.focus();
    // attach ESC handler
    window.addEventListener("keydown", escHandler);
  }

  function closeModal() {
    backdrop.classList.remove("open");
    modal.classList.remove("open");
    backdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    window.removeEventListener("keydown", escHandler);
    // return focus to hamburger
    hamburger.focus();
  }

  function escHandler(e) {
    if (e.key === "Escape") closeModal();
  }

  // event wiring
  hamburger.addEventListener("click", (e) => {
    e.preventDefault();
    // toggle
    if (modal.classList.contains("open")) closeModal();
    else openModal();
  });

  closeBtn.addEventListener("click", (e) => {
    e.preventDefault();
    closeModal();
  });

  backdrop.addEventListener("click", (e) => {
    // click outside the modal closes
    if (e.target === backdrop) closeModal();
  });

  // ensure modal closes on resize to desktop
  window.addEventListener("resize", () => {
    if (window.innerWidth > breakpoint && modal.classList.contains("open")) {
      closeModal();
    }
  });

});