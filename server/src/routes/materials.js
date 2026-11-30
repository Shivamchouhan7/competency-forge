// src/routes/materials.js
// POST /api/materials - Upload a PDF, extract text, chunk, save to DB.
// Admin only. Uses multer for file upload (memory storage, PDF only, 15 MB limit).

const express = require('express');
const multer = require('multer');
const { verifyToken, requireRole } = require('../middleware/auth');
const { extractText, NO_USABLE_TEXT_ERROR } = require('../services/pdfService');
const { chunkText } = require('../services/chunker');
const { assignTopic } = require('../services/topicAssigner');
const Material = require('../models/Material');
const Chunk = require('../models/Chunk');
const {
  DEFAULT_CHUNK_LIMIT,
  generateForChunk,
  getCandidateChunks,
  getExistingStems
} = require('../services/questionGenerator');
const Topic = require('../models/Topic');
const mongoose = require('mongoose');

const router = express.Router();
const TOPIC_NAMES = ['Data Collection', 'Sampling', 'Descriptive Statistics', 'Probability', 'Estimation'];

// Configure multer: memory storage, 15 MB limit, PDF only
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  }
});

router.post('/:id/generate', verifyToken, requireRole('admin'), async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid material id' });
  }

  const summary = {
    chunksCompleted: 0,
    generated: 0,
    validated: 0,
    drafts: 0,
    flagged: 0,
    limit: DEFAULT_CHUNK_LIMIT,
    chunks: []
  };

  try {
    const material = await Material.findById(req.params.id).select('_id status').lean();
    if (!material) return res.status(404).json({ error: 'Material not found' });
    if (material.status !== 'ready') {
      return res.status(409).json({ error: 'Material is not ready for question generation' });
    }

    const chunks = await getCandidateChunks(DEFAULT_CHUNK_LIMIT, material._id);
    if (!chunks.length) {
      return res.json({
        ...summary,
        message: 'No eligible assigned chunks remain for this material.'
      });
    }

    const existingStems = await getExistingStems();
    for (const chunk of chunks) {
      try {
        const counts = await generateForChunk(chunk, existingStems);
        summary.chunksCompleted += 1;
        summary.generated += counts.generated;
        summary.validated += counts.validated;
        summary.drafts += counts.drafts;
        summary.flagged += counts.flagged;
        summary.chunks.push({ heading: chunk.heading, ...counts });
      } catch (error) {
        if (error.status === 429) {
          return res.status(429).json({ error: error.message, ...summary });
        }
        throw error;
      }
    }

    return res.json(summary);
  } catch (error) {
    console.error('Material question generation failed:', error);
    return res.status(500).json({
      error: error.message || 'Question generation failed',
      ...summary
    });
  }
});

router.get('/:id/chunks', verifyToken, requireRole('admin'), async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid material id' });
  }

  try {
    const material = await Material.findById(req.params.id).select('_id').lean();
    if (!material) return res.status(404).json({ error: 'Material not found' });

    const chunks = await Chunk.find({ materialId: material._id })
      .populate('topicId', 'name')
      .lean();
    return res.json(chunks.map((chunk) => ({
      id: chunk._id.toString(),
      heading: chunk.heading,
      wordCount: chunk.wordCount,
      topicName: chunk.topicId ? chunk.topicId.name : null,
      status: chunk.status || (chunk.topicId ? 'assigned' : 'unassigned')
    })));
  } catch (error) {
    console.error('Listing material chunks failed:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/materials
// Upload a PDF, extract, chunk, assign topics, save chunks.
router.post(
  '/',
  verifyToken,
  requireRole('admin'),
  (req, res, next) => {
    // Wrap multer to catch its errors (file too large, wrong type)
    upload.single('file')(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: 'File exceeds 15 MB limit' });
        }
        return res.status(400).json({ error: err.message });
      }
      next();
    });
  },
  async (req, res) => {
    let material = null;

    try {
      // Check that a file was uploaded
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
      }

      const fileName = req.file.originalname;

      // Check for duplicate Material with same fileName and status 'ready'
      const existing = await Material.findOne({ fileName, status: 'ready' });
      if (existing) {
        if (req.query.replace === 'true') {
          // Delete the old material and its chunks
          await Chunk.deleteMany({ materialId: existing._id });
          await Material.deleteOne({ _id: existing._id });
        } else {
          return res.status(409).json({
            error: `A ready material with fileName "${fileName}" already exists.`
          });
        }
      }

      // Create Material with status 'processing'
      material = await Material.create({
        title: fileName.replace(/\.pdf$/i, ''),
        fileName,
        uploadedBy: req.user.id,
        status: 'processing'
      });

      // Extract text from PDF
      const text = await extractText(req.file.buffer);

      // Chunk the text
      const chunks = chunkText(text);
      if (chunks.length === 0) {
        throw new Error(NO_USABLE_TEXT_ERROR);
      }

      // Load all topics from DB for matching
      const topics = await Topic.find({ name: { $in: TOPIC_NAMES } });

      // Assign topicId to each chunk and prepare docs for insertion
      const chunkDocs = [];
      const chunksPerTopic = {}; // { topicName: count }

      for (const chunk of chunks) {
        const assignment = await assignTopic(chunk, topics);

        chunkDocs.push({
          materialId: material._id,
          topicId: assignment.topicId,
          status: assignment.status,
          heading: chunk.heading,
          text: chunk.text,
          wordCount: chunk.wordCount
        });

        if (assignment.topicId) {
          const topic = topics.find((item) => item._id.equals(assignment.topicId));
          chunksPerTopic[topic.name] = (chunksPerTopic[topic.name] || 0) + 1;
        }
      }

      // Insert all chunks
      const savedChunks = await Chunk.insertMany(chunkDocs);

      // Update Material to 'ready' with chunkCount
      material.status = 'ready';
      material.chunkCount = chunkDocs.length;
      await material.save();

      // Return response per SPEC
      return res.json({
        materialId: material._id,
        chunkCount: chunkDocs.length,
        chunksPerTopic,
        unassigned: savedChunks
          .filter((chunk) => chunk.status === 'unassigned')
          .map((chunk) => ({ chunkId: chunk._id, heading: chunk.heading }))
      });
    } catch (err) {
      // On any failure, set Material status to 'failed' if it was created
      if (material) {
        try {
          material.status = 'failed';
          await material.save();
        } catch (statusError) {
          console.error('Failed to mark material as failed:', statusError);
        }
      }
      console.error('Material upload error:', err);
      return res.status(err.message === NO_USABLE_TEXT_ERROR ? 400 : 500)
        .json({ error: err.message || 'Material upload failed' });
    }
  }
);

module.exports = router;
