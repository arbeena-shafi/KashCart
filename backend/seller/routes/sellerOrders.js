// backend/seller/routes/sellerOrders.js
const express = require('express');
const router = express.Router();
const { listSellerOrders, getSellerOrder, updateSellerOrder } = require('../controllers/sellerOrderController');

const { requireSessionRole } = require('../../middleware/requireSessionRole');

router.get('/', requireSessionRole(['seller','admin']), listSellerOrders);
router.get('/:id', requireSessionRole(['seller','admin']), getSellerOrder);
router.patch('/:id', requireSessionRole(['seller','admin']), updateSellerOrder);

module.exports = router;