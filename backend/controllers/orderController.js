// backend/controllers/orderController.js
const path = require("path");
const fs = require("fs").promises;
const db = require("../db");

const ORDERS_FILE = path.join(__dirname, "..", "data", "orders.json");

const { readJsonSafe } = require("../utils/fileUtils");
const DATA_DIR = path.join(__dirname, "..", "data");
const CUSTOMERS_FILE = path.join(DATA_DIR, "customers.json");

// helper to compare seller ids like "2" or "s2"
function sellerMatches(itemSellerId, userId) {
  if (!itemSellerId) return false;
  const s = String(itemSellerId);
  const uid = String(userId);
  if (s === uid) return true;
  if (s === `s${uid}`) return true;
  return false;
}

function normalizeSellerId(id) {
  if (!id) return null;
  const match = String(id).match(/\d+/);
  return match ? match[0] : null;
}

/// helper: normalize order id for consistent comparisons
function normalizeOrderId(id) {
  if (!id && id !== 0) return "";
  // ensure id is a string, trim whitespace
  let s = String(id).trim();
  // remove leading '#' and common KASH- prefix, keep the rest
  s = s.replace(/^#/, "");
  s = s.replace(/^KASH-/, "");
  // collapse spaces (just in case) and return normalized form
  s = s.replace(/\s+/g, "");
  return s;
}

//read orders from db
async function readOrdersFile() {
  try {
    const orders = db.prepare(`
      SELECT * FROM orders ORDER BY createdAt DESC
    `).all();

    const items = db.prepare(`
      SELECT * FROM order_items
    `).all();

    // attach items to orders
    const ordersWithItems = orders.map(order => {
      return {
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
      };
    });

    return ordersWithItems;
  } catch (err) {
    console.error("SQLite readOrders error:", err);
    return [];
  }
}

async function writeOrdersFile(arr) {
  await fs.mkdir(path.join(__dirname, "..", "data"), { recursive: true });
  await fs.writeFile(ORDERS_FILE, JSON.stringify(arr || [], null, 2), "utf8");
}

// POST /orders
exports.createOrder = async (req, res) => {
  try {
    // requireRole("buyer") middleware should prevent non-buyers, but double-check
    if (!req.user || String(req.user.role).toLowerCase() !== "buyer") {
      return res.status(403).json({ ok: false, error: "Only buyers can place orders" });
    }

    const payload = req.body || {};

    // Normalize incoming order id if present, otherwise create new KASH- id
    let rawOrderId = payload.orderId;
    if (rawOrderId) {
      // keep normalization consistent with normalizeOrderId
      rawOrderId = String(rawOrderId).replace(/^#/, "").replace(/^KASH-/, "").replace(/\s+/g, "");
      // store with KASH- prefix so saved orders are consistent (optional, choose your convention)
      rawOrderId = `KASH-${rawOrderId}`;
    } else {
      rawOrderId = "KASH-" + Date.now();
    }
    const orderId = String(rawOrderId);

    const order = {
      orderId,
      buyerId: String(req.user.id),
      items: Array.isArray(payload.cart) ? payload.cart : (payload.cart ? [payload.cart] : []),
      totals: payload.totals || { subtotal: 0, delivery: 0, grand: 0 },
      address: payload.address || {},
      payment: payload.payment || "cod",
      status: "PLACED",
      createdAt: payload.createdAt || new Date().toISOString()
    };

    // --- FLAG CHECK: mark order as flagged if buyer is blocked ---
    try {
      const customers = await readJsonSafe(CUSTOMERS_FILE, []);
      const buyerId = String(order.buyerId || "");
      // customers might store id as `id` or `buyerId` — check both
      const cust = customers.find(c => {
        if (!c) return false;
        const cid = String(c.buyerId ?? c.id ?? "");
        return cid === buyerId;
      });
      order.flagged = !!(cust && String(cust.status || "").toLowerCase() === "blocked");
    } catch (e) {
      console.warn("flag check failed:", e);
      order.flagged = false;
    }

    const orders = await readOrdersFile();

    const insufficient = [];

    // validate/normalize line items early
    for (const line of order.items || []) {
      const pid = String(line.productId || line.id || "").trim();
      const qty = Number(line.quantity || 1);
      if (!pid) {
        insufficient.push({ productId: null, reason: "Missing product id" });
        continue;
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        insufficient.push({ productId: pid, reason: `Invalid quantity: ${line.quantity}` });
        continue;
      }

      const productIdMatch = String(pid).match(/(\d+)/);
      const numericId = productIdMatch ? Number(productIdMatch[1]) : null;

      const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(numericId);

      if (!product) {
        insufficient.push({ productId: pid, reason: "Product not found" });
        continue;
      }

      // coerce numeric stock safely (defensive)
      const cleanSellerId = normalizeSellerId(line.sellerId);

      const seller = db.prepare(`
        SELECT * FROM product_sellers
        WHERE productId = ? AND sellerId = ?
      `).get(`p-${numericId}`, cleanSellerId);

      if (!seller) {
        insufficient.push({ productId: pid, reason: "Seller not found" });
        continue;
      }

      const sellerStock = Number(seller.stock || 0);

      if (sellerStock < qty) {
        insufficient.push({ productId: pid, reason: `Only ${sellerStock} left` });
        continue;
      }

      // Deduct stock from DB
      db.prepare(`
        UPDATE product_sellers
        SET stock = stock - ?
        WHERE productId = ? AND sellerId = ?
      `).run(qty, `p-${numericId}`, cleanSellerId);

      // update status if out of stock (optional safeguard)
      if (sellerStock - qty <= 0) {
        db.prepare(`
          UPDATE product_sellers
          SET status = 'out'
          WHERE productId = ? AND sellerId = ?
        `).run(`p-${numericId}`, cleanSellerId);
      }
      // optionally update seller entry status if you have such a field:
      // sellerEntry.status = sellerEntry.stock <= 0 ? 'out' : (sellerEntry.status || '');
    }

    // If any insufficiency -> reject order early with details
    if (insufficient.length) {
      return res.status(409).json({
        ok: false,
        error: "Insufficient stock",
        details: insufficient
      });
    }

    // All good => write updated products then write order.
    // Add rollback: if orders write fails after products write, restore original products.
    // no file write needed anymore (DB handles stock)
    // --- END STOCK SECTION ---
    // before pushing, check for existing orderId
    const normNew = normalizeOrderId(orderId);
    const exists = orders.some(o => normalizeOrderId(o.orderId) === normNew);
    if (exists) {
      return res.status(409).json({ ok: false, error: "Order ID already exists" });
    }
    // Insert into orders table
    db.prepare(`
      INSERT INTO orders (
        orderId, buyerId, subtotal, delivery, grand,
        fullName, phone, addressLine, city, pincode,
        payment, status, flagged, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      order.orderId,
      order.buyerId,
      order.totals.subtotal,
      order.totals.delivery,
      order.totals.grand,
      order.address.fullName,
      order.address.phone,
      order.address.addressLine,
      order.address.city,
      order.address.pincode,
      order.payment,
      order.status,
      order.flagged ? 1 : 0,
      order.createdAt
    );

    // Insert order items
    const insertItem = db.prepare(`
      INSERT INTO order_items (
        orderId, productId, name, price, quantity,
        sellerId, sellerName, image
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of order.items) {
      const cleanSellerId = normalizeSellerId(item.sellerId);

      // fetch store name from seller_settings
      const store = db.prepare(`
        SELECT store_name FROM seller_settings WHERE seller_id = ?
      `).get(cleanSellerId);

      const finalName =
        store?.store_name ||
        item.sellerName ||
        `Seller ${cleanSellerId}`;

      insertItem.run(
        order.orderId,
        item.productId,
        item.name,
        item.price,
        item.quantity,
        cleanSellerId,
        finalName,
        item.image
      );
    }

    // Return the saved order so clients can render immediately and cache locally
    return res.status(201).json(order);
  } catch (e) {
    console.error("createOrder error:", e);
    return res.status(500).json({ ok: false, error: "Failed to create order" });
  }
};

// GET /orders
exports.listOrders = async (req, res) => {
  try {
    const orders = await readOrdersFile();
    const role = String((req.user && req.user.role) || "").toLowerCase();

    if (role === "admin") {
      return res.json(orders);
    }

    if (role === "buyer") {
      const buyerId = String(req.user.id);
      const filtered = orders.filter(o => String(o.buyerId) === buyerId);
      return res.json(filtered);
    }

    if (role === "seller") {
      const sellerId = String(req.user.id);
      const filtered = orders.filter(o => {
        if (!Array.isArray(o.items)) return false;
        return o.items.some(item => {
          const sid = item.sellerId || item.seller_id || item.seller || "";
          return sellerMatches(sid, sellerId);
        });
      });
      return res.json(filtered);
    }

    return res.json([]);
  } catch (e) {
    console.error("listOrders error:", e);
    return res.status(500).json({ ok: false, error: "Failed to list orders" });
  }
};

// GET /orders/:id
exports.getOrder = async (req, res) => {
  try {
    const id = req.params.id;
    const orders = await readOrdersFile();
    const normReqId = normalizeOrderId(id);
    const found = orders.find(o => normalizeOrderId(o.orderId) === normReqId);    
    if (!found) return res.status(404).json({ ok: false, error: "Order not found" });
    const role = String((req.user && req.user.role) || "").toLowerCase();

    if (role === "admin") {
      return res.json(found);
    }

    if (role === "buyer") {
      if (String(found.buyerId) === String(req.user.id)) {
        return res.json(found);
      }
      return res.status(403).json({ ok: false, error: "Forbidden: buyers can only access their own orders" });
    }

    if (role === "seller") {
      const sellerId = String(req.user.id);
      const items = Array.isArray(found.items) ? found.items : [];
      const sellerInItems = items.some(item => {
        const sid = item.sellerId || item.seller_id || item.seller || "";
        return sellerMatches(sid, sellerId);
      });
      if (sellerInItems) return res.json(found);
      return res.status(403).json({ ok: false, error: "Forbidden: seller not associated with this order" });
    }

    return res.status(403).json({ ok: false, error: "Forbidden" });
  } catch (e) {
    console.error("getOrder error:", e);
    return res.status(500).json({ ok: false, error: "Failed to get order" });
  }
};