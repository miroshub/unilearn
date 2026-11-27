// shared PDF upload helper, used for course material and student submissions
const multer = require('multer');
const { rejectOperatorKeys } = require('./middleware/security');
const { logWarning } = require('./logger');

const MAX_PDF_BYTES = 10 * 1024 * 1024;

// security 7.2.6: uploads are one file, max 10 MB, kept in memory (never written to disk) (OWASP A04)
// multer stops reading as soon as the file goes over 10 MB so a huge upload cant fill up the server's memory
// the few text fields (like title) are limited too
const readUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1, fields: 5, fieldSize: 1000 },
}).single('file');

// true if the bytes start with "%PDF-", which every real PDF file starts with
function looksLikePdf(buffer) {
  return buffer.length > 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-';
}

// security 7.2.6: only real PDFs get accepted, checked by the first bytes of the file (OWASP A04)
// the file name and the type the browser says can be faked (virus.exe renamed to notes.pdf)
// so we look at the actual content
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

// use this in a route after the sign in, role and ownership checks so strangers cant make us read 10 MB
// the text fields get checked for "$" keys again because they only exist once multer has read them
const receivePdf = [readUpload, rejectOperatorKeys, requirePdf];

module.exports = { receivePdf, MAX_PDF_BYTES };
