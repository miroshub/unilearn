// admin user management
const express = require('express');
const { clerkClient } = require('@clerk/express');
const { User, Submission, Enrollment, Course, ExamAttempt } = require('../models');
const { requireSignIn, requireRole } = require('../middleware/auth');
const { allowFields } = require('../middleware/validate');
const { writeAuditLog } = require('../audit');
const { logInfo, logWarning } = require('../logger');

const router = express.Router();

// every route needs a signed in admin
router.use(requireSignIn, requireRole('admin'));

// email domains that can be invited and none if the setting is missing
const allowedEmailDomains = (process.env.ALLOWED_EMAIL_DOMAIN || '')
  .split(',')
  .map((domain) => domain.trim().toLowerCase())
  .filter((domain) => domain !== '');

// true if the email is on an allowed domain
function isAllowedEmail(email) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    return false;
  }
  const domain = email.split('@')[1].toLowerCase();
  return allowedEmailDomains.includes(domain);
}

// only the fields the admin page shows
function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    studentNumber: user.studentNumber,
    hasSignedUp: Boolean(user.clerkId),
    anonymised: Boolean(user.anonymisedAt),
    createdAt: user.createdAt,
  };
}

// send a clerk invite email
async function sendInvitation(email) {
  // people can only join through an invite
  await clerkClient.invitations.createInvitation({
    emailAddress: email,
    redirectUrl: process.env.APP_URL || 'http://localhost:5173',
  });
}

// find the user and refuse changes to your own account
async function findOtherUser(req, res) {
  // so the last admin cannot lock everyone out
  if (req.params.id === req.user.id) {
    res.status(400).json({ error: 'You cannot change your own account.' });
    return null;
  }
  const user = await User.findById(req.params.id);
  if (!user) {
    res.status(404).json({ error: 'Not found' });
    return null;
  }
  // an anonymised account can never change again
  if (user.anonymisedAt) {
    res.status(400).json({ error: 'This account is anonymised and cannot be changed.' });
    return null;
  }
  return user;
}

// list all users
router.get('/', async (req, res) => {
  const users = await User.find().sort({ createdAt: -1 });
  res.json(users.map(toPublicUser));
});

// add a user and send an invite
router.post('/', allowFields('name', 'email', 'role', 'studentNumber'), async (req, res) => {
  const { name, role, studentNumber } = req.body;
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

  // invites only go to university emails
  if (!isAllowedEmail(email)) {
    logWarning('Invitation refused: email domain not allowed', { actorId: req.user.id, email });
    return res.status(400).json({ error: 'Only university email addresses can be invited.' });
  }
  if (await User.exists({ email })) {
    return res.status(409).json({ error: 'A user with this email already exists.' });
  }

  // the model checks the name role and lengths
  const user = await User.create({
    name,
    email,
    role,
    studentNumber: role === 'student' ? studentNumber : undefined,
  });

  try {
    await sendInvitation(user.email);
  } catch (err) {
    // if clerk failed remove the half made user
    await user.deleteOne();
    throw err;
  }

  await writeAuditLog(req.user, 'account.create', `users/${user.id}`, null, { email: user.email, role: user.role });
  logInfo('User invited', { actorId: req.user.id, userId: user.id, role: user.role });
  res.status(201).json(toPublicUser(user));
});

// change a role
router.patch('/:id/role', allowFields('role'), async (req, res) => {
  const user = await findOtherUser(req, res);
  if (!user) {
    return;
  }
  const oldRole = user.role;
  if (req.body.role === oldRole) {
    return res.json(toPublicUser(user));
  }
  // a student still in courses must be removed from them first
  if (oldRole === 'student' && await Enrollment.exists({ studentId: user._id })) {
    return res.status(409).json({ error: 'Remove this student from their courses first.' });
  }
  // an instructor still teaching must be removed from their courses first
  if (oldRole === 'instructor' && await Course.exists({ instructorIds: user._id })) {
    return res.status(409).json({ error: 'Remove this instructor from their courses first.' });
  }
  user.role = req.body.role;
  // only the three roles are accepted
  await user.save();

  // role changes go in the audit log
  await writeAuditLog(req.user, 'role.change', `users/${user.id}`, { role: oldRole }, { role: user.role });
  res.json(toPublicUser(user));
});

