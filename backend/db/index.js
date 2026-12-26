// backend/db/index.js
const Database = require('better-sqlite3');
const path = require('path');

// creates file if missing: backend/db/kashcart.db
const db = new Database(path.join(__dirname, 'kashcart.db'));

// Users table = mirror of your users.json fields (permanent contract)
// Users table = mirror of your users.json fields (permanent contract)
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT,
    email TEXT UNIQUE,
    role TEXT NOT NULL,
    phone TEXT,
    address TEXT,
    avatarUrl TEXT,
    createdAt TEXT,
    updatedAt TEXT,
    password_hash TEXT,
    status TEXT DEFAULT 'active'
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    orderId TEXT PRIMARY KEY,
    buyerId TEXT,
    subtotal REAL,
    delivery REAL,
    grand REAL,
    fullName TEXT,
    phone TEXT,
    addressLine TEXT,
    city TEXT,
    pincode TEXT,
    payment TEXT,
    status TEXT,
    flagged INTEGER DEFAULT 0,
    createdAt TEXT
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    orderId TEXT,
    productId TEXT,
    name TEXT,
    price REAL,
    quantity INTEGER,
    sellerId TEXT,
    sellerName TEXT,
    image TEXT
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT,
    category TEXT,
    image TEXT,
    status TEXT
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS product_sellers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    productId TEXT,
    sellerId TEXT,
    sellerName TEXT,
    price REAL,
    stock INTEGER,
    status TEXT
  );
`);

module.exports = db;
