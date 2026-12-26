// backend/seller/controllers/customersController.js
const path = require('path');
const fs = require('fs').promises;
const db = require('../../db');

// --- OLD JSON APPROACH (deprecated after DB migration) ---
// const DATA_DIR = path.join(__dirname, '..', '..', 'data');
// const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
// const USERS_FILE  = path.join(DATA_DIR, 'users.json'); // optional lookup for email/username

function sellerMatches(itemSellerId, userId) {
  if (!itemSellerId) return false;
  const s = String(itemSellerId);
  const uid = String(userId);
  return s === uid || s === `s${uid}`;
}

// async function readJsonSafe(fp) {
//   try {
//     const raw = await fs.readFile(fp, 'utf8');
//     return JSON.parse(raw || '[]');
//   } catch (e) {
//     return [];
//   }
// }

// GET /seller/customers  -> list customers (aggregated) for req.user.id (seller)
exports.listSellerCustomers = async (req, res) => {
  try {
    const sellerId = String((req.user && req.user.id) || '');

    const orders = db.prepare(`
      SELECT * FROM orders ORDER BY createdAt DESC
    `).all();

    const items = db.prepare(`
      SELECT * FROM order_items
    `).all();

    const users = db.prepare(`
      SELECT * FROM users
    `).all();

    const statusRows = db.prepare(`
      SELECT * FROM customer_status WHERE sellerId = ?
    `).all(sellerId);

    const customersMap = new Map(
      statusRows.map(c => [
        `${String(c.buyerId)}::${String(c.sellerId)}`,
        c
      ])
    );

    const map = new Map(); // key -> buyerId

    for (const order of orders) {
      const sellerItems = items.filter(it =>
        it.orderId === order.orderId &&
        sellerMatches(it.sellerId || '', sellerId)
      );
      if (!sellerItems.length) continue;

      const buyerId = String(order.buyerId || (order.address && order.address.phone) || `guest-${order.orderId || Date.now()}`);
      const existing = map.get(buyerId) || {
        buyerId,
        name: '',
        email: '',
        phone: '',
        totalOrders: 0,
        totalSpent: 0,
        recentOrders: [],
        // include status default (if we have saved value we'll overwrite below)
        status: 'Active'
      };

      existing.totalOrders += 1;
      const subtotal = Number(order.subtotal || order.grand || 0);
      existing.totalSpent += subtotal;

      existing.recentOrders.push({
        orderId: order.orderId,
        createdAt: order.createdAt,
        totals: {
          subtotal: order.subtotal,
          delivery: order.delivery,
          grand: order.grand
        },
        items: sellerItems
      });

            // prefer address name/phone if present
      if (!existing.name && order.fullName) {
        existing.name = order.fullName;
      }
      if (!existing.phone && order.phone) {
        existing.phone = order.phone;
      }

      // --- capture address string (if available) ---
      // Orders usually contain address.addressLine, city, pincode. Build a simple fallback.
      if (!existing.address) {
        const line = (order.addressLine && String(order.addressLine).trim()) || '';
        const cityPincode = [order.city, order.pincode].filter(Boolean).join(', ');
        existing.address = line || cityPincode || '';
      }

      // try to pull email from users.json if available
      const u = users.find(u => String(u.id) === String(order.buyerId));
      if (u && u.email) {
        existing.email = u.email;
      } 

      map.set(buyerId, existing);
    }

    // convert to array and sort by totalOrders desc
    let result = Array.from(map.values()).map(c => {
      c.totalSpent = Number(c.totalSpent || 0);
      // sort recent orders by date desc
      c.recentOrders.sort((a,b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      return c;
    }).sort((a,b) => b.totalOrders - a.totalOrders);

    // Merge in status from customers.json (if record exists)
    result = result.map(c => {
      const key = `${String(c.buyerId)}::${sellerId}`;
      const rec = customersMap.get(key);
      if (rec && rec.status) {
        c.status = rec.status;
      } else {
        // keep whatever we set earlier or default to 'Active'
        c.status = c.status || 'Active';
      }
      return c;
    });

    return res.json(result);
  } catch (err) {
    console.error('listSellerCustomers error', err);
    return res.status(500).json({ ok: false, error: 'Failed to list customers' });
  }
};

// PATCH /seller/customers/:id -> update (or create) customer status (block/unblock)
exports.updateSellerCustomerStatus = async (req, res) => {
  try {
    const buyerIdReq = String(req.params.id || '');
    const { status } = req.body || {};

    if (!status) {
      return res.status(400).json({ ok: false, error: 'Missing status' });
    }

    const sellerId = String((req.user && req.user.id) || '');

    const existing = db.prepare(`
      SELECT * FROM customer_status
      WHERE buyerId = ? AND sellerId = ?
    `).get(buyerIdReq, sellerId);

    if (!existing) {
      db.prepare(`
        INSERT INTO customer_status (buyerId, sellerId, status, createdAt)
        VALUES (?, ?, ?, ?)
      `).run(
        buyerIdReq,
        sellerId,
        status,
        new Date().toISOString()
      );
    } else {
      db.prepare(`
        UPDATE customer_status
        SET status = ?, updatedAt = ?
        WHERE buyerId = ? AND sellerId = ?
      `).run(
        status,
        new Date().toISOString(),
        buyerIdReq,
        sellerId
      );
    }

    return res.json({ ok: true, buyerId: buyerIdReq, status });
  } catch (err) {
    console.error('updateSellerCustomerStatus error', err);
    return res.status(500).json({ ok: false, error: 'Failed to update customer status' });
  }
};

// GET /seller/customers/:id  -> single customer detail for seller
exports.getSellerCustomer = async (req, res) => {
  try {
    const sellerId = String((req.user && req.user.id) || '');
    const buyerIdReq = String(req.params.id || '');

    const orders = db.prepare(`
      SELECT * FROM orders
    `).all();

    const items = db.prepare(`
      SELECT * FROM order_items
    `).all();

    const users = db.prepare(`
      SELECT * FROM users
    `).all();

    const statusRow = db.prepare(`
      SELECT * FROM customer_status
      WHERE buyerId = ? AND sellerId = ?
    `).get(buyerIdReq, sellerId);

    const matchedOrders = orders.filter(order =>
      String(order.buyerId) === buyerIdReq &&
      items.some(it =>
        it.orderId === order.orderId &&
        sellerMatches(it.sellerId || '', sellerId)
      )
    );

    if (!matchedOrders.length) {
      return res.status(404).json({ ok:false, error: 'Customer not found for this seller' });
    }

    const customer = {
      buyerId: buyerIdReq,
      name: matchedOrders.find(o => o.fullName)?.fullName || '',
      email: (users.find(u => String(u.id) === buyerIdReq) || {}).email || '',
      phone: matchedOrders.find(o => o.phone)?.phone || '',
      address:
        matchedOrders.find(o => o.addressLine)?.addressLine ||
        [matchedOrders[0].city, matchedOrders[0].pincode].filter(Boolean).join(', ') ||
        '',
      totalOrders: matchedOrders.length,
      totalSpent: matchedOrders.reduce((s,o) => s + Number(o.subtotal || o.grand || 0), 0),
      orders: matchedOrders.map(o => ({
        orderId: o.orderId,
        createdAt: o.createdAt,
        totals: {
          subtotal: o.subtotal,
          delivery: o.delivery,
          grand: o.grand
        },
        items: items.filter(it =>
          it.orderId === o.orderId &&
          sellerMatches(it.sellerId || '', sellerId)
        )
      })),
      status: (statusRow && statusRow.status) ? statusRow.status : 'Active'
    };

    customer.orders.sort((a,b) => new Date(b.createdAt||0) - new Date(a.createdAt||0));

    return res.json(customer);
  } catch (err) {
    console.error('getSellerCustomer error', err);
    return res.status(500).json({ ok:false, error: 'Failed to get customer' });
  }
};