// Admin login: Studio/console API is locked behind ADMIN_PASSWORD; the public store, play and share pages stay open.
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
const PORT = 3179, base = `http://127.0.0.1:${PORT}`;
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-'));
  const srv = spawn(process.execPath, ['--no-warnings', 'server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, STUDIO_DATA: tmp, STUDIO_ENGINE: 'templates', ADMIN_PASSWORD: 'correct horse', SESSION_SECRET: 's3cret', GEMINI_API_KEY: '' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(base + '/healthz'); break; } catch { await new Promise(r => setTimeout(r, 200)); } }
    assert.strictEqual(await (await fetch(base + '/healthz')).text(), 'ok');
    for (const p of ['/api/dev/games', '/api/dev/overview', '/api/jobs/x']) assert.strictEqual((await fetch(base + p)).status, 401, p);
    assert.strictEqual((await fetch(base + '/api/generate', { method: 'POST', body: '{"prompt":"abc"}' })).status, 401);
    assert.strictEqual((await fetch(base + '/api/dev/games/x', { method: 'DELETE' })).status, 401);
    for (const p of ['/api/store', '/api/status', '/', '/sdk.js']) assert.strictEqual((await fetch(base + p)).status, 200, p);
    const bad = await fetch(base + '/api/login', { method: 'POST', body: '{"password":"nope"}' }); assert.strictEqual(bad.status, 401); assert(!bad.headers.get('set-cookie'));
    const ok = await fetch(base + '/api/login', { method: 'POST', body: '{"password":"correct horse"}' }); assert.strictEqual(ok.status, 200);
    const ck = ok.headers.get('set-cookie'); assert(/HttpOnly/.test(ck) && /SameSite=Lax/.test(ck)); const cookie = ck.split(';')[0];
    assert.strictEqual((await fetch(base + '/api/dev/games', { headers: { cookie } })).status, 200);
    assert.strictEqual((await fetch(base + '/api/dev/games', { headers: { cookie: 'sk_admin=forged' } })).status, 401);
    assert.strictEqual((await (await fetch(base + '/api/whoami', { headers: { cookie } })).json()).admin, true);
    const sec = await fetch(base + '/api/login', { method: 'POST', body: '{"password":"correct horse"}', headers: { 'x-forwarded-proto': 'https' } }); assert(/Secure/.test(sec.headers.get('set-cookie')), 'Secure cookie behind https proxy');
    // generate, publish, and check https-aware origin in CSP behind the proxy
    const J = async (p, b) => (await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(b) })).json();
    const { jobId } = await J('/api/generate', { prompt: 'space shooter' }); let j; for (;;) { j = await (await fetch(base + '/api/jobs/' + jobId, { headers: { cookie } })).json(); if (j.status !== 'running') break; await new Promise(r => setTimeout(r, 300)); }
    await J(`/api/dev/games/${j.gameId}/status`, { status: 'published' });
    const pl = await fetch(`${base}/play/${j.gameId}`, { headers: { 'x-forwarded-proto': 'https'} }); assert(pl.headers.get('content-security-policy').includes('https://127.0.0.1'), pl.headers.get('content-security-policy'));
    const bad2 = await fetch(base + '/api/login', { method: 'POST', body: '{"password":"x"}' }); for (let i = 0; i < 6; i++) await fetch(base + '/api/login', { method: 'POST', body: '{"password":"x"}' }); assert.strictEqual((await fetch(base + '/api/login', { method: 'POST', body: '{"password":"x"}' })).status, 429, 'brute-force limiter');
    console.log('Auth checks passed');
  } finally { srv.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch(e => { console.error('AUTH TEST FAIL', e); process.exit(1); });
