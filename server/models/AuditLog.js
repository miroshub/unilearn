// security 7.6.1: record of sensitive actions, who did what, to what and when (OWASP A09)
const mongoose = require('mongoose');

// security 7.2.3 / 7.3.4: unknown fields cause an error, they dont get saved or ignored (OWASP A03)
const auditLogSchema = new mongoose.Schema({
  // who did it
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // what they did, for example "grade.change" or "role.change"
  action: { type: String, required: true, trim: true, maxlength: 50 },
  // what it was done to, for example "grades/6718a2f4c3b1e2a9d4f0a111"
  target: { type: String, required: true, trim: true, maxlength: 200 },
  // the values before and after the change (for a grade its the old and new score)
  before: { type: mongoose.Schema.Types.Mixed },
  after: { type: mongoose.Schema.Types.Mixed },
  at: { type: Date, default: Date.now },
}, { strict: 'throw', strictQuery: 'throw' });

// newest entries first on the audit log page
auditLogSchema.index({ at: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema, 'auditLogs');
