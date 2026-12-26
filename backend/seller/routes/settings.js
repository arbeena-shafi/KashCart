// backend/seller/routes/settings.js
const express = require('express');
const router = express.Router();

const { requireSessionRole } = require('../../middleware/requireSessionRole');
const ctrl = require('../controllers/settingsController');

// Protect all settings endpoints (seller or admin)
router.get('/',   requireSessionRole(['seller','admin']), ctrl.getAll);
router.put('/profile',  requireSessionRole(['seller','admin']), ctrl.updateProfile);
router.put('/store',    requireSessionRole(['seller','admin']), ctrl.updateStore);
router.put('/payment',  requireSessionRole(['seller','admin']), ctrl.updatePayment);
router.put('/delivery', requireSessionRole(['seller','admin']), ctrl.updateDelivery);

module.exports = router;