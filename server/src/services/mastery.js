const Attempt = require('../models/Attempt');
const Topic = require('../models/Topic');
const User = require('../models/User');
const { MASTERY_DECAY, getTarget } = require('../config/targets');

const weights = { 1: 1, 2: 1.5, 3: 2 };

function weightedMastery(attempts, decay = 1) {
  if (!Array.isArray(attempts)) {
    throw new TypeError('attempts must be an array');
  }
  if (attempts.length === 0) {
    return 0;
  }

  let weightedCorrect = 0;
  let totalWeight = 0;

  for (const [index, attempt] of attempts.entries()) {
    const weight = weights[attempt.difficulty];
    if (weight === undefined) {
      throw new Error(`Invalid question difficulty: ${attempt.difficulty}`);
    }
    const adjustedWeight = weight * decay ** index;
    weightedCorrect += (attempt.correct ? 1 : 0) * adjustedWeight;
    totalWeight += adjustedWeight;
  }

  return weightedCorrect / totalWeight;
}

async function computeMastery(userId, topicId) {
  const attempts = await Attempt.find({ userId, topicId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(10)
    .populate('questionId', 'difficulty')
    .lean();

  return weightedMastery(
    attempts.map((attempt) => {
      if (!attempt.questionId || attempt.questionId.difficulty === undefined) {
        throw new Error('Attempt references a missing question difficulty');
      }

      return {
        correct: attempt.correct,
        difficulty: attempt.questionId.difficulty
      };
    }),
    MASTERY_DECAY
  );
}

async function computeGaps(userId) {
  const user = await User.findById(userId).select('jobRole').lean();
  if (!user) {
    throw new Error('User not found');
  }

  const topics = await Topic.find().sort({ order: 1, _id: 1 }).lean();
  return Promise.all(
    topics.map(async (topic) => {
      const [mastery, attempts] = await Promise.all([
        computeMastery(userId, topic._id),
        Attempt.countDocuments({ userId, topicId: topic._id })
      ]);
      const target = getTarget(user.jobRole, topic.name);
      const gap = Math.max(0, target - mastery);

      return {
        topicId: topic._id.toString(),
        topicName: topic.name,
        mastery,
        target,
        gap,
        attempts,
        status: gap === 0 ? 'Strong' : gap <= 0.3 ? 'Needs work' : 'Critical'
      };
    })
  );
}

module.exports = { weightedMastery, computeMastery, computeGaps };
