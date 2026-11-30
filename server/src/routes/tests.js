const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const { verifyToken, requireRole } = require('../middleware/auth');
const Attempt = require('../models/Attempt');
const Chunk = require('../models/Chunk');
const Mastery = require('../models/Mastery');
const Question = require('../models/Question');
const Topic = require('../models/Topic');
const { computeGaps, computeMastery } = require('../services/mastery');

const router = express.Router();
const learnerOnly = [verifyToken, requireRole('learner')];
const QUESTION_FIELDS = '_id topicId stem options difficulty';
const TEST_SIZE = 8;

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const otherIndex = crypto.randomInt(index + 1);
    [shuffled[index], shuffled[otherIndex]] = [shuffled[otherIndex], shuffled[index]];
  }
  return shuffled;
}

function toLearnerQuestion(question, topic) {
  return {
    id: question._id.toString(),
    topicId: topic._id.toString(),
    topicName: topic.name,
    stem: question.stem,
    options: question.options,
    difficulty: question.difficulty
  };
}

function allocateByGap(weakTopics, availableCounts, size) {
  const allocations = new Map(weakTopics.map((topic) => [topic.topicId, 0]));
  let remaining = size;

  for (const topic of weakTopics) {
    if (remaining === 0) break;
    if ((availableCounts.get(topic.topicId) || 0) > 0) {
      allocations.set(topic.topicId, 1);
      remaining -= 1;
    }
  }

  while (remaining > 0) {
    const active = weakTopics.filter(
      (topic) => allocations.get(topic.topicId) < (availableCounts.get(topic.topicId) || 0)
    );
    if (active.length === 0) break;

    const totalGap = active.reduce((sum, topic) => sum + topic.gap, 0);
    const shares = active.map((topic) => {
      const quota = (remaining * topic.gap) / totalGap;
      return { topic, quota, fraction: quota - Math.floor(quota) };
    });

    let assigned = 0;
    for (const share of shares) {
      const capacity = availableCounts.get(share.topic.topicId) - allocations.get(share.topic.topicId);
      const amount = Math.min(Math.floor(share.quota), capacity, remaining - assigned);
      if (amount > 0) {
        allocations.set(share.topic.topicId, allocations.get(share.topic.topicId) + amount);
        assigned += amount;
      }
    }
    remaining -= assigned;

    let remaindersAssigned = 0;
    shares.sort((left, right) => right.fraction - left.fraction);
    for (const share of shares) {
      if (remaining === 0) break;
      const topicId = share.topic.topicId;
      if (allocations.get(topicId) < availableCounts.get(topicId)) {
        allocations.set(topicId, allocations.get(topicId) + 1);
        remaining -= 1;
        remaindersAssigned += 1;
      }
    }

    if (assigned === 0 && remaindersAssigned === 0) break;
  }

  return allocations;
}

function preferredFirst(questions, mastery) {
  const preferredDifficulties = mastery < 0.4 ? [1, 2] : [2, 3];
  const preferred = [];
  const fallback = [];

  for (const question of questions) {
    if (preferredDifficulties.includes(question.difficulty)) {
      preferred.push(question);
    } else {
      fallback.push(question);
    }
  }

  return [...shuffle(preferred), ...shuffle(fallback)];
}

function testPhase(testId) {
  return testId.startsWith('retest-') ? 'retest' : 'diagnostic';
}

async function getApprovedQuestions(topicId) {
  const chunks = await Chunk.find({ topicId, status: { $ne: 'unassigned' } })
    .select('_id')
    .lean();
  return Question.find({
    topicId,
    status: 'approved',
    chunkId: { $in: chunks.map((chunk) => chunk._id) }
  })
    .select(QUESTION_FIELDS)
    .lean();
}

async function buildRetest(userId, gaps) {
  const weakTopics = gaps.filter((topic) => topic.gap > 0.05);
  if (weakTopics.length === 0) {
    return { error: 'No weak topics: no retest needed' };
  }

  const topics = await Topic.find().sort({ order: 1, _id: 1 }).lean();
  const latestAttempt = await Attempt.findOne({ userId })
    .sort({ createdAt: -1, _id: -1 })
    .select('testId')
    .lean();
  const lastTestId = latestAttempt && latestAttempt.testId;
  const recentAttempts = lastTestId
    ? await Attempt.find({ userId, testId: lastTestId }).select('questionId').lean()
    : [];
  const recentQuestionIds = new Set(recentAttempts.map((attempt) => attempt.questionId.toString()));
  const pools = new Map();
  const gapById = new Map(gaps.map((topic) => [topic.topicId, topic]));

  for (const topic of topics) {
    const approved = await getApprovedQuestions(topic._id);
    pools.set(topic._id.toString(), {
      all: approved,
      available: approved.filter((question) => !recentQuestionIds.has(question._id.toString()))
    });
  }

  const availableCounts = new Map(
    weakTopics.map((topic) => [
      topic.topicId,
      (pools.get(topic.topicId) || { available: [] }).available.length
    ])
  );
  const allocations = allocateByGap(weakTopics, availableCounts, TEST_SIZE);
  const selected = [];
  const selectedIds = new Set();

  function addQuestions(topic, candidates, count) {
    const mastery = gapById.get(topic.topicId).mastery;
    const choices = preferredFirst(
      candidates.filter((question) => !selectedIds.has(question._id.toString())),
      mastery
    );
    for (const question of choices.slice(0, count)) {
      selectedIds.add(question._id.toString());
      selected.push(toLearnerQuestion(question, { _id: topic.topicId, name: topic.topicName }));
    }
  }

  for (const topic of weakTopics) {
    addQuestions(topic, pools.get(topic.topicId).available, allocations.get(topic.topicId));
  }

  let remaining = TEST_SIZE - selected.length;
  const nonWeakTopics = gaps
    .filter((topic) => topic.gap <= 0.05)
    .sort((left, right) => left.mastery - right.mastery);
  for (const topic of nonWeakTopics) {
    if (remaining === 0) break;
    const pool = pools.get(topic.topicId);
    const before = selected.length;
    addQuestions(topic, pool ? pool.available : [], remaining);
    remaining -= selected.length - before;
  }

  remaining = TEST_SIZE - selected.length;
  if (remaining > 0) {
    const lowestMasteryFirst = [...gaps].sort((left, right) => left.mastery - right.mastery);
    for (const topic of lowestMasteryFirst) {
      if (remaining === 0) break;
      const pool = pools.get(topic.topicId);
      const repeated = pool
        ? pool.all.filter((question) => recentQuestionIds.has(question._id.toString()))
        : [];
      const before = selected.length;
      addQuestions(topic, repeated, remaining);
      remaining -= selected.length - before;
    }
  }

  if (selected.length < TEST_SIZE) {
    return { error: `Not enough approved questions to build an ${TEST_SIZE}-question retest` };
  }

  return { questions: shuffle(selected) };
}

