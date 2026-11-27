// adds a person to unilearn and sends them a clerk invite email
// used to make the first admin. after that admins invite people from the website
// usage: npm run add-user --prefix server -- <admin|instructor|student> <email> "<Full Name>"
const mongoose = require('mongoose');
const { clerkClient } = require('@clerk/express');
const { connectToDatabase } = require('../db');
const { User } = require('../models');

// read the command line words, save the user, then make the clerk invite
async function addUser() {
  const [role, email, ...nameWords] = process.argv.slice(2);
  const name = nameWords.join(' ');
  if (!['admin', 'instructor', 'student'].includes(role) || !email || !name) {
    console.log('Usage: npm run add-user --prefix server -- <admin|instructor|student> <email> "<Full Name>"');
    process.exit(1);
  }

  await connectToDatabase();
  const user = await User.create({ email, name, role });

  try {
    // security 7.5.4: no public sign up, people only join through an invite (OWASP A07)
    const invitation = await clerkClient.invitations.createInvitation({
      emailAddress: user.email,
      redirectUrl: process.env.APP_URL || 'http://localhost:5173',
    });
    console.log(`Added ${role} ${user.email}. Clerk has emailed them an invitation.`);
    console.log(`Invitation link (same as in the email): ${invitation.url}`);
  } catch (err) {
    // if clerk refused, dont leave a half made user behind
    await user.deleteOne();
    throw err;
  }

  await mongoose.disconnect();
}

addUser().catch((err) => {
  console.error('Could not add user:', err.errors?.[0]?.longMessage || err.message);
  process.exit(1);
});
