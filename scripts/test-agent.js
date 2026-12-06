// Tests the agent loop (plan → write → build → self-test → fix → fallback) with a scripted mock LLM, so no API key is needed.
// NOTE: this proves the plumbing. Quality of real LLM output can only be judged with a real API key.
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const { runAgent } = require('../src/agent'); const { detect } = require('../src/agent/toolchain');
const GOOD_TS = fs.readFileSync(path.join(__dirname, '../kit/showcase/main.ts'), 'utf8');
const block = (f, c) => `=== FILE: ${f} ===\n${c}\n=== END FILE ===\n`;
const mock = (script) => { const calls = []; return { calls, complete: async (sys, user) => { const kind = /technical director|lead designer/.test(sys) ? 'plan' : /fixing a game/.test(sys) ? 'fix' : 'write'; calls.push(kind); return script(kind, calls.filter(c => c === kind).length, user); } }; };
const plan = target => JSON.stringify({ title: 'Mock Quest', tagline: 't', genre: 'adventure', dimension: target === 'godot' ? '2d' : '3d', target, rationale: 'test', scope: ['a', 'b'], coreLoop: 'collect things' });
(async () => {
  const tc = detect(); console.log('toolchain:', { ts: tc.ts, godot: !!tc.godot, playwright: tc.playwright });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-')); const logs = [];
  // 1. TypeScript: type error → runtime error → success
  if (tc.ts) {
    const m = mock((kind, n) => kind === 'plan' ? plan('web-ts') : kind === 'write' ? block('src/main.ts', "import { Game } from 'studio-kit';\nconst x: number = 'oops';\nnew Game({title:'x'}).run();") : n === 1 ? block('src/main.ts', "import { Game } from 'studio-kit';\nconst g = new Game({ title: 'Boom' });\ng.onStart(() => { throw new Error('boom in start'); });\ng.run();") : block('src/main.ts', GOOD_TS));
    const r = await runAgent({ prompt: 'a 3d island exploration game', log: x => logs.push(x), buildRoot: path.join(tmp, 'ts'), llm: m });
    console.log('TS attempts:', r.attempts.map(a => a.stage).join(' → '), '| calls:', m.calls.join(','));
    assert(r.ok, 'ts agent should succeed: ' + r.error); assert.deepStrictEqual(r.attempts.map(a => a.stage), tc.playwright ? ['typecheck', 'selftest', 'ok'] : ['typecheck', 'ok']); assert(fs.existsSync(path.join(r.outDir, 'index.html')));
    // 2. never converges → ok:false so the caller falls back to the built-in template engines
    const bad = mock(kind => kind === 'plan' ? plan('web-ts') : block('src/main.ts', "const x: number = 'still wrong';"));
    const r2 = await runAgent({ prompt: 'x', log: () => { }, buildRoot: path.join(tmp, 'bad'), llm: bad, maxFixes: 2 }); assert(!r2.ok && r2.attempts.length === 3, 'should give up after 3 attempts'); console.log('give-up case OK:', r2.error.slice(0, 90));
    // 3. banned APIs are rejected before building
    const net = mock(kind => kind === 'plan' ? plan('web-ts') : block('src/main.ts', "fetch('https://evil.example/x');"));
    const r3 = await runAgent({ prompt: 'x', log: () => { }, buildRoot: path.join(tmp, 'net'), llm: net, maxFixes: 0 }); assert(!r3.ok && r3.attempts[0].stage === 'lint'); console.log('banned-API case OK');
    // 4. non-file junk from the LLM → retries once then fails cleanly
    const junk = mock(kind => kind === 'plan' ? 'not json' : 'Sure! Here is a game…'); const r4 = await runAgent({ prompt: 'x', log: () => { }, buildRoot: path.join(tmp, 'junk'), llm: junk, maxFixes: 1 }); assert(!r4.ok && /no code files/.test(r4.error)); console.log('junk-output case OK');
  }
  // 5. Godot: parse error → fixed
  if (tc.godot) {
    const m = mock((kind, n) => kind === 'plan' ? plan('godot') : kind === 'write' ? block('main.gd', 'extends Node\nfunc _ready() -> void:\n\tvar n: int = "text"\n') : block('main.gd', fs.readFileSync('/tmp/gt/good2.gd', 'utf8')));
    const r = await runAgent({ prompt: 'a godot tilemap platformer', log: x => logs.push(x), buildRoot: path.join(tmp, 'gd'), llm: m });
    console.log('Godot attempts:', r.attempts.map(a => a.stage).join(' → ')); assert(r.ok, 'godot agent should succeed: ' + r.error); assert.strictEqual(r.target, 'godot'); assert.strictEqual(r.attempts[0].stage, 'script');
  } else console.log('godot not installed: skipped');
  // 6. Router overrides an unavailable choice
  const { resolveTarget } = require('../src/agent/router'); assert.strictEqual(resolveTarget('godot', 'x', { ts: true, godot: null }).target, 'web-ts'); assert.strictEqual(resolveTarget('web-ts', 'x', { ts: false, godot: null }).target, 'template');
  console.log('\nlog sample:\n  ' + logs.slice(0, 14).join('\n  ')); console.log('\nAGENT TESTS PASSED'); fs.rmSync(tmp, { recursive: true, force: true });
})().catch(e => { console.error('FAIL', e); process.exit(1); });
