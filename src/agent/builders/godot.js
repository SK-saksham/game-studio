// Builds a GDScript game with Godot 4 into a browser-playable web export (WebAssembly, single-threaded so it runs inside the store's sandboxed iframe).
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { detect } = require('../toolchain');
const BANNED = [[/\bOS\.(execute|shell_open|create_process|kill)\b/, 'OS process APIs are not allowed'], [/\b(HTTPRequest|HTTPClient|WebSocketPeer|StreamPeer\w*|TCPServer|UDPServer|PacketPeerUDP|ENetMultiplayerPeer|WebRTC\w*)\b/, 'network classes are not allowed'], [/\bJavaScriptBridge\b/, 'JavaScriptBridge is reserved: use StudioBridge.score()/event()/game_over() instead'], [/https?:\/\//, 'external URLs are not allowed (generate assets procedurally)'], [/\b(FileAccess|DirAccess)\.open\(\s*"(?!user:)/, 'only user:// files may be accessed']];
const stripC = s => s.replace(/^\s*#.*$/gm, '').replace(/(".*?")|#.*$/gm, (m, q) => q || '');
function lint(files) { const out = []; for (const [f, c] of Object.entries(files)) { if (!f.endsWith('.gd')) continue; const s = stripC(c); for (const [re, msg] of BANNED) if (re.test(s)) out.push(`${f}: ${msg}`); } return out; }
const BRIDGE = `extends Node
# Reports gameplay to the SK Game Studio store (play time, scores, events) and to the self-test. Autoload name: StudioBridge
# Uses JavaScriptBridge property access only (no eval), so it works under the store's strict Content-Security-Policy.
var frames := 0
var state := "playing"
var _score := 0
var _web := OS.has_feature("web")
var _studio = null
var _gs = null
func _ready() -> void:
	if _web:
		var w = JavaScriptBridge.get_interface("window")
		_studio = JavaScriptBridge.create_object("Object")
		_studio.frames = 0
		_studio.state = "playing"
		_studio.score = 0
		w.__studio = _studio
		_gs = w.GameStudio
func _process(_d: float) -> void:
	frames += 1
	if _studio != null and frames % 15 == 0:
		_studio.frames = frames
		_studio.state = state
		_studio.score = _score
func score(n: int) -> void:
	_score = n
	if _gs != null:
		_gs.score(n)
func event(ev_name: String) -> void:
	if _gs != null:
		_gs.event(ev_name.to_lower().replace(" ", "_").substr(0, 40))
func game_over(final_score: int = 0) -> void:
	state = "over"
	score(final_score)
	event("game_over")
func start() -> void:
	state = "playing"
	event("game_start")
`;
const PROJECT = t => `config_version=5

[application]
config/name="${String(t).replace(/["\\\n]/g, '')}"
run/main_scene="res://main.tscn"
config/features=PackedStringArray("4.4", "GL Compatibility")

[autoload]
StudioBridge="*res://studio_bridge.gd"

[display]
window/size/viewport_width=1280
window/size/viewport_height=720
window/stretch/mode="canvas_items"
window/stretch/aspect="keep"

[rendering]
renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
textures/vram_compression/import_etc2_astc=false

[input_devices]
pointing/emulate_mouse_from_touch=true
pointing/emulate_touch_from_mouse=false
`;
const PRESET = `[preset.0]
name="Web"
platform="Web"
runnable=true
export_filter="all_resources"
include_filter=""
exclude_filter=""
export_path="export/index.html"

[preset.0.options]
custom_template/debug=""
custom_template/release=""
variant/extensions_support=false
variant/thread_support=false
vram_texture_compression/for_desktop=true
vram_texture_compression/for_mobile=false
html/export_icon=false
html/custom_html_shell=""
html/head_include=""
html/canvas_resize_policy=2
html/focus_canvas_on_start=true
html/experimental_virtual_keyboard=false
progressive_web_app/enabled=false
`;
const MAIN_TSCN = `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://main.gd" id="1"]

[node name="Main" type="Node"]
script = ExtResource("1")
`;
// Async so a long Godot import/export never blocks the store's HTTP server.
const run = (bin, args, cwd, ms) => new Promise(res => {
  let out = '', timedOut = false; const c = spawn(bin, args, { cwd, env: process.env }); const t = setTimeout(() => { timedOut = true; c.kill('SIGKILL'); }, ms);
  const add = d => { if (out.length < 400000) out += d; }; c.stdout.on('data', add); c.stderr.on('data', add);
  c.on('error', e => { clearTimeout(t); res({ status: -1, out: out + String(e), timedOut }); }); c.on('close', code => { clearTimeout(t); res({ status: code, out, timedOut }); });
});
const errLines = out => out.split('\n').filter(l => /(SCRIPT ERROR|Parse Error|ERROR:.*(res:\/\/|Failed|Invalid|Cannot)|^\s*at: GDScript|Identifier .* not declared|Cannot infer|Could not parse)/i.test(l)).map(l => l.trim().slice(0, 260));
/** @param files project files: main.gd (required, `extends Node`, builds everything in code) + optional scripts/*.gd */
async function buildGodot(files, workDir, outDir, title = 'Game') {
  const tc = detect().godot; if (!tc) return { ok: false, stage: 'toolchain', errors: ['Godot or its web export templates are not installed (run: npm run setup:godot)'] };
  if (!files['main.gd']) return { ok: false, stage: 'lint', errors: ['missing main.gd (the entry script, `extends Node`)'] };
  const problems = lint(files); if (problems.length) return { ok: false, stage: 'lint', errors: problems };
  fs.rmSync(workDir, { recursive: true, force: true }); fs.mkdirSync(workDir, { recursive: true });
  for (const [f, c] of Object.entries(files)) { if (/^(project\.godot|export_presets\.cfg|studio_bridge\.gd|main\.tscn)$/.test(f)) continue; const p = path.join(workDir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); }
  fs.writeFileSync(path.join(workDir, 'project.godot'), PROJECT(title)); fs.writeFileSync(path.join(workDir, 'export_presets.cfg'), PRESET); fs.writeFileSync(path.join(workDir, 'studio_bridge.gd'), BRIDGE); fs.writeFileSync(path.join(workDir, 'main.tscn'), MAIN_TSCN);
  const imp = await run(tc.bin, ['--headless', '--path', workDir, '--import'], workDir, 120000); let errs = errLines(imp.out);
  if (errs.length) return { ok: false, stage: 'script', errors: [...new Set(errs)].slice(0, 20) };
  const play = await run(tc.bin, ['--headless', '--path', workDir, '--quit-after', '120'], workDir, 60000); errs = errLines(play.out);
  if (errs.length) return { ok: false, stage: 'script', errors: [...new Set(errs)].slice(0, 20) };
  if (play.timedOut) return { ok: false, stage: 'script', errors: ['game hung while starting (infinite loop in _ready/_init?)'] };
  fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
  const exp = await run(tc.bin, ['--headless', '--path', workDir, '--export-release', 'Web', path.join(outDir, 'index.html')], workDir, 300000);
  if (!fs.existsSync(path.join(outDir, 'index.html'))) return { ok: false, stage: 'export', errors: [...new Set(errLines(exp.out).concat(exp.out.split('\n').filter(l => /ERROR/.test(l)).slice(0, 8)))].slice(0, 12) };
  const bytes = fs.readdirSync(outDir).reduce((s, f) => s + fs.statSync(path.join(outDir, f)).size, 0); return { ok: true, entry: 'index.html', bytes };
}
module.exports = { buildGodot, lint, BRIDGE };
