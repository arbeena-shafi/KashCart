//customer/javascript/index.js 
// Bestseller modal logic
document.addEventListener("DOMContentLoaded", function () {
  const openBtn = document.getElementById("openBestsellerModal");
  const modal = document.getElementById("bestsellerModal");
  const closeBtn = document.getElementById("closeBestsellerModal");
  const closeTextBtn = document.getElementById("modalCloseText");

  if (!openBtn || !modal) return; // safety check

  // open modal
  openBtn.addEventListener("click", function (e) {
    e.preventDefault();
    modal.style.display = "flex";
    // optional: lock page scroll
    document.body.style.overflow = "hidden";
  });

  // close modal via × button
  closeBtn.addEventListener("click", closeModal);

  // close via bottom 'Close' button
  if (closeTextBtn) closeTextBtn.addEventListener("click", closeModal);

  // close when clicking outside the modal-content
  window.addEventListener("click", function (event) {
    if (event.target === modal) closeModal();
  });

  // close with ESC key
  window.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && modal.style.display === "flex") {
      closeModal();
    }
  });

  function closeModal() {
    modal.style.display = "none";
    document.body.style.overflow = ""; // restore scroll
  }
});