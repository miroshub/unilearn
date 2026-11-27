// record of who did what and when
const mongoose = require('mongoose');

// unknown fields cause an error
const auditLogSchema = new mongoose.Schema({
  // who did it
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // what they did
  action: { type: String, required: true, trim: true, maxlength: 50 },
  // what it was done to
  target: { type: String, required: true, trim: true, maxlength: 200 },
  // values before and after the change
  before: { type: mongoose.Schema.Types.Mixed },
  after: { type: mongoose.Schema.Types.Mixed },
  at: { type: Date, default: Date.now },
}, { strict: 'throw', strictQuery: 'throw' });

// newest first
auditLogSchema.index({ at: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema, 'auditLogs');
