// Run: DATA_DIR=$(mktemp -d) PORT=3911 node server.js &  then node test-auth.js
const B = 'http://localhost:' + (process.env.PORT || 3911);
const fs = require('fs');
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL', m)); if (c) console.log('ok  ', m); };
async function call(method, path, body, cookie, raw) {
  const h = {}; if (cookie) h.cookie = cookie;
  let b = raw; if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
  const r = await fetch(B + path, { method, headers: h, body: b });
  let j = null; try { j = await r.json(); } catch (e) {}
  return { s: r.status, j, sc: r.headers.get('set-cookie'), h: r.headers };
}
const ck = r => r.sc.split(';')[0];
const save = { name: 'Acme', years: ['2024'], data: { revenue: { 2024: 100 }, netIncome: { 2024: 10 } } };
(async () => {
  for (const p of ['/api/companies', '/api/company/x', '/api/demo-parse']) ok((await call('GET', p)).s === 401, 'logged out: GET ' + p + ' -> 401');
  ok((await call('POST', '/api/save', save)).s === 401, 'logged out: POST /api/save -> 401');
  ok((await call('DELETE', '/api/account', { password: 'x' })).s === 401, 'logged out: DELETE /api/account -> 401');
  ok((await call('POST', '/api/auth/signup', { email: 'bad', password: 'longenough1' })).s === 400, 'bad email rejected');
  ok((await call('POST', '/api/auth/signup', { email: 'a@test.com', password: 'short' })).s === 400, 'short password rejected');
  const a = await call('POST', '/api/auth/signup', { email: 'a@test.com', password: 'alice-pass-1' });
  ok(a.s === 200, 'signup A');
  ok(/HttpOnly/.test(a.sc) && /SameSite=Strict/.test(a.sc), 'cookie is HttpOnly + SameSite=Strict');
  ok((await call('POST', '/api/auth/signup', { email: 'A@test.com', password: 'another-pass' })).s === 400, 'duplicate email (case-insensitive) rejected');
  const ca = ck(a);
  ok((await call('GET', '/api/auth/me', undefined, ca)).j.email === 'a@test.com', '/me returns A');
  ok((await call('POST', '/api/save', save, ca)).s === 200, 'A saves Acme');
  ok((await call('GET', '/api/companies', undefined, ca)).j.length === 1, 'A sees 1 company');
  const b = await call('POST', '/api/auth/signup', { email: 'b@test.com', password: 'bob-pass-22' });
  const cb = ck(b);
  ok((await call('GET', '/api/companies', undefined, cb)).j.length === 0, 'B sees 0 companies (isolated)');
  ok((await call('GET', '/api/company/acme', undefined, cb)).s === 404, 'B cannot open A company by slug');
  await call('POST', '/api/save', { ...save, name: 'Acme' , data: { revenue: { 2024: 999 } } }, cb);
  ok((await call('GET', '/api/company/acme', undefined, ca)).j.data.revenue['2024'] === 100, 'B saving same name does not touch A data');
  ok((await call('POST', '/api/save', { name: '../../etc', years: ['2024'], data: { revenue: { 2024: 1 } } }, cb)).j.slug === 'etc', 'path-traversal name is sanitised');
  ok((await call('POST', '/api/auth/login', { email: 'a@test.com', password: 'wrong-pass' })).s === 401, 'wrong password -> 401');
  const l = await call('POST', '/api/auth/login', { email: 'a@test.com', password: 'alice-pass-1' });
  ok(l.s === 200, 'login A works');
  const hash = fs.readFileSync(process.env.DATA_DIR + '/_users.json', 'utf8');
  ok(!hash.includes('alice-pass-1') && hash.includes('"hash"'), 'password stored hashed, not plain');
  // uploads
  const fd = new FormData(); fd.append('file', new Blob([Buffer.from('MZ not a pdf at all')]), 'evil.pdf');
  ok((await fetch(B + '/api/parse-upload', { method: 'POST', body: fd, headers: { cookie: ca } })).status === 400, 'fake PDF (wrong content) rejected');
  const fd2 = new FormData(); fd2.append('file', new Blob([Buffer.from('x')]), 'run.exe');
  ok((await fetch(B + '/api/parse-upload', { method: 'POST', body: fd2, headers: { cookie: ca } })).status === 400, '.exe rejected');
  const fd3 = new FormData(); fd3.append('file', new Blob([Buffer.alloc(11 * 1024 * 1024, 65)]), 'big.csv');
  ok((await fetch(B + '/api/parse-upload', { method: 'POST', body: fd3, headers: { cookie: ca } })).status === 413, '11 MB file rejected (413)');
  const fd4 = new FormData(); fd4.append('file', new Blob([fs.readFileSync(__dirname + '/sample/sample.csv')]), 'ok.csv');
  ok((await fetch(B + '/api/parse-upload', { method: 'POST', body: fd4, headers: { cookie: ca } })).status === 200, 'valid CSV accepted');
  const r = await fetch(B + '/'); 
  ok(r.headers.get('x-frame-options') === 'DENY' && r.headers.get('content-security-policy') && !r.headers.get('x-powered-by'), 'security headers set, no x-powered-by');
  // logout
  await call('POST', '/api/auth/logout', undefined, ca);
  ok((await call('GET', '/api/companies', undefined, ca)).s === 401, 'old session dead after logout');
  // delete my data
  const l2 = await call('POST', '/api/auth/login', { email: 'a@test.com', password: 'alice-pass-1' }); const ca2 = ck(l2);
  ok((await call('DELETE', '/api/account', { password: 'nope' }, ca2)).s === 403, 'delete refused with wrong password');
  ok((await call('DELETE', '/api/account', { password: 'alice-pass-1' }, ca2)).s === 200, 'delete account with right password');
  ok((await call('GET', '/api/auth/me', undefined, ca2)).s === 401, 'session dead after delete');
  ok((await call('POST', '/api/auth/login', { email: 'a@test.com', password: 'alice-pass-1' })).s === 401, 'cannot log in after delete');
  const users = fs.readdirSync(process.env.DATA_DIR + '/users');
  ok(users.length === 1, 'A data folder removed from disk (only B remains)');
  ok((await call('GET', '/api/companies', undefined, cb)).j.length === 2, 'B data untouched by A deletion');
  // rate limit
  let last; for (let i = 0; i < 12; i++) last = await call('POST', '/api/auth/login', { email: 'zz@test.com', password: 'guess' + i });
  ok(last.s === 429, 'brute-force login gets 429');
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
