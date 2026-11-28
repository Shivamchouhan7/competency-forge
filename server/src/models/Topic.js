const mongoose = require('mongoose');

const topicSchema = new mongoose.Schema(
  {
    name: { type: String, unique: true },
    prerequisites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Topic' }],
    order: Number
  },
  { timestamps: true }
);

module.exports = mongoose.models.Topic || mongoose.model('Topic', topicSchema);
