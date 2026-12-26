/**
 * role-select small script
 * - stores selected role in localStorage ('selectedRole')
 * - redirects to the chosen flow's login page
 *
 * This is intentionally simple: we will later make registration/login
 * read localStorage.selectedRole and include it in create-user requests.
 */

document.addEventListener('DOMContentLoaded', function () {
  // Buttons (we used anchor.role-option elements)
  const buyerLink = document.querySelector('.role-option.buyer');
  const sellerLink = document.querySelector('.role-option.seller');

  function choose(role, targetHref) {
    try {
      localStorage.setItem('selectedRole', role);
    } catch (e) {
      console.warn('Could not write selectedRole to localStorage', e);
    }
    // small delay so localStorage update is reliable before navigation
    window.location.href = targetHref;
  }

  if (buyerLink) {
    // ensure link points to buyer login (in case author put href elsewhere)
    buyerLink.addEventListener('click', function (ev) {
      // override default anchor to ensure localStorage is set
      ev.preventDefault();
      // Adjust target path if you prefer relative/absolute paths
      choose('buyer', buyerLink.getAttribute('href') || '/customer/html/login.html?role=buyer');
    });
  }

  if (sellerLink) {
    sellerLink.addEventListener('click', function (ev) {
      ev.preventDefault();
      choose('seller', sellerLink.getAttribute('href') || '/seller/html/login.html?role=seller');
    });
  }
});
