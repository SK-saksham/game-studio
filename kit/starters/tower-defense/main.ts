// Tower-defense starter ("Bastion Rush", fully original). Studied principles: readable path vs build plots, 4 tower roles with upgrade tiers,
// wave preview + early-send bonus, an active hero ability, speed toggle, juicy hits. Built on studio-kit (3D, fixed tilted camera, DOM UI).
import * as THREE from 'three';
import { Game, SkyDome, Particles, Rand, material, makeTree, makeRock, scatter, clamp, lerp } from 'studio-kit';

const COLS = 15, ROWS = 10, TILE = 2, LAST_WAVE = 15;
const cx = (c: number): number => (c - (COLS - 1) / 2) * TILE, cz = (r: number): number => (r - (ROWS - 1) / 2) * TILE;
const WAYPOINTS: [number, number][] = [[-1, 2], [3, 2], [3, 7], [7, 7], [7, 3], [11, 3], [11, 7], [14, 7]];
const PATH = WAYPOINTS.map(([c, r]) => new THREE.Vector3(cx(c), 0.1, cz(r)));
const pathCells = new Set<string>();
for (let i = 0; i < WAYPOINTS.length - 1; i++) { const [a, b] = [WAYPOINTS[i], WAYPOINTS[i + 1]]; for (let c = Math.min(a[0], b[0]); c <= Math.max(a[0], b[0]); c++) for (let r = Math.min(a[1], b[1]); r <= Math.max(a[1], b[1]); r++) pathCells.add(c + ',' + r); }
const segLen: number[] = []; let totalLen = 0; for (let i = 0; i < PATH.length - 1; i++) { const l = PATH[i].distanceTo(PATH[i + 1]); segLen.push(l); totalLen += l; }
function posAt(d: number, out: THREE.Vector3): THREE.Vector3 { d = clamp(d, 0, totalLen); for (let i = 0; i < segLen.length; i++) { if (d <= segLen[i] || i === segLen.length - 1) { return out.lerpVectors(PATH[i], PATH[i + 1], clamp(d / segLen[i], 0, 1)); } d -= segLen[i]; } return out.copy(PATH[PATH.length - 1]); }

interface TowerDef { name: string; color: number; cost: number; range: number; rate: number; dmg: number; kind: 'arrow' | 'cannon' | 'frost' | 'bolt'; desc: string }
const DEFS: TowerDef[] = [
  { name: 'Archer', color: 0x7bd34a, cost: 50, range: 6.5, rate: 0.55, dmg: 9, kind: 'arrow', desc: 'Fast single shots' },
  { name: 'Cannon', color: 0xff8a3d, cost: 90, range: 5.5, rate: 1.5, dmg: 30, kind: 'cannon', desc: 'Splash damage' },
  { name: 'Frost', color: 0x59c8ff, cost: 75, range: 5.5, rate: 1.0, dmg: 6, kind: 'frost', desc: 'Slows enemies' },
  { name: 'Storm', color: 0xc58bff, cost: 130, range: 6, rate: 1.3, dmg: 22, kind: 'bolt', desc: 'Chain lightning' },
];
type EnKind = 'grunt' | 'runner' | 'brute' | 'flyer' | 'boss';
const EN: Record<EnKind, { hp: number; speed: number; reward: number; color: number; scale: number; fly?: boolean }> = {
  grunt: { hp: 30, speed: 1.8, reward: 6, color: 0xe0554e, scale: 0.55 }, runner: { hp: 20, speed: 3.2, reward: 5, color: 0xffc247, scale: 0.45 },
  brute: { hp: 140, speed: 1.1, reward: 16, color: 0x7a5bd6, scale: 0.85 }, flyer: { hp: 35, speed: 2.4, reward: 9, color: 0x4ad6c0, scale: 0.5, fly: true },
  boss: { hp: 900, speed: 0.9, reward: 100, color: 0x2b2b44, scale: 1.3 },
};
interface Tower { def: TowerDef; level: number; c: number; r: number; group: THREE.Group; head: THREE.Group; cd: number; spent: number; pips: THREE.Mesh[] }
interface Enemy { kind: EnKind; hp: number; max: number; dist: number; slow: number; slowT: number; group: THREE.Group; body: THREE.Mesh; bar: THREE.Mesh; barBg: THREE.Mesh; barG: THREE.Group; pos: THREE.Vector3; dead: boolean; phase: number }
interface Shot { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; dmg: number; kind: TowerDef['kind']; target: Enemy | null; level: number }

const game = new Game({ title: 'Bastion Rush', tagline: 'Hold the bridge: build towers, upgrade them and survive 15 waves.', help: '<p>Click a tower card, then a grass tile to build · Click a tower to upgrade or sell · 1-4 pick tower · Space sends the next wave · M meteor</p>', pointerLock: false, bloom: 0.45, fov: 38, shadows: true });
const scene = game.scene, cam = game.camera as THREE.PerspectiveCamera; const sky = new SkyDome(scene, game.renderer, 0.4, 30);
const fx = new Particles(scene, 3000); const rnd = new Rand(21);

