import * as THREE from 'three';
import * as CANNON from 'cannon-es';
export { CANNON };
export interface BodyOpts { shape?: 'box' | 'sphere' | 'cylinder'; /** Half-size override: number (sphere radius) or [x,y,z] half extents. Default: fitted to the mesh bounding box. */ size?: number | [number, number, number]; mass?: number; friction?: number; restitution?: number; linearDamping?: number; angularDamping?: number; fixedRotation?: boolean; /** Reports collisions but does not push (trigger zone). */ isTrigger?: boolean; }
const v3 = (v: CANNON.Vec3): THREE.Vector3 => new THREE.Vector3(v.x, v.y, v.z);
/** Rigid-body physics (cannon-es). Meshes added with `add` are kept in sync automatically each frame. */
export class Physics {
  world: CANNON.World; private links: { body: CANNON.Body; obj: THREE.Object3D; off: THREE.Vector3 }[] = []; private mat = new CANNON.Material('default');
  constructor(gravity = -25) {
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, gravity, 0) }); this.world.broadphase = new CANNON.SAPBroadphase(this.world); this.world.allowSleep = true; (this.world.solver as CANNON.GSSolver).iterations = 10;
    this.world.defaultContactMaterial = new CANNON.ContactMaterial(this.mat, this.mat, { friction: 0.4, restitution: 0.1 });
  }
  /** Give a mesh a physics body. mass 0 = static (ground, walls); mass > 0 = dynamic. */
  add(obj: THREE.Object3D, o: BodyOpts = {}): CANNON.Body {
    const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), kind = o.shape ?? 'box'; let shape: CANNON.Shape;
    const he = Array.isArray(o.size) ? new THREE.Vector3(...o.size) : typeof o.size === 'number' ? new THREE.Vector3(o.size, o.size, o.size) : size.clone().multiplyScalar(0.5);
    if (kind === 'sphere') shape = new CANNON.Sphere(typeof o.size === 'number' ? o.size : Math.max(he.x, he.y, he.z)); else if (kind === 'cylinder') shape = new CANNON.Cylinder(Math.max(he.x, he.z), Math.max(he.x, he.z), he.y * 2, 12); else shape = new CANNON.Box(new CANNON.Vec3(he.x, he.y, he.z));
    const body = new CANNON.Body({ mass: o.mass ?? 0, material: this.mat, linearDamping: o.linearDamping ?? 0.05, angularDamping: o.angularDamping ?? 0.1, fixedRotation: o.fixedRotation ?? false, allowSleep: true }); body.addShape(shape);
    if (o.friction !== undefined || o.restitution !== undefined) body.material = new CANNON.Material({ friction: o.friction ?? 0.4, restitution: o.restitution ?? 0.1 });
    if (o.isTrigger) { body.collisionResponse = false; }
    const wp = obj.getWorldPosition(new THREE.Vector3()); body.position.set(wp.x, wp.y, wp.z); const q = obj.getWorldQuaternion(new THREE.Quaternion()); body.quaternion.set(q.x, q.y, q.z, q.w);
    this.world.addBody(body); this.links.push({ body, obj, off: new THREE.Vector3(wp.x - c.x, wp.y - c.y, wp.z - c.z).multiplyScalar(0) }); return body;
  }
  /** Infinite flat ground at height y. */
  ground(y = 0, friction = 0.6): CANNON.Body { const b = new CANNON.Body({ mass: 0, material: new CANNON.Material({ friction, restitution: 0 }) }); b.addShape(new CANNON.Plane()); b.quaternion.setFromEuler(-Math.PI / 2, 0, 0); b.position.set(0, y, 0); this.world.addBody(b); return b; }
  /** Static terrain collider from a height function (works with createTerrain().heightAt). */
  heightfield(heightAt: (x: number, z: number) => number, size: number, segments = 64, cx = 0, cz = 0): CANNON.Body {
    const n = segments + 1, e = size / segments, data: number[][] = []; for (let i = 0; i < n; i++) { const col: number[] = []; for (let j = 0; j < n; j++) col.push(heightAt(cx - size / 2 + i * e, cz + size / 2 - j * e)); data.push(col); }
    const b = new CANNON.Body({ mass: 0, material: new CANNON.Material({ friction: 0.6, restitution: 0 }) }); b.addShape(new CANNON.Heightfield(data, { elementSize: e })); b.quaternion.setFromEuler(-Math.PI / 2, 0, 0); b.position.set(cx - size / 2, 0, cz + size / 2); this.world.addBody(b); return b;
  }
  remove(body: CANNON.Body, obj?: THREE.Object3D): void { this.world.removeBody(body); this.links = this.links.filter(l => l.body !== body); obj?.removeFromParent(); }
  /** Cast a ray; returns the first hit or null. */
  raycast(from: THREE.Vector3, to: THREE.Vector3): { point: THREE.Vector3; normal: THREE.Vector3; distance: number; body: CANNON.Body } | null {
    const r = new CANNON.RaycastResult(); this.world.raycastClosest(new CANNON.Vec3(from.x, from.y, from.z), new CANNON.Vec3(to.x, to.y, to.z), { skipBackfaces: true }, r); return r.hasHit ? { point: v3(r.hitPointWorld), normal: v3(r.hitNormalWorld), distance: r.distance, body: r.body! } : null;
  }
  /** Listen for collisions on a body. */
  onCollide(body: CANNON.Body, cb: (other: CANNON.Body, impactSpeed: number) => void): void { body.addEventListener('collide', (e: any) => cb(e.body, Math.abs(e.contact?.getImpactVelocityAlongNormal?.() ?? 0))); }
  step(dt: number): void { this.world.step(1 / 60, dt, 4); for (const l of this.links) { l.obj.position.set(l.body.position.x, l.body.position.y, l.body.position.z); l.obj.quaternion.set(l.body.quaternion.x, l.body.quaternion.y, l.body.quaternion.z, l.body.quaternion.w); } }
}
/** Walk/run/jump controller for a player or NPC. Move with `setMove(dx, dz)` each frame (world-space direction, any length up to 1). */
export class CharacterController {
  body: CANNON.Body; grounded = false; speed = 6; jumpSpeed = 9; private want = new THREE.Vector3(); private coyote = 0; private jumpBuf = 0;
  constructor(private physics: Physics, public radius = 0.45, public height = 1.8, start = new THREE.Vector3(0, 2, 0)) {
    this.body = new CANNON.Body({ mass: 70, fixedRotation: true, linearDamping: 0.01, allowSleep: false, material: new CANNON.Material({ friction: 0, restitution: 0 }) }); this.body.addShape(new CANNON.Sphere(radius)); this.body.position.set(start.x, start.y + radius, start.z); physics.world.addBody(this.body);
  }
  /** Feet position. */
  get position(): THREE.Vector3 { return new THREE.Vector3(this.body.position.x, this.body.position.y - this.radius, this.body.position.z); }
  teleport(p: THREE.Vector3): void { this.body.position.set(p.x, p.y + this.radius, p.z); this.body.velocity.set(0, 0, 0); }
  setMove(dx: number, dz: number): void { this.want.set(dx, 0, dz); }
  jump(): void { this.jumpBuf = 0.12; }
  get velocity(): THREE.Vector3 { return v3(this.body.velocity); }
  /** Call every frame (inside game.onUpdate). */
  update(dt: number): void {
    const from = new THREE.Vector3(this.body.position.x, this.body.position.y, this.body.position.z), r = this.physics.raycast(from, from.clone().add(new THREE.Vector3(0, -(this.radius + 0.12), 0)));
    this.grounded = !!r && r.body !== this.body && this.body.velocity.y < 0.5; this.coyote = this.grounded ? 0.1 : this.coyote - dt; this.jumpBuf -= dt;
    const k = this.grounded ? 14 : 4; this.body.velocity.x += (this.want.x * this.speed - this.body.velocity.x) * Math.min(1, k * dt); this.body.velocity.z += (this.want.z * this.speed - this.body.velocity.z) * Math.min(1, k * dt);
    if (this.jumpBuf > 0 && this.coyote > 0) { this.body.velocity.y = this.jumpSpeed; this.coyote = 0; this.jumpBuf = 0; this.grounded = false; }
  }
}
