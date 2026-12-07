import * as THREE from 'three';
type Corner = 'tl' | 'tr' | 'bl' | 'br' | 'top' | 'bottom' | 'center';
const POS: Record<Corner, string> = { tl: 'left:14px;top:12px', tr: 'right:14px;top:12px;text-align:right', bl: 'left:14px;bottom:12px', br: 'right:14px;bottom:12px;text-align:right', top: 'left:50%;top:12px;transform:translateX(-50%);text-align:center', bottom: 'left:50%;bottom:16px;transform:translateX(-50%);text-align:center', center: 'left:50%;top:50%;transform:translate(-50%,-50%);text-align:center' };
/** Heads-up display built from DOM elements. Create items once, then set values every frame. */
export class Hud {
  root: HTMLDivElement; private items = new Map<string, HTMLElement>(); private floats: { el: HTMLElement; pos: THREE.Vector3; t: number; life: number; rise: number }[] = [];
  constructor() { this.root = document.createElement('div'); this.root.style.cssText = 'position:fixed;inset:0;pointer-events:none;font:600 16px/1.5 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.7);z-index:10;letter-spacing:.2px;overflow:hidden'; document.body.appendChild(this.root); const st = document.createElement('style'); st.textContent = '.sk-hud:empty{display:none}'; document.head.appendChild(st); }
  /** Create (or fetch) a text label at a screen position, then update it with hud.set(id, 'Score 10'). Supports HTML. */
  text(id: string, corner: Corner = 'tl', style = ''): HTMLElement { let e = this.items.get(id); if (!e) { e = document.createElement('div'); e.className = 'sk-hud'; e.style.cssText = 'position:absolute;' + POS[corner] + (corner === 'center' ? '' : ';padding:5px 13px;border-radius:12px;background:linear-gradient(180deg,rgba(40,34,70,.55),rgba(14,12,32,.55));border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);box-shadow:0 4px 14px rgba(0,0,0,.3)') + ';' + style; this.root.appendChild(e); this.items.set(id, e); } return e; }
  set(id: string, html: string | number): void { const e = this.items.get(id); if (e) { const s = String(html); if (e.innerHTML !== s) e.innerHTML = s; } }
  show(id: string, on: boolean): void { const e = this.items.get(id); if (e) e.style.display = on ? '' : 'none'; }
  /** Progress bar (health, stamina...). Returns an updater: bar(0.7). */
  bar(id: string, corner: Corner, label: string, color: string, width = 170): (ratio: number) => void {
    const e = this.text(id, corner); e.innerHTML = `<span style="display:inline-block;min-width:54px">${label}</span><span style="display:inline-block;width:${width}px;height:13px;background:rgba(0,0,0,.6);border-radius:8px;overflow:hidden;vertical-align:middle;border:1px solid rgba(255,255,255,.3);box-shadow:inset 0 2px 4px rgba(0,0,0,.5)"><i style="display:block;height:100%;width:100%;background:linear-gradient(180deg,rgba(255,255,255,.45),transparent 55%),${color};transition:width .12s"></i></span>`;
    const fill = e.querySelector('i') as HTMLElement; return (r: number) => { fill.style.width = Math.max(0, Math.min(1, r)) * 100 + '%'; };
  }
  /** Small message that fades out. */
  toast(msg: string, ms = 2200): void { const e = this.text('__toast', 'top', 'top:16%;background:linear-gradient(180deg,rgba(60,48,100,.9),rgba(24,18,48,.92));border:1px solid rgba(255,214,140,.5);box-shadow:0 8px 24px rgba(0,0,0,.45);padding:8px 22px;border-radius:99px;font-weight:700;transition:opacity .3s'); e.textContent = msg; e.style.opacity = '1'; clearTimeout((e as any)._t); (e as any)._t = setTimeout(() => (e.style.opacity = '0'), ms); }
  crosshair(on = true): void { const e = this.text('__cross', 'center', 'width:18px;height:18px;opacity:.9'); e.innerHTML = on ? '<div style="position:absolute;left:8px;top:0;width:2px;height:18px;background:#fff;mix-blend-mode:difference"></div><div style="position:absolute;top:8px;left:0;height:2px;width:18px;background:#fff;mix-blend-mode:difference"></div>' : ''; }
  /** Floating text that rises from a 3D position (damage numbers, pickups). Call hud.updateFloats(camera, dt) via Game (done automatically). */
  floatText(pos: THREE.Vector3, text: string, color = '#fff', life = 1): void { const el = document.createElement('div'); el.textContent = text; el.style.cssText = `position:absolute;font:800 22px system-ui;color:${color};-webkit-text-stroke:3px rgba(0,0,0,.65);paint-order:stroke fill;text-shadow:0 3px 6px rgba(0,0,0,.6);white-space:nowrap`; this.root.appendChild(el); this.floats.push({ el, pos: pos.clone(), t: 0, life, rise: 1.2 }); }
  updateFloats(cam: THREE.Camera, dt: number): void {
    for (let i = this.floats.length - 1; i >= 0; i--) { const f = this.floats[i]; f.t += dt; const p = f.pos.clone(); p.y += f.t * f.rise; p.project(cam); if (p.z > 1 || f.t > f.life) { f.el.remove(); this.floats.splice(i, 1); continue; } f.el.style.left = (p.x * 0.5 + 0.5) * innerWidth + 'px'; f.el.style.top = (-p.y * 0.5 + 0.5) * innerHeight + 'px'; f.el.style.transform = 'translate(-50%,-50%)'; f.el.style.opacity = String(1 - f.t / f.life); }
  }
  /** Circular canvas minimap. Draw with the callback each frame: draw(ctx, size). */
  minimap(size = 160): (draw: (ctx: CanvasRenderingContext2D, size: number) => void) => void {
    const c = document.createElement('canvas'); c.width = c.height = size; c.style.cssText = 'position:absolute;left:14px;bottom:14px;border-radius:50%;border:3px solid rgba(255,214,140,.7);box-shadow:0 6px 20px rgba(0,0,0,.5);background:#1b2230'; this.root.appendChild(c); const ctx = c.getContext('2d')!;
    return draw => { ctx.clearRect(0, 0, size, size); draw(ctx, size); };
  }
  /** Row of inventory slots. Returns an updater: slots([{label:'Sword',count:1}], selectedIndex). */
  hotbar(): (slots: { label: string; count?: number; color?: string }[], selected: number) => void {
    const e = this.text('__hotbar', 'bottom', 'display:flex;gap:6px'); return (slots, sel) => { e.innerHTML = slots.map((s, i) => `<div style="width:54px;height:54px;border:3px solid ${i === sel ? '#fff' : 'rgba(255,255,255,.3)'};border-radius:8px;background:${s.color ?? 'rgba(0,0,0,.5)'};font-size:11px;position:relative;display:flex;align-items:center;justify-content:center;text-align:center">${s.label}${s.count !== undefined ? `<b style="position:absolute;right:4px;bottom:1px">${s.count}</b>` : ''}</div>`).join(''); };
  }
  /** Full-screen red flash for damage. */
  damageFlash(): void { const e = this.text('__flash', 'center', 'width:100vw;height:100vh;background:#f00;opacity:.4;transition:opacity .5s;left:0;top:0;transform:none'); e.style.transition = 'none'; e.style.opacity = '.4'; requestAnimationFrame(() => { e.style.transition = 'opacity .5s'; e.style.opacity = '0'; }); }
}
