const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const { verifyToken, requireRole } = require('../middleware/auth');
const Attempt = require('../models/Attempt');
const Mastery = require('../models/Mastery');
const Question = require('../models/Question');
const Topic = require('../models/Topic');
const { computeMastery } = require('../services/mastery');

const router = express.Router();
const learnerOnly = [verifyToken, requireRole('learner')];

function sampleQuestions(questions, count) {
  const shuffled = [...questions];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const otherIndex = crypto.randomInt(index + 1);
    [shuffled[index], shuffled[otherIndex]] = [shuffled[otherIndex], shuffled[index]];
  }
  return shuffled.slice(0, count);
}

router.post('/start', ...learnerOnly, async (req, res) => {
  if (!req.body || req.body.phase !== 'diagnostic') {
    return res.status(400).json({ error: 'phase not supported yet' });
  }

  try {
    const topics = await Topic.find().sort({ order: 1, _id: 1 }).lean();
    if (topics.length !== 5) {
      return res.status(400).json({ error: 'Diagnostic test requires all 5 seeded topics' });
    }

    const questions = [];
    for (const topic of topics) {
      const approved = await Question.find({ topicId: topic._id, status: 'approved' })
        .select('_id topicId stem options difficulty')
        .lean();

      if (approved.length < 2) {
        return res.status(400).json({
          error: `Topic "${topic.name}" has fewer than 2 approved questions`
        });
      }

      questions.push(
        ...sampleQuestions(approved, 2).map((question) => ({
          id: question._id.toString(),
          topicId: topic._id.toString(),
          topicName: topic.name,
          stem: question.stem,
          options: question.options,
          difficulty: question.difficulty
        }))
      );
    }

    return res.json({
      testId: crypto.randomUUID(),
      phase: 'diagnostic',
      questions
    });
  } catch (error) {
    console.error('Starting diagnostic test failed:', error);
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
      phase: 'diagnostic',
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
