import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
const _f = window.fetch.bind(window);
window.fetch = async (u, o) => { const r = await _f(u, o); if (r.status === 401 && !String(u).startsWith('/api/auth/')) location.reload(); return r; };
createRoot(document.getElementById('root')).render(<App />);
