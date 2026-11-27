// courses: admins make them, add instructors and enrol students, everyone only sees their own courses
const express = require('express');
const { Course, Enrollment, User } = require('../models');
const { requireSignIn, requireRole, refuse } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { canSeeCourse } = require('../access');
const { logInfo } = require('../logger');

const router = express.Router();

// all 3 roles can use the read routes, each one only gets its own courses (see below)
const ALL_ROLES = ['admin', 'instructor', 'student'];

// security 7.2.1: every route in this file needs a signed in active user (OWASP A07)
router.use(requireSignIn);

// the short version of a course used in lists (only instructor names, no emails)
function toCourseSummary(course) {
  return {
    id: course.id,
    code: course.code,
    title: course.title,
    term: course.term,
    instructors: course.instructorIds.map((instructor) => ({ id: instructor.id, name: instructor.name })),
  };
}

// security 7.2.2: ownership is built into the search so each role only finds its own courses (OWASP A01)
// admins get all courses, instructors the courses they teach, students the courses theyre enrolled in
async function findOwnCourses(user) {
  if (user.role === 'admin') {
    return Course.find();
  }
  if (user.role === 'instructor') {
    return Course.find({ instructorIds: user._id });
  }
  const enrollments = await Enrollment.find({ studentId: user._id });
  return Course.find({ _id: { $in: enrollments.map((enrollment) => enrollment.courseId) } });
}

// find the course named in the address (/api/courses/:id) or send 404
async function findCourse(req, res) {
  const course = await Course.findById(req.params.id);
  if (!course) {
    res.status(404).json({ error: 'Not found' });
  }
  return course;
}

// find an active user with the given role (used before adding an instructor or a student)
async function findActiveUser(userId, role) {
  const user = await User.findById(userId);
  if (!user || user.role !== role || user.status !== 'active') {
    return null;
  }
  return user;
}

// send back one course: instructors for everyone, the student list only for admins and instructors
async function sendCourseDetail(req, res, course) {
  await course.populate('instructorIds', 'name');
  const detail = toCourseSummary(course);

  // security 7.3.5: students dont get the class list (other students names and emails) (OWASP A02)
  if (req.user.role !== 'student') {
    const enrollments = await Enrollment.find({ courseId: course._id })
      .populate('studentId', 'name email studentNumber status');
    detail.students = enrollments
      .filter((enrollment) => enrollment.studentId)
      .map((enrollment) => ({
        id: enrollment.studentId.id,
        name: enrollment.studentId.name,
        email: enrollment.studentId.email,
        studentNumber: enrollment.studentId.studentNumber,
        status: enrollment.studentId.status,
        enrolledAt: enrollment.enrolledAt,
      }));
  }
  res.json(detail);
}

// GET /api/courses: the signed in user's own courses
router.get('/', requireRole(...ALL_ROLES), async (req, res) => {
  const courses = await findOwnCourses(req.user);
  // fill in the instructor names then sort by term (newest first) and code
  await Course.populate(courses, { path: 'instructorIds', select: 'name' });
  courses.sort((a, b) => b.term.localeCompare(a.term) || a.code.localeCompare(b.code));
  res.json(courses.map(toCourseSummary));
});

// GET /api/courses/:id: one course if its one of the user's own
router.get('/:id', requireRole(...ALL_ROLES), async (req, res) => {
  const course = await findCourse(req, res);
  if (!course) {
    return;
  }
  // security 7.2.2: ownership check, a student or instructor cant open someone else's course (OWASP A01)
  if (!(await canSeeCourse(req.user, course))) {
    return refuse(req, res, 403, 'NOT_YOUR_COURSE', 'You are not allowed to see this course.');
  }
  await sendCourseDetail(req, res, course);
});

// security 7.2.2: everything below changes courses so its admins only (OWASP A01, proposal §4)

// POST /api/courses: make a course (mongoose checks the lengths, a duplicate code gets 409)
router.post('/', requireRole('admin'), allowFields('code', 'title', 'term'), async (req, res) => {
  const { code, title, term } = req.body;
  const course = await Course.create({ code, title, term });
  logInfo('Course created', { actorId: req.user.id, courseId: course.id });
  res.status(201);
  await sendCourseDetail(req, res, course);
});

// POST /api/courses/:id/instructors: add an instructor to the course
router.post('/:id/instructors', requireRole('admin'), allowFields('instructorId'), async (req, res) => {
  const course = await findCourse(req, res);
  if (!course) {
    return;
  }
  // only a real active instructor can be added (not a student or a made up id)
  const instructor = await findActiveUser(req.body.instructorId, 'instructor');
  if (!instructor) {
    return res.status(400).json({ error: 'Choose an active instructor.' });
  }
  // addToSet only adds the id if its not in the list already
  course.instructorIds.addToSet(instructor._id);
  await course.save();
  logInfo('Instructor assigned', { actorId: req.user.id, courseId: course.id, instructorId: instructor.id });
  await sendCourseDetail(req, res, course);
});

// DELETE /api/courses/:id/instructors/:userId: remove an instructor from the course
router.delete('/:id/instructors/:userId', requireRole('admin'), async (req, res) => {
  const course = await findCourse(req, res);
  if (!course) {
    return;
  }
  course.instructorIds.pull(req.params.userId);
  await course.save();
  logInfo('Instructor removed', { actorId: req.user.id, courseId: course.id, instructorId: req.params.userId });
  await sendCourseDetail(req, res, course);
});

// POST /api/courses/:id/enrollments: enrol a student (students cant enrol themselves, D5)
router.post('/:id/enrollments', requireRole('admin'), allowFields('studentId'), async (req, res) => {
  const course = await findCourse(req, res);
  if (!course) {
    return;
  }
  const student = await findActiveUser(req.body.studentId, 'student');
  if (!student) {
    return res.status(400).json({ error: 'Choose an active student.' });
  }
  // the unique index on studentId + courseId refuses a second enrolment (409)
  await Enrollment.create({ studentId: student._id, courseId: course._id });
  logInfo('Student enrolled', { actorId: req.user.id, courseId: course.id, studentId: student.id });
  res.status(201);
  await sendCourseDetail(req, res, course);
});

// DELETE /api/courses/:id/enrollments/:studentId: remove a student from the course
router.delete('/:id/enrollments/:studentId', requireRole('admin'), async (req, res) => {
  const course = await findCourse(req, res);
  if (!course) {
    return;
  }
  const result = await Enrollment.deleteOne({ courseId: course._id, studentId: req.params.studentId });
  if (result.deletedCount === 0) {
    return res.status(404).json({ error: 'Not found' });
  }
  logInfo('Student unenrolled', { actorId: req.user.id, courseId: course.id, studentId: req.params.studentId });
  await sendCourseDetail(req, res, course);
});

module.exports = router;
