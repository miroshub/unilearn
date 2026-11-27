// security checks that run before any api route
const crypto = require('crypto');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { logInfo, logWarning } = require('../logger');

// the clerk address for this app, read from the publishable key
// the key is "pk_test_" + base64("<name>.clerk.accounts.dev$") so decoding it gives the address
function getClerkAddress() {
  const encoded = (process.env.CLERK_PUBLISHABLE_KEY || '').split('_')[2] || '';
  const host = Buffer.from(encoded, 'base64').toString('utf8').replace('$', '');
  return host ? `https://${host}` : '';
}
// as a list so its just left out when no key is set yet
const clerkAddress = getClerkAddress() ? [getClerkAddress()] : [];

// security 7.2.5: standard security headers (OWASP A05)
// helmet adds headers like Content-Security-Policy (only load scripts from our own site)
// and X-Frame-Options (other sites cant put unilearn in a frame so no clickjacking)
// the only outside sites allowed are our own clerk address for the sign in screens (DECISIONS D31)
// and clerk protect, the clerk fraud check that has to run before a new account can sign up (DECISIONS D42)
const clerkProtect = 'https://*.protect.clerk.com';
const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      'script-src': ["'self'", ...clerkAddress, clerkProtect],
      // ":*" because clerk protect also answers on ports other than 443 (from the clerk CSP docs)
      'connect-src': ["'self'", ...clerkAddress, `${clerkProtect}:*`],
      'frame-src': ["'self'", clerkProtect],
      'img-src': ["'self'", 'data:', 'https://img.clerk.com'],
      'worker-src': ["'self'", 'blob:'],
      // the clerk sign in box sets its own styles while running so inline styles have to be allowed
      // inline scripts are still blocked and thats what stops XSS
      'style-src': ["'self'", "'unsafe-inline'"],
    },
  },
});

// security 7.2.4: limit on requests per minute (OWASP A04, A07)
// each ip address gets 100 api calls a minute, after that it gets 429 "Too many requests"
const apiRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  // log the blocked request (7.6.2) and send a short message
  handler: (req, res) => {
    logWarning('Rate limit hit', { ip: req.ip, method: req.method, path: req.baseUrl + req.path });
    res.status(429).json({ error: 'Too many requests. Please wait a minute.' });
  },
});

// websites that are allowed to call the api, from ALLOWED_ORIGINS in .env (comma separated)
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim());

// security 7.2.5: the api only accepts calls from the unilearn website (OWASP A05)
// browsers send an Origin header that says which website made the call
// if another website tries to call our api we refuse it before any route runs
function checkOrigin(req, res, next) {
  const origin = req.get('Origin');
  if (origin && !allowedOrigins.includes(origin)) {
    logWarning('Blocked request from another website', { ip: req.ip, origin, path: req.baseUrl + req.path });
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
}

// true if any key in the object (at any depth) starts with "$" or has a "." in it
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

// security 7.3.4: query filters are cleaned so NoSQL injection is blocked (OWASP A03)
// an attacker could send {"email": {"$ne": ""}} to turn a search into "match everyone"
// normal users never send keys that start with "$" so any request that has one gets refused
function rejectOperatorKeys(req, res, next) {
  if (hasOperatorKey(req.body) || hasOperatorKey(req.query) || hasOperatorKey(req.params)) {
    logWarning('Blocked request with database operators', { ip: req.ip, path: req.baseUrl + req.path });
    return res.status(400).json({ error: 'Bad request' });
  }
  next();
}

// the secret cloudflare adds to every request, plus the old one while its being changed (D25)
// trim() removes spaces or line breaks that sneak in when the value is pasted into render
const originSecrets = [process.env.ORIGIN_SECRET, process.env.ORIGIN_SECRET_OLD]
  .filter(Boolean)
  .map((secret) => secret.trim());

// true if the 2 texts are the same. both get hashed first so theyre the same length,
// then compared in constant time so an attacker cant guess the secret one letter at a time
function isSameSecret(sent, expected) {
  const sentHash = crypto.createHash('sha256').update(sent).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(sentHash, expectedHash);
}

// security 7.4.1: only cloudflare can reach the app so nobody can skip the WAF (OWASP A05)
// cloudflare adds a secret X-Origin-Verify header to every request it passes on (SETUP_GUIDE 7.8)
// a request that comes straight to render doesnt have that header so it gets refused
// only in production, on your own pc there is no cloudflare in front
function requireCloudflare(req, res, next) {
  if (process.env.NODE_ENV !== 'production') {
    return next();
  }
  const sent = req.get('X-Origin-Verify') || '';
  // if no secret is set nothing matches, so every request gets refused (fails closed)
  if (!originSecrets.some((secret) => isSameSecret(sent, secret))) {
    // never log the header itself, only if it was there and how long it is, which tells
    // "came straight to render" (no header) apart from "wrong secret" (header but no match)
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

// temporary check for trust proxy (SETUP_GUIDE 7.10): logs which ip express thinks the
// visitor has next to the raw proxy headers, so we can prove req.ip is the real visitor
// only runs while LOG_IP_CHECK=true because ip addresses are personal data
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
