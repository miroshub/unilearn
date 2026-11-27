// certificates and digital signatures
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { logWarning } = require('./logger');

// RSA PSS signatures with SHA256
const SIGN_OPTIONS = { padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 };

// filled in when the server starts
let identity = null;

// check the certificates and key on start and stop the server if anything is wrong
function loadSigningIdentity() {
  // where the public certificates are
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

// load the identity the first time it is used
function getIdentity() {
  return identity || loadSigningIdentity();
}

// sign text with our private key so only our server can make the signature
function signText(text) {
  return crypto.sign('sha256', Buffer.from(text), { key: getIdentity().privateKey, ...SIGN_OPTIONS }).toString('base64');
}

// check a signature with the public key and return false if it is wrong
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

// the text that gets signed for a receipt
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

// the text that gets signed for a grade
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

// check a grade signature every time it is shown and log a warning if it fails
function isGradeSignatureValid(grade) {
  const valid = verifyText(gradeText(grade), grade.signature);
  if (!valid) {
    logWarning('Grade signature check failed', { gradeId: grade.id });
  }
  return valid;
}

// a signed receipt with the server check of it
// null for old files with no signature yet
function receiptFor(submission) {
  if (!submission.receiptSignature) {
    return null;
  }
  const text = receiptText(submission);
  return { text, signature: submission.receiptSignature, signatureValid: verifyText(text, submission.receiptSignature) };
}

// what the browser needs to check a signature itself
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
    // the public key in a form the browser can import
    publicKeySpki: signingCert.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    algorithm: 'RSA-PSS with SHA-256, salt length 32',
  };
}

module.exports = {
  loadSigningIdentity, signText, verifyText, receiptText, gradeText, isGradeSignatureValid, receiptFor, publicCertificateInfo,
};
