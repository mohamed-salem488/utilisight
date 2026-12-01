// Canonical line items and alias mapping for statement parsing.
const LINES = [
  // Income statement
  { key: 'revenue', label: 'Revenue (Sales)', stmt: 'IS', aliases: ['revenue', 'sales', 'net sales', 'total revenue', 'net revenue'] },
  { key: 'cogs', label: 'Cost of Goods Sold', stmt: 'IS', aliases: ['cogs', 'cost of goods sold', 'cost of sales', 'cost of revenue'] },
  { key: 'opex', label: 'Operating Expenses', stmt: 'IS', aliases: ['operating expenses', 'opex', 'sga', 'selling general and administrative', 'selling and administrative', 'operating expense'] },
  { key: 'ebit', label: 'Operating Income (EBIT)', stmt: 'IS', aliases: ['ebit', 'operating income', 'operating profit'] },
  { key: 'interest', label: 'Interest Expense', stmt: 'IS', aliases: ['interest expense', 'interest', 'finance costs', 'finance cost'] },
  { key: 'netIncome', label: 'Net Income', stmt: 'IS', aliases: ['net income', 'net profit', 'profit for the year', 'net earnings', 'net profit for the year'] },
  // Balance sheet
  { key: 'cash', label: 'Cash & Equivalents', stmt: 'BS', aliases: ['cash', 'cash and cash equivalents', 'cash and equivalents', 'cash at bank'] },
  { key: 'receivables', label: 'Accounts Receivable', stmt: 'BS', aliases: ['accounts receivable', 'receivables', 'trade receivables', 'trade and other receivables'] },
  { key: 'inventory', label: 'Inventory', stmt: 'BS', aliases: ['inventory', 'inventories', 'stock'] },
  { key: 'currentAssets', label: 'Total Current Assets', stmt: 'BS', aliases: ['total current assets', 'current assets'] },
  { key: 'totalAssets', label: 'Total Assets', stmt: 'BS', aliases: ['total assets'] },
  { key: 'payables', label: 'Accounts Payable', stmt: 'BS', aliases: ['accounts payable', 'payables', 'trade payables', 'trade and other payables'] },
  { key: 'currentLiabilities', label: 'Total Current Liabilities', stmt: 'BS', aliases: ['total current liabilities', 'current liabilities'] },
  { key: 'totalLiabilities', label: 'Total Liabilities', stmt: 'BS', aliases: ['total liabilities'] },
  { key: 'equity', label: 'Total Equity', stmt: 'BS', aliases: ['total equity', 'shareholders equity', 'total shareholders equity', 'stockholders equity', 'total equity and liabilities surplus'] },
];

const aliasMap = {};
LINES.forEach(l => l.aliases.forEach(a => { aliasMap[a] = l.key; }));

