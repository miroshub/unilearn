// one document per person. passwords are not here, clerk keeps them (proposal §5)
const mongoose = require('mongoose');

// security 7.2.3 / 7.3.4: unknown fields cause an error, they dont get saved or ignored (OWASP A03)
const userSchema = new mongoose.Schema({
  // the user's id in clerk. its empty until the invited person signs up for the first time,
  // then the server fills it in (middleware/auth.js). sparse lets lots of invited users not have one yet
  clerkId: { type: String, unique: true, sparse: true, trim: true, maxlength: 100 },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 254 },
  // security 7.2.2: only these 3 roles can exist (OWASP A01)
  role: { type: String, required: true, enum: ['admin', 'instructor', 'student'] },
  // students only, staff leave it empty
  studentNumber: { type: String, trim: true, maxlength: 20 },
  // security 7.5.5: the server refuses disabled accounts (OWASP A01)
  status: { type: String, required: true, enum: ['active', 'disabled'], default: 'active' },
  // set when an admin anonymised the account (GDPR erasure, D22). that account can never be changed again
  anonymisedAt: { type: Date },
  createdAt: { type: Date, default: Date.now },
}, { strict: 'throw', strictQuery: 'throw' });

module.exports = mongoose.model('User', userSchema, 'users');
