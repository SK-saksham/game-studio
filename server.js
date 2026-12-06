const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
try { for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2]; } } catch (e) { }
const db = require('./src/db');
const { startJob, jobs, newVersion, startUpdateJob, designVersion, act } = require('./src/generator');
const { storeStats, fullAnalytics, portfolio } = require('./src/analytics');
const { reviewHtml } = require('./src/review');
const { provider } = require('./src/llm');
const PORT = +process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };
const uid = () => crypto.randomBytes(8).toString('hex');
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const send = (res, code, body, headers = {}) => { const j = typeof body === 'object' && !Buffer.isBuffer(body); res.writeHead(code, { 'content-type': j ? 'application/json' : 'text/plain', ...headers }); res.end(j ? JSON.stringify(body) : body); };
const readBody = req => new Promise((ok, no) => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e6) { no(new Error('too large')); req.destroy(); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { ok({}); } }); });
const originOf = req => (String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || 'http') + '://' + req.headers.host; // behind Render's proxy the public scheme is https
// ---- admin login (protects the Studio and Developer Console on a public deployment) ----
const ADMIN = process.env.ADMIN_PASSWORD || '', IS_RENDER = !!process.env.RENDER;
const SECRET = process.env.SESSION_SECRET || ADMIN;
const adminToken = () => crypto.createHmac('sha256', SECRET).update('sk-admin-v1').digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const cookieOf = (req, n) => { const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + n + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : ''; };
const isAdmin = req => !ADMIN || (SECRET && safeEq(cookieOf(req, 'sk_admin'), adminToken()));
const fails = new Map(); // ip -> [timestamps] (simple brute-force limiter)
const liveV = g => g.live_version || g.current_version;
const gameCard = g => ({ id: g.id, slug: g.slug, title: g.title, tagline: g.tagline, genre: g.genre, category: g.category, ageRating: g.age_rating, status: g.status, target: g.target || 'template', language: g.language || 'JavaScript', priceCents: g.price_cents, iconColor: g.icon_color, version: liveV(g), publishedAt: g.published_at, ...storeStats(g.id) });

const bundles = require('./src/bundles');
function playPage(g, deviceId, preview, host, ver) {
  const pv = ver || (preview ? g.current_version : liveV(g));
  const v = db.prepare('SELECT html,kind FROM versions WHERE game_id=? AND version=?').get(g.id, pv);
  const cfg = `<script>window.__GS=${JSON.stringify({ gameId: g.id, version: pv, deviceId, preview, api: host })}</script><script src="${host}/sdk.js"></script>`;
  let h = v.kind === 'bundle' ? bundles.readEntry(g.id, pv) : v.html;
  if (v.kind === 'bundle') h = h.replace(/<head[^>]*>/i, m => m + `<base href="${host}/g/${g.id}/${pv}/">`);
  const i = h.search(/<head[^>]*>/i);
  if (i >= 0) { const m = h.match(/<head[^>]*>/i)[0]; return h.replace(m, m + cfg); }
  return cfg + h;
}

