// backend/routes/orderRoutes.js
const express = require("express");
const router = express.Router();
const { createOrder, listOrders, getOrder } = require("../controllers/orderController");

// Use session-based role middleware (cookie-session auth)
const { requireSessionRole } = require("../middleware/requireSessionRole");

// Only buyers may create orders
router.post("/", requireSessionRole("buyer"), createOrder);

// List/get orders — require authenticated user (buyer/seller/admin)
router.get("/", requireSessionRole(["buyer","seller","admin"]), listOrders);
router.get("/:id", requireSessionRole(["buyer","seller","admin"]), getOrder);

module.exports = router;