// cartCount.js — robust badge updater
document.addEventListener("DOMContentLoaded", () => {
  const cartCountElement = document.getElementById("cart-count");

  if (cartCountElement) {
    let cart = [];
    try { cart = JSON.parse(localStorage.getItem("cart")) || []; } catch(e){ cart = []; }
    const totalItems = cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    cartCountElement.textContent = totalItems;
  }
});