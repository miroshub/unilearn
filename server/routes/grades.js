// grades for one assignment where instructors grade and admins only read
const express = require('express');
const { Enrollment, Submission, Grade, ExamAttempt } = require('../models');
const { requireSignIn, requireRole, refuse } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { requireOwnCourse, requireCourseAssignment } = require('../access');
const { writeAuditLog } = require('../audit');
const { signText, gradeText, isGradeSignatureValid } = require('../pki');
const { logInfo } = require('../logger');

// lets this router read the course and assignment ids
const router = express.Router({ mergeParams: true });

// admins and instructors only and only for their own course
router.use(requireSignIn, requireRole('admin', 'instructor'), requireOwnCourse, requireCourseAssignment);

// one row of the grade book
function toGradeRow(student, submission, grade, isInstructor, attempt) {
  const row = {
    studentId: student.id,
    studentName: student.name,
    studentNumber: student.studentNumber,
    submittedAt: submission ? submission.submittedAt : null,
    score: grade ? grade.score : null,
    gradedAt: grade ? grade.gradedAt : null,
    // false if the score was changed outside the app
    signatureValid: grade ? isGradeSignatureValid(grade) : null,
  };
  // only the instructor gets the link to the student work
  if (isInstructor && submission) {
    row.submissionId = submission.id;
    row.fileSha256 = submission.fileSha256;
  }
  // only the instructor sees the online exam mark which they then save as the grade
  if (isInstructor && attempt) {
    row.examStatus = attempt.submittedAt ? 'handed in' : 'started';
    row.autoScore = attempt.submittedAt ? attempt.score : null;
  }
  return row;
}

// the grade book
router.get('/', async (req, res) => {
  const enrollments = await Enrollment.find({ courseId: req.course._id }).populate('studentId', 'name studentNumber');
  const submissions = await Submission.find({ assignmentId: req.assignment._id });
  const grades = await Grade.find({ assignmentId: req.assignment._id });
  const isInstructor = req.user.role === 'instructor';
  const attempts = isInstructor ? await ExamAttempt.find({ assignmentId: req.assignment._id }) : [];

  const rows = enrollments
    .filter((enrollment) => enrollment.studentId)
    .map((enrollment) => {
      const student = enrollment.studentId;
      const submission = submissions.find((item) => item.studentId.equals(student._id));
      const grade = grades.find((item) => item.studentId.equals(student._id));
      const attempt = attempts.find((item) => item.studentId.equals(student._id));
      return toGradeRow(student, submission, grade, isInstructor, attempt);
    });
  rows.sort((a, b) => a.studentName.localeCompare(b.studentName));
  res.json(rows);
});

// give or change a score
// only instructors so admins can never change a grade
router.put('/:studentId', requireRole('instructor'), allowFields('score'), async (req, res) => {
  const { score } = req.body;
  const maxScore = req.assignment.maxScore;
  // the score must be a number between 0 and the max
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > maxScore) {
    return res.status(400).json({ error: `The score must be a number from 0 to ${maxScore}.` });
  }

  // the student must be in this course
  const enrollment = await Enrollment.findOne({ courseId: req.course._id, studentId: req.params.studentId })
    .populate('studentId', 'name');
  if (!enrollment || !enrollment.studentId) {
    return res.status(404).json({ error: 'Not found' });
  }
  const student = enrollment.studentId;
  // nobody can grade their own work
  if (student._id.equals(req.user._id)) {
    return refuse(req, res, 403, 'OWN_WORK', 'You cannot grade yourself.');
  }

  // an assignment needs a submitted PDF before it is graded
  if (req.assignment.type === 'assignment'
    && !(await Submission.exists({ assignmentId: req.assignment._id, studentId: student._id }))) {
    return res.status(400).json({ error: 'This student has not submitted anything to grade yet.' });
  }

  let grade = await Grade.findOne({ assignmentId: req.assignment._id, studentId: student._id });
  const oldScore = grade ? grade.score : null;
  if (oldScore === score) {
    return res.json({ studentId: student.id, score, gradedAt: grade.gradedAt });
  }
  if (!grade) {
    grade = new Grade({ assignmentId: req.assignment._id, studentId: student._id });
  }
  grade.score = score;
  grade.gradedBy = req.user._id;
  grade.gradedAt = new Date();
  // sign the grade with our private key
  grade.signature = signText(gradeText(grade));
  // one grade per student per assignment
  await grade.save();

  // every grade change goes in the audit log so nobody can change a mark quietly
  const target = `grades/${grade.id} (${student.name}, ${req.assignment.title})`.slice(0, 200);
  await writeAuditLog(req.user, oldScore === null ? 'grade.create' : 'grade.change', target, { score: oldScore }, { score });
  logInfo('Grade saved', { actorId: req.user.id, gradeId: grade.id, assignmentId: req.assignment.id });

  res.status(oldScore === null ? 201 : 200).json({ studentId: student.id, score, gradedAt: grade.gradedAt });
});

module.exports = router;
