const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (p, o = {}) => { const r = await fetch(p, { ...o, body: o.body ? JSON.stringify(o.body) : undefined, headers: o.body ? { 'content-type': 'application/json' } : {} }); const j = await r.json().catch(() => ({})); if (r.status === 401 && j.login && !o._retry) { await adminLogin(); return api(p, { ...o, _retry: 1 }); } if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { data: j }); return j; };
let loginPending = null;
const adminLogin = () => loginPending || (loginPending = new Promise((ok, no) => { window.__loginCancel = e => { loginPending = null; no(e); }; modal(`<h2 style="margin-top:0">Sign in</h2><p class="mute">The Studio and Developer Console are for the owner. Enter the admin password.</p><input id="lpw" type="password" placeholder="Admin password" autocomplete="current-password"><p id="lerr" class="err"></p><button class="btn" id="lgo">Sign in</button>`); const go = async () => { const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: $('#lpw').value }) }); if (r.ok) { window.__loginCancel = null; loginPending = null; closeModal(); ok(); } else $('#lerr').textContent = (await r.json().catch(() => ({}))).error || 'Sign-in failed.'; }; $('#lgo').onclick = go; $('#lpw').onkeydown = e => e.key === 'Enter' && go(); setTimeout(() => $('#lpw') && $('#lpw').focus(), 50); }));
let device; try { device = localStorage.getItem('gs_device'); if (!device) localStorage.setItem('gs_device', device = 'u' + Math.random().toString(36).slice(2, 12)); } catch (e) { device = 'u' + Math.random().toString(36).slice(2, 12); }
const fmtT = s => s >= 3600 ? (s / 3600).toFixed(1) + ' h' : s >= 60 ? Math.round(s / 60) + ' min' : s + ' s';
const fmtN = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : String(n);
const stars = a => a == null ? '<span class="mute">No ratings</span>' : `<span class="stars">${'★'.repeat(Math.round(a))}${'☆'.repeat(5 - Math.round(a))}</span> ${a}`;
const icon = (g, sz = 64) => `<div class="icon" style="background:linear-gradient(135deg,${esc(g.iconColor)},#222a);width:${sz}px;height:${sz}px;font-size:${sz / 2}px">${esc(g.title[0])}</div>`;
const modal = html => { $('#sheet').innerHTML = `<button class="x" onclick="closeModal()">×</button>` + html; $('#modal').classList.add('on'); };
window.closeModal = () => { if (window.__loginCancel) window.__loginCancel(new Error('Sign-in cancelled')); $('#modal').classList.remove('on'); $('#sheet').innerHTML = ''; };
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
let tab = 'studio';
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => go(b.dataset.t));
function go(t) { tab = t; document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); ({ studio, store, library, console: devConsole })[t](); }
api('/api/status').then(s => $('#mode').textContent = s.llm === 'offline' ? 'Offline mode (no API key): built-in templates' : 'AI: ' + s.llm).catch(() => { });

