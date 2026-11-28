const mongoose = require('mongoose');

const attemptSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question' },
    topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic' },
    testId: String,
    phase: { type: String, enum: ['diagnostic', 'retest'] },
    chosenIndex: { type: Number, min: 0, max: 3 },
    correct: Boolean,
    timeMs: Number
  },
  { timestamps: true }
);

attemptSchema.index({ userId: 1, testId: 1, questionId: 1 }, { unique: true });

module.exports = mongoose.models.Attempt || mongoose.model('Attempt', attemptSchema);
