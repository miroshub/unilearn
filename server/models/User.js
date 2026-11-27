// one person and clerk keeps the passwords
const mongoose = require('mongoose');

// unknown fields cause an error
const userSchema = new mongoose.Schema({
  // clerk id which is filled in on first sign in
  clerkId: { type: String, unique: true, sparse: true, trim: true, maxlength: 100 },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 254 },
  // only these three roles can exist
  role: { type: String, required: true, enum: ['admin', 'instructor', 'student'] },
  // students only
  studentNumber: { type: String, trim: true, maxlength: 20 },
  // disabled accounts are refused
  status: { type: String, required: true, enum: ['active', 'disabled'], default: 'active' },
  // set when an account is anonymised and then it can never change
  anonymisedAt: { type: Date },
  createdAt: { type: Date, default: Date.now },
}, { strict: 'throw', strictQuery: 'throw' });

module.exports = mongoose.model('User', userSchema, 'users');
