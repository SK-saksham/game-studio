const crypto = require('crypto');
const db = require('./db');
const { research, detectGenre } = require('./research');
const { design } = require('./designer');
const { build } = require('./templates/games');
const GENRES = require('./genres');
const { complete, extractHtml, provider } = require('./llm');
const { reviewHtml } = require('./review');
const bundles = require('./bundles');
const { runAgent } = require('./agent');
const { hasStarter, buildStarter } = require('./agent/starters');
const { detect } = require('./agent/toolchain');
const os = require('os'), fsx = require('fs'), pathx = require('path');
const agentEnabled = () => provider() && process.env.STUDIO_ENGINE !== 'templates' && (detect().ts || detect().godot);
const INS = 'INSERT INTO versions(game_id,version,html,notes,source,created_at,kind,bytes) VALUES(?,?,?,?,?,?,?,?)';

const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'game';
const id = () => crypto.randomBytes(5).toString('hex');
const jobs = new Map();

async function customCode(prompt, d, research) {
  const sys = 'You are a senior HTML5 game developer. Output ONE complete self-contained HTML file (inline CSS+JS, canvas, no external requests, no fetch/XHR/WebSocket/eval, no libraries). Reply with only the code in a ```html block.';
  const usr = `Build a fully playable, polished game for: "${prompt}"
Design document:\n${JSON.stringify(d, null, 1)}
Open-source reference mechanics: ${JSON.stringify(research.mechanics)}
Requirements: 800x450 canvas scaled to fit the window; keyboard AND touch controls; title screen, score, lives, increasing difficulty, game over + restart; draw all graphics procedurally with canvas (characters from the design: ${d.hero.name} the hero, enemies ${d.enemies.map(e => e.name).join(', ')}); WebAudio beeps for sound. Report scores with: if(window.GameStudio) GameStudio.score(n) when a run ends. Use palette ${JSON.stringify(d.palette)}.`;
  const out = extractHtml(await complete(sys, usr, { maxTokens: 16000, heavy: true }));
  const rev = reviewHtml(out);
  if (!rev.passed || !/<\/html>/i.test(out)) throw new Error('custom code failed checks: ' + rev.problems.join('; '));
  return out;
}

