// Fills the store with DEMO traffic so you can see the analytics dashboards populated.
// Usage: npm run seed  (adds fake installs/sessions/reviews to every published game; safe to delete the game afterwards)
const db = require('../src/db');
const DAY = 86400e3, now = Date.now();
const rnd = (a, b) => a + Math.random() * (b - a), ri = (a, b) => Math.floor(rnd(a, b + 1));
const games = db.prepare("SELECT id,current_version FROM games WHERE status='published'").all();
if (!games.length) { console.log('No published games. Publish one in the Studio first.'); process.exit(0); }
const texts = ['Super fun!', 'Addictive, one more run.', 'Great for short breaks.', 'Too hard at level 3.', 'Love the art style.', 'Controls feel good.', 'Needs more levels.'];
for (const g of games) {
  const pop = rnd(0.6, 1.6), n = Math.round(120 * pop);
  for (let i = 0; i < n; i++) {
    const dev = 'demo_' + g.id + '_' + i, ageDays = Math.floor(Math.pow(Math.random(), 1.6) * 30), first = now - ageDays * DAY - ri(0, DAY * .9);
    db.prepare('INSERT OR IGNORE INTO installs(game_id,device_id,first_at,last_open_at,uninstalled) VALUES(?,?,?,?,?)').run(g.id, dev, first, first, Math.random() < .18 ? 1 : 0);
    db.prepare('INSERT INTO download_events(game_id,device_id,version,at) VALUES(?,?,?,?)').run(g.id, dev, g.current_version, first);
    const returning = Math.random() < .55; const sessionDays = [0]; if (returning) for (let d = 1; d <= ageDays; d++) if (Math.random() < Math.max(.05, .5 * Math.exp(-d / 6))) sessionDays.push(d);
    for (const d of sessionDays) for (let s = 0; s < ri(1, 3); s++) {
      const at = first + d * DAY + ri(0, 3600e3 * 3); if (at > now) continue; const len = Math.round(Math.exp(rnd(3, 6.5)));
      db.prepare('INSERT INTO sessions(id,game_id,device_id,version,started_at,last_beat_at,active_seconds,best_score,ended) VALUES(?,?,?,?,?,?,?,?,1)').run(`${dev}_${d}_${s}_${ri(0, 1e6)}`, g.id, dev, g.current_version, at, at + len * 1000, len, ri(20, 3000));
    }
    if (Math.random() < .12) db.prepare('INSERT OR IGNORE INTO reviews(game_id,device_id,rating,text,at) VALUES(?,?,?,?,?)').run(g.id, dev, Math.random() < .7 ? ri(4, 5) : ri(1, 3), texts[ri(0, texts.length - 1)], first + DAY);
    if (Math.random() < .03) db.prepare('INSERT INTO errors(game_id,version,device_id,message,at) VALUES(?,?,?,?,?)').run(g.id, g.current_version, dev, 'TypeError: demo error', first);
  }
}
console.log('Seeded demo traffic for', games.length, 'game(s). Open Developer Console.');
