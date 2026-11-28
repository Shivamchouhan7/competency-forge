const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

// Users from SPEC.md Section 6: 1 admin and 3 learners
const users = [
  { name: 'Admin', email: 'admin@demo.com', role: 'admin', jobRole: 'default' },
  { name: 'Learner 1', email: 'learner1@demo.com', role: 'learner', jobRole: 'field-officer' },
  { name: 'Learner 2', email: 'learner2@demo.com', role: 'learner', jobRole: 'analyst' },
  { name: 'Learner 3', email: 'learner3@demo.com', role: 'learner', jobRole: 'field-officer' }
];

async function seedUsers() {
  try {
    await connectDB();

    // Hash the password 'demo123' with bcryptjs
    const passwordHash = await bcrypt.hash('demo123', 10);

    // Upsert each user by email to ensure idempotency
    for (const user of users) {
      await User.updateOne(
        { email: user.email },
        { $set: { ...user, passwordHash } },
        { upsert: true, runValidators: true }
      );
    }

    console.log(`Seeded ${users.length} users successfully.`);
  } catch (error) {
    console.error('User seeding failed:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedUsers();