// ---------- world ----------
const ground = new THREE.Mesh(new THREE.PlaneGeometry(COLS * TILE + 40, ROWS * TILE + 40), material('grass', 0x8fd05a, 22)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const sandMat = material('sand', 0xd8b878, 1), edgeMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3c, roughness: 1 });
for (let i = 0; i < PATH.length - 1; i++) {
  const a = PATH[i], b = PATH[i + 1], len = a.distanceTo(b) + TILE * 0.95, horizontal = Math.abs(a.z - b.z) < 0.01, mid = a.clone().add(b).multiplyScalar(0.5);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? len : TILE * 0.98, 0.06, horizontal ? TILE * 0.98 : len), edgeMat), road = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? len : TILE * 0.8, 0.1, horizontal ? TILE * 0.8 : len), sandMat);
  edge.position.set(mid.x, 0.03, mid.z); road.position.set(mid.x, 0.07, mid.z); road.receiveShadow = true; scene.add(edge, road);
}
const plots = new Map<string, THREE.Mesh>(); const tiles = new THREE.Group(); scene.add(tiles); const blocked = new Set<string>();
for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
  const k = c + ',' + r; if (pathCells.has(k)) continue;
  if (rnd.next() < 0.1 && c !== 0 && c < COLS - 1) { blocked.add(k); const t = rnd.next() < 0.6 ? makeTree(rnd.next() < 0.5 ? 'pine' : 'oak', 2.4 + rnd.next() * 1.4) : makeRock(0.7 + rnd.next() * 0.4, c * 7 + r); t.position.set(cx(c) + (rnd.next() - 0.5) * 0.4, 0, cz(r) + (rnd.next() - 0.5) * 0.4); t.traverse(o => { o.castShadow = true; }); scene.add(t); continue; }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(TILE * 0.9, TILE * 0.9), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(cx(c), 0.04, cz(r)); tiles.add(m); plots.set(k, m);
}
for (let i = 0; i < 70; i++) { const side = rnd.next(), x = (rnd.next() - 0.5) * (COLS * TILE + 24), z = side < 0.5 ? -(ROWS * TILE) / 2 - 2 - rnd.next() * 9 : (ROWS * TILE) / 2 + 2 + rnd.next() * 9; const t = makeTree(rnd.next() < 0.6 ? 'pine' : 'oak', 4 + rnd.next() * 4); t.position.set(x, 0, z); t.traverse(o => { o.castShadow = true; }); scene.add(t); }
for (const col of [0xfff2a8, 0xffa8d8]) scatter(scene, new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.25 }), 60, () => { const c = Math.floor(rnd.next() * COLS), r = Math.floor(rnd.next() * ROWS); return pathCells.has(c + ',' + r) ? null : new THREE.Vector3(cx(c) + (rnd.next() - 0.5) * 1.6, 0.09, cz(r) + (rnd.next() - 0.5) * 1.6); });
// castle + flag
const castle = new THREE.Group(); const stone = material('stone', 0xd2d0cc, 1);
const keep = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 2.2), stone); keep.position.y = 1.3; castle.add(keep);
for (const [dx, dz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) { const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 3.2, 12), stone), cap = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1, 12), new THREE.MeshStandardMaterial({ color: 0xc23b3b, roughness: 0.6 })); tw.position.set(dx, 1.6, dz); cap.position.set(dx, 3.7, dz); castle.add(tw, cap); }
const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7, 8, 1), new THREE.MeshStandardMaterial({ color: 0x3b7bff, side: THREE.DoubleSide })); flag.position.set(0.6, 4.2, 0); castle.add(flag); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.8), new THREE.MeshStandardMaterial({ color: 0xddd })); pole.position.set(0, 3.7, 0); castle.add(pole);
castle.position.set(cx(14) + 1.6, 0, cz(7)); flag.rotation.y = Math.PI / 2; castle.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); scene.add(castle); castle.rotation.y = -Math.PI / 2;
const torches = [new THREE.Vector3(cx(2) - 0.9, 1.1, cz(2) - 1.3), new THREE.Vector3(cx(2) - 0.9, 1.1, cz(2) + 1.3)];
for (const t of torches) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.1), new THREE.MeshStandardMaterial({ color: 0x4a3420 })); post.position.set(t.x, 0.55, t.z); scene.add(post); }
const hover = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); hover.rotation.x = -Math.PI / 2; hover.position.y = 0.12; hover.visible = false; scene.add(hover);
const rangeRing = new THREE.Mesh(new THREE.RingGeometry(0.98, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })); rangeRing.rotation.x = -Math.PI / 2; rangeRing.position.y = 0.13; rangeRing.visible = false; scene.add(rangeRing);

