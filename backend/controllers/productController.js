// backend/controllers/productController.js

// Controller functions

const db = require('../db');

// -- category mapping: customer-facing label -> canonical slug
// use central category utils
const { CATEGORY_MAP, toSlug, toCustomerLabel, normalizeCategoryForStorage } = require('../utils/categoryUtils');

// --- helper: normalize product ids for HTTP responses ---
function normalizeProductsForResponse(list) {
  if (!Array.isArray(list)) return [];

  return list.map(p => {
    return {
      ...p,
      id: `p-${p.id}` // 🔒 ALWAYS controlled by DB
    };
  });
}

// GET /products — return full product list with normalized ids
  const getAllProducts = async (req, res) => {
    try {
      // ✅ Read from SQLite instead of JSON
      const products = db.prepare(`
        SELECT * FROM products
      `).all();

      const sellers = db.prepare(`
        SELECT * FROM product_sellers
      `).all();

      // attach sellers to each product, normalize id to p-<number> before sellers
      let list = products.map(p => {
        const productSellers = sellers.filter(s => String(s.productId) === `p-${p.id}`);
        return {
          ...p,
          description: p.description ?? "",
          image: p.image_url || p.image || "/images/placeholder.png",
          sellers: productSellers
        };
      });

      // KEEP LOGIC (normalization + stock + status)
      let normalized = normalizeProductsForResponse(list);

      normalized = normalized.map(p => {
        try {
          const sellers = Array.isArray(p.sellers) ? p.sellers : [];

          const sellerStocks = sellers
            .map(s => (s.stock != null ? Number(s.stock) : 0))
            .filter(x => x !== null && !Number.isNaN(x));

          let derivedStock = null;
          if (sellerStocks.length) {
            derivedStock = sellerStocks.reduce((s, v) => s + v, 0);
          }

          let derivedStatus = p.status ?? null;
          if (derivedStatus === null) {
            if (sellerStocks.length) {
              const anyPositive = sellerStocks.some(s => s > 0);
              derivedStatus = anyPositive ? 'available' : 'out';
            }
          }

          return { ...p, stock: derivedStock, status: derivedStatus };
        } catch (e) {
          return p;
        }
      });

      return res.json(normalized);

    } catch (err) {
      console.error("getAllProducts DB error:", err);
      return res.status(500).json({ error: "Server error fetching products" });
    }
  };

    // Get products by category
    const getProductsByCategory = async (req, res) => {
      try {
        const raw = String(req.params.category || "").trim();
        if (!raw) return res.json([]);

        const reqSlug = toSlug(raw);

        // ✅ Fetch from DB instead of JSON
        const products = db.prepare(`
          SELECT * FROM products
        `).all();

        const sellers = db.prepare(`
          SELECT * FROM product_sellers
        `).all();

        let list = products.map(p => {
          const productSellers = sellers.filter(s => String(s.productId) === `p-${p.id}`);
          return {
            ...p,
            description: p.description ?? "",
            image: p.image_url || p.image || "/images/placeholder.png",
            sellers: productSellers
          };
        });

        // ✅ Filter by category
        list = list.filter(p => {
          const stored = String(p.category || "").trim();
          const storedSlug = toSlug(stored);
          return storedSlug === reqSlug;
        });

        let normalized = normalizeProductsForResponse(list);

        normalized = normalized.map(p => {
          const sellers = Array.isArray(p.sellers) ? p.sellers : [];

          const sellerStocks = sellers
            .map(s => (s.stock != null ? Number(s.stock) : 0))
            .filter(x => !Number.isNaN(x));

          const derivedStock = sellerStocks.length
            ? sellerStocks.reduce((s, v) => s + v, 0)
            : 0;

          const derivedStatus = sellerStocks.some(s => s > 0)
            ? 'available'
            : 'out';

          return { ...p, stock: derivedStock, status: derivedStatus };
        });

        return res.json(normalized);

      } catch (err) {
        console.error('getProductsByCategory error:', err);
        return res.status(500).json({ error: 'Server error fetching category products' });
      }
    };

