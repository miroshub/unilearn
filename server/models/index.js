// all the models in one place
const User = require('./User');
const Course = require('./Course');
const Enrollment = require('./Enrollment');
const Assignment = require('./Assignment');
const Submission = require('./Submission');
const Grade = require('./Grade');
const AuditLog = require('./AuditLog');
const Material = require('./Material');
const ExamAttempt = require('./ExamAttempt');

module.exports = { User, Course, Enrollment, Assignment, Submission, Grade, AuditLog, Material, ExamAttempt };
