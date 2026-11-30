// online exams where students answer multiple choice questions and the server marks them
const express = require('express');
const { Assignment, ExamAttempt, Grade } = require('../models');
const { requireSignIn, requireRole, refuse } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { requireOwnCourse, requireCourseAssignment } = require('../access');
const { writeAuditLog } = require('../audit');
const {
  SUBMIT_GRACE_MS, examEndsAt, isOnlineExam, cleanQuestions, questionsForStudent, areAnswersValid, markAnswers,
} = require('../exam');
const { logInfo } = require('../logger');

// lets this router read the course and assignment ids
const router = express.Router({ mergeParams: true });

// load the exam with its questions which are hidden everywhere else
async function loadExam(req, res, next) {
  if (req.assignment.type !== 'exam') {
    return res.status(400).json({ error: 'Only exams have questions.' });
  }
  req.exam = await Assignment.findById(req.assignment._id).select('+questions');
  next();
}

// instructors and students only and only for their own course
router.use(requireSignIn, requireRole('instructor', 'student'), requireOwnCourse, requireCourseAssignment, loadExam);

// the instructor reads the questions with the answers to edit them
router.get('/questions', requireRole('instructor'), (req, res) => {
  res.json({
    durationMinutes: req.exam.durationMinutes ?? null,
    questions: req.exam.questions || [],
    locked: Date.now() >= req.exam.dueAt.getTime(),
  });
});

// the instructor sets the time limit and the questions before the exam opens
router.put('/questions', requireRole('instructor'), allowFields('durationMinutes', 'questions'), async (req, res) => {
  const exam = req.exam;
  // nobody can change the paper once students can open it
  if (Date.now() >= exam.dueAt.getTime()) {
    return refuse(req, res, 409, 'EXAM_LOCKED', 'The exam has opened, so its questions can no longer change.');
  }
  const { durationMinutes } = req.body;
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 300) {
    return res.status(400).json({ error: 'The time limit must be a whole number of minutes from 1 to 300.' });
  }
  // every question is checked and unknown fields are refused
  const questions = cleanQuestions(req.body.questions);
  if (!questions) {
    return res.status(400).json({ error: 'An exam needs 1 to 50 questions, each with text, 2 to 6 options and one correct answer.' });
  }

  const before = { questionCount: (exam.questions || []).length, durationMinutes: exam.durationMinutes ?? null };
  exam.durationMinutes = durationMinutes;
  exam.questions = questions;
  await exam.save();

  // changes to an exam paper go in the audit log
  const target = `assignments/${exam.id} (${exam.title})`.slice(0, 200);
  await writeAuditLog(req.user, 'exam.questions.set', target, before, { questionCount: questions.length, durationMinutes });
  logInfo('Exam questions saved', { actorId: req.user.id, assignmentId: exam.id, questionCount: questions.length });
  res.json({ durationMinutes, questionCount: questions.length });
});

// a student opens the paper and gets the questions without the answers
router.post('/start', requireRole('student'), async (req, res) => {
  const exam = req.exam;
  if (!isOnlineExam(exam) || !exam.questions || exam.questions.length === 0) {
    return res.status(400).json({ error: 'This exam is not taken online.' });
  }
  // the exam times use the server clock and never the browser time
  const now = Date.now();
  if (now < exam.dueAt.getTime()) {
    return refuse(req, res, 403, 'EXAM_NOT_OPEN', 'The exam has not opened yet.');
  }
  if (now > examEndsAt(exam).getTime()) {
    return refuse(req, res, 403, 'EXAM_CLOSED', 'The exam has closed.');
  }
  // a graded exam is locked
  if (await Grade.exists({ studentId: req.user._id, assignmentId: exam._id })) {
    return refuse(req, res, 409, 'LOCKED', 'This exam has been graded and is locked.');
  }

  // the student id comes from the signed in user and a second start reopens the same attempt
  const attempt = await ExamAttempt.findOneAndUpdate(
    { assignmentId: exam._id, studentId: req.user._id },
    { $setOnInsert: { startedAt: new Date() } },
    { upsert: true, returnDocument: 'after' },
  );
  // only one attempt per student
  if (attempt.submittedAt) {
    return refuse(req, res, 409, 'ALREADY_SUBMITTED', 'You have already handed in this exam.');
  }

  logInfo('Exam opened', { actorId: req.user.id, assignmentId: exam.id, attemptId: attempt.id });
  res.json({
    // seconds left by the server clock so a wrong browser clock does not matter
    secondsLeft: Math.floor((examEndsAt(exam).getTime() - now) / 1000),
    questions: questionsForStudent(exam.questions),
  });
});

// a student hands in once and the server marks the answers
router.post('/submit', requireRole('student'), allowFields('answers'), async (req, res) => {
  const exam = req.exam;
  const attempt = await ExamAttempt.findOne({ assignmentId: exam._id, studentId: req.user._id });
  if (!attempt) {
    return res.status(400).json({ error: 'Start the exam first.' });
  }
  if (attempt.submittedAt) {
    return refuse(req, res, 409, 'ALREADY_SUBMITTED', 'You have already handed in this exam.');
  }
  // late answers are refused by the server clock with a short grace for the network
  if (Date.now() > examEndsAt(exam).getTime() + SUBMIT_GRACE_MS) {
    return refuse(req, res, 403, 'TIME_UP', 'The time is up, so these answers were not accepted.');
  }
  // each answer must be empty or one of the options of its question
  const { answers } = req.body;
  if (!areAnswersValid(answers, exam.questions)) {
    return res.status(400).json({ error: 'Send one answer per question.' });
  }

  const score = markAnswers(answers, exam.questions, exam.maxScore);
  // only an attempt not handed in yet is saved so two quick clicks cannot hand in twice
  const saved = await ExamAttempt.findOneAndUpdate(
    { _id: attempt._id, submittedAt: null },
    { $set: { answers, score, submittedAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!saved) {
    return refuse(req, res, 409, 'ALREADY_SUBMITTED', 'You have already handed in this exam.');
  }

  logInfo('Exam handed in', { actorId: req.user.id, assignmentId: exam.id, attemptId: saved.id });
  // the score stays hidden until the instructor saves it as a grade
  res.json({ submittedAt: saved.submittedAt });
});

module.exports = router;
