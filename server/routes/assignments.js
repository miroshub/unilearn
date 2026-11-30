// assignments and exams of one course
const express = require('express');
const { Assignment, Submission, Grade, ExamAttempt } = require('../models');
const { requireSignIn, requireRole } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { requireOwnCourse } = require('../access');
const { receiptFor, isGradeSignatureValid } = require('../pki');
const { examEndsAt, isOnlineExam } = require('../exam');
const { logInfo } = require('../logger');

// lets this router read the course id
const router = express.Router({ mergeParams: true });

// only the fields the pages need
function toPublicAssignment(assignment) {
  return {
    id: assignment.id,
    title: assignment.title,
    type: assignment.type,
    dueAt: assignment.dueAt,
    maxScore: assignment.maxScore,
    // only the time limit of an online exam and never its questions
    durationMinutes: isOnlineExam(assignment) ? assignment.durationMinutes : null,
    endsAt: isOnlineExam(assignment) ? examEndsAt(assignment) : null,
  };
}

// list the course assignments by deadline
// any signed in role but only for their own course
router.get('/', requireSignIn, requireRole('admin', 'instructor', 'student'), requireOwnCourse, async (req, res) => {
  const assignments = await Assignment.find({ courseId: req.course._id }).sort({ dueAt: 1 });
  const list = assignments.map(toPublicAssignment);
  if (req.user.role === 'student') {
    await addMyWork(req.user, list);
  }
  res.json(list);
});

// a student only gets their own work and grade
async function addMyWork(student, list) {
  const assignmentIds = list.map((item) => item.id);
  const submissions = await Submission.find({ studentId: student._id, assignmentId: { $in: assignmentIds } });
  const grades = await Grade.find({ studentId: student._id, assignmentId: { $in: assignmentIds } });
  const attempts = await ExamAttempt.find({ studentId: student._id, assignmentId: { $in: assignmentIds } });
  for (const item of list) {
    const mine = submissions.find((submission) => submission.assignmentId.equals(item.id));
    const myGrade = grades.find((grade) => grade.assignmentId.equals(item.id));
    item.mySubmission = mine
      ? { id: mine.id, submittedAt: mine.submittedAt, fileSha256: mine.fileSha256, receipt: receiptFor(mine) }
      : null;
    const myAttempt = attempts.find((attempt) => attempt.assignmentId.equals(item.id));
    item.myExamAttempt = myAttempt ? { startedAt: myAttempt.startedAt, submittedAt: myAttempt.submittedAt } : null;
    item.graded = Boolean(myGrade);
    item.myScore = myGrade ? myGrade.score : null;
    item.myScoreSignatureValid = myGrade ? isGradeSignatureValid(myGrade) : null;
  }
}

// add an assignment or exam
// only an instructor of this course can add one
router.post('/', requireSignIn, requireRole('instructor'), requireOwnCourse,
  allowFields('title', 'type', 'dueAt', 'maxScore'), async (req, res) => {
    const { title, type, dueAt, maxScore } = req.body;
    // the course id comes from the checked course and not the request
    const assignment = await Assignment.create({ courseId: req.course._id, title, type, dueAt, maxScore });
    logInfo('Assignment created', { actorId: req.user.id, courseId: req.course.id, assignmentId: assignment.id });
    res.status(201).json(toPublicAssignment(assignment));
  });

module.exports = router;
