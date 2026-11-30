// one student try at an online exam
const mongoose = require('mongoose');

// unknown fields cause an error
const examAttemptSchema = new mongoose.Schema({
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // the server clock when the student opened the paper
  startedAt: { type: Date, required: true },
  // empty until the student hands in
  submittedAt: { type: Date, default: null },
  // the chosen option for each question or null if skipped
  answers: { type: [Number], default: undefined },
  // marked by the server and only becomes a grade when the instructor saves it
  score: { type: Number, min: 0 },
}, { strict: 'throw', strictQuery: 'throw' });

// one attempt per student per exam
examAttemptSchema.index({ assignmentId: 1, studentId: 1 }, { unique: true });

module.exports = mongoose.model('ExamAttempt', examAttemptSchema, 'examAttempts');
