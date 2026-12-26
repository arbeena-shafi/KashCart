const express = require('express');
const db = require('../db');
const { requireSessionRole } = require('../middleware/requireSessionRole');

const router = express.Router();

// POST /users → Register new user (seller/buyer)
router.post('/', (req, res) => {
  try {
    const { username, email, role, phone, address, avatarUrl } = req.body || {};

    if (!username || !email) {
      return res.status(400).json({ error: 'Username and email are required' });
    }

    const id = Date.now().toString();
    const now = new Date().toISOString();

    // Seller needs approval → pending
    const status = role === 'seller' ? 'pending' : 'active';

    db.prepare(`
      INSERT INTO users (id, username, email, role, phone, address, avatarUrl, status, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      username,
      email,
      role || 'buyer',
      phone || '',
      address || '',
      avatarUrl || '',
      status,
      now,
      now
    );

    return res.status(201).json({
      id,
      username,
      email,
      role,
      status
    });

  } catch (e) {
    console.error('POST /users error', e);
    return res.status(500).json({ error: 'Failed to create user' });
  }
});

// Helper: get user by id (string)
function getUserById(id) {
  return db.prepare(`
    SELECT id, username, email, role, phone, address, avatarUrl, createdAt, updatedAt
    FROM users
    WHERE id = ?
  `).get(String(id));
}

// GET /users/:id  -> return a single user (no password_hash)
router.get('/:id', (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Missing id' });

    const u = getUserById(id);
    if (!u) return res.status(404).json({ error: 'User not found' });

    return res.json(u);
  } catch (e) {
    console.error('GET /users/:id error', e);
    return res.status(500).json({ error: 'Failed to load user' });
  }
});

// PUT /users/:id  -> only the logged-in owner can update their record
router.put('/:id', (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Missing id' });

    // Require session
    const sess = req.session || {};
    const sessUser = (sess.user && sess.user.id) ? String(sess.user.id) : null;
    if (!sessUser) return res.status(401).json({ error: 'Authentication required' });

    // Only allow self-update (owner guard)
    if (sessUser !== id) return res.status(403).json({ error: 'Forbidden: can only update your own profile' });

    // Read allowed fields
    const { username, email, phone, address, avatarUrl } = req.body || {};
    const now = new Date().toISOString();

    // Load existing
    const current = getUserById(id);
    if (!current) return res.status(404).json({ error: 'User not found' });

    // Basic validations (light; keep simple for demo)
    const nextUsername = (username ?? current.username ?? '').toString().trim();
    const nextEmail = (email ?? current.email ?? '').toString().trim();
    const nextPhone = (phone ?? current.phone ?? '').toString().trim();
    const nextAddress = (address ?? current.address ?? '').toString().trim();
    const nextAvatar = (avatarUrl ?? current.avatarUrl ?? '').toString().trim();

    if (!nextUsername) return res.status(400).json({ error: 'Username is required' });
    if (!nextEmail) return res.status(400).json({ error: 'Email is required' });

    // Update row
    db.prepare(`
      UPDATE users
      SET username = ?, email = ?, phone = ?, address = ?, avatarUrl = ?, updatedAt = ?
      WHERE id = ?
    `).run(nextUsername, nextEmail, nextPhone, nextAddress, nextAvatar, now, id);

    const updated = getUserById(id);
    return res.json(updated);
  } catch (e) {
    console.error('PUT /users/:id error', e);
    if (String(e.message || '').toLowerCase().includes('unique')) {
      return res.status(409).json({ error: 'Email already in use' });
    }
    return res.status(500).json({ error: 'Failed to update user' });
  }
});

module.exports = router;