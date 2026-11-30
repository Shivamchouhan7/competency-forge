const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

router.post('/change-password', verifyToken, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (
    typeof currentPassword !== 'string' ||
    !currentPassword ||
    typeof newPassword !== 'string' ||
    !newPassword
  ) {
    return res.status(400).json({ error: 'Current password and new password are required' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  }

  try {
    const user = await User.findById(req.user.id).select('_id passwordHash');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (!(await bcrypt.compare(currentPassword, user.passwordHash || ''))) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.mustChangePassword = false;
    await user.save();

    return res.json({ changed: true });
  } catch (error) {
    console.error('Password change failed:', error.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/login: Authenticate user and return JWT
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  // Validate email and password presence and format
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'A valid email and password are required' });
  }

  if (!process.env.JWT_SECRET) {
    return res.status(500).json({ error: 'JWT_SECRET is not configured' });
  }

  try {
    const user = await User.findOne({ email: normalizedEmail })
      .select('_id name email role jobRole passwordHash mustChangePassword');

    // Wrong credentials return 401
    if (!user || !(await bcrypt.compare(password, user.passwordHash || ''))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const id = user._id.toString();
    // JWT payload {id, role}, expires in 7 days, signed with JWT_SECRET
    const token = jwt.sign({ id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });

    // Return token and user details without passwordHash
    return res.json({
      token,
      user: {
        id,
        name: user.name,
        email: user.email,
        role: user.role,
        jobRole: user.jobRole,
        mustChangePassword: Boolean(user.mustChangePassword)
      }
    });
  } catch (error) {
    console.error('Login failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
