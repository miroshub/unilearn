// an assignment or an exam
const mongoose = require('mongoose');

// one multiple choice question of an online exam
const questionSchema = new mongoose.Schema({
  text: { type: String, required: true, maxlength: 1000 },
  options: { type: [String], required: true },
  correctIndex: { type: Number, required: true, min: 0 },
}, { _id: false, strict: 'throw' });

// unknown fields cause an error
const assignmentSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  type: { type: String, required: true, enum: ['assignment', 'exam'], default: 'assignment' },
  // deadline checked with the server clock
  dueAt: { type: Date, required: true },
  maxScore: { type: Number, required: true, min: 1, max: 1000 },
  // minutes an online exam stays open after it starts
  durationMinutes: { type: Number, min: 1, max: 300 },
  // the questions and answers are never loaded unless a route asks for them
  questions: { type: [questionSchema], select: false, default: undefined },
}, { strict: 'throw', strictQuery: 'throw' });

module.exports = mongoose.model('Assignment', assignmentSchema, 'assignments');
