const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { verifyToken, requireRole } = require('../middleware/auth');
const Attempt = require('../models/Attempt');
const Mastery = require('../models/Mastery');
const Question = require('../models/Question');
const Topic = require('../models/Topic');
const User = require('../models/User');
const { getTarget } = require('../config/targets');

const router = express.Router();
const JOB_ROLES = ['field-officer', 'analyst', 'default'];
const TEMP_PASSWORD_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function generateTemporaryPassword() {
  let password = '';
  while (password.length < 12) {
    for (const byte of crypto.randomBytes(16)) {
      if (byte >= 248) continue;
      password += TEMP_PASSWORD_CHARACTERS[byte % TEMP_PASSWORD_CHARACTERS.length];
      if (password.length === 12) break;
    }
  }
  return password;
}

// GET /api/admin/ping: Admin-only ping endpoint for testing role protection
router.get('/ping', verifyToken, requireRole('admin'), (req, res) => {
  res.json({ ok: true });
});

router.post('/users', verifyToken, requireRole('admin'), async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Request body must be an object' });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const jobRole = body.jobRole;
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'A non-empty name and valid email are required' });
  }
  if (!JOB_ROLES.includes(jobRole)) {
    return res.status(400).json({ error: `jobRole must be one of: ${JOB_ROLES.join(', ')}` });
  }

  let coordinatorId = req.user.id;
  if (body.coordinatorId !== undefined && body.coordinatorId !== null) {
    if (typeof body.coordinatorId !== 'string' || !mongoose.isValidObjectId(body.coordinatorId)) {
      return res.status(400).json({ error: 'coordinatorId must be a valid admin id' });
    }
    coordinatorId = body.coordinatorId;
  }

  try {
    const coordinator = await User.findById(coordinatorId).select('_id role').lean();
    if (!coordinator || coordinator.role !== 'admin') {
      return res.status(400).json({ error: 'coordinatorId must identify an admin' });
    }
    if (await User.exists({ email })) {
      return res.status(409).json({ error: 'A user with this email already exists' });
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);
    const learner = await User.create({
      name,
      email,
      jobRole,
      role: 'learner',
      coordinatorId: coordinator._id,
      passwordHash,
      mustChangePassword: true
    });

    return res.status(201).json({
      id: learner._id.toString(),
      name: learner.name,
      email: learner.email,
      jobRole: learner.jobRole,
      temporaryPassword
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'A user with this email already exists' });
    }
    console.error('Admin learner creation failed:', error.message);
    return res.status(500).json({ error: 'Failed to create learner account' });
  }
});

router.delete('/users/:id', verifyToken, requireRole('admin'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid learner id' });
  }

  let session;
  try {
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      const learner = await User.findOne({
        _id: req.params.id,
        role: 'learner',
        coordinatorId: req.user.id
      })
        .select('_id')
        .session(session)
        .lean();

      if (!learner) {
        const error = new Error('Learner not found');
        error.status = 404;
        throw error;
      }

      await Attempt.deleteMany({ userId: learner._id }).session(session);
      await Mastery.deleteMany({ userId: learner._id }).session(session);
      const deletion = await User.deleteOne({ _id: learner._id }).session(session);
      if (deletion.deletedCount !== 1) {
        const error = new Error('Learner not found');
        error.status = 404;
        throw error;
      }
    });

    return res.json({ deleted: true });
  } catch (error) {
    if (error.status === 404) {
      return res.status(404).json({ error: error.message });
    }
    console.error('Admin learner deletion failed:', error);
    return res.status(500).json({ error: 'Failed to delete learner' });
  } finally {
    if (session) await session.endSession();
  }
});

router.get('/cohort', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const [topics, learners] = await Promise.all([
      Topic.find().sort({ order: 1, _id: 1 }).lean(),
      User.find({ role: 'learner', coordinatorId: req.user.id }).select('_id jobRole').lean()
    ]);
    const learnerIds = learners.map((learner) => learner._id);
    const topicIds = topics.map((topic) => topic._id);
    const masteryRecords = learnerIds.length && topicIds.length
      ? await Mastery.find({
        userId: { $in: learnerIds },
        topicId: { $in: topicIds },
        attempts: { $gt: 0 }
      }).lean()
      : [];
    const learnerById = new Map(learners.map((learner) => [learner._id.toString(), learner]));
    const masteryByTopic = new Map();

    for (const record of masteryRecords) {
      const topicId = record.topicId.toString();
      const learner = learnerById.get(record.userId.toString());
      if (!learner) continue;
      if (!masteryByTopic.has(topicId)) masteryByTopic.set(topicId, []);
      masteryByTopic.get(topicId).push({
        score: record.score,
        target: learner.jobRole
      });
    }

    return res.json(topics.map((topic) => {
      const records = masteryByTopic.get(topic._id.toString()) || [];
      const scores = records.map((record) => record.score);
      const targets = records.map((record) => getTarget(record.target, topic.name));
      const averageMastery = scores.length
        ? scores.reduce((sum, score) => sum + score, 0) / scores.length
        : 0;
      const averageTarget = targets.length
        ? targets.reduce((sum, target) => sum + target, 0) / targets.length
        : 0;

      return {
        topicName: topic.name,
        averageMastery,
        averageTarget,
        averageGap: Math.max(0, averageTarget - averageMastery),
        learnersBelowTarget: records.filter(
          (record, index) => record.score < targets[index]
        ).length,
        learnersAttempted: records.length
      };
    }));
  } catch (error) {
    console.error('Cohort analytics failed:', error);
    return res.status(500).json({ error: 'Failed to load cohort analytics' });
  }
});

