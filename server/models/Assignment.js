// an assignment or an exam
const mongoose = require('mongoose');

// unknown fields cause an error
const assignmentSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  type: { type: String, required: true, enum: ['assignment', 'exam'], default: 'assignment' },
  // deadline checked with the server clock
  dueAt: { type: Date, required: true },
  maxScore: { type: Number, required: true, min: 1, max: 1000 },
}, { strict: 'throw', strictQuery: 'throw' });

module.exports = mongoose.model('Assignment', assignmentSchema, 'assignments');
