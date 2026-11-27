// assignments and exams of one course (/api/courses/:courseId/assignments). instructors add them to their own courses
const express = require('express');
const { Assignment, Submission, Grade } = require('../models');
const { requireSignIn, requireRole } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { requireOwnCourse } = require('../access');
const { receiptFor, isGradeSignatureValid } = require('../pki');
const { logInfo } = require('../logger');

// mergeParams lets this router read :courseId from the address its mounted on (app.js)
const router = express.Router({ mergeParams: true });

// only the fields the pages need
function toPublicAssignment(assignment) {
  return {
    id: assignment.id,
    title: assignment.title,
    type: assignment.type,
    dueAt: assignment.dueAt,
    maxScore: assignment.maxScore,
  };
}

// GET: the course assignments and exams, sorted by deadline
// security 7.2.1 / 7.2.2: signed in, any role, and only if the course is the user's own (OWASP A01, A07)
// admins can read them too (they need them for the read only grade view)
router.get('/', requireSignIn, requireRole('admin', 'instructor', 'student'), requireOwnCourse, async (req, res) => {
  const assignments = await Assignment.find({ courseId: req.course._id }).sort({ dueAt: 1 });
  const list = assignments.map(toPublicAssignment);
  if (req.user.role === 'student') {
    await addMyWork(req.user, list);
  }
  res.json(list);
});

// security 7.2.2: a student only gets their own work and grade, both searches use their own id (OWASP A01)
// adds to each assignment: their submission (id, time, fingerprint, signed receipt), their score with its
// signature check, and if its graded (graded means locked, D21)
async function addMyWork(student, list) {
  const assignmentIds = list.map((item) => item.id);
  const submissions = await Submission.find({ studentId: student._id, assignmentId: { $in: assignmentIds } });
  const grades = await Grade.find({ studentId: student._id, assignmentId: { $in: assignmentIds } });
  for (const item of list) {
    const mine = submissions.find((submission) => submission.assignmentId.equals(item.id));
    const myGrade = grades.find((grade) => grade.assignmentId.equals(item.id));
    item.mySubmission = mine
      ? { id: mine.id, submittedAt: mine.submittedAt, fileSha256: mine.fileSha256, receipt: receiptFor(mine) }
      : null;
    item.graded = Boolean(myGrade);
    item.myScore = myGrade ? myGrade.score : null;
    item.myScoreSignatureValid = myGrade ? isGradeSignatureValid(myGrade) : null;
  }
}

// POST: add an assignment or exam to the course
// security 7.2.2: signed in, instructor, and instructor of this exact course (OWASP A01, proposal §4)
// admins cant add assignments, in §4 thats only the instructor's job
router.post('/', requireSignIn, requireRole('instructor'), requireOwnCourse,
  allowFields('title', 'type', 'dueAt', 'maxScore'), async (req, res) => {
    const { title, type, dueAt, maxScore } = req.body;
    // courseId comes from the checked course, never from the request body
    // mongoose checks the rest: title length, type is "assignment" or "exam", a real date, maxScore from 1 to 1000
    const assignment = await Assignment.create({ courseId: req.course._id, title, type, dueAt, maxScore });
    logInfo('Assignment created', { actorId: req.user.id, courseId: req.course.id, assignmentId: assignment.id });
    res.status(201).json(toPublicAssignment(assignment));
  });

module.exports = router;
