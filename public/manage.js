/* Game Manager: one workspace per game (editor, releases, store listing, analytics, quality, sharing, settings). */
const M = { id: null, section: 'overview', g: null, chat: {}, device: 'desktop', days: 30 };
const SECTIONS = [['overview', 'Overview'], ['editor', 'Editor'], ['versions', 'Versions & releases'], ['listing', 'Store listing'], ['analytics', 'Analytics'], ['reviews', 'Reviews'], ['quality', 'Health & quality'], ['share', 'Share & embed'], ['settings', 'Settings']];
const ago = t => { const s = Math.max(1, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + 's ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago'; };
const bytesFmt = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : n > 1e3 ? Math.round(n / 1e3) + ' KB' : n + ' B';
const origin = location.origin;
const errBox = e => alert(e.message + ((e.data && e.data.problems) ? '\n' + e.data.problems.join('\n') : ''));
const hasDraft = g => g.liveVersion && g.version !== g.liveVersion;

window.openGame = async function (id, section) {
  tab = 'console'; document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.t === 'console'));
  if (M.id !== id) { M.section = 'overview'; } M.id = id; if (section) M.section = section;
  try { M.g = await api('/api/dev/games/' + id); } catch (e) { return devConsole(); }
  shell(); await renderSection();
};
function shell() {
  const g = M.g, live = g.status === 'published' || g.status === 'unlisted';
  $('#main').innerHTML = `<div class="mhead"><button class="btn sec sm" onclick="devConsole()">← All games</button>${icon(g, 44)}<div><h1>${esc(g.title)}</h1><div class="mute" style="font-size:13px">${esc(g.genre)} &middot; ${esc(g.language)} &middot; /p/${esc(g.slug)}</div></div>
<span class="pill ${g.status}">${g.status}</span>${g.maintenance ? '<span class="pill" style="background:#6b1f33">maintenance</span>' : ''}
<div class="flex" style="margin-left:auto"><button class="btn sec sm" onclick="previewDraft()">Preview${hasDraft(g) || !live ? ' draft' : ''}</button>
${live ? `<a class="btn sec sm" style="text-decoration:none" target="_blank" href="/p/${esc(g.slug)}">View public page</a>` : ''}
${hasDraft(g) ? `<button class="btn good sm" onclick="releaseV(${g.version})">Release v${g.version}</button>` : ''}
${live ? `<button class="btn sec sm" onclick="setStatus('${g.id}','draft')">Unpublish</button>` : `<button class="btn good sm" onclick="setStatus('${g.id}','published')">Publish</button>`}</div></div>
${hasDraft(g) ? `<div class="banner">You have unreleased changes: players see v${g.liveVersion}, your draft is v${g.version}. <button class="btn sm" onclick="releaseV(${g.version})">Release draft</button> <button class="btn sec sm" onclick="openGame('${g.id}','editor')">Keep editing</button></div>` : ''}
<div class="mgr"><div class="side">${SECTIONS.map(([k, l]) => `<button data-s="${k}" class="${k === M.section ? 'on' : ''}">${l}${k === 'versions' && hasDraft(g) ? '<span class="badge">draft</span>' : ''}</button>`).join('')}</div><div id="sec"></div></div>`;
  document.querySelectorAll('.side button').forEach(b => b.onclick = () => { M.section = b.dataset.s; shell(); renderSection(); });
}
async function renderSection() { const el = $('#sec'); el.innerHTML = '<p class="mute">Loading…</p>'; try { await ({ overview, editor, versions, listing, analytics, reviews, quality, share, settings })[M.section](el); } catch (e) { el.innerHTML = `<p class="err">${esc(e.message)}</p>`; } }
const reload = async (section) => { M.g = await api('/api/dev/games/' + M.id); if (section) M.section = section; shell(); await renderSection(); };

