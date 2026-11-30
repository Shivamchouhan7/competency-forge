const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: String,
    email: { type: String, unique: true },
    passwordHash: String,
    role: { type: String, enum: ['learner', 'admin'] },
    jobRole: { type: String, default: 'default' },
    coordinatorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    mustChangePassword: { type: Boolean, default: false }
  },
  { timestamps: true }
);

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
