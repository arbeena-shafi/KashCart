// backend/seller/routes/profile.js
const express = require('express');
const router = express.Router();
const multer = require('multer');

const { requireSessionRole } = require('../../middleware/requireSessionRole');
const { getProfile, updateProfile, getStats, uploadAvatar, getActivity } = require('../controllers/profileController');

// Multer for avatar uploads -> backend/images/uploads
const path = require('path');
const fs = require('fs').promises;
const UPLOADS_DIR = path.join(__dirname, '..', '..', 'images', 'uploads');

const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try { await fs.mkdir(UPLOADS_DIR, { recursive: true }); } catch {}
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ts = Date.now();
    const safe = (file.originalname || 'avatar').replace(/[^\w.\-]+/g, '_');
    cb(null, `${ts}-${safe}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 1 * 1024 * 1024 }, // 1MB
  fileFilter: (req, file, cb) => {
    const ok = /^image\/(png|jpe?g|webp|gif|avif)$/.test(file.mimetype);
    if (!ok) return cb(new Error('Only image files are allowed'));
    cb(null, true);
  }
});

// Routes (seller/admin)
router.get('/',          requireSessionRole(['seller','admin']), getProfile);
router.put('/',          requireSessionRole(['seller','admin']), updateProfile);
router.get('/stats',     requireSessionRole(['seller','admin']), getStats);
router.post('/avatar',   requireSessionRole(['seller','admin']), upload.single('avatar'), uploadAvatar);
router.get('/activity',  requireSessionRole(['seller','admin']), getActivity);
router.get('/export',    requireSessionRole(['seller','admin']), require('../controllers/profileController').getExport);

const { getSecurity, toggle2FA } = require('../controllers/profileController');

router.get('/security',          requireSessionRole(['seller','admin']), getSecurity);
router.post('/security/toggle',  requireSessionRole(['seller','admin']), toggle2FA);;

module.exports = router;