// backend/seller/routes/customers.js
const express = require('express');
const router = express.Router();
const { requireSessionRole } = require('../../middleware/requireSessionRole');


const { 
  listSellerCustomers, 
  getSellerCustomer, 
  updateSellerCustomerStatus 
} = require('../controllers/customersController');

router.get('/', requireSessionRole(['seller','admin']), listSellerCustomers);
router.get('/:id', requireSessionRole(['seller','admin']), getSellerCustomer);
router.patch('/:id', requireSessionRole(['seller','admin']), updateSellerCustomerStatus);

module.exports = router;