// the unilearn public certificates (/api/pki) so the browser can check signatures itself (DECISIONS D40)
const express = require('express');
const { requireSignIn, requireRole } = require('../middleware/auth');
const { publicCertificateInfo } = require('../pki');

const router = express.Router();

// security 7.2.1: only signed in users, like every api route (OWASP A07)
// certificates and public keys are meant to be public, there are no secrets in them
router.get('/', requireSignIn, requireRole('admin', 'instructor', 'student'), (req, res) => {
  res.json(publicCertificateInfo());
});

module.exports = router;
