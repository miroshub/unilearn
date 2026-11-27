// a student PDF for one assignment
const mongoose = require('mongoose');

// unknown fields cause an error
const submissionSchema = new mongoose.Schema({
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // the encrypted PDF which is only loaded on download
  file: { type: Buffer, required: true, select: false },
  // the file key locked with the master key
  wrappedKey: { type: Buffer, required: true, select: false },
  // fingerprint of the original PDF
  fileSha256: { type: String, required: true, match: /^[0-9a-f]{64}$/ },
  // signature that proves the server accepted this file
  receiptSignature: { type: String, required: true },
  submittedAt: { type: Date, default: Date.now },
}, { strict: 'throw', strictQuery: 'throw' });

// one submission per student per assignment
submissionSchema.index({ assignmentId: 1, studentId: 1 }, { unique: true });

module.exports = mongoose.model('Submission', submissionSchema, 'submissions');
