const express = require('express');
const router = express.Router();

const { requireSessionRole } = require('../../middleware/requireSessionRole');
const inventoryController = require('../controllers/inventoryController');

// GET /seller/inventory/low-stock?threshold=5
router.get(
  '/low-stock',
  requireSessionRole(['seller','admin']),
  inventoryController.getLowStock
);

module.exports = router;