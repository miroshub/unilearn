// a course material PDF uploaded by the instructor of the course (8th collection, DECISIONS D19)
const mongoose = require('mongoose');

// security 7.2.3 / 7.3.4: unknown fields cause an error, they dont get saved or ignored (OWASP A03)
const materialSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  // the PDF, encrypted with AES-256-GCM using its own session key (D38, D40, see fileCrypto.js)
  // not loaded in lists, only when downloading
  file: { type: Buffer, required: true, select: false },
  // that session key, encrypted ("wrapped") with the master key
  wrappedKey: { type: Buffer, required: true, select: false },
  // SHA-256 fingerprint of the original PDF (64 hex characters)
  fileSha256: { type: String, required: true, match: /^[0-9a-f]{64}$/ },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, default: Date.now },
}, { strict: 'throw', strictQuery: 'throw' });

module.exports = mongoose.model('Material', materialSchema, 'materials');
