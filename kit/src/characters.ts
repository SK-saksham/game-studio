import * as THREE from 'three';
export type Anim = 'idle' | 'walk' | 'run' | 'jump' | 'attack' | 'hit' | 'die';
export interface CharOpts { kind?: 'human' | 'robot' | 'monster' | 'animal' | 'knight'; skin?: THREE.ColorRepresentation; shirt?: THREE.ColorRepresentation; pants?: THREE.ColorRepresentation; scale?: number; }
/** Procedural rigged character with built-in animation. Use `play(anim)`, `update(dt, speed)`. Group origin is at the feet; faces +Z. */
export class Character {
  root = new THREE.Group(); private parts: Record<string, THREE.Object3D> = {}; anim: Anim = 'idle'; private t = 0; private actionT = 0; dead = false; private flash = 0; private mats: THREE.MeshStandardMaterial[] = []; height = 1.8;
  constructor(public o: CharOpts = {}) {
    const k = o.kind ?? 'human', s = o.scale ?? 1, skin = o.skin ?? (k === 'robot' ? 0xb8c4d0 : k === 'monster' ? 0x6a8f3c : k === 'animal' ? 0x9a6b3d : 0xe0b48f), shirt = o.shirt ?? (k === 'knight' ? 0x9aa5b1 : k === 'monster' ? 0x4d6b2a : 0x3a6fd8), pants = o.pants ?? (k === 'robot' ? 0x6c7683 : 0x2c3547);
    const M = (c: THREE.ColorRepresentation, m = 0, r = 0.7): THREE.MeshStandardMaterial => { const x = new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r }); this.mats.push(x); return x; };
    const metal = k === 'robot' || k === 'knight' ? 0.8 : 0, box = (w: number, h: number, d: number, m: THREE.Material, y = 0): THREE.Mesh => { const x = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); x.position.y = y; x.castShadow = true; return x; };
    const limb = (name: string, w: number, h: number, mat: THREE.Material, px: number, py: number, pz = 0): THREE.Group => { const g = new THREE.Group(); g.position.set(px, py, pz); const m = box(w, h, w, mat, -h / 2); g.add(m); this.root.add(g); this.parts[name] = g; return g; };
    if (k === 'animal') { this.height = 0.9; const body = box(0.5, 0.45, 1.0, M(skin), 0.65); this.root.add(body); this.parts.torso = body; const head = new THREE.Group(); head.position.set(0, 0.85, 0.6); head.add(box(0.36, 0.34, 0.4, M(skin))); const snout = box(0.2, 0.16, 0.22, M(0x3a2a1c), -0.04); snout.position.z = 0.28; head.add(snout); for (const sx of [-1, 1]) { const e = box(0.05, 0.05, 0.05, M(0x111111)); e.position.set(sx * 0.1, 0.07, 0.2); head.add(e); } this.root.add(head); this.parts.head = head; limb('legL', 0.12, 0.5, M(skin), -0.18, 0.5, 0.35); limb('legR', 0.12, 0.5, M(skin), 0.18, 0.5, 0.35); limb('armL', 0.12, 0.5, M(skin), -0.18, 0.5, -0.35); limb('armR', 0.12, 0.5, M(skin), 0.18, 0.5, -0.35); const tail = box(0.08, 0.08, 0.4, M(skin)); tail.position.set(0, 0.8, -0.65); this.root.add(tail); this.parts.tail = tail; }
    else {
      const legH = 0.85, torsoH = 0.7, mShirt = M(shirt, metal), mSkin = M(skin, k === 'robot' ? 0.8 : 0, k === 'robot' ? 0.3 : 0.7), mPants = M(pants, metal);
      limb('legL', 0.26, legH, mPants, -0.17, legH); limb('legR', 0.26, legH, mPants, 0.17, legH); const torso = box(0.7, torsoH, 0.38, mShirt, legH + torsoH / 2); this.root.add(torso); this.parts.torso = torso;
      const arm = (n: string, sx: number): THREE.Group => limb(n, 0.22, 0.7, k === 'monster' ? mSkin : mShirt, sx * 0.47, legH + torsoH - 0.05); arm('armL', -1); arm('armR', 1);
      const head = new THREE.Group(); head.position.y = legH + torsoH + 0.02; const hm = box(0.42, 0.42, 0.42, mSkin, 0.22); head.add(hm); for (const sx of [-1, 1]) { const e = box(0.07, 0.07, 0.03, M(k === 'robot' ? 0x00e5ff : k === 'monster' ? 0xff3322 : 0x111111, 0, 0.3), 0.26); e.position.x = sx * 0.1; e.position.z = 0.22; if (k === 'robot' || k === 'monster') (e.material as THREE.MeshStandardMaterial).emissive.set(k === 'robot' ? 0x00e5ff : 0xff3322); head.add(e); }
      if (k === 'human') { const hair = box(0.46, 0.12, 0.46, M(0x3a2a1c), 0.45); head.add(hair); } if (k === 'knight') { const helm = box(0.5, 0.5, 0.5, M(0x9aa5b1, 0.9, 0.3), 0.23); head.add(helm); const plume = box(0.06, 0.2, 0.3, M(0xcc2222), 0.58); head.add(plume); } if (k === 'monster') { for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.25, 6), M(0xe8e0c8)); h.position.set(sx * 0.17, 0.5, 0); head.add(h); } }
      if (k === 'robot') { const ant = box(0.03, 0.25, 0.03, M(0x444444, 0.8), 0.55); head.add(ant); const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05), new THREE.MeshBasicMaterial({ color: 0xff3355 })); tip.position.y = 0.7; head.add(tip); }
      this.root.add(head); this.parts.head = head; this.height = legH + torsoH + 0.5; if (k === 'monster') this.root.scale.setScalar(1.3);
    }
    this.root.scale.multiplyScalar(s); this.root.traverse(o2 => { o2.castShadow = true; });
  }
  /** Held item attached to the right hand (sword, tool, gun mesh…). */
  hold(obj: THREE.Object3D): void { const a = this.parts.armR; if (!a) return; obj.position.set(0, -0.65, 0.1); a.add(obj); }
  play(a: Anim): void { if (this.dead || a === this.anim) return; this.anim = a; this.t = 0; if (a === 'attack' || a === 'hit' || a === 'jump') this.actionT = a === 'attack' ? 0.35 : a === 'hit' ? 0.25 : 0.6; if (a === 'hit') this.flash = 0.2; if (a === 'die') this.dead = true; }
  /** Flash red when damaged. */
  hurt(): void { this.flash = 0.2; if (!this.dead) this.play('hit'); }
  /** Call each frame. `speed` (m/s) selects idle/walk/run automatically unless an action is playing. */
  update(dt: number, speed = 0): void {
    this.t += dt; const P = this.parts; if (this.actionT > 0) { this.actionT -= dt; if (this.actionT <= 0 && !this.dead) this.anim = 'idle'; } else if (!this.dead) this.anim = speed > 4.2 ? 'run' : speed > 0.4 ? 'walk' : 'idle';
    const set = (n: string, rx = 0, rz = 0): void => { if (P[n]) { P[n].rotation.x = rx; P[n].rotation.z = rz; } }, t = this.t; let bob = 0, lean = 0;
    switch (this.anim) {
      case 'idle': set('armL', Math.sin(t * 1.6) * 0.04, 0.05); set('armR', -Math.sin(t * 1.6) * 0.04, -0.05); set('legL'); set('legR'); bob = Math.sin(t * 1.6) * 0.01; break;
      case 'walk': case 'run': { const f = this.anim === 'run' ? 11 : 7, a = this.anim === 'run' ? 0.95 : 0.55, s = Math.sin(t * f); set('legL', s * a); set('legR', -s * a); set('armL', -s * a * 0.9); set('armR', s * a * 0.9); if (P.tail) P.tail.rotation.y = s * 0.4; bob = Math.abs(Math.cos(t * f)) * (this.anim === 'run' ? 0.07 : 0.035); lean = this.anim === 'run' ? 0.18 : 0.05; break; }
      case 'jump': set('legL', -0.5); set('legR', 0.3); set('armL', -2.4); set('armR', -2.4); bob = 0.1; break;
      case 'attack': { const p = 1 - Math.max(0, this.actionT) / 0.35, sw = Math.sin(p * Math.PI); set('armR', -2.4 * sw + 0.3, 0); set('armL', 0.4); lean = 0.25 * sw; if (P.head && this.o.kind === 'animal') P.head.rotation.x = sw * 0.5; break; }
      case 'hit': set('armL', -0.8, 0.5); set('armR', -0.8, -0.5); lean = -0.3; break;
      case 'die': { const p = Math.min(1, t / 0.8); this.root.rotation.x = -p * Math.PI / 2; this.root.position.y = Math.max(0, 0.1 * p); break; }
    }
    if (this.anim !== 'die') { if (P.torso) P.torso.rotation.x = lean; this.root.children.forEach(c => { if (c !== P.legL && c !== P.legR) c.position.y += 0; }); if (P.head) P.head.position.y += (bob - ((P.head.userData.bob as number) ?? 0)); if (P.head) P.head.userData.bob = bob; }
    if (this.flash > 0) { this.flash -= dt; for (const m of this.mats) m.emissive.setRGB(Math.max(0, this.flash * 4), 0, 0); } else if (this.mats[0] && this.mats[0].emissive.r > 0 && this.o.kind !== 'robot') for (const m of this.mats) if (m.emissiveIntensity >= 0 && m.emissive.r > 0 && m.emissive.g === 0) m.emissive.setRGB(0, 0, 0);
  }
}
/** Convenience factory. */
export const makeCharacter = (o?: CharOpts): Character => new Character(o);
