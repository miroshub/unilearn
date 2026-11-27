// writes entries into the audit log
const { AuditLog } = require('./models');

// saves who changed what and there is no route to edit or delete entries
async function writeAuditLog(actor, action, target, before, after) {
  await AuditLog.create({ actorId: actor._id, action, target, before, after });
}

module.exports = { writeAuditLog };
