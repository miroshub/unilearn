// links one student to one course. only admins make these (students cant enrol themselves)
const mongoose = require('mongoose');

// security 7.2.3 / 7.3.4: unknown fields cause an error, they dont get saved or ignored (OWASP A03)
const enrollmentSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  enrolledAt: { type: Date, default: Date.now },
}, { strict: 'throw', strictQuery: 'throw' });

// a student can only be enrolled in the same course once
enrollmentSchema.index({ studentId: 1, courseId: 1 }, { unique: true });

module.exports = mongoose.model('Enrollment', enrollmentSchema, 'enrollments');
