// builds the app with security checks first then the api then the website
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
const examRoutes = require('./routes/exams');
const pkiRoutes = require('./routes/pki');

const app = express();

// do not tell people we use express
app.disable('x-powered-by');

// trust the right number of proxies so the rate limit sees the real visitor
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 0));

// security headers on every response
app.use(securityHeaders);

// health check that only says ok and works without cloudflare
app.get('/healthz', (req, res) => {
  res.type('text/plain').send('ok');
});

// temporary ip check
app.use(logVisitorIp);

// everything below only answers requests from cloudflare
app.use(requireCloudflare);

// checks every api request goes through
app.use('/api', apiRateLimit);
app.use('/api', checkOrigin);
// read json bodies up to 100 KB
app.use('/api', express.json({ limit: '100kb' }));
app.use('/api', rejectOperatorKeys);
// read the clerk session token
app.use('/api', readClerkSession);

// api routes
app.use('/api/me', meRoutes);
app.use('/api/users', userRoutes);
app.use('/api/audit-logs', auditLogRoutes);
app.use('/api/pki', pkiRoutes);
// longer addresses first so only one router handles a request
app.use('/api/courses/:courseId/assignments/:assignmentId/submissions', submissionRoutes);
app.use('/api/courses/:courseId/assignments/:assignmentId/grades', gradeRoutes);
app.use('/api/courses/:courseId/assignments/:assignmentId/exam', examRoutes);
app.use('/api/courses/:courseId/assignments', assignmentRoutes);
app.use('/api/courses/:courseId/materials', materialRoutes);
app.use('/api/courses', courseRoutes);

// unknown api address
app.use('/api', apiNotFound);

// react website
// folder with the built react app
const clientBuildFolder = path.join(__dirname, '..', 'client', 'dist');

// serve the react files
app.use(express.static(clientBuildFolder));

// send the react page for any other address
app.use((req, res, next) => {
  if (req.method !== 'GET') {
    return next();
  }
  res.sendFile(path.join(clientBuildFolder, 'index.html'));
});

// turn every error into a generic message
app.use(errorHandler);

module.exports = app;
