const db = require('./db');
const DAY = 86400e3;
const day = ms => new Date(ms).toISOString().slice(0, 10);

function storeStats(gameId) {
  const dl = db.prepare('SELECT COUNT(*) n FROM download_events WHERE game_id=?').get(gameId).n;
  const active = db.prepare('SELECT COUNT(*) n FROM installs WHERE game_id=? AND uninstalled=0').get(gameId).n;
  const rv = db.prepare('SELECT COUNT(*) n, AVG(rating) a FROM reviews WHERE hidden=0 AND game_id=?').get(gameId);
  const pl = db.prepare('SELECT COUNT(*) n, COALESCE(SUM(active_seconds),0) s FROM sessions WHERE game_id=?').get(gameId);
  const week = db.prepare('SELECT COUNT(*) n FROM download_events WHERE game_id=? AND at>?').get(gameId, Date.now() - 7 * DAY).n;
  return { downloads: dl, activeInstalls: active, ratingAvg: rv.a ? +rv.a.toFixed(2) : null, ratingCount: rv.n, plays: pl.n, playSeconds: pl.s, downloads7d: week };
}

function fullAnalytics(gameId, days = 30) {
  const now = Date.now(), since = now - days * DAY;
  const g = db.prepare('SELECT * FROM games WHERE id=?').get(gameId);
  const sessions = db.prepare('SELECT * FROM sessions WHERE game_id=?').all(gameId);
  const dls = db.prepare('SELECT * FROM download_events WHERE game_id=?').all(gameId);
  const installs = db.prepare('SELECT * FROM installs WHERE game_id=?').all(gameId);
  const reviews = db.prepare('SELECT rating FROM reviews WHERE hidden=0 AND game_id=?').all(gameId);
  const errs = db.prepare('SELECT message, COUNT(*) n, MAX(at) last FROM errors WHERE game_id=? GROUP BY message ORDER BY n DESC LIMIT 8').all(gameId);
  const errSessions = db.prepare('SELECT COUNT(DISTINCT device_id) n FROM errors WHERE game_id=?').get(gameId).n;
  const errCount = db.prepare('SELECT COUNT(*) n FROM errors WHERE game_id=?').get(gameId).n;

  const series = {}; // by day
  for (let i = days - 1; i >= 0; i--) series[day(now - i * DAY)] = { date: day(now - i * DAY), downloads: 0, sessions: 0, playSeconds: 0, dauSet: new Set() };
  dls.forEach(d => { const s = series[day(d.at)]; if (s) s.downloads++; });
  sessions.forEach(s => { const x = series[day(s.started_at)]; if (x) { x.sessions++; x.playSeconds += s.active_seconds; x.dauSet.add(s.device_id); } });
  const daily = Object.values(series).map(s => ({ date: s.date, downloads: s.downloads, sessions: s.sessions, playMinutes: +(s.playSeconds / 60).toFixed(1), dau: s.dauSet.size }));

  const uniq = (arr, from) => new Set(arr.filter(s => s.started_at >= from).map(s => s.device_id)).size;
  const dau = uniq(sessions, now - DAY), wau = uniq(sessions, now - 7 * DAY), mau = uniq(sessions, now - 30 * DAY);

  // retention: share of installs old enough that returned exactly N days after install day
  const byDev = {};
  sessions.forEach(s => (byDev[s.device_id] ||= new Set()).add(day(s.started_at)));
  const ret = n => {
    const cohort = installs.filter(i => now - i.first_at >= n * DAY);
    if (!cohort.length) return null;
    const ok = cohort.filter(i => byDev[i.device_id] && byDev[i.device_id].has(day(i.first_at + n * DAY))).length;
    return +(100 * ok / cohort.length).toFixed(1);
  };

  const totalSeconds = sessions.reduce((a, s) => a + s.active_seconds, 0);
  const players = new Set(sessions.map(s => s.device_id)).size;
  const versionMap = {};
  sessions.forEach(s => { const v = versionMap[s.version] ||= { version: s.version, sessions: 0, playSeconds: 0 }; v.sessions++; v.playSeconds += s.active_seconds; });
  const dist = [1, 2, 3, 4, 5].map(r => ({ stars: r, count: reviews.filter(x => x.rating === r).length }));
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : null;
  const buckets = [['<30s', 0, 30], ['30s-2m', 30, 120], ['2-5m', 120, 300], ['5-15m', 300, 900], ['15m+', 900, 1e9]]
    .map(([label, a, b]) => ({ label, count: sessions.filter(s => s.active_seconds >= a && s.active_seconds < b).length }));
  const uniqueDownloaders = new Set(dls.map(d => d.device_id)).size;

  return {
    game: { id: g.id, title: g.title, status: g.status, version: g.current_version, priceCents: g.price_cents },
    totals: {
      downloads: dls.length, uniqueInstallers: uniqueDownloaders, activeInstalls: installs.filter(i => !i.uninstalled).length,
      uninstallRate: installs.length ? +(100 * installs.filter(i => i.uninstalled).length / installs.length).toFixed(1) : 0,
      sessions: sessions.length, players, playHours: +(totalSeconds / 3600).toFixed(2),
      avgSessionSeconds: sessions.length ? Math.round(totalSeconds / sessions.length) : 0,
      avgPlayMinutesPerPlayer: players ? +(totalSeconds / 60 / players).toFixed(1) : 0,
      sessionsPerPlayer: players ? +(sessions.length / players).toFixed(2) : 0,
      bestScore: sessions.reduce((a, s) => Math.max(a, s.best_score), 0),
      grossRevenue: +(dls.length * g.price_cents / 100).toFixed(2), revenueNote: 'Simulated (virtual store, no real payments).',
      downloads7d: dls.filter(d => d.at > now - 7 * DAY).length, downloadsPrev7d: dls.filter(d => d.at > now - 14 * DAY && d.at <= now - 7 * DAY).length
    },
    engagement: { dau, wau, mau, stickinessPct: mau ? +(100 * dau / mau).toFixed(1) : 0, retentionD1: ret(1), retentionD7: ret(7), retentionD30: ret(30), sessionLength: buckets },
    quality: { ratingAvg: avg ? +avg.toFixed(2) : null, ratingCount: reviews.length, ratingDistribution: dist, errors: errCount, devicesWithErrors: errSessions, crashFreePlayersPct: players ? +(100 * (1 - Math.min(errSessions, players) / players)).toFixed(1) : 100, topErrors: errs, reports: db.prepare('SELECT COUNT(*) n FROM reports WHERE game_id=?').get(gameId).n },
    versions: Object.values(versionMap).sort((a, b) => a.version - b.version), daily, rangeDays: days
  };
}

function portfolio() {
  const games = db.prepare('SELECT id,title,status,price_cents FROM games').all();
  const rows = games.map(g => ({ id: g.id, title: g.title, status: g.status, ...storeStats(g.id) }));
  const sum = k => rows.reduce((a, r) => a + (r[k] || 0), 0);
  return { games: rows, totals: { games: rows.length, published: rows.filter(r => r.status === 'published').length, downloads: sum('downloads'), plays: sum('plays'), playHours: +(sum('playSeconds') / 3600).toFixed(2), activeInstalls: sum('activeInstalls') } };
}
module.exports = { storeStats, fullAnalytics, portfolio };