/* ---- header actions ---- */
window.previewDraft = () => modal(`<h3>Draft preview: v${M.g.version} (not counted in analytics)</h3><iframe class="player" sandbox="allow-scripts allow-pointer-lock" src="/play/${M.id}?preview=1&v=${M.g.version}"></iframe>`);
window.previewV = v => modal(`<h3>Version ${v} (not counted in analytics)</h3><iframe class="player" sandbox="allow-scripts allow-pointer-lock" src="/play/${M.id}?preview=1&v=${v}"></iframe>`);
window.setStatus = async (id, status) => { try { await api(`/api/dev/games/${id}/status`, { method: 'POST', body: { status } }); await reload(); } catch (e) { errBox(e); } };
window.releaseV = async v => { const g = M.g; if (!confirm(g.status === 'draft' ? `Publish v${v} to the Playstore?` : `Release v${v} to all players? Players get it the next time they open the game.`)) return; try { if (g.status === 'draft') { await api(`/api/dev/games/${g.id}/status`, { method: 'POST', body: { status: 'published' } }); } if (g.status !== 'draft' || v !== g.version) await api(`/api/dev/games/${g.id}/release`, { method: 'POST', body: { version: v } }); await reload(); } catch (e) { errBox(e); } };
window.restoreV = async v => { await api(`/api/dev/games/${M.id}/restore`, { method: 'POST', body: { version: v } }); await reload('editor'); };

