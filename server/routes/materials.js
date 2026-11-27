// course material PDFs (/api/courses/:courseId/materials). the instructor uploads and enrolled students download (D19)
const express = require('express');
const { Material } = require('../models');
const { requireSignIn, requireRole } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { requireOwnCourse } = require('../access');
const { receivePdf } = require('../upload');
const { storePdf, readPdf } = require('../fileCrypto');
const { logInfo } = require('../logger');

// mergeParams lets this router read :courseId from the address its mounted on (app.js)
const router = express.Router({ mergeParams: true });

// security 7.2.1 / 7.2.2: every route is signed in, then instructor or student, then the course is their own (OWASP A01, A07)
// for instructors own means they teach it, for students it means theyre enrolled (D19). admins cant access material
router.use(requireSignIn, requireRole('instructor', 'student'), requireOwnCourse);

// only the fields the page needs (never the file itself)
function toPublicMaterial(material) {
  return { id: material.id, title: material.title, uploadedAt: material.uploadedAt, fileSha256: material.fileSha256 };
}

// GET: the course material, newest first (the file field isnt loaded, see models/Material.js)
router.get('/', async (req, res) => {
  const materials = await Material.find({ courseId: req.course._id }).sort({ uploadedAt: -1 });
  res.json(materials.map(toPublicMaterial));
});

// POST: upload a PDF (a form with title and file)
// security 7.2.2: only the course's own instructor, the role and course checks run before the file is read (OWASP A01)
router.post('/', requireRole('instructor'), receivePdf, allowFields('title'), async (req, res) => {
  const material = new Material({ courseId: req.course._id, title: req.body.title, uploadedBy: req.user._id });
  // encrypt the PDF and save its SHA-256 fingerprint (D38, fileCrypto.js)
  storePdf(material, req.file.buffer);
  await material.save();
  logInfo('Material uploaded', { actorId: req.user.id, courseId: req.course.id, materialId: material.id, bytes: req.file.size });
  res.status(201).json(toPublicMaterial(material));
});

// GET /:materialId/file: download one PDF
router.get('/:materialId/file', async (req, res) => {
  // security 7.2.2: the material has to belong to the course that was checked above (OWASP A01)
  // without courseId here a student could put their own course in the address and another course's material id after it
  const material = await Material.findOne({ _id: req.params.materialId, courseId: req.course._id }).select('+file +wrappedKey');
  if (!material) {
    return res.status(404).json({ error: 'Not found' });
  }
  // decrypt first, and refuse if the saved file was changed since it was uploaded (fileCrypto.js)
  // this comes before the download headers so a refusal gets sent as a normal error and not as a "PDF"
  const pdf = readPdf(material);
  // security 7.2.6: sent as a download, never shown inside our page and never cached by cloudflare or the browser (OWASP A04)
  res.attachment(`${material.title}.pdf`);
  res.set('Cache-Control', 'private, no-store');
  res.send(pdf);
});

module.exports = router;
