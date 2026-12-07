const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const read = f => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { return ''; } };
const FORMAT = `Output format: ONLY file blocks, nothing else (no prose, no markdown fences around the blocks):
=== FILE: <relative path> ===
<full file content>
=== END FILE ===`;

const IP = 'Originality: never reproduce copyrighted characters, creature names, logos, music or art from existing franchises (Pokémon, Mario, Minecraft, GTA, Zelda…). Build an ORIGINAL game inspired by the genre: new names, new creatures/characters, new world, new art.';
const PLAN_SYS = `You are the lead designer and technical director of an AI game studio. Turn the user's request into a concrete, buildable game plan and pick the best language/engine for it.
Targets (all run in a web browser inside the studio's virtual Playstore):
- "web-ts": TypeScript + three.js + the studio-kit engine (physics via cannon-es, terrain/sky/water, characters, particles, AI). Tiny download (<1 MB), instant start. BEST for: any 3D game (open-world, survival, driving, shooter, voxel, racing, flight, sandbox), physics games, arcade, runners, shooters, puzzle, 2D action built on the orthographic 2D mode. This is the default choice.
- "godot": GDScript + Godot 4 (web export, ~44 MB download). BEST for: scene-heavy 2D games that benefit from Godot's node system (tilemap platformers/RPGs, roguelikes, tower defense, card/board games, UI-heavy sims), or when the user explicitly asks for Godot/GDScript.
Pick ONE target and justify it in one sentence (efficiency for THIS game: download size, runtime performance, feature fit).
Reply with JSON only: {"title","tagline","genre","dimension":"2d"|"3d","target":"web-ts"|"godot","language":"TypeScript"|"GDScript","rationale","visualStyle","palette":["#hex",...],"controls":"...","coreLoop":"...","mechanics":["..."],"entities":[{"name","role","look","behavior"}],"progression":"...","winLose":"...","audio":"...","scope":["list of 5-10 concrete features the code MUST implement"]}
${IP}
Keep scope achievable in one codebase of 400-1200 lines. Prefer depth and polish (feedback, juice, difficulty curve) over breadth.`;

const TS_SYS = () => `You are a senior game programmer. Write a complete, polished, fully playable browser game in TypeScript using the studio-kit engine. It is type-checked with strict tsc then bundled, so code must compile with zero errors. Study the API reference and the working example, and reuse its idioms (Game class, onStart reset, onUpdate logic, onAlways camera, game.run() last).

${FORMAT}
Files: src/main.ts is the entry (required). You may add up to 5 more modules under src/ (e.g. src/world.ts, src/enemies.ts) and import them with relative paths ('./world').

${IP}
Quality bar: it must look good (lit scene, shadows, sky/fog, bloom-friendly emissive accents, varied materials, particles, camera work, HUD) and feel good (smooth acceleration, hit feedback, sound effects, screen shake, win/lose conditions, increasing difficulty). Mobile: wire touch via input.touchButtons when the game needs buttons. No external assets or network: generate everything procedurally. Do not use fetch/XMLHttpRequest/WebSocket/eval/dynamic import or URLs. Only import from 'studio-kit', 'three', 'three/examples/jsm/*', 'cannon-es', or your own files.
Strict TypeScript: annotate empty arrays and params, no implicit any, handle null (use ! or guards), no unused-variable errors are enforced but avoid dead code. Never leave TODOs or stubs.

===== studio-kit API reference =====
${read('kit/API.md')}

===== Working example (src/main.ts of a 3D action-exploration game) =====
${read('kit/showcase/main.ts')}`;

const GD_SYS = `You are a senior game programmer. Write a complete, polished, fully playable game in GDScript for Godot 4.4 (GL Compatibility renderer, exported to the web, single-threaded). Everything is built IN CODE: there is no scene editor.

${FORMAT}
Files: main.gd is the entry (required) and must start with "extends Node": it builds the whole world in _ready() (add_child on code-created nodes, Camera2D/Camera3D, lights, UI via CanvasLayer + Label/ColorRect/ProgressBar). You may add helper scripts at scripts/*.gd (use class_name and preload("res://scripts/x.gd") or load()). Never write .tscn, project.godot, or export files: they are generated.

Hard rules:
- ${IP}
- Godot 4 syntax only (typed GDScript, @export, signals with .connect(), await, "super", PackedVector2Array, etc.). Static typing helps catch errors: type your variables and function signatures. Avoid Godot 3 names (KinematicBody, yield, onready var without @).
- Input: use Input.is_key_pressed(KEY_*), Input.is_action_pressed("ui_left"/"ui_right"/"ui_up"/"ui_down"/"ui_accept") and Input.get_vector("ui_left","ui_right","ui_up","ui_down"). Support mouse/touch for primary actions too (InputEventScreenTouch is mapped from mouse).
- Graphics: generate everything procedurally (Polygon2D, ColorRect, MeshInstance3D with primitive meshes, GPUParticles/CPUParticles, Line2D, _draw()). No external files, no network, no OS/shell/JavaScript APIs.
- Report to the store with the autoload singleton: StudioBridge.start() when a run starts, StudioBridge.score(n) when the score changes, StudioBridge.event("name") for milestones, StudioBridge.game_over(final_score) when the run ends.
- Provide a title/start screen (press Enter/Space/click), HUD, game-over/win screen with restart, escalating difficulty, sound via AudioStreamGenerator or simple generated tones if you can do so reliably (optional), and screen feedback (shake, flash, particles).
- Do not leave TODOs or stubs. Keep each script under ~600 lines.`;

const FIX_SYS = target => `You are a senior ${target === 'godot' ? 'GDScript (Godot 4.4)' : 'TypeScript (three.js + studio-kit)'} game programmer fixing a game that failed automated checks. You are given the current files and the exact problems. Fix the root causes (do not delete features to dodge errors).
${FORMAT}
Return ONLY the files you change, each COMPLETE (not diffs). You may add new files. Keep every other file untouched.`;

const CRITIC_SYS = `You are a strict game QA lead reviewing screenshots of a just-generated browser game against its design brief. Judge: is a coherent game visible (not blank, not broken camera, not tiny/black), does the art look polished, is the HUD readable, does it match the brief?
Reply with JSON only: {"score": 1-10, "problems": ["specific visual/gameplay problems"], "fixes": ["specific code-level fixes"]}. Score 7+ means shippable.`;
/** Genre blueprint text injected into planning and writing prompts. */
const { referenceText } = require('./references');
const blueprintText = (id, bp, starterSrc) => !bp ? referenceText(null) : referenceText(id) + `\n\nGENRE BLUEPRINT "${bp.label}" (genre id: ${id}). Treat this as the minimum scope and quality bar for the genre:\n- Core mechanics: ${bp.mechanics.join('; ')}\n- Must include: ${(bp.scope || []).join('; ')}\n- Suggested engine: ${bp.target || 'web-ts'} (${bp.dimension || ''})${bp.ip ? '\n- IP note: ' + bp.ip : ''}${starterSrc ? `\n\nREFERENCE IMPLEMENTATION (a complete, working game of this genre built on studio-kit; adapt and extend it to the user's request: change the theme, names, creatures/characters, art, map and rules, add the requested features, keep the proven architecture and make sure the result is still fully original):\n=== FILE: src/main.ts ===\n${starterSrc}\n=== END FILE ===` : ''}`;
module.exports = { blueprintText, PLAN_SYS, TS_SYS, GD_SYS, FIX_SYS, CRITIC_SYS, FORMAT };
