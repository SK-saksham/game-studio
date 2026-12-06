/* Shared 3D runtime. Globals available: THREE, D (design). Engines define: init(), update(dt), onResizeExtra?(), TITLE_HELP */
const P = D.palette, W3 = { w: innerWidth, h: innerHeight };
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 900);
scene.add(camera);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); const c = document.getElementById('mm'); });
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const TOUCH = matchMedia('(pointer:coarse)').matches;
/* ---- input ---- */
const keys = {}, pressedK = {}, mouse = { l: 0, r: 0, pl: 0, pr: 0, dx: 0, dy: 0, wheel: 0 };
let locked = false, dragging = false, joy = { x: 0, y: 0 }, lookTouch = null, joyTouch = null;
addEventListener('keydown', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Tab'].includes(e.key)) e.preventDefault(); if (!keys[k]) pressedK[k] = 1; keys[k] = 1; });
addEventListener('keyup', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; keys[k] = 0; });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === renderer.domElement; if (!locked && state === 'play' && !TOUCH) pause(); });
renderer.domElement.addEventListener('mousedown', e => { if (state !== 'play') return; if (!locked && !TOUCH) { try { renderer.domElement.requestPointerLock(); } catch (er) { } } dragging = true; if (e.button === 0) { mouse.l = 1; mouse.pl = 1; } if (e.button === 2) { mouse.r = 1; mouse.pr = 1; } });
addEventListener('mouseup', e => { dragging = false; if (e.button === 0) mouse.l = 0; if (e.button === 2) mouse.r = 0; });
addEventListener('mousemove', e => { if (state !== 'play' || TOUCH) return; if (locked || dragging) { mouse.dx += e.movementX || 0; mouse.dy += e.movementY || 0; } });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
/* touch: left half joystick, right half look; buttons injected by engines via touchButtons() */
renderer.domElement.addEventListener('touchstart', e => { if (state !== 'play') return; for (const t of e.changedTouches) { if (t.clientX < innerWidth / 2 && joyTouch == null) joyTouch = { id: t.identifier, x: t.clientX, y: t.clientY }; else if (lookTouch == null) lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY, t0: performance.now(), moved: 0 }; } e.preventDefault(); }, { passive: false });
renderer.domElement.addEventListener('touchmove', e => { for (const t of e.changedTouches) { if (joyTouch && t.identifier === joyTouch.id) { joy.x = clamp((t.clientX - joyTouch.x) / 50, -1, 1); joy.y = clamp((t.clientY - joyTouch.y) / 50, -1, 1); } else if (lookTouch && t.identifier === lookTouch.id) { mouse.dx += (t.clientX - lookTouch.x) * 1.6; mouse.dy += (t.clientY - lookTouch.y) * 1.6; lookTouch.moved += Math.abs(t.clientX - lookTouch.x) + Math.abs(t.clientY - lookTouch.y); lookTouch.x = t.clientX; lookTouch.y = t.clientY; } } e.preventDefault(); }, { passive: false });
const tEnd = e => { for (const t of e.changedTouches) { if (joyTouch && t.identifier === joyTouch.id) { joyTouch = null; joy.x = joy.y = 0; } else if (lookTouch && t.identifier === lookTouch.id) { if (lookTouch.moved < 12) { mouse.pl = 1; } lookTouch = null; } } };
renderer.domElement.addEventListener('touchend', tEnd); renderer.domElement.addEventListener('touchcancel', tEnd);
function moveVec() { let x = (keys.d || keys.ArrowRight ? 1 : 0) - (keys.a || keys.ArrowLeft ? 1 : 0), y = (keys.s || keys.ArrowDown ? 1 : 0) - (keys.w || keys.ArrowUp ? 1 : 0); x += joy.x; y += joy.y; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } return { x, y }; }
const hitK = k => { const v = pressedK[k]; return !!v; };
function touchButtons(defs) { if (!TOUCH) return; const box = document.getElementById('tb'); box.innerHTML = ''; defs.forEach(([label, key]) => { const b = document.createElement('button'); b.textContent = label; const on = e => { e.preventDefault(); if (!keys[key]) pressedK[key] = 1; keys[key] = 1; }; const off = e => { e.preventDefault(); keys[key] = 0; }; b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off); box.appendChild(b); }); }
/* ---- sound ---- */
let AC; function tone(f, d = .1, type = 'sine', v = .08, slide = 0) { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = f; if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(25, f + slide), AC.currentTime + d); g.gain.value = v; g.gain.exponentialRampToValueAtTime(.0001, AC.currentTime + d); o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + d); } catch (e) { } }
function noise(d = .15, v = .1) { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); const n = AC.sampleRate * d, b = AC.createBuffer(1, n, AC.sampleRate), a = b.getChannelData(0); for (let i = 0; i < n; i++)a[i] = (Math.random() * 2 - 1) * (1 - i / n); const s = AC.createBufferSource(), g = AC.createGain(); g.gain.value = v; s.buffer = b; s.connect(g); g.connect(AC.destination); s.start(); } catch (e) { } }
const SFX = { pick: () => tone(660, .08, 'triangle'), hit: () => noise(.12, .12), hurt: () => tone(150, .25, 'sawtooth', .1, -80), win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, .18, 'triangle'), i * 120)), over: () => tone(220, .7, 'sawtooth', .1, -150), place: () => tone(300, .07, 'square', .05), splash: () => noise(.25, .08), click: () => tone(900, .04, 'square', .03) };
/* ---- value noise ---- */
function hash2(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y, s = 0) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); return lerp(lerp(hash2(xi, yi, s), hash2(xi + 1, yi, s), u), lerp(hash2(xi, yi + 1, s), hash2(xi + 1, yi + 1, s), u), v); }
function fbm(x, y, s = 0, o = 4) { let a = .5, f = 1, t = 0, n = 0; for (let i = 0; i < o; i++) { t += a * vnoise(x * f, y * f, s + i * 17); n += a; a *= .5; f *= 2; } return t / n; }
/* ---- game flow / UI ---- */
const GS = (typeof window.GameStudio !== 'undefined') ? window.GameStudio : { score() { }, event() { } };
let state = 'title', score = 0, hi = 0; try { hi = +(localStorage.getItem('hi3_' + D.title) || 0); } catch (e) { }
const $ = id => document.getElementById(id);
function setHud(html) { $('hud').innerHTML = html; }
function toast(msg, ms = 2200) { const t = $('toast'); t.textContent = msg; t.style.opacity = 1; clearTimeout(toast.t); toast.t = setTimeout(() => t.style.opacity = 0, ms); }
function showOverlay(title, lines, btn) { $('ov').style.display = 'flex'; $('ovt').textContent = title; $('ovb').innerHTML = lines; $('ovbtn').textContent = btn; }
function startGame() { score = 0; $('ov').style.display = 'none'; state = 'play'; if (!TOUCH) { try { renderer.domElement.requestPointerLock(); } catch (e) { } } init(); GS.event('game_start'); }
function pause() { if (state !== 'play') return; state = 'pause'; showOverlay('Paused', HELP, 'Resume'); }
function resume() { $('ov').style.display = 'none'; state = 'play'; if (!TOUCH) { try { renderer.domElement.requestPointerLock(); } catch (e) { } } }
function endGame(win, msg) { if (state === 'over') return; state = 'over'; try { document.exitPointerLock(); } catch (e) { } if (score > hi) { hi = score; try { localStorage.setItem('hi3_' + D.title, score); } catch (e) { } } GS.score(score); GS.event(win ? 'win' : 'game_over', { score }); (win ? SFX.win : SFX.over)(); showOverlay(win ? 'You did it!' : 'Game over', (msg || '') + '<p>Score <b>' + score + '</b> &nbsp; Best <b>' + hi + '</b></p>', 'Play again'); }
$('ovbtn').onclick = () => { SFX.click(); if (state === 'pause') resume(); else startGame(); };
addEventListener('keydown', e => { if (e.key === 'Enter' && (state === 'title' || state === 'over')) startGame(); else if (e.key === 'Enter' && state === 'pause') resume(); });
let lastT = performance.now(), tAll = 0;
function frame(now) { const dt = Math.min(.05, (now - lastT) / 1000); lastT = now; tAll += dt;
  if (state === 'play') { const sens = .0022; yawIn = -mouse.dx * sens; pitchIn = -mouse.dy * sens; update(dt); }
  else idle(dt);
  mouse.dx = mouse.dy = 0; mouse.wheel = 0; mouse.pl = mouse.pr = 0; for (const k in pressedK) pressedK[k] = 0;
  renderer.render(scene, camera); requestAnimationFrame(frame); }
let yawIn = 0, pitchIn = 0;
function idle(dt) { if (typeof idleUpdate === 'function') idleUpdate(dt); }
