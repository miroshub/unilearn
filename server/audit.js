// writes entries into the auditLogs collection (who did what, to what, before and after)
const { AuditLog } = require('./models');

// security 7.6.1: audit log entry for a sensitive change (OWASP A09)
// routes call this right after the change is saved. there is no route that edits or
// deletes audit entries so nobody can hide what they did (repudiation)
async function writeAuditLog(actor, action, target, before, after) {
  await AuditLog.create({ actorId: actor._id, action, target, before, after });
}

module.exports = { writeAuditLog };
