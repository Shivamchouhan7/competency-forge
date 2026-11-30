const express = require('express');
const mongoose = require('mongoose');
const { verifyToken, requireRole } = require('../middleware/auth');
const Chunk = require('../models/Chunk');
const Topic = require('../models/Topic');

const router = express.Router();

router.get('/:id', verifyToken, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid chunk id' });
  }

  try {
    const chunk = await Chunk.findById(req.params.id).populate('topicId', 'name').lean();
    if (!chunk) {
      return res.status(404).json({ error: 'Chunk not found' });
    }

    return res.json({
      id: chunk._id.toString(),
      heading: chunk.heading,
      text: chunk.text,
      wordCount: chunk.wordCount,
      topicName: chunk.topicId ? chunk.topicId.name : null
    });
  } catch (error) {
    console.error('Fetching chunk failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/:id', verifyToken, requireRole('admin'), async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid chunk id' });
  }
  if (!req.body || typeof req.body.topicId !== 'string' || !mongoose.Types.ObjectId.isValid(req.body.topicId)) {
    return res.status(400).json({ error: 'A valid topicId is required' });
  }

  try {
    const topic = await Topic.findById(req.body.topicId).select('_id').lean();
    if (!topic) return res.status(400).json({ error: 'Topic not found' });

    const chunk = await Chunk.findByIdAndUpdate(
      req.params.id,
      { topicId: topic._id, status: 'assigned' },
      { new: true, runValidators: true }
    ).populate('topicId', 'name');
    if (!chunk) return res.status(404).json({ error: 'Chunk not found' });

    return res.json({
      id: chunk._id.toString(),
      heading: chunk.heading,
      wordCount: chunk.wordCount,
      topicName: chunk.topicId.name,
      status: chunk.status
    });
  } catch (error) {
    console.error('Updating chunk topic failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
