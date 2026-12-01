const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const XLSX = require('xlsx');
const parse = require('./lib/parse');
const ratios = require('./lib/ratios');
const store = require('./lib/store');
const auth = require('./lib/auth');
const https = require('https');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
const isSecure = req => req.secure || process.env.FORCE_SECURE_COOKIES === '1';
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'" });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
});
if (process.env.REQUIRE_HTTPS === '1') app.use((req, res, next) => req.secure ? next() : res.redirect(301, 'https://' + req.headers.host + req.originalUrl));
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, fs.existsSync(path.join(__dirname, 'dist')) ? 'dist' : 'public')));
const upload = multer({ dest: '/tmp/finplatform-uploads/', limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

// ---- accounts ----
const ip = req => req.ip || 'unknown';
app.post('/api/auth/signup', (req, res) => {
  if (auth.limited('signup:' + ip(req), 10, 3600e3)) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
  const r = auth.signup((req.body || {}).email, (req.body || {}).password);
  if (r.error) return res.status(400).json({ error: r.error });
  res.set('Set-Cookie', auth.cookieHeader(auth.createSession(r.user.id), isSecure(req)));
  res.json({ email: r.user.email });
});
app.post('/api/auth/login', (req, res) => {
  const b = req.body || {};
  if (auth.limited('login:' + ip(req), 10, 15 * 60e3) || auth.limited('loginmail:' + String(b.email).toLowerCase(), 10, 15 * 60e3))
    return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  const u = auth.verify(b.email, b.password);
  if (!u) return res.status(401).json({ error: 'Wrong email or password.' });
  res.set('Set-Cookie', auth.cookieHeader(auth.createSession(u.id), isSecure(req)));
  res.json({ email: u.email });
});
app.post('/api/auth/logout', (req, res) => {
  auth.destroySession(req);
  res.set('Set-Cookie', auth.cookieHeader('', isSecure(req), true));
  res.json({ ok: true });
});
app.get('/api/auth/me', (req, res) => {
  const u = auth.sessionUser(req);
  if (!u) return res.status(401).json({ error: 'Not signed in.' });
  res.json({ email: u.email });
});
// every other /api route needs a session
app.use('/api', (req, res, next) => {
  const u = auth.sessionUser(req);
  if (!u) return res.status(401).json({ error: 'Please sign in.' });
  req.user = u; next();
});
app.delete('/api/account', (req, res) => {
  const b = req.body || {};
  if (!auth.verify(req.user.email, b.password)) return res.status(403).json({ error: 'Password is wrong. Nothing was deleted.' });
  store.removeAll(req.user.id);
  auth.deleteUser(req.user.id);
  res.set('Set-Cookie', auth.cookieHeader('', isSecure(req), true));
  res.json({ ok: true });
});
// accept only real PDF / spreadsheet / CSV content, whatever the file name says
function sniffOk(p, ext) {
  const fd = fs.openSync(p, 'r'); const buf = Buffer.alloc(2048); const n = fs.readSync(fd, buf, 0, 2048, 0); fs.closeSync(fd);
  const head = buf.slice(0, n);
  if (ext === '.pdf') return head.slice(0, 5).toString() === '%PDF-';
  if (ext === '.xlsx') return head[0] === 0x50 && head[1] === 0x4b;
  if (ext === '.xls') return head.slice(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])) || (head[0] === 0x50 && head[1] === 0x4b);
  if (ext === '.csv') return !head.includes(0);
  return false;
}

function cleanup(f) { try { fs.unlinkSync(f); } catch (e) {} }

// --- Upload Excel/CSV/PDF -> parsed preview for the verify screen ---
app.post('/api/parse-upload', (req, res, next) => upload.single('file')(req, res, err => {
  if (err) return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (10 MB max).' : 'Upload failed.' });
  next();
}), (req, res) => {
  const f = req.file;
  if (!f) return res.status(400).json({ error: 'No file received.' });
  const ext = path.extname(f.originalname || '').toLowerCase();
  if (!['.pdf', '.xlsx', '.xls', '.csv'].includes(ext)) { cleanup(f.path); return res.status(400).json({ error: 'Unsupported file type. Upload .xlsx, .csv or .pdf.' }); }
  if (!sniffOk(f.path, ext)) { cleanup(f.path); return res.status(400).json({ error: 'This file does not look like a real ' + ext.slice(1).toUpperCase() + ' file.' }); }
  try {
    if (ext === '.csv' || ext === '.xlsx' || ext === '.xls') {
      const wb = XLSX.readFile(f.path);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true });
      const parsed = parse.rowsToStatements(rows);
      return res.json({ kind: 'sheet', years: parsed.years, data: parsed.data, unmatched: parsed.unmatched, source: f.originalname });
    }
    if (ext === '.pdf') {
      let text = '';
      try { text = execFileSync('pdftotext', ['-layout', f.path, '-'], { maxBuffer: 10 * 1024 * 1024 }).toString('utf8'); } catch (e) {}
      let ocrUsed = false;
      let ocrPages = 0;
      if (!text || text.replace(/\s/g, '').length < 40) {
        // Scanned PDF: OCR the first pages only, so a 40-page scan still answers quickly.
        const MAX_OCR_PAGES = Number(process.env.OCR_MAX_PAGES || 8);
        const prefix = '/tmp/finplatform-ocr-' + process.pid + '-' + Date.now();
        execFileSync('pdftoppm', ['-r', '150', '-png', '-f', '1', '-l', String(MAX_OCR_PAGES), f.path, prefix], { maxBuffer: 50 * 1024 * 1024 });
        const pages = fs.readdirSync('/tmp').filter(x => x.startsWith(path.basename(prefix))).sort();
        text = '';
        pages.forEach(p => {
          try { text += execFileSync('tesseract', ['/tmp/' + p, '-', '-l', 'eng'], { maxBuffer: 10 * 1024 * 1024 }).toString('utf8'); } catch (e) {}
          try { fs.unlinkSync('/tmp/' + p); } catch (e) {}
        });
        ocrUsed = true;
        ocrPages = pages.length;
      }
      if (!text || text.replace(/\s/g, '').length < 20) {
        return res.status(422).json({ error: 'Could not read any text or numbers from this PDF. Try the Excel/CSV template instead.' });
      }
      const parsed = parse.pdfPagesToStatements(text.split('\f'));
      const years = parsed.years;
      const data = {};
      Object.keys(parsed.data).forEach(k => {
        const row = {};
        Object.keys(parsed.data[k]).forEach(y => { if (/^(19|20)\d{2}$/.test(y)) row[y] = parsed.data[k][y]; });
        if (Object.keys(row).length) data[k] = row;
      });
      return res.json({ kind: 'pdf', ocr: ocrUsed, ocrPages, years, data, unmatched: parsed.unmatched, source: f.originalname });
    }
    return res.status(400).json({ error: 'Unsupported file type. Upload .xlsx, .csv or .pdf.' });
  } catch (e) {
    return res.status(422).json({ error: e.message });
  } finally {
    cleanup(f.path);
  }
});