/* ---------- STUDIO ---------- */
const EXAMPLES = ['A cute neon cyberpunk platformer with a robot hero', 'Hard space shooter with alien bosses', 'Relaxing underwater endless runner with a fish', 'Spooky haunted brick breaker', 'Candy memory puzzle for kids', 'Snake in a frozen arctic world', 'Minecraft-style block world with caves and night monsters', 'Raft survival on the ocean with sharks', 'GTA-style open world city with cars and police'];
function studio() {
  $('#main').innerHTML = `<h1>Describe your game</h1><p class="sub">The studio researches open-source projects for the genre, then designs the look, characters and mechanics, and builds a playable game.</p>
<div class="card"><textarea id="prompt" placeholder="e.g. A fast-paced space shooter with pixel-art aliens and boss fights"></textarea>
<div class="chips">${EXAMPLES.map(e => `<span class="chip">${esc(e)}</span>`).join('')}</div>
<button class="btn" id="go">Create game</button></div><div id="out"></div>`;
  document.querySelectorAll('.chip').forEach(c => c.onclick = () => $('#prompt').value = c.textContent);
  $('#go').onclick = async () => {
    const prompt = $('#prompt').value.trim(); if (prompt.length < 3) return;
    $('#go').disabled = true; $('#out').innerHTML = `<h2>Studio at work</h2><div class="card"><div class="log" id="log"></div></div>`;
    try {
      const { jobId } = await api('/api/generate', { method: 'POST', body: { prompt } });
      for (; ;) {
        const j = await api('/api/jobs/' + jobId);
        $('#log').innerHTML = j.steps.map((s, i) => `<div class="${i === j.steps.length - 1 && j.status === 'running' ? 'last' : ''}">${esc(s.msg)}</div>`).join('');
        $('#log').scrollTop = 1e6;
        if (j.status === 'done') return showResult(j.gameId);
        if (j.status === 'error') throw new Error(j.error);
        await new Promise(r => setTimeout(r, 700));
      }
    } catch (e) { $('#out').innerHTML += `<p class="err">${esc(e.message)}</p>`; } finally { $('#go').disabled = false; }
  };
}
async function showResult(id) {
  const g = await api('/api/dev/games/' + id); const d = g.design, r = g.research;
  $('#out').innerHTML += `<h2>${esc(g.title)} <span class="pill draft">draft</span></h2>
<div class="row"><div class="card" style="flex:2"><iframe class="player" sandbox="allow-scripts allow-pointer-lock" src="/play/${id}?preview=1"></iframe><p class="mute" style="margin:8px 0 0">Click the game, then use the controls: ${esc(d.controls)}</p></div>
<div class="card"><h3>Design</h3><p>${esc(d.story)}</p><p><b>Hero:</b> ${esc(d.hero.name)} (${esc(d.hero.kind)})<br><b>Enemies:</b> ${d.enemies.map(e => esc(e.name)).join(', ')}<br><b>Genre:</b> ${esc(r.label)} &middot; <b>Theme:</b> ${esc(d.theme)}</p>
<h3>Mechanics</h3><ul>${d.mechanics.map(m => `<li>${esc(m)}</li>`).join('')}</ul>
<h3>Open-source research</h3>${r.repos.length ? '<ul>' + r.repos.slice(0, 5).map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener" style="color:var(--accent)">${esc(x.name)}</a> ★${x.stars} <span class="mute">${esc(x.license)}</span></li>`).join('') + '</ul>' : '<p class="mute">Used built-in genre knowledge (GitHub unreachable).</p>'}
<p class="mute" style="font-size:12px">Asset sources: ${r.assetSources.map(esc).join('; ')}</p></div></div>
<div class="flex" style="margin-top:14px"><button class="btn good" onclick="publish('${id}')">Publish to Playstore</button><button class="btn sec" onclick="openGame('${id}')">Open Game Manager</button></div>`;
}
window.publish = async id => { try { await api(`/api/dev/games/${id}/status`, { method: 'POST', body: { status: 'published' } }); alert('Published! Find it in the Playstore.'); go('store'); } catch (e) { alert(e.message + '\n' + (e.data.problems || []).join('\n')); } };

/* ---------- STORE ---------- */
let sf = { q: '', category: 'All', sort: 'top' };
async function store() {
  $('#main').innerHTML = `<h1>Playstore</h1><p class="sub">Games published from the studio. Install to add them to your library.</p>