// ---------- builders ----------
function makeTower(def: TowerDef, ghost = false): { group: THREE.Group; head: THREE.Group } {
  const g = new THREE.Group(), head = new THREE.Group(); const col = new THREE.Color(def.color);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1, 0.55, 14), material('stone', 0xbfbab0, 1)); base.position.y = 0.28; g.add(base);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 1.1, 14), new THREE.MeshStandardMaterial({ color: col.clone().multiplyScalar(0.7), roughness: 0.5, metalness: 0.2 })); body.position.y = 1.05; g.add(body);
  const orb = new THREE.Mesh(def.kind === 'cannon' ? new THREE.CylinderGeometry(0.28, 0.28, 0.9, 12) : new THREE.SphereGeometry(0.4, 18, 14), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.25 }));
  if (def.kind === 'cannon') { orb.rotation.x = Math.PI / 2; orb.position.set(0, 0, 0.35); } head.add(orb); head.position.y = 1.9;
  if (def.kind === 'arrow') { const bow = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 6, 16, Math.PI), new THREE.MeshStandardMaterial({ color: 0x6b4423 })); bow.rotation.set(0, Math.PI / 2, 0); bow.position.z = 0.35; head.add(bow); }
  if (def.kind === 'bolt') { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 24), new THREE.MeshBasicMaterial({ color: col })); ring.rotation.x = Math.PI / 2; head.add(ring); }
  if (def.kind === 'frost') { const spike = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7, 6), new THREE.MeshStandardMaterial({ color: 0xcdf3ff, emissive: 0x59c8ff, emissiveIntensity: 0.6 })); spike.position.y = 0.55; head.add(spike); }
  g.add(head); g.traverse(o => { o.castShadow = !ghost; if (ghost && (o as THREE.Mesh).material) { const m = (o as THREE.Mesh).material as THREE.Material; (o as THREE.Mesh).material = m.clone(); ((o as THREE.Mesh).material as THREE.Material).transparent = true; ((o as THREE.Mesh).material as THREE.Material).opacity = 0.55; } });
  return { group: g, head };
}
const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff }), pupMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
function makeEnemy(kind: EnKind, wave: number): Enemy {
  const d = EN[kind], g = new THREE.Group(), s = d.scale; const col = new THREE.Color(d.color);
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, emissive: col, emissiveIntensity: kind === 'boss' ? 0.25 : 0.12 })); body.scale.set(s, s * 0.92, s); body.position.y = s; g.add(body);
  for (const sx of [-0.35, 0.35]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.2 * s, 10, 8), eyeMat), p = new THREE.Mesh(new THREE.SphereGeometry(0.1 * s, 8, 6), pupMat); e.position.set(sx * s, s * 1.15, s * 0.8); p.position.set(sx * s, s * 1.15, s * 0.97); g.add(e, p); }
  if (kind === 'boss') { for (const sx of [-0.6, 0.6]) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.25 * s, 0.8 * s, 8), new THREE.MeshStandardMaterial({ color: 0xf0e6c8 })); h.position.set(sx * s, s * 2, 0); h.rotation.z = -sx * 0.6; g.add(h); } }
  if (kind === 'flyer') { for (const sx of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(1.1 * s, 0.6 * s), new THREE.MeshBasicMaterial({ color: 0xbff7ee, transparent: true, opacity: 0.8, side: THREE.DoubleSide })); w.position.set(sx * 0.9 * s, s * 1.2, 0); w.name = 'wing' + sx; g.add(w); } }
  const barBg = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.14), new THREE.MeshBasicMaterial({ color: 0x120a0a, depthTest: false, transparent: true })), bar = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.08), new THREE.MeshBasicMaterial({ color: 0x5be36a, depthTest: false, transparent: true }));
  barBg.renderOrder = 10; bar.renderOrder = 11; bar.position.z = 0.001; const barG = new THREE.Group(); barG.add(barBg, bar); barG.userData.h = s * 2.3 + (d.fly ? 0.3 : 0.2); scene.add(barG); g.traverse(o => { o.castShadow = true; });
  const hp = d.hp * (1 + 0.2 * (wave - 1)) * (kind === 'boss' ? 1 + wave * 0.15 : 1); scene.add(g);
  return { kind, hp, max: hp, dist: 0, slow: 1, slowT: 0, group: g, body, bar, barBg, barG, pos: new THREE.Vector3(), dead: false, phase: Math.random() * 6 };
}

// ---------- state ----------
let gold = 150, lives = 20, wave = 0, speed = 1, selected = -1, pick: Tower | null = null, prepT = 18, spawning = false, meteorCd = 0, meteorArmed = false, hoverCell: [number, number] | null = null;
let towers: Tower[] = [], enemies: Enemy[] = [], shots: Shot[] = [], queue: { t: number; kind: EnKind }[] = [], waveClock = 0, rings: { m: THREE.Mesh; t: number; max: number }[] = [], bolts: { l: THREE.Line; t: number }[] = [], meteors: { m: THREE.Mesh; t: number; to: THREE.Vector3 }[] = [];
let ghost: THREE.Group | null = null, ghostIdx = -1; const occupied = new Map<string, Tower>();
const buildQueue = (n: number): { t: number; kind: EnKind }[] => {
  const q: { t: number; kind: EnKind }[] = []; let t = 0; const add = (kind: EnKind, count: number, gap: number): void => { for (let i = 0; i < count; i++) { q.push({ t, kind }); t += gap; } t += 1.2; };
  add('grunt', 5 + n * 2, 0.9); if (n >= 3) add('runner', 3 + n, 0.55); if (n >= 5) add('flyer', 2 + Math.floor(n / 2), 1.1); if (n >= 7) add('brute', n - 5, 1.8); if (n % 5 === 0) add('boss', 1 + Math.floor(n / 15), 1);
  return q.sort((a, b) => a.t - b.t);
};
const preview = (n: number): string => { const q = buildQueue(n), c: Record<string, number> = {}; q.forEach(e => { c[e.kind] = (c[e.kind] || 0) + 1; }); return Object.entries(c).map(([k, v]) => `${v}× ${k}`).join(' · '); };

