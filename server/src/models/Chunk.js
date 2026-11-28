const mongoose = require('mongoose');

const chunkSchema = new mongoose.Schema(
  {
    materialId: { type: mongoose.Schema.Types.ObjectId, ref: 'Material' },
    topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic' },
    heading: String,
    text: String,
    wordCount: Number
  },
  { timestamps: true }
);

module.exports = mongoose.models.Chunk || mongoose.model('Chunk', chunkSchema);
