const mongoose = require('mongoose');

const moduleSchema = new mongoose.Schema(
  {
    topicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic' },
    title: String,
    type: { type: String, enum: ['chunk', 'link'] },
    chunkId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chunk',
      required: function requiredChunkId() {
        return this.type === 'chunk';
      }
    },
    url: {
      type: String,
      required: function requiredUrl() {
        return this.type === 'link';
      }
    },
    minutes: Number
  },
  { timestamps: true }
);

module.exports = mongoose.models.Module || mongoose.model('Module', moduleSchema);
