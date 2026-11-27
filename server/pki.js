// unilearn certificates and digital signatures (DECISIONS D40)
// the server signs submission receipts and grades with its private RSA key. anyone can check
// a signature with the public key in the signing certificate, which the unilearn root CA issued
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { logWarning } = require('./logger');

// RSA-PSS with SHA-256: the modern RSA signature scheme (random padding). salt is 32 bytes which is the SHA-256 length
const SIGN_OPTIONS = { padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 };

// loadSigningIdentity() fills this in once when the server starts
let identity = null;

// security 7.3.9: certificate check when the server starts, like in lecture 8 "How to verify a certificate" (OWASP A02)
// 1) the root CA is a real CA and signed itself, 2) the signing certificate was issued and signed by
// our root CA, 3) neither certificate is expired or not valid yet, 4) the private key in the settings
// belongs to the signing certificate. if any of these fail the server stops (fail closed)
function loadSigningIdentity() {
  // where the 2 public certificates are (made once by scripts/make-pki.sh). PKI_FOLDER is only for tests
  const pkiFolder = process.env.PKI_FOLDER || path.join(__dirname, 'pki');
  if (!fs.existsSync(path.join(pkiFolder, 'unilearn-signing.crt'))) {
    throw new Error('No UniLearn certificates found in server/pki. Make them with server/scripts/make-pki.sh (SETUP_GUIDE 6.10).');
  }
  const rootCa = new crypto.X509Certificate(fs.readFileSync(path.join(pkiFolder, 'unilearn-root-ca.crt')));
  const signingCert = new crypto.X509Certificate(fs.readFileSync(path.join(pkiFolder, 'unilearn-signing.crt')));
  const privateKey = crypto.createPrivateKey(Buffer.from(process.env.SIGNING_PRIVATE_KEY || '', 'base64'));

  if (!rootCa.ca || !rootCa.verify(rootCa.publicKey)) {
    throw new Error('Certificate check failed: the root certificate is not a valid self-signed CA.');
  }
  if (signingCert.ca || !signingCert.checkIssued(rootCa) || !signingCert.verify(rootCa.publicKey)) {
    throw new Error('Certificate check failed: the signing certificate was not issued and signed by the UniLearn Root CA.');
  }
  const now = new Date();
  for (const cert of [rootCa, signingCert]) {
    if (now < new Date(cert.validFrom) || now > new Date(cert.validTo)) {
      throw new Error(`Certificate check failed: "${cert.subject}" is expired or not valid yet (${cert.validFrom} – ${cert.validTo}).`);
    }
  }
  if (!signingCert.checkPrivateKey(privateKey)) {
    throw new Error('Certificate check failed: SIGNING_PRIVATE_KEY does not belong to the signing certificate.');
  }

  identity = { rootCa, signingCert, privateKey };
  return identity;
}

// the loaded identity (loads it the first time its used, like in scripts)
function getIdentity() {
  return identity || loadSigningIdentity();
}

// security 7.3.8: digital signature, hash the text with SHA-256 then sign the hash with our private key (OWASP A08)
// only the unilearn server has the private key so only it can make a valid signature (authenticity),
// and changing even one character of the text breaks the signature (integrity)
function signText(text) {
  return crypto.sign('sha256', Buffer.from(text), { key: getIdentity().privateKey, ...SIGN_OPTIONS }).toString('base64');
}

// security 7.3.8: check a signature with the public key from the signing certificate (OWASP A08)
// returns false (never throws) for a missing, broken or wrong signature
function verifyText(text, signatureBase64) {
  if (!signatureBase64) {
    return false;
  }
  try {
    const publicKey = getIdentity().signingCert.publicKey;
    return crypto.verify('sha256', Buffer.from(text), { key: publicKey, ...SIGN_OPTIONS }, Buffer.from(signatureBase64, 'base64'));
  } catch {
    return false;
  }
}

// the exact text that gets signed for a submission receipt (one fact per line so its easy to read)
function receiptText(submission) {
  return [
    'UniLearn submission receipt',
    `submission: ${submission.id}`,
    `assignment: ${submission.assignmentId}`,
    `student: ${submission.studentId}`,
    `file SHA-256: ${submission.fileSha256}`,
    `submitted at: ${submission.submittedAt.toISOString()}`,
  ].join('\n');
}

// the exact text that gets signed for a grade
function gradeText(grade) {
  return [
    'UniLearn grade',
    `grade: ${grade.id}`,
    `assignment: ${grade.assignmentId}`,
    `student: ${grade.studentId}`,
    `score: ${grade.score}`,
    `graded by: ${grade.gradedBy}`,
    `graded at: ${grade.gradedAt.toISOString()}`,
  ].join('\n');
}

// security 7.3.8: every time a grade is shown its signature gets checked again (OWASP A08, A09)
// a score changed straight in the database (not through unilearn) wont match its signature anymore:
// the page shows a warning and the render log gets a WARN line for us to look into
function isGradeSignatureValid(grade) {
  const valid = verifyText(gradeText(grade), grade.signature);
  if (!valid) {
    logWarning('Grade signature check failed', { gradeId: grade.id });
  }
  return valid;
}

// a student's signed receipt the way its sent to the browser: the text, the signature and the server's own check of it
// null for a file uploaded before signatures existed (until scripts/encryptOldFiles.js signs it)
function receiptFor(submission) {
  if (!submission.receiptSignature) {
    return null;
  }
  const text = receiptText(submission);
  return { text, signature: submission.receiptSignature, signatureValid: verifyText(text, submission.receiptSignature) };
}

// the public stuff the browser needs to check a signature itself: certificates and the public key
function publicCertificateInfo() {
  const { rootCa, signingCert } = getIdentity();
  return {
    signingCertificate: {
      subject: signingCert.subject,
      issuer: signingCert.issuer,
      serialNumber: signingCert.serialNumber,
      validFrom: signingCert.validFrom,
      validTo: signingCert.validTo,
      fingerprintSha256: signingCert.fingerprint256,
      pem: signingCert.toString(),
    },
    rootCertificate: {
      subject: rootCa.subject,
      validTo: rootCa.validTo,
      fingerprintSha256: rootCa.fingerprint256,
      pem: rootCa.toString(),
    },
    // the public key in SPKI form, which web crypto in the browser can import
    publicKeySpki: signingCert.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    algorithm: 'RSA-PSS with SHA-256, salt length 32',
  };
}

module.exports = {
  loadSigningIdentity, signText, verifyText, receiptText, gradeText, isGradeSignatureValid, receiptFor, publicCertificateInfo,
};
