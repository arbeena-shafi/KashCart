// backend/routes/authRoutes.js
const express = require('express');
const bcrypt = require('bcryptjs');
const { findByEmail, findById } = require('../services/userStore');
const db = require('../db'); // Ensure db is initialized

const router = express.Router();

// POST /auth/login  -> email + password -> set cookie session
router.post('/login', async (req, res) => {
  try {
    const { email, password, role } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });

    const user = findByEmail(email);

    // 1. Check if user exists
    if (!user || !user.password_hash) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // 2. Role must be provided (buyer/seller)
    if (!role) {
      return res.status(400).json({ error: 'Role is required' });
    }

    // 3. Role must match
    if (String(user.role).toLowerCase() !== String(role).toLowerCase()) {
      return res.status(401).json({
        error: `${role} account not found`
      });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    // set cookie-session (nest under .user so middleware can read it)
    req.session = {
      user: {
        id: String(user.id),
        role: String(user.role || '').toLowerCase(),
        email: user.email || '',
        username: user.username || '',
        status: user.status || 'active'
      }
    };
    res.json({
      id: String(user.id),
      email: user.email,
      role: user.role,
      username: user.username,
      status: user.status || 'active'
    });
  } catch (e) {
    console.error('login error', e);
    res.status(500).json({ error: 'Login failed' });
  }
});

// POST /auth/logout -> clear session
router.post('/logout', (req, res) => {
  req.session = null;
  res.json({ ok: true });
});

// GET /auth/me -> who am I?
router.get('/me', (req, res) => {
  try {
    const sess = req.session || {};
    const uid  = (sess.user && sess.user.id) || sess.userId;
    const role = (sess.user && sess.user.role) || sess.role;
    if (!uid) return res.status(401).json({ error: 'Not authenticated' });

    const u = findById(uid);
    if (!u) return res.status(401).json({ error: 'Not authenticated' });

    res.json({
      id: String(u.id),
      email: u.email,
      role: role || u.role,
      username: u.username,
      status: u.status || 'active'
    });
  } catch (e) {
    console.error('me error', e);
    res.status(500).json({ error: 'Failed' });
  }
});

// POST /auth/register  -> create a buyer with hashed password (no auto-login)
router.post('/register', async (req, res) => {
  try {
    let { email, password, fullname } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password required' });
    }
    email = String(email).trim().toLowerCase();
    fullname = (fullname || '').trim();

    // 1) Is email already used?
    const existing = db.prepare(`SELECT id FROM users WHERE LOWER(email)=?`).get(email);
    if (existing) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    // 2) Basic password rule (client checks too, but enforce server-side)
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    // 3) Compute next string id like "1","2",...
    const row = db.prepare(`SELECT COALESCE(MAX(CAST(id AS INTEGER)), 0) + 1 AS nextId FROM users`).get();
    const nextId = String(row.nextId || '1');

    // 4) Hash password
    const hash = await bcrypt.hash(password, 10);

    // 5) Insert buyer
    // Determine role and status
    const now = new Date().toISOString();
    const username = fullname || email;
    const role = (req.body.role || '').toLowerCase() === 'seller' ? 'seller' : 'buyer';
    const status = role === 'seller' ? 'pending' : 'active';

    db.prepare(`
      INSERT INTO users (id, username, email, role, phone, address, avatarUrl, createdAt, updatedAt, password_hash, status)
      VALUES (?, ?, ?, ?, '', '', '/images/avatar-placeholder.png', ?, ?, ?, ?)
    `).run(nextId, username, email, role, now, now, hash, status);

    // 6) Return minimal info, no cookie/session
    return res.status(201).json({
      id: nextId,
      email,
      role,
      username,
      status
    });
  } catch (e) {
    console.error('register error', e);
    // Unique constraint on email?
    if (String(e.message || '').toLowerCase().includes('unique')) {
      return res.status(409).json({ error: 'Email already registered' });
    }
    return res.status(500).json({ error: 'Registration failed' });
  }
});

module.exports = router;
