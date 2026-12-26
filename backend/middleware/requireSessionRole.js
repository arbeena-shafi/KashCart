// backend/middleware/requireSessionRole.js
// Session-based guard: reads req.session.user set by /auth/login

function requireSessionRole(accepted) {
  const acceptedArr = Array.isArray(accepted)
    ? accepted.map(s => String(s).toLowerCase())
    : [String(accepted).toLowerCase()];

  return function (req, res, next) {
    try {
      const sessUser = req.session && req.session.user;
      if (!sessUser || !sessUser.id || !sessUser.role) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const role = String(sessUser.role).toLowerCase();
      if (!acceptedArr.includes(role)) {
        return res.status(403).json({ error: 'Forbidden: insufficient role' });
      }
      // expose user to handlers
      req.user = { id: String(sessUser.id), role, email: sessUser.email || '', username: sessUser.username || '' };
      next();
    } catch (e) {
      console.error('requireSessionRole error:', e);
      res.status(500).json({ error: 'Server error in auth middleware' });
    }
  };
}

module.exports = { requireSessionRole };
