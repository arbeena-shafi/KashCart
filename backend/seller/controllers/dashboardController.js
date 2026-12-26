// backend/seller/controllers/dashboardController.js
const fs = require('fs');
const path = require('path');
const { getActingSellerId } = require('../utils/ids');

// Helpers
function safeReadJson(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.warn('safeReadJson failed for', filePath, err && err.message);
    return [];
  }
}

function generateMonthKeysFromRange(days) {
  // return array of month keys covering the last `days` days until today (inclusive)
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - days + 1);

  // produce months from start->end (YYYY-MM)
  const keys = [];
  const cur = new Date(start.getFullYear(), start.getMonth(), 1);
  const endMonth = new Date(end.getFullYear(), end.getMonth(), 1);
  while (cur <= endMonth) {
    keys.push(`${cur.getFullYear()}-${String(cur.getMonth()+1).padStart(2,'0')}`);
    cur.setMonth(cur.getMonth() + 1);
  }
  return keys;
}

function mapStatusToBucket(status) {
  if (!status) return 'processing';
  const s = String(status).toLowerCase();

  if (s.includes('fulfilled') || s.includes('delivered') || s.includes('completed')) {
    return 'delivered';
  }

  if (s.includes('ship')) {
    return 'shipped';
  }

  if (s.includes('refund') || s.includes('cancel')) {
    return 'refunded';
  }

  if (s.includes('placed') || s.includes('pending') || s.includes('processing')) {
    return 'processing';
  }

  return 'processing';
}

