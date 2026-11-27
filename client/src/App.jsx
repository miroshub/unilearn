import { Show, SignIn, SignUp, SignOutButton, useUser } from '@clerk/react';
import HomePage from './HomePage.jsx';
import { PrivacyNotice, SecurityTips, InfoLinks } from './InfoPages.jsx';

// true if the person opened an invite link
const cameFromInvitation = new URLSearchParams(window.location.search).has('__clerk_ticket');

// if someone is already signed in and opens an invite link sign them out so the sign up box shows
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

// shows the info pages or the sign in box or the home page
function App() {
  // the two public pages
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
          {/* the sign up box only shows for invited people */}
          {/* after sign up go to the home page */}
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
