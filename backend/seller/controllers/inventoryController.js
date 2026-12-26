const db = require('../../db');
const { getActingSellerId } = require('../utils/ids');

exports.getLowStock = (req, res) => {
  try {
    const sellerId = getActingSellerId(req);
    if (!sellerId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const threshold = parseInt(req.query.threshold || '5', 10);

    const rows = db.prepare(`
      SELECT 
        ps.productId,
        p.name,
        p.image,
        ps.stock,
        ps.price,
        ps.status
      FROM product_sellers ps
      JOIN products p ON p.id = CAST(REPLACE(ps.productId, 'p-', '') AS INTEGER)
      WHERE ps.sellerId = ?
      AND ps.stock IS NOT NULL
      AND ps.stock <= ?
      AND (ps.status IS NULL OR ps.status != 'inactive')
    `).all(sellerId, threshold);

    return res.json(rows);

  } catch (err) {
    console.error('Low stock error:', err);
    return res.status(500).json({ error: 'Failed to fetch low stock items' });
  }
};