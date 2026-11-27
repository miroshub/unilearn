// a student's score for one assignment or exam. every change goes in the audit log (7.6.1)
const mongoose = require('mongoose');

// security 7.2.3 / 7.3.4: unknown fields cause an error, they dont get saved or ignored (OWASP A03)
const gradeSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true },
  // the grading route checks this against the assignment's maxScore
  score: { type: Number, required: true, min: 0 },
  // the instructor who gave the grade (or changed it last) and when
  gradedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  gradedAt: { type: Date, default: Date.now },
  // the unilearn RSA signature over the grade (pki.js gradeText), if the score is changed outside unilearn it breaks
  signature: { type: String, required: true },
}, { strict: 'throw', strictQuery: 'throw' });

// one grade per student per assignment
gradeSchema.index({ studentId: 1, assignmentId: 1 }, { unique: true });

module.exports = mongoose.model('Grade', gradeSchema, 'grades');
