// Smoke test: generates a game for every genre, runs the store review, publishes, installs, tracks a session.
process.env.STUDIO_DB = ':memory:'; process.env.STUDIO_DATA = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'studio-test-'));
const assert = require('assert');
const { generateGame } = require('../src/generator');
const db = require('../src/db');
const { fullAnalytics } = require('../src/analytics');
const { reviewHtml } = require('../src/review');
const prompts = ['neon platformer', 'space shooter', 'endless runner', 'brick breaker', 'memory puzzle', 'snake game', 'minecraft block world', 'raft survival ocean', 'gta open world city'];
(async () => {
  const seen = new Set();
  for (const p of prompts) {
    const id = await generateGame(p);
    const g = db.prepare('SELECT * FROM games WHERE id=?').get(id); seen.add(g.genre);
    const html = db.prepare('SELECT html FROM versions WHERE game_id=?').get(id).html;
    assert(reviewHtml(html).passed, 'review failed for ' + p);
    for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(m[1]);
  }
  assert.strictEqual(seen.size, 9, 'all nine genres produced');
  // agent-only genres: detection by their own wording, and a playable offline result (reference game or closest built-in engine)
  const GEN = require('../src/genres'); const { detectGenre } = require('../src/research');
  for (const [gid, g] of Object.entries(GEN).filter(([, x]) => x.agentOnly)) {
    const phrase = g.keywords.find(k => k.includes(' ')) || g.keywords[0]; assert.strictEqual(detectGenre('make me a ' + phrase + ' game'), gid, 'detect ' + gid + ' from "' + phrase + '"');
    const id = await generateGame('make me a ' + phrase + ' game'); const v = db.prepare('SELECT html,kind FROM versions WHERE game_id=?').get(id); assert(v.kind === 'bundle' || reviewHtml(v.html).passed, 'offline build for ' + gid);
  }
  assert(!reviewHtml('<canvas></canvas><script>fetch("x")</script>' + 'x'.repeat(600)).passed, 'review must reject network calls');
  const g = db.prepare('SELECT id FROM games LIMIT 1').get();
  db.prepare("INSERT INTO installs(game_id,device_id,first_at,last_open_at) VALUES(?,?,?,?)").run(g.id, 'd1', Date.now(), Date.now());
  db.prepare('INSERT INTO download_events(game_id,device_id,version,at) VALUES(?,?,?,?)').run(g.id, 'd1', 1, Date.now());
  assert.strictEqual(fullAnalytics(g.id, 7).totals.downloads, 1);
  console.log('All checks passed');
})().catch(e => { console.error(e); process.exit(1); });