<div class="flex"><input id="q" placeholder="Search games" style="max-width:320px" value="${esc(sf.q)}"><select id="sort" style="max-width:180px"><option value="top">Top downloads</option><option value="trending">Trending (7d)</option><option value="new">Newest</option><option value="rated">Best rated</option></select></div><div class="chips" id="cats"></div><div class="grid" id="grid"></div>`;
  $('#sort').value = sf.sort; $('#q').oninput = e => { sf.q = e.target.value; load(); }; $('#sort').onchange = e => { sf.sort = e.target.value; load(); };
  async function load() {
    const d = await api(`/api/store?q=${encodeURIComponent(sf.q)}&category=${encodeURIComponent(sf.category)}&sort=${sf.sort}`);
    $('#cats').innerHTML = d.categories.map(c => `<span class="chip ${c === sf.category ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</span>`).join('');
    document.querySelectorAll('#cats .chip').forEach(c => c.onclick = () => { sf.category = c.dataset.c; load(); });
    $('#grid').innerHTML = d.games.length ? d.games.map(card).join('') : `<div class="empty" style="grid-column:1/-1">No published games yet. Create one in the Studio and publish it.</div>`;
    document.querySelectorAll('#grid .app').forEach(a => a.onclick = () => openStore(a.dataset.id));
  }
  load();
}
const card = g => `<div class="app" data-id="${g.id}">${icon(g)}<div class="t">${esc(g.title)}</div><div class="m">${esc(g.category)} &middot; ${esc(g.genre)}</div><div class="m"><span class="pill" style="font-size:10px">${esc(g.language)}</span></div><div class="m">${stars(g.ratingAvg)}</div><div class="m">${fmtN(g.downloads)} downloads &middot; ${g.priceCents ? '$' + (g.priceCents / 100).toFixed(2) : 'Free'}</div></div>`;
async function openStore(id) {
  const g = await api('/api/store/' + id); const lib = (await api('/api/library?device=' + device)).games.some(x => x.id === id);
  modal(`<div class="flex" style="align-items:flex-start">${icon(g, 84)}<div style="flex:1"><h1 style="font-size:22px">${esc(g.title)}</h1><div class="mute">${esc(g.category)} &middot; Age ${esc(g.ageRating)} &middot; v${g.version} &middot; built with ${esc(g.language)}${g.target === 'godot' ? ' (Godot 4)' : g.target === 'web-ts' ? ' (three.js)' : ''}</div><div>${stars(g.ratingAvg)} <span class="mute">(${g.ratingCount})</span></div></div>
<div>${lib ? `<button class="btn" onclick="playGame('${id}')">Play</button> <button class="btn sec sm" onclick="uninstall('${id}')">Uninstall</button>` : `<button class="btn" onclick="install('${id}')">Install ${g.priceCents ? '$' + (g.priceCents / 100).toFixed(2) + ' (virtual)' : 'free'}</button>`}</div></div>
<div class="kpis" style="margin:16px 0"><div class="kpi"><div class="n">${fmtN(g.downloads)}</div><div class="l">Downloads</div></div><div class="kpi"><div class="n">${fmtN(g.plays)}</div><div class="l">Plays</div></div><div class="kpi"><div class="n">${fmtT(g.playSeconds)}</div><div class="l">Total play time</div></div></div>
<p>${esc(g.tagline)} ${esc(g.story)}</p><p class="mute">Controls: ${esc(g.controls)}</p>
<h3>What's new</h3>${g.versions.slice(0, 3).map(v => `<div class="mute">v${v.version}: ${esc(v.notes)}</div>`).join('')}
<h2>Reviews</h2>${lib ? `<div class="card"><div class="flex"><select id="rt" style="width:100px">${[5, 4, 3, 2, 1].map(n => `<option>${n}</option>`).join('')}</select><input id="rx" placeholder="Write a review (optional)" style="flex:1"><button class="btn sm" onclick="review('${id}')">Submit</button></div></div>` : '<p class="mute">Install the game to leave a review.</p>'}
${g.reviews.map(r => `<div class="review"><span class="stars">${'★'.repeat(r.rating)}</span> <span class="mute">${new Date(r.at).toLocaleDateString()}</span><div>${esc(r.text)}</div>${r.reply ? `<div class="reply"><b>Developer:</b> ${esc(r.reply)}</div>` : ''}</div>`).join('') || '<p class="mute">No reviews yet.</p>'}
<p><a href="#" class="mute" onclick="report('${id}');return false">Report this game</a></p>`);
}
window.install = async id => { await api(`/api/store/${id}/install`, { method: 'POST', body: { deviceId: device } }); openStore(id); if (tab === 'store') store(); };
window.uninstall = async id => { await api(`/api/store/${id}/uninstall`, { method: 'POST', body: { deviceId: device } }); closeModal(); if (tab === 'library') library(); };
window.review = async id => { try { await api(`/api/store/${id}/review`, { method: 'POST', body: { deviceId: device, rating: $('#rt').value, text: $('#rx').value } }); openStore(id); } catch (e) { alert(e.message); } };
window.report = async id => { const reason = prompt('What is wrong with this game?'); if (reason) { await api(`/api/store/${id}/report`, { method: 'POST', body: { reason } }); alert('Thanks, report sent.'); } };
window.previewGame = id => { modal(`<h3>Preview (not counted in analytics)</h3><iframe class="player" sandbox="allow-scripts allow-pointer-lock" src="/play/${id}?preview=1"></iframe>`); };
window.playGame = id => { modal(`<h3>Playing</h3><iframe class="player" sandbox="allow-scripts allow-pointer-lock" allow="autoplay" src="/play/${id}?device=${encodeURIComponent(device)}"></iframe><p class="mute">Play time is tracked while the tab is visible and you are active. Close this window to end the session.</p>`); };
async function library() {
  const d = await api('/api/library?device=' + device);
  $('#main').innerHTML = `<h1>My Library</h1><p class="sub">Games installed on this device.</p><div class="grid">${d.games.map(g => `<div class="app" data-id="${g.id}">${icon(g)}<div class="t">${esc(g.title)}</div><div class="m">${esc(g.genre)}</div><button class="btn sm" style="margin-top:8px">Play</button></div>`).join('') || '<div class="empty" style="grid-column:1/-1">Nothing installed yet. Visit the Playstore.</div>'}</div>`;
  document.querySelectorAll('.app').forEach(a => a.onclick = () => playGame(a.dataset.id));
}

