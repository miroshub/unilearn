import { useEffect, useState } from 'react';
import { useAuth, UserButton, UserProfile, SignOutButton } from '@clerk/react';
import { callApi, downloadMyData } from './api.js';
import { InfoLinks } from './InfoPages.jsx';
import AdminPage from './AdminPage.jsx';
import MyCourses from './MyCourses.jsx';

// home page that shows the user role or why they are blocked
function HomePage() {
  const { getToken } = useAuth();
  const [me, setMe] = useState(null);
  const [problem, setProblem] = useState(null);
  const [dataProblem, setDataProblem] = useState(null);

  // ask the server who the user is
  useEffect(() => {
    // a refusal keeps the server message
    callApi(getToken, '/api/me')
      .then(setMe)
      .catch((err) => setProblem({ error: err.message, code: err.code }));
  }, [getToken]);

  // save all the user data as a file
  function saveMyData() {
    setDataProblem(null);
    downloadMyData(getToken).catch((err) => setDataProblem(err.message));
  }

  // staff without two step verification are told to turn it on
  if (problem?.code === 'MFA_REQUIRED') {
    return (
      <div>
        <div className="alert alert-warning">
          <strong>Two-step verification required.</strong> Admin and instructor accounts must use an
          authenticator app. Below, go to <em>Security</em> → add two-step verification, then sign out
          and sign in again.
        </div>
        <UserProfile routing="hash" />
        <div className="mt-3"><SignOutButton><button className="btn btn-outline-secondary">Sign out</button></SignOutButton></div>
      </div>
    );
  }

  // any other refusal
  if (problem) {
    return (
      <div>
        <div className="alert alert-danger">{problem.error}</div>
        <SignOutButton><button className="btn btn-outline-secondary">Sign out</button></SignOutButton>
      </div>
    );
  }

  if (!me) {
    return <p>Loading…</p>;
  }

  // react shows names as plain text so scripts cannot run
  return (
    <div>
      <div className="d-flex justify-content-between align-items-center mb-4">
        <span className="fs-4 fw-bold">UniLearn</span>
        <UserButton />
      </div>
      <h1 className="h3">Hello, {me.role}</h1>
      <p className="text-muted">Signed in as {me.name}</p>
      {/* each role sees its own dashboard and the server checks the role anyway */}
      {me.role === 'admin' ? <AdminPage me={me} /> : <MyCourses me={me} />}
      <hr className="mt-5" />
      <div className="text-center">
        <button className="btn btn-sm btn-outline-secondary" onClick={saveMyData}>Download my data</button>
        {dataProblem && <small className="text-danger d-block">{dataProblem}</small>}
      </div>
      <InfoLinks />
    </div>
  );
}

export default HomePage;
