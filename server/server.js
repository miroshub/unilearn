// connects to the database then starts the server
const app = require('./app');
const { connectToDatabase } = require('./db');
const { logInfo, logError } = require('./logger');
const { getMasterKey } = require('./fileCrypto');
const { loadSigningIdentity } = require('./pki');

const PORT = process.env.PORT || 3000;

// settings the server needs to run
const REQUIRED_SETTINGS = [
  'MONGODB_URI', 'CLERK_PUBLISHABLE_KEY', 'CLERK_SECRET_KEY', 'FILE_ENCRYPTION_KEY', 'SIGNING_PRIVATE_KEY',
];

// connect to the database first
async function startServer() {
  // stop early with a clear message
  const missing = REQUIRED_SETTINGS.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing settings: ${missing.join(', ')}. Add them in .env or Render → Environment (SETUP_GUIDE 6.3).`);
  }
  // in production the cloudflare secret must be set
  if (process.env.NODE_ENV === 'production' && !process.env.ORIGIN_SECRET) {
    throw new Error('ORIGIN_SECRET is missing. Add it in Render → Environment (see SETUP_GUIDE 6.3).');
  }
  // the master key must be exactly 256 bits
  getMasterKey();
  // check the certificates before serving anyone
  const { signingCert } = loadSigningIdentity();
  logInfo('Signing certificate OK', { subject: signingCert.subject, issuer: signingCert.issuer, validTo: signingCert.validTo });
  await connectToDatabase();
  app.listen(PORT, () => {
    logInfo('UniLearn server running', { url: `http://localhost:${PORT}` });
  });
}

// if starting fails log why and stop
startServer().catch((err) => {
  logError('Server failed to start', { error: err.message });
  process.exit(1);
});
