// customer/javascript/navSearch.js
(function () {
  document.addEventListener("DOMContentLoaded", () => {
    const wrapper = document.querySelector(".search");
    if (!wrapper) return;

    const input = wrapper.querySelector("input[type='text']");
    const button = wrapper.querySelector("button[type='submit']");
    if (!input || !button) return;

    function go() {
      const q = (input.value || "").trim();
      if (!q) return;
      // redirect to our results page with the query in the URL
      window.location.href = `/customer/html/search.html?q=${encodeURIComponent(q)}`;
    }

    // click on Search button
    button.addEventListener("click", (e) => {
      e.preventDefault();
      go();
    });

    // press Enter in the input
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        go();
      }
    });
  });
})();