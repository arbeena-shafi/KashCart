// backend/seller/controllers/profileController.js
// Thin wrapper around your settings storage for a clean /seller/profile API.

const path = require('path');
const fs = require('fs').promises;
const { getActingSellerId, toCanonicalSellerId } = require('../utils/ids');

const SETTINGS_DIR = path.join(__dirname, '..', 'data', 'settings');
const USERS_FILE   = path.join(__dirname, '..', '..', 'data', 'users.json');
const PRODUCTS_FILE = path.join(__dirname, '..', '..', 'data', 'products.json');
const ORDERS_FILE   = path.join(__dirname, '..', '..', 'data', 'orders.json');

// Helper to read stats (reused in export)
async function computeStatsForSeller(sellerId) {
  const products = await readJsonSafe(PRODUCTS_FILE, []);
  const orders   = await readJsonSafe(ORDERS_FILE, []);
  const db = require('../../db');
  const u = db.prepare(`SELECT * FROM users WHERE id = ?`).get(sellerId);

  const productCount = Array.isArray(products)
    ? products.filter(p => Array.isArray(p.sellers) && p.sellers.some(s => String(s.sellerId) === String(sellerId))).length
    : 0;

  const orderCount = Array.isArray(orders)
    ? orders.filter(o => Array.isArray(o.items) && o.items.some(it => String(it.sellerId) === String(sellerId))).length
    : 0;

  const lastLogin = u?.updatedAt || u?.createdAt || new Date(Date.now() - 2*24*60*60*1000).toISOString();

  return { products: productCount, orders: orderCount, lastLogin };
}

// ---------- small helpers ----------
function ensureProfileHasJoinedDate(profile = {}, fallbackIso = null) {
  if (!profile.joinedDate) {
    profile.joinedDate = fallbackIso || new Date().toISOString();
  }
  return profile;
}

async function ensureDir(dir) { await fs.mkdir(dir, { recursive: true }); }

function settingsPathForSeller(sellerId) {
  const sid = toCanonicalSellerId(sellerId);
  return path.join(SETTINGS_DIR, `${sid}.json`);
}

async function readJsonSafe(file, fallback) {
  try {
    const raw = await fs.readFile(file, 'utf8');
    return JSON.parse(raw || 'null') ?? fallback;
  } catch { return fallback; }
}

async function writeJson(file, obj) {
  await ensureDir(path.dirname(file));
  await fs.writeFile(file, JSON.stringify(obj, null, 2), 'utf8');
}

async function defaultProfileFromUsers(sellerId) {
  try {
    const users = await readJsonSafe(USERS_FILE, []);
    const u = users.find(x => String(x.id) === String(sellerId));
    const joined =
      (u && (u.joinedDate || u.createdAt)) ||
      new Date().toISOString(); // fallback

    return {
      name: (u && (u.username || u.name)) || 'Seller ' + sellerId,
      email: (u && u.email) || '',
      phone: (u && u.phone) || '',
      avatarUrl: (u && u.avatarUrl) || '/images/admin-avatar.avif',
      joinedDate: joined
    };
  } catch {
    return {
      name: 'Seller ' + sellerId,
      email: '',
      phone: '',
      avatarUrl: '/images/admin-avatar.avif',
      joinedDate: new Date().toISOString()
    };
  }
}

function sanitizeProfilePatch(body = {}) {
  const out = {};
  if ('name' in body)     out.name     = String(body.name ?? '').trim();
  if ('email' in body)    out.email    = String(body.email ?? '').trim();
  if ('phone' in body)    out.phone    = String(body.phone ?? '').trim();
  if ('avatarUrl' in body)out.avatarUrl= String(body.avatarUrl ?? '').trim();
  // NOTE: no joinedDate here on purpose
  return out;
}

async function loadSettingsOrDefault(sellerId) {
  const file = settingsPathForSeller(sellerId);
  const existing = await readJsonSafe(file, null);

  if (existing) {
    const users = await readJsonSafe(USERS_FILE, []);
    const u = users.find(x => String(x.id) === String(sellerId));
    const fallbackJoined = (u && (u.joinedDate || u.createdAt)) || new Date().toISOString();

    const hadJoined = !!(existing.profile && existing.profile.joinedDate);
    existing.profile = ensureProfileHasJoinedDate(existing.profile || {}, fallbackJoined);

    // Only persist if we actually added joinedDate (migration), not on every GET.
    if (!hadJoined && existing.profile.joinedDate) {
      await writeJson(file, { ...existing, updatedAt: new Date().toISOString() });
    }

    return existing;
  }

  // default “fresh” settings
  return {
    profile: ensureProfileHasJoinedDate(await defaultProfileFromUsers(sellerId)),
    store: { name: 'My Store', description: '', deliveryZones: '', openTime: '08:00', closeTime: '20:00' },
    payment: { bankName: '', accountNumber: '', methods: ['COD','Card','UPI'] },
    delivery: { minOrder: 200, charge: 30, freeThreshold: 1000 },
    updatedAt: new Date().toISOString()
  };
}

