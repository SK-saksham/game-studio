import * as THREE from 'three';
/** Steering helpers: all return a desired velocity vector (XZ plane). */
export const seek = (pos: THREE.Vector3, target: THREE.Vector3, speed: number): THREE.Vector3 => { const d = target.clone().sub(pos); d.y = 0; return d.lengthSq() < 1e-6 ? d.set(0, 0, 0) : d.normalize().multiplyScalar(speed); };
export const flee = (pos: THREE.Vector3, from: THREE.Vector3, speed: number): THREE.Vector3 => seek(pos, from, -speed);
export function wander(state: { angle: number }, dt: number, speed: number, turn = 1.5): THREE.Vector3 { state.angle += (Math.random() - 0.5) * turn * dt * 6; return new THREE.Vector3(Math.sin(state.angle), 0, Math.cos(state.angle)).multiplyScalar(speed); }
/** Keep agents from overlapping. */
export function separate(me: THREE.Vector3, others: THREE.Vector3[], radius: number, strength = 1): THREE.Vector3 { const f = new THREE.Vector3(); for (const o of others) { const d = me.clone().sub(o); d.y = 0; const l = d.length(); if (l > 0 && l < radius) f.addScaledVector(d.normalize(), (1 - l / radius) * strength); } return f; }
/** Finite state machine. States are named functions; `go` switches state; `time` is seconds in the current state. */
export class FSM<S extends string> { time = 0; constructor(public state: S, private handlers: Record<S, (dt: number, fsm: FSM<S>) => void>) {} go(s: S): void { if (s !== this.state) { this.state = s; this.time = 0; } } update(dt: number): void { this.time += dt; this.handlers[this.state](dt, this); } }
/** Grid A* pathfinding. `blocked(x,z)` marks cells blocked. Cell size in world units. */
export class Grid {
  constructor(public cols: number, public rows: number, public cell: number, public origin: THREE.Vector2, public blocked: (cx: number, cz: number) => boolean) {}
  toCell(p: THREE.Vector3): [number, number] { return [Math.floor((p.x - this.origin.x) / this.cell), Math.floor((p.z - this.origin.y) / this.cell)]; }
  toWorld(cx: number, cz: number, y = 0): THREE.Vector3 { return new THREE.Vector3(this.origin.x + (cx + 0.5) * this.cell, y, this.origin.y + (cz + 0.5) * this.cell); }
  /** Returns waypoints from a to b (world space), or [] if unreachable. */
  path(a: THREE.Vector3, b: THREE.Vector3, maxNodes = 4000): THREE.Vector3[] {
    const [sx, sz] = this.toCell(a), [gx, gz] = this.toCell(b), W = this.cols; const ok = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < this.cols && z < this.rows && !this.blocked(x, z); if (!ok(gx, gz)) return [];
    const key = (x: number, z: number): number => z * W + x, open = new Map<number, { x: number; z: number; g: number; f: number; p: number }>(), closed = new Set<number>(), nodes = new Map<number, { x: number; z: number; p: number }>();
    const h = (x: number, z: number): number => Math.hypot(x - gx, z - gz); open.set(key(sx, sz), { x: sx, z: sz, g: 0, f: h(sx, sz), p: -1 }); let n = 0;
    while (open.size && n++ < maxNodes) {
      let best: { x: number; z: number; g: number; f: number; p: number } | null = null, bk = -1; for (const [k, v] of open) if (!best || v.f < best.f) { best = v; bk = k; } if (!best) break; open.delete(bk); closed.add(bk); nodes.set(bk, { x: best.x, z: best.z, p: best.p });
      if (best.x === gx && best.z === gz) { const out: THREE.Vector3[] = []; let k = bk; while (k !== -1) { const nd = nodes.get(k)!; out.push(this.toWorld(nd.x, nd.z, b.y)); k = nd.p; } return out.reverse().slice(1); }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const nx = best.x + dx, nz = best.z + dz, nk = key(nx, nz); if (!ok(nx, nz) || closed.has(nk)) continue; if (dx && dz && (!ok(best.x + dx, best.z) || !ok(best.x, best.z + dz))) continue; const g = best.g + (dx && dz ? 1.414 : 1), ex = open.get(nk); if (!ex || g < ex.g) open.set(nk, { x: nx, z: nz, g, f: g + h(nx, nz), p: bk }); }
    }
    return [];
  }
}
/** Spawn things over time with a cap. */
export class Spawner<T> { private t = 0; items: T[] = []; constructor(public interval: number, public max: number, private make: () => T | null) {} update(dt: number): void { this.t += dt; if (this.t >= this.interval && this.items.length < this.max) { this.t = 0; const x = this.make(); if (x) this.items.push(x); } } remove(x: T): void { this.items = this.items.filter(i => i !== x); } }
