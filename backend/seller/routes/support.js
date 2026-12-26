// backend/seller/routes/support.js
const express = require('express');
const router = express.Router();
const multer = require('multer');

const { requireSessionRole } = require('../../middleware/requireSessionRole');
const { createTicket, listMyTickets, getStatus, ensureDir, UPLOADS_DIR } = require('../controllers/supportController');

// Multer storage for optional attachment (images preferred)
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try { await ensureDir(UPLOADS_DIR); } catch {}
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ts = Date.now();
    const safe = (file.originalname || 'file').replace(/[^\w.\-]+/g, '_');
    cb(null, `${ts}-${safe}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (req, file, cb) => {
    // Accept common image types
    const ok = /^(image\/(png|jpe?g|gif|webp|avif))$/.test(file.mimetype);
    if (!ok) return cb(new Error('Only image attachments are allowed'));
    cb(null, true);
  }
});

router.get('/status', requireSessionRole(['seller','admin']), getStatus);
router.get('/tickets',  requireSessionRole(['seller','admin']), listMyTickets);
router.post('/tickets', requireSessionRole(['seller','admin']), upload.single('attach'), createTicket);

module.exports = router;