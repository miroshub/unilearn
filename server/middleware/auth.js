// sign in checks
const { clerkMiddleware, clerkClient, getAuth } = require('@clerk/express');
const { User } = require('../models');
const { allowedOrigins } = require('./security');
const { logInfo, logWarning } = require('../logger');

// clerk checks the session token and only accepts tokens made for our site
const readClerkSession = clerkMiddleware({ authorizedParties: allowedOrigins });

// refuse the request and log it
function refuse(req, res, status, code, message) {
  logWarning('Access refused', { ip: req.ip, path: req.baseUrl + req.path, code });
  return res.status(status).json({ error: message, code });
}

// true if the user set up an authenticator and used it in this sign in
function hasSecondFactor(auth) {
  // an email code on a new device is not enough so the account must have two step verification turned on
  const isMfaOn = String(auth.sessionClaims?.isMfa) === 'true';
  const usedSecondFactor = Array.isArray(auth.factorVerificationAge) && auth.factorVerificationAge[1] !== -1;
  return isMfaOn && usedSecondFactor;
}

// on first sign in link the invited user by their verified email
async function linkInvitedUser(clerkId) {
  const clerkUser = await clerkClient.users.getUser(clerkId);
  const primaryEmail = clerkUser.primaryEmailAddress;
  // only trust a verified email
  if (!primaryEmail || primaryEmail.verification?.status !== 'verified') {
    return null;
  }
  const user = await User.findOne({ email: primaryEmail.emailAddress.toLowerCase(), clerkId: { $exists: false } });
  if (!user) {
    return null;
  }
  user.clerkId = clerkId;
  await user.save();
  logInfo('Invited user linked to Clerk account', { userId: user.id });
  return user;
}

// every api route needs a signed in user
async function requireSignIn(req, res, next) {
  const auth = getAuth(req);
  if (!auth.isAuthenticated) {
    // the clerk reason only goes to our log
    logWarning('Clerk did not accept the session', {
      reason: res.getHeader('x-clerk-auth-reason'),
      message: res.getHeader('x-clerk-auth-message'),
    });
    return refuse(req, res, 401, 'NOT_SIGNED_IN', 'Please sign in');
  }

  // roles come from our database and not the browser
  let user = await User.findOne({ clerkId: auth.userId });
  if (!user) {
    user = await linkInvitedUser(auth.userId);
  }
  // only invited people have an account
  if (!user) {
    return refuse(req, res, 403, 'NO_ACCOUNT', 'You do not have a UniLearn account. Ask an administrator for an invitation.');
  }

  // disabled accounts are refused even with a valid session
  if (user.status !== 'active') {
    return refuse(req, res, 403, 'ACCOUNT_DISABLED', 'This account is disabled.');
  }

  // admins and instructors must have two step verification so a stolen password is not enough
  if (user.role !== 'student' && !hasSecondFactor(auth)) {
    return refuse(req, res, 403, 'MFA_REQUIRED', 'Staff accounts must turn on two-step verification.');
  }

  req.user = user;
  next();
}

// only the listed roles can use this route
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!allowedRoles.includes(req.user.role)) {
      return refuse(req, res, 403, 'WRONG_ROLE', 'You are not allowed to do this.');
    }
    next();
  };
}

module.exports = { readClerkSession, requireSignIn, requireRole, refuse, hasSecondFactor };
