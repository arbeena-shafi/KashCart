const path = require('path');
const fs = require('fs').promises;
const db = require('../../db');

// helper reused from main controller: compare "s9" vs "9" etc
function sellerMatches(itemSellerId, userId) {
  if (!itemSellerId || !userId) return false;

  const a = String(itemSellerId).trim().toLowerCase();
  const b = String(userId).trim().toLowerCase();

  // exact match
  if (a === b) return true;

  // numeric match (VERY IMPORTANT FIX)
  const numA = (a.match(/\d+/) || [null])[0];
  const numB = (b.match(/\d+/) || [null])[0];

  if (numA && numB && numA === numB) return true;

  return false;
}

async function readOrdersFromDB() {
  try {
    const orders = db.prepare(`
      SELECT * FROM orders ORDER BY createdAt DESC
    `).all();

    const items = db.prepare(`
      SELECT * FROM order_items
    `).all();

    return orders.map(order => ({
      ...order,
      items: items.filter(i => i.orderId === order.orderId),
      totals: {
        subtotal: order.subtotal,
        delivery: order.delivery,
        grand: order.grand
      },
      address: {
        fullName: order.fullName,
        phone: order.phone,
        addressLine: order.addressLine,
        city: order.city,
        pincode: order.pincode
      }
    }));
  } catch (e) {
    console.error('DB read error:', e);
    return [];
  }
}

// GET /seller/orders  -> list orders that include this seller
exports.listSellerOrders = async (req, res) => {
  try {
    const userId = String((req.user && req.user.id) || '');
    const orders = await readOrdersFromDB();

    // allow ?limit=N (default 20)
    const limit = Math.max(1, Number(req.query.limit || 20));

    // Build filtered list (same shape as before)
    const filtered = orders
      .map(o => {
        const sellerItems = (o.items || []).filter(it => sellerMatches(it.sellerId || it.seller || it.seller_id || '', userId));
        if (!sellerItems || !sellerItems.length) return null;
        const cs = db.prepare(`
  SELECT status FROM customer_status
  WHERE buyerId = ? AND sellerId = ?
`).get(o.buyerId, userId);

        const isBlocked = cs && String(cs.status).toLowerCase() === 'blocked';

        return {
          orderId: o.orderId,
          buyerId: o.buyerId,
          items: sellerItems,
          totals: o.totals,
          address: o.address,
          payment: o.payment,
          status: o.status,
          createdAt: o.createdAt,
          flagged: isBlocked
        };
      })
      .filter(Boolean);

    // Sort by createdAt descending (newest first). If createdAt missing, keep them at the end.
    filtered.sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    });

    // Apply limit
    const limited = filtered.slice(0, limit);

    return res.json(limited);
  } catch (e) {
    console.error('seller list error', e);
    return res.status(500).json({ ok:false, error: 'Failed to list seller orders' });
  }
};

// GET /seller/orders/:id -> return order only if seller is part of it
exports.getSellerOrder = async (req, res) => {
  try {
    const id = req.params.id;
    const userId = String((req.user && req.user.id) || '');
    const orders = await readOrdersFromDB();
    const norm = s => String(s || '').replace(/^#/, '').replace(/^KASH-/, '').replace(/\s+/g, '');
    const found = orders.find(o => norm(o.orderId) === norm(id));
    if (!found) return res.status(404).json({ ok:false, error: 'Order not found' });

    const sellerItems = (found.items || []).filter(it => sellerMatches(it.sellerId || it.seller || it.seller_id || '', userId));
    if (!sellerItems.length) return res.status(403).json({ ok:false, error: 'Forbidden: seller not associated' });

    const cs = db.prepare(`
  SELECT status FROM customer_status
  WHERE buyerId = ? AND sellerId = ?
`).get(found.buyerId, userId);

    const isBlocked = cs && String(cs.status).toLowerCase() === 'blocked';

    return res.json({
      orderId: found.orderId,
      buyerId: found.buyerId,
      items: sellerItems,
      totals: found.totals,
      address: found.address,
      payment: found.payment,
      status: found.status,
      createdAt: found.createdAt,
      flagged: isBlocked
    });
  } catch (e) {
    console.error('seller get error', e);
    return res.status(500).json({ ok:false, error: 'Failed to get order' });
  }
};

// PATCH /seller/orders/:id  -> seller updates order status (only if they are part of it)
// body: { status: "Shipped" } (string)
exports.updateSellerOrder = async (req, res) => {
  try {
    const rawId = String(req.params.id || '').trim();
    const userId = String((req.user && req.user.id) || '');
    const newStatus = (req.body && req.body.status) ? String(req.body.status).trim() : null;

    if (!newStatus) {
      return res.status(400).json({ ok:false, error: 'Missing status in request body' });
    }

    // normalize helper (same logic as GET)
    const norm = s => String(s || '')
      .replace(/^#/, '')
      .replace(/^KASH-/, '')
      .replace(/\s+/g, '');

    const normalizedId = norm(rawId);

    // find correct order from DB
    const allOrders = db.prepare(`SELECT * FROM orders`).all();
    const order = allOrders.find(o => norm(o.orderId) === normalizedId);

    if (!order) return res.status(404).json({ ok:false, error: 'Order not found' });

    const actualId = order.orderId;

    const items = db.prepare(`SELECT * FROM order_items WHERE orderId = ?`).all(actualId);

    const orderWithItems = {
      ...order,
      items
    };

    const sellerItems = (orderWithItems.items || []).filter(it => sellerMatches(it.sellerId || it.seller || it.seller_id || '', userId));
    if (!sellerItems.length) return res.status(403).json({ ok:false, error: 'Forbidden: seller not associated' });

    // Acceptable statuses are flexible for now. You can validate against a list if you want.
    db.prepare(`UPDATE orders SET status = ? WHERE orderId = ?`).run(newStatus, actualId);

    // --- STOCK RESTORE (DB-based) ---
    if (["cancelled", "canceled", "refunded"].includes(newStatus.toLowerCase())) {
      for (const line of sellerItems) {
        const pid = String(line.productId || "");
        const qty = Number(line.quantity || 1);

        const numericIdMatch = pid.match(/(\d+)/);
        const numericId = numericIdMatch ? Number(numericIdMatch[1]) : null;

        if (!numericId) continue;

        // restore seller stock
        db.prepare(`
          UPDATE product_sellers
          SET stock = stock + ?
          WHERE productId = ? AND sellerId = ?
        `).run(qty, `p-${numericId}`, userId);

        // optional: mark as available again if stock > 0
        db.prepare(`
          UPDATE product_sellers
          SET status = 'available'
          WHERE productId = ? AND sellerId = ? AND stock > 0
        `).run(`p-${numericId}`, userId);
      }
    }

    // Optionally: also tag item-level status for this seller's items (uncomment if you want)
    // sellerItems.forEach(si => { si.status = newStatus; });

    return res.json({ ok:true, orderId: actualId, status: newStatus });
  } catch (e) {
    console.error('seller update error', e);
    return res.status(500).json({ ok:false, error: 'Failed to update order' });
  }
};