// ---------- UI ----------
const ui = document.createElement('div'); ui.style.cssText = 'position:fixed;inset:0;pointer-events:none;font:600 14px system-ui,sans-serif;color:#fff;z-index:6;display:none;user-select:none';
const css = document.createElement('style'); css.textContent = '.gl{background:linear-gradient(180deg,rgba(28,34,58,.86),rgba(14,18,34,.9));border:1px solid rgba(255,214,120,.35);border-radius:14px;box-shadow:0 8px 24px rgba(0,0,0,.45);backdrop-filter:blur(6px);pointer-events:auto}.cd{display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 10px;min-width:84px;cursor:pointer;border-radius:12px;border:2px solid transparent;background:rgba(255,255,255,.06);color:#fff;font:inherit;transition:transform .12s,border-color .12s}.cd:hover{transform:translateY(-3px)}.cd.on{border-color:#ffd978;background:rgba(255,217,120,.16)}.cd.off{opacity:.45}.bt{border:0;border-radius:10px;padding:8px 14px;font:700 13px system-ui;cursor:pointer;color:#241a05;background:linear-gradient(180deg,#ffe08a,#e9a93b);pointer-events:auto}.bt.g{background:linear-gradient(180deg,#9ce38f,#4fb25a)}.bt.r{background:linear-gradient(180deg,#ff9b9b,#d44)}.bt:disabled{opacity:.4;cursor:default}@keyframes pop{0%{transform:scale(1)}50%{transform:scale(1.25)}100%{transform:scale(1)}}.pop{animation:pop .3s}';
document.head.appendChild(css); document.body.appendChild(ui);
ui.innerHTML = `<div class="gl" style="position:absolute;top:10px;left:50%;transform:translateX(-50%);display:flex;gap:18px;padding:8px 18px;align-items:center;flex-wrap:wrap;justify-content:center;max-width:96vw"><span>🪙 <b id="gold">0</b></span><span>❤️ <b id="lives">0</b></span><span>🌊 Wave <b id="wave">0</b>/${LAST_WAVE}</span><span id="next" style="opacity:.85;font-weight:500"></span><button class="bt g" id="send">Send wave</button><button class="bt" id="spd">1×</button></div>
<div class="gl" id="sel" style="position:absolute;left:12px;top:70px;padding:10px 14px;display:none;min-width:190px"></div>
<div style="position:absolute;bottom:10px;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:flex-end;max-width:98vw"><div class="gl" id="cards" style="display:flex;gap:8px;padding:8px"></div><button class="bt r" id="met" style="height:64px;min-width:92px">☄ Meteor<br><small id="metcd">ready</small></button></div>`;
const $ = <T extends HTMLElement>(id: string): T => ui.querySelector('#' + id) as T;
function icon(def: TowerDef): HTMLCanvasElement { const c = document.createElement('canvas'); c.width = c.height = 44; const x = c.getContext('2d')!; const col = '#' + new THREE.Color(def.color).getHexString(); const g = x.createLinearGradient(0, 0, 0, 44); g.addColorStop(0, col); g.addColorStop(1, '#1b1f33'); x.fillStyle = g; x.beginPath(); x.roundRect(2, 2, 40, 40, 10); x.fill(); x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(14, 20, 16, 18); x.fillRect(11, 14, 6, 8); x.fillRect(19, 14, 6, 8); x.fillRect(27, 14, 6, 8); x.fillStyle = col; x.beginPath(); x.arc(22, 28, 4, 0, 7); x.fill(); return c; }
DEFS.forEach((d, i) => { const b = document.createElement('button'); b.className = 'cd'; b.dataset.i = String(i); b.appendChild(icon(d)); b.insertAdjacentHTML('beforeend', `<span>${d.name}</span><span style="color:#ffd978">🪙 ${d.cost}</span>`); b.title = d.desc; b.onclick = () => selectCard(selected === i ? -1 : i); $('cards').appendChild(b); });
function selectCard(i: number): void { selected = i; pick = null; meteorArmed = false; refreshUI(); game.audio.sfx('click'); }
function refreshUI(): void {
  $('gold').textContent = String(Math.floor(gold)); $('lives').textContent = String(lives); $('wave').textContent = String(Math.max(wave, 0)); $('spd').textContent = speed + '×';
  $('next').textContent = wave >= LAST_WAVE ? '' : (spawning || enemies.length ? `Next: ${preview(wave + 1)}` : `Wave ${wave + 1} in ${Math.ceil(prepT)}s · ${preview(wave + 1)}`);
  ($('send') as HTMLButtonElement).disabled = spawning || wave >= LAST_WAVE; ui.querySelectorAll<HTMLElement>('.cd').forEach((b, i) => { b.classList.toggle('on', i === selected); b.classList.toggle('off', DEFS[i].cost > gold); });
  const s = $('sel'); if (pick) { const t = pick, up = upgradeCost(t), sell = Math.floor(t.spent * 0.7); s.style.display = 'block'; s.innerHTML = `<b style="color:#ffd978">${t.def.name} · Lv ${t.level}</b><div style="opacity:.8;font-weight:500;margin:4px 0">Damage ${dmgOf(t).toFixed(0)} · Range ${rangeOf(t).toFixed(1)}</div><div style="display:flex;gap:6px"><button class="bt g" id="up" ${t.level >= 3 || gold < up ? 'disabled' : ''}>${t.level >= 3 ? 'Max' : 'Upgrade 🪙' + up}</button><button class="bt r" id="sl">Sell 🪙${sell}</button></div>`; (s.querySelector('#up') as HTMLElement).onclick = () => upgrade(t); (s.querySelector('#sl') as HTMLElement).onclick = () => sell1(t); } else s.style.display = 'none';
  const m = $('met'); (m as HTMLButtonElement).disabled = meteorCd > 0; $('metcd').textContent = meteorArmed ? 'click the map' : meteorCd > 0 ? Math.ceil(meteorCd) + 's' : 'ready';
}
const pulse = (id: string): void => { const e = $(id); e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); };

