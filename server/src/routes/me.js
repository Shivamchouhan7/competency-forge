const express = require('express');
const User = require('../models/User');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

// GET /api/me: Returns current authenticated user profile
router.get('/', verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('name email role jobRole').lean();
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.json({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      jobRole: user.jobRole
    });
  } catch (error) {
    console.error('Fetching current user failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
