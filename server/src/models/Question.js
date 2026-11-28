const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema(
  {
    chunkId: { type: mongoose.Schema.Types.ObjectId, ref: 'Chunk' },
    topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic' },
    stem: String,
    options: {
      type: [String],
      validate: {
        validator: (options) => options.length === 4,
        message: 'A question must have exactly 4 options'
      }
    },
    correctIndex: { type: Number, min: 0, max: 3 },
    explanation: String,
    difficulty: { type: Number, enum: [1, 2, 3] },
    status: { type: String, enum: ['draft', 'approved', 'flagged', 'rejected'] }
  },
  { timestamps: true }
);

module.exports = mongoose.models.Question || mongoose.model('Question', questionSchema);
