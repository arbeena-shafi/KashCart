// backend/seller/utils/ids.js
// Canonicalize seller ids and provide helpers used across controllers.

function toCanonicalSellerId(input) {
  // Always store as PURE NUMERIC STRING (strip any S/s prefix).
  if (input == null) return null;
  const raw = String(input).trim();
  // Accept "S2", "s2", "2"
  const match = raw.match(/^\s*s?(\d+)\s*$/i);
  return match ? match[1] : raw; // fallback to raw if it doesn't match expected pattern
}

function sellerIdEquals(a, b) {
  const ca = toCanonicalSellerId(a);
  const cb = toCanonicalSellerId(b);
  return ca != null && cb != null && String(ca) === String(cb);
}

function getActingSellerId(req) {
  // Prefer req.user.id set by requireRole, else headers.
  const fromUser = req.user && req.user.id;
  const fromHeader = req.headers && (req.headers['x-user-id'] || req.headers['x-user-email']);
  // If email is used, we can't canonicalize to number; but for id we can.
  // Here we only canonicalize numeric ids; emails pass through unchanged.
  if (fromUser) return toCanonicalSellerId(fromUser);
  if (fromHeader && /^\s*s?\d+\s*$/i.test(String(fromHeader))) {
    return toCanonicalSellerId(fromHeader);
  }
  return fromUser || fromHeader || null;
}

module.exports = {
  toCanonicalSellerId,
  sellerIdEquals,
  getActingSellerId
};