// Scripts/CategoryUtils.js

// Mapping between customer-facing names and seller slugs
const CATEGORY_MAP = {
  'Dairy, Milk and Eggs': 'dairy',
  'Snacks & Munchies': 'snacks',
  'Bakery & Biscuits': 'bakery',
  'Fruits & Vegetables': 'fruits',
  'Personal Care': 'personalcare',
  'Cold Drinks & Juices': 'juices',
  'Breakfast & Instant Food': 'breakfast',
  'Atta, Rice & Dal': 'rice',
  'Masala, Oil & More': 'masala',
  'Sauces & Spreads': 'sauces',
  'Baby Care': 'babycare',
  'Cleaning Essentials': 'cleaningessentials'
};

// Utility functions
function toSlug(customerLabel) {
  return CATEGORY_MAP[customerLabel] || customerLabel.toLowerCase();
}

function toCustomerLabel(slug) {
  // Reverse lookup: find first key with matching slug
  const entry = Object.entries(CATEGORY_MAP).find(([label, s]) => s === slug);
  return entry ? entry[0] : slug;
}

// Export for use in other scripts
if (typeof module !== 'undefined') {
  module.exports = { toSlug, toCustomerLabel, CATEGORY_MAP };
} else {
  window.CategoryUtils = { toSlug, toCustomerLabel, CATEGORY_MAP };
}