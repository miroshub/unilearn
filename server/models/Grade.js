// a student score for one assignment
const mongoose = require('mongoose');

// unknown fields cause an error
const gradeSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true },
  // checked against the max score
  score: { type: Number, required: true, min: 0 },
  // who gave the grade and when
  gradedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  gradedAt: { type: Date, default: Date.now },
  // signature that breaks if the score is changed outside the app
  signature: { type: String, required: true },
}, { strict: 'throw', strictQuery: 'throw' });

// one grade per student per assignment
gradeSchema.index({ studentId: 1, assignmentId: 1 }, { unique: true });

module.exports = mongoose.model('Grade', gradeSchema, 'grades');
