const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const router = express.Router();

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
      .select('_id name email role jobRole passwordHash');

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
        jobRole: user.jobRole
      }
    });
  } catch (error) {
    console.error('Login failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
