// fingerprints and encryption for saved PDFs using the crypto module built into node
const crypto = require('crypto');

// sizes for the random IV and the authentication tag
const IV_BYTES = 12;
const TAG_BYTES = 16;
// AES256 keys are 32 bytes
const KEY_BYTES = 32;

// SHA256 fingerprint of a file so any change gives a different fingerprint
function fingerprint(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

// read the master key or stop with a clear message
// the master key only locks the file keys and never a file itself
function getMasterKey() {
  const hex = process.env.FILE_ENCRYPTION_KEY || '';
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('FILE_ENCRYPTION_KEY must be 64 hex characters. Make one as shown in SETUP_GUIDE 6.9.');
  }
  return Buffer.from(hex, 'hex');
}

// encrypt bytes and tie them to their record so they cannot be moved to another one
function aesGcmEncrypt(key, plainBuffer, label) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(String(label)));
  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}

// decrypt bytes and fail if anything was changed
function aesGcmDecrypt(key, storedBuffer, label) {
  const iv = storedBuffer.subarray(0, IV_BYTES);
  const tag = storedBuffer.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const encrypted = storedBuffer.subarray(IV_BYTES + TAG_BYTES);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(String(label)));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

// every upload gets its own new random key so one leaked key only opens one file
// the PDF is encrypted before it reaches the database so a database leak only shows random bytes
function encryptFile(plainBuffer, recordId) {
  const sessionKey = crypto.randomBytes(KEY_BYTES);
  const file = aesGcmEncrypt(sessionKey, plainBuffer, recordId);
  // the file key is saved locked with the master key which is never in the database
  const wrappedKey = aesGcmEncrypt(getMasterKey(), sessionKey, recordId);
  return { file, wrappedKey };
}

// unlock the file key then decrypt the file then check the fingerprint still matches
function decryptFile(file, wrappedKey, recordId, expectedSha256) {
  const sessionKey = aesGcmDecrypt(getMasterKey(), wrappedKey, recordId);
  const plain = aesGcmDecrypt(sessionKey, file, recordId);
  if (fingerprint(plain) !== expectedSha256) {
    throw new Error(`File integrity check failed for record ${recordId}`);
  }
  return plain;
}

// add the fingerprint encrypted file and locked key to a record
function storePdf(record, plainBuffer) {
  const { file, wrappedKey } = encryptFile(plainBuffer, record._id);
  record.fileSha256 = fingerprint(plainBuffer);
  record.file = file;
  record.wrappedKey = wrappedKey;
}

// get the original PDF back from a record
function readPdf(record) {
  return decryptFile(record.file, record.wrappedKey, record._id, record.fileSha256);
}

module.exports = { fingerprint, getMasterKey, encryptFile, decryptFile, storePdf, readPdf };
