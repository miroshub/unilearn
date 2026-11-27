// one off: protects the PDFs that were uploaded before encryption and signatures existed (DECISIONS D38, D40)
// for every submission and material without a fingerprint: fingerprint it, encrypt it with a new session key,
// and sign its receipt (for submissions). safe to run twice because records that already have a fingerprint get skipped
// usage: npm run encrypt-old-files --prefix server
const mongoose = require('mongoose');
const { connectToDatabase } = require('../db');
const { Submission, Material } = require('../models');
const { getMasterKey, storePdf } = require('../fileCrypto');
const { loadSigningIdentity, signText, receiptText } = require('../pki');

// protect every record of one model (Submission or Material) that isnt encrypted yet, returns how many
async function protectAll(Model) {
  const oldRecords = await Model.find({ fileSha256: { $exists: false } }).select('+file');
  for (const record of oldRecords) {
    // record.file is still the plain PDF here
    storePdf(record, record.file);
    if (Model === Submission) {
      record.receiptSignature = signText(receiptText(record));
    }
    await record.save();
  }
  return oldRecords.length;
}

// check the key and certificates, connect, protect both collections and report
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
