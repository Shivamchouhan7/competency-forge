const Attempt = require('../models/Attempt');

const weights = { 1: 1, 2: 1.5, 3: 2 };

function weightedMastery(attempts) {
  if (!Array.isArray(attempts)) {
    throw new TypeError('attempts must be an array');
  }
  if (attempts.length === 0) {
    return 0;
  }

  let weightedCorrect = 0;
  let totalWeight = 0;

  for (const attempt of attempts) {
    const weight = weights[attempt.difficulty];
    if (weight === undefined) {
      throw new Error(`Invalid question difficulty: ${attempt.difficulty}`);
    }
    weightedCorrect += (attempt.correct ? 1 : 0) * weight;
    totalWeight += weight;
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
    })
  );
}

module.exports = { weightedMastery, computeMastery };
