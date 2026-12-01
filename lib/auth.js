// Accounts + server-side sessions. scrypt password hashes, random session tokens (only their hash is stored).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT } = require('./store');

const USERS_FILE = path.join(ROOT, '_users.json');
const SESS_FILE = path.join(ROOT, '_sessions.json');
const SESSION_MS = 7 * 24 * 3600 * 1000;
const COOKIE = 'utili_sid';

function readJson(f, d) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } }
function writeJson(f, o) { fs.writeFileSync(f, JSON.stringify(o), { mode: 0o600 }); }
let users = readJson(USERS_FILE, []);
let sessions = readJson(SESS_FILE, {});

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function hashPw(pw, salt) { return crypto.scryptSync(pw, salt, 64).toString('hex'); }
function safeEq(a, b) { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); }

function validate(email, password) {
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email || '')) return 'Enter a valid email address.';
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 200) return 'Password is too long.';
  return null;
}
function signup(email, password) {
  email = String(email || '').trim().toLowerCase();
  const err = validate(email, password);
  if (err) return { error: err };
  if (users.find(u => u.email === email)) return { error: 'An account with this email already exists.' };
  const salt = crypto.randomBytes(16).toString('hex');
  const u = { id: crypto.randomBytes(16).toString('hex'), email, salt, hash: hashPw(password, salt), createdAt: new Date().toISOString() };
  users.push(u); writeJson(USERS_FILE, users);
  return { user: u };
}
function verify(email, password) {
  email = String(email || '').trim().toLowerCase();
  const u = users.find(x => x.email === email);
  // run a hash either way so timing does not reveal whether the email exists
  const h = hashPw(String(password || ''), u ? u.salt : 'x'.repeat(32));
  return u && safeEq(h, u.hash) ? u : null;
}
function createSession(uid) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions[sha(token)] = { uid, exp: Date.now() + SESSION_MS };
  writeJson(SESS_FILE, sessions);
  return token;
}
function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function sessionUser(req) {
  const t = parseCookies(req)[COOKIE];
  if (!t) return null;
  const s = sessions[sha(t)];
  if (!s || s.exp < Date.now()) return null;
  return users.find(u => u.id === s.uid) || null;
}
function destroySession(req) {
  const t = parseCookies(req)[COOKIE];
  if (t) { delete sessions[sha(t)]; writeJson(SESS_FILE, sessions); }
}
function deleteUser(uid) {
  users = users.filter(u => u.id !== uid); writeJson(USERS_FILE, users);
  Object.keys(sessions).forEach(k => { if (sessions[k].uid === uid) delete sessions[k]; });
  writeJson(SESS_FILE, sessions);
}
function cookieHeader(token, secure, clear) {
  return COOKIE + '=' + (clear ? '' : token) + '; Path=/; HttpOnly; SameSite=Strict; ' + (clear ? 'Max-Age=0' : 'Max-Age=' + SESSION_MS / 1000) + (secure ? '; Secure' : '');
}

// tiny in-memory rate limiter: max n hits per window per key
const hits = {};
function limited(key, n, windowMs) {
  const now = Date.now();
  hits[key] = (hits[key] || []).filter(t => now - t < windowMs);
  if (hits[key].length >= n) return true;
  hits[key].push(now);
  return false;
}
module.exports = { signup, verify, createSession, sessionUser, destroySession, deleteUser, cookieHeader, limited };
