//backend/server.js

// ============================
//  KashCart Backend Server
//  Author: Arbeena Shafi
//  Framework: Express.js
//  Purpose: Seller + Customer API for Grocery E-Commerce
// ============================

// Bring Express into this file
const express = require("express");
const cors = require("cors");
const path = require('path');

// Create an Express app (your server)
const app = express();

// Pick a port (a "door" on your computer for the server)
const PORT = process.env.PORT || 5001;

// Middleware (must come before routes)
// --- CORS configuration (allow your frontend origins) ---
const allowedOrigins = [
  'http://localhost:5500',
  'http://127.0.0.1:5500'
];

app.use(cors({
  origin: (origin, callback) => {
    // allow requests from your local frontend or tools (like curl with no origin)
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true
}));

// ✅ Only parse JSON when request is actually JSON
app.use((req, res, next) => {
  if (req.headers['content-type'] && req.headers['content-type'].includes('application/json')) {
    express.json({ limit: "10mb" })(req, res, next);
  } else {
    next();
  }
});

// ✅ Only parse URL-encoded when appropriate
app.use((req, res, next) => {
  if (req.headers['content-type'] && req.headers['content-type'].includes('application/x-www-form-urlencoded')) {
    express.urlencoded({ limit: "10mb", extended: true })(req, res, next);
  } else {
    next();
  }
});

// ---- Cookie Session ----
const cookieSession = require('cookie-session');

// trust first proxy (needed for cookies + CORS)
app.set('trust proxy', 1);

app.use(cookieSession({
  name: 'kc_session',
  keys: [process.env.SESSION_SECRET || 'dev-secret-change-me'],
  maxAge: 7 * 24 * 60 * 60 * 1000,
  sameSite: 'lax',
  httpOnly: true,
  secure: false, // true only with https
  path: '/',
  domain: undefined  // ensure cookie applies to 127.0.0.1
}));

app.use((req, res, next) => {
  console.log('💡 Session check:', req.session);
  next();
});

// Quick log (for clarity during development)
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} - session user:`, req.session?.user || 'none');
  next();
});


// Products Route Setup
const productRoutes = require("./routes/productRoutes");
app.get("/", (req, res) => {
  res.send("Hello, your backend server is running ✅");
});
app.use("/products", productRoutes);

// Contact Route Setup
const contactRoutes = require("./routes/contactRoutes");
app.use("/contact", contactRoutes);

// Orders Route Setup
const orderRoutes = require("./routes/orderRoutes");
app.use("/orders", orderRoutes);

// Users Route Setup
const userRoutes = require("./routes/userRoutes");
app.use("/users", userRoutes);

// mount seller product routes
const sellerProductsRouter = require('./seller/routes/products');
app.use('/seller/products', sellerProductsRouter);

// mount seller order routes
const sellerOrdersRouter = require('./seller/routes/sellerOrders');
app.use('/seller/orders', sellerOrdersRouter);

// mount seller customer routes 
const sellerCustomersRouter = require('./seller/routes/customers');
app.use('/seller/customers', sellerCustomersRouter);

// mount seller reports
const sellerReportsRouter = require('./seller/routes/reports');
app.use('/seller/reports', sellerReportsRouter);

// mount seller dashboard route
const sellerDashboardRouter = require('./seller/routes/dashboard');
app.use('/seller/dashboard', sellerDashboardRouter);

// mount seller inventory route
const sellerInventoryRouter = require('./seller/routes/inventory');
app.use('/seller/inventory', sellerInventoryRouter);

// mount seller settings
const sellerSettingsRouter = require('./seller/routes/settings');
app.use('/seller/settings', sellerSettingsRouter);

//mount seller support 
app.use('/seller/support', require('./seller/routes/support'));

// mount seller profile 
const sellerProfileRouter = require('./seller/routes/profile');
app.use('/seller/profile', sellerProfileRouter);

//authentication route
app.use('/auth', require('./routes/authRoutes'));

// optional: serve images from backend/images (when you later save uploaded files there)
app.use('/images', express.static(path.join(__dirname, 'images')));

// Serve static assets (like product images) from the top-level "images" folder
app.use('/assets', express.static(path.join(__dirname, '..', 'images')));

// Serve support ticket attachments (screenshots) during development/demo
app.use(
  '/support/uploads',
  express.static(path.join(__dirname, 'seller', 'data', 'support', 'uploads'))
);

// Serve frontend (customer + seller pages)
app.use('/customer', express.static(path.join(__dirname, '..', 'customer')));
app.use('/seller', express.static(path.join(__dirname, '..', 'seller')));

// Handle unknown routes (404) — keep AFTER your routes
app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// Handle internal server errors (500) — keep AFTER 404
app.use((err, req, res, next) => {
  console.error("Server Error:", err.stack || err);
  res.status(err.status || 500).json({
    error: "Something went wrong. Please try again later.",
  });
});

// 🚨 NOTE: Always add new middleware/routes ABOVE this line.
// Do NOT add anything after app.listen().
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});