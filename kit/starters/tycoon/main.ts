// Tycoon starter ("Cafe Empire", fully original). Studied principles (Idle Miner Tycoon, AdVenture Capitalist, Eatventure-style cafes, Hay Day):
// earn -> upgrade -> earn more, tap to serve plus managers that automate, milestone multipliers, prestige stars, offline earnings, always-visible progress.
import * as THREE from 'three';
import { Game, Particles, clamp, Rand } from 'studio-kit';

interface Customer { g: THREE.Group; st: Station; to: THREE.Vector3; state: 'walk' | 'queue' | 'served' | 'leave'; ph: number }
interface Station { name: string; color: number; unlockCost: number; base: number; cycle: number; x: number; level: number; manager: boolean; t: number; busy: Customer | null; queue: Customer[]; group: THREE.Group; bar: THREE.Mesh; steam: THREE.Vector3; card: HTMLElement | null }
const DEF = [['Coffee Bar', 0xc98b5a, 0, 4, 2.2], ['Bakery', 0xf0b35a, 250, 22, 3], ['Grill', 0xe0654e, 2500, 150, 4], ['Dessert Lab', 0xe58bd0, 20000, 900, 5]] as const;
const GOAL = 1_000_000;
const fmt = (n: number): string => n < 1000 ? n.toFixed(n < 10 ? 1 : 0) : n < 1e6 ? (n / 1e3).toFixed(n < 1e4 ? 2 : 1) + 'K' : n < 1e9 ? (n / 1e6).toFixed(2) + 'M' : (n / 1e9).toFixed(2) + 'B';

