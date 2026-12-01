import React, { useState } from 'react';
export default function Login({ onAuthed }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await fetch('/api/auth/' + (mode === 'login' ? 'login' : 'signup'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const j = await r.json();
      if (!r.ok) setErr(j.error || 'Something went wrong.'); else onAuthed(j.email);
    } catch (x) { setErr('Could not reach the server.'); }
    setBusy(false);
  }
  return (
    <div className="panel auth">
      <h1 style={{ marginTop: 0 }} key={mode}>{mode === 'login' ? 'Sign in' : 'Create your account'}</h1>
      <p className="lead">Your financial data is private to your account.</p>
      <form onSubmit={submit}>
        <p><label className="muted">Email<br /><input type="text" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" style={{ width: '100%' }} /></label></p>
        <p><label className="muted">Password {mode === 'signup' && '(8+ characters)'}<br /><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} style={{ width: '100%' }} /></label></p>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="row"><button disabled={busy}>{busy && <span className="spinner" />}{mode === 'login' ? 'Sign in' : 'Create account'}</button>
          <a href="#" onClick={e => { e.preventDefault(); setMode(mode === 'login' ? 'signup' : 'login'); setErr(''); }}>{mode === 'login' ? 'New here? Create an account' : 'Have an account? Sign in'}</a></div>
      </form>
    </div>
  );
}
