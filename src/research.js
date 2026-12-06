const db = require('./db');
const GENRES = require('./genres');

function detectGenre(prompt) {
  const p = prompt.toLowerCase();
  let best = null, score = 0;
  for (const [id, g] of Object.entries(GENRES)) {
    let s = 0;
    for (const k of g.keywords) if (p.includes(k)) s += (g.is3d ? 3 : (k.length > 4 ? 2 : 1)) + (k.includes(' ') ? 5 : 0);
    if (id !== 'memory' && p.includes(id)) s += 3;
    if (g.is3d && /3d|three|open.?world/.test(p)) s += 2;
    if (s > score) { score = s; best = id; }
  }
  return best || 'platformer';
}

async function gh(q, perPage = 8) {
  const headers = { 'User-Agent': 'sk-game-studio', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${perPage}`;
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('GitHub ' + r.status);
  return (await r.json()).items || [];
}

const OK_LICENSES = new Set(['mit', 'apache-2.0', 'bsd-2-clause', 'bsd-3-clause', 'cc0-1.0', 'unlicense', 'isc', 'mpl-2.0', 'zlib']);

// Searches open-source projects for the requested game; falls back to the built-in knowledge base when offline.
async function research(prompt, genre) {
  const key = genre + ':' + prompt.toLowerCase().replace(/\W+/g, ' ').trim().slice(0, 80);
  const cached = db.prepare('SELECT json, at FROM research_cache WHERE key=?').get(key);
  if (cached && Date.now() - cached.at < 24 * 3600e3) return JSON.parse(cached.json);

  const g = GENRES[genre];
  const words = prompt.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 3).slice(0, 4).join(' ');
  const queries = [
    `${g.label} game language:JavaScript topic:${g.topics[0]}`,
    `${words} html5 game language:JavaScript`,
    `${g.label} phaser OR canvas game`
  ];
  const seen = new Map(); const notes = [];
  for (const q of queries) {
    try {
      for (const r of await gh(q)) {
        if (seen.has(r.full_name)) continue;
        const lic = (r.license && r.license.spdx_id || '').toLowerCase();
        seen.set(r.full_name, {
          name: r.full_name, url: r.html_url, stars: r.stargazers_count, description: r.description,
          license: r.license ? r.license.spdx_id : 'none', reusable: OK_LICENSES.has(lic), topics: (r.topics || []).slice(0, 6)
        });
      }
    } catch (e) { notes.push('GitHub search unavailable (' + e.message + '); using built-in knowledge base.'); break; }
  }
  const repos = [...seen.values()].sort((a, b) => b.stars - a.stars).slice(0, 10);
  const result = {
    genre, label: g.label, sources: repos.length ? 'github+builtin' : 'builtin', repos,
    mechanics: g.mechanics, assetSources: g.assets,
    licenceNote: 'Only repos with permissive licences (MIT/Apache/BSD/CC0...) are marked reusable. The studio uses them as design references and never copies code without attribution.',
    notes
  };
  if (repos.length) db.prepare('INSERT OR REPLACE INTO research_cache VALUES(?,?,?)').run(key, JSON.stringify(result), Date.now());
  return result;
}
module.exports = { research, detectGenre, GENRES };
