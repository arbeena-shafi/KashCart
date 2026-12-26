// backend/seller/controllers/productsController.js
// Minimal JSON-file backed products controller for development (no DB yet).
// Uses async fs read/write and returns/accepts product objects with fields:
// { id, name, description, category, unit, price, stock, status, image_url, created_at, updated_at }

const path = require('path');
const fs = require('fs').promises;
const { sellerIdEquals, getActingSellerId } = require('../utils/ids');
const db = require('../../db');
const DATA_FILE = path.join(__dirname, '..', '..', 'data', 'products.json');

// --- category mapping utility (use the Scripts/CategoryUtils you created) ---
// use central backend category utils
const { CATEGORY_MAP, toSlug, toCustomerLabel, normalizeCategoryForStorage } = require('../../utils/categoryUtils');

// helper: read array from file
async function readProducts() {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (err) {
    if (err.code === 'ENOENT') {
      // if file doesn't exist, create empty file
      await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
      await fs.writeFile(DATA_FILE, '[]', 'utf8');
      return [];
    }
    throw err;
  }
}

// helper: write array to file
async function writeProducts(list) {
  await fs.writeFile(DATA_FILE, JSON.stringify(list, null, 2), 'utf8');
}

// generate consistent id
function makeId(products) {
  if (!Array.isArray(products) || products.length === 0) return 'p-1';

  const maxId = products.reduce((max, p) => {
    if (!p || !p.id) return max;

    // extract number safely from formats like "p-12", "12", etc.
    const match = String(p.id).match(/\d+/);
    const num = match ? parseInt(match[0], 10) : NaN;

    return (!isNaN(num) && num > max) ? num : max;
  }, 0);

  return `p-${maxId + 1}`;
}

function getRequesterIdentity(req) {
  const sess = (req.session && req.session.user) || null;
  const headerId = req.headers['x-user-id'];
  const headerEmail = req.headers['x-user-email'];

  const sellerId = headerId || (sess && sess.id) || null;
  const sellerEmail = headerEmail || (sess && sess.email) || null;

  const out = {};
  if (sellerId) out.sellerId = String(sellerId);
  if (sellerEmail) out.sellerEmail = String(sellerEmail);
  return out;
}

function productOwnedByRequester(product, requester) {
  if (!product || !Array.isArray(product.sellers)) return false;

  // ID-based check (handles "2" vs "S2")
  if (requester.sellerId) {
    return product.sellers.some(s => sellerIdEquals(s.sellerId, requester.sellerId));
  }

  // Email-based check
  if (requester.sellerEmail) {
    return product.sellers.some(s =>
      String(s.sellerEmail) === String(requester.sellerEmail) ||
      String(s.sellerName) === String(requester.sellerEmail)
    );
  }

  return false;
}

// moved normalizeSellerId helper function here for reuse
function normalizeSellerId(id) {
  if (!id) return null;
  const num = String(id).match(/\d+/);
  return num ? num[0] : null;
}

// normalize product id (handles "p-123", "123", 123)
function normalizeProductId(id) {
  if (id === null || id === undefined) return "";
  const str = String(id).trim();
  const match = str.match(/\d+/);
  return match ? match[0] : str;
}

// GET /seller/products
async function listProducts(req, res) {
  try {
    // Fetch from DB instead of JSON
    const products = db.prepare(`SELECT * FROM products`).all();
    const sellers = db.prepare(`SELECT * FROM product_sellers`).all();

    // attach sellers to each product
    let all = products.map(p => {
      // FIX: product_sellers.productId is stored like "p-123", so normalize both sides
      const productSellers = sellers.filter(s => {
        const sellerPidMatch = String(s.productId || '').match(/(\d+)/);
        const sellerPid = sellerPidMatch ? Number(sellerPidMatch[1]) : null;
        return sellerPid === Number(p.id);
      });

      return {
        ...p,
        id: `p-${p.id}`,
        category: toCustomerLabel(p.category), // ⭐ THIS FIX
        sellers: productSellers
      };
    });
    // optional query filters: search, category, status
    // start with full list
    let out = all;

    // If the request contains x-user-id or x-user-email, filter to products that include that seller.
    // This enforces "seller sees only their products" on the server-side (dev/mock auth).
    const sess = (req.session && req.session.user) || null;
    const reqUserId = req.headers['x-user-id'] || (sess && sess.id);
    const reqUserEmail = req.headers['x-user-email'] || (sess && sess.email);

    if (reqUserId || reqUserEmail) {
      out = out.filter(p => {
        if (!Array.isArray(p.sellers)) return false;
        return p.sellers.some(s =>
          (reqUserId && sellerIdEquals(s.sellerId, reqUserId)) ||
          (reqUserEmail && (String(s.sellerEmail) === String(reqUserEmail) || String(s.sellerName) === String(reqUserEmail)))
        );
      });
    }

    // query filters: search, category, status (applied after seller filter)
    const { search, category, status } = req.query;
    if (search) {
      const q = String(search).toLowerCase();
      out = out.filter(p => (p.name && p.name.toLowerCase().includes(q)) || (p.description && p.description.toLowerCase().includes(q)));
    }
    if (category) {
      const q = String(category).trim();
      const qSlug = toSlug(q);
      out = out.filter(p => {
        const stored = String(p.category || '').trim();
        if (stored === qSlug) return true;
        if (stored.toLowerCase() === q.toLowerCase()) return true;
        const customerLabel = toCustomerLabel(stored);
        if (String(customerLabel).toLowerCase() === q.toLowerCase()) return true;
        return false;
      });
    }
    // add-status-filter: paste here
    if (status) {
      const s = String(status).toLowerCase().trim();
      out = out.filter(p => String(p.status || '').toLowerCase().trim() === s);
    }
    return res.json(out);
  } catch (err) {
    console.error('listProducts error', err);
    return res.status(500).json({ error: 'Server error listing products' });
  }
}

