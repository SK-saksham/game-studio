// Arcade racing starter ("Neon Circuit", fully original). Studied principles: strong sense of speed (FOV/camera/particles), forgiving handling,
// drift-to-charge boost, rubber-banded AI so races stay close, pickups, lap + position HUD, countdown, stars. Built on studio-kit (3D).
import * as THREE from 'three';
import { Game, SkyDome, Particles, Rand, material, makeTree, makeRock, makeBuilding, clamp, lerp, damp, dampAngle } from 'studio-kit';

const LAPS = 3, N = 480, ROAD_W = 15, HALF = ROAD_W / 2, WALL = HALF + 7;
const game = new Game({ title: 'Neon Circuit', tagline: 'Drift through the corners, charge your boost and win the cup.', help: '<p>W / ↑ accelerate · S / ↓ brake · A D steer · Shift drift (charges boost) · Space boost</p>', bloom: 0.3, fov: 62, far: 700, shadows: true });
const scene = game.scene, cam = game.camera as THREE.PerspectiveCamera; const sky = new SkyDome(scene, game.renderer, 0.3, 90); const fx = new Particles(scene, 4000); const rnd = new Rand(77);

// ---------- track (closed spline sampled into N points) ----------
const ctrl: THREE.Vector3[] = []; for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, r = 120 + Math.sin(a * 3) * 38 + Math.cos(a * 2 + 1) * 26; ctrl.push(new THREE.Vector3(Math.cos(a) * r * 1.25, 0, Math.sin(a) * r)); }
const curve = new THREE.CatmullRomCurve3(ctrl, true, 'catmullrom', 0.5); const P: THREE.Vector3[] = [], T: THREE.Vector3[] = [], Nrm: THREE.Vector3[] = [];
for (let i = 0; i < N; i++) { const u = i / N; P.push(curve.getPointAt(u)); T.push(curve.getTangentAt(u).setY(0).normalize()); } for (let i = 0; i < N; i++) Nrm.push(new THREE.Vector3(-T[i].z, 0, T[i].x));
const trackLen = curve.getLength(), segLen = trackLen / N;
function ribbon(w0: number, w1: number, y: number, tex: THREE.Texture | null, color: number, repeatPerSeg = 1 / 8, opts: { rough?: number; emissive?: number } = {}): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) { const k = i % N, a = P[k].clone().addScaledVector(Nrm[k], w0), b = P[k].clone().addScaledVector(Nrm[k], w1); pos.push(a.x, y, a.z, b.x, y, b.z); uv.push(0, i * segLen * repeatPerSeg, 1, i * segLen * repeatPerSeg); if (i < N) { const j = i * 2; idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, color, roughness: opts.rough ?? 0.9, emissive: opts.emissive ?? 0, side: THREE.DoubleSide })); m.receiveShadow = true; scene.add(m); return m;
}
function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void, ry = 1): THREE.CanvasTexture { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const roadTex = canvasTex(256, 256, x => { x.fillStyle = '#2c2f38'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${90 + Math.random() * 60},${90 + Math.random() * 60},${100 + Math.random() * 60},.12)`; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); } x.fillStyle = '#e9edf5'; x.fillRect(6, 0, 7, 256); x.fillRect(243, 0, 7, 256); x.fillStyle = '#ffd24a'; x.fillRect(124, 20, 8, 90); x.fillRect(124, 148, 8, 90); });
const kerbTex = canvasTex(32, 64, x => { x.fillStyle = '#e8eef9'; x.fillRect(0, 0, 32, 64); x.fillStyle = '#e0334a'; x.fillRect(0, 0, 32, 32); });
ribbon(-HALF, HALF, 0.06, roadTex, 0xffffff, 1 / 15); ribbon(HALF, HALF + 1.4, 0.07, kerbTex, 0xffffff, 1 / 4); ribbon(-HALF - 1.4, -HALF, 0.07, kerbTex, 0xffffff, 1 / 4);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), material('grass', 0x5da84a, 120)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
// barriers + scenery
const wallMat = new THREE.MeshStandardMaterial({ color: 0xdfe6f2, roughness: 0.6 }), wallStripe = new THREE.MeshStandardMaterial({ color: 0xe0334a, roughness: 0.6 });
const wallGeo = new THREE.BoxGeometry(0.6, 0.9, segLen * 2.2); const walls = new THREE.InstancedMesh(wallGeo, wallMat, N), stripes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.25, segLen * 2.2), wallStripe, N); const mtx = new THREE.Matrix4(), q = new THREE.Quaternion();
let wi = 0; for (let i = 0; i < N; i += 2) for (const side of [-1, 1]) { const p = P[i].clone().addScaledVector(Nrm[i], side * WALL); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(T[i].x, T[i].z)); mtx.compose(p.setY(0.45), q, new THREE.Vector3(1, 1, 1)); walls.setMatrixAt(wi, mtx); mtx.compose(p.setY(0.7), q, new THREE.Vector3(1, 1, 1)); stripes.setMatrixAt(wi, mtx); wi++; }
walls.count = stripes.count = wi; walls.castShadow = true; scene.add(walls, stripes);
const nearTrack = (x: number, z: number, margin: number): boolean => { for (let i = 0; i < N; i += 6) if (Math.hypot(P[i].x - x, P[i].z - z) < margin) return true; return false; };
for (let i = 0; i < 260; i++) { const a = rnd.next() * 6.28, r = 40 + rnd.next() * 380, x = Math.cos(a) * r * 1.25, z = Math.sin(a) * r; if (nearTrack(x, z, WALL + 6)) continue; const t = rnd.next() < 0.7 ? makeTree(rnd.next() < 0.5 ? 'pine' : 'oak', 6 + rnd.next() * 6) : makeRock(1 + rnd.next() * 2, i); t.position.set(x, 0, z); t.traverse(o => { o.castShadow = true; }); scene.add(t); }
for (let i = 0; i < 22; i++) { const a = rnd.next() * 6.28, r = 330 + rnd.next() * 90, x = Math.cos(a) * r * 1.25, z = Math.sin(a) * r; const b = makeBuilding(10 + rnd.next() * 10, 24 + rnd.next() * 50, 10 + rnd.next() * 10, rnd.next() < 0.5 ? 'glass' : 'concrete'); b.position.set(x, 0, z); scene.add(b); }
// start/finish gantry
const gantry = new THREE.Group(); for (const s of [-1, 1]) { const pole = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8, 0.8), new THREE.MeshStandardMaterial({ color: 0x2a2f44, metalness: 0.5, roughness: 0.4 })); pole.position.set(s * (HALF + 1.6), 4, 0); gantry.add(pole); }
const banner = new THREE.Mesh(new THREE.BoxGeometry(ROAD_W + 4, 1.6, 0.6), new THREE.MeshStandardMaterial({ map: canvasTex(256, 64, x => { x.fillStyle = '#0d1020'; x.fillRect(0, 0, 256, 64); for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#fff' : '#111'; x.fillRect(i * 16, j * 16, 16, 16); } }), emissive: 0x333333 })); banner.position.y = 7.4; gantry.add(banner);
gantry.position.copy(P[0]); gantry.rotation.y = Math.atan2(T[0].x, T[0].z); scene.add(gantry);
const finishLine = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, 2), new THREE.MeshBasicMaterial({ map: canvasTex(128, 16, x => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#fff' : '#111'; x.fillRect(i * 8, j * 8, 8, 8); } }) })); finishLine.rotation.x = -Math.PI / 2; finishLine.rotation.z = -Math.atan2(T[0].x, T[0].z) + Math.PI / 2; finishLine.position.copy(P[0]).setY(0.1); scene.add(finishLine);

// ---------- pickups ----------
const pads: { i: number; side: number; m: THREE.Mesh }[] = [], padGeo = new THREE.PlaneGeometry(3.4, 5);
const padTex = canvasTex(64, 96, x => { x.fillStyle = 'rgba(0,0,0,0)'; x.clearRect(0, 0, 64, 96); x.strokeStyle = '#59f0ff'; x.lineWidth = 9; x.lineCap = 'round'; for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(10, 24 + k * 26); x.lineTo(32, 6 + k * 26); x.lineTo(54, 24 + k * 26); x.stroke(); } });
for (let i = 40; i < N; i += 60) { const side = (i / 60) % 2 ? 0.35 : -0.35, m = new THREE.Mesh(padGeo, new THREE.MeshBasicMaterial({ map: padTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(T[i].x, T[i].z); const p = P[i].clone().addScaledVector(Nrm[i], side * HALF); m.position.set(p.x, 0.12, p.z); scene.add(m); pads.push({ i, side, m }); }
const coinGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.14, 16), coinMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xffa800, emissiveIntensity: 0.7, metalness: 0.8, roughness: 0.25 }); const coins: { m: THREE.Mesh; on: boolean }[] = [];
for (let g = 0; g < 14; g++) for (let k = 0; k < 5; k++) { const i = (g * 34 + 12 + k * 3) % N, p = P[i].clone().addScaledVector(Nrm[i], Math.sin(g * 1.7) * HALF * 0.5), m = new THREE.Mesh(coinGeo, coinMat); m.rotation.x = Math.PI / 2; m.position.set(p.x, 1.1, p.z); scene.add(m); coins.push({ m, on: true }); }

// ---------- cars ----------
interface Car { g: THREE.Group; body: THREE.Group; wheels: THREE.Mesh[]; pos: THREE.Vector3; yaw: number; vel: THREE.Vector3; idx: number; lap: number; speed: number; ai: boolean; lane: number; top: number; name: string; color: number; boost: number; drift: number; finished: number; bt: number; steer: number; prog: number }
function makeCar(color: number): { g: THREE.Group; body: THREE.Group; wheels: THREE.Mesh[] } {
  const g = new THREE.Group(), body = new THREE.Group(); const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.25, roughness: 0.38 }), dark = new THREE.MeshStandardMaterial({ color: 0x14161f, roughness: 0.5, metalness: 0.3 });
  const low = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 4.2), paint); low.position.y = 0.55; const nose = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 1.2), paint); nose.position.set(0, 0.45, 2.2); nose.rotation.x = 0.18;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.8), new THREE.MeshStandardMaterial({ color: 0x1b2a44, metalness: 0.9, roughness: 0.08, emissive: 0x0a1428 })); cab.position.set(0, 1.02, -0.2);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.6), paint); wing.position.set(0, 1.25, -2.1); for (const s of [-0.8, 0.8]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.1), dark); st.position.set(s, 1.0, -2.1); body.add(st); }
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4.6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.08;
  const hl = new THREE.MeshBasicMaterial({ color: 0xfff6d0 }), tl = new THREE.MeshBasicMaterial({ color: 0xff2a3a }); for (const s of [-0.65, 0.65]) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.08), hl); a.position.set(s, 0.62, 2.78); const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.08), tl); b.position.set(s, 0.72, -2.12); body.add(a, b); }
  body.add(low, nose, cab, wing); g.add(body, glow); const wheels: THREE.Mesh[] = []; for (const [x, z] of [[-1, 1.4], [1, 1.4], [-1, -1.4], [1, -1.4]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.4, 16), dark); w.rotation.z = Math.PI / 2; w.position.set(x * 0.98, 0.46, z); g.add(w); wheels.push(w); }
  g.traverse(o => { o.castShadow = true; }); scene.add(g); return { g, body, wheels };
}
const COLORS = [0x22d3ee, 0xff4f6d, 0xffc53d, 0x7c5cff, 0x54e08a, 0xff8a3d]; const NAMES = ['You', 'Rex', 'Nova', 'Zed', 'Mika', 'Vox'];
const cars: Car[] = COLORS.map((color, k) => { const m = makeCar(color); return { ...m, pos: new THREE.Vector3(), yaw: 0, vel: new THREE.Vector3(), idx: 0, lap: 0, speed: 0, ai: k > 0, lane: (rnd.next() - 0.5) * 8, top: 41 + k * 0.6 + rnd.next() * 2, name: NAMES[k], color, boost: 0, drift: 0, finished: 0, bt: 0, steer: 0, prog: 0 }; });
const me = cars[0];

// ---------- HUD ----------
const hudPos = game.hud.text('pos', 'tl', 'font:900 44px system-ui;text-shadow:0 3px 8px rgba(0,0,0,.6);top:14px;left:18px'), hudLap = game.hud.text('lap', 'tr', 'font:800 22px system-ui;top:18px;right:18px;text-shadow:0 2px 6px rgba(0,0,0,.6)'), hudSpd = game.hud.text('spd', 'br', 'font:900 38px system-ui;right:22px;bottom:70px;text-shadow:0 3px 8px rgba(0,0,0,.6)');
const boostBar = game.hud.bar('boost', 'br', 'BOOST', '#59f0ff', 190), big = game.hud.text('big', 'center', 'font:900 96px system-ui;text-shadow:0 6px 20px rgba(0,0,0,.7)'); const mini = game.hud.minimap(150);
game.input.touchButtons([{ label: 'DRIFT', key: 'shift' }, { label: 'BOOST', key: ' ' }]);
let cdown = 3.4, raceT = 0, coinsGot = 0, rank = 1, tickE = 0;

function place(): void {
  cars.forEach((c, k) => { const i = -k * 7 - 6, row = Math.floor(k / 2), side = k % 2 ? 1 : -1; const gi = ((i % N) + N) % N; c.idx = gi; c.pos.copy(P[gi]).addScaledVector(Nrm[gi], side * 2.6); c.pos.y = 0; c.yaw = Math.atan2(T[gi].x, T[gi].z); c.vel.set(0, 0, 0); c.speed = 0; c.lap = -1; c.boost = 0; c.drift = 0; c.finished = 0; c.bt = 0; c.steer = 0; c.prog = 0; c.lane = side * (1.5 + row * 1.2); c.g.position.copy(c.pos); c.g.rotation.y = c.yaw; void row; });
}
function nearest(c: Car): number { let best = c.idx, bd = 1e9; for (let o = -14; o <= 14; o++) { const i = (c.idx + o + N) % N, d = (P[i].x - c.pos.x) ** 2 + (P[i].z - c.pos.z) ** 2; if (d < bd) { bd = d; best = i; } } return best; }
function stepCar(c: Car, dt: number, throttle: number, steerIn: number, driftOn: boolean, boostOn: boolean): void {
  const f = new THREE.Vector3(Math.sin(c.yaw), 0, Math.cos(c.yaw)), r = new THREE.Vector3(f.z, 0, -f.x); const nI = nearest(c); const prev = c.idx; c.idx = nI; if (prev > N * 0.85 && nI < N * 0.15) c.lap++; else if (prev < N * 0.15 && nI > N * 0.85) c.lap--;
  const off = (c.pos.x - P[nI].x) * Nrm[nI].x + (c.pos.z - P[nI].z) * Nrm[nI].z, onGrass = Math.abs(off) > HALF + 1.4; let fwd = c.vel.dot(f), lat = c.vel.dot(r);
  const top = (c.ai ? c.top : 45) * (onGrass ? 0.55 : 1) * (c.bt > 0 ? 1.4 : 1); c.bt = Math.max(0, c.bt - dt);
  if (boostOn && c.boost > 0.05 && !c.ai) { c.boost = Math.max(0, c.boost - dt * 0.5); c.bt = Math.max(c.bt, 0.25); }
  if (throttle > 0) fwd += (c.bt > 0 ? 55 : 30) * throttle * dt * (1 - clamp(fwd / (top * 1.1), 0, 1) * 0.6); else if (throttle < 0) fwd += (fwd > 0 ? 55 : 14) * throttle * dt; else fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), 6 * dt);
  if (onGrass) fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), 14 * dt); fwd = clamp(fwd, -12, top);
  const sp = Math.abs(fwd), sf = clamp(sp / 9, 0, 1) * (1 - clamp(sp / 120, 0, 0.45)); const drifting = driftOn && sp > 16 && Math.abs(steerIn) > 0.2; c.steer = damp(c.steer, steerIn, 10, dt);
  c.yaw -= c.steer * (drifting ? 2.55 : 1.85) * sf * Math.sign(fwd || 1) * dt; const grip = drifting ? 1.8 : 7.5; lat *= Math.exp(-grip * dt);
  if (drifting && Math.abs(lat) > 3) { c.drift += dt; if (!c.ai) { c.boost = Math.min(1, c.boost + dt * 0.33); if (Math.random() < dt * 40) fx.burst(c.pos.clone().addScaledVector(f, -1.4).setY(0.3), { count: 2, color: 0xdddddd, speed: 2, life: 0.7, size: 0.8, gravity: 0.5, grow: 0.8 }); } } else c.drift = 0;
  c.vel.set(0, 0, 0).addScaledVector(new THREE.Vector3(Math.sin(c.yaw), 0, Math.cos(c.yaw)), fwd).addScaledVector(new THREE.Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw)), lat); c.speed = fwd;
  c.pos.addScaledVector(c.vel, dt);
  const o2 = (c.pos.x - P[nI].x) * Nrm[nI].x + (c.pos.z - P[nI].z) * Nrm[nI].z; if (Math.abs(o2) > WALL - 1) { const s = Math.sign(o2); c.pos.addScaledVector(Nrm[nI], (s * (WALL - 1) - o2)); const vn = c.vel.dot(Nrm[nI]); if (vn * s > 0) { c.vel.addScaledVector(Nrm[nI], -vn * 1.6); fwd *= 0.82; if (!c.ai) { game.shake(clamp(sp / 60, 0.1, 0.5), 0.25); game.audio.sfx('hit'); fx.sparks(c.pos.clone().addScaledVector(Nrm[nI], s * 1.2).setY(0.6), 18); } c.yaw = dampAngle(c.yaw, Math.atan2(T[nI].x, T[nI].z), 3, 0.1); } }
  if (onGrass && !c.ai && sp > 8 && Math.random() < dt * 30) fx.burst(c.pos.clone().setY(0.3), { count: 2, color: 0x6b8f3a, speed: 3, life: 0.5, size: 0.5, gravity: -6 });
  c.prog = c.lap * N + c.idx + 0; c.g.position.copy(c.pos); c.g.rotation.y = c.yaw; c.body.rotation.z = damp(c.body.rotation.z, -c.steer * clamp(sp / 40, 0, 1) * 0.07 + (drifting ? lat * 0.01 : 0), 8, dt); c.body.rotation.x = damp(c.body.rotation.x, throttle > 0 ? -0.015 : throttle < 0 ? 0.03 : 0, 6, dt); for (const w of c.wheels) w.rotation.x += fwd * dt * 2.1;
  if (c.bt > 0 && Math.random() < dt * 60) { fx.burst(c.pos.clone().addScaledVector(f, -2.4).setY(0.5), { count: 2, color: 0x59f0ff, color2: 0xffffff, speed: 2, life: 0.35, size: 0.5, gravity: 0 }); }
}
function aiDrive(c: Car, dt: number): void {
  const look = Math.floor(clamp(c.speed * 0.28, 5, 18)), ti = (c.idx + look) % N, tp = P[ti].clone().addScaledVector(Nrm[ti], c.lane), toT = Math.atan2(tp.x - c.pos.x, tp.z - c.pos.z); let diff = toT - c.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const bend = Math.abs(Math.atan2(T[ti].x * T[c.idx].z - T[ti].z * T[c.idx].x, T[ti].x * T[c.idx].x + T[ti].z * T[c.idx].z)); const rubber = clamp(1 + (me.prog - c.prog) * 0.0009, 0.9, 1.12); const old = c.top; c.top = old * 0 + (41 + (COLORS.indexOf(c.color) * 0.6)) * rubber * (1 - clamp(bend * 0.9, 0, 0.32));
  stepCar(c, dt, c.speed < c.top ? 1 : 0.2, clamp(-diff * 2.2, -1, 1), false, false);
}
function resolveCollisions(): void { for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) { const A = cars[a], B = cars[b], d = A.pos.clone().sub(B.pos); const dist = d.length(); if (dist < 2.3 && dist > 0.001) { d.divideScalar(dist); const push = (2.3 - dist) * 0.5; A.pos.addScaledVector(d, push); B.pos.addScaledVector(d, -push); const rel = A.vel.clone().sub(B.vel).dot(d); if (rel < 0) { A.vel.addScaledVector(d, -rel * 0.6); B.vel.addScaledVector(d, rel * 0.6); if (a === 0 || b === 0) { game.audio.sfx('hit'); game.shake(0.2, 0.15); fx.sparks(A.pos.clone().lerp(B.pos, 0.5).setY(0.7), 10); } } } } }
const ord = (): Car[] => [...cars].sort((a, b) => (b.finished ? 1e9 - b.finished : b.prog) - (a.finished ? 1e9 - a.finished : a.prog));

game.onStart(() => { place(); cdown = 3.4; raceT = 0; coinsGot = 0; rank = 1; coins.forEach(c => { c.on = true; c.m.visible = true; }); game.audio.music('action'); big.textContent = ''; });
game.onUpdate((dt, t) => {
  if (cdown > -0.8) { const before = Math.ceil(cdown); cdown -= dt; const n = Math.ceil(cdown); big.textContent = n > 0 ? String(n) : cdown > -0.7 ? 'GO!' : ''; if (n !== before && n >= 0) game.audio.sfx(n > 0 ? 'click' : 'power'); if (cdown > 0) { cars.forEach(c => { c.g.position.copy(c.pos); }); return; } }
  raceT += dt; const inp = game.input, ax = inp.axis(); const up = inp.isDown('w', 'arrowup') || ax.y > 0.3 || inp.touch, down = inp.isDown('s', 'arrowdown') || ax.y < -0.5;
  if (!me.finished) stepCar(me, dt, down ? -1 : up ? 1 : 0, clamp(ax.x + (inp.isDown('d', 'arrowright') ? 1 : 0) - (inp.isDown('a', 'arrowleft') ? 1 : 0), -1, 1), inp.isDown('shift'), inp.isDown(' ') || inp.pressed('e')); else stepCar(me, dt, 0.2, 0, false, false);
  for (let k = 1; k < cars.length; k++) { if (cars[k].finished) stepCar(cars[k], dt, 0.2, 0, false, false); else aiDrive(cars[k], dt); }
  resolveCollisions();
  for (const c of cars) if (!c.finished && c.lap >= LAPS) { c.finished = raceT; if (c === me) { const pos = ord().indexOf(me) + 1; game.addScore(Math.max(0, (7 - pos) * 500) + coinsGot * 10); game.audio.sfx(pos <= 3 ? 'win' : 'lose'); const msg = `You finished ${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'} of ${cars.length}`; if (pos <= 3) game.win(msg + ' · podium!'); else game.gameOver(msg); return; } }
  for (const pd of pads) for (const c of cars) { const p = pd.m.position; if ((c.pos.x - p.x) ** 2 + (c.pos.z - p.z) ** 2 < 11) { if (c.bt < 0.6) { c.bt = 1.4; if (c === me) { game.audio.sfx('power'); game.shake(0.25, 0.3); } } } }
  for (const co of coins) if (co.on && (me.pos.x - co.m.position.x) ** 2 + (me.pos.z - co.m.position.z) ** 2 < 5) { co.on = false; co.m.visible = false; coinsGot++; game.addScore(10); game.audio.sfx('coin'); fx.burst(co.m.position, { count: 8, color: 0xffd24a, speed: 3, life: 0.4, size: 0.25 }); }
  rank = ord().indexOf(me) + 1; tickE -= dt; if (tickE <= 0) { tickE = 0.07; game.audio.tone(55 + Math.abs(me.speed) * 3.2 + (me.bt > 0 ? 40 : 0), 0.08, 'sawtooth', 0.018); }
  hudPos.innerHTML = `${rank}<small style="font-size:22px">/${cars.length}</small>`; hudLap.textContent = `LAP ${clamp(me.lap + 1, 1, LAPS)}/${LAPS} · ${raceT.toFixed(1)}s`; hudSpd.innerHTML = `${Math.round(Math.abs(me.speed) * 3.6)}<small style="font-size:16px"> km/h</small>`; boostBar(me.boost);
  const hl = (me.bt > 0 ? '#59f0ff' : '#fff'); hudSpd.style.color = hl; void t;
});
game.onAlways(dt => {
  sky.update(0.3, dt); sky.follow(me.pos);
  for (const co of coins) co.m.rotation.z += dt * 3; const tt = performance.now() / 1000; for (const pd of pads) (pd.m.material as THREE.MeshBasicMaterial).opacity = 0.65 + Math.sin(tt * 6) * 0.3;
  const f = new THREE.Vector3(Math.sin(me.yaw), 0, Math.cos(me.yaw)), sp = Math.abs(me.speed), want = me.pos.clone().addScaledVector(f, -(10 + sp * 0.07)).setY(4.3 + sp * 0.012);
  const velYaw = me.vel.lengthSq() > 25 ? Math.atan2(me.vel.x, me.vel.z) : me.yaw; const camYaw = me.yaw + Math.atan2(Math.sin(velYaw - me.yaw), Math.cos(velYaw - me.yaw)) * 0.4; void camYaw;
  cam.position.lerp(want, 1 - Math.exp(-7 * dt)); cam.lookAt(me.pos.x + f.x * 6, 1.2, me.pos.z + f.z * 6); cam.fov = lerp(cam.fov, 62 + clamp(sp / 45, 0, 1) * 14 + (me.bt > 0 ? 12 : 0), 1 - Math.exp(-4 * dt)); cam.updateProjectionMatrix();
  fx.update(dt); game.hud.updateFloats(cam, dt);
  mini((ctx, s) => { ctx.fillStyle = '#10151f'; ctx.fillRect(0, 0, s, s); ctx.strokeStyle = '#8fa0c8'; ctx.lineWidth = 5; ctx.beginPath(); for (let i = 0; i <= N; i += 8) { const p = P[i % N], x = s / 2 + (p.x - me.pos.x) * 0.2, y = s / 2 + (p.z - me.pos.z) * 0.2; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); for (const c of cars) { ctx.fillStyle = '#' + new THREE.Color(c.color).getHexString(); ctx.beginPath(); ctx.arc(s / 2 + (c.pos.x - me.pos.x) * 0.2, s / 2 + (c.pos.z - me.pos.z) * 0.2, c === me ? 5 : 3.5, 0, 7); ctx.fill(); } });
});
place();
game.run();
