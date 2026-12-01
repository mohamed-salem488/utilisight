import React from 'react';
export default function BarChart({ years, series, label }) {
  const W = 420, H = 210, pad = 34;
  const all = series.flatMap(s => s.vals.filter(v => v !== null));
  if (!all.length) return <p className="muted">No data yet.</p>;
  const max = Math.max(...all.map(Math.abs)) * 1.1;
  const groupW = (W - pad) / years.length;
  const barW = groupW / (series.length + 1);
  const fmt = v => Number(v).toLocaleString('en-US');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} style={{ width: '100%', height: 'auto' }}>
      {[0.25, 0.5, 0.75, 1].map(f => <line key={f} className="gridline" x1={pad} x2={W} y1={H - pad - f * (H - 2 * pad)} y2={H - pad - f * (H - 2 * pad)} />)}
      <line x1={pad} y1={H - pad} x2={W} y2={H - pad} stroke="#33465c" />
      {years.map((y, yi) => (
        <g key={y}>
          {series.map((s, si) => {
            const v = s.vals[yi]; if (v === null) return null;
            const h = Math.abs(v) / max * (H - 2 * pad);
            return (
              <rect key={s.label} className="bar" x={pad + yi * groupW + si * barW + 4} y={v >= 0 ? H - pad - h : H - pad} width={barW - 3} height={h}
                fill={s.color} rx="4" style={{ animationDelay: (yi * 120 + si * 70) + 'ms', transformOrigin: v >= 0 ? 'center bottom' : 'center top' }}>
                <title>{s.label} {y}: {fmt(v)}</title>
              </rect>);
          })}
          <text x={pad + yi * groupW + groupW / 2} y={H - pad + 16} fill="#9db0c3" fontSize="11" textAnchor="middle">{y}</text>
        </g>
      ))}
      {series.map((s, si) => (
        <g key={s.label}><rect x={pad + si * 120} y="4" width="10" height="10" fill={s.color} rx="3" /><text x={pad + si * 120 + 15} y="13" fill="#9db0c3" fontSize="11">{s.label}</text></g>
      ))}
    </svg>
  );
}
