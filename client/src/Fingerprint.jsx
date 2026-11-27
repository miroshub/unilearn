// shows the file fingerprint so anyone can check it is the exact file that was uploaded
function Fingerprint({ sha256 }) {
  if (!sha256) {
    return null;
  }
  return (
    <details className="small text-muted">
      <summary>SHA-256 <code>{sha256.slice(0, 12)}…</code></summary>
      <code className="user-select-all text-break">{sha256}</code>
    </details>
  );
}

export default Fingerprint;
