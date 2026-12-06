// Detects which build toolchains are available on this machine. Result is cached.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const GODOT_VER = '4.4.1';
let cache = null;
function findGodot() {
  const cands = [process.env.GODOT_BIN, path.join(process.env.STUDIO_DATA || path.join(ROOT, 'data'), 'tools', 'godot', 'godot'), '/home/claude/tools/godot/Godot_v4.4.1-stable_linux.x86_64'];
  try { const d = path.join(process.env.STUDIO_DATA || path.join(ROOT, 'data'), 'tools', 'godot'); for (const f of fs.readdirSync(d)) if (/^Godot.*(linux|x86_64|win64)|^godot$/i.test(f) && !f.endsWith('.zip')) cands.push(path.join(d, f)); } catch { /* none */ }
  cands.push('godot', 'godot4');
  for (const c of cands.filter(Boolean)) { const r = spawnSync(c, ['--version'], { encoding: 'utf8', timeout: 15000 }); if (r.status === 0 && /^\d/.test(r.stdout.trim())) return { bin: c, version: r.stdout.trim() }; }
  return null;
}
function templatesDir(version) {
  const v = (version || GODOT_VER).replace(/\.(official|stable).*/, '');
  for (const d of [path.join(os.homedir(), '.local/share/godot/export_templates'), path.join(os.homedir(), 'Library/Application Support/Godot/export_templates'), path.join(process.env.APPDATA || '', 'Godot/export_templates')]) {
    const t = path.join(d, v + '.stable'); if (fs.existsSync(path.join(t, 'web_nothreads_release.zip'))) return t;
  }
  return null;
}
// Playwright's own browser if present, else any Chromium already on the machine (CHROME_PATH, a different playwright build, system chrome).
function findChrome(pref) {
  const c = [process.env.CHROME_PATH, pref];
  for (const base of [process.env.PLAYWRIGHT_BROWSERS_PATH, path.join(os.homedir(), '.cache/ms-playwright'), '/opt/pw-browsers'].filter(Boolean)) {
    try { for (const d of fs.readdirSync(base).sort().reverse()) { c.push(path.join(base, d, 'chrome-linux64/chrome'), path.join(base, d, 'chrome-linux/chrome'), path.join(base, d, 'chrome-headless-shell-linux64/chrome-headless-shell')); } } catch { /* none */ }
  }
  c.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  return c.filter(Boolean).find(f => fs.existsSync(f)) || null;
}
function detect(force = false) {
  if (cache && !force) return cache;
  const has = m => { try { require.resolve(m, { paths: [ROOT] }); return true; } catch { return false; } };
  const ts = has('typescript') && has('esbuild') && has('three') && has('cannon-es');
  const godot = findGodot(); const tpl = godot ? templatesDir(godot.version) : null;
  let pw = has('playwright'), chrome = null;
  if (pw) { try { const { chromium } = require(require.resolve('playwright', { paths: [ROOT] })); chrome = findChrome(chromium.executablePath()); pw = !!chrome; } catch { pw = false; } }
  cache = { ts, godot: godot && tpl ? { ...godot, templates: tpl } : null, godotBinOnly: !!godot && !tpl, playwright: pw, chrome, root: ROOT };
  return cache;
}
module.exports = { detect, ROOT, GODOT_VER };
