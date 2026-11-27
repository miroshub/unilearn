// links a student to a course and only admins make these
const mongoose = require('mongoose');

// unknown fields cause an error
const enrollmentSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  enrolledAt: { type: Date, default: Date.now },
}, { strict: 'throw', strictQuery: 'throw' });

// a student can only be enrolled once
enrollmentSchema.index({ studentId: 1, courseId: 1 }, { unique: true });

module.exports = mongoose.model('Enrollment', enrollmentSchema, 'enrollments');
