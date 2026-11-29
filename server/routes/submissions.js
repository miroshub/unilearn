// student work for one assignment
const express = require('express');
const { Submission, Grade } = require('../models');
const { requireSignIn, requireRole, refuse } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { requireOwnCourse, requireCourseAssignment } = require('../access');
const { receivePdf } = require('../upload');
const { storePdf, readPdf } = require('../fileCrypto');
const { signText, receiptText, receiptFor } = require('../pki');
const { logInfo } = require('../logger');

// lets this router read the course and assignment ids
const router = express.Router({ mergeParams: true });

// instructors and students only and only for their own course
router.use(requireSignIn, requireRole('instructor', 'student'), requireOwnCourse, requireCourseAssignment);

// submission rules checked before the file is read
async function checkCanSubmit(req, res, next) {
  // exams have no upload
  if (req.assignment.type === 'exam') {
    return res.status(400).json({ error: 'Exams have no upload. Your instructor enters the score.' });
  }
  // the deadline uses the server clock and never the browser time
  if (Date.now() > req.assignment.dueAt.getTime()) {
    return refuse(req, res, 403, 'DEADLINE_PASSED', 'The deadline has passed.');
  }
  // a graded submission is locked
  if (await Grade.exists({ studentId: req.user._id, assignmentId: req.assignment._id })) {
    return refuse(req, res, 409, 'LOCKED', 'This work has been graded and is locked.');
  }
  next();
}

// the instructor sees submissions in the grade book

// a student uploads or replaces their PDF before the deadline
router.put('/mine', requireRole('student'), checkCanSubmit, receivePdf, allowFields(), async (req, res) => {
  // check again in case the work was graded while the file was uploading
  if (await Grade.exists({ studentId: req.user._id, assignmentId: req.assignment._id })) {
    return refuse(req, res, 409, 'LOCKED', 'This work has been graded and is locked.');
  }
  // the student id comes from the signed in user
  let submission = await Submission.findOne({ assignmentId: req.assignment._id, studentId: req.user._id });
  const isFirstUpload = !submission;
  if (isFirstUpload) {
    submission = new Submission({ assignmentId: req.assignment._id, studentId: req.user._id });
  } else {
    // a new upload replaces the old one
    submission.submittedAt = new Date();
  }
  // encrypt the PDF with a new key and save its fingerprint
  storePdf(submission, req.file.buffer);
  // sign the receipt so the university cannot deny getting this file
  submission.receiptSignature = signText(receiptText(submission));
  await submission.save();
  logInfo(isFirstUpload ? 'Work submitted' : 'Work resubmitted',
    { actorId: req.user.id, assignmentId: req.assignment.id, submissionId: submission.id, bytes: req.file.size });
  // the page checks the fingerprint and receipt itself
  res.status(isFirstUpload ? 201 : 200).json({
    id: submission.id,
    submittedAt: submission.submittedAt,
    fileSha256: submission.fileSha256,
    receipt: receiptFor(submission),
  });
});

// download a submitted PDF
router.get('/:submissionId/file', async (req, res) => {
  const submission = await Submission.findOne({ _id: req.params.submissionId, assignmentId: req.assignment._id }).select('+file +wrappedKey');
  if (!submission) {
    return res.status(404).json({ error: 'Not found' });
  }
  // students only download their own work and the instructor can download all of it
  if (req.user.role === 'student' && !submission.studentId.equals(req.user._id)) {
    return refuse(req, res, 403, 'NOT_YOUR_SUBMISSION', 'You can only download your own work.');
  }
  // decrypt and refuse if the file was changed
  const pdf = readPdf(submission);
  // always a download and never cached
  res.attachment(`${req.assignment.title}.pdf`);
  res.set('Cache-Control', 'private, no-store');
  res.send(pdf);
});

module.exports = router;
