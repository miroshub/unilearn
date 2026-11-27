// course material PDFs
const express = require('express');
const { Material } = require('../models');
const { requireSignIn, requireRole } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { requireOwnCourse } = require('../access');
const { receivePdf } = require('../upload');
const { storePdf, readPdf } = require('../fileCrypto');
const { logInfo } = require('../logger');

// lets this router read the course id
const router = express.Router({ mergeParams: true });

// instructors and students only and only for their own course
router.use(requireSignIn, requireRole('instructor', 'student'), requireOwnCourse);

// only the fields the page needs
function toPublicMaterial(material) {
  return { id: material.id, title: material.title, uploadedAt: material.uploadedAt, fileSha256: material.fileSha256 };
}

// list the material newest first
router.get('/', async (req, res) => {
  const materials = await Material.find({ courseId: req.course._id }).sort({ uploadedAt: -1 });
  res.json(materials.map(toPublicMaterial));
});

// upload a PDF
// only the course instructor and the checks run before the file is read
router.post('/', requireRole('instructor'), receivePdf, allowFields('title'), async (req, res) => {
  const material = new Material({ courseId: req.course._id, title: req.body.title, uploadedBy: req.user._id });
  // encrypt the PDF and save its fingerprint
  storePdf(material, req.file.buffer);
  await material.save();
  logInfo('Material uploaded', { actorId: req.user.id, courseId: req.course.id, materialId: material.id, bytes: req.file.size });
  res.status(201).json(toPublicMaterial(material));
});

// download a PDF
router.get('/:materialId/file', async (req, res) => {
  // the material must belong to the checked course
  const material = await Material.findOne({ _id: req.params.materialId, courseId: req.course._id }).select('+file +wrappedKey');
  if (!material) {
    return res.status(404).json({ error: 'Not found' });
  }
  // decrypt and refuse if the file was changed
  const pdf = readPdf(material);
  // always a download and never cached
  res.attachment(`${material.title}.pdf`);
  res.set('Cache-Control', 'private, no-store');
  res.send(pdf);
});

module.exports = router;
