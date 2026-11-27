// shared PDF upload helper
const multer = require('multer');
const { rejectOperatorKeys } = require('./middleware/security');
const { logWarning } = require('./logger');

const MAX_PDF_BYTES = 10 * 1024 * 1024;

// one file up to 10 MB kept in memory so a huge upload cannot fill the server
const readUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1, fields: 5, fieldSize: 1000 },
}).single('file');

// true if the bytes start like a real PDF
function looksLikePdf(buffer) {
  return buffer.length > 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-';
}

// only real PDFs are accepted by checking the content and not the file name
function requirePdf(req, res, next) {
  if (!req.file) {
    return res.status(400).json({ error: 'Choose a PDF file.' });
  }
  if (!looksLikePdf(req.file.buffer)) {
    logWarning('Upload refused: not a PDF', { ip: req.ip, path: req.baseUrl + req.path, userId: req.user.id });
    return res.status(400).json({ error: 'Only PDF files are allowed.' });
  }
  next();
}

// use this after the sign in role and ownership checks
// text fields are checked again once multer has read them
const receivePdf = [readUpload, rejectOperatorKeys, requirePdf];

module.exports = { receivePdf, MAX_PDF_BYTES };