// ---------- rules ----------
const dmgOf = (t: Tower): number => t.def.dmg * (1 + 0.65 * (t.level - 1)), rangeOf = (t: Tower): number => t.def.range + 0.5 * (t.level - 1), rateOf = (t: Tower): number => t.def.rate * Math.pow(0.86, t.level - 1), upgradeCost = (t: Tower): number => Math.round(t.def.cost * 0.8 * t.level);
function addPips(t: Tower): void { t.pips.forEach(p => p.removeFromParent()); t.pips = []; for (let i = 0; i < t.level; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xffa800, emissiveIntensity: 0.8 })); const a = (i - (t.level - 1) / 2) * 0.5; p.position.set(Math.sin(a) * 0.95, 0.45, Math.cos(a) * 0.95); t.group.add(p); t.pips.push(p); } t.head.scale.setScalar(1 + 0.12 * (t.level - 1)); }
function build(c: number, r: number, def: TowerDef): void {
  const m = makeTower(def); m.group.position.set(cx(c), 0, cz(r)); scene.add(m.group); const t: Tower = { def, level: 1, c, r, group: m.group, head: m.head, cd: 0.3, spent: def.cost, pips: [] }; addPips(t); towers.push(t); occupied.set(c + ',' + r, t); gold -= def.cost;
  m.group.scale.setScalar(0.2); const t0 = performance.now(); const grow = (): void => { const u = Math.min(1, (performance.now() - t0) / 300); m.group.scale.setScalar(0.2 + 0.8 * (1 - Math.pow(1 - u, 3)) + Math.sin(u * Math.PI) * 0.12); if (u < 1) requestAnimationFrame(grow); else m.group.scale.setScalar(1); }; grow();
  fx.burst(new THREE.Vector3(cx(c), 0.4, cz(r)), { count: 24, color: 0xfff2c0, color2: def.color, speed: 4, life: 0.5, size: 0.25, gravity: -4 }); game.audio.sfx('power'); refreshUI();
}
function upgrade(t: Tower): void { const cost = upgradeCost(t); if (t.level >= 3 || gold < cost) return; gold -= cost; t.spent += cost; t.level++; addPips(t); fx.burst(t.group.position.clone().setY(2), { count: 30, color: 0xffe08a, color2: 0xffffff, speed: 5, life: 0.6, size: 0.25, gravity: -2 }); game.audio.sfx('coin'); refreshUI(); }
function sell1(t: Tower): void { gold += Math.floor(t.spent * 0.7); t.group.removeFromParent(); towers = towers.filter(x => x !== t); occupied.delete(t.c + ',' + t.r); pick = null; fx.smoke(t.group.position.clone().setY(1), 2); game.audio.sfx('coin'); refreshUI(); }
function startWave(early: boolean): void { if (spawning || wave >= LAST_WAVE) return; if (early) { gold += Math.ceil(prepT / 2); } wave++; queue = buildQueue(wave); waveClock = 0; spawning = true; prepT = 0; game.hud.toast(wave % 5 === 0 ? `⚠ Boss wave ${wave}!` : `Wave ${wave}`); game.audio.sfx('power'); pulse('wave'); refreshUI(); }
function damage(e: Enemy, d: number, color = '#fff'): void { if (e.dead) return; e.hp -= d; e.body.scale.multiplyScalar(1.06); game.hud.floatText(e.pos.clone().setY(e.pos.y + 1.4), String(Math.round(d)), color, 0.7); if (e.hp <= 0) kill(e); }
function kill(e: Enemy): void { e.dead = true; const r = EN[e.kind].reward; gold += r; game.addScore(r * 10); fx.burst(e.pos.clone().setY(0.8), { count: 18, color: EN[e.kind].color, color2: 0xffffff, speed: 5, life: 0.55, size: 0.28, gravity: -6 }); fx.burst(e.pos.clone().setY(1.2), { count: 6, color: 0xffd24a, speed: 3, life: 0.6, size: 0.22, gravity: -6 }); game.hud.floatText(e.pos.clone().setY(2), '+' + r, '#ffd24a', 1); game.audio.sfx('coin'); if (e.kind === 'boss') { game.shake(0.6, 0.5); fx.explosion(e.pos.clone().setY(1), 1.2); } e.group.removeFromParent(); e.barG.removeFromParent(); pulse('gold'); }
function splash(at: THREE.Vector3, radius: number, d: number): void { for (const e of enemies) if (!e.dead && e.pos.distanceTo(at) < radius) damage(e, d * (1 - 0.4 * (e.pos.distanceTo(at) / radius)), '#ffb066'); const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 32), new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(at.x, 0.15, at.z); scene.add(ring); rings.push({ m: ring, t: 0, max: radius }); }
function fire(t: Tower, e: Enemy): void {
  const from = t.group.position.clone().setY(2.2), dm = dmgOf(t);
  if (t.def.kind === 'bolt') { const pts = [from.clone()]; let cur = e, hit: Enemy[] = [e]; pts.push(e.pos.clone().setY(1)); damage(e, dm, '#d9b3ff'); for (let i = 0; i < 2 + t.level; i++) { const nx = enemies.find(o => !o.dead && !hit.includes(o) && o.pos.distanceTo(cur.pos) < 3.6); if (!nx) break; damage(nx, dm * Math.pow(0.7, i + 1), '#d9b3ff'); pts.push(nx.pos.clone().setY(1)); hit.push(nx); cur = nx; } const jag: THREE.Vector3[] = []; for (let i = 0; i < pts.length - 1; i++) { for (let k = 0; k < 5; k++) { const p = pts[i].clone().lerp(pts[i + 1], k / 5); if (k) p.add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5)); jag.push(p); } } jag.push(pts[pts.length - 1]); const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(jag), new THREE.LineBasicMaterial({ color: 0xe6ccff })); scene.add(l); bolts.push({ l, t: 0 }); fx.sparks(e.pos.clone().setY(1)); game.audio.sfx('shoot'); return; }
  const speedP = t.def.kind === 'cannon' ? 11 : 20; let to = e.pos.clone().setY(1); const dur = from.distanceTo(to) / speedP; if (t.def.kind === 'cannon') { posAt(e.dist + EN[e.kind].speed * e.slow * dur, to); to.y = 0.5; }
  const geo = t.def.kind === 'cannon' ? new THREE.SphereGeometry(0.3, 10, 8) : t.def.kind === 'frost' ? new THREE.IcosahedronGeometry(0.22, 0) : new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: t.def.kind === 'cannon' ? 0x222222 : t.def.color })); scene.add(mesh); shots.push({ mesh, from, to, t: 0, dur: Math.max(0.12, dur), dmg: dm, kind: t.def.kind, target: e, level: t.level }); game.audio.sfx('shoot');
}
function leak(e: Enemy): void { e.dead = true; e.group.removeFromParent(); e.barG.removeFromParent(); lives -= e.kind === 'boss' ? 5 : 1; game.shake(0.3, 0.3); game.audio.sfx('hurt'); game.hud.damageFlash(); pulse('lives'); fx.burst(new THREE.Vector3(castle.position.x, 1.5, castle.position.z), { count: 20, color: 0xff6a5a, speed: 5, life: 0.5, size: 0.3 }); if (lives <= 0) game.gameOver(`The castle fell on wave ${wave}.`); }
function castMeteor(p: THREE.Vector3): void { meteorArmed = false; meteorCd = 25; const m = new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff7a2a })); m.position.set(p.x - 6, 20, p.z - 3); scene.add(m); meteors.push({ m, t: 0, to: p.clone() }); game.audio.sfx('power'); refreshUI(); }

