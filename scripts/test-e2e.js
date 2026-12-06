// End-to-end: server + (mock) LLM agent builds a TypeScript game → store review → publish → play in a sandboxed page → SDK analytics → change request → zip export.
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert'), zlib = require('zlib');
const GODOT = process.argv[2] === 'godot', OFFLINE = process.argv[2] === 'offline'; const { detect } = require('../src/agent/toolchain'); const PORT = 3177, base = `http://127.0.0.1:${PORT}`;
const J = async (p, o) => { const r = await fetch(base + p, o && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) }); return r.headers.get('content-type')?.includes('json') ? r.json() : r; };
(async () => {
  const tc = detect(); if (!(GODOT ? tc.godot : tc.ts) || !tc.playwright) { console.log('skipped: needs TypeScript toolchain and playwright/chromium'); return; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-')); const srv = spawn(process.execPath, ['--no-warnings', ...(OFFLINE ? [] : ['-r', path.join(__dirname, 'mock-llm.js')]), 'server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, MOCK_TARGET: GODOT ? 'godot' : 'ts', PORT, STUDIO_DB: path.join(tmp, 'e.db'), STUDIO_DATA: tmp }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 30; i++) { try { await fetch(base + '/api/status'); break; } catch { await new Promise(r => setTimeout(r, 200)); } }
    const { jobId } = await J('/api/generate', { prompt: OFFLINE ? 'a pokemon style game where I catch monsters and battle trainers' : 'a 3d island exploration game with relics' }); let job; for (let i = 0; i < 240; i++) { job = await J('/api/jobs/' + jobId); if (job.status !== 'running') break; await new Promise(r => setTimeout(r, 1000)); }
    assert.strictEqual(job.status, 'done', 'job failed: ' + job.error); console.log('steps:\n  ' + job.steps.map(s => s.msg).join('\n  '));
    const id = job.gameId, g = await J('/api/dev/games/' + id); assert.strictEqual(g.target, GODOT ? 'godot' : 'web-ts'); assert.strictEqual(g.language, GODOT ? 'GDScript' : 'TypeScript'); if (OFFLINE) assert.strictEqual(g.title, 'Critter Quest'); assert(g.versions[0].source === (GODOT ? 'agent:godot' : 'agent:web-ts'));
    let st = await J(`/api/dev/games/${id}/status`, { status: 'published' }); assert.strictEqual(st.status, 'published', JSON.stringify(st));
    // served files: entry with <base> + SDK, bundle with gzip, traversal blocked
    const page = await (await fetch(`${base}/play/${id}?device=e2e`)).text(); assert(page.includes(`<base href="${base}/g/${id}/1/">`) && page.includes('/sdk.js'));
    if (OFFLINE) { console.log('\nE2E (offline starter) store checks passed up to playback'); }
    const gz = await fetch(`${base}/g/${id}/1/${GODOT ? 'index.wasm' : 'game.js'}`, { headers: { 'accept-encoding': 'gzip' } }); assert.strictEqual(gz.headers.get('content-encoding'), 'gzip'); assert((await gz.arrayBuffer()).byteLength > 300000);
    if (GODOT) assert((await fetch(`${base}/g/${id}/1/index.pck`)).status === 200);
    assert.strictEqual((await fetch(`${base}/g/${id}/1/..%2F..%2Fsource-v1.json`)).status, 404); assert.strictEqual((await fetch(`${base}/g/${id}/1/game.js.gz`)).status, 404);
    // play it like a sandboxed store player and let the SDK report
    await J(`/api/store/${id}/install`, { deviceId: 'e2e' });
    const { chromium } = require('playwright'); const b = await chromium.launch({ executablePath: tc.chrome, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const pg = await b.newPage({ viewport: { width: 900, height: 500 } }); const errs = []; pg.on('pageerror', e => !/PWA callback/.test(e.message) && errs.push(e.message)); pg.on('console', m => m.type() === 'error' && !/GL Driver|PWA callback|Failed to load resource/.test(m.text()) && errs.push(m.text()));
    pg.on('response', r => r.status() >= 400 && !/favicon/.test(r.url()) && errs.push(r.status() + ' ' + r.url()));
    await pg.goto(`${base}/play/${id}?device=e2e`); await pg.waitForTimeout(GODOT ? 9000 : 1500); await pg.keyboard.press('Enter'); for (let i = 0; i < 12; i++) { await pg.keyboard.down('w'); await pg.waitForTimeout(500); await pg.keyboard.up('w'); }
    const studio = await pg.evaluate(() => window.__studio); await b.close(); assert(!errs.length, 'page errors: ' + errs.join('|')); assert(studio && studio.frames > (GODOT ? 100 : 20) && studio.state === 'playing', JSON.stringify(studio));
    const a = await J(`/api/dev/games/${id}/analytics?days=7`); console.log('analytics: downloads', a.totals.downloads, 'sessions', a.totals.sessions, 'totals', JSON.stringify(a.totals).slice(0, 160)); assert(a.totals.downloads >= 1 && a.totals.sessions >= 1, 'SDK session not recorded');
    // change request → new bundle version; export zip
    if (OFFLINE) { const e = await J(`/api/dev/games/${id}/update`, { instruction: 'x' }); assert(e.error && /LLM API key/.test(e.error), JSON.stringify(e)); console.log('\nE2E PASSED (offline starter)'); return; }
    const up = await J(`/api/dev/games/${id}/update`, { instruction: 'make the player faster' }); console.log('update ->', JSON.stringify(up)); assert.strictEqual(up.version, 2, JSON.stringify(up)); const g2 = await J('/api/dev/games/' + id); assert.strictEqual(g2.version, 2);
    const zip = Buffer.from(await (await fetch(`${base}/api/dev/games/${id}/export.zip`)).arrayBuffer()); assert.strictEqual(zip.readUInt32LE(0), 0x04034b50); assert(zip.includes(Buffer.from(GODOT ? 'index.wasm' : 'game.js')));
    console.log('\nE2E PASSED');
  } finally { srv.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch(e => { console.error('E2E FAIL', e); process.exit(1); });