function canonicalKey(raw) {
  const norm = String(raw || '').toLowerCase()
    .replace(/[()$€£%,.;:&\/\\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (aliasMap[norm]) return aliasMap[norm];
  // partial match: alias contained in the cell
  for (const a of Object.keys(aliasMap)) {
    if (norm.includes(a)) return aliasMap[a];
  }
  return null;
}

function parseNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  let s = String(v).trim().replace(/[, ]/g, '');
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  const n = parseFloat(s.replace(/[^\d.\-]/g, ''));
  if (isNaN(n)) return null;
  return neg ? -n : n;
}

// rows: array of arrays (first row = header with year columns)
function rowsToStatements(rows) {
  if (!rows || rows.length < 2) throw new Error('File has no data rows.');
  const header = rows[0].map(h => String(h || '').trim());
  const years = [];
  const yearCols = [];
  for (let c = 1; c < header.length; c++) {
    const y = header[c].match(/(19|20)\d{2}/);
    if (y) { years.push(y[0]); yearCols.push(c); }
  }
  if (years.length === 0) throw new Error('No year columns found in the header row (e.g. "Line item, 2024, 2025").');
  const data = {};   // key -> {year: value}
  const unmatched = [];
  for (let r = 1; r < rows.length; r++) {
    const label = rows[r][0];
    if (!label || !String(label).trim()) continue;
    const key = canonicalKey(label);
    if (!key) { unmatched.push(String(label).trim()); continue; }
    if (!data[key]) data[key] = {};
    yearCols.forEach((c, i) => {
      const n = parseNumber(rows[r][c]);
      if (n !== null) data[key][years[i]] = n;
    });
  }
  return { years, data, unmatched };
}

// Parse text extracted from a PDF: lines like "Revenue 1,000,000 1,200,000"
function pdfTextToRows(text) {
  const out = [];
  text.split('\n').forEach(line => {
    const nums = line.match(/-?\(?[\d][\d,]*\.?\d*\)?/g);
    if (!nums || nums.length < 2) return;
    // label = text before first number
    const idx = line.search(/-?\(?[\d][\d,]*\.?\d*\)?/);
    const label = line.slice(0, idx).trim();
    if (label.length < 3) return;
    out.push([label].concat(nums.map(parseNumber)));
  });
  return out;
}

function pdfRowsToStatements(rows) {
  if (!rows.length) throw new Error('No recognizable figures found in the PDF text.');
  // find years anywhere in raw text handled by caller; here columns count may vary
  const maxCols = Math.max.apply(null, rows.map(r => r.length)) - 1;
  const data = {};
  const unmatched = [];
  rows.forEach(r => {
    const key = canonicalKey(r[0]);
    if (!key) { unmatched.push(r[0]); return; }
    if (!data[key]) data[key] = {};
    for (let i = 1; i < r.length; i++) {
      if (r[i] !== null && r[i] !== undefined) data[key]['col' + i] = r[i];
    }
  });
  return { data, unmatched, maxCols };
}


// Year headers on a line: every number on the line is a 4-digit year.
function isYearLine(line) {
  const tokens = line.match(/-?\(?[\d][\d,]*\.?\d*\)?/g) || [];
  if (tokens.length < 2) return false;
  return tokens.every(t => /^(19|20)\d{2}$/.test(t));
}

// Parse a PDF page by page: a line whose numbers are all years sets the year
// columns for the rows below it on that page.
function pdfPagesToStatements(pages) {
  const data = {};
  const unmatched = [];
  const yearsFound = [];
  pages.forEach(page => {
    let cur = null;
    page.split('\n').forEach(line => {
      if (isYearLine(line)) { cur = line.match(/\b(19|20)\d{2}\b/g); return; }
      const nums = line.match(/-?\(?[\d][\d,]*\.?\d*\)?/g);
      if (!nums || !nums.length) return;
      const idx = line.search(/-?\(?[\d][\d,]*\.?\d*\)?/);
      const label = line.slice(0, idx).trim();
      if (label.length < 3) return;
      const key = canonicalKey(label);
      if (!key) { if (nums.length >= 2) unmatched.push(label); return; }
      const vals = nums.map(parseNumber).filter(v => v !== null);
      if (!vals.length) return;
      if (!data[key]) data[key] = {};
      const ys = cur ? cur.slice(-vals.length) : null;
      if (ys && ys.length === vals.length) {
        ys.forEach((y, i) => { if (data[key][y] === undefined) data[key][y] = vals[i]; });
        ys.forEach(y => { if (yearsFound.indexOf(y) === -1) yearsFound.push(y); });
      } else {
        vals.forEach((v, i) => { const k = 'col' + (i + 1); if (data[key][k] === undefined) data[key][k] = v; });
      }
    });
  });
  const years = yearsFound.slice().sort();
  return { years, data, unmatched };
}

module.exports = { LINES, rowsToStatements, pdfTextToRows, pdfRowsToStatements, pdfPagesToStatements, canonicalKey, parseNumber };
