import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { fbm, Rand } from './util';
/** Procedural sky + sun light + fog. `time` 0..1 (0.25 = sunrise, 0.5 = noon, 0.75 = sunset). Call update(time) any time to animate day/night. */
export class SkyDome {
  sky = new Sky(); sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; clouds = new THREE.Group(); private v = new THREE.Vector3(); private pmrem: THREE.PMREMGenerator; private envT = -9; private envRT: THREE.WebGLRenderTarget | null = null; private cloudSpeed = 1.2;
  constructor(public scene: THREE.Scene, public renderer: THREE.WebGLRenderer, time = 0.45, shadowSize = 60) {
    this.sky.scale.setScalar(4000); this.sky.material.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = vec3(1.0) - exp(-gl_FragColor.rgb * 0.16);\n#include <tonemapping_fragment>'); }; scene.add(this.sky); const u = this.sky.material.uniforms; u.turbidity.value = 3.5; u.rayleigh.value = 2.2; u.mieCoefficient.value = 0.005; u.mieDirectionalG.value = 0.8;
    this.sun = new THREE.DirectionalLight(0xfff2dd, 3); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); const c = this.sun.shadow.camera; c.left = c.bottom = -shadowSize; c.right = c.top = shadowSize; c.near = 1; c.far = 300; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05; scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0x9ec8ff, 0x403528, 0.7); scene.add(this.hemi); scene.fog = new THREE.FogExp2(0x9fc4e8, 0.008); this.pmrem = new THREE.PMREMGenerator(renderer); this.makeClouds(); scene.add(this.clouds); this.update(time);
  }
  private makeClouds(): void {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d')!; for (let i = 0; i < 26; i++) { const px = 64 + (Math.random() - 0.5) * 70, py = 64 + (Math.random() - 0.5) * 24, r = 14 + Math.random() * 20, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const r = new Rand(4); for (let i = 0; i < 26; i++) { const m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, opacity: 0.55 + r.next() * 0.35 }); const sp = new THREE.Sprite(m); const a = r.next() * 6.28, d = 150 + r.next() * 600; sp.position.set(Math.cos(a) * d, 130 + r.next() * 90, Math.sin(a) * d); const sc = 140 + r.next() * 220; sp.scale.set(sc, sc * 0.45, 1); this.clouds.add(sp); }
  }
  /** Re-center the shadow frustum on a point (call with the player position). */
  follow(p: THREE.Vector3): void { this.sun.target.position.copy(p); this.sun.position.copy(p).addScaledVector(this.v, 120); }
  update(time: number, dt = 0): void {
    if (dt > 0) for (const c of this.clouds.children) { c.position.x += this.cloudSpeed * dt; if (c.position.x > 800) c.position.x = -800; }
    const a = (time - 0.25) * Math.PI * 2, el = Math.sin(a), dayF = THREE.MathUtils.smoothstep(el, -0.1, 0.25); this.v.set(Math.cos(a) * 0.6, Math.max(el, -0.2), 0.5).normalize();
    this.sky.material.uniforms.sunPosition.value.copy(this.v); this.sun.position.copy(this.sun.target.position).addScaledVector(this.v, 120); this.sun.intensity = 3.2 * dayF; this.hemi.intensity = 0.12 + 0.6 * dayF;
    const warm = 1 - Math.min(1, Math.abs(el) * 3.5), day = new THREE.Color(0x9fc4e8), dusk = new THREE.Color(0xe8946b), night = new THREE.Color(0x070b18), f = night.clone().lerp(day, dayF).lerp(dusk, warm * 0.55 * dayF);
    (this.scene.fog as THREE.FogExp2).color.copy(f); this.sun.color.set(0xfff2dd).lerp(new THREE.Color(0xff9a55), warm); this.renderer.toneMappingExposure = 0.35 + 0.65 * dayF; this.sky.material.uniforms.rayleigh.value = 0.4 + 2.3 * dayF;
    const tint = new THREE.Color(0xffffff).lerp(new THREE.Color(0xffb27a), warm * 0.8).multiplyScalar(0.25 + 0.75 * dayF); for (const c of this.clouds.children) (c as THREE.Sprite).material.color.copy(tint);
    if (Math.abs(time - this.envT) > 0.015) { this.envT = time; const es = new THREE.Scene(); es.add(this.sky.clone()); const rt = this.pmrem.fromScene(es, 0.04); this.envRT?.dispose(); this.envRT = rt; this.scene.environment = rt.texture; this.scene.environmentIntensity = 0.15 + 0.85 * dayF; }
  }
}
function detailTexture(rep: number): THREE.CanvasTexture {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d')!, r = new Rand(99); x.fillStyle = '#b4b4b4'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 5200; i++) { const v = 150 + r.next() * 100 | 0, a = 0.2 + r.next() * 0.35; x.fillStyle = `rgba(${v},${v},${v},${a})`; const w = 1 + r.next() * 5; x.fillRect(r.next() * S, r.next() * S, w, w * (0.4 + r.next())); }
  for (let i = 0; i < 40; i++) { const px = r.next() * S, py = r.next() * S, rr = 8 + r.next() * 22, g = x.createRadialGradient(px, py, 0, px, py, rr); g.addColorStop(0, 'rgba(80,80,80,.18)'); g.addColorStop(1, 'rgba(80,80,80,0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, rr, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export interface TerrainOpts { size?: number; segments?: number; height?: number; scale?: number; seed?: number; flatRadius?: number; water?: number; palette?: { deep: number; sand: number; grass: number; rock: number; snow: number }; }
export interface Terrain { mesh: THREE.Mesh; heightAt: (x: number, z: number) => number; size: number; waterLevel: number; }
/** Procedural island/hills terrain with vertex colors by height & slope. `heightAt` is exact and can feed physics.heightfield / placing objects. */
export function createTerrain(scene: THREE.Scene, o: TerrainOpts = {}): Terrain {
  const size = o.size ?? 400, seg = o.segments ?? 160, H = o.height ?? 28, sc = o.scale ?? 0.012, seed = o.seed ?? 7, flat = o.flatRadius ?? 0, wl = o.water ?? 0, pal = o.palette ?? { deep: 0x6b5a3a, sand: 0xd8c88e, grass: 0x5f9a3f, rock: 0x8a8580, snow: 0xf2f6fa };
  const heightAt = (x: number, z: number): number => { let h = fbm(x * sc + seed, z * sc + seed, 5) * H - H * 0.35; if (flat > 0) { const d = Math.hypot(x, z), t = THREE.MathUtils.smoothstep(d, flat, flat * 2.2); h = h * t + 2 * (1 - t); } const edge = Math.hypot(x, z) / (size * 0.5); h -= Math.max(0, edge - 0.7) * H * 2.2; return h; };
  const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2); const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const col = new Float32Array(p.count * 3), n = g.attributes.normal as THREE.BufferAttribute, c = new THREE.Color(), r = new Rand(seed);
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), slope = 1 - n.getY(i); const t = (y - wl) / (H * 0.6); if (y < wl - 2) c.set(pal.deep); else if (y < wl + 1.2) c.set(pal.sand); else if (slope > 0.32) c.set(pal.rock); else if (t > 0.85) c.set(pal.snow); else c.set(pal.grass).offsetHSL(0, 0, (r.next() - 0.5) * 0.06 - t * 0.05); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const dt = detailTexture(size / 7); const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: dt, roughness: 0.95, metalness: 0 })); mesh.receiveShadow = true; scene.add(mesh); return { mesh, heightAt, size, waterLevel: wl };
}
export interface Water { mesh: THREE.Mesh; heightAt: (x: number, z: number, t?: number) => number; update: (t: number) => void; }
/** Animated ocean/lake plane with analytic waves. `heightAt` matches the visual surface so boats/rafts/swimmers can float correctly. */
export function createWater(scene: THREE.Scene, size = 800, level = 0, color = 0x1d6f8f, amp = 0.5): Water {
  const waves = [[0.8, 0.6, 0.12, 14], [-0.5, 0.9, 0.08, 9], [0.2, -1, 0.05, 5]]; let time = 0;
  const hAt = (x: number, z: number, t = time): number => { let h = level; for (const [dx, dz, a, l] of waves) h += Math.sin((x * dx + z * dz) * (Math.PI * 2 / l) + t * (1.2 + a * 3)) * a * amp * 4; return h; };
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const cx = cv.getContext('2d')!, id = cx.createImageData(S, S); const hgt = (x: number, y: number): number => Math.sin(x * 0.15) * Math.cos(y * 0.11) + Math.sin((x + y) * 0.31) * 0.5 + Math.sin(x * 0.7 + y * 0.4) * 0.15;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const dx = hgt(x + 1, y) - hgt(x - 1, y), dy = hgt(x, y + 1) - hgt(x, y - 1), i = (y * S + x) * 4; id.data[i] = 128 + dx * 60; id.data[i + 1] = 128 + dy * 60; id.data[i + 2] = 255; id.data[i + 3] = 255; } cx.putImageData(id, 0, 0);
  const nm = new THREE.CanvasTexture(cv); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(size / 18, size / 18);
  const g = new THREE.PlaneGeometry(size, size, 140, 140); g.rotateX(-Math.PI / 2); const pos = g.attributes.position as THREE.BufferAttribute, col = new Float32Array(pos.count * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.06, metalness: 0.05, transparent: true, opacity: 0.9, clearcoat: 1, clearcoatRoughness: 0.05, normalMap: nm, normalScale: new THREE.Vector2(0.6, 0.6), envMapIntensity: 1.6, specularIntensity: 1 });
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; scene.add(mesh); const deep = new THREE.Color(color), shallow = new THREE.Color(color).offsetHSL(0.01, -0.05, 0.12), foam = new THREE.Color(0xe8f6ff), c = new THREE.Color();
  const update = (t: number): void => { time = t; const px = mesh.position.x, pz = mesh.position.z; for (let i = 0; i < pos.count; i++) { const h = hAt(pos.getX(i) + px, pos.getZ(i) + pz, t) - level, k = THREE.MathUtils.clamp(h / (amp * 0.9) * 0.5 + 0.5, 0, 1); pos.setY(i, h); c.copy(deep).lerp(shallow, k); const f = THREE.MathUtils.smoothstep(k, 0.86, 1); c.lerp(foam, f * 0.55); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; } pos.needsUpdate = true; (g.attributes.color as THREE.BufferAttribute).needsUpdate = true; g.computeVertexNormals(); mesh.position.y = level; nm.offset.set(t * 0.012, t * 0.008); };
  return { mesh, heightAt: hAt, update };
}
const tex = new Map<string, THREE.CanvasTexture>();
/** Procedural textured PBR material by name: grass, dirt, stone, brick, wood, planks, sand, metal, concrete, asphalt, snow, leaves, water-drop-free. Cached. */
export function material(kind: string, tint?: THREE.ColorRepresentation, repeat = 1): THREE.MeshStandardMaterial {
  const key = kind; let t = tex.get(key); const base: Record<string, [string, number, number]> = { grass: ['#4f8a38', 0.95, 0], dirt: ['#6d5238', 0.98, 0], stone: ['#8b8b8b', 0.9, 0], brick: ['#a1523a', 0.9, 0], wood: ['#8a5e35', 0.8, 0], planks: ['#a97a48', 0.8, 0], sand: ['#d9c58e', 1, 0], metal: ['#9aa3ad', 0.35, 0.9], concrete: ['#a9a9a4', 0.95, 0], asphalt: ['#3a3b3e', 0.95, 0], snow: ['#f1f5f9', 0.9, 0], leaves: ['#3f7a2c', 0.9, 0] }; const [bc, rough, metal] = base[kind] ?? base.stone;
  if (!t) { const s = 128, cv = document.createElement('canvas'); cv.width = cv.height = s; const x = cv.getContext('2d')!; x.fillStyle = bc; x.fillRect(0, 0, s, s); const r = new Rand(kind.length * 31 + kind.charCodeAt(0));
    for (let i = 0; i < 1400; i++) { const v = r.next(); x.fillStyle = v > 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.09)'; x.fillRect(r.next() * s, r.next() * s, 1 + r.next() * 3, 1 + r.next() * 3); }
    if (kind === 'brick') { x.strokeStyle = 'rgba(210,200,190,.7)'; x.lineWidth = 2; for (let y = 0; y < s; y += 16) { x.beginPath(); x.moveTo(0, y); x.lineTo(s, y); x.stroke(); for (let xx = (y / 16) % 2 ? 0 : 16; xx < s; xx += 32) { x.beginPath(); x.moveTo(xx, y); x.lineTo(xx, y + 16); x.stroke(); } } }
    if (kind === 'planks') { x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 2; for (let y = 0; y < s; y += 21) { x.beginPath(); x.moveTo(0, y); x.lineTo(s, y); x.stroke(); } }
    if (kind === 'stone') { x.strokeStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(r.next() * s, r.next() * s); x.lineTo(r.next() * s, r.next() * s); x.stroke(); } }
    t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; tex.set(key, t); }
  const tt = t.clone(); tt.needsUpdate = true; tt.repeat.set(repeat, repeat); return new THREE.MeshStandardMaterial({ map: tt, color: tint ?? 0xffffff, roughness: rough, metalness: metal });
}
/** Scatter many copies of a mesh efficiently (one draw call). `place` returns a position or null to skip. */
export function scatter(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, count: number, place: (i: number, rnd: Rand) => THREE.Vector3 | null, o: { minScale?: number; maxScale?: number; seed?: number; yaw?: boolean; castShadow?: boolean } = {}): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, count), r = new Rand(o.seed ?? 1), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(); let k = 0;
  for (let i = 0; i < count; i++) { const p = place(i, r); if (!p) continue; const sc = (o.minScale ?? 0.8) + r.next() * ((o.maxScale ?? 1.3) - (o.minScale ?? 0.8)); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.yaw === false ? 0 : r.next() * Math.PI * 2); s.setScalar(sc); m.compose(p, q, s); im.setMatrixAt(k++, m); }
  im.count = k; im.castShadow = o.castShadow ?? true; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; scene.add(im); return im;
}
/** A stylized tree (trunk + layered canopy). type: 'pine' | 'oak' | 'palm'. */
export function makeTree(type: 'pine' | 'oak' | 'palm' = 'oak', h = 6): THREE.Group {
  const g = new THREE.Group(), bark = material('wood', 0x6b4a2b), base = type === 'pine' ? 0x2d6a3e : type === 'palm' ? 0x5fae3a : 0x4e8f35, leaf = new THREE.MeshStandardMaterial({ color: new THREE.Color(base).offsetHSL((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.08), roughness: 0.85, flatShading: true });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.04, h * 0.07, h * (type === 'pine' ? 0.5 : 0.65), 7), bark); trunk.position.y = h * 0.3; trunk.castShadow = true; g.add(trunk);
  if (type === 'pine') for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(h * (0.32 - i * 0.06), h * 0.38, 8), leaf); c.position.y = h * (0.42 + i * 0.2); c.castShadow = true; g.add(c); }
  else if (type === 'palm') { trunk.rotation.z = 0.12; for (let i = 0; i < 7; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(h * 0.05, h * 0.5, 4), leaf); f.scale.z = 0.2; f.position.set(Math.cos(i) * h * 0.18, h * 0.66, Math.sin(i) * h * 0.18); f.rotation.set(Math.sin(i) * 1.1, 0, -Math.cos(i) * 1.1); f.castShadow = true; g.add(f); } }
  else for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(h * (0.27 - i * 0.025), 1), leaf); const a = i * 2.4; b.position.set(Math.cos(a) * h * 0.13 * (i > 0 ? 1 : 0), h * (0.6 + i * 0.07), Math.sin(a) * h * 0.13 * (i > 0 ? 1 : 0)); b.castShadow = true; g.add(b); }
  return g;
}
export function makeRock(size = 1, seed = 1): THREE.Mesh { const g = new THREE.IcosahedronGeometry(size, 1), p = g.attributes.position as THREE.BufferAttribute, r = new Rand(seed); for (let i = 0; i < p.count; i++) { const k = 0.8 + r.next() * 0.4; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.75, p.getZ(i) * k); } g.computeVertexNormals(); const m = new THREE.Mesh(g, material('stone', 0x8d8a84)); m.castShadow = m.receiveShadow = true; return m; }
/** A simple building with window grid. */
export function makeBuilding(w = 8, h = 20, d = 8, style: 'brick' | 'concrete' | 'glass' = 'concrete'): THREE.Group {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), style === 'glass' ? new THREE.MeshPhysicalMaterial({ color: 0x4c7fa8, metalness: 0.8, roughness: 0.1 }) : material(style, undefined, 2)); body.position.y = h / 2; body.castShadow = body.receiveShadow = true; g.add(body);
  const win = new THREE.MeshStandardMaterial({ color: 0x111820, emissive: 0xffd88a, emissiveIntensity: 0.0, roughness: 0.2 }); const cols = Math.max(2, Math.floor(w / 2)), rows = Math.max(2, Math.floor(h / 3)); const wg = new THREE.PlaneGeometry(0.9, 1.3), inst = new THREE.InstancedMesh(wg, win, cols * rows * 2); let k = 0, m = new THREE.Matrix4();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = (c + 0.5) / cols * w - w / 2, y = 2 + r * 3; if (y > h - 1) continue; m.makeTranslation(x, y, d / 2 + 0.02); inst.setMatrixAt(k++, m); m.makeRotationY(Math.PI).setPosition(x, y, -d / 2 - 0.02); inst.setMatrixAt(k++, m); } inst.count = k; g.add(inst); return g;
}
/** Make a glowing point light with a visible bulb (lamp, torch, campfire). */
export function makeLight(color: THREE.ColorRepresentation = 0xffb35c, intensity = 30, dist = 18): THREE.Group { const g = new THREE.Group(), l = new THREE.PointLight(color, intensity, dist, 2); l.castShadow = false; g.add(l, new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), new THREE.MeshBasicMaterial({ color }))); return g; }

