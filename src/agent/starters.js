// Offline path: builds a genre's bundled reference game (kit/starters/*) without any LLM, then verifies it like an agent build.
const fs = require('fs'), path = require('path');
const { detect, ROOT } = require('./toolchain'); const { buildWebTs } = require('./builders/webts'); const { selfTest } = require('./selftest');
const GENRES = require('../genres');
const hasStarter = id => !!(GENRES[id] && GENRES[id].starter && detect().ts && fs.existsSync(path.join(ROOT, GENRES[id].starter)));
async function buildStarter(id, buildRoot, log = () => { }) {
  const bp = GENRES[id], src = fs.readFileSync(path.join(ROOT, bp.starter), 'utf8'), files = { 'src/main.ts': src }; const work = path.join(buildRoot, 'work'), out = path.join(buildRoot, 'out');
  log(`Building the bundled ${bp.label} reference game (TypeScript, three.js)`); const b = await buildWebTs(files, work, out, bp.label); if (!b.ok) return { ok: false, error: b.errors.join('; ') };
  const st = await selfTest(out, { target: 'web-ts', shotDir: path.join(buildRoot, 'shots'), seconds: 4 }); if (!st.ok) return { ok: false, error: st.problems.join('; ') };
  return { ok: true, target: 'web-ts', language: 'TypeScript', files, outDir: out, entry: 'index.html', bytes: b.bytes, plan: { title: null, rationale: 'bundled reference game', scope: bp.scope }, attempts: [{ n: 1, stage: 'ok', errors: [] }] };
}
module.exports = { hasStarter, buildStarter };
