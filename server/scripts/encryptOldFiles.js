// one off script that encrypts and signs PDFs uploaded before encryption existed
// usage npm run encrypt-old-files --prefix server
const mongoose = require('mongoose');
const { connectToDatabase } = require('../db');
const { Submission, Material } = require('../models');
const { getMasterKey, storePdf } = require('../fileCrypto');
const { loadSigningIdentity, signText, receiptText } = require('../pki');

// protect every record that is not encrypted yet
async function protectAll(Model) {
  const oldRecords = await Model.find({ fileSha256: { $exists: false } }).select('+file');
  for (const record of oldRecords) {
    // the file is still the plain PDF here
    storePdf(record, record.file);
    if (Model === Submission) {
      record.receiptSignature = signText(receiptText(record));
    }
    await record.save();
  }
  return oldRecords.length;
}

// check the keys then protect both collections
async function encryptOldFiles() {
  getMasterKey();
  loadSigningIdentity();
  await connectToDatabase();
  const submissions = await protectAll(Submission);
  const materials = await protectAll(Material);
  console.log(`Encrypted ${submissions} submission(s) and ${materials} material file(s).`);
  await mongoose.disconnect();
}

encryptOldFiles().catch((err) => {
  console.error('Could not encrypt old files:', err.message);
  process.exit(1);
});
