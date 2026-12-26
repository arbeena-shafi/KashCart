// backend/middleware/requireRole.js
// Usage:
//   requireRole('seller')
//   requireRole(['seller','admin'])
//
// Final version: prefers cookie-session (req.session.userId), and falls back
// to x-user-* headers for dev. Users are loaded from SQLite via userStore.

const { findById, findByEmail } = require('../services/userStore');

module.exports = function requireRole(accepted) {
  // normalize accepted -> array of lower-case strings
  const acceptedArr = Array.isArray(accepted)
    ? accepted.map(s => String(s).toLowerCase())
    : [String(accepted).toLowerCase()];

  return async function (req, res, next) {
    try {
      // 0) Prefer session (cookie-based auth)
      if (req.session && req.session.userId) {
        const u = findById(req.session.userId);
        if (!u) return res.status(401).json({ error: 'Invalid session' });

        const role = String(u.role || 'buyer').toLowerCase();
        if (!acceptedArr.includes(role)) {
          return res.status(403).json({ error: 'Forbidden: insufficient role' });
        }

        req.user = {
          id: String(u.id),
          username: u.username,
          email: u.email,
          role
        };
        return next();
      }

      // 1) Dev/testing fallback: headers or quick body/query overrides
      let headerId = req.headers['x-user-id'];
      if (headerId && /^s\d+$/i.test(String(headerId))) {
        headerId = String(headerId).replace(/^s/i, ''); // S2 -> 2
      }
      const headerEmail = req.headers['x-user-email'];
      const headerRole  = req.headers['x-user-role'];

      const qId    = req.query && req.query.userId;
      const bodyId = req.body && req.body._mockUserId;
      const bodyRole = req.body && req.body._mockUserRole;

      // If a direct role is provided (header/body), allow it for quick testing
      if (headerRole || bodyRole) {
        const roleGiven = String(headerRole || bodyRole).toLowerCase();
        if (!acceptedArr.includes(roleGiven)) {
          return res.status(403).json({ error: 'Forbidden: insufficient role' });
        }
        req.user = {
          id: headerId || qId || bodyId || null,
          email: headerEmail || '',
          role: roleGiven
        };
        return next();
      }

      const identId = headerId || qId || bodyId || null;
      const identEmail = headerEmail || null;

      if (!identId && !identEmail) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      // 2) Look up user in SQLite
      let u = null;
      if (identId) {
        u = findById(identId);
      }
      if (!u && identEmail) {
        u = findByEmail(String(identEmail));
      }
      if (!u) {
        return res.status(401).json({ error: 'Invalid user identifier' });
      }

      const role = String(u.role || 'buyer').toLowerCase();
      if (!acceptedArr.includes(role)) {
        return res.status(403).json({ error: 'Forbidden: insufficient role' });
      }

      req.user = {
        id: String(u.id),
        username: u.username,
        email: u.email,
        role
      };

      return next();
    } catch (err) {
      console.error('requireRole middleware error:', err);
      return res.status(500).json({ error: 'Server error in role middleware' });
    }
  };
};