// GET /seller/products/:id
async function getProduct(req, res) {
  try {
    // Fetch from DB instead of JSON
    const rawId = String(req.params.id || "");
    const numericIdMatch = rawId.match(/(\d+)/);
    const productId = numericIdMatch ? Number(numericIdMatch[1]) : null;

    if (!productId) {
      return res.status(400).json({ error: 'Invalid product ID' });
    }

    const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId);

    if (!product) return res.status(404).json({ error: 'Product not found' });

    const sellers = db.prepare(`SELECT * FROM product_sellers`).all().filter(s => {
      const sellerPidMatch = String(s.productId || '').match(/(\d+)/);
      const sellerPid = sellerPidMatch ? Number(sellerPidMatch[1]) : null;
      return sellerPid === productId;
    });

    const result = {
      ...product,
      id: `p-${product.id}`,
      category: toCustomerLabel(product.category), // ⭐ FIX
      sellers
    };

    return res.json(result);
  } catch (err) {
    console.error('getProduct error', err);
    return res.status(500).json({ error: 'Server error fetching product' });
  }
}

// POST /seller/products  (expects multipart/form-data or JSON)
// For now we accept JSON body fields; image upload handling will be added later.
// This version records seller ownership from x-user-id (dev) or req.user if present.
// POST /seller/products  (create or add-seller)
async function createProduct(req, res) {
  try {
    const data = req.body || {};

    // ✅ Handle uploaded image (multipart/form-data)
    if (req.file && req.file.buffer) {
      const base64 = req.file.buffer.toString('base64');
      data.image_url = `data:${req.file.mimetype};base64,${base64}`;
    }

    const actingSellerId = getActingSellerId(req);
    const cleanSellerId = normalizeSellerId(actingSellerId);

    if (!cleanSellerId) {
      return res.status(400).json({ error: "Seller ID required" });
    }

    const name = String(data.name || "").trim();
    const category = normalizeCategoryForStorage(data.category);

    if (!name || !category) {
      return res.status(400).json({ error: "Missing name or category" });
    }

    // 🔍 Check if product exists (same name + category)
    const existing = db.prepare(`
      SELECT * FROM products
      WHERE LOWER(name) = LOWER(?) AND category = ?
    `).get(name, category);

    let productId;

    if (existing) {
      productId = existing.id;
    } else {
      // ➕ Create new product
      const result = db.prepare(`
        INSERT INTO products (name, description, category, image_url, status, unit)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        name,
        data.description || "",
        category,
        data.image_url || null,
        data.status || "available",
        data.unit || "unit"
      );

      productId = result.lastInsertRowid;
    }

    // 🔍 Check if seller already exists for this product
    const existingSeller = db.prepare(`
      SELECT * FROM product_sellers
      WHERE productId = ? AND sellerId = ?
    `).get(`p-${productId}`, cleanSellerId);

    if (existingSeller) {
      // 🔄 Update seller
      db.prepare(`
        UPDATE product_sellers
        SET price = ?, stock = ?
        WHERE productId = ? AND sellerId = ?
      `).run(
        data.price !== undefined ? Number(data.price) : existingSeller.price,
        data.stock !== undefined ? Number(data.stock) : existingSeller.stock,
        `p-${productId}`,
        cleanSellerId
      );
    } else {
      // ➕ Insert seller
      db.prepare(`
        INSERT INTO product_sellers (productId, sellerId, sellerName, price, stock)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        `p-${productId}`,
        cleanSellerId,
        data.sellerName || `Seller ${cleanSellerId}`,
        data.price !== undefined ? Number(data.price) : null,
        data.stock !== undefined ? Number(data.stock) : 0
      );
    }

    // ✅ Return updated product
    const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId);
    const sellers = db.prepare(`SELECT * FROM product_sellers WHERE productId = ?`).all(`p-${productId}`);

    return res.status(200).json({
      ...product,
      id: `p-${product.id}`,
      sellers
    });

  } catch (err) {
    console.error("createProduct error:", err);
    return res.status(500).json({ error: "Server error creating product" });
  }
}

