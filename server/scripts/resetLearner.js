const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const Attempt = require('../src/models/Attempt');
const Mastery = require('../src/models/Mastery');
const User = require('../src/models/User');

async function resetLearner() {
  const email = process.argv[2];
  if (!email || !email.trim()) {
    console.error('Usage: npm run reset:learner -- <email>');
    process.exitCode = 1;
    return;
  }

  try {
    await connectDB();

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select('_id role').lean();
    if (!user || user.role !== 'learner') {
      console.error(`Refusing reset: ${email} is not an existing learner.`);
      process.exitCode = 1;
      return;
    }

    const attempts = await Attempt.deleteMany({ userId: user._id });
    const mastery = await Mastery.deleteMany({ userId: user._id });

    console.log(`Deleted Attempts: ${attempts.deletedCount}`);
    console.log(`Deleted Mastery: ${mastery.deletedCount}`);
  } catch (error) {
    console.error('Learner reset failed:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

resetLearner();