// ---------- activity helpers ----------
const ACTIVITY_FILE = path.join(__dirname, '..', 'data', 'admin-profile', 'recent-activity.json');

async function readActivity() {
  try {
    const raw = await fs.readFile(ACTIVITY_FILE, 'utf8');
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function appendActivity(item) {
  // item: { sellerId, text, date }
  try {
    // ensure parent dir exists
    await fs.mkdir(path.dirname(ACTIVITY_FILE), { recursive: true });

    const arr = await readActivity();
    arr.push(item);

    // keep newest first, and keep only a rolling window (e.g., 200 stored).
    arr.sort((a, b) => new Date(b.date) - new Date(a.date));
    const trimmed = arr.slice(0, 200);

    await fs.writeFile(ACTIVITY_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
  } catch (e) {
    console.warn('appendActivity failed:', e);
  }
}

// GET /seller/profile/activity -> return max 20 items for *this seller*
exports.getActivity = async (req, res) => {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    let items = await readActivity();

    // 🔒 filter to only this seller’s entries
    items = items.filter(it => String(it.sellerId) === String(sellerId));

    // newest first
    items.sort((a, b) => new Date(b.date) - new Date(a.date));

    res.json(items.slice(0, 20));
  } catch (e) {
    console.error('getActivity error', e);
    res.status(500).json({ error: 'Failed to load activity' });
  }
};

// ---------- controllers ----------

// GET /seller/profile
exports.getProfile = async (req, res) => {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    const db = require('../../db');
    const u = db.prepare(`SELECT * FROM users WHERE id = ?`).get(sellerId);

    const fallbackJoined = (u && u.createdAt) || new Date().toISOString();

    const settings = await loadSettingsOrDefault(sellerId);

    settings.profile = {
      ...settings.profile,
      name: u?.username || settings.profile.name,
      email: u?.email || '',
      phone: u?.phone || '',
      // fix incorrect placeholder coming from DB
      // eslint-disable-next-line no-unused-vars
      ...(() => {
        let avatar = u?.avatarUrl || settings.profile.avatarUrl;

        if (!avatar || avatar.includes('avatar-placeholder.png')) {
          avatar = '/images/admin-avatar.avif';
        }

        // ensure absolute URL
        if (!avatar.startsWith('http')) {
          avatar = `${req.protocol}://${req.get('host')}${avatar.startsWith('/') ? '' : '/'}${avatar}`;
        }

        return { avatarUrl: avatar };
      })(),
      joinedDate: fallbackJoined
    };

    // expose a tiny user summary too
    const user = {
      id: String(toCanonicalSellerId(sellerId)),
      username: req.user?.username || '',
      role: req.user?.role || 'seller'
    };
    return res.json({ profile: settings.profile, user });
  } catch (e) {
    console.error('getProfile error', e);
    return res.status(500).json({ error: 'Failed to load profile' });
  }
};

// PUT /seller/profile
exports.updateProfile = async (req, res) => {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    const file = settingsPathForSeller(sellerId);
    const current = await loadSettingsOrDefault(sellerId);
    const incoming = sanitizeProfilePatch(req.body || {});

    const db = require('../../db');

    if (incoming.name !== undefined) {
      db.prepare(`UPDATE users SET username = ?, updatedAt = ? WHERE id = ?`)
        .run(incoming.name, new Date().toISOString(), sellerId);
    }

    if (incoming.email !== undefined) {
      db.prepare(`UPDATE users SET email = ?, updatedAt = ? WHERE id = ?`)
        .run(incoming.email, new Date().toISOString(), sellerId);
    }

    if (incoming.phone !== undefined) {
      db.prepare(`UPDATE users SET phone = ?, updatedAt = ? WHERE id = ?`)
        .run(incoming.phone, new Date().toISOString(), sellerId);
    }

    // Only keep fields that actually changed (value != current.profile value)
    const actuallyChanged = {};
    for (const [k, v] of Object.entries(incoming)) {
      const prev = (current.profile && current.profile[k]) ?? '';
      // compare as strings to avoid minor type differences
      if (v !== undefined && String(v) !== String(prev)) {
        actuallyChanged[k] = v;
      }
    }

    // If nothing changed, do not write file and do not log activity
    if (Object.keys(actuallyChanged).length === 0) {
      return res.json(current.profile);
    }

    const next = {
      ...current,
      profile: { ...current.profile, ...actuallyChanged },
      updatedAt: new Date().toISOString()
    };
    await writeJson(file, next);

    // Log activity ONLY for the real changed keys (excluding avatar, which is logged by the avatar endpoint)
    const fieldKeys = Object.keys(actuallyChanged).filter(k => k !== 'avatarUrl');
    if (fieldKeys.length > 0) {
      const summary = `Updated profile fields: ${fieldKeys.join(', ')}`;
      try {
        await appendActivity({
          sellerId: String(sellerId),
          text: summary,
          date: new Date().toISOString()
        });
      } catch (e) {
        console.warn('activity append on profile update failed:', e);
      }
    }

    return res.json(next.profile);
  } catch (e) {
    console.error('updateProfile error', e);
    return res.status(500).json({ error: 'Failed to update profile' });
  }
};

