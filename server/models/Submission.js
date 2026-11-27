// a student's PDF for one assignment, saved inside the document as bytes (D7)
const mongoose = require('mongoose');

// security 7.2.3 / 7.3.4: unknown fields cause an error, they dont get saved or ignored (OWASP A03)
const submissionSchema = new mongoose.Schema({
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // the PDF, encrypted with AES-256-GCM using its own session key (D38, D40, see fileCrypto.js)
  // select: false means lists never load the file, only a download asks for it
  file: { type: Buffer, required: true, select: false },
  // that session key, encrypted ("wrapped") with the master key, its useless without the master key
  wrappedKey: { type: Buffer, required: true, select: false },
  // SHA-256 fingerprint of the original PDF (64 hex characters), the student sees it as a receipt
  fileSha256: { type: String, required: true, match: /^[0-9a-f]{64}$/ },
  // the unilearn RSA signature over the receipt (pki.js receiptText), proof the server accepted this file
  receiptSignature: { type: String, required: true },
  submittedAt: { type: Date, default: Date.now },
}, { strict: 'throw', strictQuery: 'throw' });

// one submission per student per assignment (D21)
submissionSchema.index({ assignmentId: 1, studentId: 1 }, { unique: true });

module.exports = mongoose.model('Submission', submissionSchema, 'submissions');
