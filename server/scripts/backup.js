// weekly encrypted backup of every collection
// usage npm run backup --prefix server
const fs = require('fs');
const os = require('os');
const path = require('path');
const mongoose = require('mongoose');
const { connectToDatabase } = require('../db');
const models = require('../models');
const { fingerprint, getMasterKey, encryptFile } = require('../fileCrypto');

// keeps database types so a restore gives back the same data
const { EJSON } = mongoose.mongo.BSON;

// folder named after the date and time
function makeBackupFolder() {
  const parent = process.env.BACKUP_FOLDER || path.join(os.homedir(), 'unilearn-backups');
  const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
  const folder = path.join(parent, stamp);
  fs.mkdirSync(folder, { recursive: true });
  return folder;
}

// each collection is encrypted with its own key and fingerprinted so changes can be detected
async function backup() {
  getMasterKey();
  await connectToDatabase();
  const folder = makeBackupFolder();
  const manifest = { createdAt: new Date(), database: mongoose.connection.name, collections: {} };

  for (const Model of Object.values(models)) {
    const name = Model.collection.collectionName;
    // read the raw documents
    const documents = await mongoose.connection.db.collection(name).find().toArray();
    const plain = Buffer.from(EJSON.stringify(documents, { relaxed: false }));
    const { file, wrappedKey } = encryptFile(plain, name);
    fs.writeFileSync(path.join(folder, `${name}.enc`), file);
    manifest.collections[name] = {
      documents: documents.length,
      sha256: fingerprint(plain),
      wrappedKey: wrappedKey.toString('base64'),
    };
    console.log(`${name}: ${documents.length} document(s)`);
  }

  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`Backup saved in ${folder}`);
  await mongoose.disconnect();
}

backup().catch((err) => {
  console.error('Backup failed:', err.message);
  process.exit(1);
});
