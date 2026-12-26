// backend/seller/controllers/settingsController.js
// File-backed, per-seller settings used by /seller/settings routes.

const path = require('path');
const fs = require('fs').promises;
const { getActingSellerId, toCanonicalSellerId } = require('../utils/ids');

// Where we persist settings (one file per seller)
const SETTINGS_DIR = path.join(__dirname, '..', 'data', 'settings');

// Optional: users.json path (for sensible defaults on first run)
const USERS_FILE = path.join(__dirname, '..', '..', 'data', 'users.json');

// --- helpers ---
async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

function settingsPathForSeller(sellerId) {
  const sid = toCanonicalSellerId(sellerId);
  return path.join(SETTINGS_DIR, `${sid}.json`);
}

async function readJsonSafe(file, fallback) {
  try {
    const raw = await fs.readFile(file, 'utf8');
    return JSON.parse(raw || 'null') ?? fallback;
  } catch (err) {
    return fallback;
  }
}

async function writeJson(file, obj) {
  await ensureDir(path.dirname(file));
  await fs.writeFile(file, JSON.stringify(obj, null, 2), 'utf8');
}

async function defaultProfileFromUsers(sellerId) {
  try {
    const users = await readJsonSafe(USERS_FILE, []);
    const u = users.find(x => String(x.id) === String(sellerId));
    return {
      name: (u && (u.username || u.name)) || 'Seller ' + sellerId,
      email: (u && u.email) || '',
      phone: (u && u.phone) || '',
      avatarUrl: (u && u.avatarUrl) || '/images/avatar-placeholder.png'
    };
  } catch {
    return {
      name: 'Seller ' + sellerId,
      email: '',
      phone: '',
      avatarUrl: '/images/avatar-placeholder.png'
    };
  }
}

function sanitizeProfile(body = {}) {
  return {
    name: String(body.name ?? '').trim(),
    email: String(body.email ?? '').trim(),
    phone: String(body.phone ?? '').trim(),
    avatarUrl: String(body.avatarUrl ?? '').trim()
  };
}
function sanitizeStore(body = {}) {
  return {
    name: String(body.name ?? '').trim(),
    description: String(body.description ?? '').trim(),
    deliveryZones: String(body.deliveryZones ?? '').trim(), // CSV string for now
    openTime: String(body.openTime ?? '').trim(),           // "08:00"
    closeTime: String(body.closeTime ?? '').trim()          // "20:00"
  };
}
function sanitizePayment(body = {}) {
  const methods = Array.isArray(body.methods) ? body.methods : [];
  const allowed = ['COD', 'Card', 'UPI', 'Wallet'];
  const uniq = [...new Set(methods.map(m => String(m)))].filter(m => allowed.includes(m));
  return {
    bankName: String(body.bankName ?? '').trim(),
    accountNumber: String(body.accountNumber ?? '').trim(),
    methods: uniq
  };
}
function sanitizeDelivery(body = {}) {
  const toNum = v => (v === '' || v == null) ? null : Number(v);
  return {
    minOrder: toNum(body.minOrder),
    charge: toNum(body.charge),
    freeThreshold: toNum(body.freeThreshold)
  };
}

// Build a complete settings object with sane defaults
async function loadSettingsOrDefault(sellerId) {
  const file = settingsPathForSeller(sellerId);
  const existing = await readJsonSafe(file, null);
  if (existing) return existing;

  // First-time default (profile from users.json; simple defaults for rest)
  return {
    profile: await defaultProfileFromUsers(sellerId),
    store: {
      name: 'My Store',
      description: '',
      deliveryZones: '', // e.g., "560001,560002"
      openTime: '08:00',
      closeTime: '20:00'
    },
    payment: {
      bankName: '',
      accountNumber: '',
      methods: ['COD', 'Card', 'UPI']
    },
    delivery: {
      minOrder: 200,
      charge: 30,
      freeThreshold: 1000
    },
    updatedAt: new Date().toISOString()
  };
}

