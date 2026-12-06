/* Voxel sandbox engine: infinite chunked world, textured blocks with ambient occlusion, mining/building, day-night, mobs. */
const HELP = '<p><b>WASD</b> move &nbsp;·&nbsp; <b>Space</b> jump &nbsp;·&nbsp; <b>Shift</b> sprint &nbsp;·&nbsp; <b>Mouse</b> look<br><b>Left click</b> mine / attack &nbsp;·&nbsp; <b>Right click</b> place &nbsp;·&nbsp; <b>1-8 / wheel</b> choose block &nbsp;·&nbsp; <b>F</b> fly</p><p>Mine ore for points, build a shelter before night, and fight the creatures that come out in the dark.</p>';
const TOUCHBTN = [['Jump', ' '], ['Mine', 'x'], ['Place', 'c'], ['Next', 'e']];
const CS = 16, CH = 64, SEA = 14, RAD = D.difficulty >= 4 ? 4 : 5;
const THEME = { forest: { top: 1, tree: 'oak', sky: 0x8ec5ff }, candy: { top: 1, tree: 'oak', sky: 0xffb8e0 }, desert: { top: 4, tree: 'cactus', sky: 0xa8d8ff }, snow: { top: 8, tree: 'pine', sky: 0xb8d8f0 }, lava: { top: 12, tree: 'dead', sky: 0x7a3a2a }, haunted: { top: 12, tree: 'dead', sky: 0x6a5a8a }, cyber: { top: 12, tree: 'dead', sky: 0x7a6af0 }, ocean: { top: 4, tree: 'oak', sky: 0x7ad0ff }, space: { top: 12, tree: 'dead', sky: 0x4a4a8a } }[D.theme] || { top: 1, tree: 'oak', sky: 0x8ec5ff };
/* ---- texture atlas (procedural pixel art) ---- */
const TILE = 16, COLS = 8, ROWS = 4;
const atlas = document.createElement('canvas'); atlas.width = TILE * COLS; atlas.height = TILE * ROWS; const ac = atlas.getContext('2d');
function sr(s) { return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function drawTile(i, base, fn, seed) { const x0 = (i % COLS) * TILE, y0 = Math.floor(i / COLS) * TILE, r = sr(seed + i * 99); for (let y = 0; y < TILE; y++)for (let x = 0; x < TILE; x++) { let c = base; const v = (r() - .5) * 38; let col = fn ? fn(x, y, r) : null; const cc = col || c; const m = /#(..)(..)(..)/.exec(cc); ac.fillStyle = 'rgb(' + clamp(parseInt(m[1], 16) + v, 0, 255) + ',' + clamp(parseInt(m[2], 16) + v, 0, 255) + ',' + clamp(parseInt(m[3], 16) + v, 0, 255) + ')'; ac.fillRect(x0 + x, y0 + y, 1, 1); } }
const G = '#5a9e3c', DI = '#7a5230', ST = '#838383';
drawTile(0, G, null, 1); drawTile(1, DI, (x, y, r) => y < 4 + (x * 7 % 3) ? G : null, 2); drawTile(2, DI, null, 3); drawTile(3, ST, (x, y, r) => r() < .08 ? '#6a6a6a' : null, 4);
drawTile(4, '#dccb8a', null, 5); drawTile(5, '#6a4a2a', (x) => x % 4 === 0 ? '#54381d' : null, 6); drawTile(6, '#a07c48', (x, y) => (Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) | 0) % 3 === 0 ? '#7c5a30' : null, 7);
drawTile(7, '#3f8a2e', (x, y, r) => r() < .18 ? '#24601a' : null, 8); drawTile(8, '#b08850', (x, y) => y % 4 === 3 ? '#8c6a38' : null, 9); drawTile(9, '#f4f8ff', null, 10); drawTile(10, DI, (x, y) => y < 5 ? '#f4f8ff' : null, 11);
const ore = (c) => (x, y, r) => ((x * 3 + y * 5) % 7 === 0 || (x * 5 + y * 2) % 9 === 0) && r() < .75 ? c : null;
drawTile(11, ST, ore('#222222'), 12); drawTile(12, ST, ore('#f5d63d'), 13); drawTile(13, ST, ore('#4fe3e0'), 14);
drawTile(14, '#3a3a40', null, 15); drawTile(15, '#3a3a40', (x, y) => y < 3 ? '#555560' : null, 16); drawTile(16, '#a8483a', (x, y) => (y % 4 === 3 || (x + (y >> 2) * 4) % 8 === 7) ? '#d8cfc4' : null, 17); drawTile(17, '#f6dc7a', (x, y) => (x % 8 < 2 || y % 8 < 2) ? '#d9a93a' : null, 18);
const atlasTex = new THREE.CanvasTexture(atlas); atlasTex.magFilter = THREE.NearestFilter; atlasTex.minFilter = THREE.NearestFilter; atlasTex.colorSpace = THREE.SRGBColorSpace;
const BL = { 1: [0, 1, 2], 2: [2, 2, 2], 3: [3, 3, 3], 4: [4, 4, 4], 5: [6, 5, 6], 6: [7, 7, 7], 7: [8, 8, 8], 8: [9, 10, 2], 9: [11, 11, 11], 10: [12, 12, 12], 11: [13, 13, 13], 12: [14, 15, 2], 13: [16, 16, 16], 14: [17, 17, 17] };
const NAME = { 1: 'Grass', 2: 'Dirt', 3: 'Stone', 4: 'Sand', 5: 'Wood', 6: 'Leaves', 7: 'Planks', 8: 'Snow', 9: 'Coal', 10: 'Gold', 11: 'Diamond', 12: 'Ash', 13: 'Bricks', 14: 'Lamp' };
const HARD = { 1: .35, 2: .3, 3: .9, 4: .25, 5: .6, 6: .12, 7: .5, 8: .2, 9: 1.2, 10: 1.5, 11: 2, 12: .5, 13: .9, 14: .3 };
const DROP = { 1: 2, 9: 9, 3: 3 };
/* ---- world ---- */
const chunks = new Map(); const ck = (cx, cz) => cx + ',' + cz;
let seed = Math.floor(Math.random() * 9999);
function genChunk(cx, cz) {
  const b = new Uint8Array(CS * CH * CS), idx = (x, y, z) => (y * CS + z) * CS + x; const top = THEME.top;
  for (let z = 0; z < CS; z++)for (let x = 0; x < CS; x++) {
    const wx = cx * CS + x, wz = cz * CS + z; const hh = Math.floor(8 + fbm(wx * .018, wz * .018, seed) * 30 + fbm(wx * .07, wz * .07, seed + 5, 2) * 4);
    const h = clamp(hh, 3, CH - 12); const surf = h <= SEA + 1 ? 4 : top;
    for (let y = 0; y <= h; y++) {
      let id = y === h ? surf : y >= h - 3 ? (surf === 4 ? 4 : 2) : 3;
      if (id === 3) { const r = hash2(wx * 7 + y, wz * 13 - y, seed); if (r < .018) id = 9; else if (r < .0235 && y < 22) id = 10; else if (r < .0255 && y < 12) id = 11; if (y > 3 && y < h - 4 && vnoise(wx * .07 + y * .13, wz * .07 - y * .09, seed + 3) > .74) id = 0; }
      if (y === 0) id = 3; b[idx(x, y, z)] = id;
    }
    if (x > 2 && x < 13 && z > 2 && z < 13 && h > SEA + 1 && hash2(wx, wz, seed + 9) < (THEME.tree === 'cactus' ? .006 : .018)) {
      const th = THEME.tree === 'cactus' ? 3 : 4 + Math.floor(hash2(wx, wz, 4) * 2);
      if (THEME.tree === 'cactus') { for (let t = 1; t <= th; t++)b[idx(x, h + t, z)] = 6; }
      else {
        for (let t = 1; t <= th; t++)b[idx(x, h + t, z)] = 5;
        if (THEME.tree !== 'dead') for (let ly = th - 1; ly <= th + 2; ly++) { const rr = ly >= th + 1 ? 1 : 2; for (let dz = -rr; dz <= rr; dz++)for (let dx = -rr; dx <= rr; dx++) { if (Math.abs(dx) + Math.abs(dz) > rr + 1) continue; const yy = h + ly; if (yy < CH && b[idx(x + dx, yy, z + dz)] === 0) b[idx(x + dx, yy, z + dz)] = THEME.tree === 'pine' ? 6 : 6; } }
      }
    }
  }
  const c = { cx, cz, b, mesh: null, dirty: true }; chunks.set(ck(cx, cz), c); return c;
}
function getB(x, y, z) { if (y < 0) return 3; if (y >= CH) return 0; const cx = Math.floor(x / CS), cz = Math.floor(z / CS), c = chunks.get(ck(cx, cz)); if (!c) return 0; return c.b[(y * CS + (z - cz * CS)) * CS + (x - cx * CS)]; }
function setB(x, y, z, id) { const cx = Math.floor(x / CS), cz = Math.floor(z / CS), c = chunks.get(ck(cx, cz)); if (!c || y < 1 || y >= CH) return; const lx = x - cx * CS, lz = z - cz * CS; c.b[(y * CS + lz) * CS + lx] = id; c.dirty = true; mesh(c); const o = (dx, dz) => { const n = chunks.get(ck(cx + dx, cz + dz)); if (n) { n.dirty = true; mesh(n); } }; if (lx === 0) o(-1, 0); if (lx === CS - 1) o(1, 0); if (lz === 0) o(0, -1); if (lz === CS - 1) o(0, 1); }
const solid = (x, y, z) => getB(Math.floor(x), Math.floor(y), Math.floor(z)) !== 0;
const FACES = [{ n: [1, 0, 0], U: [0, 1, 0], V: [0, 0, 1], s: .8, t: 1 }, { n: [-1, 0, 0], U: [0, 0, 1], V: [0, 1, 0], s: .8, t: 1 }, { n: [0, 1, 0], U: [0, 0, 1], V: [1, 0, 0], s: 1, t: 0 }, { n: [0, -1, 0], U: [1, 0, 0], V: [0, 0, 1], s: .55, t: 2 }, { n: [0, 0, 1], U: [1, 0, 0], V: [0, 1, 0], s: .7, t: 1 }, { n: [0, 0, -1], U: [0, 1, 0], V: [1, 0, 0], s: .7, t: 1 }];
const CORN = [[0, 0], [1, 0], [1, 1], [0, 1]], AOV = [.5, .68, .84, 1];
const chunkMat = new THREE.MeshLambertMaterial({ map: atlasTex, vertexColors: true });
function mesh(c) {
  const pos = [], nor = [], uv = [], col = [], ind = []; const bx = c.cx * CS, bz = c.cz * CS;
  for (let y = 1; y < CH; y++)for (let z = 0; z < CS; z++)for (let x = 0; x < CS; x++) {
    const id = c.b[(y * CS + z) * CS + x]; if (!id) continue; const wx = bx + x, wz = bz + z;
    FACES.forEach((f, fi) => {
      const [nx, ny, nz] = f.n; if (getB(wx + nx, y + ny, wz + nz) !== 0) return;
      const tile = BL[id][f.t], u0 = (tile % COLS) / COLS, v0 = 1 - (Math.floor(tile / COLS) + 1) / ROWS; const base = pos.length / 3; const ao = [];
      const ox = wx + (nx > 0 ? 1 : 0), oy = y + (ny > 0 ? 1 : 0), oz = wz + (nz > 0 ? 1 : 0); const bright = id === 14 ? 1.15 : 1;
      CORN.forEach(([a, b2]) => {
        pos.push(ox + a * f.U[0] + b2 * f.V[0], oy + a * f.U[1] + b2 * f.V[1], oz + a * f.U[2] + b2 * f.V[2]); nor.push(nx, ny, nz);
        const su = a ? 1 : -1, sv = b2 ? 1 : -1, px = wx + nx, py = y + ny, pz = wz + nz;
        const s1 = getB(px + su * f.U[0], py + su * f.U[1], pz + su * f.U[2]) ? 1 : 0, s2 = getB(px + sv * f.V[0], py + sv * f.V[1], pz + sv * f.V[2]) ? 1 : 0, cr = getB(px + su * f.U[0] + sv * f.V[0], py + su * f.U[1] + sv * f.V[1], pz + su * f.U[2] + sv * f.V[2]) ? 1 : 0;
        const o = (s1 && s2) ? 0 : 3 - (s1 + s2 + cr); ao.push(o); const sh = (id === 14 ? 1 : f.s) * AOV[o] * bright; col.push(sh, sh, sh);
        const horizX = (fi === 0 || fi === 5); const tu = f.t === 1 ? (horizX ? b2 : a) : a, tv = f.t === 1 ? (horizX ? a : b2) : b2; uv.push(u0 + (.004 + tu * .992) / COLS, v0 + (.004 + tv * .992) / ROWS);
      });
      if (ao[0] + ao[2] < ao[1] + ao[3]) ind.push(base + 1, base + 2, base + 3, base + 1, base + 3, base); else ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
  }
  if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ind);
  c.mesh = new THREE.Mesh(g, chunkMat); c.mesh.frustumCulled = true; g.computeBoundingSphere(); scene.add(c.mesh); c.dirty = false;
}
/* ---- lighting, sky ---- */
const hemi = new THREE.HemisphereLight(0xffffff, 0x667788, 1.05); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, .75); scene.add(sun);
const skyDay = new THREE.Color(THEME.sky), skyNight = new THREE.Color(0x070b1c), skyDusk = new THREE.Color(0xff9a5a), skyNow = new THREE.Color();
scene.fog = new THREE.Fog(0x8ec5ff, 40, RAD * CS - 6);
const sunM = new THREE.Mesh(new THREE.BoxGeometry(24, 24, 1), new THREE.MeshBasicMaterial({ color: 0xfff1b0, fog: false })); const moonM = new THREE.Mesh(new THREE.BoxGeometry(18, 18, 1), new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false })); scene.add(sunM, moonM);
const starG = new THREE.BufferGeometry(); { const p = []; for (let i = 0; i < 500; i++) { const a = Math.random() * 6.28, e = Math.acos(Math.random()) , r = 420; p.push(Math.cos(a) * Math.sin(e) * r, Math.cos(e) * r, Math.sin(a) * Math.sin(e) * r); } starG.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); }
const stars = new THREE.Points(starG, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 })); scene.add(stars);
const clouds = []; for (let i = 0; i < 22; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(rnd(30, 70), 4, rnd(20, 40)), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85, fog: false })); m.position.set(rnd(-300, 300), 78 + rnd(0, 8), rnd(-300, 300)); scene.add(m); clouds.push(m); }
const water = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({ color: 0x2f6fd0, transparent: true, opacity: .62 })); water.rotation.x = -Math.PI / 2; scene.add(water);
const sel = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: 0x000000 })); scene.add(sel);
const hand = new THREE.Mesh(new THREE.BoxGeometry(.09, .09, .32), new THREE.MeshLambertMaterial({ color: 0xd9a37a })); hand.position.set(.26, -.24, -.5); camera.add(hand);
/* ---- player & game ---- */
let pl, inv, slot, day, dayT, health, hurtT, mineP, mineKey, mobs, spawnT, kills, mined, flying, regenT, lastScoreSent;
const HOT = [7, 3, 2, 4, 5, 6, 13, 14];
const hotEl = document.createElement('div'); hotEl.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);display:flex;gap:4px'; $('hud').appendChild(hotEl);
const infoEl = document.createElement('div'); infoEl.style.cssText = 'position:fixed;left:12px;top:10px;font:600 15px system-ui;line-height:1.6'; $('hud').appendChild(infoEl);
const crossEl = document.createElement('div'); crossEl.className = 'cross'; $('hud').appendChild(crossEl);
const flash = document.createElement('div'); flash.style.cssText = 'position:fixed;inset:0;background:#f00;opacity:0;pointer-events:none'; $('hud').appendChild(flash);
const slotEls = HOT.map((id, i) => { const d = document.createElement('div'); d.style.cssText = 'width:50px;height:54px;border:3px solid #444;background:rgba(0,0,0,.45);position:relative;border-radius:4px'; const cv = document.createElement('canvas'); cv.width = cv.height = TILE; cv.style.cssText = 'width:38px;height:38px;image-rendering:pixelated;margin:3px 3px 0'; const t = BL[id][1]; cv.getContext('2d').drawImage(atlas, (t % COLS) * TILE, Math.floor(t / COLS) * TILE, TILE, TILE, 0, 0, TILE, TILE); const n = document.createElement('span'); n.style.cssText = 'position:absolute;right:3px;bottom:0;font:700 12px system-ui'; d.append(cv, n); hotEl.appendChild(d); d._n = n; return d; });
function init() {
  seed = Math.floor(Math.random() * 9999); for (const c of chunks.values()) if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); } chunks.clear();
  for (let z = -2; z <= 2; z++)for (let x = -2; x <= 2; x++)genChunk(x, z);
  for (let z = -1; z <= 1; z++)for (let x = -1; x <= 1; x++)mesh(chunks.get(ck(x, z)));
  let sy = CH - 2; while (sy > 0 && !solid(8, sy, 8)) sy--;
  pl = { x: 8.5, y: sy + 2, z: 8.5, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: false }; inv = { 7: 40, 3: 20, 2: 20, 4: 10, 5: 10, 6: 10, 13: 10, 14: 6 }; slot = 0; day = 1; dayT = .08; health = 20; hurtT = 0; mineP = 0; mineKey = ''; mobs = []; spawnT = 3; kills = 0; mined = 0; flying = false; regenT = 0; lastScoreSent = 0;
  for (let i = 0; i < 6; i++) spawnMob('pig');
}
function at(m, x, y, z) { m.position.set(x, y, z); return m; }
function box(w, h, d, c) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c })); }
function spawnMob(type) {
  for (let t = 0; t < 14; t++) {
    const a = Math.random() * 6.28, r = rnd(14, 30), x = pl.x + Math.cos(a) * r, z = pl.z + Math.sin(a) * r; const c = chunks.get(ck(Math.floor(x / CS), Math.floor(z / CS))); if (!c) continue; let y = CH - 2; while (y > 0 && !solid(x, y, z)) y--; if (y <= SEA) continue;
    const g = new THREE.Group(); let m;
    if (type === 'zombie') { g.add(at(box(.6, .75, .35, 0x3b4a9c), 0, 1.0, 0)); g.add(at(box(.5, .5, .5, 0x5f9a4a), 0, 1.62, 0)); const arms = [-.4, .4].map(s => { const a2 = box(.2, .2, .7, 0x5f9a4a); a2.position.set(s, 1.2, .35); g.add(a2); return a2; }); const legs = [-.15, .15].map(s => { const l = box(.25, .65, .3, 0x2a2f6a); l.position.set(s, .33, 0); g.add(l); return l; }); m = { type, g, legs, hp: 6, w: .6, h: 1.8, speed: 2.3 + D.difficulty * .25 }; }
    else { g.add(at(box(.9, .6, .5, 0xf2a6b6), 0, .6, 0)); g.add(at(box(.4, .4, .4, 0xf6b8c6), .55, .72, 0)); const legs = [[-.3, -.15], [-.3, .15], [.3, -.15], [.3, .15]].map(([lx, lz]) => { const l = box(.14, .3, .14, 0xe090a0); l.position.set(lx, .15, lz); g.add(l); return l; }); m = { type, g, legs, hp: 3, w: .8, h: .9, speed: 1.1 }; }
    m.x = x; m.y = y + 1.01; m.z = z; m.vy = 0; m.yaw = Math.random() * 6.28; m.cd = 0; m.wander = 0; m.hurt = 0; scene.add(g); mobs.push(m); return;
  }
}
function boxHit(x, y, z, w, h) { const r = w / 2; for (let yy = Math.floor(y); yy <= Math.floor(y + h - .001); yy++)for (let zz = Math.floor(z - r); zz <= Math.floor(z + r); zz++)for (let xx = Math.floor(x - r); xx <= Math.floor(x + r); xx++)if (getB(xx, yy, zz)) return true; return false; }
function moveBody(o, w, h, dt) {
  let hitG = false; const sub = Math.ceil(Math.max(Math.abs(o.vx || 0), Math.abs(o.vy), Math.abs(o.vz || 0)) * dt / .3) || 1, st = dt / sub;
  for (let i = 0; i < sub; i++) {
    let nx = o.x + (o.vx || 0) * st; if (boxHit(nx, o.y, o.z, w, h)) { if (!boxHit(nx, o.y + 1.01, o.z, w, h) && o.ground) { o.y += 1.01; o.x = nx; } else { o.vx = 0; o.blocked = true; } } else o.x = nx;
    let nz = o.z + (o.vz || 0) * st; if (boxHit(o.x, o.y, nz, w, h)) { if (!boxHit(o.x, o.y + 1.01, nz, w, h) && o.ground) { o.y += 1.01; o.z = nz; } else { o.vz = 0; o.blocked = true; } } else o.z = nz;
    let ny = o.y + o.vy * st; if (boxHit(o.x, ny, o.z, w, h)) { if (o.vy < 0) hitG = true; o.vy = 0; } else o.y = ny;
  } o.ground = hitG;
}
function ray(maxD) {
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir); const o = camera.position; let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z); const sx = Math.sign(dir.x) || 1, sy = Math.sign(dir.y) || 1, sz = Math.sign(dir.z) || 1;
  const tdx = Math.abs(1 / (dir.x || 1e-9)), tdy = Math.abs(1 / (dir.y || 1e-9)), tdz = Math.abs(1 / (dir.z || 1e-9)); let tx = ((sx > 0 ? x + 1 : x) - o.x) / (dir.x || 1e-9), ty = ((sy > 0 ? y + 1 : y) - o.y) / (dir.y || 1e-9), tz = ((sz > 0 ? z + 1 : z) - o.z) / (dir.z || 1e-9); let n = [0, 0, 0], t = 0;
  while (t < maxD) { if (getB(x, y, z)) return { x, y, z, n, t, dir }; if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; n = [-sx, 0, 0]; } else if (ty < tz) { y += sy; t = ty; ty += tdy; n = [0, -sy, 0]; } else { z += sz; t = tz; tz += tdz; n = [0, 0, -sz]; } }
  return null;
}
function hurt(d) { if (hurtT > 0) return; health -= d; hurtT = .6; SFX.hurt(); flash.style.opacity = .45; if (health <= 0) { health = 0; endGame(false, '<p>You survived <b>' + day + '</b> day(s), mined <b>' + mined + '</b> blocks and defeated <b>' + kills + '</b> monsters.</p>'); } }
function update(dt) {
  pl.yaw += yawIn; pl.pitch = clamp(pl.pitch + pitchIn, -1.5, 1.5);
  if (hitK('f')) { flying = !flying; toast(flying ? 'Fly mode on' : 'Fly mode off'); }
  for (let i = 1; i <= 8; i++) if (hitK(String(i))) slot = i - 1; if (mouse.wheel) slot = (slot + mouse.wheel + 8) % 8; if (hitK('e')) slot = (slot + 1) % 8;
  const mv = moveVec(), sp = (keys.Shift ? 6.4 : 4.4) * (flying ? 2.2 : 1), s = Math.sin(pl.yaw), c = Math.cos(pl.yaw);
  const inWater = pl.y + .9 < SEA + .85 && !solid(pl.x, pl.y + .9, pl.z) && pl.y < SEA + .3;
  const tvx = (mv.x * c + mv.y * s) * sp * (inWater ? .55 : 1), tvz = (-mv.x * s + mv.y * c) * sp * (inWater ? .55 : 1); pl.vx = lerp(pl.vx, tvx, Math.min(1, dt * (pl.ground ? 14 : 5))); pl.vz = lerp(pl.vz, tvz, Math.min(1, dt * (pl.ground ? 14 : 5)));
  if (flying) { pl.vy = ((keys[' '] ? 1 : 0) - (keys.Shift ? 1 : 0) - (keys.Control ? 1 : 0)) * 8; }
  else if (inWater) { pl.vy = lerp(pl.vy, keys[' '] ? 3.2 : -2, dt * 4); }
  else { pl.vy -= 28 * dt; if (keys[' '] && pl.ground) { pl.vy = 8.6; pl.ground = false; } }
  pl.vy = Math.max(pl.vy, -40); const vyBefore = pl.vy; pl.blocked = false; moveBody(pl, .6, 1.75, dt); if (vyBefore < -17 && pl.ground && !flying) hurt(Math.floor((-vyBefore - 15) / 2));
  camera.position.set(pl.x, pl.y + 1.62, pl.z); camera.rotation.set(pl.pitch, pl.yaw, 0, 'YXZ');
  /* targeting & mining */
  let tgtMob = null; { const dir = new THREE.Vector3(); camera.getWorldDirection(dir); let best = 3.4; for (const m of mobs) { const dx = m.x - pl.x, dy = m.y + m.h / 2 - (pl.y + 1.62), dz = m.z - pl.z, d = Math.hypot(dx, dy, dz); if (d < best && (dx * dir.x + dy * dir.y + dz * dir.z) / d > .93) { best = d; tgtMob = m; } } }
  const hitB = ray(6); sel.visible = !!hitB && !tgtMob; if (hitB) sel.position.set(hitB.x + .5, hitB.y + .5, hitB.z + .5);
  const wantMine = mouse.l || keys.x, wantPlace = mouse.pr || hitK('c'); let swing = 0;
  if (wantMine) {
    swing = 1;
    if (tgtMob) { if (mouse.pl || hitK('x') || mineP <= 0) { if (!(mineKey === 'atk')) { } } mineP += dt; if (mineP > .35) { mineP = 0; tgtMob.hp -= 3; tgtMob.hurt = .3; tgtMob.kx = (tgtMob.x - pl.x); tgtMob.kz = (tgtMob.z - pl.z); const kl = Math.hypot(tgtMob.kx, tgtMob.kz) || 1; tgtMob.vx = tgtMob.kx / kl * 7; tgtMob.vz = tgtMob.kz / kl * 7; tgtMob.vy = 5; SFX.hit(); if (tgtMob.hp <= 0) { scene.remove(tgtMob.g); mobs.splice(mobs.indexOf(tgtMob), 1); kills++; score += tgtMob.type === 'zombie' ? 10 : 5; if (tgtMob.type === 'pig') { health = Math.min(20, health + 4); toast('Ate pork: +health'); } SFX.pick(); } } }
    else if (hitB) { const key = hitB.x + ',' + hitB.y + ',' + hitB.z; if (key !== mineKey) { mineKey = key; mineP = 0; } const id = getB(hitB.x, hitB.y, hitB.z); mineP += dt; if (mineP >= HARD[id]) { setB(hitB.x, hitB.y, hitB.z, 0); const d = DROP[id] || id; if (inv[d] === undefined) inv[d] = 0; inv[d]++; mined++; score += { 9: 5, 10: 25, 11: 100 }[id] || 1; SFX.pick(); if (id === 11) toast('Diamond! +100'); else if (id === 10) toast('Gold! +25'); mineP = 0; mineKey = ''; } }
  } else { mineP = 0; mineKey = ''; }
  if (wantPlace && hitB && !tgtMob) { const px = hitB.x + hitB.n[0], py = hitB.y + hitB.n[1], pz = hitB.z + hitB.n[2], id = HOT[slot]; if (!getB(px, py, pz) && (inv[id] || 0) > 0 && !(px + 1 > pl.x - .3 && px < pl.x + .3 && pz + 1 > pl.z - .3 && pz < pl.z + .3 && py + 1 > pl.y && py < pl.y + 1.8)) { setB(px, py, pz, id); inv[id]--; SFX.place(); } }
  hand.rotation.x = swing ? -Math.abs(Math.sin(tAll * 14)) * .9 : lerp(hand.rotation.x, 0, .2); hand.position.z = -.5 - (swing ? Math.abs(Math.sin(tAll * 14)) * .12 : 0);
  /* streaming */
  const pcx = Math.floor(pl.x / CS), pcz = Math.floor(pl.z / CS); let gen = 0;
  for (let r = 0; r <= RAD + 1 && gen < 4; r++)for (let dz = -r; dz <= r && gen < 4; dz++)for (let dx = -r; dx <= r && gen < 4; dx++) { if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; if (!chunks.has(ck(pcx + dx, pcz + dz))) { genChunk(pcx + dx, pcz + dz); gen++; } }
  let mm = 0; for (let r = 0; r <= RAD && mm < 2; r++)for (let dz = -r; dz <= r && mm < 2; dz++)for (let dx = -r; dx <= r && mm < 2; dx++) { if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; const c = chunks.get(ck(pcx + dx, pcz + dz)); if (c && !c.mesh && c.dirty) { let ok = true; for (let a = -1; a <= 1; a++)for (let b = -1; b <= 1; b++)if (!chunks.has(ck(c.cx + a, c.cz + b))) ok = false; if (ok) { mesh(c); mm++; } } }
  for (const c of chunks.values()) if (c.mesh) c.mesh.visible = Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz)) <= RAD;
  /* day & night */
  dayT += dt / 220; if (dayT >= 1) { dayT -= 1; day++; toast('Day ' + day); score += 50; }
  const ang = dayT * Math.PI * 2, sh = Math.sin(ang); const sd = new THREE.Vector3(Math.cos(ang), sh, .25).normalize();
  sun.position.copy(camera.position).addScaledVector(sd, 100); sun.target = scene.children[0]; sun.intensity = clamp(sh * 1.4 + .2, 0, 1) * .8; hemi.intensity = clamp(.28 + clamp(sh + .35, 0, 1) * .85, .28, 1.1);
  const dayK = clamp(sh * 2.2 + .4, 0, 1), dusk = clamp(1 - Math.abs(sh) * 4, 0, 1) * .8; skyNow.copy(skyNight).lerp(skyDay, dayK).lerp(skyDusk, dusk * .55); scene.background = skyNow; scene.fog.color.copy(skyNow);
  sunM.position.copy(camera.position).addScaledVector(sd, 380); sunM.lookAt(camera.position); moonM.position.copy(camera.position).addScaledVector(sd, -380); moonM.lookAt(camera.position); stars.position.copy(camera.position); stars.material.opacity = clamp(-sh * 2.5, 0, 1);
  clouds.forEach(m => { m.position.x += dt * 2; if (m.position.x > camera.position.x + 320) m.position.x -= 640; m.position.z += 0; m.material.color.setScalar(.25 + .75 * dayK); });
  water.position.set(pl.x, SEA + .82, pl.z); water.material.opacity = .62;
  const night = sh < -.08;
  /* mobs */
  spawnT -= dt; if (spawnT <= 0) { spawnT = night ? Math.max(2.5, 8 - D.difficulty - day) : 10; const z = mobs.filter(m => m.type === 'zombie').length, p = mobs.filter(m => m.type === 'pig').length; if (night && z < 3 + D.difficulty + Math.min(day, 4)) spawnMob('zombie'); else if (!night && p < 6) spawnMob('pig'); }
  for (let i = mobs.length - 1; i >= 0; i--) {
    const m = mobs[i], dx = pl.x - m.x, dz = pl.z - m.z, d = Math.hypot(dx, dz); m.hurt -= dt; m.cd -= dt;
    if (m.type === 'zombie') { if (!night && d > 8) { m.burn = (m.burn || 0) + dt; } if (m.burn > 5 || d > 60) { scene.remove(m.g); mobs.splice(i, 1); continue; } if (m.hurt <= 0 && d < 24) { m.vx = dx / d * m.speed; m.vz = dz / d * m.speed; m.yaw = Math.atan2(dx, dz); } if (d < 1.3 && Math.abs(pl.y - m.y) < 1.6 && m.cd <= 0) { m.cd = 1; hurt(2 + (D.difficulty > 3 ? 1 : 0)); pl.vy = Math.max(pl.vy, 3); pl.vx += dx / d * -6; } }
    else { m.wander -= dt; if (m.wander <= 0) { m.wander = rnd(2, 5); const a = Math.random() * 6.28, on = Math.random() < .6; m.vx = on ? Math.cos(a) * m.speed : 0; m.vz = on ? Math.sin(a) * m.speed : 0; if (on) m.yaw = Math.atan2(m.vx, m.vz); } if (d > 70) { scene.remove(m.g); mobs.splice(i, 1); continue; } }
    m.vy -= 26 * dt; if (m.blocked && m.ground) m.vy = 7.5; m.blocked = false; if (m.hurt > 0) { m.vx *= .92; m.vz *= .92; } moveBody(m, m.w, m.h, dt); if (m.y < 0) { scene.remove(m.g); mobs.splice(i, 1); continue; }
    m.g.position.set(m.x, m.y, m.z); m.g.rotation.y = m.yaw; const ph = Math.hypot(m.vx, m.vz) > .2 ? Math.sin(tAll * 9) : 0; m.legs.forEach((l, k) => l.rotation.x = ph * .7 * (k % 2 ? 1 : -1)); m.g.traverse(o => { if (o.material && o.material.emissive) o.material.emissive.setHex(m.hurt > 0 ? 0x992222 : (m.burn > 0 ? 0x552200 : 0)); });
  }
  hurtT -= dt; flash.style.opacity = Math.max(0, parseFloat(flash.style.opacity) - dt * 1.6); regenT += dt; if (regenT > 5 && health < 20) { health++; regenT = 0; }
  if (tAll - lastScoreSent > 20) { lastScoreSent = tAll; GS.score(score); }
  /* HUD */
  const hearts = '♥'.repeat(Math.ceil(health / 2)) + '<span style="opacity:.3">' + '♥'.repeat(10 - Math.ceil(health / 2)) + '</span>'; const hh = Math.floor(((dayT * 24) + 6) % 24), mn = Math.floor((((dayT * 24) + 6) % 1) * 60);
  infoEl.innerHTML = '<span style="color:#ff5d73;font-size:20px">' + hearts + '</span><br>Day ' + day + ' &nbsp; ' + String(hh).padStart(2, '0') + ':' + String(mn).padStart(2, '0') + (night ? ' 🌙' : ' ☀') + '<br>Score ' + score + (flying ? '<br>FLYING' : '') + (mineP > 0 && hitB ? '<br>Mining <span class="bar"><i style="width:' + Math.min(100, mineP / HARD[getB(hitB.x, hitB.y, hitB.z)] * 100) + '%;background:#ffd166"></i></span>' : '');
  slotEls.forEach((el, i) => { el.style.borderColor = i === slot ? '#fff' : '#444'; el._n.textContent = inv[HOT[i]] || 0; el.style.opacity = (inv[HOT[i]] || 0) > 0 ? 1 : .45; });
  sel.material.color.setHex(mineP > 0 ? 0xff3030 : 0x000000);
}
function idleUpdate(dt) { camera.position.set(8 + Math.cos(tAll * .15) * 16, 40, 8 + Math.sin(tAll * .15) * 16); camera.rotation.set(-.5, -tAll * .15 + Math.PI / 2, 0, 'YXZ'); if (!chunks.size) { for (let z = -2; z <= 2; z++)for (let x = -2; x <= 2; x++)genChunk(x, z); for (let z = -1; z <= 1; z++)for (let x = -1; x <= 1; x++)mesh(chunks.get(ck(x, z))); } scene.background = skyDay; scene.fog.color.copy(skyDay); water.position.set(8, SEA + .82, 8); sun.position.set(40, 80, 20); }
