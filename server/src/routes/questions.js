const express = require('express');
const mongoose = require('mongoose');
const { verifyToken, requireRole } = require('../middleware/auth');
const Attempt = require('../models/Attempt');
const Chunk = require('../models/Chunk');
const Question = require('../models/Question');
const Topic = require('../models/Topic');

const router = express.Router();
const QUESTION_STATUSES = ['draft', 'approved', 'flagged', 'rejected'];
const PATCH_FIELDS = new Set([
  'status',
  'stem',
  'options',
  'correctIndex',
  'explanation',
  'difficulty'
]);

router.use(verifyToken, requireRole('admin'));

router.get('/', async (req, res) => {
  const { status, topicId } = req.query;
  const filter = {};

  if (status) {
    if (!QUESTION_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `Invalid status. Allowed values: ${QUESTION_STATUSES.join(', ')}`
      });
    }
    filter.status = status;
  }

  if (topicId) {
    if (!mongoose.isValidObjectId(topicId)) {
      return res.status(400).json({ error: 'Invalid topicId' });
    }
    filter.topicId = topicId;
  }

  try {
    const questions = await Question.find(filter).sort({ createdAt: -1 }).lean();
    const topicIds = [...new Set(questions.map((question) => question.topicId?.toString()).filter(Boolean))];
    const chunkIds = [...new Set(questions.map((question) => question.chunkId?.toString()).filter(Boolean))];
    const [topics, chunks] = await Promise.all([
      Topic.find({ _id: { $in: topicIds } }, { name: 1 }).lean(),
      Chunk.find({ _id: { $in: chunkIds } }, { heading: 1, text: 1 }).lean()
    ]);
    const topicNames = new Map(topics.map((topic) => [topic._id.toString(), topic.name]));
    const chunkDetails = new Map(chunks.map((chunk) => [chunk._id.toString(), chunk]));

    return res.json(questions.map((question) => {
      const chunk = chunkDetails.get(question.chunkId?.toString());
      return {
        ...question,
        topicName: topicNames.get(question.topicId?.toString()) || null,
        chunkHeading: chunk?.heading || null,
        chunkText: chunk?.text || null
      };
    }));
  } catch (error) {
    console.error('Question list failed:', error);
    return res.status(500).json({ error: 'Failed to load questions' });
  }
});

router.patch('/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid question id' });
  }
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Request body must be an object' });
  }

  const fields = Object.keys(req.body);
  const unsupportedFields = fields.filter((field) => !PATCH_FIELDS.has(field));
  if (unsupportedFields.length) {
    return res.status(400).json({ error: `Unsupported field: ${unsupportedFields.join(', ')}` });
  }
  if (!fields.length) {
    return res.status(400).json({ error: 'At least one question field is required' });
  }

  const { status, stem, options, correctIndex, explanation, difficulty } = req.body;

  if (Object.prototype.hasOwnProperty.call(req.body, 'status') && !QUESTION_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Invalid status. Allowed values: ${QUESTION_STATUSES.join(', ')}` });
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'stem') && (typeof stem !== 'string' || !stem.trim())) {
    return res.status(400).json({ error: 'stem must be a non-empty string' });
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'options')) {
    if (!Array.isArray(options) || options.length !== 4) {
      return res.status(400).json({ error: 'options must contain exactly 4 strings' });
    }
    if (options.some((option) => typeof option !== 'string' || !option.trim())) {
      return res.status(400).json({ error: 'Each option must be a non-empty string' });
    }
    const normalizedOptions = options.map((option) => option.trim().toLocaleLowerCase());
    if (new Set(normalizedOptions).size !== 4) {
      return res.status(400).json({ error: 'options must be distinct' });
    }
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'correctIndex') &&
      (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3)) {
    return res.status(400).json({ error: 'correctIndex must be an integer from 0 to 3' });
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'difficulty') &&
      (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 3)) {
    return res.status(400).json({ error: 'difficulty must be an integer from 1 to 3' });
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'explanation') && typeof explanation !== 'string') {
    return res.status(400).json({ error: 'explanation must be a string' });
  }

  const update = { ...req.body };
  if (Array.isArray(update.options)) {
    update.options = update.options.map((option) => option.trim());
  }
  if (typeof update.stem === 'string') {
    update.stem = update.stem.trim();
  }

  try {
    const question = await Question.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true, runValidators: true }
    ).lean();
    if (!question) {
      return res.status(404).json({ error: 'Question not found' });
    }
    return res.json(question);
  } catch (error) {
    console.error('Question update failed:', error);
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return res.status(400).json({ error: 'Question update failed validation' });
    }
    return res.status(500).json({ error: 'Failed to update question' });
  }
});

router.delete('/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid question id' });
  }

  try {
    const question = await Question.findById(req.params.id).select('_id').lean();
    if (!question) {
      return res.status(404).json({ error: 'Question not found' });
    }

    if (await Attempt.exists({ questionId: question._id })) {
      return res.status(409).json({ error: 'This question has attempts; reject it instead.' });
    }

    await Question.deleteOne({ _id: question._id });
    return res.json({ deleted: true });
  } catch (error) {
    console.error('Question delete failed:', error);
    return res.status(500).json({ error: 'Failed to delete question' });
  }
});

module.exports = router;
