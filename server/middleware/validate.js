// checks the shape of request bodies before a route uses them
const { logWarning } = require('../logger');

// security 7.2.3: the request body can only have the fields this route expects (OWASP A03)
// stops mass assignment, like a user sending { "role": "admin" } to a route that doesnt take a role
// example: router.patch('/:id/role', allowFields('role'), changeRole)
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