router.get('/learners', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const [topics, learners] = await Promise.all([
      Topic.find().select('name').sort({ order: 1, _id: 1 }).lean(),
      User.find({ role: 'learner', coordinatorId: req.user.id })
        .select('_id name jobRole')
        .sort({ name: 1, _id: 1 })
        .lean()
    ]);
    const learnerIds = learners.map((learner) => learner._id);
    const topicIds = topics.map((topic) => topic._id);
    const masteryRecords = learnerIds.length && topicIds.length
      ? await Mastery.find({
        userId: { $in: learnerIds },
        topicId: { $in: topicIds }
      }).select('userId topicId score').lean()
      : [];
    const masteryByLearnerAndTopic = new Map(
      masteryRecords.map((record) => [
        `${record.userId.toString()}:${record.topicId.toString()}`,
        record.score
      ])
    );

    return res.json(learners.map((learner) => ({
      id: learner._id.toString(),
      name: learner.name,
      jobRole: learner.jobRole,
      masterySummary: topics.map((topic) => ({
        topicName: topic.name,
        mastery: masteryByLearnerAndTopic.get(
          `${learner._id.toString()}:${topic._id.toString()}`
        ) ?? 0
      }))
    })));
  } catch (error) {
    console.error('Admin learner list failed:', error);
    return res.status(500).json({ error: 'Failed to load learners' });
  }
});

router.get('/question-stats', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const questions = await Question.find({ status: 'approved' })
      .select('_id stem topicId')
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    const questionIds = questions.map((question) => question._id);
    const topicIds = [...new Set(questions.map((question) => question.topicId?.toString()).filter(Boolean))];
    const [attempts, topics] = await Promise.all([
      questionIds.length
        ? Attempt.find({ questionId: { $in: questionIds } })
          .select('questionId correct chosenIndex timeMs')
          .lean()
        : [],
      topicIds.length ? Topic.find({ _id: { $in: topicIds } }).select('name').lean() : []
    ]);
    const topicNames = new Map(topics.map((topic) => [topic._id.toString(), topic.name]));
    const attemptsByQuestion = new Map();

    for (const attempt of attempts) {
      const questionId = attempt.questionId.toString();
      if (!attemptsByQuestion.has(questionId)) attemptsByQuestion.set(questionId, []);
      attemptsByQuestion.get(questionId).push(attempt);
    }

    return res.json(questions.map((question) => {
      const questionAttempts = attemptsByQuestion.get(question._id.toString()) || [];
      const wrongAnswerCounts = new Map();
      let totalTimeMs = 0;

      for (const attempt of questionAttempts) {
        totalTimeMs += attempt.timeMs || 0;
        if (!attempt.correct && Number.isInteger(attempt.chosenIndex)) {
          wrongAnswerCounts.set(
            attempt.chosenIndex,
            (wrongAnswerCounts.get(attempt.chosenIndex) || 0) + 1
          );
        }
      }

      let mostChosenWrongIndex = null;
      for (const [chosenIndex, count] of wrongAnswerCounts) {
        if (
          mostChosenWrongIndex === null ||
          count > wrongAnswerCounts.get(mostChosenWrongIndex)
        ) {
          mostChosenWrongIndex = chosenIndex;
        }
      }

      return {
        questionId: question._id.toString(),
        stem: question.stem,
        topicName: topicNames.get(question.topicId?.toString()) || null,
        attempts: questionAttempts.length,
        accuracy: questionAttempts.length
          ? questionAttempts.filter((attempt) => attempt.correct).length / questionAttempts.length
          : null,
        avgTimeMs: questionAttempts.length ? totalTimeMs / questionAttempts.length : 0,
        mostChosenWrongIndex
      };
    }));
  } catch (error) {
    console.error('Question statistics failed:', error);
    return res.status(500).json({ error: 'Failed to load question statistics' });
  }
});

module.exports = router;
