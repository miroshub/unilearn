// a course and its instructors
const mongoose = require('mongoose');

// unknown fields cause an error
const courseSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 20 },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  term: { type: String, required: true, trim: true, maxlength: 20 },
  // instructors of this course
  instructorIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
}, { strict: 'throw', strictQuery: 'throw' });

module.exports = mongoose.model('Course', courseSchema, 'courses');