router.post('/start', ...learnerOnly, async (req, res) => {
  const phase = req.body && req.body.phase;
  if (phase !== 'diagnostic' && phase !== 'retest') {
    return res.status(400).json({ error: 'phase not supported yet' });
  }

  try {
    if (phase === 'retest') {
      const gaps = await computeGaps(req.user.id);
      const retest = await buildRetest(req.user.id, gaps);
      if (retest.error) {
        return res.status(400).json({ error: retest.error });
      }

      return res.json({
        testId: `retest-${crypto.randomUUID()}`,
        phase: 'retest',
        questions: retest.questions
      });
    }

    const topics = await Topic.find().sort({ order: 1, _id: 1 }).lean();
    if (topics.length !== 5) {
      return res.status(400).json({ error: 'Diagnostic test requires all 5 seeded topics' });
    }

    const questions = [];
    for (const topic of topics) {
      const approved = await getApprovedQuestions(topic._id);

      if (approved.length < 2) {
        return res.status(400).json({
          error: `Topic "${topic.name}" has fewer than 2 approved questions`
        });
      }

      questions.push(
        ...shuffle(approved).slice(0, 2).map((question) => toLearnerQuestion(question, topic))
      );
    }

    return res.json({
      testId: `diagnostic-${crypto.randomUUID()}`,
      phase: 'diagnostic',
      questions
    });
  } catch (error) {
    console.error('Starting test failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/answer', ...learnerOnly, async (req, res) => {
  const { testId, questionId, chosenIndex, timeMs } = req.body || {};
  if (
    typeof testId !== 'string' ||
    !testId.trim() ||
    !mongoose.Types.ObjectId.isValid(questionId) ||
    !Number.isInteger(chosenIndex) ||
    chosenIndex < 0 ||
    chosenIndex > 3 ||
    typeof timeMs !== 'number' ||
    !Number.isFinite(timeMs) ||
    timeMs < 0
  ) {
    return res.status(400).json({ error: 'Invalid answer input' });
  }

  try {
    const question = await Question.findById(questionId)
      .select('_id topicId correctIndex explanation status')
      .lean();

    if (!question) {
      return res.status(404).json({ error: 'Question not found' });
    }
    if (question.status !== 'approved') {
      return res.status(400).json({ error: 'Question is not approved' });
    }

    const alreadyAnswered = await Attempt.exists({
      userId: req.user.id,
      testId,
      questionId: question._id
    });
    if (alreadyAnswered) {
      return res.status(400).json({ error: 'Question already answered for this test' });
    }

    const correct = chosenIndex === question.correctIndex;
    await Attempt.create({
      userId: req.user.id,
      questionId: question._id,
      topicId: question.topicId,
      testId,
      phase: testPhase(testId),
      chosenIndex,
      correct,
      timeMs
    });

    return res.json({
      correct,
      correctIndex: question.correctIndex,
      explanation: question.explanation
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ error: 'Question already answered for this test' });
    }
    console.error('Saving test answer failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/finish', ...learnerOnly, async (req, res) => {
  const { testId } = req.body || {};
  if (typeof testId !== 'string' || !testId.trim()) {
    return res.status(400).json({ error: 'testId is required' });
  }

  try {
    const attempts = await Attempt.find({ userId: req.user.id, testId })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    if (attempts.length === 0) {
      return res.status(404).json({ error: 'Test has no answers' });
    }

    const topicIds = [...new Set(attempts.map((attempt) => attempt.topicId.toString()))];
    const topics = await Topic.find({ _id: { $in: topicIds } })
      .sort({ order: 1, _id: 1 })
      .lean();
    const summary = [];

    for (const topic of topics) {
      const topicAttempts = attempts.filter(
        (attempt) => attempt.topicId.toString() === topic._id.toString()
      );
      const mastery = await computeMastery(req.user.id, topic._id);
      const attemptCount = await Attempt.countDocuments({
        userId: req.user.id,
        topicId: topic._id
      });

      await Mastery.updateOne(
        { userId: req.user.id, topicId: topic._id },
        {
          $set: {
            userId: req.user.id,
            topicId: topic._id,
            score: mastery,
            attempts: attemptCount
          }
        },
        { upsert: true, runValidators: true }
      );

      summary.push({
        topicName: topic.name,
        correct: topicAttempts.filter((attempt) => attempt.correct).length,
        total: topicAttempts.length,
        mastery
      });
    }

    return res.json({ testId, summary });
  } catch (error) {
    console.error('Finishing test failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
