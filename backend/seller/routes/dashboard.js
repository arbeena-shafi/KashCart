// backend/seller/routes/dashboard.js
const express = require('express');
const router = express.Router();
const { requireSessionRole } = require('../../middleware/requireSessionRole');
const dashboardController = require('../controllers/dashboardController');

// GET /seller/dashboard?range=365
router.get('/', requireSessionRole(['seller','admin']), dashboardController.getDashboard);

module.exports = router;
