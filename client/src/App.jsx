import { Show, SignIn, SignUp, SignOutButton, useUser } from '@clerk/react';
import HomePage from './HomePage.jsx';
import { PrivacyNotice, SecurityTips, InfoLinks } from './InfoPages.jsx';

// true if the person came here by clicking the link in their invite email
const cameFromInvitation = new URLSearchParams(window.location.search).has('__clerk_ticket');

// someone is already signed in (like the admin) and opened an invite link in the same browser
// signing out brings them back to the same link so the sign up box shows for the invite
function InvitationWhileSignedIn() {
  const { user } = useUser();
  return (
    <div className="alert alert-warning">
      <p>
        This is an invitation link, but you are signed in as{' '}
        <strong>{user?.primaryEmailAddress?.emailAddress}</strong>.
        Sign out to accept the invitation, or open the link in a private window.
      </p>
      <SignOutButton redirectUrl={window.location.href}>
        <button className="btn btn-warning">Sign out and accept the invitation</button>
      </SignOutButton>
    </div>
  );
}

// main page: the public info pages by address, otherwise the sign in box for visitors and the home page for signed in users
function App() {
  // the 2 public pages (express sends the react page for every address so these work as normal links)
  if (window.location.pathname === '/privacy') {
    return <div className="container py-5"><PrivacyNotice /></div>;
  }
  if (window.location.pathname === '/security-tips') {
    return <div className="container py-5"><SecurityTips /></div>;
  }

  return (
    <div className="container py-5">
      <Show when="signed-out">
        <h1 className="text-center mb-4">UniLearn</h1>
        <div className="d-flex justify-content-center">
          {/* there is no public sign up, the sign up box only shows for invited people (7.5.4) */}
          {/* after sign up go to "/" without the invite code so the new user lands on their home page */}
          {cameFromInvitation ? <SignUp routing="hash" forceRedirectUrl="/" /> : <SignIn routing="hash" />}
        </div>
        <InfoLinks />
      </Show>
      <Show when="signed-in">
        {cameFromInvitation ? <InvitationWhileSignedIn /> : <HomePage />}
      </Show>
    </div>
  );
}

export default App;