const game = new Game({ title: 'Cafe Empire', tagline: 'Serve coffee, hire managers and grow a tiny cafe into an empire.', help: '<p>Tap a station to serve a customer · Upgrade stations and hire managers so they work by themselves · Earn Michelin stars with prestige</p>', pointerLock: false, bloom: 0.3, fov: 34, background: 0x2b2234, shadows: true });
const scene = game.scene, cam = game.camera as THREE.PerspectiveCamera, fx = new Particles(scene, 2000), rnd = new Rand(9);
scene.add(new THREE.HemisphereLight(0xffe9cf, 0x4a3a52, 0.9)); const sun = new THREE.DirectionalLight(0xfff0d8, 2.2); sun.position.set(-6, 14, 8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -14; sc.right = sc.top = 14; scene.add(sun);
// room
const floor = new THREE.Mesh(new THREE.PlaneGeometry(22, 16), new THREE.MeshStandardMaterial({ color: 0xe8c9a0, roughness: 0.85 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const wall = new THREE.Mesh(new THREE.BoxGeometry(22, 6, 0.4), new THREE.MeshStandardMaterial({ color: 0xf2dcc4, roughness: 0.9 })); wall.position.set(0, 3, -5.2); wall.receiveShadow = true; scene.add(wall);
const trim = new THREE.Mesh(new THREE.BoxGeometry(22, 0.4, 0.5), new THREE.MeshStandardMaterial({ color: 0x7a4b2e })); trim.position.set(0, 0.2, -4.95); scene.add(trim);
for (const x of [-8, 0, 8]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(3, 2.4), new THREE.MeshBasicMaterial({ color: 0x9fd8ff })); w.position.set(x, 3.4, -4.9); scene.add(w); const fr = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 0.1), new THREE.MeshStandardMaterial({ color: 0x7a4b2e })); fr.position.set(x, 3.4, -5.02); scene.add(fr); }
const sign = new THREE.Mesh(new THREE.BoxGeometry(5, 0.9, 0.2), new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb050, emissiveIntensity: 0.8 })); sign.position.set(0, 5.1, -4.9); scene.add(sign);
const rug = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshStandardMaterial({ color: 0x8a3b4a, roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.02, 5.2); scene.add(rug);
for (const [x, z] of [[-10, -3], [10, -3], [-10, 4], [10, 4]]) { const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.4, 0.7, 12), new THREE.MeshStandardMaterial({ color: 0xb5553a })), leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1), new THREE.MeshStandardMaterial({ color: 0x4caf50, roughness: 0.8 })); pot.position.set(x, 0.35, z); leaf.position.set(x, 1.3, z); pot.castShadow = leaf.castShadow = true; scene.add(pot, leaf); }
// stations
const stations: Station[] = DEF.map(([name, color, unlockCost, base, cycle], i) => {
  const x = -7.5 + i * 5, g = new THREE.Group(), col = new THREE.Color(color); g.position.set(x, 0, -3.2);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.2, 1.5), new THREE.MeshStandardMaterial({ color: 0x6b4228, roughness: 0.6 })), top = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.15, 1.7), new THREE.MeshStandardMaterial({ color: 0xf3ebe0, roughness: 0.3 })); counter.position.y = 0.6; top.position.y = 1.28;
  const machine = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 0.9), new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.3, emissive: col, emissiveIntensity: 0.12 })); machine.position.set(-0.7, 2.0, -0.1);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, roughness: 0.1 })); dome.position.set(0.9, 1.4, 0.1);
  const worker = new THREE.Group(); const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.6, 6, 12), new THREE.MeshStandardMaterial({ color: 0xffffff })), head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), new THREE.MeshStandardMaterial({ color: 0xf1c9a5 })), hat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0xffffff })); body.position.y = 0.8; head.position.y = 1.5; hat.position.y = 1.82; worker.add(body, head, hat); worker.position.set(0.2, 0, -0.9); worker.name = 'worker';
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.2), new THREE.MeshBasicMaterial({ color: 0x7dff9a })); bar.position.set(0, 3.5, 0.8); bar.scale.x = 0.001;
  g.add(counter, top, machine, dome, worker, bar); g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); g.userData.i = i; scene.add(g);
  return { name, color, unlockCost, base, cycle, x, level: i === 0 ? 1 : 0, manager: false, t: 0, busy: null, queue: [], group: g, bar, steam: new THREE.Vector3(x - 0.7, 2.8, -3.3), card: null };
});
// state
let cash = 0, lifetime = 0, stars = 0, spawnT = 1, bulk = 1, saveT = 0; const customers: Customer[] = [];
const starMult = (): number => 1 + stars * 0.15, levelMult = (s: Station): number => Math.pow(2, Math.floor(s.level / 10));
const income = (s: Station): number => s.base * s.level * levelMult(s) * starMult(), cycleOf = (s: Station): number => s.cycle / (1 + Math.floor(s.level / 25) * 0.4);
const upCost = (s: Station, n: number): number => { let c = 0; for (let i = 0; i < n; i++) c += Math.ceil((s.unlockCost || 40) * 0.5 * Math.pow(1.17, s.level + i) + 10); return c; }, mgrCost = (s: Station): number => Math.max(100, s.unlockCost * 4);
const perSec = (): number => stations.reduce((a, s) => a + (s.level && s.manager ? income(s) / cycleOf(s) : 0), 0);
const prestigeGain = (): number => Math.floor(Math.sqrt(lifetime / 20000));
// UI
const ui = document.createElement('div'); ui.style.cssText = 'position:fixed;inset:0;pointer-events:none;font:600 14px system-ui,sans-serif;color:#fff;z-index:6;display:none;user-select:none';
const css = document.createElement('style'); css.textContent = '.gl{background:linear-gradient(180deg,rgba(52,36,58,.92),rgba(30,20,38,.94));border:1px solid rgba(255,196,120,.4);border-radius:14px;box-shadow:0 8px 24px rgba(0,0,0,.45);pointer-events:auto}.bt{border:0;border-radius:9px;padding:7px 10px;font:700 12px system-ui;cursor:pointer;color:#2a1a05;background:linear-gradient(180deg,#ffe08a,#e9a93b);white-space:nowrap}.bt:disabled{opacity:.4;cursor:default}.bt.g{background:linear-gradient(180deg,#9ce38f,#4fb25a)}.bt.p{background:linear-gradient(180deg,#e7b6ff,#a35ce0);color:#220a35}.cardc{flex:1;min-width:150px;padding:9px;display:flex;flex-direction:column;gap:5px}.cardc.lock{opacity:.8}.pb{height:6px;border-radius:4px;background:rgba(255,255,255,.15);overflow:hidden}.pb i{display:block;height:100%;background:#ffd24a}@keyframes pp{50%{transform:scale(1.2)}}.pp{animation:pp .25s}';
document.head.appendChild(css); document.body.appendChild(ui);
ui.innerHTML = '<div class="gl" style="position:absolute;top:10px;left:50%;transform:translateX(-50%);display:flex;gap:16px;padding:8px 16px;align-items:center;flex-wrap:wrap;justify-content:center;max-width:96vw"><span>💵 <b id="cash">0</b></span><span id="ps" style="opacity:.8"></span><span>⭐ <b id="stars">0</b></span><span id="goal" style="opacity:.8"></span><button class="bt" id="bulk">x1</button><button class="bt p" id="prest">Prestige</button></div><div id="cards" style="position:absolute;left:50%;bottom:8px;transform:translateX(-50%);display:flex;gap:8px;width:min(980px,98vw)"></div>';
const $ = (id: string): HTMLElement => ui.querySelector('#' + id) as HTMLElement;
stations.forEach((s, i) => { const c = document.createElement('div'); c.className = 'gl cardc'; s.card = c; $('cards').appendChild(c); c.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) { tap(s); return; } const a = b.dataset.a; if (a === 'up') upgrade(s); else if (a === 'mg') hire(s); else if (a === 'un') unlock(s); }); void i; });
function refresh(): void {
  $('cash').textContent = '$' + fmt(cash); $('ps').textContent = '+$' + fmt(perSec()) + '/s'; $('stars').textContent = stars + ' (+' + (stars * 15) + '%)'; $('goal').textContent = 'Goal $' + fmt(lifetime) + ' / ' + fmt(GOAL); $('bulk').textContent = 'x' + bulk;
  const pg = prestigeGain() - stars; ($('prest') as HTMLButtonElement).disabled = pg < 1; $('prest').textContent = pg >= 1 ? `Prestige +${pg}⭐` : 'Prestige (needs $20K)';
  for (const s of stations) { const c = s.card!; if (!s.level) { c.className = 'gl cardc lock'; c.innerHTML = `<b>${s.name}</b><span style="opacity:.8">Locked</span><button class="bt g" data-a="un" ${cash < s.unlockCost ? 'disabled' : ''}>Unlock $${fmt(s.unlockCost)}</button>`; continue; }
    c.className = 'gl cardc'; c.innerHTML = `<div style="display:flex;justify-content:space-between"><b>${s.name}</b><span>Lv ${s.level}</span></div><span style="opacity:.85">$${fmt(income(s))} / ${cycleOf(s).toFixed(1)}s${s.level % 10 ? ` · x2 at Lv ${Math.ceil(s.level / 10) * 10}` : ''}</span><div class="pb"><i style="width:${(s.level % 10) * 10}%"></i></div><div style="display:flex;gap:5px"><button class="bt g" data-a="up" ${cash < upCost(s, bulk) ? 'disabled' : ''}>Upgrade $${fmt(upCost(s, bulk))}</button>${s.manager ? '<span style="align-self:center">🤖 Auto</span>' : `<button class="bt" data-a="mg" ${cash < mgrCost(s) ? 'disabled' : ''}>Hire $${fmt(mgrCost(s))}</button>`}</div>`; }
}
const pop = (id: string): void => { const e = $(id); e.classList.remove('pp'); void e.offsetWidth; e.classList.add('pp'); };
function upgrade(s: Station): void { const c = upCost(s, bulk); if (cash < c) return; cash -= c; s.level += bulk; game.audio.sfx('coin'); fx.burst(s.group.position.clone().setY(2.5), { count: 24, color: 0xffe08a, color2: 0xffffff, speed: 4, life: 0.6, size: 0.25, gravity: -2 }); if (s.level % 10 < bulk) { game.hud.toast(`${s.name} milestone! Income x2`); game.shake(0.2, 0.2); } pop('cash'); refresh(); }
function unlock(s: Station): void { if (cash < s.unlockCost) return; cash -= s.unlockCost; s.level = 1; game.audio.sfx('power'); fx.explosion(s.group.position.clone().setY(2), 0.5); game.hud.toast(`${s.name} opened!`); refresh(); }
function hire(s: Station): void { const c = mgrCost(s); if (cash < c || s.manager) return; cash -= c; s.manager = true; game.audio.sfx('power'); game.hud.toast(`Manager hired for ${s.name}`); refresh(); }
function tap(s: Station): void { if (!s.level) return; const w = s.group.getObjectByName('worker'); if (w) w.position.y = 0.25; if (s.busy && !s.manager) { s.t += cycleOf(s) * 0.34; } else if (!s.busy && s.queue.length) startServe(s); game.audio.sfx('click'); fx.burst(s.steam.clone(), { count: 5, color: 0xffffff, speed: 1.5, life: 0.5, size: 0.3, gravity: 1 }); }
function startServe(s: Station): void { s.busy = s.queue.shift()!; s.busy.state = 'served'; s.t = 0; }
function newCustomer(): void {
  const open = stations.filter(s => s.level && s.queue.length < 4); if (!open.length || customers.length > 16) return; const st = open[Math.floor(rnd.next() * open.length)];
  const g = new THREE.Group(), col = new THREE.Color().setHSL(rnd.next(), 0.55, 0.55), body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.55, 6, 12), new THREE.MeshStandardMaterial({ color: col })), head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), new THREE.MeshStandardMaterial({ color: [0xf1c9a5, 0xd9a47c, 0x9a6b4a, 0xffdcbf][Math.floor(rnd.next() * 4)] })); body.position.y = 0.75; head.position.y = 1.4; g.add(body, head); g.traverse(o => { o.castShadow = true; }); g.position.set(0, 0, 8.5); scene.add(g);
  const c: Customer = { g, st, to: new THREE.Vector3(), state: 'walk', ph: rnd.next() * 6 }; st.queue.push(c); customers.push(c);
}
function pay(c: Customer): void { const s = c.st, v = income(s); cash += v; lifetime += v; game.addScore(Math.round(v)); game.hud.floatText(c.g.position.clone().setY(2.2), '+$' + fmt(v), '#ffe08a', 0.9); fx.burst(c.g.position.clone().setY(1.5), { count: 8, color: 0xffd24a, speed: 3, life: 0.5, size: 0.22, gravity: -5 }); game.audio.sfx('coin'); pop('cash'); c.state = 'leave'; s.busy = null; if (s.queue.length) startServe(s); }
function prestige(): void { const gain = prestigeGain() - stars; if (gain < 1) return; if (!confirm(`Prestige: reset your cafe for +${gain} Michelin stars (each gives +15% income forever)?`)) return; stars += gain; reset(false); game.hud.toast(`+${gain} stars!`); }
function reset(full: boolean): void { cash = 0; if (full) { lifetime = 0; stars = 0; } for (const [i, s] of stations.entries()) { s.level = i === 0 ? 1 : 0; s.manager = false; s.t = 0; s.busy = null; s.queue = []; } customers.splice(0).forEach(c => c.g.removeFromParent()); refresh(); }
function save(): void { try { localStorage.setItem('cafe-empire', JSON.stringify({ cash, lifetime, stars, lv: stations.map(s => s.level), mg: stations.map(s => s.manager), at: Date.now() })); } catch { /* storage blocked in sandbox */ } }
function load(): void { try { const d = JSON.parse(localStorage.getItem('cafe-empire') || 'null'); if (!d || d.lifetime >= GOAL) return; cash = d.cash; lifetime = d.lifetime; stars = d.stars; stations.forEach((s, i) => { s.level = d.lv[i]; s.manager = d.mg[i]; }); const away = clamp((Date.now() - d.at) / 1000, 0, 8 * 3600) * 0.5 * perSec(); if (away > 1) { cash += away; lifetime += away; game.hud.toast(`Welcome back! You earned $${fmt(away)} while away`); } } catch { /* ignore */ } }
$('bulk').onclick = () => { bulk = bulk === 1 ? 10 : bulk === 10 ? 25 : 1; refresh(); }; $('prest').onclick = prestige;
const ray = new THREE.Raycaster(), cv = game.renderer.domElement;
cv.addEventListener('pointerdown', ev => { if (game.state !== 'playing') return; const r = cv.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), cam); for (const h of ray.intersectObjects(stations.map(s => s.group), true)) { let o: THREE.Object3D | null = h.object; while (o && o.userData.i === undefined) o = o.parent; if (o) { tap(stations[o.userData.i as number]); break; } } });
// loop
game.onStart(() => { reset(true); load(); spawnT = 0.5; game.audio.music('calm'); ui.style.display = 'block'; refresh(); });
game.onUpdate(dt => {
  spawnT -= dt; if (spawnT <= 0) { newCustomer(); spawnT = Math.max(0.5, 3.2 / (1 + 0.1 * stations.reduce((a, s) => a + s.level, 0)) + rnd.next()); }
  for (const s of stations) { if (!s.level) continue; if (!s.busy && s.queue.length && s.manager) startServe(s); const w = s.group.getObjectByName('worker'); if (w) w.position.y = Math.max(0, w.position.y - dt * 3);
    if (s.busy) { if (s.manager) s.t += dt; s.bar.scale.x = Math.max(0.001, clamp(s.t / cycleOf(s), 0, 1)); s.bar.position.x = -(1 - s.bar.scale.x) * 1.2; if (s.t >= cycleOf(s)) pay(s.busy); fx.burst(s.steam, { count: 1, color: 0xffffff, speed: 0.8, life: 0.9, size: 0.35, gravity: 0.8 }); } else s.bar.scale.x = 0.001; }
  for (const c of customers) { const s = c.st; c.ph += dt * 8;
    if (c.state === 'walk' || c.state === 'queue') { const qi = s.queue.indexOf(c); c.to.set(s.x - 0.8 + (qi < 0 ? 0 : qi) * 0.0, 0, -1.2 + (qi < 0 ? 0 : qi + 1) * 1.1); if (qi < 0) c.to.set(s.x, 0, -1.6); } else if (c.state === 'served') c.to.set(s.x, 0, -1.6); else c.to.set(0, 0, 9);
    const d = c.to.clone().sub(c.g.position); d.y = 0; const dist = d.length(); if (dist > 0.05) { c.g.position.addScaledVector(d.normalize(), Math.min(dist, 3.2 * dt)); c.g.rotation.y = Math.atan2(d.x, d.z); c.g.position.y = Math.abs(Math.sin(c.ph)) * 0.08; } else c.g.position.y = 0;
    if (c.state === 'leave' && c.g.position.z > 8.4) { c.g.removeFromParent(); c.state = 'walk'; c.ph = -1; } }
  for (let i = customers.length - 1; i >= 0; i--) if (customers[i].ph === -1) customers.splice(i, 1);
  const ps = perSec() * dt; if (ps > 0) { cash += ps * 0; } saveT += dt; if (saveT > 4) { saveT = 0; save(); refresh(); } if (Math.floor(game.time * 5) !== Math.floor((game.time - dt) * 5)) refresh();
  if (lifetime >= GOAL) { save(); try { localStorage.removeItem('cafe-empire'); } catch { /* ignore */ } game.win(`Your cafe made $${fmt(lifetime)} and became an empire!`); }
});
game.onAlways(dt => { const k = Math.max(1, 1.7 / cam.aspect); cam.position.set(0, 9 * k, 19 * k); cam.lookAt(0, 1.6, 0); fx.update(dt); game.hud.updateFloats(cam, dt); ui.style.display = game.state === 'playing' ? 'block' : 'none'; });
game.run();
