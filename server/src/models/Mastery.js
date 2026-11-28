const mongoose = require('mongoose');

const masterySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic' },
    score: { type: Number, min: 0, max: 1 },
    attempts: Number
  },
  { timestamps: true }
);

masterySchema.index({ userId: 1, topicId: 1 }, { unique: true });

module.exports = mongoose.models.Mastery || mongoose.model('Mastery', masterySchema);
