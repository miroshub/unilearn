// courses and who teaches and takes them
const express = require('express');
const { Course, Enrollment, User } = require('../models');
const { requireSignIn, requireRole, refuse } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { canSeeCourse } = require('../access');
const { writeAuditLog } = require('../audit');
const { logInfo } = require('../logger');

const router = express.Router();

// all roles can read but each one only gets its own courses
const ALL_ROLES = ['admin', 'instructor', 'student'];

// every route needs a signed in active user
router.use(requireSignIn);

// short version of a course for lists
function toCourseSummary(course) {
  return {
    id: course.id,
    code: course.code,
    title: course.title,
    term: course.term,
    instructors: course.instructorIds.map((instructor) => ({ id: instructor.id, name: instructor.name })),
  };
}

// each role only finds its own courses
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

// find the course or send not found
async function findCourse(req, res) {
  const course = await Course.findById(req.params.id);
  if (!course) {
    res.status(404).json({ error: 'Not found' });
  }
  return course;
}

// how a course is named in the audit log
function courseTarget(course) {
  return `courses/${course.id} (${course.code})`.slice(0, 200);
}

// find an active user with this role
async function findActiveUser(userId, role) {
  const user = await User.findById(userId);
  if (!user || user.role !== role || user.status !== 'active') {
    return null;
  }
  return user;
}

// send one course
async function sendCourseDetail(req, res, course) {
  await course.populate('instructorIds', 'name');
  const detail = toCourseSummary(course);

  // students do not get the class list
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

// list the user own courses
router.get('/', requireRole(...ALL_ROLES), async (req, res) => {
  const courses = await findOwnCourses(req.user);
  // add instructor names and sort
  await Course.populate(courses, { path: 'instructorIds', select: 'name' });
  courses.sort((a, b) => b.term.localeCompare(a.term) || a.code.localeCompare(b.code));
  res.json(courses.map(toCourseSummary));
});

// get one course
router.get('/:id', requireRole(...ALL_ROLES), async (req, res) => {
  const course = await findCourse(req, res);
  if (!course) {
    return;
  }
  // nobody can open a course that is not theirs
  if (!(await canSeeCourse(req.user, course))) {
    return refuse(req, res, 403, 'NOT_YOUR_COURSE', 'You are not allowed to see this course.');
  }
  await sendCourseDetail(req, res, course);
});

// only admins can change courses

// make a course
router.post('/', requireRole('admin'), allowFields('code', 'title', 'term'), async (req, res) => {
  const { code, title, term } = req.body;
  const course = await Course.create({ code, title, term });
  logInfo('Course created', { actorId: req.user.id, courseId: course.id });
  res.status(201);
  await sendCourseDetail(req, res, course);
});

// add an instructor
router.post('/:id/instructors', requireRole('admin'), allowFields('instructorId'), async (req, res) => {
  const course = await findCourse(req, res);
  if (!course) {
    return;
  }
  // only a real active instructor can be added
  const instructor = await findActiveUser(req.body.instructorId, 'instructor');
  if (!instructor) {
    return res.status(400).json({ error: 'Choose an active instructor.' });
  }
  // a student of this course cannot also teach it
  if (await Enrollment.exists({ courseId: course._id, studentId: instructor._id })) {
    return res.status(400).json({ error: 'This user is already enrolled as a student in this course.' });
  }
  // only adds the id if it is not there already
  course.instructorIds.addToSet(instructor._id);
  await course.save();
  // who teaches a course decides who can grade so it goes in the audit log
  await writeAuditLog(req.user, 'instructor.add', courseTarget(course), null, { instructorId: instructor.id });
  logInfo('Instructor assigned', { actorId: req.user.id, courseId: course.id, instructorId: instructor.id });
  await sendCourseDetail(req, res, course);
});

// remove an instructor
router.delete('/:id/instructors/:userId', requireRole('admin'), async (req, res) => {
  const course = await findCourse(req, res);
  if (!course) {
    return;
  }
  course.instructorIds.pull(req.params.userId);
  await course.save();
  await writeAuditLog(req.user, 'instructor.remove', courseTarget(course), { instructorId: req.params.userId }, null);
  logInfo('Instructor removed', { actorId: req.user.id, courseId: course.id, instructorId: req.params.userId });
  await sendCourseDetail(req, res, course);
});

// enrol a student
router.post('/:id/enrollments', requireRole('admin'), allowFields('studentId'), async (req, res) => {
  const course = await findCourse(req, res);
  if (!course) {
    return;
  }
  const student = await findActiveUser(req.body.studentId, 'student');
  if (!student) {
    return res.status(400).json({ error: 'Choose an active student.' });
  }
  // a second enrolment is refused
  await Enrollment.create({ studentId: student._id, courseId: course._id });
  // who is enrolled decides whose work can be graded so it goes in the audit log
  await writeAuditLog(req.user, 'enrollment.add', courseTarget(course), null, { studentId: student.id });
  logInfo('Student enrolled', { actorId: req.user.id, courseId: course.id, studentId: student.id });
  res.status(201);
  await sendCourseDetail(req, res, course);
});

// remove a student
router.delete('/:id/enrollments/:studentId', requireRole('admin'), async (req, res) => {
  const course = await findCourse(req, res);
  if (!course) {
    return;
  }
  const result = await Enrollment.deleteOne({ courseId: course._id, studentId: req.params.studentId });
  if (result.deletedCount === 0) {
    return res.status(404).json({ error: 'Not found' });
  }
  await writeAuditLog(req.user, 'enrollment.remove', courseTarget(course), { studentId: req.params.studentId }, null);
  logInfo('Student unenrolled', { actorId: req.user.id, courseId: course.id, studentId: req.params.studentId });
  await sendCourseDetail(req, res, course);
});

module.exports = router;
