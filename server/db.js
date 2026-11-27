// connects the server to mongodb atlas and sets the mongoose safety options
const mongoose = require('mongoose');
const { logInfo } = require('./logger');

// load every model so mongoose makes the 8 collections in atlas when it starts
// (each schema sets strict: 'throw' itself, look at the security 7.2.3 / 7.3.4 tag in models/)
require('./models');

// open the connection to atlas, or stop with a clear message if it fails
async function connectToDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is missing. Add it to server/.env (see SETUP_GUIDE Part 4).');
  }

  await mongoose.connect(uri, {
    // security 7.3.2: the app's database user can only use this one database (OWASP A01)
    dbName: 'unilearn',
    // security 7.3.3: the connection to atlas is encrypted (OWASP A02)
    tls: true,
  });

  logInfo('DB connected', { database: mongoose.connection.name });
}

module.exports = { connectToDatabase };
