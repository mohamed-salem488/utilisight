import React from 'react';
export default function Home() {
  return (
    <>
      <h1>Financial insight and resource utilization for growing companies</h1>
      <p className="lead">Import your financial statements from Excel, Google Sheets or PDF. Get year-over-year trends, ratio analysis and health flags automatically. No manual typing, no accounting degree needed.</p>
      <div className="row hero-cta">
        <a href="#/import"><button>Import your first statement</button></a>
        <a href="#/dashboard"><button className="secondary">Open dashboard</button></a>
      </div>
      <div className="grid">
        <div className="card"><h3>1. Connect or upload</h3><p>Excel/CSV template, a shared Google Sheet, or a PDF of your statements. OCR reads scanned PDFs; you verify everything before it is saved.</p></div>
        <div className="card"><h3>2. Automatic analysis</h3><p>About 20 ratios (liquidity, profitability, leverage, efficiency), year-over-year trends, and flags that point at what changed.</p></div>
        <div className="card"><h3>3. Verify, always</h3><p>Nothing is saved without your review. Imported figures keep their source, so every number traces back to its file.</p></div>
      </div>
      <div className="callout" style={{ marginTop: 22 }}>Your data is private: each account has its own isolated workspace, passwords are hashed, and you can delete everything from the Account page.</div>
    </>
  );
}
