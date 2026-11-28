const mongoose = require('mongoose');

const materialSchema = new mongoose.Schema(
  {
    title: String,
    fileName: String,
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    status: { type: String, enum: ['processing', 'ready', 'failed'] },
    chunkCount: Number
  },
  { timestamps: true }
);

module.exports = mongoose.models.Material || mongoose.model('Material', materialSchema);