// PUT /seller/products/:id
// Updates the product and keeps the sellers[] entry for the acting seller in sync.
async function updateProduct(req, res) {
  try {
    // Update using DB instead of JSON
    const rawId = String(req.params.id || "");
    const match = rawId.match(/(\d+)/);
    const productId = match ? Number(match[1]) : null;

    if (!productId) {
      return res.status(400).json({ error: 'Invalid product ID' });
    }

    const data = req.body || {};

    // ✅ Handle uploaded image (multipart/form-data)
    if (req.file && req.file.buffer) {
      const base64 = req.file.buffer.toString('base64');
      data.image_url = `data:${req.file.mimetype};base64,${base64}`;
    }

    // check product exists
    const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId);
    if (!existing) return res.status(404).json({ error: 'Product not found' });

    // update product table
    db.prepare(`
      UPDATE products SET
        name = ?,
        description = ?,
        category = ?,
        status = ?,
        image_url = ?,
        unit = ?
      WHERE id = ?
    `).run(
      data.name ?? existing.name,
      data.description ?? existing.description,
      data.category ? normalizeCategoryForStorage(data.category) : existing.category,
      data.status ?? existing.status,
      data.image_url !== undefined ? data.image_url : existing.image_url,
      data.unit ?? existing.unit,
      productId
    );

    // handle seller entry
    const sellerId = getActingSellerId(req);

    if (sellerId) {
      const cleanSellerId = normalizeSellerId(sellerId);

      const existingSeller = db.prepare(`
        SELECT * FROM product_sellers WHERE productId = ? AND sellerId = ?
      `).get(`p-${productId}`, cleanSellerId);

      if (existingSeller) {
        db.prepare(`
          UPDATE product_sellers SET
            price = ?,
            stock = ?
          WHERE productId = ? AND sellerId = ?
        `).run(
          data.price !== undefined ? Number(data.price) : existingSeller.price,
          data.stock !== undefined ? Number(data.stock) : existingSeller.stock,
          `p-${productId}`,
          cleanSellerId
        );
      } else {
        db.prepare(`
          INSERT INTO product_sellers (productId, sellerId, sellerName, price, stock)
          VALUES (?, ?, ?, ?, ?)
        `).run(
          `p-${productId}`,
          cleanSellerId,
          data.sellerName || `Seller ${cleanSellerId}`,
          data.price !== undefined ? Number(data.price) : null,
          data.stock !== undefined ? Number(data.stock) : 0
        );
      }
    }

    // return updated product with sellers
    const updatedProduct = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId);
    const sellers = db.prepare(`SELECT * FROM product_sellers WHERE productId = ?`).all(`p-${productId}`);

    return res.json({
      ...updatedProduct,
      id: `p-${updatedProduct.id}`,
      sellers
    });
  } catch (err) {
    console.error('updateProduct error', err);
    return res.status(500).json({ error: 'Server error updating product' });
  }
}

// DELETE /seller/products/:id
async function deleteProduct(req, res) {
  try {
    const rawId = String(req.params.id || "");
    const match = rawId.match(/(\d+)/);
    const productId = match ? Number(match[1]) : null;

    if (!productId) {
      return res.status(400).json({ error: "Invalid product ID" });
    }

    const sellerId = getActingSellerId(req);
    const cleanSellerId = normalizeSellerId(sellerId);

    if (!cleanSellerId) {
      return res.status(400).json({ error: "Seller ID required" });
    }

    // ❌ Remove ONLY this seller
    db.prepare(`
      DELETE FROM product_sellers
      WHERE productId = ? AND sellerId = ?
    `).run(`p-${productId}`, cleanSellerId);

    // 🧹 If no sellers remain, delete the product as well
    const remaining = db.prepare(`
      SELECT COUNT(*) as count FROM product_sellers WHERE productId = ?
    `).get(`p-${productId}`);

    if (remaining.count === 0) {
      db.prepare(`DELETE FROM products WHERE id = ?`).run(productId);
    }

    return res.json({ success: true, message: "Product removed for this seller" });

  } catch (err) {
    console.error("deleteProduct error:", err);
    return res.status(500).json({ error: "Server error deleting product" });
  }
}
// GET /seller/products/search?name=
async function searchProductByName(req, res) {
  try {
    const name = String(req.query.name || '').trim().toLowerCase();
    if (!name) return res.json(null);

    const products = db.prepare(`SELECT * FROM products`).all();

    // find first similar match
    const match = products.find(p =>
      String(p.name || '').toLowerCase().includes(name)
    );

    if (!match) return res.json(null);

    // attach sellers (same logic as list)
    const sellers = db.prepare(`SELECT * FROM product_sellers`).all().filter(s => {
      const sellerPidMatch = String(s.productId || '').match(/(\d+)/);
      const sellerPid = sellerPidMatch ? Number(sellerPidMatch[1]) : null;
      return sellerPid === Number(match.id);
    });

    return res.json({
      ...match,
      id: `p-${match.id}`,
      category: toCustomerLabel(match.category),
      sellers
    });

  } catch (err) {
    console.error('searchProductByName error', err);
    return res.status(500).json({ error: 'Search failed' });
  }
}
module.exports = {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  searchProductByName,
};