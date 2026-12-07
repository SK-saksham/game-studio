// The studio agent: LLM plans the game and picks the language/engine, writes the code, builds it, self-tests it in a headless browser, and fixes it until it works.
const fs = require('fs'), path = require('path');
const { detect } = require('./toolchain');
const { resolveTarget } = require('./router');
const { parseFiles, stripFence } = require('./parse');
const P = require('./prompts');
const { selfTest } = require('./selftest');
const GENRES = require('../genres');
const { buildWebTs } = require('./builders/webts');
const { buildGodot } = require('./builders/godot');
const tryJson = t => { try { const s = stripFence(t), a = s.indexOf('{'), b = s.lastIndexOf('}'); return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };
const EXTS = { 'web-ts': ['.ts', '.md'], godot: ['.gd', '.md'] };
const clip = (s, n) => s.length > n ? s.slice(0, n) + '\n…(truncated)' : s;
function filesContext(files, errors, budget = 70000, focus = false) {
  const mentioned = f => errors.some(e => e.includes(f));
  if (focus && errors.some(e => Object.keys(files).some(f => e.includes(f)))) { // fix rounds: send broken files in full, others as a short head only (faster, cheaper)
    let o = ''; for (const n of Object.keys(files)) o += `=== FILE: ${n} ===\n${mentioned(n) ? clip(files[n], 40000) : clip(files[n], 1200)}\n=== END FILE ===\n`; return o;
  } const names = Object.keys(files).sort((a, b) => mentioned(b) - mentioned(a)); let out = '', left = budget;
  for (const n of names) { const c = clip(files[n], Math.max(3000, Math.min(left, 40000))); left -= c.length; out += `=== FILE: ${n} ===\n${c}\n=== END FILE ===\n`; }
  return out;
}
function defaultPlan(prompt, rt) { const t = prompt.replace(/\s+/g, ' ').trim().slice(0, 60); return { title: t.replace(/\b\w/g, c => c.toUpperCase()) || 'New Game', tagline: 'Built by AI Game Studio', genre: 'custom', dimension: rt.target === 'godot' ? '2d' : '3d', target: rt.target, language: rt.target === 'godot' ? 'GDScript' : 'TypeScript', rationale: rt.why, visualStyle: 'stylised, colourful', mechanics: [], entities: [], scope: [], controls: 'WASD / arrows / mouse', coreLoop: prompt, winLose: 'Score as high as you can' }; }
/**
 * @param o.llm  object with async complete(system,user,opts) -> text  (default: real client; tests inject a mock)
 * @returns result object; result.ok === false means the caller should fall back to a built-in template engine
 */
async function runAgent(o) {
  const { prompt, genre, research = {}, log = () => { }, buildRoot, maxFixes = +(process.env.STUDIO_MAX_FIXES || 3), llm = require('../llm') } = o;
  const bp = genre ? GENRES[genre] : null; let starterSrc = ''; if (bp && bp.starter) { try { starterSrc = fs.readFileSync(path.join(__dirname, '..', '..', bp.starter), 'utf8'); } catch { /* optional */ } }
  const tc = detect(), attempts = [], res = { ok: false, attempts }; fs.mkdirSync(buildRoot, { recursive: true });
  const work = path.join(buildRoot, 'work'), out = path.join(buildRoot, 'out'), shots = path.join(buildRoot, 'shots');
  const genOpts = { maxTokens: 32000, heavy: true, onProgress: (() => { let last = 0; return n => { if (n - last > 8000) { last = n; log(`Writing code… ${Math.round(n / 1000)}k characters`); } }; })() };
  const refs = (research.repos || []).slice(0, 6).map(r => `${r.name || r.full_name} (${r.license || '?'}): ${r.description || ''}`).join('\n'), mech = JSON.stringify(research.mechanics || []).slice(0, 1500);
  if (o.baseFiles) { // edit an existing game: skip planning, apply the change request, then rebuild/test/fix as usual
    const tg = o.target === 'godot' ? 'godot' : 'web-ts'; res.target = tg; res.language = tg === 'godot' ? 'GDScript' : 'TypeScript'; res.plan = { ...defaultPlan(prompt, { target: tg, why: '' }), title: prompt.slice(0, 60) };
    log('Applying your change request to the existing code'); const txt = await llm.complete(P.FIX_SYS(tg), `This is a finished, working game. Apply this change request and keep everything else working:\n"${o.changeRequest}"\n\nCurrent files:\n${filesContext(o.baseFiles, [])}\n\nReturn the changed files.`, { maxTokens: 32000, heavy: true });
    const p = parseFiles(txt || '', { exts: EXTS[tg] }); if (!Object.keys(p.files).length) { res.error = 'LLM returned no changed files'; return res; }
    return loop({ ...o.baseFiles, ...p.files }, tg, res.plan);
  }
  // 1. Plan + language choice
  log('Planning the game and choosing the best language/engine for it');
  let plan = null; try { plan = tryJson(await llm.complete(P.PLAN_SYS, `Game request: "${prompt}"\n\nAvailable build targets on this server: ${[tc.ts && 'web-ts', tc.godot && 'godot'].filter(Boolean).join(', ') || 'none'}.\nGenre knowledge: ${mech}\nOpen-source references found:\n${refs || '(none)'}${P.blueprintText(genre, bp, '')}`, { maxTokens: 4000 })); } catch (e) { log('Planner call failed: ' + e.message.slice(0, 120)); }
  const rt = resolveTarget((plan && plan.target) || (bp && bp.target), prompt, tc);
  if (rt.target === 'template') { res.error = rt.why; return res; }
  plan = { ...defaultPlan(prompt, rt), ...(plan || {}), target: rt.target, language: rt.target === 'godot' ? 'GDScript' : 'TypeScript' }; res.plan = plan; res.target = rt.target; res.language = plan.language;
  log(`Language/engine: ${plan.language} on ${rt.target === 'godot' ? 'Godot 4 (WebAssembly)' : 'three.js + studio-kit (WebGL)'}${rt.why ? ' (' + rt.why + ')' : plan.rationale ? ': ' + plan.rationale : ''}`);
  const build = (files) => rt.target === 'godot' ? buildGodot(files, work, out, plan.title) : buildWebTs(files, work, out, plan.title);
  const sys = rt.target === 'godot' ? P.GD_SYS : P.TS_SYS();
  // 2. Write
  log(`Writing ${plan.language} code with the LLM`);
  const writeUser = `Create this game.\n\nPlan:\n${JSON.stringify(plan, null, 1)}\n\nOriginal request: "${prompt}"\n${refs ? 'Open-source projects for inspiration (do not copy code, learn mechanics): \n' + refs + '\n' : ''}Implement every item in "scope".${P.blueprintText(genre, bp, rt.target === 'web-ts' ? starterSrc : '')}\nWrite the complete code now.`;
  let files = {}; for (let t = 0; t < 2 && !Object.keys(files).length; t++) { const txt = await llm.complete(sys, t ? writeUser + '\n\nIMPORTANT: your last reply had no valid file blocks. Reply with ONLY === FILE: … === blocks.' : writeUser, genOpts); const p = parseFiles(txt || '', { exts: EXTS[rt.target] }); files = p.files; if (p.problems.length) log('Ignored: ' + p.problems.slice(0, 3).join('; ')); }
  if (!Object.keys(files).length) { res.error = 'LLM returned no code files'; return res; }
  return loop(files, rt.target, plan);
  // 3. Build → test → fix loop
  async function loop(files, target, plan) {
    const rt = { target };
    const build = (f) => target === 'godot' ? buildGodot(f, work, out, plan.title) : buildWebTs(f, work, out, plan.title);
  let lastCriticOk = null;
  for (let n = 0; n <= maxFixes; n++) {
    log(n ? `Build attempt ${n + 1}: compiling` : 'Compiling');
    const b = await build(files);
    let problems = null, stage = null;
    if (!b.ok) { stage = b.stage; problems = b.errors; log(`Build failed at ${b.stage}: ${b.errors.length} problem(s)`); }
    else {
      log(`Build OK (${(b.bytes / 1024).toFixed(0)} KB). Running it in a headless browser`);
      const st = await selfTest(out, { target: rt.target, shotDir: shots, seconds: 5 }); res.selftest = st; res.screenshots = st.screenshots;
      if (st.skipped) log(st.warnings[0]);
      if (!st.ok) { stage = 'selftest'; problems = st.problems; log('Self-test found problems: ' + st.problems.slice(0, 2).join(' | ')); }
      else {
        log('Self-test passed' + (st.warnings.length ? ' (' + st.warnings[0] + ')' : ''));
        if (o.critic ?? process.env.STUDIO_CRITIC === '1') {
          const crit = await criticize(llm, plan, st.screenshots);
          if (crit && crit.score < 6 && n < maxFixes) { stage = 'critic'; problems = [`Visual QA scored ${crit.score}/10: ` + (crit.problems || []).join('; '), ...(crit.fixes || [])]; log('Visual critic asked for improvements: ' + problems[0].slice(0, 140)); }
          else if (crit) { lastCriticOk = crit; log(`Visual critic score ${crit.score}/10`); }
        }
      }
    }
    attempts.push({ n: n + 1, stage: stage || 'ok', errors: (problems || []).slice(0, 8) });
    if (!problems) { Object.assign(res, { ok: true, files, outDir: out, entry: b.entry, bytes: b.bytes, critic: lastCriticOk }); return res; }
    if (n === maxFixes) break;
    log(`Asking the LLM to fix ${problems.length} problem(s)`);
    const txt = await llm.complete(P.FIX_SYS(rt.target), `Game: ${plan.title} — ${plan.coreLoop}\nStage that failed: ${stage}\nProblems:\n${problems.map(p => '- ' + p).join('\n')}\n\nCurrent files:\n${filesContext(files, problems, 70000, true)}\n\nReturn only the files you changed, complete.`, { ...genOpts, maxTokens: 20000 });
    const p = parseFiles(txt || '', { exts: EXTS[rt.target] }); if (!Object.keys(p.files).length) { log('Fix reply had no files'); continue; }
    files = { ...files, ...p.files };
  }
  res.error = `could not get a working build after ${attempts.length} attempts (${attempts[attempts.length - 1].stage}: ${(attempts[attempts.length - 1].errors[0] || '').slice(0, 160)})`; res.files = files; return res;
  }
}
async function criticize(llm, plan, shots) {
  try {
    const imgs = (shots || []).filter(f => /play|start/.test(f)).slice(-2).map(f => ({ mime: 'image/png', b64: fs.readFileSync(f).toString('base64') })); if (!imgs.length) return null;
    return tryJson(await llm.complete(P.CRITIC_SYS, `Design brief: ${plan.title}: ${plan.coreLoop}. Visual style: ${plan.visualStyle}. Scope: ${(plan.scope || []).join('; ')}`, { maxTokens: 1500, images: imgs }));
  } catch { return null; }
}
module.exports = { runAgent, filesContext };
