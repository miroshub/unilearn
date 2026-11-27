// checks request bodies
const { logWarning } = require('../logger');

// only the fields this route expects are allowed so nobody can sneak in a role
function allowFields(...allowedNames) {
  return (req, res, next) => {
    const body = req.body;
    const isPlainObject = body !== null && typeof body === 'object' && !Array.isArray(body);
    const unknownNames = isPlainObject ? Object.keys(body).filter((name) => !allowedNames.includes(name)) : [];

    if (!isPlainObject || unknownNames.length > 0) {
      logWarning('Unexpected fields in request', { ip: req.ip, path: req.baseUrl + req.path, unknownNames });
      return res.status(400).json({ error: 'Bad request' });
    }
    next();
  };
}

module.exports = { allowFields };
