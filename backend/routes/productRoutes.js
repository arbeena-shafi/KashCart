// backend/routes/productRoutes.js
const express = require("express");
const router = express.Router();

const {
  getAllProducts,
  createProduct,
  getProductsByCategory,
  getProductSellers,
  getAllCategories,
  searchProducts,
  updateProduct,
  deleteProduct,
  getBestsellers,
  getBestsellerSellers
} = require("../controllers/productController");

// requireRole middleware (reads from ../middleware/requireRole.js)
const requireRole = require("../middleware/requireRole");

const db = require("../db");

// Public: GET /products -> return full product list (normalized ids)
router.get("/", getAllProducts);

// Create product (protected) — only sellers may create products
router.post("/", requireRole("seller"), createProduct);

// List all categories
router.get("/categories", getAllCategories);

// Search (optionally by category)
router.get("/search", searchProducts);

// Get products by category
router.get("/category/:category", getProductsByCategory);

// Get sellers for a product
router.get("/:id/sellers", getProductSellers);

// Update product — only seller (owner) or admin (middleware ensures req.user is set)
router.put("/:id", requireRole(["seller","admin"]), updateProduct);

// Delete product — only seller (owner) or admin
router.delete("/:id", requireRole(["seller","admin"]), deleteProduct);

router.get("/bestsellers", getBestsellers);
router.get("/bestsellers/:id/sellers", getBestsellerSellers);

module.exports = router;