// ---------- input ----------
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), pt = new THREE.Vector3(); const cv = game.renderer.domElement;
function cellAt(ev: PointerEvent): { c: number; r: number; p: THREE.Vector3 } | null { const rc = cv.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1), cam); if (!ray.ray.intersectPlane(plane, pt)) return null; return { c: Math.round(pt.x / TILE + (COLS - 1) / 2), r: Math.round(pt.z / TILE + (ROWS - 1) / 2), p: pt.clone() }; }
cv.addEventListener('pointermove', ev => { const h = cellAt(ev); hoverCell = h && h.c >= 0 && h.c < COLS && h.r >= 0 && h.r < ROWS ? [h.c, h.r] : null; });
cv.addEventListener('pointerdown', ev => {
  if (game.state !== 'playing') return; const h = cellAt(ev); if (!h) return; if (meteorArmed) { castMeteor(h.p); return; } hoverCell = [h.c, h.r]; const k = h.c + ',' + h.r, t = occupied.get(k);
  if (t) { pick = t; selected = -1; refreshUI(); game.audio.sfx('click'); return; }
  if (selected >= 0 && plots.has(k)) { const def = DEFS[selected]; if (gold >= def.cost) { build(h.c, h.r, def); } else { game.hud.toast('Not enough gold'); game.audio.sfx('hurt'); } return; }
  pick = null; refreshUI();
});
$('send').onclick = () => startWave(true); $('spd').onclick = () => { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; refreshUI(); }; $('met').onclick = () => { if (meteorCd <= 0) { meteorArmed = !meteorArmed; selected = -1; pick = null; refreshUI(); } };
addEventListener('keydown', e => { if (game.state !== 'playing') return; const k = e.key.toLowerCase(); if (k >= '1' && k <= '4') selectCard(+k - 1); else if (k === ' ') { startWave(true); e.preventDefault(); } else if (k === 'm') $('met').click(); else if (k === 'u' && pick) upgrade(pick); else if (k === 's' && pick) sell1(pick); else if (k === 'escape') { selected = -1; pick = null; meteorArmed = false; refreshUI(); } });

