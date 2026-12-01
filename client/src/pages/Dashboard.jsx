import React, { useState, useEffect } from 'react';
import BarChart from '../components/BarChart.jsx';
import Count from '../components/Count.jsx';

const fmt = x => x === null || x === undefined || x === '' ? '-' : Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
const IS = ['revenue','cogs','opex','ebit','interest','netIncome'];
const BS = ['cash','receivables','inventory','currentAssets','totalAssets','payables','currentLiabilities','totalLiabilities','equity'];
const GROUPS = [
  ['Liquidity', 'liquidity', [['currentRatio','Current ratio'],['quickRatio','Quick ratio'],['cashRatio','Cash ratio']]],
  ['Profitability (%)', 'profitability', [['grossMargin','Gross margin'],['operatingMargin','Operating margin'],['netMargin','Net margin'],['roa','ROA'],['roe','ROE']]],
  ['Leverage', 'leverage', [['debtRatio','Debt ratio (%)'],['debtToEquity','Debt / equity'],['interestCoverage','Interest coverage']]],
  ['Efficiency', 'efficiency', [['assetTurnover','Asset turnover'],['inventoryTurnover','Inventory turnover'],['inventoryDays','Inventory days'],['receivablesTurnover','Receivables turnover'],['collectionDays','Collection days'],['payablesDays','Payables days']]]
];

function Kpis({ c, val }) {
  const ys = c.years, last = ys[ys.length - 1], prev = ys[ys.length - 2];
  const r = c.ratios[c.ratios.length - 1] || { profitability: {}, liquidity: {} };
  const delta = k => { const a = prev && val(k, prev), b = val(k, last); return a ? Math.round(1000 * (b - a) / Math.abs(a)) / 10 : null; };
  const D = ({ x }) => x === null ? null : <div className={'d ' + (x >= 0 ? 'up' : 'down')}>{x >= 0 ? '▲' : '▼'} {Math.abs(x)}% vs {prev}</div>;
  return (
    <div className="kpis">
      <div className="kpi"><div className="k">Revenue {last}</div><div className="v"><Count value={val('revenue', last)} /></div><D x={delta('revenue')} /></div>
      <div className="kpi"><div className="k">Net income {last}</div><div className="v"><Count value={val('netIncome', last)} /></div><D x={delta('netIncome')} /></div>
      <div className="kpi"><div className="k">Net margin</div><div className="v"><Count value={r.profitability.netMargin} decimals={1} suffix="%" /></div></div>
      <div className="kpi"><div className="k">Current ratio</div><div className="v"><Count value={r.liquidity.currentRatio} decimals={2} /></div></div>
    </div>
  );
}

export default function Dashboard({ slug }) {
  const [c, setC] = useState(null);
  const [state, setState] = useState('loading');

  useEffect(() => {
    (async () => {
      let s = slug;
      if (!s) {
        const list = await (await fetch('/api/companies')).json();
        if (!list.length) return setState('empty');
        s = list[0].slug;
      }
      const j = await (await fetch('/api/company/' + encodeURIComponent(s))).json();
      if (j.error) return setState('missing');
      setC(j); setState('ok');
    })();
  }, [slug]);

  if (state === 'loading') return <div aria-busy="true" aria-label="Loading"><div className="skeleton" style={{ height: 40, width: '45%', marginBottom: 14 }} /><div className="kpis">{[0, 1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 96 }} />)}</div><div className="grid"><div className="skeleton" style={{ height: 250 }} /><div className="skeleton" style={{ height: 250 }} /></div></div>;
  if (state === 'empty') return <><h1>No data yet</h1><p className="lead">Import your first statement to see the dashboard.</p><a href="#/import"><button>Import data</button></a></>;
  if (state === 'missing') return <div className="error">Company not found.</div>;

  const val = (k, y) => c.data[k] && c.data[k][y] !== undefined ? c.data[k][y] : null;
  const labels = {}; c.lines.forEach(l => labels[l.key] = l.label);
  const Table = ({ keys }) => (
    <table className="result"><thead><tr><th>Line</th>{c.years.map(y => <th key={y}>{y}</th>)}</tr></thead>
      <tbody>{keys.map(k => <tr key={k}><td>{labels[k]}</td>{c.years.map(y => <td key={y}>{fmt(val(k, y))}</td>)}</tr>)}</tbody></table>
  );

  return (
    <>
      <h1>{c.name}</h1>
      <p className="lead">{c.years.length} year(s) on file: {c.years.join(', ')} · updated {(c.updatedAt || '').slice(0, 10)}</p>
      <Kpis c={c} val={val} />
      <h2>Health summary</h2>
      {c.flags.map((f, i) => <span key={i} className={'badge ' + f.type} style={{ margin: '3px 6px 3px 0', animationDelay: (i * 80) + 'ms' }}>{f.text}</span>)}
      <div className="grid" style={{ marginTop: 14 }}>
        <div className="chart"><h3 style={{ marginTop: 0 }}>Revenue vs Net income</h3>
          <BarChart label="Revenue versus net income by year" years={c.years} series={[{ label: 'Revenue', color: '#38bdf8', vals: c.years.map(y => val('revenue', y)) }, { label: 'Net income', color: '#34d399', vals: c.years.map(y => val('netIncome', y)) }]} /></div>
        <div className="chart"><h3 style={{ marginTop: 0 }}>Assets, liabilities, equity</h3>
          <BarChart label="Assets, liabilities and equity by year" years={c.years} series={[{ label: 'Assets', color: '#818cf8', vals: c.years.map(y => val('totalAssets', y)) }, { label: 'Liabilities', color: '#f87171', vals: c.years.map(y => val('totalLiabilities', y)) }, { label: 'Equity', color: '#fbbf24', vals: c.years.map(y => val('equity', y)) }]} /></div>
      </div>
      <h2>Statements</h2>
      <div className="panel"><h3 style={{ marginTop: 0 }}>Income statement</h3><Table keys={IS} /><h3>Balance sheet</h3><Table keys={BS} /></div>
      {c.trends.length > 0 && (<>
        <h2>Year-over-year trends</h2>
        <div className="panel"><table className="result"><thead><tr><th>Line</th><th>Change</th><th>%</th></tr></thead><tbody>
          {c.trends.map((t, i) => { const cls = t.abs > 0 ? 'up' : t.abs < 0 ? 'down' : ''; return (
            <tr key={i}><td>{labels[t.key] || t.key} ({t.from}→{t.to})</td><td className={cls}>{fmt(t.abs)}</td><td className={cls}>{t.pct === null ? '-' : t.pct + '%'}</td></tr>); })}
        </tbody></table></div></>)}
      <h2>Ratio analysis</h2>
      {GROUPS.map(([title, gk, items]) => (
        <div className="panel" key={gk}><h3 style={{ marginTop: 0 }}>{title}</h3>
          <table className="result"><thead><tr><th>Ratio</th>{c.years.map(y => <th key={y}>{y}</th>)}</tr></thead>
            <tbody>{items.map(([k, lab]) => <tr key={k}><td>{lab}</td>{c.ratios.map(r => <td key={r.year}>{fmt(r[gk][k])}</td>)}</tr>)}</tbody></table></div>
      ))}
    </>
  );
}