/* ---------- DEVELOPER CONSOLE ---------- */
async function devConsole() {
  const [ov, list] = await Promise.all([api('/api/dev/overview'), api('/api/dev/games')]); const t = ov.totals;
  $('#main').innerHTML = `<h1>Developer Console</h1><p class="sub">Manage your games, publish updates and track performance like a real store.</p>
<div class="kpis"><div class="kpi"><div class="n">${t.games}</div><div class="l">Games (${t.published} published)</div></div><div class="kpi"><div class="n">${fmtN(t.downloads)}</div><div class="l">Total downloads</div></div><div class="kpi"><div class="n">${fmtN(t.activeInstalls)}</div><div class="l">Active installs</div></div><div class="kpi"><div class="n">${fmtN(t.plays)}</div><div class="l">Sessions</div></div><div class="kpi"><div class="n">${t.playHours} h</div><div class="l">Total play time</div></div></div>
<h2>Your games</h2><div class="card" style="padding:0;overflow:auto"><table><tr><th>Game</th><th>Status</th><th>Downloads</th><th>Active installs</th><th>Play time</th><th>Rating</th></tr>
${list.games.map(g => `<tr class="click" data-id="${g.id}"><td><b>${esc(g.title)}</b><div class="mute" style="font-size:12px">${esc(g.genre)} &middot; v${g.version}</div></td><td><span class="pill ${g.status}">${g.status}</span></td><td>${g.downloads}</td><td>${g.activeInstalls}</td><td>${fmtT(g.playSeconds)}</td><td>${g.ratingAvg ?? '-'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No games yet.</td></tr>'}</table></div><div id="detail"></div>`;
  document.querySelectorAll('tr.click').forEach(r => r.onclick = () => openGame(r.dataset.id));
}
const spark = (vals, label) => { const m = Math.max(1, ...vals); return `<div class="bars" title="${label}">${vals.map((v, i) => `<i style="height:${Math.max(1, v / m * 100)}%" title="${v}"></i>`).join('')}</div>`; };
const hbars = (rows, max) => rows.map(r => `<div class="hbar"><span>${esc(r.label)}</span><div><i style="width:${max ? r.value / max * 100 : 0}%"></i></div><b>${r.value}${r.suffix || ''}</b></div>`).join('');
/* The per-game workspace (Game Manager) lives in manage.js */
studio();
