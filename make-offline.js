// Build a single self-contained HTML file of Utilisight that runs with no server.
// Bakes the stored companies + ratio math, and serves /api/* from an in-page shim.
const fs = require('fs');
const path = require('path');
const parse = require('./lib/parse');
const ratios = require('./lib/ratios');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'dist-offline');

function readDist() {
  const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  const js = (html.match(/src="([^"]+\.js)"/) || [])[1];
  const css = (html.match(/href="([^"]+\.css)"/) || [])[1];
  return {
    js: fs.readFileSync(path.join(DIST, js.replace(/^\//, '')), 'utf8'),
    css: fs.readFileSync(path.join(DIST, css.replace(/^\//, '')), 'utf8'),
  };
}

function bakeCompanies() {
  const dir = path.join(ROOT, 'data');
  const out = {};
  fs.readdirSync(dir).filter(f => f.endsWith('.json')).forEach(f => {
    const c = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const slug = f.replace(/\.json$/, '');
    out[slug] = { name: c.name, slug, years: c.years, data: c.data, updatedAt: c.updatedAt };
  });
  return out;
}

function bakeDemo() {
  const csvPath = [path.join(ROOT, 'sample', 'sample.csv'), path.join(ROOT, 'dist', 'template.csv')].find(p => fs.existsSync(p));
  const rows = fs.readFileSync(csvPath, 'utf8').split('\n').filter(Boolean).map(l => l.split(','));
  const parsed = parse.rowsToStatements(rows);
  return { kind: 'sheet', years: parsed.years, data: parsed.data, unmatched: parsed.unmatched, source: 'sample.csv' };
}

const { js, css } = readDist();
const COMPANIES = bakeCompanies();
const DEMO = bakeDemo();
const TEMPLATE = fs.readFileSync(path.join(DIST, 'template.csv'), 'utf8');
const XLSX_SRC = fs.readFileSync(path.join(ROOT, 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js'), 'utf8');
const PARSE_SRC = fs.readFileSync(path.join(ROOT, 'lib', 'parse.js'), 'utf8');
const RATIOS_SRC = fs.readFileSync(path.join(ROOT, 'lib', 'ratios.js'), 'utf8');

const shim = `
(function () {
  var MODS = {};
  function def(name, src) {
    var module = { exports: {} };
    var fn = new Function('module', 'exports', src);
    fn(module, module.exports);
    MODS[name] = module.exports;
  }
  def('parse', ${JSON.stringify(PARSE_SRC)});
  def('ratios', ${JSON.stringify(RATIOS_SRC)});
  var parse = MODS.parse, ratios = MODS.ratios;

  var SEED = ${JSON.stringify(COMPANIES)};
  var DEMO = ${JSON.stringify(DEMO)};
  var TEMPLATE_CSV = ${JSON.stringify(TEMPLATE)};
  var KEY = 'utilisight.offline.v1';

  function all() {
    try { var raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch (e) {}
    return JSON.parse(JSON.stringify(SEED));
  }
  function put(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} }
  function list() {
    var db = all();
    return Object.keys(db).map(function (s) { return { slug: s, name: db[s].name, years: db[s].years, updatedAt: db[s].updatedAt }; });
  }
  function company(slug) {
    var c = all()[slug];
    if (!c) return { error: 'Not found' };
    var r = ratios.computeRatios(c.data, c.years);
    return { name: c.name, slug: c.slug, years: c.years, data: c.data, lines: parse.LINES, ratios: r,
             trends: ratios.computeTrends(c.data, c.years), flags: ratios.healthFlags(r), updatedAt: c.updatedAt };
  }
  function json(obj, status) {
    return Promise.resolve(new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } }));
  }
  function rowsFromText(text) {
    var rows = [], cur = [''], inQ = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQ) {
        if (ch === '"' && text[i + 1] === '"') { cur[cur.length - 1] += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur[cur.length - 1] += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') cur.push('');
      else if (ch === '\\n') { rows.push(cur); cur = ['']; }
      else if (ch !== '\\r') cur[cur.length - 1] += ch;
    }
    if (cur.length > 1 || cur[0] !== '') rows.push(cur);
    return rows;
  }

  function readFile(file) {
    var name = (file.name || '').toLowerCase();
    return file.arrayBuffer().then(function (buf) {
      if (/\\.(xlsx|xls)$/.test(name)) {
        var wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
        var sheet = wb.Sheets[wb.SheetNames[0]];
        var rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true });
        var p = parse.rowsToStatements(rows);
        return { kind: 'sheet', years: p.years, data: p.data, unmatched: p.unmatched, source: file.name };
      }
      if (/\\.csv$/.test(name)) {
        var text = new TextDecoder().decode(new Uint8Array(buf));
        var p2 = parse.rowsToStatements(rowsFromText(text));
        return { kind: 'sheet', years: p2.years, data: p2.data, unmatched: p2.unmatched, source: file.name };
      }
      if (/\\.pdf$/.test(name)) {
        return { __err: 'PDF reading needs the online version. In this offline file use an Excel or CSV file (the template link works).' };
      }
      return { __err: 'Unsupported file type. Use .xlsx, .csv or .pdf.' };
    }).catch(function (e) { return { __err: e.message }; });
  }

  var realFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var p = url.replace(/^https?:\\/\\/[^/]+/, '').split('?')[0];
    init = init || {};
    if (p === '/api/companies') return json(list());
    if (p.indexOf('/api/company/') === 0) return json(company(decodeURIComponent(p.slice('/api/company/'.length))));
    if (p === '/api/demo-parse') return json(DEMO);
    if (p === '/api/parse-upload') {
      var fd = init.body;
      var f = fd && fd.get ? fd.get('file') : null;
      if (!f) return json({ error: 'No file received.' }, 400);
      return readFile(f).then(function (r) {
        if (r.__err) return json({ error: r.__err }, 422);
        return json(r);
      });
    }
    if (p === '/api/import-sheet') {
      return json({ error: 'Google Sheets import needs the online version: browsers block reading another site directly. Use an Excel/CSV export here instead.' }, 422);
    }
    if (p === '/api/save') {
      var b = {};
      try { b = JSON.parse(init.body || '{}'); } catch (e) {}
      if (!b.name || !b.data || !b.years || !b.years.length) return json({ error: 'Missing company name, years or data.' }, 400);
      var slug = (b.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'company';
      var db = all();
      var ex = db[slug] || { name: b.name, slug: slug, data: {}, years: [] };
      Object.keys(b.data).forEach(function (k) {
        if (!ex.data[k]) ex.data[k] = {};
        Object.assign(ex.data[k], b.data[k]);
      });
      ex.name = b.name;
      var ys = {};
      Object.values(ex.data).forEach(function (m) { Object.keys(m).forEach(function (y) { ys[y] = 1; }); });
      ex.years = Object.keys(ys).sort();
      ex.updatedAt = new Date().toISOString();
      db[slug] = ex;
      put(db);
      return json({ ok: true, slug: slug });
    }
    if (realFetch) return realFetch(input, init);
    return json({ error: 'Offline' }, 404);
  };

  // the template download link inside the app bundle
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (a && a.getAttribute('href') === '/template.csv') {
      e.preventDefault();
      var blob = new Blob([TEMPLATE_CSV], { type: 'text/csv' });
      var u = URL.createObjectURL(blob);
      var tmp = document.createElement('a');
      tmp.href = u; tmp.download = 'utilisight-template.csv';
      document.body.appendChild(tmp); tmp.click(); tmp.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
    }
  }, true);
})();
`;

const banner = `<div id="offline-banner" style="position:sticky;top:0;z-index:9999;background:#1e293b;color:#e2e8f0;font:13px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:8px 14px;border-bottom:1px solid #334155">Offline demo &middot; runs entirely in this browser, nothing is uploaded. Excel and CSV imports work here; PDF and Google Sheets import need the online version.</div>`;

const out = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Utilisight</title>
<style>${css}</style>
<style>body{padding-top:0}</style>
</head>
<body>
${banner}
<div id="root"></div>
<script>${XLSX_SRC}</script>
<script>${shim}</script>
<script type="module">${js}</script>
</body>
</html>
`;

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'utilisight-offline.html'), out);
console.log('wrote ' + path.join(OUT, 'utilisight-offline.html') + ' ' + Math.round(out.length / 1024) + ' KB');
console.log('companies: ' + Object.keys(COMPANIES).join(', ') + ' | demo years: ' + DEMO.years.join(','));