// ---------- loop ----------
game.onStart(() => {
  [...towers.map(t => t.group), ...enemies.map(e => e.group), ...enemies.map(e => e.barG), ...shots.map(s => s.mesh), ...rings.map(r => r.m), ...bolts.map(b => b.l), ...meteors.map(m => m.m)].forEach(o => o.removeFromParent());
  towers = []; enemies = []; shots = []; rings = []; bolts = []; meteors = []; occupied.clear(); gold = 150; lives = 20; wave = 0; speed = 1; selected = -1; pick = null; prepT = 18; spawning = false; meteorCd = 0; meteorArmed = false; queue = []; ui.style.display = 'block'; game.audio.music('calm'); refreshUI();
});
let uiT = 0, camT = 0;
game.onUpdate((rawDt, t) => {
  const dt = rawDt * speed; meteorCd = Math.max(0, meteorCd - dt);
  if (!spawning && enemies.length === 0) { if (wave >= LAST_WAVE) { game.win('The kingdom is safe! All 15 waves defeated.'); return; } prepT -= dt; if (prepT <= 0) startWave(false); }
  if (spawning) { waveClock += dt; while (queue.length && queue[0].t <= waveClock) { const q = queue.shift()!; const e = makeEnemy(q.kind, wave); enemies.push(e); } if (!queue.length) { spawning = false; prepT = 12; if (wave < LAST_WAVE) { const bonus = 20 + wave * 5; gold += bonus; game.hud.toast(`Wave ${wave} cleared! +${bonus} gold`); } } }
  const tmp = new THREE.Vector3();
  for (const e of enemies) {
    if (e.dead) continue; const d = EN[e.kind]; e.slowT -= dt; if (e.slowT <= 0) e.slow = 1; e.dist += d.speed * e.slow * dt; e.phase += dt * (6 + d.speed * 2);
    if (d.fly) { e.pos.lerpVectors(PATH[0], PATH[PATH.length - 1], e.dist / totalLen).setY(2.4 + Math.sin(e.phase * 0.5) * 0.3); } else { posAt(e.dist, e.pos); e.pos.y = 0; }
    e.group.position.copy(e.pos); const next = d.fly ? PATH[PATH.length - 1] : posAt(e.dist + 0.5, tmp); e.group.rotation.y = Math.atan2(next.x - e.pos.x, next.z - e.pos.z);
    const sq = 1 + Math.sin(e.phase) * 0.08; e.body.scale.set(d.scale / sq, d.scale * 0.92 * sq, d.scale / sq); e.body.position.y = d.scale * (0.95 + Math.abs(Math.sin(e.phase)) * 0.18);
    const wl = e.group.getObjectByName('wing-1'), wr = e.group.getObjectByName('wing1'); if (wl && wr) { wl.rotation.z = Math.sin(e.phase * 3) * 0.7; wr.rotation.z = -Math.sin(e.phase * 3) * 0.7; }
    const ratio = clamp(e.hp / e.max, 0, 1); e.bar.scale.x = Math.max(0.001, ratio); e.bar.position.x = -(1 - ratio) * 0.52; (e.bar.material as THREE.MeshBasicMaterial).color.setHSL(ratio * 0.33, 0.75, 0.5); e.barG.position.set(e.pos.x, e.pos.y + (e.barG.userData.h as number), e.pos.z); e.barG.quaternion.copy(cam.quaternion);
    if (e.slow < 1 && Math.random() < dt * 8) fx.burst(e.pos.clone().setY(0.6), { count: 1, color: 0x9be3ff, speed: 0.5, life: 0.5, size: 0.18 });
    if (e.dist >= totalLen) leak(e);
  }
  enemies = enemies.filter(e => !e.dead);
  for (const tw of towers) {
    tw.cd -= dt; let best: Enemy | null = null; const rg = rangeOf(tw), p = tw.group.position;
    for (const e of enemies) { if (e.dead) continue; const dx = e.pos.x - p.x, dz = e.pos.z - p.z; if (dx * dx + dz * dz <= rg * rg && (!best || e.dist > best.dist)) best = e; }
    if (best) { const ty = Math.atan2(best.pos.x - p.x, best.pos.z - p.z); let dy = ty - tw.head.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); tw.head.rotation.y += dy * Math.min(1, dt * 14); if (tw.cd <= 0) { tw.cd = rateOf(tw); fire(tw, best); tw.head.position.y = 1.78; } } else tw.head.rotation.y += dt * 0.6;
    tw.head.position.y = lerp(tw.head.position.y, 1.9 + Math.sin(t * 2 + tw.c) * 0.05, Math.min(1, dt * 10));
  }
  for (const s of shots) {
    s.t += dt / s.dur; const u = clamp(s.t, 0, 1);
    if (s.kind !== 'cannon' && s.target && !s.target.dead) s.to.copy(s.target.pos).setY(s.target.pos.y + 1);
    s.mesh.position.lerpVectors(s.from, s.to, u); if (s.kind === 'cannon') s.mesh.position.y += Math.sin(u * Math.PI) * 3.2; else s.mesh.lookAt(s.to);
    if (Math.random() < 0.7) fx.burst(s.mesh.position, { count: 1, color: s.kind === 'cannon' ? 0xffb066 : s.kind === 'frost' ? 0x9be3ff : 0xfff2c0, speed: 0.3, life: 0.3, size: 0.15 });
    if (u >= 1) {
      if (s.kind === 'cannon') { splash(s.to, 2.3 + 0.25 * s.level, s.dmg); fx.explosion(s.to.clone().setY(0.5), 0.6); game.shake(0.12, 0.12); game.audio.sfx('explosion'); }
      else if (s.target && !s.target.dead) { damage(s.target, s.dmg, s.kind === 'frost' ? '#9be3ff' : '#fff'); fx.sparks(s.to); game.audio.sfx('hit'); if (s.kind === 'frost') { s.target.slow = 0.45; s.target.slowT = 2 + s.level * 0.6; fx.magic(s.to, 0x9be3ff); } }
      s.mesh.removeFromParent(); s.t = 2;
    }
  }
  shots = shots.filter(s => s.t < 2);
  for (const r of rings) { r.t += dt * 4; const s = 1 + r.t * (r.max / 0.3); r.m.scale.setScalar(Math.min(s, r.max / 0.3 + 1)); (r.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - r.t); if (r.t > 1) r.m.removeFromParent(); } rings = rings.filter(r => r.t <= 1);
  for (const b of bolts) { b.t += dt; if (b.t > 0.18) { b.l.removeFromParent(); } } bolts = bolts.filter(b => b.t <= 0.18);
  for (const m of meteors) { m.t += dt * 1.6; m.m.position.lerpVectors(new THREE.Vector3(m.to.x - 6, 20, m.to.z - 3), m.to, Math.min(1, m.t)); fx.burst(m.m.position, { count: 3, color: 0xffd27a, color2: 0xff3a00, speed: 1, life: 0.5, size: 0.5 }); if (m.t >= 1) { splash(m.to, 3.6, 120); fx.explosion(m.to.clone().setY(0.5), 2); game.shake(0.7, 0.5); game.audio.sfx('explosion'); m.m.removeFromParent(); m.t = 9; } } meteors = meteors.filter(m => m.t < 9);
  uiT += rawDt; if (uiT > 0.15) { uiT = 0; refreshUI(); }
});
game.onAlways(dt => {
  sky.update(0.4, dt); camT += dt; const k = Math.max(1, 1.8 / cam.aspect); cam.position.set(0, 28 * k, 19 * k); cam.lookAt(0.5, 0, 1.6);
  flag.geometry.attributes.position.needsUpdate = true; const fp = flag.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(camT * 5 + fp.getX(i) * 4) * 0.12 * (fp.getX(i) + 0.55));
  for (const tp of torches) fx.fire(tp, 0.6); fx.update(dt); game.hud.updateFloats(cam, dt);
  ui.style.display = game.state === 'playing' ? 'block' : 'none';
  const showGhost = game.state === 'playing' && selected >= 0 && hoverCell && plots.has(hoverCell[0] + ',' + hoverCell[1]) && !occupied.has(hoverCell[0] + ',' + hoverCell[1]);
  if (ghost && (!showGhost || ghostIdx !== selected)) { ghost.removeFromParent(); ghost = null; }
  if (showGhost && !ghost) { ghost = makeTower(DEFS[selected], true).group; ghostIdx = selected; scene.add(ghost); }
  if (ghost && hoverCell) ghost.position.set(cx(hoverCell[0]), 0, cz(hoverCell[1]));
  const rr = showGhost ? DEFS[selected].range : pick ? rangeOf(pick) : 0; rangeRing.visible = rr > 0; if (rr > 0) { rangeRing.scale.setScalar(rr); const at = showGhost && hoverCell ? new THREE.Vector3(cx(hoverCell[0]), 0.13, cz(hoverCell[1])) : pick!.group.position; rangeRing.position.set(at.x, 0.13, at.z); }
  hover.visible = !!hoverCell && game.state === 'playing' && (selected >= 0 || meteorArmed); if (hoverCell) hover.position.set(cx(hoverCell[0]), 0.12, cz(hoverCell[1]));
  const col = meteorArmed ? 0xff5533 : showGhost ? 0x8cff9c : 0xffffff; (hover.material as THREE.MeshBasicMaterial).color.setHex(col);
  tiles.visible = selected >= 0 && game.state === 'playing';
});
game.run();
