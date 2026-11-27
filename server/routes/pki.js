// public certificates so the browser can check signatures
const express = require('express');
const { requireSignIn, requireRole } = require('../middleware/auth');
const { publicCertificateInfo } = require('../pki');

const router = express.Router();

// signed in users only
// certificates are public and have no secrets
router.get('/', requireSignIn, requireRole('admin', 'instructor', 'student'), (req, res) => {
  res.json(publicCertificateInfo());
});

module.exports = router;
