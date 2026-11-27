// ownership checks: does this course belong to this user? every course route uses these
const { Course, Enrollment, Assignment } = require('./models');
const { refuse } = require('./middleware/auth');

// true if the user is one of the instructors of the course
function isCourseInstructor(user, course) {
  return course.instructorIds.some((instructorId) => instructorId.equals(user._id));
}

// true if the user is enrolled in the course as a student
async function isEnrolled(user, course) {
  return Boolean(await Enrollment.exists({ studentId: user._id, courseId: course._id }));
}

// security 7.2.2: ownership check, is this course one of the user's own? (OWASP A01)
// admins get every course, instructors only the courses they teach, students only the courses theyre enrolled in
// the role and the links come from our database, never from the browser
async function canSeeCourse(user, course) {
  if (user.role === 'admin') {
    return true;
  }
  if (user.role === 'instructor') {
    return isCourseInstructor(user, course);
  }
  return isEnrolled(user, course);
}

// security 7.2.2: middleware, the course in the address (/courses/:courseId/...) has to be the user's own (OWASP A01)
// runs after requireSignIn and requireRole. after this req.course is the course
// with requireRole('instructor') before it, this means "an instructor of this exact course"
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

// security 7.2.2: middleware, the assignment in the address has to belong to the course checked above (OWASP A01)
// runs after requireOwnCourse. without courseId in the search someone could put their own course
// in the address and then another course's assignment id after it. after this req.assignment is the assignment
async function requireCourseAssignment(req, res, next) {
  const assignment = await Assignment.findOne({ _id: req.params.assignmentId, courseId: req.course._id });
  if (!assignment) {
    return res.status(404).json({ error: 'Not found' });
  }
  req.assignment = assignment;
  next();
}

module.exports = { isCourseInstructor, isEnrolled, canSeeCourse, requireOwnCourse, requireCourseAssignment };
