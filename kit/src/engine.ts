import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Input } from './input';
import { AudioFX } from './audio';
import { Hud } from './hud';
import { updateTweens, clamp } from './util';
import type { Physics } from './physics';

declare global { interface Window { GameStudio?: { score(n: number): void; event(n: string, d?: unknown): void }; __studio?: { frames: number; state: string; score: number } } }
export type GameState = 'menu' | 'playing' | 'paused' | 'over' | 'won';
export interface GameOptions {
  title: string; tagline?: string; help?: string;
  /** '3d' perspective camera (default) or '2d' orthographic camera looking down -Z with +Y up. */
  mode?: '3d' | '2d'; /** For 2d: how many world units tall the screen is. */ viewHeight?: number;
  background?: number | string; fog?: { color: number; near: number; far: number } | null;
  /** Bloom glow strength 0..2 (default 0.35). Use 0 to disable. */ bloom?: number; shadows?: boolean; fov?: number; far?: number;
  /** Tone mapping exposure (default 1). */ exposure?: number;
  /** Capture the mouse for look controls (default true). Set false for click/drag games (tower defense, strategy, puzzle) so the cursor stays visible. */ pointerLock?: boolean;
}
/** The game container: renderer with HDR tone mapping, soft shadows and bloom, game loop, state machine, input, audio and HUD. Create exactly one. */
const GRADE = { uniforms: { tDiffuse: { value: null }, vignette: { value: 0.32 }, saturation: { value: 1.12 }, contrast: { value: 1.06 }, warmth: { value: 0.03 }, grain: { value: 0.025 }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'uniform sampler2D tDiffuse;uniform float vignette,saturation,contrast,warmth,grain,time;varying vec2 vUv;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453);}void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,saturation);c=(c-.5)*contrast+.5;c+=vec3(warmth,0.,-warmth)*(1.-l);vec2 d=vUv-.5;float v=smoothstep(.85,.25,length(d*vec2(1.,.9)));c*=mix(1.-vignette,1.,v);c+=(h(vUv*vec2(1920.,1080.))-.5)*grain;gl_FragColor=vec4(max(c,0.),1.);}' };
export class Game {
  scene = new THREE.Scene(); camera: THREE.PerspectiveCamera | THREE.OrthographicCamera; renderer: THREE.WebGLRenderer; composer: EffectComposer; bloomPass: UnrealBloomPass; /** Colour grading + vignette (uniforms: vignette, saturation, contrast, grain, warmth). */ grade: ShaderPass;
  input: Input; audio = new AudioFX(); hud = new Hud(); physics?: Physics;
  state: GameState = 'menu'; score = 0; best = 0; time = 0; opts: GameOptions;
  private updaters: ((dt: number, t: number) => void)[] = []; private lateUpdaters: ((dt: number) => void)[] = []; private startFns: (() => void)[] = []; private shakeAmt = 0; private shakeT = 0; private overlay: HTMLDivElement; private last = performance.now(); private frames = 0; private lastReport = 0; private viewH: number;
  constructor(opts: GameOptions) {
    this.opts = opts; this.viewH = opts.viewHeight ?? 20;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.setSize(innerWidth, innerHeight); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = opts.exposure ?? 1; r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = opts.shadows !== false; r.shadowMap.type = THREE.PCFSoftShadowMap; document.body.style.cssText = 'margin:0;overflow:hidden;background:#000'; document.body.appendChild(r.domElement); r.domElement.style.cssText = 'display:block;touch-action:none;outline:none';
    const asp = innerWidth / innerHeight;
    this.camera = (opts.mode === '2d') ? new THREE.OrthographicCamera(-this.viewH * asp / 2, this.viewH * asp / 2, this.viewH / 2, -this.viewH / 2, -100, 100) : new THREE.PerspectiveCamera(opts.fov ?? 70, asp, 0.1, opts.far ?? 1500);
    if (opts.mode === '2d') this.camera.position.z = 10; this.scene.add(this.camera);
    if (opts.background !== undefined) this.scene.background = new THREE.Color(opts.background as any); if (opts.fog) this.scene.fog = new THREE.Fog(opts.fog.color, opts.fog.near, opts.fog.far);
    const rt = new THREE.WebGLRenderTarget(innerWidth * r.getPixelRatio(), innerHeight * r.getPixelRatio(), { type: THREE.HalfFloatType, samples: opts.mode === '2d' ? 0 : 4 }); this.composer = new EffectComposer(r, rt); this.composer.addPass(new RenderPass(this.scene, this.camera)); this.bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), opts.bloom ?? 0.3, 0.5, 1.15); this.bloomPass.enabled = (opts.bloom ?? 0.3) > 0; this.composer.addPass(this.bloomPass); this.composer.addPass(new OutputPass()); this.grade = new ShaderPass(GRADE); this.composer.addPass(this.grade);
    this.input = new Input(r.domElement); addEventListener('resize', () => this.resize());
    try { this.best = +(localStorage.getItem('best_' + opts.title) || 0); } catch { /* storage blocked in sandbox */ }
    const st = document.createElement('style'); st.textContent = '@keyframes skp{50%{box-shadow:0 0 0 8px rgba(255,200,90,0),0 8px 26px rgba(255,170,40,.55)}}@keyframes ski{from{opacity:0;transform:translateY(14px) scale(.98)}}.sk-card{max-width:640px;padding:28px 38px 30px;border-radius:24px;background:linear-gradient(180deg,rgba(40,34,70,.78),rgba(14,12,32,.82));border:1px solid rgba(255,214,140,.35);box-shadow:0 20px 70px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.15);backdrop-filter:blur(14px);animation:ski .5s ease-out}.sk-card h1{margin:0 0 8px;font:800 clamp(30px,5.4vw,56px)/1.05 Georgia,"Trebuchet MS",serif;letter-spacing:.5px;background:linear-gradient(180deg,#fff 20%,#ffd98a 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 3px 8px rgba(0,0,0,.5))}.sk-play{margin-top:18px;border:0;border-radius:16px;padding:14px 46px;font:800 19px system-ui,sans-serif;letter-spacing:1px;text-transform:uppercase;cursor:pointer;color:#3a2200;background:linear-gradient(180deg,#ffe58f,#f2a93b 70%,#d98a1f);box-shadow:0 8px 22px rgba(255,170,40,.4),inset 0 2px 0 rgba(255,255,255,.6),inset 0 -3px 0 rgba(150,80,0,.35);animation:skp 1.8s infinite;transition:transform .12s}.sk-play:hover{transform:translateY(-2px) scale(1.03)}.sk-play:active{transform:translateY(1px) scale(.98)}';
    document.head.appendChild(st);
    this.overlay = document.createElement('div'); this.overlay.style.cssText = 'position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 40%,rgba(30,26,64,.55),rgba(4,5,14,.88));color:#fff;text-align:center;padding:20px;z-index:30;font-family:system-ui,sans-serif'; document.body.appendChild(this.overlay);
    r.domElement.addEventListener('mousedown', () => { if (this.state === 'playing') this.lock(); });
    document.addEventListener('pointerlockchange', () => { if (this.opts.pointerLock !== false && !this.input.locked && this.state === 'playing' && !this.input.touch) this.pause(); });
    addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && (this.state === 'menu' || this.state === 'over' || this.state === 'won')) this.start(); else if (e.key === 'Enter' && this.state === 'paused') this.resume(); else if (e.key.toLowerCase() === 'p' && this.state === 'playing') this.pause(); });
    this.showMenu(); window.__studio = { frames: 0, state: this.state, score: 0 };
  }
  /** Register per-frame game logic. Only runs while state is 'playing'. */
  onUpdate(fn: (dt: number, t: number) => void): void { this.updaters.push(fn); }
  /** Runs every frame in every state (camera follow, ambient animation). */
  onAlways(fn: (dt: number) => void): void { this.lateUpdaters.push(fn); }
  /** Called each time a new run starts (and on restart). Reset your world here. */
  onStart(fn: () => void): void { this.startFns.push(fn); }
  private resize(): void { const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h); this.composer.setSize(w, h); this.composer.setPixelRatio(this.renderer.getPixelRatio()); const a = w / h; if (this.camera instanceof THREE.PerspectiveCamera) this.camera.aspect = a; else { this.camera.left = -this.viewH * a / 2; this.camera.right = this.viewH * a / 2; this.camera.top = this.viewH / 2; this.camera.bottom = -this.viewH / 2; } this.camera.updateProjectionMatrix(); }
  private showMenu(title?: string, body?: string, button = 'Play'): void { this.overlay.style.display = 'flex'; this.overlay.innerHTML = `<div class="sk-card"><h1>${title ?? this.opts.title}</h1><div style="line-height:1.6;color:#e6e9ff;font-size:15px">${body ?? `<p>${this.opts.tagline ?? ''}</p>${this.opts.help ?? ''}<p>Best: <b style="color:#ffd166">${this.best}</b></p>`}</div><button id="sk-play" class="sk-play">${button}</button></div>`; (this.overlay.querySelector('#sk-play') as HTMLElement).onclick = () => (this.state === 'paused' ? this.resume() : this.start()); }
  /** Begin or restart a run: resets score and calls every onStart handler. */
  start(): void { this.score = 0; this.time = 0; this.state = 'playing'; this.overlay.style.display = 'none'; this.audio.sfx('click'); this.lock(); for (const f of this.startFns) f(); window.GameStudio?.event('game_start'); }
  pause(): void { if (this.state !== 'playing') return; this.state = 'paused'; this.showMenu('Paused', (this.opts.help ?? '') + '<p>Press Enter to resume</p>', 'Resume'); }
  resume(): void { if (this.state !== 'paused') return; this.state = 'playing'; this.overlay.style.display = 'none'; this.lock(); }
  private lock(): void { if (this.opts.pointerLock !== false) this.input.lockPointer(); }
  addScore(n: number): void { this.score += n; }
  private finish(won: boolean, msg?: string): void { if (this.state !== 'playing') return; this.state = won ? 'won' : 'over'; try { document.exitPointerLock(); } catch { /* ignore */ } if (this.score > this.best) { this.best = this.score; try { localStorage.setItem('best_' + this.opts.title, String(this.best)); } catch { /* ignore */ } } window.GameStudio?.score(this.score); window.GameStudio?.event(won ? 'win' : 'game_over', { score: this.score }); this.audio.sfx(won ? 'win' : 'lose'); this.showMenu(won ? 'You win!' : 'Game over', `<p>${msg ?? ''}</p><p>Score <b style="color:#ffd166">${this.score}</b> &nbsp; Best <b>${this.best}</b></p>`, 'Play again'); }
  gameOver(msg?: string): void { this.finish(false, msg); }
  win(msg?: string): void { this.finish(true, msg); }
  /** Camera shake. amount ~0.1 (small) to 1 (huge), duration in seconds. */
  shake(amount = 0.3, dur = 0.3): void { this.shakeAmt = Math.max(this.shakeAmt, amount); this.shakeT = Math.max(this.shakeT, dur); }
  /** Start rendering. Call once after setting up your scene and handlers. */
  run(): void { this.last = performance.now(); const loop = (now: number) => { const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.frame(dt); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  private slow = 0; private pr = 0;
  /** Adaptive quality: if the device cannot hold ~25 fps, step the render resolution down (and turn off bloom as a last resort). */
  private adapt(rawDt: number): void {
    if (!this.pr) this.pr = this.renderer.getPixelRatio(); this.slow = rawDt > 0.045 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 24 && this.pr > 0.55) { this.pr = Math.max(0.5, this.pr * 0.75); this.renderer.setPixelRatio(this.pr); this.composer.setPixelRatio(this.pr); this.resize(); this.slow = 0; if (this.pr <= 0.6) this.bloomPass.enabled = false; }
  }
  private frame(dt: number): void {
    if (this.frames > 20 && this.frames % 1 === 0) this.adapt(dt);
    if (this.state === 'playing') { this.time += dt; if (this.physics) this.physics.step(dt); for (const f of this.updaters) f(dt, this.time); }
    for (const f of this.lateUpdaters) f(dt); updateTweens(dt); this.hud.updateFloats(this.camera, dt);
    if (this.shakeT > 0) { this.shakeT -= dt; const a = this.shakeAmt * clamp(this.shakeT * 3, 0, 1) * 0.3; this.camera.position.x += (Math.random() - 0.5) * a; this.camera.position.y += (Math.random() - 0.5) * a; if (this.shakeT <= 0) this.shakeAmt = 0; }
    this.grade.uniforms.time.value = (this.frames % 600) * 0.017; this.composer.render(); this.input.endFrame(); this.frames++; window.__studio = { frames: this.frames, state: this.state, score: this.score };
    if (this.state === 'playing' && this.time - this.lastReport > 15) { this.lastReport = this.time; window.GameStudio?.score(this.score); }
  }
}
