// connects to the database
const mongoose = require('mongoose');
const { logInfo } = require('./logger');

// load every model so the collections exist
require('./models');

// connect or stop with a clear message
async function connectToDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is missing. Add it to server/.env (see SETUP_GUIDE Part 4).');
  }

  await mongoose.connect(uri, {
    // the app database user can only use this one database
    dbName: 'unilearn',
    // the connection to the database is encrypted
    tls: true,
  });

  logInfo('DB connected', { database: mongoose.connection.name });
}

module.exports = { connectToDatabase };
