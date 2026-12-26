// seller/controllers/reportsController.js
const path = require('path');
const fs = require('fs').promises;
const { getActingSellerId } = require('../utils/ids');

const ORDERS_FILE = path.join(__dirname, '..', '..', 'data', 'orders.json');

// Helper: parse ISO date safely
function toDate(d) {
  if (!d) return null;
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? null : dt;
}

function canonicalPaymentKey(p) {
  if (!p) return 'other';
  const t = String(p).toLowerCase();
  if (t === 'cod' || t === 'cash' || t.includes('cash')) return 'cod';
  if (t.includes('upi')) return 'upi';
  if (t.includes('card') || t.includes('credit') || t.includes('debit') || t.includes('netbank')) return 'card';
  if (t.includes('paytm') || t.includes('wallet') || t.includes('phonepe') || t.includes('google') || t.includes('razorpay')) return 'wallet';
  return 'other';
}

function monthKeyUTC(dt) {
  // return YYYY-MM for grouping by month (UTC)
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

async function readOrders() {
  try {
    const raw = await fs.readFile(ORDERS_FILE, 'utf8');
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

// GET /seller/reports?range=365
exports.getReports = async (req, res) => {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    let rangeDays = Number(req.query.range || 365) || 365;
    rangeDays = Math.min(Math.max(rangeDays, 1), 1095); // 1..1095 days
    const now = new Date();
    const since = new Date(now.getTime() - (rangeDays * 24 * 60 * 60 * 1000));

    const db = require('../../db');

    const orders = db.prepare(`
      SELECT * FROM orders
    `).all();

    const items = db.prepare(`
      SELECT * FROM order_items
    `).all();

    // Only orders in range that include THIS seller's line items
    const inRangeMine = orders.filter(o => {
    const d = toDate(o.createdAt);
    if (!d || d < since || d > now) return false;

    return items.some(it =>
      it.orderId === o.orderId &&
      String(it.sellerId) === String(sellerId)
    );
  });

    // Aggregates (seller-scoped)
    let totalSales = 0;         // sum of THIS seller's line totals (excluding refunds)
    let orderCount = 0;         // count of orders that include THIS seller
    let refundsTotal = 0;       // sum of THIS seller's line totals on refunded/cancelled orders

    const monthly = {};         // YYYY-MM -> seller revenue for that month
    const payments = { card: 0, upi: 0, cod: 0, wallet: 0, other: 0 };

    // top aggregators
    const prodMap = new Map();  // productId -> { productId, name, units, revenue }
    const custMap = new Map();  // buyerId   -> { buyerId, name, orders, spent }

    for (const o of inRangeMine) {
      const d = toDate(o.createdAt);
      if (!d) continue;

      // Compute THIS seller's portion for the order
      let myTotal = 0;
      const orderItems = items.filter(it =>
        it.orderId === o.orderId &&
        String(it.sellerId) === String(sellerId)
      );

      for (const it of orderItems) {
        const qty = Number(it.quantity || it.qty || 0) || 0;
        const price = Number(it.price ?? it.unitPrice ?? it.rate ?? 0) || 0;
        myTotal += qty * price;

        // Top products (seller-only)
        const pid = String(it.productId || it.id || '').trim();
        if (pid) {
          const existing = prodMap.get(pid);
          if (existing) {
            existing.units += qty;
            existing.revenue += qty * price;
          } else {
            prodMap.set(pid, {
              productId: pid,
              name: it.name || it.title || '',
              units: qty,
              revenue: qty * price
            });
          }
        }
      }

      if (myTotal <= 0) continue;

      // Order status/refund handling (seller portion)
      const status = String(o.status || '').toLowerCase();
      const isRefund = status.includes('refund') || status.includes('refunded') || status.includes('returned') || status.includes('cancel');

      if (isRefund) {
        refundsTotal += myTotal;
      } else {
        totalSales += myTotal;
      }

      // Count this order once for the seller
      orderCount += 1;

      // Monthly bucket (seller portion)
      const mk = monthKeyUTC(d);
      monthly[mk] = (monthly[mk] || 0) + myTotal;

      // Payments: count occurrence by method for orders that include this seller
      const pkey = canonicalPaymentKey(o.payment);
      payments[pkey] = (payments[pkey] || 0) + 1;

      // Top customers (seller-only)
      const bid = String(o.buyerId || o.buyer_id || o.buyer || '').trim();
      if (bid) {
        const spent = isRefund ? 0 : myTotal; // don't add refunded value to "spent"
        const ex = custMap.get(bid);
        if (ex) {
          ex.orders += 1;
          ex.spent += spent;
        } else {
          custMap.set(bid, {
            buyerId: bid,
            name: o.fullName || '',
            orders: 1,
            spent
          });
        }
      }
    }

    // Top lists
    const TOP_N = 10;
    const topProducts = Array.from(prodMap.values())
      .sort((a, b) => (b.revenue - a.revenue) || (b.units - a.units))
      .slice(0, TOP_N);

    const topCustomers = Array.from(custMap.values())
      .sort((a, b) => (b.spent - a.spent) || (b.orders - a.orders))
      .slice(0, TOP_N);

    // Monthly arrays covering the whole window (UTC months)
    const labels = [];
    const data = [];
    const cur = new Date(Date.UTC(since.getUTCFullYear(), since.getUTCMonth(), 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    while (cur <= end) {
      const key = `${cur.getUTCFullYear()}-${String(cur.getUTCMonth() + 1).padStart(2, '0')}`;
      labels.push(key);
      data.push(Math.round(monthly[key] || 0));
      cur.setUTCMonth(cur.getUTCMonth() + 1);
    }

    const aov = orderCount ? Math.round(totalSales / orderCount) : 0;

    return res.json({
      stats: {
        sales: Math.round(totalSales),
        orders: Number(orderCount),
        aov: Number(aov),
        refunds: Math.round(refundsTotal)
      },
      monthly: { labels, data: data.map(n => Math.round(Number(n || 0))) },
      payments,
      topProducts,
      topCustomers
    });
  } catch (err) {
    console.error('reports error', err);
    return res.status(500).json({ error: 'Failed to generate reports' });
  }
};