import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { callApi, downloadFile } from './api.js';
import Fingerprint from './Fingerprint.jsx';

// grade book for one assignment where instructors give scores and admins only read
function GradeBook({ courseId, assignment, me }) {
  const { getToken } = useAuth();
  const [rows, setRows] = useState(null);
  const [message, setMessage] = useState(null);
  const address = `/api/courses/${courseId}/assignments/${assignment.id}/grades`;
  const canGrade = me.role === 'instructor';
  // the instructor sees the server marks of an online exam
  const showExamMarks = canGrade && Boolean(assignment.durationMinutes);

  // load the grade book
  const loadRows = useCallback(async () => {
    setRows(await callApi(getToken, address));
  }, [getToken, address]);

  useEffect(() => {
    loadRows().catch((err) => setMessage({ type: 'danger', text: err.message }));
  }, [loadRows]);

  // save a score and reload
  async function saveScore(event, row) {
    event.preventDefault();
    const score = Number(new FormData(event.target).get('score'));
    setMessage(null);
    try {
      await callApi(getToken, `${address}/${row.studentId}`, 'PUT', { score });
      setMessage({ type: 'success', text: `Saved ${score} for ${row.studentName}.` });
      await loadRows();
    } catch (err) {
      setMessage({ type: 'danger', text: err.message });
    }
  }

  // download a student PDF
  function download(row) {
    const submissionsAddress = `/api/courses/${courseId}/assignments/${assignment.id}/submissions`;
    downloadFile(getToken, `${submissionsAddress}/${row.submissionId}/file`, `${assignment.title} - ${row.studentName}.pdf`)
      .catch((err) => setMessage({ type: 'danger', text: err.message }));
  }

  if (!rows) {
    return message ? <div className="text-danger small">{message.text}</div> : <div className="small">Loading…</div>;
  }

  return (
    <div>
      {message && <div className={`alert alert-${message.type} py-1 small`}>{message.text}</div>}
      {/* admins get a read only table and the server refuses their changes anyway */}
      {!canGrade && <div className="text-muted small mb-1">Read only: grades are given by the course's instructor.</div>}
      {rows.length === 0 ? <div className="text-muted small">No students enrolled.</div> : (
        <table className="table table-sm mb-0">
          <thead>
            <tr>
              <th>Student</th>
              {assignment.type === 'assignment' && <th>Submitted</th>}
              {showExamMarks && <th>Online exam</th>}
              <th>Score (out of {assignment.maxScore})</th>
            </tr>
          </thead>
          <tbody>
            {/* react shows names as plain text so scripts cannot run */}
            {rows.map((row) => (
              <tr key={row.studentId}>
                <td>
                  {row.studentName}
                  {row.studentNumber && <small className="text-muted"> ({row.studentNumber})</small>}
                </td>
                {assignment.type === 'assignment' && (
                  <td>
                    {row.submittedAt ? <small>{new Date(row.submittedAt).toLocaleString()}</small> : <small className="text-muted">Not submitted</small>}
                    {row.submissionId && (
                      <>
                        <button className="btn btn-sm btn-link py-0" onClick={() => download(row)}>Download</button>
                        <Fingerprint sha256={row.fileSha256} />
                      </>
                    )}
                  </td>
                )}
                {showExamMarks && (
                  <td>
                    <small>{row.examStatus ?? 'not started'}</small>
                    {row.autoScore !== null && row.autoScore !== undefined && <small className="d-block">Auto mark {row.autoScore}</small>}
                  </td>
                )}
                <td>
                  {canGrade && (assignment.type === 'exam' || row.submittedAt) ? (
                    <form className="d-flex gap-1" onSubmit={(event) => saveScore(event, row)}>
                      <input className="form-control form-control-sm" style={{ width: '6rem' }} name="score" type="number"
                        min={0} max={assignment.maxScore} step="any" defaultValue={row.score ?? row.autoScore ?? ''} required />
                      <button className="btn btn-sm btn-outline-primary" type="submit">Save</button>
                    </form>
                  ) : (
                    <span>{row.score ?? '—'}</span>
                  )}
                  {/* the server checks the signature on every grade */}
                  {row.signatureValid === true && <small className="text-success">✔ signed</small>}
                  {row.signatureValid === false && <small className="text-danger">⚠ signature invalid: changed outside UniLearn</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default GradeBook;
