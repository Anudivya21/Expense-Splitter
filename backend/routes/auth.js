const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');

const router = express.Router();

// Reusable helper to issue a signed JWT token
const generateAuthToken = (user) => {
  return jwt.sign(
    { id: user.id, name: user.name, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '3d' }
  );
};

// POST /api/auth/signup - Create a new account and return a login token
router.post('/signup', async (req, res) => {
  try {
    const cleanName = req.body.name?.trim();
    const cleanEmail = req.body.email?.trim().toLowerCase();
    const rawPassword = req.body.password;

    if (!cleanName || !cleanEmail || !rawPassword) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, and password are all required.',
      });
    }

    if (rawPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.',
      });
    }

    // Check whether this email is already registered
    const [existingUsers] = await db.query(
      'SELECT id FROM users WHERE email = ?',
      [cleanEmail]
    );
    if (existingUsers.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'This email is already registered. Try logging in instead.',
      });
    }

    // Hash password with 12 salt rounds for stronger security
    const passwordHash = await bcrypt.hash(rawPassword, 12);

    const [insertResult] = await db.query(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
      [cleanName, cleanEmail, passwordHash]
    );

    const newUser = {
      id: insertResult.insertId,
      name: cleanName,
      email: cleanEmail,
    };

    const token = generateAuthToken(newUser);

    return res.status(201).json({
      success: true,
      message: 'Account created and logged in!',
      token,
      user: newUser,
    });
  } catch (err) {
    console.error('Signup error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while creating account.',
    });
  }
});

// POST /api/auth/login - Authenticate an existing user
router.post('/login', async (req, res) => {
  try {
    const cleanEmail = req.body.email?.trim().toLowerCase();
    const rawPassword = req.body.password;

    if (!cleanEmail || !rawPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both email and password.',
      });
    }

    const [users] = await db.query(
      'SELECT id, name, email, password_hash FROM users WHERE email = ?',
      [cleanEmail]
    );

    if (users.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect email or password.',
      });
    }

    const matchedUser = users[0];
    const passwordMatches = await bcrypt.compare(
      rawPassword,
      matchedUser.password_hash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect email or password.',
      });
    }

    const safeUser = {
      id: matchedUser.id,
      name: matchedUser.name,
      email: matchedUser.email,
    };

    const token = generateAuthToken(safeUser);

    return res.json({
      success: true,
      message: 'Welcome back!',
      token,
      user: safeUser,
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while logging in.',
    });
  }
});

module.exports = router;