// backend/routes/contactRoutes.js
const express = require("express");
const router = express.Router();

// Import the handler by name (we exported handleContact in contactController.js)
const { handleContact } = require("../controllers/contactController");

// POST /contact  — accept contact form submissions
router.post("/", handleContact);

module.exports = router;