// disable or enable an account
router.patch('/:id/status', allowFields('status'), async (req, res) => {
  const user = await findOtherUser(req, res);
  if (!user) {
    return;
  }
  const oldStatus = user.status;
  if (req.body.status === oldStatus) {
    return res.json(toPublicUser(user));
  }
  user.status = req.body.status;
  // only active or disabled are accepted
  await user.save();
  await writeAuditLog(req.user, `account.${user.status === 'active' ? 'enable' : 'disable'}`,
    `users/${user.id}`, { status: oldStatus }, { status: user.status });

  // disabled users are also banned in clerk so their sessions end straight away
  if (user.clerkId) {
    if (user.status === 'disabled') {
      await clerkClient.users.banUser(user.clerkId);
    } else {
      await clerkClient.users.unbanUser(user.clerkId);
    }
  }
  res.json(toPublicUser(user));
});

// fix a wrong name or email
router.patch('/:id/details', allowFields('name', 'email'), async (req, res) => {
  const user = await findOtherUser(req, res);
  if (!user) {
    return;
  }
  const before = { name: user.name, email: user.email };
  if (req.body.name !== undefined) {
    user.name = req.body.name;
  }
  if (req.body.email !== undefined) {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    // the new email must still be a university email
    if (!isAllowedEmail(email)) {
      return res.status(400).json({ error: 'Only university email addresses can be used.' });
    }
    if (email !== user.email && await User.exists({ email })) {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }
    user.email = email;
  }
  const after = { name: user.name, email: user.email };
  if (after.name === before.name && after.email === before.email) {
    return res.json(toPublicUser(user));
  }
  // the model checks the name
  await user.save();

  // not signed up yet so send the invite to the fixed email
  if (!user.clerkId && after.email !== before.email) {
    try {
      await sendInvitation(user.email);
    } catch (err) {
      // if clerk failed put the old email back
      user.email = before.email;
      await user.save();
      throw err;
    }
  }

  // corrections go in the audit log
  await writeAuditLog(req.user, 'account.correct', `users/${user.id}`, before, after);
  res.json(toPublicUser(user));
});

// anonymise a disabled account but keep grades for university records
router.post('/:id/anonymise', async (req, res) => {
  const user = await findOtherUser(req, res);
  if (!user) {
    return;
  }
  if (user.status !== 'disabled') {
    return res.status(400).json({ error: 'Disable the account first, then anonymise it.' });
  }

  // delete the clerk account
  if (user.clerkId) {
    try {
      await clerkClient.users.deleteUser(user.clerkId);
    } catch (err) {
      if (err.status !== 404) {
        throw err;
      }
    }
  }
  // delete their submissions
  const { deletedCount } = await Submission.deleteMany({ studentId: user._id });
  // delete their exam answers
  const attemptsRemoved = (await ExamAttempt.deleteMany({ studentId: user._id })).deletedCount;
  // replace every personal detail
  user.name = 'Anonymised user';
  user.email = `anonymised-${user.id}@anonymised.invalid`;
  user.studentNumber = undefined;
  user.clerkId = undefined;
  user.anonymisedAt = new Date();
  await user.save();

  // logged without the old name or email
  await writeAuditLog(req.user, 'account.anonymise', `users/${user.id}`,
    { status: 'disabled' }, { anonymised: true, submissionsRemoved: deletedCount, examAttemptsRemoved: attemptsRemoved });
  logInfo('Account anonymised', { actorId: req.user.id, userId: user.id });
  res.json(toPublicUser(user));
});

module.exports = router;