// GET /seller/profile/stats
exports.getStats = async (req, res) => {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    // --- Products count: product is counted if sellers[] contains this sellerId
    const db = require('../../db');

    let productCount = 0;
    try {
      const result = db.prepare(`
        SELECT COUNT(DISTINCT productId) as count
        FROM product_sellers
        WHERE sellerId = ?
      `).get(sellerId);

      productCount = result?.count || 0;
    } catch (e) {
      productCount = 0;
    }

    // --- Orders count: count orders that contain this seller's items
    let orderCount = 0;
    try {
      const result = db.prepare(`
        SELECT COUNT(DISTINCT orderId) as count
        FROM order_items
        WHERE sellerId = ?
      `).get(sellerId);

      orderCount = result?.count || 0;
    } catch (e) {
      orderCount = 0;
    }

    const u = db.prepare(`SELECT * FROM users WHERE id = ?`).get(sellerId);

    const lastLogin = u?.updatedAt || u?.createdAt || new Date(Date.now() - 2*24*60*60*1000).toISOString();

    return res.json({
      products: productCount,
      orders: orderCount,
      lastLogin
    });
  } catch (e) {
    console.error('getStats error', e);
    return res.status(500).json({ error: 'Failed to load stats' });
  }
};

// POST /seller/profile/avatar (multipart; field "avatar")
exports.uploadAvatar = async (req, res) => {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    // URL served by express.static('/images')
    const url = `${req.protocol}://${req.get('host')}/images/uploads/${req.file.filename}`;
    // ---- Save into seller profile JSON ----
    const file = settingsPathForSeller(sellerId);
    const current = await loadSettingsOrDefault(sellerId);

    const db = require('../../db');
    db.prepare(`UPDATE users SET avatarUrl = ?, updatedAt = ? WHERE id = ?`)
      .run(url, new Date().toISOString(), sellerId);

    const next = {
      ...current,
      profile: { ...current.profile, avatarUrl: url },
      updatedAt: new Date().toISOString()
    };
    await writeJson(file, next);

    // ---- Log activity ----
    await appendActivity({
      sellerId: String(sellerId),
      text: 'Updated profile avatar',
      date: new Date().toISOString()
    });

    // ✅ Respond with the updated profile (not just URL)
    return res.status(201).json(next.profile);

  } catch (e) {
    console.error('uploadAvatar error', e);
    return res.status(500).json({ error: 'Failed to upload avatar' });
  }
};

// GET /seller/profile/export  -> single JSON snapshot for viva/demo
exports.getExport = async (req, res) => {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    const settings = await loadSettingsOrDefault(sellerId);
    const stats = await computeStatsForSeller(sellerId);
    let recent = await readActivity();
    recent = recent
      .filter(it => String(it.sellerId) === String(sellerId))
      .sort((a,b) => new Date(b.date) - new Date(a.date))
      .slice(0, 20);

    const payload = {
      profile: settings.profile || {},
      store: settings.store || {},
      payment: settings.payment || {},
      delivery: settings.delivery || {},
      stats,
      recentActivity: recent
    };

    // nice download hint (still okay to fetch as JSON)
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="kashcart-profile-${sellerId}.json"`);
    return res.status(200).send(JSON.stringify(payload, null, 2));
  } catch (e) {
    console.error('getExport error', e);
    return res.status(500).json({ error: 'Failed to export data' });
  }
};

// Ensure settings.security exists
function ensureSecurity(settings) {
  if (!settings.security) settings.security = { twoFactorEnabled: false };
  if (typeof settings.security.twoFactorEnabled !== 'boolean') {
    settings.security.twoFactorEnabled = false;
  }
  return settings;
}

// GET /seller/profile/security
exports.getSecurity = async (req, res) => {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    const settings = ensureSecurity(await loadSettingsOrDefault(sellerId));
    return res.json({ twoFactorEnabled: !!settings.security.twoFactorEnabled });
  } catch (e) {
    console.error('getSecurity error', e);
    return res.status(500).json({ error: 'Failed to load security state' });
  }
};

// POST /seller/profile/security/toggle  { enable: true|false }
exports.toggle2FA = async (req, res) => {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    const enable = !!req.body?.enable;
    const file = settingsPathForSeller(sellerId);
    const current = await loadSettingsOrDefault(sellerId);
    ensureSecurity(current);

    const before = !!current.security.twoFactorEnabled;
    current.security.twoFactorEnabled = enable;
    current.updatedAt = new Date().toISOString();
    await writeJson(file, current);

    // log activity (nice for viva)
    await appendActivity({
      sellerId: String(sellerId),
      text: enable ? 'Enabled 2FA' : 'Disabled 2FA',
      date: new Date().toISOString()
    });

    return res.json({ twoFactorEnabled: enable, changed: before !== enable });
  } catch (e) {
    console.error('toggle2FA error', e);
    return res.status(500).json({ error: 'Failed to update 2FA' });
  }
};