const getProductSellers = async (req, res) => {
  try {
    const rawId = String(req.params.id || "").trim();

    // normalize id like p-123 → 123
    const numericIdMatch = rawId.match(/(\d+)/);
    const productId = numericIdMatch ? Number(numericIdMatch[1]) : null;

    if (!productId) {
      return res.status(400).json({ error: "Invalid product ID" });
    }

    // ✅ fetch product from DB
    const product = db.prepare(`
      SELECT * FROM products WHERE id = ?
    `).get(productId);

    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    // ✅ fetch sellers for this product
    const sellers = db.prepare(`
      SELECT * FROM product_sellers WHERE productId = ?
    `).all(`p-${productId}`);

    const sellersOut = sellers.map(s => {
      const sellerStock = (s.stock !== null && typeof s.stock !== 'undefined')
        ? Number(s.stock)
        : 0;

      // fetch store name from seller_settings
      const store = db.prepare(`
        SELECT store_name FROM seller_settings WHERE seller_id = ?
      `).get(s.sellerId);

      const finalName =
        store?.store_name ||
        s.sellerName ||
        `Seller ${s.sellerId}`;

      return {
        sellerId: s.sellerId,
        sellerName: finalName,
        price: s.price ?? null,
        stock: sellerStock,
        status: sellerStock > 0 ? 'available' : 'out',
        productId: `p-${productId}` 
      };
    });

    return res.json(sellersOut);

  } catch (err) {
    console.error("getProductSellers DB error:", err);
    return res.status(500).json({ error: "Failed to retrieve sellers" });
  }
};

// GET /products/bestsellers
const getBestsellers = (req, res) => {
  try {
    const topProducts = db.prepare(`
      SELECT productId, SUM(quantity) as totalSold
      FROM order_items
      GROUP BY productId
      ORDER BY totalSold DESC
      LIMIT 10
    `).all();

    const sellers = db.prepare(`SELECT * FROM product_sellers`).all();

    if (!topProducts.length) {
      const fallback = db.prepare(`
        SELECT * FROM products ORDER BY id DESC LIMIT 10
      `).all();

      const result = fallback.map(p => ({
        id: `p-${p.id}`,
        name: p.name,
        description: p.description || "",
        image: p.image_url || p.image || "/images/placeholder.png",
        sellers: sellers.filter(s => s.productId === `p-${p.id}`)
      }));

      return res.json(result);
    }

    const productIds = topProducts.map(p => p.productId);
    const products = db.prepare(`SELECT * FROM products`).all();

    const result = productIds.map(pid => {
      const numericId = String(pid).replace(/^p-/, "");
      const product = products.find(p => String(p.id) === numericId);
      if (!product) return null;

      return {
        id: pid,
        name: product.name,
        description: product.description || "",
        image: product.image_url || product.image || "/images/placeholder.png",
        sellers: sellers.filter(s => s.productId === pid)
      };
    }).filter(Boolean);

    return res.json(result);
  } catch (err) {
    console.error("bestsellers DB error:", err);
    return res.status(500).json({ error: "Failed to load bestsellers" });
  }
};

// GET /products/bestsellers/:id/sellers
const getBestsellerSellers = (req, res) => {
  try {
    const rawId = String(req.params.id || "").trim();
    const numericMatch = rawId.match(/(\d+)/);
    const productId = numericMatch ? Number(numericMatch[1]) : null;

    if (!productId) {
      return res.status(400).json({ error: "Invalid product ID" });
    }

    const sellers = db.prepare(`
      SELECT * FROM product_sellers WHERE productId = ?
    `).all(`p-${productId}`);

    const result = sellers.map(s => {
      const stock = Number(s.stock || 0);

      const store = db.prepare(`
        SELECT store_name FROM seller_settings WHERE seller_id = ?
      `).get(s.sellerId);

      const finalName =
        store?.store_name ||
        s.sellerName ||
        `Seller ${s.sellerId}`;

      return {
        sellerId: s.sellerId,
        sellerName: finalName,
        price: s.price ?? null,
        stock,
        status: stock > 0 ? "available" : "out",
        productId: `p-${productId}`
      };
    });

    return res.json(result);
  } catch (err) {
    console.error("bestseller sellers DB error:", err);
    return res.status(500).json({ error: "Failed to load sellers" });
  }
};

// Get all unique categories (canonical slug + display label)
const getAllCategories = async (req, res) => {
  try {
    const products = db.prepare(`
      SELECT category FROM products
    `).all();

    const map = {};

    products.forEach(p => {
      const raw = String(p.category || "").trim();
      if (!raw) return;

      const slug = toSlug(raw);
      const label = typeof toCustomerLabel === 'function'
        ? toCustomerLabel(slug)
        : raw;

      if (!map[slug]) map[slug] = label;
    });

    const out = Object.keys(map).map(slug => ({ slug, label: map[slug] }));

    return res.json(out);
  } catch (err) {
    console.error("getAllCategories error:", err);
    return res.status(500).json({ error: "Server error fetching categories" });
  }
};

