import React, { useState, useEffect } from 'react';

const LINES = [
  ['revenue','Revenue (Sales)'],['cogs','Cost of Goods Sold'],['opex','Operating Expenses'],['ebit','Operating Income (EBIT)'],['interest','Interest Expense'],['netIncome','Net Income'],
  ['cash','Cash & Equivalents'],['receivables','Accounts Receivable'],['inventory','Inventory'],['currentAssets','Total Current Assets'],['totalAssets','Total Assets'],
  ['payables','Accounts Payable'],['currentLiabilities','Total Current Liabilities'],['totalLiabilities','Total Liabilities'],['equity','Total Equity']
];

export default function Import() {
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState('');
  const [msg, setMsg] = useState(null); // {text, err}
  const [parsed, setParsed] = useState(null);
  const [values, setValues] = useState({});
  const [name, setName] = useState('Demo Trading Co.');

  const load = (j, text) => {
    const v = {};
    const yrs = j.years.length ? j.years : ['2024', '2025'];
    LINES.forEach(([k]) => yrs.forEach(y => { const x = j.data[k] && j.data[k][y]; v[k + '|' + y] = x === undefined ? '' : String(x); }));
    setParsed({ ...j, years: yrs });
    setValues(v);
    setMsg({ text });
  };

  useEffect(() => {
    if (location.search.includes('demo') || location.hash.includes('demo')) {
      fetch('/api/demo-parse').then(r => r.json()).then(j => load(j, 'Demo data loaded. Review below.'));
    }
  }, []);

  async function upload() {
    if (!file) return setMsg({ text: 'Choose a file first.', err: true });
    setMsg({ text: 'Reading ' + file.name + '...' });
    const fd = new FormData(); fd.append('file', file);
    const r = await fetch('/api/parse-upload', { method: 'POST', body: fd });
    const j = await r.json();
    if (!r.ok) return setMsg({ text: j.error || 'Could not parse the file.', err: true });
    load(j, 'Read ' + j.source + (j.kind === 'pdf' ? (j.ocr ? ' (scanned PDF, OCR used: check numbers carefully)' : ' (text PDF)') : '') + '. Review below.');
  }

  async function importSheet() {
    if (!url.trim()) return setMsg({ text: 'Paste a Google Sheets link first.', err: true });
    setMsg({ text: 'Importing sheet...' });
    const r = await fetch('/api/import-sheet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: url.trim() }) });
    const j = await r.json();
    if (!r.ok) return setMsg({ text: j.error || 'Import failed.', err: true });
    load(j, 'Sheet imported. Review below.');
  }

  async function save() {
    const data = {};
    Object.entries(values).forEach(([key, val]) => {
      const n = parseFloat(String(val).replace(/,/g, ''));
      if (isNaN(n)) return;
      const [k, y] = key.split('|');
      (data[k] = data[k] || {})[y] = n;
    });
    const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, years: parsed.years, data }) });
    const j = await r.json();
    if (!r.ok) return setMsg({ text: j.error || 'Save failed.', err: true });
    location.hash = '#/dashboard?slug=' + encodeURIComponent(j.slug);
  }

  return (
    <>
      <h1>Import financial statements</h1>
      <p className="lead">Three ways in. Everything lands on a verify screen before anything is saved.</p>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>A. Excel, CSV or PDF</h2>
        <p className="muted">One row per line item, one column per year. <a href="/template.csv" download>Download the template</a>.</p>
        <div className="row">
          <input type="file" accept=".csv,.xlsx,.xls,.pdf" onChange={e => setFile(e.target.files[0])} />
          <button onClick={upload}>Read file</button>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>Text PDFs are read directly, scanned PDFs go through OCR.</p>
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>B. Google Sheets link</h2>
        <p className="muted">Share the sheet as "Anyone with the link can view", then paste the link.</p>
        <div className="row">
          <input type="text" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/..." style={{ minWidth: 380 }} />
          <button className="secondary" onClick={importSheet}>Import sheet</button>
        </div>
      </div>
      <div aria-live="polite">{msg && <div className={msg.err ? 'error' : 'callout'} role={msg.err ? 'alert' : undefined}>{/\.\.\.$/.test(msg.text) && <span className="spinner" />}{msg.text}</div>}</div>
      {parsed && (
        <>
          <h2>Verify before saving</h2>
          <div className="callout">Check every number against your source and fix anything wrong. Unmatched rows are ignored.</div>
          <div className="row" style={{ margin: '10px 0' }}>
            <label className="muted">Company name <input type="text" value={name} onChange={e => setName(e.target.value)} /></label>
          </div>
          <table className="result">
            <thead><tr><th>Line item</th>{parsed.years.map(y => <th key={y}>{y}</th>)}</tr></thead>
            <tbody>
              {LINES.map(([k, label]) => (
                <tr key={k}><td>{label}</td>
                  {parsed.years.map(y => (
                    <td key={y}><input value={values[k + '|' + y] ?? ''} onChange={e => setValues({ ...values, [k + '|' + y]: e.target.value })} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {parsed.unmatched && parsed.unmatched.length > 0 && <p className="muted">Rows not recognized (ignored): {parsed.unmatched.slice(0, 12).join(', ')}</p>}
          <div className="row" style={{ marginTop: 12 }}>
            <button onClick={save}>Looks right, save</button>
            <button className="secondary" onClick={() => { setParsed(null); setMsg(null); }}>Discard</button>
          </div>
        </>
      )}
    </>
  );
}
