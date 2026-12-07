# studio-kit API (TypeScript, built on three.js r18x)

Import everything from `'studio-kit'`. `THREE` is re-exported (`import { THREE } from 'studio-kit'`) and `import * as THREE from 'three'` also works. Only imports allowed: `studio-kit`, `three`, `three/examples/jsm/*`, `cannon-es`, and your own relative files.

## Game (engine.ts) — create exactly one
`new Game({ title, tagline?, help?(html), mode?: '3d'|'2d', pointerLock?(default true; set false for click/drag games like tower defense so the cursor stays visible), viewHeight?(2d world units tall), background?, fog?:{color,near,far}|null, bloom?(0..2, default .3), shadows?, fov?, far?, exposure? })`
Provides: `scene`, `camera`, `renderer`, `input`, `audio`, `hud`, `physics?`, `state` ('menu'|'playing'|'paused'|'over'|'won'), `score`, `best`, `time`.
Menu / pause / game-over / win screens are built in (Enter or Space starts; P pauses).
- `game.onStart(fn)` reset the world (runs on every new run — ALWAYS reset state here)
- `game.onUpdate((dt,t)=>…)` game logic; only runs while playing
- `game.onAlways(dt=>…)` camera follow / ambient animation; runs in all states
- `game.addScore(n)`, `game.gameOver(msg?)`, `game.win(msg?)`, `game.shake(amount,dur)`, `game.run()` (call LAST)
For 2d mode the camera is orthographic: +X right, +Y up, visible height = viewHeight; build sprites from `THREE.Mesh(PlaneGeometry, MeshBasicMaterial)` or `makeSprite` canvases as `CanvasTexture`.

## Input
`input.axis()`→{x,y} (WASD/arrows/gamepad/touch stick; y = +1 for W/up (forward), -1 for S/down), `input.isDown('w','arrowup',' ','shift')` (lowercase key names, space is `' '`), `input.pressed(...)` (edge, this frame), `input.mouse.{x,y,dx,dy,left,leftPressed,right,rightPressed}`, `input.lookDelta()`→{x,y} pixel deltas (pointer lock/touch look; consumes), `input.touchButtons([{label,key}])` adds on-screen buttons for touch devices.

## Physics (physics.ts)
`game.physics = new Physics(gravity=-25)`; `physics.add(mesh,{shape:'box'|'sphere'|'cylinder', mass(0=static), size?, friction, restitution, isTrigger})`→CANNON.Body (mesh auto-synced), `physics.ground(y)`, `physics.heightfield(terrain.heightAt, size, segments)`, `physics.raycast(from,to)`, `physics.onCollide(body,(other,speed)=>…)`, `physics.remove(body,mesh)`.
`new CharacterController(physics, radius, height, startPos)`: `setMove(dx,dz)` (world dir), `jump()`, `update(dt)` each frame, `.position` (feet), `.velocity`, `.grounded`, `.speed`, `.jumpSpeed`, `.teleport(p)`.

## Graphics (gfx.ts)
- `new SkyDome(scene, renderer, time0..1, shadowSize)` physically-based sky + sun shadows + fog; `.update(time)` animates day/night (0.5 = noon), `.follow(playerPos)` keeps shadows around the player.
- `createTerrain(scene,{size,segments,height,scale,seed,flatRadius,water,palette})` → `{mesh,heightAt(x,z),size}`; `createWater(scene,size,level,color,amp)` → `{heightAt(x,z),update(timeSeconds)}`.
- `material(kind, tint?, repeat?)` procedural textured PBR: grass dirt stone brick wood planks sand metal concrete asphalt snow leaves.
- `makeTree('oak'|'pine'|'palm',height)`, `makeRock(size,seed)`, `makeBuilding(w,h,d,'brick'|'concrete'|'glass')`, `makeLight(color,intensity,dist)`, `scatter(scene,geo,mat,count,place(i,rnd)=>Vector3|null,{minScale,maxScale})` (instanced).
## Characters (characters.ts)
`makeCharacter({kind:'human'|'robot'|'monster'|'animal'|'knight', skin, shirt, pants, scale})`→ Character with `.root` (add to scene; origin at feet, faces +Z), `.update(dt, speedMetersPerSec)` (auto idle/walk/run), `.play('attack'|'jump'|'hit'|'die'|…)`, `.hurt()`, `.hold(obj3d)`, `.dead`, `.height`.
## Effects (particles.ts)
`new Particles(scene,max)`: `.burst(pos,{count,color,color2,speed,life,size,gravity})`, `.explosion(pos,scale)`, `.sparks(pos)`, `.fire(pos)` (call each frame), `.smoke(pos)`, `.magic(pos,color)`, `.weather('rain'|'snow'|'dust',center)` each frame; call `.update(dt)` every frame (in onAlways).
## AI (ai.ts)
`seek(pos,target,speed)`, `flee`, `wander(state,dt,speed)`, `separate`, `new FSM(state,{name:(dt,fsm)=>…})` (`.go(name)`, `.time`), `new Grid(cols,rows,cell,origin,blocked).path(a,b)` A*, `new Spawner(interval,max,make)`.
## HUD (hud.ts)
`hud.text(id,corner,style)` corners 'tl'|'tr'|'bl'|'br'|'top'|'center'; `hud.set(id,html)`, `hud.bar(id,corner,label,color)`→setter(ratio 0..1), `hud.toast(msg)`, `hud.crosshair(on)`, `hud.floatText(pos,text,color)` (+ `hud.updateFloats(camera,dt)` per frame), `hud.minimap(size)`→draw fn, `hud.hotbar()`, `hud.damageFlash()`.
## Audio
`game.audio.sfx('jump'|'coin'|'hit'|'hurt'|'explosion'|'shoot'|'power'|'click'|'win'|'lose'|'step'|'splash'|'engine')`, `audio.tone(freq,dur,type,vol)`, `audio.noise(dur,vol)`, `audio.music('calm'|'action'|'dark'|'chiptune')`.
## Util
`clamp lerp damp(a,b,rate,dt) smoothstep angleDiff dampAngle(a,b,rate,dt)`, `new Rand(seed).next()/range/pick`, `noise2 fbm`, `tween`, `new Timer`, `new Pool`.
## Rules
Deterministic `game.run()` last. No network calls, no eval, no external assets (generate everything procedurally). Keep `dt`-based motion. Everything must be reachable by keyboard+mouse AND touch.
