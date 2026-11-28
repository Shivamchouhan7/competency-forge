const express = require('express');
const { verifyToken, requireRole } = require('../middleware/auth');

const router = express.Router();

// GET /api/admin/ping: Admin-only ping endpoint for testing role protection
router.get('/ping', verifyToken, requireRole('admin'), (req, res) => {
  res.json({ ok: true });
});

module.exports = router;
