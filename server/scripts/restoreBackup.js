// restore a backup into an empty database with the same master key
// usage npm run restore-backup --prefix server -- "backup folder"
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { connectToDatabase } = require('../db');
const { decryptFile } = require('../fileCrypto');

const { EJSON } = mongoose.mongo.BSON;

// decrypt one collection and check it is unchanged
function readCollection(folder, name, info) {
  const file = fs.readFileSync(path.join(folder, `${name}.enc`));
  const plain = decryptFile(file, Buffer.from(info.wrappedKey, 'base64'), name, info.sha256);
  return EJSON.parse(plain.toString(), { relaxed: false });
}

// check the backup then make sure the database is empty then copy everything in
async function restoreBackup(folder) {
  if (!folder || !fs.existsSync(path.join(folder, 'manifest.json'))) {
    throw new Error('Give the backup folder (the one with manifest.json) after "--".');
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));

  // decrypt and check everything first
  const collections = {};
  for (const [name, info] of Object.entries(manifest.collections)) {
    collections[name] = readCollection(folder, name, info);
    if (collections[name].length !== info.documents) {
      throw new Error(`${name}: expected ${info.documents} document(s), found ${collections[name].length}.`);
    }
  }
  console.log(`Backup from ${manifest.createdAt} decrypted and checked.`);

  // never write over live data
  await connectToDatabase();
  const database = mongoose.connection.db;
  for (const name of Object.keys(collections)) {
    if (await database.collection(name).countDocuments() > 0) {
      throw new Error(`The database is not empty ("${name}" has data). Restore only into a new, empty database.`);
    }
  }

  // copy the documents and keep their ids
  for (const [name, documents] of Object.entries(collections)) {
    if (documents.length > 0) {
      await database.collection(name).insertMany(documents);
    }
    console.log(`${name}: ${documents.length} document(s) restored`);
  }
  // rebuild the indexes
  await mongoose.connection.syncIndexes();
  await mongoose.disconnect();
  console.log('Restore finished.');
}

restoreBackup(process.argv[2]).catch(async (err) => {
  console.error('Restore failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