export interface GrassField { mesh: THREE.InstancedMesh; update: (t: number) => void; }
/** Swaying grass blades scattered over terrain (one draw call). `ok(x,z,h)` can restrict where grass grows. */
export function createGrass(scene: THREE.Scene, heightAt: (x: number, z: number) => number, area = 120, count = 22000, ok: (x: number, z: number, h: number) => boolean = (_x, _z, h) => h > 0.8 && h < 12, color = 0x5fa046): GrassField {
  const blade = new THREE.BufferGeometry(); blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.07, 0, 0, 0.07, 0, 0, -0.035, 0.5, 0, 0.035, 0.5, 0, 0, 1, 0], 3)); blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]); blade.computeVertexNormals();
  const uni = { t: { value: 0 } }; const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => { sh.uniforms.gt = uni.t; sh.vertexShader = 'uniform float gt;varying float gh;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ngh=position.y;float sw=sin(gt*1.8+instanceMatrix[3].x*.35+instanceMatrix[3].z*.27)*.18;transformed.x+=sw*position.y*position.y;transformed.z+=sw*.6*position.y*position.y;'); sh.fragmentShader = 'varying float gh;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=0.5+0.65*gh;'); };
  const im = new THREE.InstancedMesh(blade, mat, count), r = new Rand(31), m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), col = new THREE.Color(); let k = 0;
  for (let i = 0; i < count * 2 && k < count; i++) { const x = (r.next() - 0.5) * area, z = (r.next() - 0.5) * area, h = heightAt(x, z); if (!ok(x, z, h)) continue; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.next() * 6.28); const s = 0.7 + r.next() * 1.1; sc.set(s, s * (0.8 + r.next() * 0.9), s); m.compose(new THREE.Vector3(x, h, z), q, sc); im.setMatrixAt(k, m); col.set(color).offsetHSL((r.next() - 0.5) * 0.06, 0, (r.next() - 0.5) * 0.15); im.setColorAt(k, col); k++; }
  im.count = k; im.receiveShadow = true; scene.add(im); return { mesh: im, update: (t: number) => { uni.t.value = t; } };
}
