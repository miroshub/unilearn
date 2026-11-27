// admins read the audit log
const express = require('express');
const { AuditLog } = require('../models');
const { requireSignIn, requireRole } = require('../middleware/auth');

const router = express.Router();

// the audit log is read only and admins only
router.use(requireSignIn, requireRole('admin'));

// the newest 200 entries
router.get('/', async (req, res) => {
  const entries = await AuditLog.find()
    .sort({ at: -1 })
    .limit(200)
    .populate('actorId', 'name email');

  res.json(entries.map((entry) => ({
    id: entry.id,
    at: entry.at,
    actor: entry.actorId ? `${entry.actorId.name} (${entry.actorId.email})` : 'Unknown user',
    action: entry.action,
    target: entry.target,
    before: entry.before,
    after: entry.after,
  })));
});

module.exports = router;
