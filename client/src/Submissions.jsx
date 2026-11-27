import { useState } from 'react';
import { useAuth } from '@clerk/react';
import { callApi, downloadFile, sha256Of, MAX_PDF_BYTES } from './api.js';
import Fingerprint from './Fingerprint.jsx';
import SignedReceipt from './SignedReceipt.jsx';

// student: their own work for one assignment, the status, upload or replace before the deadline, download and score
export function MyWork({ courseId, assignment, onChange }) {
  const { getToken } = useAuth();
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  // result of comparing the file fingerprint from the browser with the server receipt
  const [receiptCheck, setReceiptCheck] = useState(null);
  const address = `/api/courses/${courseId}/assignments/${assignment.id}/submissions`;
  const mine = assignment.mySubmission;
  // just for clarity, the server checks the deadline with its own clock (D21)
  const isClosed = new Date(assignment.dueAt) < new Date();

  // upload the chosen PDF (it replaces the old one) and then reload the assignment list
  async function upload(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setProblem('The file is larger than 10 MB.');
      return;
    }
    const formData = new FormData();
    formData.append('file', file);
    setProblem(null);
    setReceiptCheck(null);
    setBusy(true);
    try {
      const localSha256 = await sha256Of(file);
      const receipt = await callApi(getToken, `${address}/mine`, 'PUT', formData);
      // security 7.2.9: the SHA-256 from the server has to match the one this browser worked out (OWASP A08)
      setReceiptCheck(receipt.fileSha256 === localSha256 ? 'match' : 'mismatch');
      await onChange();
    } catch (err) {
      setProblem(err.message);
    }
    setBusy(false);
  }

  // download the student's own PDF
  function download() {
    downloadFile(getToken, `${address}/${mine.id}/file`, `${assignment.title}.pdf`).catch((err) => setProblem(err.message));
  }

  // the student's own score (the server only ever sends their own, 7.2.2) with its signature check (7.3.8)
  const myScore = assignment.myScore !== null && assignment.myScore !== undefined && (
    <div>
      <strong>Score: {assignment.myScore} / {assignment.maxScore}</strong>
      {assignment.myScoreSignatureValid
        ? <small className="text-success ms-1" title="UniLearn's digital signature on this grade is valid">✔ signed</small>
        : <small className="text-danger d-block">⚠ This grade doesn't match UniLearn's signature. Contact your instructor.</small>}
    </div>
  );

  if (assignment.type === 'exam') {
    return myScore || <small className="text-muted">No upload (score entered by instructor)</small>;
  }

  return (
    <div>
      {myScore}
      {mine
        ? <small className="text-success d-block">Submitted {new Date(mine.submittedAt).toLocaleString()}</small>
        : <small className="text-muted d-block">Not submitted</small>}
      {mine && <button className="btn btn-sm btn-link px-0" onClick={download}>Download my PDF</button>}
      {mine && <Fingerprint sha256={mine.fileSha256} />}
      {mine && <SignedReceipt receipt={mine.receipt} fileSha256={mine.fileSha256} />}
      {mine && !mine.receipt && <small className="text-muted d-block">No signed receipt: uploaded before receipts were signed.</small>}
      {receiptCheck === 'match' && <small className="text-success d-block">✔ The server received exactly your file (SHA-256 matches).</small>}
      {receiptCheck === 'mismatch' && <small className="text-danger d-block">The server's fingerprint differs from your file. Upload it again.</small>}
      {/* security 7.1.5: upload is hidden once its graded or past the deadline just for clarity, the server refuses anyway (OWASP A01) */}
      {assignment.graded && <small className="d-block">Graded — locked</small>}
      {!assignment.graded && isClosed && <small className="d-block">Deadline passed</small>}
      {!assignment.graded && !isClosed && (
        <label className={`btn btn-sm btn-outline-primary mt-1 ${busy ? 'disabled' : ''}`}>
          {busy ? 'Uploading…' : mine ? 'Replace PDF' : 'Upload PDF'}
          <input type="file" accept="application/pdf,.pdf" hidden onChange={upload} disabled={busy} />
        </label>
      )}
      {problem && <small className="text-danger d-block">{problem}</small>}
    </div>
  );
}
