import * as THREE from 'three';
interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; r: number; g: number; b: number; grav: number; drag: number; grow: number; }
export interface BurstOpts { count?: number; color?: THREE.ColorRepresentation; color2?: THREE.ColorRepresentation; speed?: number; spread?: number; life?: number; size?: number; gravity?: number; drag?: number; grow?: number; dir?: THREE.Vector3; }
/** Soft glowing particle system (additive). Use for explosions, sparks, fire, smoke, magic, pickups, weather. One instance handles thousands of particles in a single draw call. */
export class Particles {
  points: THREE.Points; private pool: P[] = []; private max: number; private pos: Float32Array; private col: Float32Array; private siz: Float32Array; private geo = new THREE.BufferGeometry();
  constructor(scene: THREE.Scene, max = 4000, additive = true) {
    this.max = max; this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.siz = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4)); this.geo.setAttribute('size', new THREE.BufferAttribute(this.siz, 1));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { scale: { value: innerHeight / 2 } },
      vertexShader: 'attribute float size;attribute vec4 color;varying vec4 vC;uniform float scale;void main(){vC=color;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=size*scale/(-mv.z);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'varying vec4 vC;void main(){vec2 c=gl_PointCoord-.5;float d=length(c);if(d>.5)discard;float a=smoothstep(.5,.0,d);gl_FragColor=vec4(vC.rgb,vC.a*a);}' });
    this.points = new THREE.Points(this.geo, mat); this.points.frustumCulled = false; scene.add(this.points); addEventListener('resize', () => { (mat.uniforms.scale as { value: number }).value = innerHeight / 2; });
  }
  /** Emit a spray of particles at a position. */
  burst(at: THREE.Vector3, o: BurstOpts = {}): void {
    const n = o.count ?? 30, c1 = new THREE.Color(o.color ?? 0xffaa33), c2 = new THREE.Color(o.color2 ?? o.color ?? 0xff4400), sp = o.speed ?? 5, spread = o.spread ?? 1;
    for (let i = 0; i < n && this.pool.length < this.max; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1), s = sp * (0.3 + Math.random() * 0.7); let dx = Math.sin(ph) * Math.cos(th) * spread, dy = Math.cos(ph) * spread, dz = Math.sin(ph) * Math.sin(th) * spread; if (o.dir) { dx += o.dir.x; dy += o.dir.y; dz += o.dir.z; }
      const c = c1.clone().lerp(c2, Math.random()), l = (o.life ?? 0.8) * (0.6 + Math.random() * 0.8);
      this.pool.push({ x: at.x, y: at.y, z: at.z, vx: dx * s, vy: dy * s, vz: dz * s, life: l, max: l, size: (o.size ?? 0.35) * (0.6 + Math.random() * 0.8), r: c.r, g: c.g, b: c.b, grav: o.gravity ?? -4, drag: o.drag ?? 1.2, grow: o.grow ?? -0.5 });
    }
  }
  explosion(at: THREE.Vector3, scale = 1): void { this.burst(at, { count: 60 * scale, color: 0xffd27a, color2: 0xff3a00, speed: 9 * scale, life: 0.7, size: 0.7 * scale, gravity: -2, grow: -0.6 }); this.burst(at, { count: 25 * scale, color: 0x333333, color2: 0x777777, speed: 4 * scale, life: 1.6, size: 1.1 * scale, gravity: 1.5, grow: 0.9, drag: 1.5 }); this.burst(at, { count: 30 * scale, color: 0xffffff, speed: 14 * scale, life: 0.35, size: 0.18 * scale, gravity: -9 }); }
  sparks(at: THREE.Vector3, n = 14): void { this.burst(at, { count: n, color: 0xffe9a0, color2: 0xffa640, speed: 7, life: 0.45, size: 0.14, gravity: -14 }); }
  /** Call every frame at a fire's position. */
  fire(at: THREE.Vector3, size = 1): void { this.burst(at, { count: 2, color: 0xffcc55, color2: 0xff4400, speed: 0.6 * size, spread: 0.5, life: 0.7, size: 0.5 * size, gravity: 3, dir: new THREE.Vector3(0, 1, 0), grow: -0.5 }); }
  smoke(at: THREE.Vector3, size = 1): void { this.burst(at, { count: 1, color: 0x555555, color2: 0x999999, speed: 0.5, spread: 0.4, life: 1.8, size: 0.8 * size, gravity: 1.2, grow: 0.8, dir: new THREE.Vector3(0, 1, 0) }); }
  /** Magic / pickup shimmer. */
  magic(at: THREE.Vector3, color: THREE.ColorRepresentation = 0x7cf0ff): void { this.burst(at, { count: 14, color, color2: 0xffffff, speed: 2.5, life: 0.9, size: 0.2, gravity: 1 }); }
  /** Rain/snow falling around a center point. Call each frame. */
  weather(kind: 'rain' | 'snow' | 'dust', center: THREE.Vector3, intensity = 1): void {
    const n = Math.floor((kind === 'rain' ? 14 : 5) * intensity); for (let i = 0; i < n && this.pool.length < this.max; i++) { const p = new THREE.Vector3(center.x + (Math.random() - 0.5) * 50, center.y + 14 + Math.random() * 6, center.z + (Math.random() - 0.5) * 50); const c = kind === 'rain' ? 0x9bbcd8 : 0xffffff; this.burst(p, { count: 1, color: c, speed: 0, life: kind === 'rain' ? 1.4 : 5, size: kind === 'rain' ? 0.06 : 0.12, gravity: kind === 'rain' ? -26 : -1.2, drag: kind === 'rain' ? 0 : 0.2, grow: 0 }); }
  }
  update(dt: number): void {
    let k = 0; for (let i = this.pool.length - 1; i >= 0; i--) { const p = this.pool[i]; p.life -= dt; if (p.life <= 0) { this.pool[i] = this.pool[this.pool.length - 1]; this.pool.pop(); continue; } }
    for (const p of this.pool) { const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vz *= d; p.vy = p.vy * d + p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const t = p.life / p.max; this.pos[k * 3] = p.x; this.pos[k * 3 + 1] = p.y; this.pos[k * 3 + 2] = p.z; this.col[k * 4] = p.r; this.col[k * 4 + 1] = p.g; this.col[k * 4 + 2] = p.b; this.col[k * 4 + 3] = Math.min(1, t * 2); this.siz[k] = Math.max(0.01, p.size * (1 + p.grow * (1 - t))); k++; }
    this.geo.setDrawRange(0, k); (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true; (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true; (this.geo.attributes.size as THREE.BufferAttribute).needsUpdate = true;
  }
}
