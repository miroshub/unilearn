// student work for one assignment (/api/courses/:courseId/assignments/:assignmentId/submissions). rules are in DECISIONS D21
const express = require('express');
const { Submission, Grade } = require('../models');
const { requireSignIn, requireRole, refuse } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { requireOwnCourse, requireCourseAssignment } = require('../access');
const { receivePdf } = require('../upload');
const { storePdf, readPdf } = require('../fileCrypto');
const { signText, receiptText, receiptFor } = require('../pki');
const { logInfo } = require('../logger');

// mergeParams lets this router read :courseId and :assignmentId from the address its mounted on (app.js)
const router = express.Router({ mergeParams: true });

// security 7.2.1 / 7.2.2: every route is signed in, then instructor or student, then own course, then an assignment of that course (OWASP A01, A07)
// admins cant access student work (proposal §4: they only see grades)
router.use(requireSignIn, requireRole('instructor', 'student'), requireOwnCourse, requireCourseAssignment);

// the submission rules from D21, checked before the file is read
async function checkCanSubmit(req, res, next) {
  // exams dont have an upload, the instructor puts in the score (D20)
  if (req.assignment.type === 'exam') {
    return res.status(400).json({ error: 'Exams have no upload. Your instructor enters the score.' });
  }
  // security 7.2.2: the deadline is checked with the server's clock, never a time the browser sends (OWASP A01, D21)
  if (Date.now() > req.assignment.dueAt.getTime()) {
    return refuse(req, res, 403, 'DEADLINE_PASSED', 'The deadline has passed.');
  }
  // security 7.2.2: a graded submission is locked so it cant be swapped after the mark is given (OWASP A01, D21)
  if (await Grade.exists({ studentId: req.user._id, assignmentId: req.assignment._id })) {
    return refuse(req, res, 409, 'LOCKED', 'This work has been graded and is locked.');
  }
  next();
}

// (the instructor's list of submissions is part of the grade book in routes/grades.js)

// PUT /mine: a student uploads their PDF or replaces it before the deadline (one per student, D21)
// order: role, then deadline and lock rules, only then read the file (size and PDF check), then no other form fields
router.put('/mine', requireRole('student'), checkCanSubmit, receivePdf, allowFields(), async (req, res) => {
  // the student id comes from the signed in user, never from the request
  let submission = await Submission.findOne({ assignmentId: req.assignment._id, studentId: req.user._id });
  const isFirstUpload = !submission;
  if (isFirstUpload) {
    submission = new Submission({ assignmentId: req.assignment._id, studentId: req.user._id });
  } else {
    // before the deadline a new upload replaces the old PDF and updates the time (D21)
    submission.submittedAt = new Date();
  }
  // encrypt the PDF with a new session key and save its SHA-256 fingerprint (D38, D40, fileCrypto.js)
  storePdf(submission, req.file.buffer);
  // security 7.3.8: unilearn signs the receipt (who, which file fingerprint, when) with its private key (OWASP A08)
  // non repudiation: later on the university cant deny it got exactly this file at this time
  submission.receiptSignature = signText(receiptText(submission));
  await submission.save();
  logInfo(isFirstUpload ? 'Work submitted' : 'Work resubmitted',
    { actorId: req.user.id, assignmentId: req.assignment.id, submissionId: submission.id, bytes: req.file.size });
  // the fingerprint and signed receipt go back to the page, and the page checks both itself
  res.status(isFirstUpload ? 201 : 200).json({
    id: submission.id,
    submittedAt: submission.submittedAt,
    fileSha256: submission.fileSha256,
    receipt: receiptFor(submission),
  });
});

// GET /:submissionId/file: download one submitted PDF
router.get('/:submissionId/file', async (req, res) => {
  const submission = await Submission.findOne({ _id: req.params.submissionId, assignmentId: req.assignment._id }).select('+file +wrappedKey');
  if (!submission) {
    return res.status(404).json({ error: 'Not found' });
  }
  // security 7.2.2: ownership, a student can only download their own work, the course instructor can download all of it (OWASP A01)
  if (req.user.role === 'student' && !submission.studentId.equals(req.user._id)) {
    return refuse(req, res, 403, 'NOT_YOUR_SUBMISSION', 'You can only download your own work.');
  }
  // decrypt first, and refuse if the saved file was changed since it was uploaded (fileCrypto.js)
  // this comes before the download headers so a refusal gets sent as a normal error and not as a "PDF"
  const pdf = readPdf(submission);
  // security 7.2.6: sent as a download, never shown inside our page and never cached (OWASP A04)
  res.attachment(`${req.assignment.title}.pdf`);
  res.set('Cache-Control', 'private, no-store');
  res.send(pdf);
});

module.exports = router;
