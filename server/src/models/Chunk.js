const mongoose = require('mongoose');

const chunkSchema = new mongoose.Schema(
  {
    materialId: { type: mongoose.Schema.Types.ObjectId, ref: 'Material' },
    topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', default: null },
    heading: String,
    text: String,
    wordCount: Number,
    status: { type: String, enum: ['assigned', 'unassigned'], default: 'assigned' }
  },
  { timestamps: true }
);

module.exports = mongoose.models.Chunk || mongoose.model('Chunk', chunkSchema);
