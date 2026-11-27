// checks that a course belongs to the user
const { Course, Enrollment, Assignment } = require('./models');
const { refuse } = require('./middleware/auth');

// true if the user teaches the course
function isCourseInstructor(user, course) {
  return course.instructorIds.some((instructorId) => instructorId.equals(user._id));
}

// true if the user is enrolled in the course
async function isEnrolled(user, course) {
  return Boolean(await Enrollment.exists({ studentId: user._id, courseId: course._id }));
}

// checks the course is the user own and the role comes from our database not the browser
async function canSeeCourse(user, course) {
  if (user.role === 'admin') {
    return true;
  }
  if (user.role === 'instructor') {
    return isCourseInstructor(user, course);
  }
  return isEnrolled(user, course);
}

// the course in the address must be the user own course
async function requireOwnCourse(req, res, next) {
  const course = await Course.findById(req.params.courseId);
  if (!course) {
    return res.status(404).json({ error: 'Not found' });
  }
  if (!(await canSeeCourse(req.user, course))) {
    return refuse(req, res, 403, 'NOT_YOUR_COURSE', 'You are not allowed to use this course.');
  }
  req.course = course;
  next();
}

// the assignment must belong to the checked course so nobody can open another course assignment
async function requireCourseAssignment(req, res, next) {
  const assignment = await Assignment.findOne({ _id: req.params.assignmentId, courseId: req.course._id });
  if (!assignment) {
    return res.status(404).json({ error: 'Not found' });
  }
  req.assignment = assignment;
  next();
}

module.exports = { isCourseInstructor, isEnrolled, canSeeCourse, requireOwnCourse, requireCourseAssignment };
