const express = require('express');
const mongoose = require('mongoose');
const { verifyToken } = require('../middleware/auth');
const Chunk = require('../models/Chunk');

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
      topicName: chunk.topicId.name
    });
  } catch (error) {
    console.error('Fetching chunk failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
