// what the server sends when something goes wrong
const { logWarning, logError } = require('../logger');

// short messages that never show internal details
const GENERIC_MESSAGES = {
  400: 'Bad request',
  401: 'Please sign in',
  403: 'Forbidden',
  404: 'Not found',
  409: 'This already exists',
  413: 'The request is too large',
};

// unknown api address
function apiNotFound(req, res) {
  logWarning('Unknown API route', { ip: req.ip, method: req.method, path: req.baseUrl + req.path });
  res.status(404).json({ error: GENERIC_MESSAGES[404] });
}

// turn an error into a status code
function getStatusCode(err) {
  // bad data or a broken id
  if (['ValidationError', 'StrictModeError', 'CastError'].includes(err.name)) {
    return 400;
  }
  // file too big or a bad upload
  if (err.name === 'MulterError') {
    return err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
  }
  // duplicate record
  if (err.code === 11000) {
    return 409;
  }
  // broken json or a body that is too big
  if (err.status >= 400 && err.status < 500) {
    return err.status;
  }
  return 500;
}

// users get a generic message and the full error only goes to the log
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