// --- controllers ---
async function getAll(req, res) {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    const db = require('../../db');

    const row = db.prepare(`
      SELECT * FROM seller_settings WHERE seller_id = ?
    `).get(sellerId);

    if (!row) {
      const defaults = await loadSettingsOrDefault(sellerId);

      db.prepare(`
        INSERT INTO seller_settings (
          seller_id, store_name, store_description, delivery_zones,
          open_time, close_time, bank_name, account_number,
          payment_methods, min_order, delivery_charge, free_threshold, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        sellerId,
        defaults.store.name,
        defaults.store.description,
        defaults.store.deliveryZones,
        defaults.store.openTime,
        defaults.store.closeTime,
        defaults.payment.bankName,
        defaults.payment.accountNumber,
        JSON.stringify(defaults.payment.methods),
        defaults.delivery.minOrder,
        defaults.delivery.charge,
        defaults.delivery.freeThreshold,
        new Date().toISOString()
      );

      return res.json(defaults);
    }

    const user = db.prepare(`
      SELECT username, email, phone, avatarUrl
      FROM users
      WHERE id = ?
    `).get(sellerId);

    return res.json({
      profile: {
        name: user?.username || '',
        email: user?.email || '',
        phone: user?.phone || '',
        avatarUrl: user?.avatarUrl || '/images/avatar-placeholder.png'
      },
      store: {
        name: row.store_name,
        description: row.store_description,
        deliveryZones: row.delivery_zones,
        openTime: row.open_time,
        closeTime: row.close_time
      },
      payment: {
        bankName: row.bank_name,
        accountNumber: row.account_number,
        methods: JSON.parse(row.payment_methods || '[]')
      },
      delivery: {
        minOrder: row.min_order,
        charge: row.delivery_charge,
        freeThreshold: row.free_threshold
      },
      updatedAt: row.updated_at
    });
  } catch (err) {
    console.error('settings.getAll error', err);
    return res.status(500).json({ error: 'Failed to load settings' });
  }
}

async function updateSection(req, res, sanitizeFn, sectionKey) {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    const file = settingsPathForSeller(sellerId);
    const current = await loadSettingsOrDefault(sellerId);
    const incoming = sanitizeFn(req.body || {});

    const db = require('../../db');

    if (sectionKey === 'profile') {
      db.prepare(`
        UPDATE users
        SET username = ?, email = ?, phone = ?, avatarUrl = ?
        WHERE id = ?
      `).run(
        incoming.name,
        incoming.email,
        incoming.phone,
        incoming.avatarUrl,
        sellerId
      );
    }

    if (sectionKey === 'store') {
      db.prepare(`
        UPDATE seller_settings
        SET store_name=?, store_description=?, delivery_zones=?, open_time=?, close_time=?, updated_at=?
        WHERE seller_id=?
      `).run(
        incoming.name,
        incoming.description,
        incoming.deliveryZones,
        incoming.openTime,
        incoming.closeTime,
        new Date().toISOString(),
        sellerId
      );
    }

    if (sectionKey === 'payment') {
      db.prepare(`
        UPDATE seller_settings
        SET bank_name=?, account_number=?, payment_methods=?, updated_at=?
        WHERE seller_id=?
      `).run(
        incoming.bankName,
        incoming.accountNumber,
        JSON.stringify(incoming.methods),
        new Date().toISOString(),
        sellerId
      );
    }

    if (sectionKey === 'delivery') {
      db.prepare(`
        UPDATE seller_settings
        SET min_order=?, delivery_charge=?, free_threshold=?, updated_at=?
        WHERE seller_id=?
      `).run(
        incoming.minOrder,
        incoming.charge,
        incoming.freeThreshold,
        new Date().toISOString(),
        sellerId
      );
    }

    const next = { ...current, [sectionKey]: { ...current[sectionKey], ...incoming }, updatedAt: new Date().toISOString() };
    // await writeJson(file, next);
    return res.json(incoming);
  } catch (err) {
    console.error(`settings.update.${sectionKey} error`, err);
    return res.status(500).json({ error: `Failed to update ${sectionKey}` });
  }
}

function updateProfile(req, res) { return updateSection(req, res, sanitizeProfile, 'profile'); }
function updateStore(req, res)   { return updateSection(req, res, sanitizeStore,   'store'); }
function updatePayment(req, res) { return updateSection(req, res, sanitizePayment, 'payment'); }
function updateDelivery(req, res){ return updateSection(req, res, sanitizeDelivery,'delivery'); }

module.exports = {
  getAll,
  updateProfile,
  updateStore,
  updatePayment,
  updateDelivery
};