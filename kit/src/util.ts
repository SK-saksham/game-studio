/** Math, randomness, noise, easing and tweening helpers. */
export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Frame-rate independent smoothing: value moves toward target. `lambda` ~ 5 (slow) to 20 (snappy). */
export const damp = (a: number, b: number, lambda: number, dt: number): number => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;
export const angleDiff = (a: number, b: number): number => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const dampAngle = (a: number, b: number, lambda: number, dt: number): number => a + angleDiff(b, a) * (1 - Math.exp(-lambda * dt));

/** Seeded random number generator (mulberry32). Same seed gives the same world. */
export class Rand {
  private s: number;
  constructor(seed: number | string = Date.now()) { this.s = typeof seed === 'number' ? seed >>> 0 : Rand.hash(seed); }
  static hash(str: string): number { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  next(): number { this.s |= 0; this.s = (this.s + 0x6d2b79f5) | 0; let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number): number { return a + this.next() * (b - a); }
  int(a: number, b: number): number { return Math.floor(this.range(a, b + 1)); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  shuffle<T>(arr: T[]): T[] { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
  unit(): { x: number; y: number } { const a = this.next() * TAU; return { x: Math.cos(a), y: Math.sin(a) }; }
}
const ihash = (x: number, y: number, s: number): number => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
/** Smooth 2D value noise in 0..1. */
export function noise2(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(ihash(xi, yi, seed), ihash(xi + 1, yi, seed), u), lerp(ihash(xi, yi + 1, seed), ihash(xi + 1, yi + 1, seed), u), v);
}
/** Fractal noise (several octaves) in 0..1. */
export function fbm(x: number, y: number, seed = 0, octaves = 4): number {
  let a = 0.5, f = 1, t = 0, n = 0; for (let i = 0; i < octaves; i++) { t += a * noise2(x * f, y * f, seed + i * 17); n += a; a *= 0.5; f *= 2; } return t / n;
}
export const ease = {
  linear: (t: number) => t, inQuad: (t: number) => t * t, outQuad: (t: number) => t * (2 - t), inOutQuad: (t: number) => (t < .5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3), inOutCubic: (t: number) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outElastic: (t: number) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  outBounce: (t: number) => { const n1 = 7.5625, d1 = 2.75; if (t < 1 / d1) return n1 * t * t; if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75; if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375; return n1 * (t -= 2.625 / d1) * t + 0.984375; }
};
type EaseFn = (t: number) => number;
interface TweenJob { target: any; from: Record<string, number>; to: Record<string, number>; t: number; dur: number; ease: EaseFn; done?: () => void; }
const jobs: TweenJob[] = [];
/** Animate numeric properties of any object (e.g. mesh.position, material, plain objects). Driven by `updateTweens` which Game calls for you. */
export function tween(target: any, to: Record<string, number>, dur: number, easing: EaseFn = ease.outCubic, done?: () => void): void {
  const from: Record<string, number> = {}; for (const k in to) from[k] = target[k]; jobs.push({ target, from, to, t: 0, dur: Math.max(0.0001, dur), ease: easing, done });
}
export function updateTweens(dt: number): void {
  for (let i = jobs.length - 1; i >= 0; i--) { const j = jobs[i]; j.t += dt; const k = j.ease(clamp(j.t / j.dur, 0, 1)); for (const p in j.to) j.target[p] = lerp(j.from[p], j.to[p], k); if (j.t >= j.dur) { jobs.splice(i, 1); j.done && j.done(); } }
}
/** Repeating or one-shot timer. Call `tick(dt)` each frame; returns true when it fires. */
export class Timer {
  t = 0;
  constructor(public interval: number, public repeat = true) { }
  tick(dt: number): boolean { this.t += dt; if (this.t >= this.interval) { this.t = this.repeat ? this.t - this.interval : this.interval; return true; } return false; }
  reset(): void { this.t = 0; }
  get ratio(): number { return clamp(this.t / this.interval, 0, 1); }
}
/** Object pool to avoid garbage while spawning many short-lived objects. */
export class Pool<T> {
  private free: T[] = [];
  constructor(private make: () => T, private reset: (o: T) => void = () => { }) { }
  get(): T { return this.free.pop() ?? this.make(); }
  release(o: T): void { this.reset(o); this.free.push(o); }
}
