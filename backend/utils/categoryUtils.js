// backend/utils/categoryUtils.js
// Central category mapping and helpers used by backend controllers.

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

// Convert a customer-facing label or arbitrary input into canonical slug used for storage
function toSlug(label) {
  if (label == null) return '';
  const trimmed = String(label).trim();
  // Exact key match first
  if (CATEGORY_MAP.hasOwnProperty(trimmed)) return CATEGORY_MAP[trimmed];
  // case-insensitive key match
  const foundKey = Object.keys(CATEGORY_MAP).find(k => k.toLowerCase() === trimmed.toLowerCase());
  if (foundKey) return CATEGORY_MAP[foundKey];
  // fallback normalization: lowercase, replace & -> and, remove spaces and illegal chars
  return String(trimmed).toLowerCase()
    .replace(/&/g, 'and')
    .replace(/\s+/g, '')
    .replace(/[^\w-]/g, '');
}

// Reverse: given stored slug, return customer label if known (otherwise return slug)
function toCustomerLabel(slug) {
  if (slug == null) return '';
  const s = String(slug).trim();
  const entry = Object.entries(CATEGORY_MAP).find(([, v]) => v === s || v === s.toLowerCase());
  return entry ? entry[0] : slug;
}

// Normalize input to storage form (alias for toSlug)
function normalizeCategoryForStorage(label) {
  return toSlug(label);
}

module.exports = {
  CATEGORY_MAP,
  toSlug,
  toCustomerLabel,
  normalizeCategoryForStorage
};