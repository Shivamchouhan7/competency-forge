const express = require('express');
const User = require('../models/User');
const Attempt = require('../models/Attempt');
const Topic = require('../models/Topic');
const { verifyToken } = require('../middleware/auth');
const { computeGaps, weightedMastery } = require('../services/mastery');
const { getRecommendations } = require('../services/recommend');

const router = express.Router();

function getAttemptPhase(attempt) {
  if (attempt.phase === 'diagnostic' || attempt.phase === 'retest') {
    return attempt.phase;
  }
  return attempt.testId.startsWith('retest-') ? 'retest' : 'diagnostic';
}

// GET /api/me: Returns current authenticated user profile
router.get('/', verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('name email role jobRole').lean();
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.json({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      jobRole: user.jobRole
    });
  } catch (error) {
    console.error('Fetching current user failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/gaps', verifyToken, async (req, res) => {
  try {
    return res.json(await computeGaps(req.user.id));
  } catch (error) {
    console.error('Fetching topic gaps failed:', error);
    return res.status(error.message === 'User not found' ? 404 : 500)
      .json({ error: error.message === 'User not found' ? error.message : 'Internal server error' });
  }
});

router.get('/recommendations', verifyToken, async (req, res) => {
  try {
    return res.json(await getRecommendations(req.user.id));
  } catch (error) {
    console.error('Fetching recommendations failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/progress', verifyToken, async (req, res) => {
  try {
    const attempts = await Attempt.find({ userId: req.user.id })
      .sort({ createdAt: 1, _id: 1 })
      .populate('questionId', 'difficulty')
      .lean();
    const testTopicGroups = new Map();

    for (const attempt of attempts) {
      if (!attempt.questionId || attempt.questionId.difficulty === undefined) {
        throw new Error('Attempt references a missing question difficulty');
      }

      const topicId = attempt.topicId.toString();
      const key = `${attempt.testId}:${topicId}`;
      let group = testTopicGroups.get(key);
      if (!group) {
        group = {
          topicId,
          phase: getAttemptPhase(attempt),
          date: attempt.createdAt,
          attempts: []
        };
        testTopicGroups.set(key, group);
      }
      if (attempt.createdAt > group.date) {
        group.date = attempt.createdAt;
      }
      group.attempts.push({
        correct: attempt.correct,
        difficulty: attempt.questionId.difficulty
      });
    }

    const groupsByTopic = new Map();
    for (const group of testTopicGroups.values()) {
      const topicGroups = groupsByTopic.get(group.topicId) || [];
      topicGroups.push({
        ...group,
        score: weightedMastery(group.attempts, 1)
      });
      groupsByTopic.set(group.topicId, topicGroups);
    }

    const topics = await Topic.find().sort({ order: 1, _id: 1 }).lean();
    const progress = topics.map((topic) => {
      const topicGroups = groupsByTopic.get(topic._id.toString()) || [];
      const diagnostic = topicGroups
        .filter((group) => group.phase === 'diagnostic')
        .sort((left, right) => left.date - right.date)[0];
      const latest = [...topicGroups].sort((left, right) => right.date - left.date)[0];
      const diagnosticScore = diagnostic ? diagnostic.score : null;
      const latestScore = latest ? latest.score : null;

      return {
        topicName: topic.name,
        diagnosticScore,
        latestScore,
        change: diagnosticScore === null || latestScore === null
          ? null
          : latestScore - diagnosticScore
      };
    });

    return res.json(progress);
  } catch (error) {
    console.error('Fetching learner progress failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/history', verifyToken, async (req, res) => {
  try {
    const attempts = await Attempt.find({ userId: req.user.id })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    const tests = new Map();

    for (const attempt of attempts) {
      let test = tests.get(attempt.testId);
      if (!test) {
        test = {
          testId: attempt.testId,
          phase: getAttemptPhase(attempt),
          date: attempt.createdAt,
          correct: 0,
          total: 0
        };
        tests.set(attempt.testId, test);
      }
      if (attempt.createdAt > test.date) {
        test.date = attempt.createdAt;
      }
      test.total += 1;
      if (attempt.correct) {
        test.correct += 1;
      }
    }

    const history = [...tests.values()]
      .map((test) => ({
        ...test,
        scorePct: test.total === 0 ? 0 : (test.correct / test.total) * 100
      }))
      .sort((left, right) => right.date - left.date);

    return res.json(history);
  } catch (error) {
    console.error('Fetching test history failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
