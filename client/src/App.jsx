import React, { useState, useEffect } from 'react';
import Home from './pages/Home.jsx';
import Import from './pages/Import.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Login from './pages/Login.jsx';
import Account from './pages/Account.jsx';

function useRoute() {
  const get = () => {
    const h = location.hash.replace(/^#\/?/, '');
    const [page, query] = h.split('?');
    return { page: page || 'home', params: new URLSearchParams(query || '') };
  };
  const [route, setRoute] = useState(get());
  useEffect(() => {
    const f = () => setRoute(get());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return route;
}

export default function App() {
  const { page, params } = useRoute();
  const [email, setEmail] = useState(undefined); // undefined = checking, null = signed out
  useEffect(() => { fetch('/api/auth/me').then(r => r.ok ? r.json() : null).then(j => setEmail(j ? j.email : null)).catch(() => setEmail(null)); }, []);
  const logout = async () => { await fetch('/api/auth/logout', { method: 'POST' }); setEmail(null); location.hash = '#/home'; };
  if (email === undefined) return <p className="lead" style={{ padding: 30 }}>Loading...</p>;
  if (email === null) return <><header className="site"><div className="logo"><b>Utili<span>sight</span></b></div></header><main><Login onAuthed={setEmail} /></main></>;
  const link = (p, label) => <a href={'#/' + p} className={page === p ? 'active' : ''}>{label}</a>;
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="site">
        <div className="logo"><b>Utili<span>sight</span></b></div>
        <nav aria-label="Main">{link('home', 'Home')}{link('import', 'Import data')}{link('dashboard', 'Dashboard')}{link('account', 'Account')}<a href="#" onClick={e => { e.preventDefault(); logout(); }}>Sign out</a></nav>
      </header>
      <main id="main">
        <div className="page" key={page + (params.get('slug') || '')}>
        {page === 'account' ? <Account email={email} onGone={() => { setEmail(null); location.hash = '#/home'; }} /> : page === 'import' ? <Import /> : page === 'dashboard' ? <Dashboard slug={params.get('slug')} /> : <Home />}
        </div>
      </main>
    </>
  );
}
