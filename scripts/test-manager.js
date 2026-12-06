// Game Manager test: staged releases, listing/SEO, health, maintenance, review moderation, public page, activity, and a headless UI pass.
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
const PORT = 3178, base = `http://127.0.0.1:${PORT}`;
const J = async (p, body, method) => { const r = await fetch(base + p, body !== undefined || method ? { method: method || 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) } : undefined); const t = await r.text(); try { const j = JSON.parse(t); j._s = r.status; return j; } catch { return { _s: r.status, _t: t }; } };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mgr-'));
  const srv = spawn(process.execPath, ['--no-warnings', 'server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, STUDIO_DB: path.join(tmp, 'db.sqlite'), STUDIO_DATA: tmp, STUDIO_ENGINE: 'templates', GEMINI_API_KEY: '' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/status'); break; } catch { await new Promise(r => setTimeout(r, 200)); } }
    const { jobId } = await J('/api/generate', { prompt: 'neon space shooter with alien bosses' }); let job; for (let i = 0; i < 60; i++) { job = await J('/api/jobs/' + jobId); if (job.status !== 'running') break; await new Promise(r => setTimeout(r, 300)); }
    assert.strictEqual(job.status, 'done', job.error); const id = job.gameId;
    let g = await J('/api/dev/games/' + id); assert.strictEqual(g.status, 'draft'); assert.strictEqual(g.visualEditor, true);
    // publish ships v1; later edits are DRAFTS and do not change what players get
    assert.strictEqual((await J(`/api/dev/games/${id}/status`, { status: 'published' })).status, 'published');
    g = await J('/api/dev/games/' + id); assert.strictEqual(g.liveVersion, 1);
    const live1 = await (await fetch(`${base}/play/${id}?device=t1`)).text();
    const d = await J(`/api/dev/games/${id}/design`, { difficulty: 5, heroColor: '#ff0000' }); assert.strictEqual(d.version, 2, JSON.stringify(d));
    g = await J('/api/dev/games/' + id); assert.strictEqual(g.version, 2); assert.strictEqual(g.liveVersion, 1); assert.strictEqual(g.design.difficulty, 5);
    assert.strictEqual(await (await fetch(`${base}/play/${id}?device=t1`)).text(), live1, 'players must still get v1');
    const pre = await (await fetch(`${base}/play/${id}?preview=1`)).text(); assert(pre.includes('"version":2') && pre !== live1, 'preview shows the draft');
    assert((await (await fetch(`${base}/play/${id}?preview=1&v=1`)).text()).includes('"version":1'));
    assert((await fetch(`${base}/play/${id}?preview=1&v=99`)).status === 404);
    // async AI-editor job (offline template engine understands simple edits)
    const uj = await J(`/api/dev/games/${id}/update-job`, { instruction: 'make it easier and blue' }); let u; for (let i = 0; i < 60; i++) { u = await J('/api/jobs/' + uj.jobId); if (u.status !== 'running') break; await new Promise(r => setTimeout(r, 200)); }
    assert.strictEqual(u.status, 'done', u.error); assert.strictEqual(u.version, 3); assert(u.steps.length >= 1);
    // release and roll back
    assert.strictEqual((await J(`/api/dev/games/${id}/release`, { version: 3 })).liveVersion, 3);
    assert(!(await (await fetch(`${base}/play/${id}?device=t1`)).text()).includes('"version":1'));
    assert.strictEqual((await J(`/api/dev/games/${id}/rollback`, { version: 1 })).liveVersion, 1); assert.strictEqual((await J('/api/dev/games/' + id)).version, 3);
    assert.strictEqual((await J(`/api/dev/games/${id}/restore`, { version: 2 })).ok, 1); assert.strictEqual((await J('/api/dev/games/' + id)).version, 2);
    assert.strictEqual((await J(`/api/dev/games/${id}/release`, { version: 42 }))._s, 404);
    const nv = await J(`/api/dev/games/${id}/update`, { instruction: 'make it harder' }); assert.strictEqual(nv.version, 4, 'new versions never reuse numbers after a restore');
    // listing, slug, validation, public page
    assert.strictEqual((await J('/api/dev/games/' + id, { description: 'A fast neon shooter where you fight alien bosses across five levels.', tags: 'Space, Arcade!, shooter', slug: 'Bad Slug' }, 'PATCH'))._s, 400);
    assert.strictEqual((await J('/api/dev/games/' + id, { description: 'A fast neon shooter where you fight alien bosses across five levels.', tags: 'Space, Arcade!, shooter', slug: 'neon-blaster', title: 'Neon Blaster' }, 'PATCH')).ok, 1);
    g = await J('/api/dev/games/' + id); assert.strictEqual(g.slug, 'neon-blaster'); assert.strictEqual(g.tags, 'space,arcade,shooter'); assert.strictEqual(g.title, 'Neon Blaster');
    const pub = await (await fetch(`${base}/p/neon-blaster`)).text(); assert(pub.includes('og:title') && pub.includes('Neon Blaster') && pub.includes(`/play/${id}`));
    assert.strictEqual((await fetch(`${base}/p/nope-nope`)).status, 404);
    // maintenance mode
    await J('/api/dev/games/' + id, { maintenance: true, maintenanceMsg: 'Back at noon' }, 'PATCH');
    const mt = await (await fetch(`${base}/play/${id}?device=t1`)).text(); assert(mt.includes('under maintenance') && mt.includes('Back at noon') && !mt.includes('__GS'));
    assert((await (await fetch(`${base}/play/${id}?preview=1`)).text()).includes('__GS'), 'preview works during maintenance');
    let h = await J(`/api/dev/games/${id}/health`); assert(h.items.find(i => i.id === 'maint' && !i.ok)); await J('/api/dev/games/' + id, { maintenance: false }, 'PATCH');
    h = await J(`/api/dev/games/${id}/health`); assert(h.score >= 80 && h.items.find(i => i.id === 'desc').ok, JSON.stringify(h));
    // review moderation affects store + ratings
    await J(`/api/store/${id}/install`, { deviceId: 'p1' }); await J(`/api/store/${id}/review`, { deviceId: 'p1', rating: 1, text: 'spam spam' });
    const rv = (await J(`/api/dev/games/${id}/reviews`)).reviews; assert.strictEqual(rv.length, 1);
    assert.strictEqual((await J('/api/store/' + id)).reviews.length, 1); await J(`/api/dev/reviews/${rv[0].id}/hide`, { hidden: true });
    const st = await J('/api/store/' + id); assert.strictEqual(st.reviews.length, 0); assert.strictEqual(st.ratingAvg, null);
    // activity log + backup + exports
    const act = (await J(`/api/dev/games/${id}/activity`)).activity.map(a => a.msg).join('|'); for (const w of ['Published v1', 'Released v3', 'Rolled live game back', 'Saved draft v2', 'Maintenance'.toLowerCase() === 'x' ? '' : 'maintenance ON', 'Hid a review']) assert(act.includes(w), 'activity missing: ' + w + ' in ' + act);
    const bk = await J(`/api/dev/games/${id}/export.json`); assert(bk.game && bk.versions.length === 4 && bk.activity.length > 5);
    assert((await (await fetch(`${base}/api/dev/games/${id}/export.html?version=1`)).text()).includes('<canvas'));
    // unpublish hides it everywhere
    await J(`/api/dev/games/${id}/status`, { status: 'draft' }); assert.strictEqual((await fetch(`${base}/p/neon-blaster`)).status, 404); assert.strictEqual((await fetch(`${base}/play/${id}`)).status, 404);
    await J(`/api/dev/games/${id}/status`, { status: 'unlisted' }); assert.strictEqual((await fetch(`${base}/p/neon-blaster`)).status, 200); assert(!(await J('/api/store')).games.some(x => x.id === id));
    // UI pass
    const tc = require('../src/agent/toolchain').detect();
    if (tc.playwright) {
      const { chromium } = require('playwright'); const b = await chromium.launch({ executablePath: tc.chrome }); const pg = await b.newPage({ viewport: { width: 1280, height: 900 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
      await pg.goto(base); await pg.click('[data-t=console]'); await pg.waitForSelector('tr.click'); await pg.click('tr.click'); await pg.waitForSelector('.side button');
      for (const [s, probe] of [['overview', 'Game health'], ['editor', 'AI editor'], ['versions', 'Versions'], ['listing', 'How it looks in the store'], ['analytics', 'Downloads per day'], ['reviews', 'Reviews ('], ['quality', 'Store readiness'], ['share', 'Embed on another website'], ['settings', 'Maintenance mode']]) {
        await pg.click(`.side button[data-s=${s}]`); await pg.waitForFunction(p => document.querySelector('#sec').textContent.includes(p), probe, { timeout: 8000 });
      }
      await pg.click('.side button[data-s=editor]'); await pg.waitForSelector('#cs'); await pg.fill('#ci', 'make it easier'); await pg.click('#cs'); await pg.waitForFunction(() => document.querySelector('#msgs').textContent.includes('Saved as draft v5'), null, { timeout: 15000 });
      await pg.screenshot({ path: path.join(tmp, 'manager.png') }); if (process.env.SHOT) fs.copyFileSync(path.join(tmp, 'manager.png'), process.env.SHOT);
      await b.close(); assert(!errs.length, 'UI errors: ' + errs.join('|'));
    } else console.log('(UI pass skipped: no playwright)');
    console.log('Game Manager checks passed');
  } finally { srv.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch(e => { console.error('MANAGER TEST FAIL', e); process.exit(1); });
