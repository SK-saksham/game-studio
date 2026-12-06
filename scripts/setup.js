#!/usr/bin/env node
// One-time setup. Usage:
//   npm install && npm run setup            checks the toolchain and installs a headless Chromium for self-testing
//   npm run setup:godot                     also downloads Godot 4.4.1 + the web export templates (only ~10 MB of the 1.2 GB template bundle is fetched)
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'); const VER = '4.4.1'; const REL = `https://github.com/godotengine/godot/releases/download/${VER}-stable/`;
const tc = () => require('../src/agent/toolchain').detect(true);
const say = m => console.log(m);
async function ranged(url, a, b) { const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` } }); if (r.status !== 206 && r.status !== 200) throw new Error(`HTTP ${r.status} for ${url}`); return Buffer.from(await r.arrayBuffer()); }
async function sizeOf(url) { const r = await fetch(url, { headers: { Range: 'bytes=0-0' } }); const m = /\/(\d+)$/.exec(r.headers.get('content-range') || ''); if (!m) throw new Error('server did not report size'); return +m[1]; }
// Reads a zip's central directory through a byte-range function, so single files can be extracted from a huge archive without downloading all of it.
async function zipEntries(rng, size) {
  const tailLen = Math.min(size, 2 * 1024 * 1024), tail = await rng(size - tailLen, size - 1); const i = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')); if (i < 0) throw new Error('not a zip');
  let cdSize = tail.readUInt32LE(i + 12), cdOff = tail.readUInt32LE(i + 16);
  if (cdOff === 0xFFFFFFFF) { const j = tail.lastIndexOf(Buffer.from('PK\x06\x07', 'latin1')), z = await rng(Number(tail.readBigUInt64LE(j + 8)), Number(tail.readBigUInt64LE(j + 8)) + 55); cdSize = Number(z.readBigUInt64LE(40)); cdOff = Number(z.readBigUInt64LE(48)); }
  const cd = await rng(cdOff, cdOff + cdSize - 1), out = []; let p = 0;
  while (p < cd.length && cd.readUInt32LE(p) === 0x02014b50) {
    const meth = cd.readUInt16LE(p + 10); let csz = cd.readUInt32LE(p + 20), usz = cd.readUInt32LE(p + 24), lo = cd.readUInt32LE(p + 42); const nl = cd.readUInt16LE(p + 28), el = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32), name = cd.toString('utf8', p + 46, p + 46 + nl);
    if (csz === 0xFFFFFFFF || usz === 0xFFFFFFFF || lo === 0xFFFFFFFF) { let q = p + 46 + nl; const end = q + el; while (q < end) { const id = cd.readUInt16LE(q), sz = cd.readUInt16LE(q + 2); if (id === 1) { let k = q + 4; if (usz === 0xFFFFFFFF) { usz = Number(cd.readBigUInt64LE(k)); k += 8; } if (csz === 0xFFFFFFFF) { csz = Number(cd.readBigUInt64LE(k)); k += 8; } if (lo === 0xFFFFFFFF) lo = Number(cd.readBigUInt64LE(k)); } q += 4 + sz; } }
    out.push({ name, meth, csz, usz, lo }); p += 46 + nl + el + cl;
  } return out;
}
async function extract(rng, e) { const h = await rng(e.lo, e.lo + 29), start = e.lo + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), raw = e.csz ? await rng(start, start + e.csz - 1) : Buffer.alloc(0); return e.meth === 8 ? zlib.inflateRawSync(raw) : raw; }
const templatesDir = () => { const h = os.homedir(); const base = process.platform === 'darwin' ? path.join(h, 'Library/Application Support/Godot/export_templates') : process.platform === 'win32' ? path.join(process.env.APPDATA || h, 'Godot/export_templates') : path.join(h, '.local/share/godot/export_templates'); return path.join(base, VER + '.stable'); };
async function setupGodot() {
  const plat = process.platform, arch = process.arch;
  if (tc().godot) { say(`Godot ${tc().godot.version} with web templates already available.`); return; }
  const tools = path.join(ROOT, 'data', 'tools', 'godot'); fs.mkdirSync(tools, { recursive: true });
  if (!tc().godot && !tc().godotBinOnly) {
    const file = plat === 'linux' && arch === 'x64' ? `Godot_v${VER}-stable_linux.x86_64.zip` : plat === 'linux' && arch === 'arm64' ? `Godot_v${VER}-stable_linux.arm64.zip` : plat === 'win32' ? `Godot_v${VER}-stable_win64.exe.zip` : null;
    if (!file) { say(`Automatic Godot download is supported on Linux and Windows. On macOS: brew install --cask godot (or download from godotengine.org) and set GODOT_BIN=/path/to/Godot, then re-run "npm run setup:godot" to add the web templates.`); }
    else { say('Downloading Godot ' + VER + ' (~60 MB)…'); const r = await fetch(REL + file); if (!r.ok) throw new Error('download failed: HTTP ' + r.status); const buf = Buffer.from(await r.arrayBuffer()); const rng = async (a, b) => buf.subarray(a, b + 1); const ents = await zipEntries(rng, buf.length);
      for (const e of ents.filter(x => !x.name.endsWith('/'))) { const to = path.join(tools, path.basename(e.name)); fs.writeFileSync(to, await extract(rng, e), { mode: 0o755 }); say('  extracted ' + path.basename(e.name)); } }
  }
  if (!tc().godot) {
    say('Fetching only the web export templates from the 1.2 GB bundle (HTTP range requests)…'); const url = REL + `Godot_v${VER}-stable_export_templates.tpz`; const size = await sizeOf(url), rng = (a, b) => ranged(url, a, b); const ents = await zipEntries(rng, size);
    const want = ents.filter(e => ['templates/version.txt', 'templates/web_nothreads_release.zip', 'templates/web_nothreads_debug.zip'].includes(e.name)); if (want.length < 3) throw new Error('web templates not found in bundle');
    const dst = templatesDir(); fs.mkdirSync(dst, { recursive: true }); for (const e of want) { fs.writeFileSync(path.join(dst, path.basename(e.name)), await extract(rng, e)); say('  saved ' + path.basename(e.name) + ' → ' + dst); }
  }
  const t = tc().godot; say(t ? `Godot ready: ${t.version}` : 'Godot is not usable yet: ' + (tc().godotBinOnly ? 'binary found but templates missing' : 'binary not found'));
}
(async () => {
  const major = +process.versions.node.split('.')[0]; if (major < 22) { console.error('Node 22.5 or newer is required (built-in node:sqlite). You have ' + process.versions.node); process.exit(1); }
  for (const m of ['three', 'cannon-es', 'esbuild', 'typescript']) { try { require.resolve(m, { paths: [ROOT] }); } catch { console.error(`Missing dependency "${m}". Run: npm install`); process.exit(1); } }
  let t = tc(); say('TypeScript/three.js toolchain: ' + (t.ts ? 'ready' : 'MISSING (npm install)'));
  if (!t.playwright) { say('Installing headless Chromium for automated game self-tests…'); let has = false; try { require.resolve('playwright', { paths: [ROOT] }); has = true; } catch { /* not installed */ } if (has) spawnSync(process.execPath, [require.resolve('playwright/cli', { paths: [ROOT] }), 'install', 'chromium'], { stdio: 'inherit' }); t = tc(); }
  say('Self-test browser: ' + (t.playwright ? 'ready (' + t.chrome + ')' : 'not available: games will be built but not auto-tested'));
  if (process.argv.includes('--godot')) await setupGodot(); else say('Godot (GDScript) target: ' + (t.godot ? 'ready ' + t.godot.version : 'not installed. Run "npm run setup:godot" to enable it.'));
  say('\nLLM: ' + (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY ? 'Gemini key found' : 'no GEMINI_API_KEY set (offline templates only). Get a key at https://aistudio.google.com/apikey and set GEMINI_API_KEY to enable the code-writing agent.'));
})().catch(e => { console.error('Setup failed:', e.message); process.exit(1); });
