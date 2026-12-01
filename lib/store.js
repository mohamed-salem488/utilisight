// JSON-file storage, isolated per user: data/users/<userId>/<slug>.json
const fs = require('fs');
const path = require('path');
const ROOT = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const USERS = path.join(ROOT, 'users');
fs.mkdirSync(USERS, { recursive: true });

function dir(uid) {
  if (!/^[a-f0-9]{32}$/.test(String(uid))) throw new Error('bad user id');
  const d = path.join(USERS, uid);
  fs.mkdirSync(d, { recursive: true });
  return d;
}
function file(uid, slug) { return path.join(dir(uid), String(slug).replace(/[^a-z0-9\-]/gi, '_') + '.json'); }
function load(uid, slug) { const f = file(uid, slug); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; }
function save(uid, slug, obj) { obj.updatedAt = new Date().toISOString(); fs.writeFileSync(file(uid, slug), JSON.stringify(obj, null, 2)); return obj; }
function list(uid) {
  const d = dir(uid);
  return fs.readdirSync(d).filter(f => f.endsWith('.json')).map(f => {
    const o = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'));
    return { slug: f.replace(/\.json$/, ''), name: o.name, years: o.years, updatedAt: o.updatedAt };
  });
}
function removeAll(uid) { fs.rmSync(dir(uid), { recursive: true, force: true }); }
module.exports = { load, save, list, removeAll, ROOT };
