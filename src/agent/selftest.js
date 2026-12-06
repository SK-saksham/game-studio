// Headless-browser self-test: loads the built game, presses start, sends input, and checks for errors, running frames, and a non-blank, changing picture.
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { detect } = require('./toolchain');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm', '.pck': 'application/octet-stream', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
function serveDir(dir) {
  return new Promise(res => { const s = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dir, path.normalize(p).replace(/^(\.\.[/\\])+/, '')); if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }); s.listen(0, '127.0.0.1', () => res(s)); });
}
// Minimal PNG decoder (8-bit, non-interlaced RGB/RGBA) → luminance stats. Enough to detect blank / frozen frames without extra dependencies.
function pngStats(buf) {
  let o = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (o < buf.length) { const len = buf.readUInt32BE(o), type = buf.toString('ascii', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + len); if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; } else if (type === 'IDAT') idat.push(d); o += 12 + len; }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0; if (!bpp) return null; const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride); let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) { const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), cur = px.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) { const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0; let v = line[x]; if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; } cur[x] = v & 255; } prev = cur; }
  const step = 7, lum = [], colors = new Set(); for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) { const i = y * stride + x * bpp; lum.push(0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]); colors.add((px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | px[i + 2] >> 4); }
  const mean = lum.reduce((s, v) => s + v, 0) / lum.length, sd = Math.sqrt(lum.reduce((s, v) => s + (v - mean) ** 2, 0) / lum.length); return { w, h, mean, sd, colors: colors.size, lum };
}
const diff = (a, b) => { if (!a || !b || a.lum.length !== b.lum.length) return 0; let s = 0; for (let i = 0; i < a.lum.length; i++) s += Math.abs(a.lum[i] - b.lum[i]); return s / a.lum.length; };
/** @returns {{ok, problems[], warnings[], stats, screenshots[]}} */
async function selfTest(dir, { seconds = 6, shotDir = null, waitMs = 1500, target = 'web-ts' } = {}) {
  const tc = detect(); if (!tc.playwright) return { ok: true, skipped: true, problems: [], warnings: ['self-test skipped: playwright/chromium not installed'], stats: {}, screenshots: [] };
  const { chromium } = require(require.resolve('playwright', { paths: [tc.root] })); const srv = await serveDir(dir), port = srv.address().port;
  const browser = await chromium.launch({ executablePath: tc.chrome, args: ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const problems = [], warnings = [], shots = [], logs = [];
  try {
    const pg = await browser.newPage({ viewport: { width: 960, height: 540 } });
    pg.on('pageerror', e => problems.push('runtime error: ' + String(e.message || e).split('\n')[0].slice(0, 300)));
    pg.on('console', m => { const t = m.text(); if (m.type() === 'error' && !/favicon|Failed to load resource.*(404)/i.test(t)) problems.push('console error: ' + t.slice(0, 300)); else if (target === 'godot' && /SCRIPT ERROR|Parse Error/i.test(t)) problems.push('godot: ' + t.slice(0, 300)); if (logs.length < 40) logs.push(t.slice(0, 160)); });
    pg.on('requestfailed', r => { if (!/favicon/.test(r.url())) problems.push('failed request: ' + r.url().slice(0, 120)); });
    await pg.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load', timeout: 60000 }); await pg.waitForTimeout(target === 'godot' ? 6000 : waitMs);
    const snap = async n => { const b = await pg.screenshot(); if (shotDir) { fs.mkdirSync(shotDir, { recursive: true }); const f = path.join(shotDir, n + '.png'); fs.writeFileSync(f, b); shots.push(f); } return pngStats(b); };
    const s0 = await snap('menu'); await pg.keyboard.press('Enter'); await pg.mouse.click(480, 300); await pg.keyboard.press('Space'); await pg.waitForTimeout(700);
    const s1 = await snap('start'); const t0 = Date.now(); let k = 0;
    while (Date.now() - t0 < seconds * 1000) { const keys = [['w', 'ArrowUp'], ['d', 'ArrowRight'], ['s', 'ArrowDown'], ['a', 'ArrowLeft']][k++ % 4]; for (const key of keys) await pg.keyboard.down(key); await pg.keyboard.press('Space'); await pg.mouse.move(300 + (k * 53) % 400, 200 + (k * 31) % 150); await pg.mouse.down(); await pg.waitForTimeout(250); await pg.mouse.up(); for (const key of keys) await pg.keyboard.up(key); }
    const s2 = await snap('play'); const st = await pg.evaluate(() => ({ s: window.__studio || null, c: document.querySelectorAll('canvas').length })).catch(() => ({ s: null, c: 0 }));
    const stats = { menu: s0 && { sd: +s0.sd.toFixed(1), colors: s0.colors }, play: s2 && { sd: +s2.sd.toFixed(1), colors: s2.colors }, move: +diff(s1, s2).toFixed(2), studio: st.s, canvases: st.c, logs: logs.slice(-6) };
    if (!st.c) problems.push('no <canvas> on the page: nothing is being rendered');
    if (target === 'web-ts') { if (!st.s) problems.push('game did not start (window.__studio missing: use the studio-kit Game class and call game.run())'); else if (st.s.frames < 20) problems.push(`render loop is not running (frames=${st.s.frames})`); else if (st.s.state !== 'playing' && st.s.state !== 'over' && st.s.state !== 'won') warnings.push('game did not leave the menu after Enter/Space/click (state=' + st.s.state + ')'); }
    if (s2 && (s2.sd < 3 || s2.colors < 8)) problems.push(`screen looks blank or a single flat colour (stddev ${s2.sd.toFixed(1)}, ${s2.colors} colours)`);
    if (s2 && (s2.mean > 245 || s2.mean < 3) && s2.sd < 12) problems.push('screen is almost all white/black (over/under-exposed, camera inside geometry or lights missing?)');
    if (stats.move < 0.4) warnings.push('picture barely changes while sending input; are controls wired up and does the camera/world move?');
    return { ok: !problems.length, problems: [...new Set(problems)].slice(0, 12), warnings, stats, screenshots: shots };
  } finally { await browser.close().catch(() => { }); srv.close(); }
}
module.exports = { selfTest, pngStats, serveDir };
