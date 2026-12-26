// backend/seller/routes/products.js
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/productsController');
const { requireSessionRole } = require('../../middleware/requireSessionRole');
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage() }); // parsing only

// Public
router.get('/', ctrl.listProducts);
router.get('/search', ctrl.searchProductByName);
router.get('/:id', ctrl.getProduct);

// Protected (single definitions with multer)
router.post('/', requireSessionRole(['seller','admin']), upload.single('image'), ctrl.createProduct);
router.put('/:id', requireSessionRole(['seller','admin']), upload.single('image'), ctrl.updateProduct);
router.delete('/:id', requireSessionRole(['seller','admin']), ctrl.deleteProduct);

module.exports = router;