async function generateGame(prompt, log = () => { }) {
  log('Understanding your request and picking a genre');
  const genre = detectGenre(prompt);
  log(`Genre: ${genre}. Searching open-source projects on GitHub and the built-in knowledge base`);
  const res = await research(prompt, genre);
  log(res.repos.length ? `Found ${res.repos.length} open-source references (${res.repos.filter(r => r.reusable).length} permissively licensed)` : 'Using built-in genre knowledge (' + (res.notes[0] || 'no results') + ')');
  log('Designing graphics, characters, mechanics and story');
  const { design: d, mode } = await design(prompt, genre, res);
  log(`Design ready: "${d.title}" (${mode})`);
  let html, source = 'template', agent = null;
  if (agentEnabled()) {
    log('Handing the build to the studio agent (it picks the language/engine, writes, tests and fixes the code)');
    try {
      const tmp = fsx.mkdtempSync(pathx.join(os.tmpdir(), 'studio-'));
      const r = await runAgent({ prompt, genre, research: res, log, buildRoot: tmp });
      if (r.ok) { agent = r; d.title = r.plan.title || d.title; d.tagline = r.plan.tagline || d.tagline; d.agentPlan = { language: r.language, target: r.target, rationale: r.plan.rationale, scope: r.plan.scope, attempts: r.attempts.length }; source = 'agent:' + r.target; log(`Agent build passed all checks after ${r.attempts.length} attempt(s)`); }
      else log('Agent could not produce a passing build (' + (r.error || 'unknown') + '). Falling back to the built-in engines');
    } catch (e) { log('Agent error: ' + e.message.slice(0, 160) + '. Falling back to the built-in engines'); }
  }
  if (!agent && process.env.STUDIO_ENGINE !== 'templates' && hasStarter(genre)) {
    try { const tmp = fsx.mkdtempSync(pathx.join(os.tmpdir(), 'studio-')); const r = await buildStarter(genre, tmp, log); if (r.ok) { agent = r; source = 'agent:web-ts'; d.title = GENRES[genre].starterTitle || d.title; d.tagline = GENRES[genre].starterTagline || d.tagline; d.agentPlan = { language: 'TypeScript', target: 'web-ts', rationale: 'bundled reference game for this genre', scope: GENRES[genre].scope, attempts: 1 }; log('Reference game built and self-tested'); } else log('Reference game failed checks: ' + r.error.slice(0, 140)); } catch (e) { log('Reference game error: ' + e.message.slice(0, 120)); }
  }
  if (agent) { /* multi-file build, stored below */ }
  else if (provider() && GENRES[genre].is3d) log('3D genre: using the built-in three.js engine (lit, shadowed 3D world) with your design');
  else if (provider()) {
    log('Writing custom game code with the LLM');
    try { html = await customCode(prompt, d, res); source = 'llm'; log('Custom code passed automated checks'); }
    catch (e) { log('Custom code rejected (' + e.message.slice(0, 120) + '), using tested template'); }
  }
  if (!html && !agent) { const off = GENRES[genre].offlineAs; log(off ? `No code-writing agent available for ${GENRES[genre].label}: using the closest built-in engine (${off}). Set an LLM API key to get a real ${GENRES[genre].label} game.` : 'Assembling game from the genre engine'); html = build(off ? { ...d, genre: off } : d); }
  const gid = id(); let slug = slugify(d.title); if (db.prepare('SELECT 1 FROM games WHERE slug=?').get(slug)) slug += '-' + gid.slice(0, 3);
  db.prepare(`INSERT INTO games(id,slug,title,tagline,genre,category,age_rating,status,icon_color,design,research,prompt,created_at,target,language) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(gid, slug, d.title, d.tagline, genre, d.category || 'Arcade', d.ageRating || 'E', 'draft', d.iconColor || d.palette.accent, JSON.stringify(d), JSON.stringify(res), prompt, Date.now(), agent ? agent.target : 'template', agent ? agent.language : 'JavaScript');
  let rev;
  if (agent) { const sv = bundles.saveBundle(gid, 1, agent.outDir, agent.files); db.prepare(INS).run(gid, 1, '', 'Initial version generated by SK Game Studio (' + agent.language + ')', source, Date.now(), 'bundle', sv.bytes); rev = bundles.reviewBundle(gid, 1, { target: agent.target }); try { fsx.rmSync(pathx.dirname(agent.outDir), { recursive: true, force: true }); } catch { /* temp */ } }
  else { rev = reviewHtml(html); db.prepare(INS).run(gid, 1, html, 'Initial version generated by SK Game Studio', source, Date.now(), 'html', html.length); }
  log(`Saved as draft. Store review pre-check: ${rev.passed ? 'passed' : 'issues: ' + rev.problems.join('; ')}`);
  act(gid, 'created', 'Game created from your prompt'); return gid;
}

function startJob(prompt) {
  const jid = id(); const job = { id: jid, status: 'running', steps: [], gameId: null, error: null };
  jobs.set(jid, job);
  generateGame(prompt, m => job.steps.push({ at: Date.now(), msg: m })).then(g => { job.gameId = g; job.status = 'done'; }).catch(e => { job.status = 'error'; job.error = e.message; });
  return jid;
}

const act = (gameId, kind, msg) => db.prepare('INSERT INTO activity(game_id,at,kind,msg) VALUES(?,?,?,?)').run(gameId, Date.now(), kind, String(msg).slice(0, 300));
const nextVersion = gameId => db.prepare('SELECT MAX(version) v FROM versions WHERE game_id=?').get(gameId).v + 1;
// The version edits are based on: the one the editor is working on (current_version), which may be older after a restore.
const baseRow = g => db.prepare('SELECT * FROM versions WHERE game_id=? AND version=?').get(g.id, g.current_version) || db.prepare('SELECT * FROM versions WHERE game_id=? ORDER BY version DESC LIMIT 1').get(g.id);
// Every edit becomes a new DRAFT version (the working copy). Players keep getting live_version until the developer releases it.
function saveHtmlVersion(g, html, notes, source) {
  const v = nextVersion(g.id);
  db.prepare(INS).run(g.id, v, html, notes.slice(0, 300), source, Date.now(), 'html', html.length);
  db.prepare('UPDATE games SET current_version=? WHERE id=?').run(v, g.id); act(g.id, 'version', `Saved draft v${v}: ${notes.slice(0, 120)}`); return v;
}

// New version of an existing game from change instructions
async function newVersion(gameId, instruction, log = () => { }) {
  const g = db.prepare('SELECT * FROM games WHERE id=?').get(gameId); if (!g) throw new Error('Game not found');
  const cur = baseRow(g);
  const d = JSON.parse(g.design); let html, source = 'template';
  if (cur.kind === 'bundle') return newBundleVersion(g, cur, instruction, log);
  if (provider() && cur.source === 'llm') { // custom-coded 2D games only
    log('Asking the AI to edit the game code');
    try {
      const out = extractHtml(await complete('You are a senior HTML5 game developer. Return the FULL updated single-file HTML game in one ```html block, no external requests, no fetch/XHR/eval.', `Current game code:\n${cur.html}\n\nChange request: ${instruction}`, { maxTokens: 16000 }));
      if (reviewHtml(out).passed) { html = out; source = 'llm'; }
    } catch (e) { /* fall through */ }
  }
  if (!html) {
    log('Applying the change to the game design and rebuilding');
    const t = instruction.toLowerCase();
    if (/hard|harder|difficult/.test(t)) d.difficulty = Math.min(5, d.difficulty + 1);
    if (/easy|easier/.test(t)) d.difficulty = Math.max(1, d.difficulty - 1);
    const colors = { red: '#ff4d4d', blue: '#4d9bff', green: '#4dff88', purple: '#b366ff', pink: '#ff7eb6', yellow: '#ffd23f', orange: '#ff9f43', cyan: '#38e1ff' };
    for (const [n, c] of Object.entries(colors)) if (t.includes(n)) { d.hero.color = c; d.palette.accent = c; d.palette.item = c; }
    html = build(d);
    db.prepare('UPDATE games SET design=? WHERE id=?').run(JSON.stringify(d), gameId);
  }
  return saveHtmlVersion(g, html, instruction, source);
}
// Visual (no-AI) editor for template games: change difficulty and colours, rebuild instantly.
function designVersion(gameId, patch) {
  const g = db.prepare('SELECT * FROM games WHERE id=?').get(gameId); if (!g) throw new Error('Game not found');
  const cur = baseRow(g); if (cur.kind !== 'html' || cur.source === 'llm') throw new Error('The visual editor works on template games. Use the AI editor for this one.');
  const d = JSON.parse(g.design), hex = /^#[0-9a-f]{6}$/i, notes = [];
  if (patch.difficulty != null) { d.difficulty = Math.max(1, Math.min(5, Math.round(+patch.difficulty) || d.difficulty)); notes.push('difficulty ' + d.difficulty); }
  if (hex.test(patch.heroColor || '')) { d.hero.color = patch.heroColor; notes.push('hero colour'); }
  if (hex.test(patch.accentColor || '')) { d.palette.accent = patch.accentColor; d.palette.item = patch.accentColor; db.prepare('UPDATE games SET icon_color=? WHERE id=?').run(patch.accentColor, gameId); notes.push('accent colour'); }
  if (!notes.length) throw new Error('Nothing to change');
  db.prepare('UPDATE games SET design=? WHERE id=?').run(JSON.stringify(d), gameId);
  return saveHtmlVersion(g, build(d), 'Visual edit: ' + notes.join(', '), 'template');
}
// Change request on an agent-built game: the LLM edits the stored source, then it is rebuilt, self-tested and fixed like a new game.
async function newBundleVersion(g, cur, instruction, log = () => { }) {
  const src = bundles.loadSource(g.id, cur.version); if (!src) throw new Error('Source files for this version are not available');
  if (!provider()) throw new Error('Editing a code-built game needs an LLM API key (set GEMINI_API_KEY)');
  const tmp = fsx.mkdtempSync(pathx.join(os.tmpdir(), 'studio-')); const r = await runAgent({ prompt: g.prompt, buildRoot: tmp, baseFiles: src, changeRequest: instruction, target: g.target, log });
  if (!r.ok) throw new Error('The change could not be built into a working game: ' + r.error);
  const v = nextVersion(g.id); const sv = bundles.saveBundle(g.id, v, r.outDir, r.files); db.prepare(INS).run(g.id, v, '', instruction.slice(0, 300), 'agent:' + r.target, Date.now(), 'bundle', sv.bytes);
  db.prepare('UPDATE games SET current_version=? WHERE id=?').run(v, g.id); act(g.id, 'version', `Saved draft v${v}: ${instruction.slice(0, 120)}`); try { fsx.rmSync(tmp, { recursive: true, force: true }); } catch { /* temp */ } return v;
}
function startUpdateJob(gameId, instruction) {
  const jid = id(); const job = { id: jid, status: 'running', steps: [], gameId, version: null, error: null }; jobs.set(jid, job);
  newVersion(gameId, instruction, m => job.steps.push({ at: Date.now(), msg: m })).then(v => { job.version = v; job.status = 'done'; }).catch(e => { job.status = 'error'; job.error = e.message; });
  return jid;
}
module.exports = { startJob, jobs, newVersion, generateGame, startUpdateJob, designVersion, act };
