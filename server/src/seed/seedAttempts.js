const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const crypto = require('crypto');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Attempt = require('../models/Attempt');
const Mastery = require('../models/Mastery');
const Question = require('../models/Question');
const Topic = require('../models/Topic');
const User = require('../models/User');
const { computeMastery } = require('../services/mastery');

async function seedAttempts() {
  try {
    await connectDB();
    const user = await User.findOne({ email: 'learner1@demo.com', role: 'learner' }).select('_id');
    if (!user) {
      throw new Error('Learner learner1@demo.com was not found. Run the user seeder first.');
    }

    const topics = await Topic.find().sort({ order: 1, _id: 1 }).lean();
    if (topics.length !== 5) {
      throw new Error(`Expected 5 seeded topics, found ${topics.length}`);
    }

    const attemptsToCreate = [];
    const testId = `diagnostic-${crypto.randomUUID()}`;
    for (const topic of topics) {
      const questions = await Question.find({ topicId: topic._id, status: 'approved' })
        .select('_id topicId correctIndex')
        .sort({ _id: 1 })
        .limit(2)
        .lean();
      if (questions.length < 2) {
        throw new Error(`Topic "${topic.name}" needs at least 2 approved questions`);
      }

      for (const question of questions) {
        const answerWrong = topic.name === 'Sampling' || topic.name === 'Estimation';
        attemptsToCreate.push({
          userId: user._id,
          questionId: question._id,
          topicId: topic._id,
          testId,
          phase: 'diagnostic',
          chosenIndex: answerWrong ? (question.correctIndex + 1) % 4 : question.correctIndex,
          correct: !answerWrong,
          timeMs: crypto.randomInt(6000, 25001)
        });
      }
    }

    const [attemptDelete, masteryDelete] = await Promise.all([
      Attempt.deleteMany({ userId: user._id }),
      Mastery.deleteMany({ userId: user._id })
    ]);
    await Attempt.insertMany(attemptsToCreate);

    for (const topic of topics) {
      const score = await computeMastery(user._id, topic._id);
      const attempts = await Attempt.countDocuments({ userId: user._id, topicId: topic._id });
      await Mastery.updateOne(
        { userId: user._id, topicId: topic._id },
        { $set: { userId: user._id, topicId: topic._id, score, attempts } },
        { upsert: true, runValidators: true }
      );
    }

    console.log(`Deleted ${attemptDelete.deletedCount} Attempts and ${masteryDelete.deletedCount} Mastery records for learner1@demo.com.`);
    console.log(`Created ${testId} with ${attemptsToCreate.length} diagnostic attempts.`);
    console.log('Sampling and Estimation answers are incorrect; the other topic answers are correct.');
    console.log('Upserted Mastery for all 5 topics.');
  } catch (error) {
    console.error('Attempt seeding failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedAttempts();