exports.getDashboard = (req, res) => {
  try {
    //get sellerId
    const sellerId = getActingSellerId(req);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    // parse range param (days)
    const rangeDays = Math.max(1, parseInt(String(req.query.range || '30'), 10) || 30);

    // read orders (and optionally products) from db
    const db = require('../../db');

    const orders = db.prepare(`SELECT * FROM orders`).all();
    const items = db.prepare(`SELECT * FROM order_items`).all();

    let products = [];
    try {
      products = db.prepare(`SELECT * FROM products`).all();
    } catch (e) {
      products = [];
    }

    // build items lookup per order
    const itemsByOrder = {};
    items.forEach(it => {
      if (!itemsByOrder[it.orderId]) itemsByOrder[it.orderId] = [];
      itemsByOrder[it.orderId].push(it);
    });

    const now = new Date();
    const rangeStart = new Date();
    rangeStart.setDate(now.getDate() - rangeDays + 1);

    // initialize aggregates
    let totalSales = 0;
    let totalOrders = 0;
    let totalRefunds = 0;
    // Create series keys: if the requested range is reasonably small (<= 90 days),
    // prefer a daily series (YYYY-MM-DD). Otherwise fall back to month keys (YYYY-MM).
    let series = { labels: [], data: [] };

    if (rangeDays <= 90) {
      // daily keys for the last `rangeDays` days (oldest -> newest)
      const keys = [];
      for (let i = rangeDays - 1; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        keys.push(`${yyyy}-${mm}-${dd}`); // e.g. "2025-09-25"
      }
      series.labels = keys;
      series.data = keys.map(() => 0);
    } else {
      // monthly fallback (existing behavior)
      const monthlyKeys = generateMonthKeysFromRange(rangeDays);
      series.labels = monthlyKeys;
      series.data = monthlyKeys.map(() => 0);
    }

    const payments = { card:0, upi:0, cod:0, wallet:0, other:0 };

    const productAgg = {}; // productId -> { productId, name, units, revenue }
    const customerAgg = {}; // buyerId -> { buyerId, name, orders, spent }

    const recentOrders = [];
    const buyersInRangeForSeller = new Set();  // unique buyers who bought from me in the selected range
    const buyers7ForSeller = new Set();        // unique buyers who bought from me in the last 7 days

    // ordersByStatus for dashboard donut
    const ordersByStatus = { delivered:0, shipped:0, refunded:0, processing:0 };

    // iterate orders
    (orders || []).forEach(o => {
      // parse createdAt; fallback to now if missing
      const created = o.createdAt ? new Date(o.createdAt) : new Date();
      const oItems = itemsByOrder[o.orderId] || [];
      const hasMine = oItems.some(it => String(it.sellerId) === String(sellerId));
      // consider only orders in the requested range for most aggregates
      if (created >= rangeStart && created <= now && hasMine) {
        // Sum ONLY this seller's lines for this order
        let myOrderTotal = 0;
        if (oItems.length) {
          oItems.forEach(it => {
            if (String(it.sellerId) === String(sellerId)) {
              const qty = Number(it.quantity || it.qty || 0) || 0;
              const price = Number(it.price || it.unitPrice || it.rate || 0) || 0;
              myOrderTotal += qty * price;
            }
          });
        }
        if (myOrderTotal > 0) {
          totalSales += myOrderTotal;
          totalOrders += 1; // count the order once if it contains any of my items
        }

        // refunds: treat status string containing 'refund' or payment/refunded fields
        const s = String(o.status || '').toLowerCase();
        if (s.includes('refund') || s.includes('refunded')) {
          totalRefunds += myOrderTotal; // only this seller’s portion
        }

        // bucket into the appropriate series (daily or monthly depending on `series.labels`)
        if (created && myOrderTotal > 0) {
          // try day key first (YYYY-MM-DD)
          const y = created.getFullYear();
          const m = String(created.getMonth() + 1).padStart(2, '0');
          const d = String(created.getDate()).padStart(2, '0');
          const dayKey = `${y}-${m}-${d}`;

          // month key fallback
          const monthKey = `${y}-${m}`;

          const dayIdx = series.labels.indexOf(dayKey);
          if (dayIdx >= 0) {
            series.data[dayIdx] += myOrderTotal;
          } else {
            const monIdx = series.labels.indexOf(monthKey);
            if (monIdx >= 0) {
              series.data[monIdx] += myOrderTotal;
            }
          }
        }
        // payments (seller-scoped)
        const p = (o.payment || 'other').toString().toLowerCase();
        if (payments.hasOwnProperty(p)) payments[p] += 1; else payments.other += 1;

        // product aggregation (only this seller's lines)
        if (oItems.length) {
          oItems.forEach(it => {
            if (String(it.sellerId) !== String(sellerId)) return;
            const pid = it.productId || it.product_id || it.id || ('unknown-' + (it.name||''));
            const name = it.name || it.productName || 'Product';
            const qty = Number(it.quantity || it.qty || 0) || 0;
            const price = Number(it.price || it.unitPrice || it.rate || 0) || 0;
            if (!productAgg[pid]) productAgg[pid] = { productId: pid, name, units: 0, image: it.image || null, revenue: 0 };
            productAgg[pid].units += qty;
            productAgg[pid].revenue += (qty * price);
          });
        }

        // customer aggregation — only if this order includes MY items
        if (hasMine) {
          const bid = String(o.buyerId || o.buyer_id || (o.address && o.address.buyerId) || (o.address && o.address.phone) || 'unknown');
          const cname = (o.address && o.address.fullName) || o.customerName || o.buyerName || ('buyer-' + bid);
          if (!customerAgg[bid]) customerAgg[bid] = { buyerId: bid, name: cname, orders: 0, spent: 0 };
          customerAgg[bid].orders += 1;
          customerAgg[bid].spent += myOrderTotal; // only this seller’s portion of the order

          // mark buyer as my customer in the selected range
          buyersInRangeForSeller.add(bid);
        }

        // ordersByStatus
        if (hasMine) {
          const bucket = mapStatusToBucket(o.status);
          ordersByStatus[bucket] = (ordersByStatus[bucket] || 0) + 1;
        }
      }

      // collect recent orders only if they include THIS seller’s items
      if (hasMine) {
        // compute seller-specific total for this order (for recent list)
        let myTotalForRecent = 0;
        if (oItems.length) {
          oItems.forEach(it => {
            if (String(it.sellerId) === String(sellerId)) {
              const qty = Number(it.quantity || it.qty || 0) || 0;
              const price = Number(it.price || it.unitPrice || it.rate || 0) || 0;
              myTotalForRecent += qty * price;
            }
          });
        }
        recentOrders.push({
          orderId: o.orderId || o.id || '',
          buyerId: o.buyerId || o.buyer_id || '',
          customerName: (o.address && o.address.fullName) || o.customerName || '',
          contact: (o.address && o.address.phone) || '',
          total: myTotalForRecent,
          payment: o.payment || '',
          status: o.status || '',
          createdAt: o.createdAt || null,
          flagged: !!o.flagged
        });
      }
    });

    // transform topProducts/topCustomers
    const topProducts = Object.values(productAgg)
      .sort((a,b) => b.revenue - a.revenue)
      .slice(0, 10);

    const topCustomers = Object.values(customerAgg)
      .sort((a,b) => b.spent - a.spent)
      .slice(0, 10);

    // finalize stats
    const aov = totalOrders ? Math.round(totalSales / totalOrders) : 0;

    // recent orders: last 6 by createdAt desc
    recentOrders.sort((a,b) => {
      const da = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const db = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return db - da;
    });
    const recent = recentOrders.slice(0, 6);

    // Count products for this seller from product_sellers table
    let totalProducts = 0;

    try {
      const result = db.prepare(`
        SELECT COUNT(DISTINCT productId) as count
        FROM product_sellers
        WHERE sellerId = ?
      `).get(sellerId);

      totalProducts = result.count;
    } catch (e) {
      totalProducts = 0;
    }

    // Low stock for this seller only (query seller-specific stock from product_sellers)
    let lowStockItems = 0;

    try {
      const result = db.prepare(`
        SELECT COUNT(*) as count
        FROM product_sellers
        WHERE sellerId = ?
        AND stock IS NOT NULL
        AND CAST(stock AS INTEGER) <= 5
        AND (status IS NULL OR status != 'inactive')
      `).get(sellerId);

      lowStockItems = result.count;
    } catch (e) {
      lowStockItems = 0;
    }
    const totalCustomersCount = buyersInRangeForSeller.size; // only buyers who bought from THIS seller in-range

    // Build response consistent with reports/dashboard expectations
    const response = {
      stats: {
        sales: Math.round(totalSales),
        orders: totalOrders,
        aov: aov,
        refunds: Math.round(totalRefunds),
        totalProducts: totalProducts,
        lowStockItems: lowStockItems,
        totalCustomers: totalCustomersCount
      },
      sales: {
        labels: series.labels,
        data: series.data
      },
      status: {
        delivered: ordersByStatus.delivered || 0,
        shipped: ordersByStatus.shipped || 0,
        refunded: ordersByStatus.refunded || 0,
        processing: ordersByStatus.processing || 0
      },
      quickSummary: {
        todaysRevenue: null, // compute below
        avgOrderValue: aov,
        lowStockItems: lowStockItems,
        newCustomers7d: 0
      },
      topProducts,
      topCustomers,
      recentOrders: recent
    };

    // compute today's revenue — THIS seller only
    const todayStart = new Date();
    todayStart.setHours(0,0,0,0);
    let todaysRevenue = 0;
    orders.forEach(o => {
      const created = o.createdAt ? new Date(o.createdAt) : null;
      if (!created || created < todayStart) return;

      // sum only this seller's lines for "today"
      const oItemsToday = itemsByOrder[o.orderId] || [];
      let myToday = 0;
      if (oItemsToday.length) {
        oItemsToday.forEach(it => {
          if (String(it.sellerId) === String(sellerId)) {
            const qty = Number(it.quantity || it.qty || 0) || 0;
            const price = Number(it.price || it.unitPrice || it.rate || 0) || 0;
            myToday += qty * price;
          }
        });
      }
      todaysRevenue += myToday;
    });
    response.quickSummary.todaysRevenue = Math.round(todaysRevenue);

    // new customers in last 7 days (unique buyerId) — THIS seller only
    const sevenStart = new Date();
    sevenStart.setDate(now.getDate() - 7);
    orders.forEach(o => {
      const created = o.createdAt ? new Date(o.createdAt) : null;
      const oItems7 = itemsByOrder[o.orderId] || [];
      const hasMine7 = oItems7.some(it => String(it.sellerId) === String(sellerId));
      if (created && created >= sevenStart && hasMine7) {
        const bid = String(o.buyerId || o.buyer_id || '');
        if (bid) buyers7ForSeller.add(bid);
      }
    });
    response.quickSummary.newCustomers7d = buyers7ForSeller.size;

    // --- compute percent change vs previous period (same length as rangeDays) ---
    // Sum totals for current range (we already accumulated totalSales/totalOrders for rangeDays)
    // To compute previous period, walk orders and sum those between prevStart .. prevEnd
    const prevEnd = new Date(rangeStart.getTime() - 1); // day before rangeStart
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevEnd.getDate() - (rangeDays - 1));

    let prevSales = 0;
    let prevOrders = 0;
    const prevCustomersForSeller = new Set();

    (orders || []).forEach(o => {
      const created = o.createdAt ? new Date(o.createdAt) : null;
      if (!created) return;
      if (created >= prevStart && created <= prevEnd) {
        // sum only this seller’s lines in the previous window
        const oItemsPrev = itemsByOrder[o.orderId] || [];
        let myPrev = 0;
        if (oItemsPrev.length) {
          oItemsPrev.forEach(it => {
            if (String(it.sellerId) === String(sellerId)) {
              const qty = Number(it.quantity || it.qty || 0) || 0;
              const price = Number(it.price || it.unitPrice || it.rate || 0) || 0;
              myPrev += qty * price;
            }
          });
        }
        if (myPrev > 0) {
          prevSales += myPrev;
          prevOrders += 1;
          const bid = String(o.buyerId || o.buyer_id || '');
          if (bid) prevCustomersForSeller.add(bid);
        }
      }
    });

    function pctChange(prev, curr) {
      // If both zero, show neutral 0
      if (!prev && !curr) return 0;
      // If there was no previous period value, return null so frontend can keep default markup.
      if (!prev) return null;
      // regular percent change to one decimal place
      return Math.round(((curr - prev) / Math.abs(prev)) * 100 * 10) / 10;
    }

    // attach deltas into stats (so frontend can render them)
    response.stats.salesPctChange = pctChange(prevSales, response.stats.sales);
    response.stats.ordersPctChange = pctChange(prevOrders, response.stats.orders);
    response.stats.customersPctChange = pctChange(prevCustomersForSeller.size, response.stats.totalCustomers || 0);    
    // products rarely change quickly; if you want, compute product change (optional)
    // response.stats.productsPctChange = 0;

    // done - return response

    return res.json(response);
  } catch (err) {
    console.error('dashboard controller error', err && err.stack);
    return res.status(500).json({ error: 'Could not compute dashboard' });
  }
};