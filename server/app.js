// builds the express app: security checks first, then the api, then the react website
const path = require('path');
const express = require('express');
const {
  securityHeaders,
  apiRateLimit,
  checkOrigin,
  rejectOperatorKeys,
  requireCloudflare,
  logVisitorIp,
} = require('./middleware/security');
const { apiNotFound, errorHandler } = require('./middleware/errors');
const { readClerkSession } = require('./middleware/auth');
const meRoutes = require('./routes/me');
const userRoutes = require('./routes/users');
const auditLogRoutes = require('./routes/auditLogs');
const courseRoutes = require('./routes/courses');
const assignmentRoutes = require('./routes/assignments');
const materialRoutes = require('./routes/materials');
const submissionRoutes = require('./routes/submissions');
const gradeRoutes = require('./routes/grades');
const pkiRoutes = require('./routes/pki');

const app = express();

// dont tell people we use express (one less hint for attackers)
app.disable('x-powered-by');

// security 7.2.4: the rate limit counts the real visitor and not cloudflare (OWASP A04)
// in production every request goes through proxies first (cloudflare then render) and each one
// adds the address it came from to the X-Forwarded-For header. TRUST_PROXY_HOPS says how many
// of those proxies are ours so express takes req.ip from the right place in that list
// too low and everyone looks like cloudflare and shares one rate limit. too high and an attacker
// can fake their ip. the right number is proven with the ip check (SETUP_GUIDE 7.10)
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 0));

// security headers on every response, the react pages too
app.use(securityHeaders);

// health check for render and the uptime monitor, it just says "ok" and nothing else (D25)
// its above the cloudflare check because render calls it directly
app.get('/healthz', (req, res) => {
  res.type('text/plain').send('ok');
});

// temporary ip check while TRUST_PROXY_HOPS is being checked (off unless LOG_IP_CHECK=true)
app.use(logVisitorIp);

// everything below this (api and website) only answers requests that came through cloudflare
app.use(requireCloudflare);

// api: every request goes through these checks in this order
app.use('/api', apiRateLimit);
app.use('/api', checkOrigin);
// read json bodies, max 100 KB (PDF uploads have their own limit)
app.use('/api', express.json({ limit: '100kb' }));
app.use('/api', rejectOperatorKeys);
// read the clerk session token (each route decides if sign in is needed)
app.use('/api', readClerkSession);

// api routes
app.use('/api/me', meRoutes);
app.use('/api/users', userRoutes);
app.use('/api/audit-logs', auditLogRoutes);
app.use('/api/pki', pkiRoutes);
// the course sub addresses go before /api/courses (longest first) so only one router handles a request
app.use('/api/courses/:courseId/assignments/:assignmentId/submissions', submissionRoutes);
app.use('/api/courses/:courseId/assignments/:assignmentId/grades', gradeRoutes);
app.use('/api/courses/:courseId/assignments', assignmentRoutes);
app.use('/api/courses/:courseId/materials', materialRoutes);
app.use('/api/courses', courseRoutes);

// any /api address that doesnt exist
app.use('/api', apiNotFound);

// react website
// folder with the built react app (made by `npm run build`)
const clientBuildFolder = path.join(__dirname, '..', 'client', 'dist');

// serve the react files (javascript, css, images) as static files
app.use(express.static(clientBuildFolder));

// send the react page for any other GET request so react can show the right screen
app.use((req, res, next) => {
  if (req.method !== 'GET') {
    return next();
  }
  res.sendFile(path.join(clientBuildFolder, 'index.html'));
});

// last one: turn every error into a generic message (has to be added after all the routes)
app.use(errorHandler);

module.exports = app;
