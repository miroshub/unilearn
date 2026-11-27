// security checks before any api route
const crypto = require('crypto');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { logInfo, logWarning } = require('../logger');

// the clerk address read from the publishable key
function getClerkAddress() {
  const encoded = (process.env.CLERK_PUBLISHABLE_KEY || '').split('_')[2] || '';
  const host = Buffer.from(encoded, 'base64').toString('utf8').replace('$', '');
  return host ? `https://${host}` : '';
}
// left out when no key is set
const clerkAddress = getClerkAddress() ? [getClerkAddress()] : [];

// security headers that only allow our own site and clerk so outside scripts and framing are blocked
const clerkProtect = 'https://*.protect.clerk.com';
const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      'script-src': ["'self'", ...clerkAddress, clerkProtect],
      // clerk protect uses other ports too
      'connect-src': ["'self'", ...clerkAddress, `${clerkProtect}:*`],
      'frame-src': ["'self'", clerkProtect],
      'img-src': ["'self'", 'data:', 'https://img.clerk.com'],
      'worker-src': ["'self'", 'blob:'],
      // clerk needs inline styles but inline scripts stay blocked
      'style-src': ["'self'", "'unsafe-inline'"],
    },
  },
});

// each ip gets 100 api calls a minute
const apiRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  // log the blocked request
  handler: (req, res) => {
    logWarning('Rate limit hit', { ip: req.ip, method: req.method, path: req.baseUrl + req.path });
    res.status(429).json({ error: 'Too many requests. Please wait a minute.' });
  },
});

// websites allowed to call the api
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim());

// refuse api calls from any other website
function checkOrigin(req, res, next) {
  const origin = req.get('Origin');
  if (origin && !allowedOrigins.includes(origin)) {
    logWarning('Blocked request from another website', { ip: req.ip, origin, path: req.baseUrl + req.path });
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
}

// true if any key starts with a dollar sign or has a dot
function hasOperatorKey(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) {
      return true;
    }
    if (hasOperatorKey(value[key])) {
      return true;
    }
  }
  return false;
}

// refuse keys that start with a dollar sign so nobody can inject a database query
function rejectOperatorKeys(req, res, next) {
  if (hasOperatorKey(req.body) || hasOperatorKey(req.query) || hasOperatorKey(req.params)) {
    logWarning('Blocked request with database operators', { ip: req.ip, path: req.baseUrl + req.path });
    return res.status(400).json({ error: 'Bad request' });
  }
  next();
}

// the cloudflare secret and the old one while it is being changed
const originSecrets = [process.env.ORIGIN_SECRET, process.env.ORIGIN_SECRET_OLD]
  .filter(Boolean)
  .map((secret) => secret.trim());

// compare in constant time so the secret cannot be guessed one letter at a time
function isSameSecret(sent, expected) {
  const sentHash = crypto.createHash('sha256').update(sent).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(sentHash, expectedHash);
}

// only requests from cloudflare are allowed so nobody can skip the firewall
function requireCloudflare(req, res, next) {
  if (process.env.NODE_ENV !== 'production') {
    return next();
  }
  const sent = req.get('X-Origin-Verify') || '';
  // no secret set means every request is refused
  if (!originSecrets.some((secret) => isSameSecret(sent, secret))) {
    // never log the secret itself
    logWarning('Blocked request that did not come through Cloudflare', {
      ip: req.ip,
      method: req.method,
      path: req.path,
      hadHeader: sent !== '',
      headerLength: sent.length,
    });
    return res.status(403).type('text/plain').send('Forbidden');
  }
  next();
}

// temporary log to prove the app sees the real visitor ip
function logVisitorIp(req, res, next) {
  if (process.env.LOG_IP_CHECK === 'true') {
    logInfo('IP check', {
      ip: req.ip,
      forwardedFor: req.get('X-Forwarded-For'),
      cloudflareIp: req.get('CF-Connecting-IP'),
      path: req.path,
    });
  }
  next();
}

module.exports = {
  securityHeaders,
  apiRateLimit,
  allowedOrigins,
  checkOrigin,
  rejectOperatorKeys,
  requireCloudflare,
  logVisitorIp,
};
