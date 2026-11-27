// a course material PDF
const mongoose = require('mongoose');

// unknown fields cause an error
const materialSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  // the encrypted PDF which is only loaded on download
  file: { type: Buffer, required: true, select: false },
  // the file key locked with the master key
  wrappedKey: { type: Buffer, required: true, select: false },
  // fingerprint of the original PDF
  fileSha256: { type: String, required: true, match: /^[0-9a-f]{64}$/ },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, default: Date.now },
}, { strict: 'throw', strictQuery: 'throw' });

module.exports = mongoose.model('Material', materialSchema, 'materials');
