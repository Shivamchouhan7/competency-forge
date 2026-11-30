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

    const adminSeed = users.find((user) => user.role === 'admin');
    let admin = await User.findOne({ email: adminSeed.email });
    const existingLearners = await Promise.all(
      users
        .filter((user) => user.role === 'learner')
        .map((user) => User.findOne({ email: user.email }))
    );
    const needsPasswordHash = !admin || existingLearners.some((learner) => !learner || !learner.passwordHash);
    const passwordHash = needsPasswordHash ? await bcrypt.hash('demo123', 10) : null;

    if (!admin) {
      admin = await User.create({ ...adminSeed, passwordHash });
    } else if (admin.role !== 'admin') {
      throw new Error(`${adminSeed.email} does not have the admin role`);
    }

    if (admin.coordinatorId) {
      admin.coordinatorId = undefined;
      await admin.save();
    }

    const learnerSeeds = users.filter((user) => user.role === 'learner');
    for (let index = 0; index < learnerSeeds.length; index += 1) {
      const learnerSeed = learnerSeeds[index];
      let learner = existingLearners[index];

      if (!learner) {
        learner = await User.create({
          ...learnerSeed,
          passwordHash,
          coordinatorId: admin._id
        });
      } else {
        if (learner.role !== 'learner') {
          throw new Error(`${learnerSeed.email} does not have the learner role`);
        }
        if (!learner.coordinatorId || !learner.coordinatorId.equals(admin._id)) {
          learner.coordinatorId = admin._id;
          await learner.save();
        }
      }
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
