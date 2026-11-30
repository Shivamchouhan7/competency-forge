const express = require('express');
const User = require('../models/User');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_UPDATE_FIELDS = new Set(['name', 'email']);

function formatUserProfile(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    jobRole: user.jobRole,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

// GET /api/users/profile: Fetch the currently authenticated user's profile
router.get('/profile', verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .select('name email role jobRole createdAt updatedAt')
      .lean();

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.json(formatUserProfile(user));
  } catch (error) {
    console.error('Fetching user profile failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/users/profile: Update the currently authenticated user's name and email
router.put('/profile', verifyToken, async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Request body must be an object' });
  }

  if (Object.prototype.hasOwnProperty.call(req.body, 'role')) {
    return res.status(403).json({ error: 'Account role cannot be changed' });
  }

  const unsupportedFields = Object.keys(req.body).filter((field) => !ALLOWED_UPDATE_FIELDS.has(field));
  if (unsupportedFields.length > 0) {
    return res.status(400).json({ error: `Unsupported field: ${unsupportedFields.join(', ')}` });
  }

  const rawName = req.body.name;
  const rawEmail = req.body.email;

  const normalizedName = typeof rawName === 'string' ? rawName.trim() : '';
  const normalizedEmail = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';

  if (!normalizedName) {
    return res.status(400).json({ error: 'Full name is required' });
  }

  if (normalizedName.length > 100) {
    return res.status(400).json({ error: 'Full name must be 100 characters or fewer' });
  }

  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({ error: 'A valid email address is required' });
  }

  try {
    const existingWithEmail = await User.findOne({
      email: normalizedEmail,
      _id: { $ne: req.user.id }
    })
      .select('_id')
      .lean();

    if (existingWithEmail) {
      return res.status(409).json({ error: 'This email address is already in use' });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user.id,
      {
        $set: {
          name: normalizedName,
          email: normalizedEmail
        }
      },
      { new: true, runValidators: true }
    )
      .select('name email role jobRole createdAt updatedAt')
      .lean();

    if (!updatedUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.json(formatUserProfile(updatedUser));
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({ error: 'This email address is already in use' });
    }
    console.error('Updating user profile failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
