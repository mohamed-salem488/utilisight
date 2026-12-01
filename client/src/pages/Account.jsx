import React, { useState } from 'react';
export default function Account({ email, onGone }) {
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState('');
  async function del() {
    setErr('');
    const r = await fetch('/api/account', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
    const j = await r.json();
    if (!r.ok) return setErr(j.error || 'Could not delete.');
    onGone();
  }
  return (
    <>
      <h1>Account and privacy</h1>
      <p className="lead">Signed in as {email}.</p>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>What is stored</h2>
        <p className="muted">Your email, a salted password hash (never the password), and the statements you saved. Nobody else signed in can see your companies. Uploaded files are deleted right after they are read.</p>
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0, color: 'var(--bad)' }}>Delete my data</h2>
        <p className="muted">Permanently deletes your account and every company saved under it. This cannot be undone.</p>
        {!confirm ? <button className="secondary" onClick={() => setConfirm(true)}>Delete my account and data</button> : (
          <div className="row">
            <input type="password" placeholder="Confirm with your password" value={pw} onChange={e => setPw(e.target.value)} />
            <button className="danger" onClick={del}>Yes, delete everything</button>
            <button className="secondary" onClick={() => { setConfirm(false); setPw(''); }}>Cancel</button>
          </div>)}
        {err && <div className="error" role="alert">{err}</div>}
      </div>
    </>
  );
}