async function api(req, res, url) {
  const p = url.pathname, m = req.method, q = url.searchParams;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (m === 'OPTIONS') return send(res, 204, '', cors);
  if (p === '/api/login' && m === 'POST') {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim(), now = Date.now(), recent = (fails.get(ip) || []).filter(t => now - t < 60000);
    if (recent.length >= 5) return send(res, 429, { error: 'Too many attempts. Wait a minute.' });
    const b = await readBody(req);
    if (!ADMIN) return send(res, 200, { ok: 1, open: true });
    if (!safeEq(b.password || '', ADMIN)) { recent.push(now); fails.set(ip, recent); return send(res, 401, { error: 'Wrong password.' }); }
    return send(res, 200, { ok: 1 }, { 'set-cookie': `sk_admin=${adminToken()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${originOf(req).startsWith('https') ? '; Secure' : ''}` });
  }
  if (p === '/api/logout' && m === 'POST') return send(res, 200, { ok: 1 }, { 'set-cookie': 'sk_admin=; Path=/; HttpOnly; Max-Age=0' });
  if (p === '/api/whoami') return send(res, 200, { admin: isAdmin(req), protected: !!ADMIN });
  if (p === '/api/generate' || p.startsWith('/api/jobs/') || p.startsWith('/api/dev/')) {
    if (!ADMIN && IS_RENDER) return send(res, 503, { error: 'Set the ADMIN_PASSWORD environment variable on Render to use the Studio and Developer Console.' });
    if (!isAdmin(req)) return send(res, 401, { error: 'Admin login required.', login: true });
  }
  const body = m === 'POST' || m === 'PATCH' || m === 'PUT' ? await readBody(req) : {};
  let r;

  // ---------- SDK (called from inside games) ----------
  if (p === '/api/sdk/start' && m === 'POST') {
    const g = db.prepare('SELECT id,status FROM games WHERE id=?').get(body.gameId);
    if (!g || g.status !== 'published' && g.status !== 'unlisted') return send(res, 404, { error: 'not playable' }, cors);
    const sid = uid(), now = Date.now(), dev = String(body.deviceId || '').slice(0, 40);
    db.prepare('INSERT INTO sessions(id,game_id,device_id,version,started_at,last_beat_at) VALUES(?,?,?,?,?,?)').run(sid, g.id, dev, +body.version || 1, now, now);
    db.prepare('UPDATE installs SET last_open_at=? WHERE game_id=? AND device_id=?').run(now, g.id, dev);
    return send(res, 200, { sid }, cors);
  }
  if (p === '/api/sdk/beat' && m === 'POST') {
    const s = db.prepare('SELECT * FROM sessions WHERE id=?').get(body.sid);
    if (!s) return send(res, 404, {}, cors);
    const now = Date.now(), maxAdd = Math.ceil((now - s.last_beat_at) / 1000) + 2; // can't claim more time than has elapsed
    const add = clamp(Math.round(+body.seconds || 0), 0, maxAdd);
    db.prepare('UPDATE sessions SET active_seconds=active_seconds+?, last_beat_at=?, best_score=MAX(best_score,?) WHERE id=?').run(add, now, clamp(+body.score || 0, 0, 1e9), s.id);
    return send(res, 200, { ok: 1 }, cors);
  }
  if (p === '/api/sdk/error' && m === 'POST') {
    db.prepare('INSERT INTO errors(game_id,version,device_id,message,at) VALUES(?,?,?,?,?)').run(String(body.gameId), +body.version || 0, String(body.deviceId || '').slice(0, 40), String(body.message || '').slice(0, 300), Date.now());
    return send(res, 200, { ok: 1 }, cors);
  }

  // ---------- Studio ----------
  if (p === '/api/status') return send(res, 200, { llm: provider() || 'offline' });
  if (p === '/api/generate' && m === 'POST') {
    const prompt = String(body.prompt || '').trim().slice(0, 1000);
    if (prompt.length < 3) return send(res, 400, { error: 'Describe the game you want.' });
    return send(res, 200, { jobId: startJob(prompt) });
  }
  if ((r = p.match(/^\/api\/jobs\/(\w+)$/))) { const j = jobs.get(r[1]); return j ? send(res, 200, j) : send(res, 404, { error: 'no such job' }); }

  // ---------- Store (public) ----------
  if (p === '/api/store' && m === 'GET') {
    const term = (q.get('q') || '').toLowerCase(), cat = q.get('category'), sort = q.get('sort') || 'top';
    let rows = db.prepare("SELECT * FROM games WHERE status='published'").all().map(gameCard);
    if (term) rows = rows.filter(g => (g.title + ' ' + g.tagline + ' ' + g.genre).toLowerCase().includes(term));
    if (cat && cat !== 'All') rows = rows.filter(g => g.category === cat);
    const sorters = { top: (a, b) => b.downloads - a.downloads, new: (a, b) => b.publishedAt - a.publishedAt, rated: (a, b) => (b.ratingAvg || 0) - (a.ratingAvg || 0), trending: (a, b) => b.downloads7d - a.downloads7d };
    rows.sort(sorters[sort] || sorters.top);
    return send(res, 200, { games: rows, categories: ['All', ...new Set(db.prepare("SELECT category FROM games WHERE status='published'").all().map(x => x.category))] });
  }
  if ((r = p.match(/^\/api\/store\/(\w+)$/)) && m === 'GET') {
    const g = db.prepare("SELECT * FROM games WHERE id=? AND status IN ('published','unlisted')").get(r[1]);
    if (!g) return send(res, 404, { error: 'not found' });
    const d = JSON.parse(g.design);
    const reviews = db.prepare('SELECT id,rating,text,at,reply FROM reviews WHERE hidden=0 AND game_id=? ORDER BY at DESC LIMIT 30').all(g.id);
    const v = db.prepare('SELECT version,notes,created_at FROM versions WHERE game_id=? AND version<=? ORDER BY version DESC').all(g.id, liveV(g));
    return send(res, 200, { ...gameCard(g), description: g.description, tags: g.tags, maintenance: !!g.maintenance, story: d.story, controls: d.controls, hero: d.hero, enemies: d.enemies, reviews, versions: v });
  }
  if ((r = p.match(/^\/api\/store\/(\w+)\/install$/)) && m === 'POST') {
    const g = db.prepare("SELECT * FROM games WHERE id=? AND status IN ('published','unlisted')").get(r[1]);
    if (!g) return send(res, 404, { error: 'not available' });
    const dev = String(body.deviceId || '').slice(0, 40); if (!dev) return send(res, 400, { error: 'deviceId required' });
    const now = Date.now(), ex = db.prepare('SELECT * FROM installs WHERE game_id=? AND device_id=?').get(g.id, dev);
    if (ex && !ex.uninstalled) return send(res, 200, { installed: true, already: true });
    if (!ex) db.prepare('INSERT INTO installs(game_id,device_id,first_at,last_open_at) VALUES(?,?,?,?)').run(g.id, dev, now, now);
    else db.prepare('UPDATE installs SET uninstalled=0 WHERE game_id=? AND device_id=?').run(g.id, dev);
    db.prepare('INSERT INTO download_events(game_id,device_id,version,at) VALUES(?,?,?,?)').run(g.id, dev, liveV(g), now);
    return send(res, 200, { installed: true });
  }
  if ((r = p.match(/^\/api\/store\/(\w+)\/uninstall$/)) && m === 'POST') { db.prepare('UPDATE installs SET uninstalled=1 WHERE game_id=? AND device_id=?').run(r[1], String(body.deviceId)); return send(res, 200, { ok: 1 }); }
  if ((r = p.match(/^\/api\/store\/(\w+)\/review$/)) && m === 'POST') {
    const dev = String(body.deviceId || ''), rating = clamp(Math.round(+body.rating), 1, 5);
    if (!db.prepare('SELECT 1 FROM installs WHERE game_id=? AND device_id=?').get(r[1], dev)) return send(res, 403, { error: 'Install the game to review it.' });
    db.prepare('INSERT INTO reviews(game_id,device_id,rating,text,at) VALUES(?,?,?,?,?) ON CONFLICT(game_id,device_id) DO UPDATE SET rating=excluded.rating,text=excluded.text,at=excluded.at').run(r[1], dev, rating, String(body.text || '').slice(0, 500), Date.now());
    return send(res, 200, { ok: 1 });
  }
  if ((r = p.match(/^\/api\/store\/(\w+)\/report$/)) && m === 'POST') { db.prepare('INSERT INTO reports(game_id,reason,at) VALUES(?,?,?)').run(r[1], String(body.reason || '').slice(0, 300), Date.now()); return send(res, 200, { ok: 1 }); }
  if (p === '/api/library') {
    const rows = db.prepare("SELECT g.* FROM installs i JOIN games g ON g.id=i.game_id WHERE i.device_id=? AND i.uninstalled=0 AND g.status IN ('published','unlisted')").all(q.get('device') || '');
    return send(res, 200, { games: rows.map(gameCard) });
  }

  // ---------- Developer console / Game Manager ----------
  const reviewVersion = (g, v) => { const row = db.prepare('SELECT html,kind FROM versions WHERE game_id=? AND version=?').get(g.id, v); if (!row) return { passed: false, problems: ['Version not found.'] }; return row.kind === 'bundle' ? bundles.reviewBundle(g.id, v, { target: g.target }) : reviewHtml(row.html); };
  const HEX = /^#[0-9a-f]{6}$/i;
  if (p === '/api/dev/overview') return send(res, 200, portfolio());
  if (p === '/api/dev/games' && m === 'GET') return send(res, 200, { games: db.prepare('SELECT * FROM games ORDER BY created_at DESC').all().map(g => ({ ...gameCard(g), draftChanges: g.current_version !== liveV(g) })) });
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)$/))) {
    const g = db.prepare('SELECT * FROM games WHERE id=?').get(r[1]); if (!g) return send(res, 404, { error: 'not found' });
    if (m === 'GET') {
      const rows = db.prepare('SELECT version,notes,source,created_at,kind,bytes FROM versions WHERE game_id=? ORDER BY version DESC').all(g.id);
      const base = db.prepare('SELECT source,kind FROM versions WHERE game_id=? AND version=?').get(g.id, g.current_version) || {};
      return send(res, 200, { ...gameCard(g), version: g.current_version, liveVersion: g.live_version || null, description: g.description || '', tags: g.tags || '', maintenance: !!g.maintenance, maintenanceMsg: g.maintenance_msg || '', visualEditor: base.kind === 'html' && base.source !== 'llm', design: JSON.parse(g.design), research: JSON.parse(g.research), prompt: g.prompt, versions: rows, reviewCheck: reviewVersion(g, g.current_version) });
    }
    if (m === 'PATCH') {
      const set = (col, val) => db.prepare(`UPDATE games SET ${col}=? WHERE id=?`).run(val, g.id), changed = [];
      if (body.title != null && String(body.title).trim()) { set('title', String(body.title).trim().slice(0, 60)); changed.push('title'); }
      if (body.tagline != null) { set('tagline', String(body.tagline).slice(0, 120)); changed.push('tagline'); }
      if (body.description != null) { set('description', String(body.description).slice(0, 1500)); changed.push('description'); }
      if (body.tags != null) { set('tags', String(body.tags).split(',').map(t => t.trim().toLowerCase().replace(/[^a-z0-9 -]/g, '')).filter(Boolean).slice(0, 8).join(',')); changed.push('tags'); }
      if (body.category != null && String(body.category).trim()) { set('category', String(body.category).trim().slice(0, 30)); changed.push('category'); }
      if (['E', 'E10', 'T'].includes(body.ageRating)) { set('age_rating', body.ageRating); changed.push('age rating'); }
      if (body.priceCents != null) { set('price_cents', clamp(Math.round(+body.priceCents) || 0, 0, 99999)); changed.push('price'); }
      if (HEX.test(body.iconColor || '')) { set('icon_color', body.iconColor); changed.push('icon colour'); }
      if (body.slug != null && body.slug !== g.slug) {
        const sl = String(body.slug).toLowerCase();
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(sl) || sl.length < 3 || sl.length > 40) return send(res, 400, { error: 'Web address must be 3-40 characters: lowercase letters, numbers and hyphens.' });
        if (db.prepare('SELECT 1 FROM games WHERE slug=? AND id<>?').get(sl, g.id)) return send(res, 409, { error: 'That web address is already taken.' });
        set('slug', sl); changed.push('web address');
      }
      if (body.maintenance != null) { set('maintenance', body.maintenance ? 1 : 0); changed.push(body.maintenance ? 'maintenance ON' : 'maintenance OFF'); }
      if (body.maintenanceMsg != null) set('maintenance_msg', String(body.maintenanceMsg).slice(0, 200));
      if (changed.length) act(g.id, 'settings', 'Updated ' + changed.join(', '));
      return send(res, 200, { ok: 1 });
    }
    if (m === 'DELETE') { for (const t of ['versions', 'installs', 'download_events', 'sessions', 'reviews', 'errors', 'reports', 'activity']) db.prepare(`DELETE FROM ${t} WHERE game_id=?`).run(g.id); bundles.removeBundles(g.id); db.prepare('DELETE FROM games WHERE id=?').run(g.id); return send(res, 200, { ok: 1 }); }
  }
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/status$/)) && m === 'POST') {
    const g = db.prepare('SELECT * FROM games WHERE id=?').get(r[1]); if (!g) return send(res, 404, { error: 'not found' });
    const want = body.status;
    if (!['published', 'unlisted', 'draft', 'suspended'].includes(want)) return send(res, 400, { error: 'bad status' });
    if (want === 'published' || want === 'unlisted') {
      // Going live from a draft ships the working version; an already-live game keeps its live version until you release a new one.
      const wasLive = g.status === 'published' || g.status === 'unlisted', ship = wasLive ? liveV(g) : g.current_version;
      const rev = reviewVersion(g, ship);
      if (!rev.passed) return send(res, 422, { error: 'Rejected by automated store review', problems: rev.problems });
      db.prepare('UPDATE games SET status=?, live_version=?, published_at=COALESCE(published_at,?) WHERE id=?').run(want, ship, Date.now(), g.id);
      act(g.id, 'publish', want === 'published' ? `Published v${ship} to the Playstore` : `Set to unlisted (v${ship}, link only)`);
    } else { db.prepare('UPDATE games SET status=? WHERE id=?').run(want, g.id); act(g.id, 'publish', want === 'draft' ? 'Unpublished (back to draft)' : 'Status set to ' + want); }
    return send(res, 200, { ok: 1, status: want });
  }
  // Release a version to players (default: the working draft). Reviewed first, like a store update.
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/(?:release|rollback)$/)) && m === 'POST') {
    const g = db.prepare('SELECT * FROM games WHERE id=?').get(r[1]); if (!g) return send(res, 404, { error: 'not found' });
    const v = +body.version || g.current_version; if (!db.prepare('SELECT 1 FROM versions WHERE game_id=? AND version=?').get(g.id, v)) return send(res, 404, { error: 'No such version' });
    const rev = reviewVersion(g, v); if (!rev.passed) return send(res, 422, { error: 'Rejected by automated store review', problems: rev.problems });
    const was = liveV(g); db.prepare('UPDATE games SET live_version=? WHERE id=?').run(v, g.id);
    act(g.id, 'release', v < was ? `Rolled live game back from v${was} to v${v}` : `Released v${v} to players`); return send(res, 200, { ok: 1, liveVersion: v });
  }
  // Make an older version the working draft (to keep editing from it, or compare)
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/restore$/)) && m === 'POST') {
    if (!db.prepare('SELECT 1 FROM versions WHERE game_id=? AND version=?').get(r[1], +body.version)) return send(res, 404, { error: 'No such version' });
    db.prepare('UPDATE games SET current_version=? WHERE id=?').run(+body.version, r[1]); act(r[1], 'version', `Working draft set to v${+body.version}`); return send(res, 200, { ok: 1 });
  }
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/update$/)) && m === 'POST') { // synchronous (waits for the build)
    if (!body.instruction) return send(res, 400, { error: 'instruction required' });
    return send(res, 200, { version: await newVersion(r[1], String(body.instruction).slice(0, 1000)) });
  }
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/update-job$/)) && m === 'POST') { // background job with progress
    if (!body.instruction) return send(res, 400, { error: 'instruction required' });
    if (!db.prepare('SELECT 1 FROM games WHERE id=?').get(r[1])) return send(res, 404, { error: 'not found' });
    return send(res, 200, { jobId: startUpdateJob(r[1], String(body.instruction).slice(0, 1000)) });
  }
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/design$/)) && m === 'POST') { try { return send(res, 200, { version: designVersion(r[1], body) }); } catch (e) { return send(res, 400, { error: e.message }); } }
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/health$/))) {
    const g = db.prepare('SELECT * FROM games WHERE id=?').get(r[1]); if (!g) return send(res, 404, { error: 'not found' });
    const lv = liveV(g), rev = reviewVersion(g, lv), wk = Date.now() - 7 * 864e5;
    const players = db.prepare('SELECT COUNT(DISTINCT device_id) n FROM sessions WHERE game_id=? AND started_at>?').get(g.id, wk).n, errDev = db.prepare('SELECT COUNT(DISTINCT device_id) n FROM errors WHERE game_id=? AND at>?').get(g.id, wk).n;
    const rv = db.prepare('SELECT COUNT(*) n, AVG(rating) a FROM reviews WHERE hidden=0 AND game_id=?').get(g.id), unanswered = db.prepare("SELECT COUNT(*) n FROM reviews WHERE hidden=0 AND (reply IS NULL OR reply='') AND game_id=?").get(g.id).n;
    const items = [
      { id: 'review', ok: rev.passed, label: 'Passes automated store review', fix: rev.passed ? '' : rev.problems.join('; '), section: 'versions' },
      { id: 'title', ok: (g.title || '').trim().length >= 3, label: 'Has a title', fix: 'Add a title in Store listing.', section: 'listing' },
      { id: 'tagline', ok: (g.tagline || '').length >= 10, label: 'Has a tagline (10+ characters)', fix: 'Add a one-line pitch in Store listing.', section: 'listing' },
      { id: 'desc', ok: (g.description || '').length >= 60, label: 'Has a description (60+ characters)', fix: 'Describe the game so players know what to expect.', section: 'listing' },
      { id: 'tags', ok: (g.tags || '').split(',').filter(Boolean).length >= 2, label: 'Has at least 2 search tags', fix: 'Tags help players find the game in search.', section: 'listing' },
      { id: 'draft', ok: g.current_version === lv, label: g.current_version === lv ? 'Players have the latest version' : `Unreleased changes (draft v${g.current_version}, live v${lv})`, fix: 'Preview the draft, then release it.', section: 'versions', warn: true },
      { id: 'crash', ok: !players || errDev / players < 0.05, label: players ? `Crash-free players (${(100 * (1 - errDev / players)).toFixed(1)}% in 7 days)` : 'Crash-free players (no plays in 7 days)', fix: 'Open Quality to see the top errors, then ask the AI editor to fix them.', section: 'quality' },
      { id: 'rating', ok: rv.n < 5 || rv.a >= 3.5, label: rv.n ? `Player rating ${rv.a.toFixed(1)} from ${rv.n} reviews` : 'Player rating (no reviews yet)', fix: 'Read the reviews and ship an update.', section: 'reviews' },
      { id: 'reply', ok: unanswered === 0, label: unanswered ? `${unanswered} review${unanswered > 1 ? 's' : ''} without a reply` : 'All reviews answered', fix: 'Replying builds trust.', section: 'reviews', warn: true },
      { id: 'maint', ok: !g.maintenance, label: g.maintenance ? 'Maintenance mode is ON (players cannot play)' : 'Maintenance mode is off', fix: 'Turn it off in Settings when you are done.', section: 'settings' },
    ];
    const score = Math.round(100 * items.filter(i => i.ok).length / items.length);
    return send(res, 200, { score, items });
  }
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/activity$/))) return send(res, 200, { activity: db.prepare('SELECT at,kind,msg FROM activity WHERE game_id=? ORDER BY id DESC LIMIT 60').all(r[1]) });
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/analytics$/))) return send(res, 200, fullAnalytics(r[1], clamp(+q.get('days') || 30, 7, 365)));
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/reviews$/))) return send(res, 200, { reviews: db.prepare('SELECT id,rating,text,at,reply,hidden FROM reviews WHERE game_id=? ORDER BY at DESC').all(r[1]) });
  if ((r = p.match(/^\/api\/dev\/reviews\/(\d+)\/reply$/)) && m === 'POST') { db.prepare('UPDATE reviews SET reply=? WHERE id=?').run(String(body.reply || '').slice(0, 400), +r[1]); const rv = db.prepare('SELECT game_id FROM reviews WHERE id=?').get(+r[1]); if (rv) act(rv.game_id, 'review', 'Replied to a review'); return send(res, 200, { ok: 1 }); }
  if ((r = p.match(/^\/api\/dev\/reviews\/(\d+)\/hide$/)) && m === 'POST') { db.prepare('UPDATE reviews SET hidden=? WHERE id=?').run(body.hidden ? 1 : 0, +r[1]); const rv = db.prepare('SELECT game_id FROM reviews WHERE id=?').get(+r[1]); if (rv) act(rv.game_id, 'review', body.hidden ? 'Hid a review from the store' : 'Restored a hidden review'); return send(res, 200, { ok: 1 }); }
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/reports$/))) return send(res, 200, { reports: db.prepare('SELECT reason,at FROM reports WHERE game_id=? ORDER BY at DESC LIMIT 50').all(r[1]) });
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/export\.csv$/))) {
    const a = fullAnalytics(r[1], clamp(+q.get('days') || 30, 7, 365));
    const csv = 'date,downloads,sessions,play_minutes,dau\n' + a.daily.map(d => [d.date, d.downloads, d.sessions, d.playMinutes, d.dau].join(',')).join('\n');
    return send(res, 200, csv, { 'content-type': 'text/csv', 'content-disposition': `attachment; filename="${a.game.title.replace(/\W+/g, '_')}_analytics.csv"` });
  }
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/export\.json$/))) { // full data backup
    const g = db.prepare('SELECT * FROM games WHERE id=?').get(r[1]); if (!g) return send(res, 404, { error: 'not found' });
    const out = { exportedAt: new Date().toISOString(), game: { ...gameCard(g), description: g.description, tags: g.tags, prompt: g.prompt, design: JSON.parse(g.design) }, versions: db.prepare('SELECT version,notes,source,created_at,kind,bytes FROM versions WHERE game_id=?').all(g.id), reviews: db.prepare('SELECT rating,text,at,reply,hidden FROM reviews WHERE game_id=?').all(g.id), analytics: fullAnalytics(g.id, 365), activity: db.prepare('SELECT at,kind,msg FROM activity WHERE game_id=?').all(g.id) };
    return send(res, 200, JSON.stringify(out, null, 1), { 'content-type': 'application/json', 'content-disposition': `attachment; filename="${g.slug}-backup.json"` });
  }
  if ((r = p.match(/^\/api\/dev\/games\/(\w+)\/export\.(?:html|zip)$/))) {
    const g = db.prepare('SELECT * FROM games WHERE id=?').get(r[1]); if (!g) return send(res, 404, { error: 'not found' });
    const ver = +q.get('version') || g.current_version, v = db.prepare('SELECT html,kind FROM versions WHERE game_id=? AND version=?').get(g.id, ver); if (!v) return send(res, 404, { error: 'No such version' });
    if (v.kind === 'bundle') return send(res, 200, bundles.zipBundle(g.id, ver), { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${g.slug}-v${ver}.zip"` });
    return send(res, 200, v.html, { 'content-type': 'text/html', 'content-disposition': `attachment; filename="${g.slug}-v${ver}.html"` });
  }
  return send(res, 404, { error: 'unknown endpoint' });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/healthz') return send(res, 200, 'ok');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let r;
    if ((r = url.pathname.match(/^\/g\/(\w+)\/(\d+)\/(.*)$/))) { // files of multi-file builds (TypeScript bundles, Godot exports)
      const g = db.prepare('SELECT status FROM games WHERE id=?').get(r[1]); if (!g || g.status === 'suspended') return send(res, 404, 'Not found');
      const f = bundles.resolveFile(r[1], r[2], decodeURIComponent(r[3]), /\bgzip\b/.test(req.headers['accept-encoding'] || '')); if (!f) return send(res, 404, 'Not found');
      res.writeHead(200, { 'content-type': f.type, 'content-length': f.size, ...(f.gz ? { 'content-encoding': 'gzip' } : {}), 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'cache-control': 'public, max-age=300' }); return fs.createReadStream(f.file).pipe(res);
    }
    if ((r = url.pathname.match(/^\/p\/([a-z0-9-]+)$/))) { // public game page: shareable web address with link-preview (Open Graph) tags
      const g = db.prepare("SELECT * FROM games WHERE slug=? AND status IN ('published','unlisted')").get(r[1]); if (!g) return send(res, 404, 'Game not found');
      const st = storeStats(g.id), d = JSON.parse(g.design), origin = 'http://' + req.headers.host, desc = g.description || g.tagline || '';
      return send(res, 200, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(g.title)}</title><meta name="description" content="${esc(desc)}"><meta property="og:title" content="${esc(g.title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(origin)}/p/${esc(g.slug)}">${g.status === 'unlisted' ? '<meta name="robots" content="noindex">' : ''}
<style>body{margin:0;background:#0f1220;color:#e8ebff;font:15px/1.5 system-ui,sans-serif}main{max-width:900px;margin:0 auto;padding:20px}h1{margin:0}p{color:#9aa3d0}iframe{width:100%;aspect-ratio:16/9;border:0;border-radius:12px;background:#000}.tag{display:inline-block;background:#1e2340;border:1px solid #2a3055;border-radius:99px;padding:2px 10px;font-size:12px;margin:0 6px 6px 0;color:#e8ebff}.st{display:flex;gap:22px;margin:10px 0}.st b{display:block;font-size:20px;color:#e8ebff}</style></head><body><main>
<h1 style="color:${esc(g.icon_color || '#7c5cff')}">${esc(g.title)}</h1><p>${esc(g.tagline)}</p>
<iframe sandbox="allow-scripts allow-pointer-lock" allow="autoplay" src="/play/${esc(g.id)}"></iframe>
<div class="st"><span><b>${st.downloads}</b>downloads</span><span><b>${st.plays}</b>plays</span><span><b>${st.ratingAvg ?? '-'}</b>rating</span></div>
<p>${esc(g.description || d.story || '')}</p><p>Controls: ${esc(d.controls || '')}</p>${(g.tags || '').split(',').filter(Boolean).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</main></body></html>`, { 'content-type': 'text/html; charset=utf-8' });
    }
    if ((r = url.pathname.match(/^\/play\/(\w+)$/))) {
      const g = db.prepare('SELECT * FROM games WHERE id=?').get(r[1]);
      const preview = url.searchParams.get('preview') === '1';
      if (!g || (!preview && !['published', 'unlisted'].includes(g.status))) return send(res, 404, 'Game not available');
      const origin = originOf(req);
      if (g.maintenance && !preview) return send(res, 200, `<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-items:center;background:#0f1220;color:#e8ebff;font:16px system-ui;text-align:center"><div><div style="font-size:42px">🛠</div><h2 style="margin:8px 0">${esc(g.title)} is under maintenance</h2><p style="color:#9aa3d0;max-width:420px">${esc(g.maintenance_msg || 'We are making improvements. Please check back soon.')}</p></div></body>`, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
      const pv = preview ? +url.searchParams.get('v') || 0 : 0;
      if (pv && !db.prepare('SELECT 1 FROM versions WHERE game_id=? AND version=?').get(g.id, pv)) return send(res, 404, 'No such version');
      return send(res, 200, playPage(g, (url.searchParams.get('device') || '').slice(0, 40), preview, origin, pv), { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': `default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' ${origin}; style-src 'unsafe-inline'; img-src data: blob: ${origin}; media-src data: blob:; connect-src ${origin}; worker-src blob:; font-src data:; sandbox allow-scripts allow-pointer-lock` });
    }
    const f = path.join(PUB, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, 'Not found');
    const hd = { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }; if (url.pathname === '/sdk.js') hd['access-control-allow-origin'] = '*';
    res.writeHead(200, hd);
    fs.createReadStream(f).pipe(res);
  } catch (e) { console.error(e); send(res, 500, { error: e.message }); }
}).listen(PORT, '0.0.0.0', () => (IS_RENDER && !ADMIN && console.warn('WARNING: ADMIN_PASSWORD is not set, so the Studio and Developer Console are locked.'), console.log(`SK Game Studio running at http://localhost:${PORT}  (LLM: ${provider() || 'offline mode'})`)));
