// src/routes/materials.js
// POST /api/materials - Upload a PDF, extract text, chunk, save to DB.
// Admin only. Uses multer for file upload (memory storage, PDF only, 15 MB limit).

const express = require('express');
const multer = require('multer');
const { verifyToken, requireRole } = require('../middleware/auth');
const { extractText } = require('../services/pdfService');
const { chunkText } = require('../services/chunker');
const { callLLMJson } = require('../config/llm');
const Material = require('../models/Material');
const Chunk = require('../models/Chunk');
const Topic = require('../models/Topic');

const router = express.Router();
const TOPIC_NAMES = [
  'Data Collection',
  'Sampling',
  'Descriptive Statistics',
  'Probability',
  'Estimation'
];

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

/**
 * Match a chunk's chapter to a topic name (case-insensitive).
 * Returns the matching Topic doc or null.
 */
function findTopicByChapter(chapter, topics) {
  if (!chapter) return null;
  const lower = chapter.trim().toLowerCase();
  return topics.find((topic) => topic.name.toLowerCase() === lower) || null;
}

async function findTopicForChunk(chunk, topics) {
  if (chunk.chapter) {
    const topic = findTopicByChapter(chunk.chapter, topics);
    if (!topic) {
      throw new Error(`No topic matches chapter "${chunk.chapter}".`);
    }
    return topic;
  }

  if (process.env.LLM_TAGGING_FALLBACK !== 'true') {
    throw new Error('Chunk has no chapter; LLM_TAGGING_FALLBACK is not enabled.');
  }

  const result = await callLLMJson(
    'You classify study text. Reply with JSON only, no markdown, no extra text.',
    `Topics: ${JSON.stringify(TOPIC_NAMES)}\nText: ${chunk.text}\nReturn: {"topic":"<one topic from the list>","heading":"<5 word title>"}`
  );
  const topic = findTopicByChapter(result.topic, topics);

  if (!topic) {
    throw new Error(`LLM returned an unknown topic: "${result.topic}".`);
  }

  return topic;
}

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
            error: `A ready material with fileName "${fileName}" already exists. Use ?replace=true to replace it.`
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
        throw new Error('PDF contains no chapter sections with headings.');
      }

      // Load all topics from DB for matching
      const topics = await Topic.find({ name: { $in: TOPIC_NAMES } });

      // Assign topicId to each chunk and prepare docs for insertion
      const chunkDocs = [];
      const chunksPerTopic = {}; // { topicName: count }

      for (const chunk of chunks) {
        const topic = await findTopicForChunk(chunk, topics);

        chunkDocs.push({
          materialId: material._id,
          topicId: topic._id,
          heading: chunk.heading,
          text: chunk.text,
          wordCount: chunk.wordCount
        });

        // Count chunks per topic name
        chunksPerTopic[topic.name] = (chunksPerTopic[topic.name] || 0) + 1;
      }

      // Insert all chunks
      await Chunk.insertMany(chunkDocs);

      // Update Material to 'ready' with chunkCount
      material.status = 'ready';
      material.chunkCount = chunkDocs.length;
      await material.save();

      // Return response per SPEC
      return res.json({
        materialId: material._id,
        chunkCount: chunkDocs.length,
        chunksPerTopic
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
      return res.status(500).json({ error: err.message || 'Material upload failed' });
    }
  }
);

module.exports = router;
