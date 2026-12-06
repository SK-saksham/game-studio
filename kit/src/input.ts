import { clamp } from './util';
const norm = (k: string): string => { const l = k.toLowerCase(); return l === ' ' ? 'space' : l; };
export interface TouchButton { label: string; key: string; }
/** Keyboard, mouse, gamepad and touch input in one place. Key names are lowercase: 'w','a','space','shift','control','enter','escape','arrowup','e','1'. */
export class Input {
  private down = new Set<string>(); private edge = new Set<string>();
  /** Mouse state. nx/ny are -1..1 across the canvas; dx/dy are movement this frame; left/right are held. */
  mouse = { x: 0, y: 0, nx: 0, ny: 0, dx: 0, dy: 0, left: false, right: false, leftPressed: false, rightPressed: false, wheel: 0 };
  locked = false; touch = false;
  private joy = { x: 0, y: 0, id: -1, ox: 0, oy: 0 }; private look = { id: -1, x: 0, y: 0, moved: 0 }; private lookAcc = { x: 0, y: 0 };
  private padAxis = { x: 0, y: 0 };
  constructor(private el: HTMLElement) {
    this.touch = matchMedia('(pointer:coarse)').matches;
    addEventListener('keydown', e => { const k = norm(e.key); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'space', 'tab'].includes(k)) e.preventDefault(); if (!this.down.has(k)) this.edge.add(k); this.down.add(k); });
    addEventListener('keyup', e => this.down.delete(norm(e.key)));
    addEventListener('blur', () => this.down.clear());
    el.addEventListener('mousedown', e => { if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; } if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; } });
    addEventListener('mouseup', e => { if (e.button === 0) this.mouse.left = false; if (e.button === 2) this.mouse.right = false; });
    addEventListener('mousemove', e => { const r = el.getBoundingClientRect(); this.mouse.x = e.clientX - r.left; this.mouse.y = e.clientY - r.top; this.mouse.nx = (this.mouse.x / r.width) * 2 - 1; this.mouse.ny = -((this.mouse.y / r.height) * 2 - 1); if (this.locked || this.mouse.left) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; this.lookAcc.x += e.movementX; this.lookAcc.y += e.movementY; } });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('wheel', e => { this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el; });
    el.addEventListener('touchstart', e => { for (const t of Array.from(e.changedTouches)) { if (t.clientX < innerWidth / 2 && this.joy.id < 0) { this.joy.id = t.identifier; this.joy.ox = t.clientX; this.joy.oy = t.clientY; } else if (this.look.id < 0) { this.look = { id: t.identifier, x: t.clientX, y: t.clientY, moved: 0 }; } } e.preventDefault(); }, { passive: false });
    el.addEventListener('touchmove', e => { for (const t of Array.from(e.changedTouches)) { if (t.identifier === this.joy.id) { this.joy.x = clamp((t.clientX - this.joy.ox) / 55, -1, 1); this.joy.y = clamp(-(t.clientY - this.joy.oy) / 55, -1, 1); } else if (t.identifier === this.look.id) { const dx = (t.clientX - this.look.x) * 1.6, dy = (t.clientY - this.look.y) * 1.6; this.lookAcc.x += dx; this.lookAcc.y += dy; this.mouse.dx += dx; this.mouse.dy += dy; this.look.moved += Math.abs(dx) + Math.abs(dy); this.look.x = t.clientX; this.look.y = t.clientY; } } e.preventDefault(); }, { passive: false });
    const end = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) { if (t.identifier === this.joy.id) { this.joy.id = -1; this.joy.x = this.joy.y = 0; } else if (t.identifier === this.look.id) { if (this.look.moved < 14) { this.mouse.leftPressed = true; } this.look.id = -1; } } };
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  }
  /** Is the key held? Accepts several names: isDown('w','arrowup'). */
  isDown(...keys: string[]): boolean { return keys.some(k => this.down.has(k)); }
  /** True only on the frame the key went down. */
  pressed(...keys: string[]): boolean { return keys.some(k => this.edge.has(k)); }
  /** Movement axis from WASD/arrows, gamepad left stick and the touch joystick. y = +1 means forward (W / up). */
  axis(): { x: number; y: number } {
    let x = (this.isDown('d', 'arrowright') ? 1 : 0) - (this.isDown('a', 'arrowleft') ? 1 : 0), y = (this.isDown('w', 'arrowup') ? 1 : 0) - (this.isDown('s', 'arrowdown') ? 1 : 0);
    x += this.joy.x + this.padAxis.x; y += this.joy.y + this.padAxis.y; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } return { x, y };
  }
  /** Camera-look delta since last call (pixels). Use for mouse look / touch look. */
  lookDelta(): { x: number; y: number } { const r = { ...this.lookAcc }; this.lookAcc.x = this.lookAcc.y = 0; return r; }
  /** Capture the mouse for first/third person look. Must be called from a click. */
  lockPointer(): void { if (!this.touch) { try { this.el.requestPointerLock(); } catch { /* sandbox may deny */ } } }
  /** Add on-screen buttons on touch devices. */
  touchButtons(defs: TouchButton[]): void {
    if (!this.touch) return; let box = document.getElementById('sk-touch'); if (!box) { box = document.createElement('div'); box.id = 'sk-touch'; box.style.cssText = 'position:fixed;right:10px;bottom:10px;display:flex;flex-wrap:wrap;gap:8px;max-width:220px;justify-content:flex-end;z-index:20'; document.body.appendChild(box); } box.innerHTML = '';
    for (const d of defs) { const b = document.createElement('button'); b.textContent = d.label; b.style.cssText = 'width:62px;height:62px;border-radius:50%;border:2px solid rgba(255,255,255,.6);background:rgba(255,255,255,.2);color:#fff;font:700 13px system-ui'; const on = (e: Event) => { e.preventDefault(); if (!this.down.has(d.key)) this.edge.add(d.key); this.down.add(d.key); }; const off = (e: Event) => { e.preventDefault(); this.down.delete(d.key); }; b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off); box.appendChild(b); }
  }
  /** Called by Game at the end of every frame. */
  endFrame(): void {
    this.edge.clear(); this.mouse.dx = this.mouse.dy = 0; this.mouse.wheel = 0; this.mouse.leftPressed = this.mouse.rightPressed = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : []; const p = pads && pads[0]; if (p) { const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v); this.padAxis.x = dz(p.axes[0] || 0); this.padAxis.y = -dz(p.axes[1] || 0); const lx = dz(p.axes[2] || 0), ly = dz(p.axes[3] || 0); this.lookAcc.x += lx * 14; this.lookAcc.y += ly * 14; if (p.buttons[0]?.pressed) { if (!this.down.has('space')) this.edge.add('space'); this.down.add('space'); } else if (this.padAxis.x === 0) this.down.delete('space'); if (p.buttons[7]?.pressed) this.mouse.left = true; }
  }
}
