// Builds a TypeScript game (three.js + studio-kit) into a static web folder: type-check with tsc, bundle with esbuild, enforce import allowlist and banned APIs.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { ROOT } = require('../toolchain');
const ALLOW = [/^studio-kit$/, /^three$/, /^three\/examples\/jsm\/[\w/.-]+$/, /^cannon-es$/];
const BANNED = [[/\bfetch\s*\(/, 'fetch() is not allowed (games must be self-contained)'], [/\bXMLHttpRequest\b/, 'XMLHttpRequest is not allowed'], [/\bWebSocket\b/, 'WebSocket is not allowed'], [/\beval\s*\(/, 'eval() is not allowed'], [/\bnew\s+Function\s*\(/, 'new Function() is not allowed'], [/\bdocument\.cookie\b/, 'document.cookie is not allowed'], [/\bwindow\.(parent|top)\b/, 'window.parent/top is not allowed'], [/\bimport\s*\(/, 'dynamic import() is not allowed'], [/\b(importScripts|navigator\.sendBeacon)\b/, 'network APIs are not allowed'], [/https?:\/\/(?!www\.w3\.org)[\w.-]+\.[a-z]{2,}/i, 'external URLs are not allowed (generate assets procedurally)']];
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
function lint(files) { const out = []; for (const [f, c] of Object.entries(files)) { if (!f.endsWith('.ts')) continue; const s = stripComments(c); for (const [re, msg] of BANNED) if (re.test(s)) out.push(`${f}: ${msg}`); } return out; }
const HTML = t => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${String(t).replace(/[<>&"]/g, '')}</title></head><body><script src="game.js"></script></body></html>`;
/** @param {Record<string,string>} files  project files relative to project root (src/main.ts is the entry) */
async function buildWebTs(files, workDir, outDir, title = 'Game') {
  const problems = lint(files); if (problems.length) return { ok: false, stage: 'lint', errors: problems };
  fs.rmSync(workDir, { recursive: true, force: true }); fs.mkdirSync(workDir, { recursive: true });
  for (const [f, c] of Object.entries(files)) { const p = path.join(workDir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); }
  if (!files['src/main.ts']) return { ok: false, stage: 'lint', errors: ['missing entry file src/main.ts'] };
  fs.writeFileSync(path.join(workDir, 'tsconfig.json'), JSON.stringify({ extends: path.join(ROOT, 'kit/tsconfig.json'), compilerOptions: { baseUrl: path.join(ROOT, 'kit'), paths: { 'studio-kit': [path.join(ROOT, 'kit/src/index.ts')] }, typeRoots: [path.join(ROOT, 'node_modules/@types')], types: [] }, include: [path.join(workDir, 'src/**/*.ts'), path.join(ROOT, 'kit/src/**/*.ts')] }));
  const tsc = await new Promise(res => { let o = ''; const c = spawn(process.execPath, [require.resolve('typescript/bin/tsc', { paths: [ROOT] }), '-p', path.join(workDir, 'tsconfig.json'), '--noEmit', '--pretty', 'false'], { cwd: workDir }); const t = setTimeout(() => c.kill('SIGKILL'), 120000); c.stdout.on('data', d => o += d); c.stderr.on('data', d => o += d); c.on('close', code => { clearTimeout(t); res({ status: code, stdout: o, stderr: '' }); }); });
  if (tsc.status !== 0) { const lines = (tsc.stdout + tsc.stderr).split('\n').filter(l => /error TS/.test(l)).map(l => l.replace(workDir + '/', '').replace(ROOT + '/', '')); return { ok: false, stage: 'typecheck', errors: lines.slice(0, 25) }; }
  const { build } = require(require.resolve('esbuild', { paths: [ROOT] })); fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true }); const bad = [];
  const guard = { name: 'allowlist', setup(b) { b.onResolve({ filter: /^[^./]/ }, a => { if (a.kind === 'entry-point') return null; if (!ALLOW.some(r => r.test(a.path))) { bad.push(`import of "${a.path}" is not allowed (allowed: studio-kit, three, three/examples/jsm/*, cannon-es, relative files)`); return { path: a.path, external: true }; } return null; }); } };
  try { await build({ entryPoints: [path.join(workDir, 'src/main.ts')], bundle: true, format: 'iife', minify: true, target: 'es2022', outfile: path.join(outDir, 'game.js'), alias: { 'studio-kit': path.join(ROOT, 'kit/src/index.ts') }, nodePaths: [path.join(ROOT, 'node_modules')], legalComments: 'none', logLevel: 'silent', plugins: [guard], absWorkingDir: workDir }); }
  catch (e) { return { ok: false, stage: 'bundle', errors: (e.errors || [{ text: e.message }]).slice(0, 10).map(x => x.text + (x.location ? ` (${x.location.file}:${x.location.line})` : '')) }; }
  if (bad.length) return { ok: false, stage: 'lint', errors: [...new Set(bad)] };
  fs.writeFileSync(path.join(outDir, 'index.html'), HTML(title)); const size = fs.statSync(path.join(outDir, 'game.js')).size; return { ok: true, entry: 'index.html', bytes: size };
}
module.exports = { buildWebTs, lint };
