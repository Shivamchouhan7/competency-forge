const express = require('express');
const { verifyToken, requireRole } = require('../middleware/auth');
const Attempt = require('../models/Attempt');
const Mastery = require('../models/Mastery');
const Question = require('../models/Question');
const Topic = require('../models/Topic');
const User = require('../models/User');
const { getTarget } = require('../config/targets');

const router = express.Router();

// GET /api/admin/ping: Admin-only ping endpoint for testing role protection
router.get('/ping', verifyToken, requireRole('admin'), (req, res) => {
  res.json({ ok: true });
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