// Search products by text, optionally filter by category
const searchProducts = async (req, res) => {
  try {
    const q = (req.query.q || "").toLowerCase();
    const catRaw = (req.query.category || "").toLowerCase();

    // load persisted products if available
    let list = [];
    try {
      const productsDb = db.prepare(`SELECT * FROM products`).all();
      const sellers = db.prepare(`SELECT * FROM product_sellers`).all();

      list = productsDb.map(p => {
        const productSellers = sellers.filter(s => String(s.productId) === `p-${p.id}`);
        return {
          ...p,
          description: p.description ?? "",
          image: p.image_url || p.image || "/images/placeholder.png",
          sellers: productSellers
        };
      });
    } catch (e) {
      console.error("searchProducts DB error:", e);
    }

    list = Array.isArray(list) ? list : [];

    // optional category filter (allow friendly labels or slugs)
    if (catRaw) {
      list = list.filter(p => {
        const stored = String(p.category || "").trim();
        if (!stored) return false;
        const storedSlug = toSlug(stored);
        return storedSlug === catRaw || stored.toLowerCase() === catRaw || String(catRaw) === storedSlug;
      });
    }

    // text search
    if (q) {
      list = list.filter(p =>
        (String(p.name || "").toLowerCase().includes(q)) ||
        (String(p.description || "").toLowerCase().includes(q))
      );
    }

    // normalize ids for response and derive stock/status from sellers (like getAllProducts)
    let normalized = normalizeProductsForResponse(list);

    normalized = normalized.map(p => {
      try {
        const sellers = Array.isArray(p.sellers) ? p.sellers : [];
        const sellerStocks = sellers
          .map(s => (s && typeof s.stock !== 'undefined' && s.stock !== null) ? Number(s.stock) : 0)
          .filter(x => !Number.isNaN(x));

        let derivedStock = 0;
        if (sellerStocks.length) derivedStock = sellerStocks.reduce((s, v) => s + v, 0);

        let derivedStatus = p.status ?? 'out';
        if (derivedStatus === null) {
          if (sellerStocks.length) {
            const anyPositive = sellerStocks.some(s => s > 0);
            derivedStatus = anyPositive ? 'available' : 'out';
          } else {
            derivedStatus = null;
          }
        }

        return Object.assign({}, p, { stock: derivedStock, status: derivedStatus });
      } catch (e) {
        return p;
      }
    });

    return res.json(normalized);
  } catch (err) {
    console.error("searchProducts error:", err);
    return res.status(500).json({ error: "Server error searching products" });
  }
};

// POST /products — create new product (protected by requireRole('seller'))
// This version persists to backend/data/products.json and records ownerId from req.user
async function createProduct(req, res, next) {
  try {
    const body = req.body || {};

    // Basic validation
    if (!body.name || !body.category) {
      return res.status(400).json({ error: "Missing required fields: name and category" });
    }

    const result = db.prepare(`
      INSERT INTO products (name, description, category, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      body.name,
      body.description || "",
      toSlug(body.category),
      new Date().toISOString(),
      new Date().toISOString()
    );

    const productId = result.lastInsertRowid;

    // insert seller
    if (req.user && req.user.id) {
      db.prepare(`
        INSERT INTO product_sellers (productId, sellerId, sellerName, price, stock)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        `p-${productId}`,
        String(req.user.id),
        body.sellerName || `Seller ${req.user.id}`,
        body.price || 0,
        body.stock || 0
      );
    }

    return res.status(201).json({ id: `p-${productId}` });
  } catch (err) {
    console.error('createProduct error:', err);
    return next(err);
  }
}

// Update product — only owner (req.user.id) or admin may update
async function updateProduct(req, res, next) {
  try {
    const body = req.body || {};

    const idMatch = String(req.params.id).match(/\d+/);
    const id = idMatch ? Number(idMatch[0]) : null;

    if (!id) return res.status(400).json({ error: "Invalid ID" });

    db.prepare(`
      UPDATE products
      SET name = ?, description = ?, category = ?, updatedAt = ?
      WHERE id = ?
    `).run(
      body.name,
      body.description,
      toSlug(body.category),
      new Date().toISOString(),
      id
    );

    return res.json({ success: true });
  } catch (err) {
    console.error("updateProduct error:", err);
    next(err);
  }
}

// Delete product — only owner or admin
async function deleteProduct(req, res, next) {
  try {
    const idMatch = String(req.params.id).match(/\d+/);
    const id = idMatch ? Number(idMatch[0]) : null;

    if (!id) return res.status(400).json({ error: "Invalid ID" });

    db.prepare(`DELETE FROM product_sellers WHERE productId = ?`).run(`p-${id}`);
    db.prepare(`DELETE FROM products WHERE id = ?`).run(id);

    return res.json({ success: true });
  } catch (err) {
    console.error("deleteProduct error:", err);
    next(err);
  }
}

// ✅ Export them properly
module.exports = {
  getAllProducts,
  getProductsByCategory,
  getProductSellers,
  getAllCategories,
  searchProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getBestsellers,
  getBestsellerSellers
};