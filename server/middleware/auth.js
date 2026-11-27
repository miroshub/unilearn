// sign in checks: who is calling, do they have a unilearn account and are they allowed to use it?
const { clerkMiddleware, clerkClient, getAuth } = require('@clerk/express');
const { User } = require('../models');
const { allowedOrigins } = require('./security');
const { logInfo, logWarning } = require('../logger');

// security 7.1.3: clerk handles the sessions (OWASP A07)
// reads the clerk session token sent with each request and checks its signature
// authorizedParties also rejects tokens that were made for any other website
const readClerkSession = clerkMiddleware({ authorizedParties: allowedOrigins });

// send back a refusal and log it so denied access shows up in the render logs (7.6.2)
function refuse(req, res, status, code, message) {
  logWarning('Access refused', { ip: req.ip, path: req.baseUrl + req.path, code });
  return res.status(status).json({ error: message, code });
}

// true if the user has a second factor (authenticator app) set up in clerk
// clerk puts this in the session token, factorVerificationAge[1] is -1 when there isnt one
function hasSecondFactor(auth) {
  return Array.isArray(auth.factorVerificationAge) && auth.factorVerificationAge[1] !== -1;
}

// first sign in after an invite: find the invited user by their verified email and save their clerk id
async function linkInvitedUser(clerkId) {
  const clerkUser = await clerkClient.users.getUser(clerkId);
  const primaryEmail = clerkUser.primaryEmailAddress;
  // only trust an email that clerk has verified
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

// security 7.2.1: sign in check on every api route (OWASP A07)
// runs before any route that needs a user. after this req.user is the unilearn user
async function requireSignIn(req, res, next) {
  const auth = getAuth(req);
  if (!auth.isAuthenticated) {
    // the reason clerk gives (like "token-expired") only goes to our log, never to the user
    logWarning('Clerk did not accept the session', {
      reason: res.getHeader('x-clerk-auth-reason'),
      message: res.getHeader('x-clerk-auth-message'),
    });
    return refuse(req, res, 401, 'NOT_SIGNED_IN', 'Please sign in');
  }

  // find this person in our users collection (roles are kept here, not in the browser)
  let user = await User.findOne({ clerkId: auth.userId });
  if (!user) {
    user = await linkInvitedUser(auth.userId);
  }
  // security 7.5.4: no public sign up, only invited people have a unilearn account (OWASP A07)
  if (!user) {
    return refuse(req, res, 403, 'NO_ACCOUNT', 'You do not have a UniLearn account. Ask an administrator for an invitation.');
  }

  // security 7.5.5: disabled accounts get refused even if their clerk session is valid (OWASP A01)
  if (user.status !== 'active') {
    return refuse(req, res, 403, 'ACCOUNT_DISABLED', 'This account is disabled.');
  }

  // security 7.5.1: MFA is required for admins and instructors (OWASP A07)
  // staff can change grades and accounts so a stolen password on its own shouldnt be enough
  if (user.role !== 'student' && !hasSecondFactor(auth)) {
    return refuse(req, res, 403, 'MFA_REQUIRED', 'Staff accounts must turn on two-step verification.');
  }

  req.user = user;
  next();
}

// security 7.2.2: role check, only the roles listed can use this route (OWASP A01)
// runs after requireSignIn. the role comes from our database, never from the browser
// example: router.get('/', requireSignIn, requireRole('admin'), listUsers)
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!allowedRoles.includes(req.user.role)) {
      return refuse(req, res, 403, 'WRONG_ROLE', 'You are not allowed to do this.');
    }
    next();
  };
}

module.exports = { readClerkSession, requireSignIn, requireRole, refuse };
