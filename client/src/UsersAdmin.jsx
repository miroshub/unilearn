import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { callApi } from './api.js';

const EMPTY_FORM = { name: '', email: '', role: 'student', studentNumber: '' };

// admin page to invite users and manage their role and status
function UsersAdmin({ me }) {
  const { getToken } = useAuth();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [message, setMessage] = useState(null);
  // the user being edited right now
  const [editing, setEditing] = useState(null);

  // load the user list
  const loadUsers = useCallback(async () => {
    setUsers(await callApi(getToken, '/api/users'));
  }, [getToken]);

  useEffect(() => {
    loadUsers().catch((err) => setMessage({ type: 'danger', text: err.message }));
  }, [loadUsers]);

  // run an admin action and reload the list
  async function runAction(action, successText) {
    setMessage(null);
    try {
      await action();
      setMessage({ type: 'success', text: successText });
      await loadUsers();
      return true;
    } catch (err) {
      setMessage({ type: 'danger', text: err.message });
      return false;
    }
  }

  // send the invite
  async function inviteUser(event) {
    event.preventDefault();
    const body = { name: form.name, email: form.email, role: form.role };
    if (form.role === 'student' && form.studentNumber) {
      body.studentNumber = form.studentNumber;
    }
    const worked = await runAction(() => callApi(getToken, '/api/users', 'POST', body), `Invitation sent to ${form.email}.`);
    if (worked) {
      setForm(EMPTY_FORM);
    }
  }

  // change a user role
  function changeRole(user, role) {
    runAction(() => callApi(getToken, `/api/users/${user.id}/role`, 'PATCH', { role }), `${user.name} is now ${role}.`);
  }

  // disable or enable an account
  function changeStatus(user, status) {
    runAction(() => callApi(getToken, `/api/users/${user.id}/status`, 'PATCH', { status }), `${user.name} is now ${status}.`);
  }

  // update the form while the admin types
  function updateForm(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  // save the fixed name and email
  async function saveCorrection(event) {
    event.preventDefault();
    const worked = await runAction(
      () => callApi(getToken, `/api/users/${editing.id}/details`, 'PATCH', { name: editing.name, email: editing.email }),
      `Details of ${editing.name} corrected.`);
    if (worked) {
      setEditing(null);
    }
  }

  // anonymise a disabled account after a warning
  function anonymise(user) {
    const sure = window.confirm(`Anonymise ${user.name}?\n\nTheir name, email, sign-in account and PDFs are removed for good. `
      + 'Grades are kept under an anonymous ID. This cannot be undone.');
    if (sure) {
      runAction(() => callApi(getToken, `/api/users/${user.id}/anonymise`, 'POST'), 'Account anonymised.');
    }
  }

  return (
    <div>
      {message && <div className={`alert alert-${message.type}`}>{message.text}</div>}

      <h2 className="h5">Invite a user</h2>
      <form className="row g-2 mb-4" onSubmit={inviteUser}>
        <div className="col-md-3">
          <input className="form-control" name="name" placeholder="Full name" value={form.name} onChange={updateForm} required maxLength={100} />
        </div>
        <div className="col-md-3">
          <input className="form-control" name="email" type="email" placeholder="University email" value={form.email} onChange={updateForm} required maxLength={254} />
        </div>
        <div className="col-md-2">
          <select className="form-select" name="role" value={form.role} onChange={updateForm}>
            <option value="student">Student</option>
            <option value="instructor">Instructor</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <div className="col-md-2">
          {form.role === 'student' && (
            <input className="form-control" name="studentNumber" placeholder="Student number" value={form.studentNumber} onChange={updateForm} maxLength={20} />
          )}
        </div>
        <div className="col-md-2">
          <button className="btn btn-primary w-100" type="submit">Send invitation</button>
        </div>
      </form>

      <h2 className="h5">All users</h2>
      <table className="table table-sm align-middle">
        <thead>
          <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Signed up</th><th></th></tr>
        </thead>
        <tbody>
          {/* react shows names and emails as plain text so scripts cannot run */}
          {users.map((user) => editing?.id === user.id ? (
            <tr key={user.id}>
              <td>
                <input className="form-control form-control-sm" value={editing.name} required maxLength={100}
                  onChange={(event) => setEditing({ ...editing, name: event.target.value })} form="correct-form" />
              </td>
              <td>
                <input className="form-control form-control-sm" type="email" value={editing.email} required maxLength={254}
                  onChange={(event) => setEditing({ ...editing, email: event.target.value })} form="correct-form" />
              </td>
              <td colSpan="4">
                <form id="correct-form" onSubmit={saveCorrection} className="d-inline">
                  <button className="btn btn-sm btn-primary me-1" type="submit">Save</button>
                </form>
                <button className="btn btn-sm btn-outline-secondary" onClick={() => setEditing(null)}>Cancel</button>
              </td>
            </tr>
          ) : (
            <tr key={user.id} className={user.status === 'disabled' ? 'text-muted' : ''}>
              <td>{user.name}{user.studentNumber && <small className="text-muted"> ({user.studentNumber})</small>}</td>
              <td>{user.email}</td>
              <td>
                {/* no controls on your own row and the server refuses these changes anyway */}
                {user.id === me.id || user.anonymised ? user.role : (
                  <select className="form-select form-select-sm" value={user.role} onChange={(event) => changeRole(user, event.target.value)}>
                    <option value="student">student</option>
                    <option value="instructor">instructor</option>
                    <option value="admin">admin</option>
                  </select>
                )}
              </td>
              <td>{user.anonymised ? 'anonymised' : user.status}</td>
              <td>{user.hasSignedUp ? 'yes' : user.anonymised ? '—' : 'invited'}</td>
              <td className="text-nowrap">
                {user.id !== me.id && !user.anonymised && (
                  <>
                    {user.status === 'active'
                      ? <button className="btn btn-sm btn-outline-danger me-1" onClick={() => changeStatus(user, 'disabled')}>Disable</button>
                      : <button className="btn btn-sm btn-outline-success me-1" onClick={() => changeStatus(user, 'active')}>Enable</button>}
                    <button className="btn btn-sm btn-outline-secondary me-1"
                      onClick={() => setEditing({ id: user.id, name: user.name, email: user.email })}>Correct</button>
                    {/* anonymise is only offered for disabled accounts */}
                    {user.status === 'disabled' && (
                      <button className="btn btn-sm btn-danger" onClick={() => anonymise(user)}>Anonymise</button>
                    )}
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default UsersAdmin;
