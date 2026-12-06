// Multi-file game builds (TypeScript/three.js bundles, Godot web exports). Stored on disk: data/builds/<gameId>/v<N>/
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const BUILDS = path.join(process.env.STUDIO_DATA || path.join(__dirname, '..', 'data'), 'builds');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.pck': 'application/octet-stream', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.css': 'text/css', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const ALLOWED = new Set(Object.keys(MIME).concat(['.map']));
const dirOf = (gid, v) => path.join(BUILDS, String(gid).replace(/\W/g, ''), 'v' + (+v | 0));
function walk(d, base = d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), base) : [path.relative(base, path.join(d, e.name))]); }
/** Copy a finished build into storage; pre-compress large files so the server can stream .gz cheaply. Also keeps the source files for later edits. */
function saveBundle(gid, v, srcDir, sourceFiles) {
  const dst = dirOf(gid, v); fs.rmSync(dst, { recursive: true, force: true }); fs.mkdirSync(dst, { recursive: true }); let bytes = 0;
  for (const f of walk(srcDir)) { const to = path.join(dst, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(srcDir, f), to); const b = fs.readFileSync(to); bytes += b.length; if (b.length > 20000 && /\.(js|wasm|pck|html|json|css)$/.test(f)) fs.writeFileSync(to + '.gz', zlib.gzipSync(b, { level: 6 })); }
  if (sourceFiles) fs.writeFileSync(path.join(path.dirname(dst), `source-v${v}.json`), JSON.stringify(sourceFiles));
  return { dir: dst, bytes };
}
const loadSource = (gid, v) => { try { return JSON.parse(fs.readFileSync(path.join(path.dirname(dirOf(gid, v)), `source-v${v}.json`), 'utf8')); } catch { return null; } };
const removeBundles = gid => fs.rmSync(path.join(BUILDS, String(gid).replace(/\W/g, '')), { recursive: true, force: true });
const readEntry = (gid, v) => fs.readFileSync(path.join(dirOf(gid, v), 'index.html'), 'utf8');
/** Resolve a request path inside a stored build; returns {file, gz, type} or null. Blocks traversal. */
function resolveFile(gid, v, rel, acceptsGzip) {
  const root = dirOf(gid, v); const f = path.join(root, path.normalize('/' + rel).slice(1) || 'index.html'); if (!f.startsWith(root + path.sep) || f.endsWith('.gz')) return null;
  let st; try { st = fs.statSync(f); } catch { return null; } if (!st.isFile()) return null;
  const gz = acceptsGzip && fs.existsSync(f + '.gz'); return { file: gz ? f + '.gz' : f, gz, type: MIME[path.extname(f)] || 'application/octet-stream', size: fs.statSync(gz ? f + '.gz' : f).size };
}
/** Automated store review for a bundle. Source-level policy checks already ran at build time; this verifies what is actually shipped. */
function reviewBundle(gid, v, meta = {}) {
  const problems = [], root = dirOf(gid, v); if (!fs.existsSync(path.join(root, 'index.html'))) return { passed: false, problems: ['Build is missing index.html'] };
  const files = walk(root).filter(f => !f.endsWith('.gz')); const total = files.reduce((s, f) => s + fs.statSync(path.join(root, f)).size, 0);
  if (total > 150 * 1024 * 1024) problems.push('Build exceeds the 150 MB size limit.');
  for (const f of files) if (!ALLOWED.has(path.extname(f).toLowerCase())) problems.push('File type not allowed in store builds: ' + f);
  const html = readEntry(gid, v); if (/<script[^>]+src=["']https?:/i.test(html) || /<link[^>]+href=["']https?:/i.test(html)) problems.push('index.html loads external resources.');
  if (/\.js$/.test(files.join('\n')) || true) for (const f of files.filter(x => /^(game|index)\.js$/.test(x) && meta.target === 'web-ts')) { const s = fs.readFileSync(path.join(root, f), 'utf8'); if (/\beval\s*\(\s*["'`]|\bXMLHttpRequest\b|\bWebSocket\s*\(/.test(s)) problems.push(`${f}: network/eval API found in the bundle.`); }
  return { passed: !problems.length, problems, bytes: total };
}
// Minimal ZIP writer (deflate) so developers can download a build and host it elsewhere.
const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
function zipBundle(gid, v) {
  const root = dirOf(gid, v), parts = [], cen = []; let off = 0;
  for (const f of walk(root).filter(x => !x.endsWith('.gz'))) { const data = fs.readFileSync(path.join(root, f)), comp = zlib.deflateRawSync(data), name = Buffer.from(f.split(path.sep).join('/')), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, name, comp); cen.push(c, name); off += 30 + name.length + comp.length; }
  const cd = Buffer.concat(cen), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(cen.length / 2, 8); end.writeUInt16LE(cen.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16); return Buffer.concat([...parts, cd, end]);
}
module.exports = { saveBundle, loadSource, removeBundles, readEntry, resolveFile, reviewBundle, zipBundle, dirOf, BUILDS };