/* ---- overview ---- */
async function overview(el) {
  const g = M.g, [a, h, act] = await Promise.all([api(`/api/dev/games/${g.id}/analytics?days=7`), api(`/api/dev/games/${g.id}/health`), api(`/api/dev/games/${g.id}/activity`)]);
  const T = a.totals, Q = a.quality, col = h.score >= 80 ? 'var(--good)' : h.score >= 55 ? 'var(--warn)' : 'var(--bad)';
  const k = (n, l) => `<div class="kpi"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  el.innerHTML = `<div class="kpis">${k(T.downloads, 'Downloads (7d window)')}${k(T.activeInstalls, 'Active installs')}${k(T.sessions, 'Sessions')}${k(T.playHours + ' h', 'Play time')}${k(Q.ratingAvg ?? '-', 'Rating')}</div>
<div class="row" style="margin-top:14px"><div class="card"><div class="flex"><div class="ring" style="--p:${h.score};--c:${col}"><span>${h.score}</span></div><div><h3>Game health</h3><div class="mute" style="font-size:13px">${h.items.filter(i => !i.ok).length ? 'Things to fix:' : 'Everything looks good.'}</div></div></div>
${h.items.filter(i => !i.ok).map(i => `<div class="chk ${i.warn ? 'warn' : 'no'}"><i>${i.warn ? '!' : '✕'}</i><div style="flex:1">${esc(i.label)}<div class="mute" style="font-size:12px">${esc(i.fix)}</div></div><button class="btn sec sm" onclick="M.section='${i.section}';shell();renderSection()">Fix</button></div>`).join('')}</div>
<div class="card"><h3>Quick actions</h3><div class="flex"><button class="btn sm" onclick="M.section='editor';shell();renderSection()">Edit with AI</button><button class="btn sec sm" onclick="previewDraft()">Preview</button><button class="btn sec sm" onclick="M.section='listing';shell();renderSection()">Edit listing</button><button class="btn sec sm" onclick="M.section='share';shell();renderSection()">Share</button></div>
<h3 style="margin-top:16px">Recent activity</h3><div class="tl">${act.activity.slice(0, 8).map(x => `<div>${esc(x.msg)} <span class="mute">${ago(x.at)}</span></div>`).join('') || '<span class="mute">No activity yet.</span>'}</div></div></div>
<div class="card" style="margin-top:14px"><h3>Original request</h3><p><i>${esc(g.prompt)}</i></p><p class="mute" style="margin:0">Built with ${esc(g.language)} &middot; ${esc(g.design.agentPlan ? g.design.agentPlan.rationale || '' : 'built-in engine')}</p></div>`;
}

/* ---- editor: AI chat + visual controls + live preview ---- */
async function editor(el) {
  const g = M.g, chat = M.chat[g.id] || (M.chat[g.id] = [{ r: 'a', t: 'Tell me what to change, for example "make it harder", "add a boss enemy" or "change the hero to blue". Each change is saved as a draft you can preview before releasing.' }]);
  const sizes = { desktop: 'width:100%;height:520px', tablet: 'width:768px;height:520px', phone: 'width:360px;height:600px' };
  el.innerHTML = `<div class="editor"><div class="card chat"><h3>AI editor</h3><div class="msgs" id="msgs"></div>
<div class="chips" style="margin:8px 0 4px">${['Make it harder', 'Make it easier', 'Add more enemy variety', 'Improve the graphics', 'Add sound effects'].map(c => `<span class="chip" data-c="${esc(c)}">${esc(c)}</span>`).join('')}</div>
<textarea id="ci" style="min-height:64px" placeholder="Describe a change…"></textarea><div style="margin-top:8px"><button class="btn" id="cs">Apply change</button></div></div>
<div><div class="flex" style="margin-bottom:8px"><b id="vl">Draft v${g.version}</b>${g.liveVersion === g.version ? '<span class="pill live">live</span>' : '<span class="pill wip">draft</span>'}
<span style="flex:1"></span>${['desktop', 'tablet', 'phone'].map(d => `<button class="btn ${M.device === d ? '' : 'sec'} sm" data-d="${d}">${d[0].toUpperCase() + d.slice(1)}</button>`).join('')}<button class="btn sec sm" id="rl">Reload</button></div>
<div class="frame" id="fr" style="${sizes[M.device]}"><iframe id="pv" sandbox="allow-scripts allow-pointer-lock" allow="autoplay" src="/play/${g.id}?preview=1&v=${g.version}"></iframe></div>
<p class="mute" style="font-size:12px">Click the game, then use its controls: ${esc(g.design.controls || '')}</p>
${g.visualEditor ? `<div class="card" style="margin-top:12px"><h3>Visual controls (instant, no AI)</h3><div class="row"><div><label>Difficulty: <b id="dv">${g.design.difficulty}</b>/5</label><input type="range" id="df" min="1" max="5" value="${g.design.difficulty}"></div><div><label>Hero colour</label><input type="color" id="hc" value="${/^#[0-9a-f]{6}$/i.test(g.design.hero.color) ? g.design.hero.color : '#4d9bff'}"></div><div><label>Accent colour</label><input type="color" id="ac" value="${/^#[0-9a-f]{6}$/i.test(g.design.palette.accent) ? g.design.palette.accent : '#7c5cff'}"></div></div><p style="margin:10px 0 0"><button class="btn sm" id="va">Apply as new draft</button></p></div>` : '<p class="mute" style="font-size:12px">This game is written in code, so changes go through the AI editor, which rebuilds, tests and fixes it automatically.</p>'}</div></div>`;
  const draw = () => { $('#msgs').innerHTML = chat.map(m => `<div class="msg ${m.r === 'u' ? 'u' : 'a'}${m.s ? ' s' : ''}">${esc(m.t)}${m.rel ? ` <button class="btn good sm" style="margin-top:6px" onclick="releaseV(${m.rel})">Release v${m.rel}</button>` : ''}</div>`).join(''); $('#msgs').scrollTop = 1e6; }; draw();
  document.querySelectorAll('.chip[data-c]').forEach(c => c.onclick = () => $('#ci').value = c.dataset.c);
  document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { M.device = b.dataset.d; document.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('sec', x !== b)); $('#fr').style.cssText = sizes[M.device]; });
  $('#rl').onclick = () => $('#pv').src = $('#pv').src;
  if ($('#df')) { $('#df').oninput = e => $('#dv').textContent = e.target.value; $('#va').onclick = async () => { $('#va').disabled = true; try { const r = await api(`/api/dev/games/${g.id}/design`, { method: 'POST', body: { difficulty: $('#df').value, heroColor: $('#hc').value, accentColor: $('#ac').value } }); chat.push({ r: 'a', t: `Visual edit saved as draft v${r.version}.`, rel: r.version }); await reload('editor'); } catch (e) { errBox(e); $('#va').disabled = false; } }; }
  async function send(text) {
    if (!text.trim()) return; chat.push({ r: 'u', t: text }); const st = { r: 'a', s: 1, t: 'Working…' }; chat.push(st); draw(); $('#cs').disabled = true; $('#ci').value = '';
    try {
      const { jobId } = await api(`/api/dev/games/${g.id}/update-job`, { method: 'POST', body: { instruction: text } });
      for (; ;) { const j = await api('/api/jobs/' + jobId); st.t = j.steps.slice(-6).map(s => '• ' + s.msg).join('\n') || 'Working…'; if (M.section === 'editor' && $('#msgs')) draw(); if (j.status === 'done') { chat.splice(chat.indexOf(st), 1); chat.push({ r: 'a', t: `Done. Saved as draft v${j.version}. Check the preview, then release it to players.`, rel: j.version }); if (M.section === 'editor' && M.id === g.id) await reload('editor'); return; } if (j.status === 'error') throw new Error(j.error); await new Promise(r => setTimeout(r, 800)); }
    } catch (e) { chat.splice(chat.indexOf(st), 1); chat.push({ r: 'a', t: 'That change could not be applied: ' + e.message }); if ($('#msgs')) draw(); } finally { if ($('#cs')) $('#cs').disabled = false; }
  }
  $('#cs').onclick = () => send($('#ci').value); $('#ci').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send($('#ci').value); };
  if (M.prefill) { $('#ci').value = M.prefill; M.prefill = ''; }
}

/* ---- versions & releases ---- */
async function versions(el) {
  const g = M.g, a = await api(`/api/dev/games/${g.id}/analytics?days=90`), use = Object.fromEntries(a.versions.map(v => [v.version, v]));
  el.innerHTML = `<div class="card"><h3>Versions</h3><p class="mute" style="margin:0 0 8px">Edits are saved as drafts. <b>Release</b> sends a version to players. <b>Edit from this</b> makes an older version the working draft.</p>
${g.versions.map(v => `<div class="ver"><b>v${v.version}</b>${v.version === g.liveVersion ? '<span class="pill live">live</span>' : ''}${v.version === g.version ? '<span class="pill wip">working draft</span>' : ''}<span style="flex:1;min-width:180px">${esc(v.notes)} <span class="mute">${esc(v.source)} &middot; ${bytesFmt(v.bytes)} &middot; ${ago(v.created_at)}${use[v.version] ? ` &middot; ${use[v.version].sessions} plays` : ''}</span></span>
<button class="btn sec sm" onclick="previewV(${v.version})">Preview</button>${v.version !== g.version ? `<button class="btn sec sm" onclick="restoreV(${v.version})">Edit from this</button>` : ''}${v.version !== g.liveVersion ? `<button class="btn ${v.version > (g.liveVersion || 0) ? 'good' : 'sec'} sm" onclick="releaseV(${v.version})">${g.liveVersion && v.version < g.liveVersion ? 'Roll back to this' : g.status === 'draft' ? 'Publish this' : 'Release'}</button>` : ''}
<a class="btn sec sm" style="text-decoration:none" href="/api/dev/games/${g.id}/export.${v.kind === 'bundle' ? 'zip' : 'html'}?version=${v.version}">Download</a></div>`).join('')}</div>
${g.reviewCheck.passed ? '' : `<p class="err">The working draft would fail automated review: ${g.reviewCheck.problems.map(esc).join('; ')}</p>`}`;
}

/* ---- store listing ---- */
async function listing(el) {
  const g = M.g;
  el.innerHTML = `<div class="row"><div class="card" style="flex:2"><h3>Store listing</h3>
<label>Title</label><input id="lt" maxlength="60" value="${esc(g.title)}"><label>Tagline (one line)</label><input id="lg" maxlength="120" value="${esc(g.tagline)}">
<label>Description</label><textarea id="ld" maxlength="1500" placeholder="What is the game about? What makes it fun?">${esc(g.description)}</textarea>
<label>Search tags (comma separated)</label><input id="ltg" value="${esc(g.tags)}" placeholder="space, arcade, fast">
<div class="row"><div><label>Category</label><input id="lc" value="${esc(g.category)}"></div><div><label>Age rating</label><select id="la">${['E', 'E10', 'T'].map(x => `<option ${x === g.ageRating ? 'selected' : ''}>${x}</option>`).join('')}</select></div><div><label>Price (USD cents, virtual)</label><input id="lp" type="number" min="0" value="${g.priceCents}"></div></div>
<div class="row"><div><label>Icon colour</label><input id="li" type="color" value="${/^#[0-9a-f]{6}$/i.test(g.iconColor) ? g.iconColor : '#7c5cff'}"></div><div><label>Web address</label><div class="flex" style="flex-wrap:nowrap"><span class="mute">${esc(origin)}/p/</span><input id="ls" value="${esc(g.slug)}"></div></div></div>
<p><button class="btn" id="lsave">Save listing</button> <span id="lmsg" class="mute"></span></p></div>
<div class="card"><h3>How it looks in the store</h3><div class="app" style="cursor:default" id="lp-card"></div><p class="mute" style="font-size:12px;margin-top:10px">Listing changes apply immediately; they do not need a release.</p></div></div>`;
  const prev = () => { $('#lp-card').innerHTML = `<div class="icon" style="background:linear-gradient(135deg,${$('#li').value},#222a)">${esc(($('#lt').value || '?')[0])}</div><div class="t">${esc($('#lt').value)}</div><div class="m">${esc($('#lc').value)} &middot; ${esc(g.genre)}</div><div class="m">${esc($('#lg').value)}</div>${($('#ltg').value || '').split(',').filter(x => x.trim()).map(t => `<span class="pill" style="font-size:10px;margin:4px 4px 0 0">${esc(t.trim())}</span>`).join('')}`; };
  prev(); ['lt', 'lg', 'ltg', 'lc', 'li'].forEach(i => $('#' + i).oninput = prev);
  $('#lsave').onclick = async () => { try { await api('/api/dev/games/' + g.id, { method: 'PATCH', body: { title: $('#lt').value, tagline: $('#lg').value, description: $('#ld').value, tags: $('#ltg').value, category: $('#lc').value, ageRating: $('#la').value, priceCents: $('#lp').value, iconColor: $('#li').value, slug: $('#ls').value } }); await reload('listing'); $('#lmsg').textContent = 'Saved.'; } catch (e) { errBox(e); } };
}

/* ---- analytics ---- */
async function analytics(el) {
  const g = M.g, a = await api(`/api/dev/games/${g.id}/analytics?days=${M.days}`), T = a.totals, E = a.engagement, Q = a.quality;
  const trend = T.downloadsPrev7d ? Math.round(100 * (T.downloads7d - T.downloadsPrev7d) / T.downloadsPrev7d) : null;
  const k = (n, l, extra = '') => `<div class="kpi"><div class="n">${n}</div><div class="l">${l}</div>${extra}</div>`;
  el.innerHTML = `<div class="flex" style="margin-bottom:12px"><select id="rng" style="width:140px"><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select><a class="btn sec sm" style="text-decoration:none" href="/api/dev/games/${g.id}/export.csv?days=${M.days}">Export CSV</a></div>
<div class="kpis">${k(T.downloads, 'Downloads', trend != null ? `<div class="d ${trend >= 0 ? 'up' : 'dn'}">${trend >= 0 ? '▲' : '▼'} ${Math.abs(trend)}% vs prev 7d</div>` : '')}${k(T.activeInstalls, 'Active installs', `<div class="d mute">${T.uninstallRate}% uninstalled</div>`)}${k(T.sessions, 'Sessions', `<div class="d mute">${T.sessionsPerPlayer} per player</div>`)}${k(T.playHours + ' h', 'Total play time')}${k(fmtT(T.avgSessionSeconds), 'Avg session')}${k(T.avgPlayMinutesPerPlayer + ' min', 'Play time per player')}${k(E.dau + ' / ' + E.wau + ' / ' + E.mau, 'DAU / WAU / MAU', `<div class="d mute">Stickiness ${E.stickinessPct}%</div>`)}${k(Q.ratingAvg ?? '-', 'Rating', `<div class="d mute">${Q.ratingCount} reviews</div>`)}${k('$' + T.grossRevenue, 'Gross revenue*', '<div class="d mute">*simulated</div>')}${k(Q.crashFreePlayersPct + '%', 'Crash-free players')}</div>
<div class="row" style="margin-top:14px"><div class="card"><h3>Downloads per day</h3>${spark(a.daily.map(x => x.downloads), 'downloads')}</div><div class="card"><h3>Play minutes per day</h3>${spark(a.daily.map(x => x.playMinutes), 'play minutes')}</div><div class="card"><h3>Daily active players</h3>${spark(a.daily.map(x => x.dau), 'dau')}</div></div>
<div class="row" style="margin-top:14px"><div class="card"><h3>Retention</h3>${hbars([{ label: 'Day 1', value: E.retentionD1 ?? 0, suffix: E.retentionD1 == null ? ' n/a' : '%' }, { label: 'Day 7', value: E.retentionD7 ?? 0, suffix: E.retentionD7 == null ? ' n/a' : '%' }, { label: 'Day 30', value: E.retentionD30 ?? 0, suffix: E.retentionD30 == null ? ' n/a' : '%' }], 100)}</div>
<div class="card"><h3>Session length</h3>${hbars(E.sessionLength.map(s => ({ label: s.label, value: s.count })), Math.max(1, ...E.sessionLength.map(s => s.count)))}</div>
<div class="card"><h3>Ratings</h3>${hbars(Q.ratingDistribution.slice().reverse().map(s => ({ label: s.stars + ' ★', value: s.count })), Math.max(1, ...Q.ratingDistribution.map(s => s.count)))}</div></div>
${a.versions.length ? `<div class="card" style="margin-top:14px"><h3>Usage by version</h3>${a.versions.map(v => `<div class="mute" style="font-size:13px">v${v.version}: ${v.sessions} sessions, ${fmtT(v.playSeconds)}</div>`).join('')}</div>` : ''}`;
  $('#rng').value = M.days; $('#rng').onchange = e => { M.days = +e.target.value; renderSection(); };
}

/* ---- reviews ---- */
async function reviews(el) {
  const { reviews: rv } = await api(`/api/dev/games/${M.id}/reviews`);
  el.innerHTML = `<div class="card"><h3>Reviews (${rv.length})</h3>${rv.map(r => `<div class="review" style="${r.hidden ? 'opacity:.55' : ''}"><span class="stars">${'★'.repeat(r.rating)}</span> <span class="mute">${new Date(r.at).toLocaleDateString()}</span>${r.hidden ? ' <span class="pill draft">hidden from store</span>' : ''}<div>${esc(r.text)}</div>${r.reply ? `<div class="reply"><b>Your reply:</b> ${esc(r.reply)}</div>` : ''}
<div class="flex" style="margin-top:4px"><button class="btn sec sm" onclick="replyTo(${r.id})">${r.reply ? 'Edit reply' : 'Reply'}</button><button class="btn sec sm" onclick="hideR(${r.id},${r.hidden ? 0 : 1})">${r.hidden ? 'Show in store' : 'Hide from store'}</button></div></div>`).join('') || '<p class="mute">No reviews yet. Players can review after installing the game.</p>'}</div>`;
}
window.replyTo = async rid => { const t = prompt('Your reply'); if (t != null) { await api(`/api/dev/reviews/${rid}/reply`, { method: 'POST', body: { reply: t } }); renderSection(); } };
window.hideR = async (rid, h) => { await api(`/api/dev/reviews/${rid}/hide`, { method: 'POST', body: { hidden: !!h } }); renderSection(); };

/* ---- health & quality ---- */
async function quality(el) {
  const g = M.g, [h, a, rp] = await Promise.all([api(`/api/dev/games/${g.id}/health`), api(`/api/dev/games/${g.id}/analytics?days=30`), api(`/api/dev/games/${g.id}/reports`)]);
  const Q = a.quality, col = h.score >= 80 ? 'var(--good)' : h.score >= 55 ? 'var(--warn)' : 'var(--bad)';
  el.innerHTML = `<div class="row"><div class="card"><div class="flex"><div class="ring" style="--p:${h.score};--c:${col}"><span>${h.score}</span></div><div><h3>Store readiness</h3><div class="mute" style="font-size:13px">Checks run on the live version</div></div></div>
${h.items.map(i => `<div class="chk ${i.ok ? 'ok' : i.warn ? 'warn' : 'no'}"><i>${i.ok ? '✓' : i.warn ? '!' : '✕'}</i><div style="flex:1">${esc(i.label)}${i.ok ? '' : `<div class="mute" style="font-size:12px">${esc(i.fix)}</div>`}</div>${i.ok ? '' : `<button class="btn sec sm" onclick="M.section='${i.section}';shell();renderSection()">Fix</button>`}</div>`).join('')}</div>
<div class="card"><h3>Top errors (30 days)</h3>${Q.topErrors.map(e => `<div class="flex" style="font-size:13px;margin:6px 0"><span class="err">${e.n}×</span><span style="flex:1">${esc(e.message)}</span><button class="btn sec sm" data-fix="${esc(e.message)}">Fix with AI</button></div>`).join('') || '<span class="mute">No errors reported by players.</span>'}
<h3 style="margin-top:16px">Player reports (${rp.reports.length})</h3>${rp.reports.map(x => `<div style="font-size:13px"><span class="mute">${ago(x.at)}</span> ${esc(x.reason)}</div>`).join('') || '<span class="mute">No reports.</span>'}</div></div>`;
  document.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => { M.prefill = 'Fix this runtime error that players are hitting: ' + b.dataset.fix; M.section = 'editor'; shell(); renderSection(); });
}

/* ---- share & embed ---- */
async function share(el) {
  const g = M.g, live = g.status === 'published' || g.status === 'unlisted', pub = `${origin}/p/${g.slug}`;
  el.innerHTML = `${live ? '' : '<div class="banner">This game is not published yet, so these links will not work until you publish it.</div>'}<div class="card"><h3>Public game page</h3><p class="mute" style="margin:0 0 6px">Share this link anywhere. It shows a playable page with a link preview${g.status === 'unlisted' ? ' (unlisted: not shown in store search)' : ''}.</p><code class="block">${esc(pub)}</code>
<p><button class="btn sm" onclick="copyText('${esc(pub)}')">Copy link</button> <a class="btn sec sm" style="text-decoration:none" target="_blank" href="${esc(pub)}">Open</a></p></div>
<div class="card" style="margin-top:14px"><h3>Embed on another website</h3><code class="block">${esc(`<iframe src="${origin}/play/${g.id}" width="800" height="450" style="border:0" allow="autoplay" sandbox="allow-scripts allow-pointer-lock"></iframe>`)}</code><p><button class="btn sm" onclick="copyText(document.querySelectorAll('code.block')[1].textContent)">Copy embed code</button></p></div>
<div class="card" style="margin-top:14px"><h3>Visibility</h3><div class="flex">${g.status === 'published' ? `<button class="btn sec sm" onclick="setStatus('${g.id}','unlisted')">Make unlisted (link only)</button>` : ''}${g.status === 'unlisted' ? `<button class="btn sec sm" onclick="setStatus('${g.id}','published')">List in the Playstore</button>` : ''}<span class="mute">Published: shown in store search. Unlisted: only people with the link can find it.</span></div></div>`;
}
window.copyText = async t => { try { await navigator.clipboard.writeText(t); } catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } };

/* ---- settings ---- */
async function settings(el) {
  const g = M.g;
  el.innerHTML = `<div class="card"><h3>Maintenance mode</h3><p class="mute" style="margin:0 0 8px">Players see a maintenance message instead of the game. Preview still works.</p><label class="switch"><input type="checkbox" id="mm" ${g.maintenance ? 'checked' : ''}> Maintenance mode is ${g.maintenance ? 'ON' : 'off'}</label>
<label>Message shown to players</label><input id="mmsg" maxlength="200" value="${esc(g.maintenanceMsg)}" placeholder="We are making improvements. Please check back soon."><p><button class="btn sm" id="msave">Save</button></p></div>
<div class="card" style="margin-top:14px"><h3>Backups and exports</h3><div class="flex"><a class="btn sec sm" style="text-decoration:none" href="/api/dev/games/${g.id}/export.${g.target === 'template' ? 'html' : 'zip'}">Download current game (${g.target === 'template' ? '.html' : '.zip'})</a><a class="btn sec sm" style="text-decoration:none" href="/api/dev/games/${g.id}/export.json">Full data backup (.json)</a><a class="btn sec sm" style="text-decoration:none" href="/api/dev/games/${g.id}/export.csv?days=90">Analytics (.csv)</a></div></div>
<div class="card" style="margin-top:14px"><h3>Danger zone</h3><p class="mute" style="margin:0 0 8px">Deleting removes the game, all versions, players' data and reviews permanently. Download a backup first.</p><button class="btn bad sm" id="mdel">Delete this game</button></div>`;
  $('#msave').onclick = async () => { await api('/api/dev/games/' + g.id, { method: 'PATCH', body: { maintenance: $('#mm').checked, maintenanceMsg: $('#mmsg').value } }); await reload('settings'); };
  $('#mdel').onclick = async () => { if (confirm(`Delete "${g.title}" and all its data permanently?`)) { await api('/api/dev/games/' + g.id, { method: 'DELETE' }); M.id = null; devConsole(); } };
}