// --- Import a Google Sheet (anyone-with-link sharing) via CSV export ---
app.post('/api/import-sheet', async (req, res) => {
  const url = String((req.body || {}).url || '');
  const m = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!m) return res.status(400).json({ error: 'Paste a full Google Sheets link.' });
  const csvUrl = 'https://docs.google.com/spreadsheets/d/' + m[1] + '/export?format=csv';
  try {
    const resp = await fetch(csvUrl, { redirect: 'follow' });
    if (!resp.ok) return res.status(422).json({ error: 'Could not read that sheet (status ' + resp.status + '). Make sure it is shared as "Anyone with the link can view".' });
    const text = await resp.text();
    if (text.trim().startsWith('<')) return res.status(422).json({ error: 'That sheet is not public. Share it as "Anyone with the link can view" and try again.' });
    const rows = [];
    // minimal CSV parse (handles quoted cells)
    let cur = [''], inQ = false, ri = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQ) {
        if (ch === '"' && text[i + 1] === '"') { cur[cur.length - 1] += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur[cur.length - 1] += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') cur.push('');
      else if (ch === '\n') { rows.push(cur); cur = ['']; ri++; }
      else if (ch !== '\r') cur[cur.length - 1] += ch;
    }
    if (cur.length > 1 || cur[0] !== '') rows.push(cur);
    const parsed = parse.rowsToStatements(rows);
    res.json({ kind: 'gsheet', years: parsed.years, data: parsed.data, unmatched: parsed.unmatched, source: 'Google Sheet' });
  } catch (e) {
    res.status(422).json({ error: 'Import failed: ' + e.message });
  }
});

// --- Save verified statements ---
app.post('/api/save', (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.data || !b.years || !b.years.length) return res.status(400).json({ error: 'Missing company name, years or data.' });
  const slug = (b.slug || b.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'company';
  const existing = store.load(req.user.id, slug) || { name: b.name, slug, data: {}, years: [] };
  // merge years
  Object.keys(b.data).forEach(k => {
    if (!existing.data[k]) existing.data[k] = {};
    Object.assign(existing.data[k], b.data[k]);
  });
  existing.name = b.name;
  existing.years = Object.keys(existing.data[Object.keys(existing.data)[0]] || {}).sort();
  // union of all years across keys
  const ys = new Set();
  Object.values(existing.data).forEach(m => Object.keys(m).forEach(y => ys.add(y)));
  existing.years = Array.from(ys).sort();
  store.save(req.user.id, slug, existing);
  res.json({ ok: true, slug });
});

// --- Company data for dashboard ---
app.get('/api/company/:slug', (req, res) => {
  const c = store.load(req.user.id, req.params.slug);
  if (!c) return res.status(404).json({ error: 'Not found' });
  const r = ratios.computeRatios(c.data, c.years);
  res.json({ name: c.name, slug: c.slug, years: c.years, data: c.data, lines: parse.LINES, ratios: r, trends: ratios.computeTrends(c.data, c.years), flags: ratios.healthFlags(r), updatedAt: c.updatedAt });
});
app.get('/api/companies', (req, res) => res.json(store.list(req.user.id)));

// Demo parse of the bundled sample CSV (used for previews/screenshots)
app.get('/api/demo-parse', (req, res) => {
  const rows = [];
  fs.readFileSync(path.join(__dirname, 'sample', 'sample.csv'), 'utf8').split('\n').filter(Boolean).forEach(l => rows.push(l.split(',')));
  const parsed = parse.rowsToStatements(rows);
  res.json({ kind: 'sheet', years: parsed.years, data: parsed.data, unmatched: parsed.unmatched, source: 'sample.csv' });
});

const PORT = process.env.PORT || 3900;
if (process.env.HTTPS_KEY && process.env.HTTPS_CERT) {
  https.createServer({ key: fs.readFileSync(process.env.HTTPS_KEY), cert: fs.readFileSync(process.env.HTTPS_CERT) }, app)
    .listen(PORT, () => console.log('finplatform (https) on :' + PORT));
} else {
  app.listen(PORT, () => console.log('finplatform on :' + PORT));
}
module.exports = app;
