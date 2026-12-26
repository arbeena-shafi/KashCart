// seller/routes/reports.js
const express = require('express');
const router = express.Router();
const { requireSessionRole } = require('../../middleware/requireSessionRole');
const reportsController = require('../controllers/reportsController');

// GET /seller/reports?range=365
router.get('/', requireSessionRole(['seller','admin']), reportsController.getReports);

module.exports = router;
