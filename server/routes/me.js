// tells the app who is signed in and lets users download their data
const express = require('express');
const { Course, Enrollment, Submission, Grade, ExamAttempt } = require('../models');
const { requireSignIn } = require('../middleware/auth');
const { logInfo } = require('../logger');

const router = express.Router();

// only the fields the page needs
router.get('/', requireSignIn, (req, res) => {
  res.json({ id: req.user.id, name: req.user.name, role: req.user.role });
});

// download my data only uses the signed in user so nobody gets someone else data
router.get('/data', requireSignIn, async (req, res) => {
  const user = req.user;
  const enrollments = await Enrollment.find({ studentId: user._id }).populate('courseId', 'code title term');
  const coursesTaught = await Course.find({ instructorIds: user._id });
  const submissions = await Submission.find({ studentId: user._id }).populate('assignmentId', 'title');
  const grades = await Grade.find({ studentId: user._id }).populate('assignmentId', 'title maxScore');
  const examAttempts = await ExamAttempt.find({ studentId: user._id }).populate('assignmentId', 'title');

  logInfo('Personal data downloaded', { userId: user.id });
  res.json({
    about: 'All personal data UniLearn holds about you. Your PDFs are not inside this file: download them from your courses.',
    downloadedAt: new Date(),
    profile: {
      name: user.name,
      email: user.email,
      role: user.role,
      studentNumber: user.studentNumber,
      status: user.status,
      accountCreatedAt: user.createdAt,
    },
    enrolments: enrollments.map((enrollment) => ({
      course: enrollment.courseId ? `${enrollment.courseId.code} ${enrollment.courseId.title}` : 'Deleted course',
      term: enrollment.courseId?.term,
      enrolledAt: enrollment.enrolledAt,
    })),
    coursesTaught: coursesTaught.map((course) => `${course.code} ${course.title} (${course.term})`),
    submissions: submissions.map((submission) => ({
      assignment: submission.assignmentId?.title,
      submittedAt: submission.submittedAt,
      fileSha256: submission.fileSha256,
    })),
    grades: grades.map((grade) => ({
      assignment: grade.assignmentId?.title,
      score: grade.score,
      maxScore: grade.assignmentId?.maxScore,
      gradedAt: grade.gradedAt,
    })),
    examAttempts: examAttempts.map((attempt) => ({
      exam: attempt.assignmentId?.title,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      answers: attempt.answers,
    })),
  });
});

module.exports = router;
