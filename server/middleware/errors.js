// what the server sends back when something goes wrong
const { logWarning, logError } = require('../logger');

// short generic messages, they never mention files, fields or database details
const GENERIC_MESSAGES = {
  400: 'Bad request',
  401: 'Please sign in',
  403: 'Forbidden',
  404: 'Not found',
  409: 'This already exists',
  413: 'The request is too large',
};

// unknown api address: send 404 in the same json shape as the other errors
function apiNotFound(req, res) {
  logWarning('Unknown API route', { ip: req.ip, method: req.method, path: req.baseUrl + req.path });
  res.status(404).json({ error: GENERIC_MESSAGES[404] });
}

// turn any error into a status code (bad input is 400, anything unexpected is 500)
function getStatusCode(err) {
  // mongoose: wrong data shape, unknown field or a broken id
  if (['ValidationError', 'StrictModeError', 'CastError'].includes(err.name)) {
    return 400;
  }
  // multer (file uploads): file over 10 MB is 413, any other upload problem (like 2 files) is 400
  if (err.name === 'MulterError') {
    return err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
  }
  // mongodb: a unique index refused a duplicate (like the same course code, or enrolling a student twice)
  if (err.code === 11000) {
    return 409;
  }
  // express: broken json (400) or a body thats too big (413)
  if (err.status >= 400 && err.status < 500) {
    return err.status;
  }
  return 500;
}

// security 7.2.7: users see a generic message and the details go to the logs (OWASP A05)
// express sends every error here. the full error (message and stack) gets logged for us
// and the user only gets a short message so attackers dont learn anything about our code
function errorHandler(err, req, res, next) {
  const status = getStatusCode(err);
  const details = { ip: req.ip, method: req.method, path: req.baseUrl + req.path, error: err.message };

  if (status === 500) {
    logError('Unexpected error', { ...details, stack: err.stack });
  } else {
    logWarning('Request refused', { ...details, status });
  }

  res.status(status).json({ error: GENERIC_MESSAGES[status] || 'Something went wrong' });
}

module.exports = { apiNotFound, errorHandler };
