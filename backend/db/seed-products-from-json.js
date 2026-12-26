 // seed products from json file
const fs = require('fs');
const path = require('path');
const db = require('./index');

const PRODUCTS_FILE = path.join(__dirname, '..', 'data', 'products.json');

const raw = fs.readFileSync(PRODUCTS_FILE, 'utf8');
const products = JSON.parse(raw || '[]');

const insertProduct = db.prepare(`
  INSERT OR REPLACE INTO products (id, name, description, category, image, status)
  VALUES (?, ?, ?, ?, ?, ?)
`);

const insertSeller = db.prepare(`
  INSERT INTO product_sellers (productId, sellerId, sellerName, price, stock, status)
  VALUES (?, ?, ?, ?, ?, ?)
`);

const deleteSellersByProduct = db.prepare(`
  DELETE FROM product_sellers WHERE productId = ?
`);

const run = db.transaction((items) => {
  items.forEach(p => {

    // ✅ CLEAN ID FORMAT → always "p-123"
    const rawId = String(p.id || "");
    const match = rawId.match(/(\d+)/);
    const cleanId = match ? `p-${match[1]}` : `p-${Date.now()}`;

    // clear existing sellers for this product to avoid duplicates
    deleteSellersByProduct.run(cleanId);

    insertProduct.run(
      cleanId,
      p.name,
      p.description || "",
      p.category || '',
      p.image || '',
      p.status || 'active'
    );

    if (Array.isArray(p.sellers)) {
      p.sellers.forEach(s => {
        insertSeller.run(
          cleanId,   // ✅ IMPORTANT: match product id
          s.sellerId,
          s.sellerName,
          Number(s.price || 0),
          Number(s.stock || 0),
          s.status || 'active'
        );
      });
    }
  });
});

run(products);

console.log("✅ Products migrated to SQLite");