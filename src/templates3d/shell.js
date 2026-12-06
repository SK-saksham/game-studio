// Builds the full HTML for a 3D game: bundled three.js (inlined, no network) + shared runtime + one engine.
const fs = require('fs'), path = require('path');
const three = fs.readFileSync(path.join(__dirname, '..', 'vendor', 'three.bundle.js'), 'utf8');
const common = fs.readFileSync(path.join(__dirname, 'common3d.js'), 'utf8');
const engines = {};
for (const n of ['voxel', 'raft', 'city']) { const f = path.join(__dirname, n + '.js'); if (fs.existsSync(f)) engines[n] = fs.readFileSync(f, 'utf8'); }
const CSS = `*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:#000;font-family:system-ui,sans-serif;user-select:none;-webkit-user-select:none;touch-action:none}
canvas{display:block;filter:saturate(1.14) contrast(1.06)}body:after{content:'';position:fixed;inset:0;pointer-events:none;z-index:3;background:radial-gradient(ellipse at center,transparent 52%,rgba(0,0,0,.4) 100%)}#hud{position:fixed;inset:0;z-index:2;pointer-events:none;color:#fff;text-shadow:0 1px 3px #000}
#ov{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(5,8,20,.72);color:#fff;text-align:center;padding:20px;z-index:5}
#ov h1{margin:0 0 6px;font-size:clamp(26px,5vw,46px)}#ovb{max-width:560px;line-height:1.5;font-size:15px;color:#dfe6ff}#ovb b{color:#ffd166}
#ovbtn{margin-top:16px;background:#7c5cff;color:#fff;border:0;border-radius:12px;padding:12px 30px;font:700 18px system-ui;cursor:pointer}
#toast{position:fixed;left:50%;top:18%;transform:translateX(-50%);background:rgba(0,0,0,.6);color:#fff;padding:8px 18px;border-radius:99px;opacity:0;transition:opacity .3s;pointer-events:none;z-index:4;font-weight:600}
#tb{position:fixed;right:10px;bottom:10px;display:flex;flex-wrap:wrap;gap:8px;max-width:210px;justify-content:flex-end;z-index:4}#tb button{width:60px;height:60px;border-radius:50%;border:2px solid rgba(255,255,255,.55);background:rgba(255,255,255,.2);color:#fff;font:700 13px system-ui}
.bar{display:inline-block;width:120px;height:10px;background:rgba(0,0,0,.5);border-radius:6px;overflow:hidden;vertical-align:middle;margin-left:6px}.bar i{display:block;height:100%}
.cross{position:fixed;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px}.cross:before,.cross:after{content:"";position:absolute;background:#fff;opacity:.85;mix-blend-mode:difference}.cross:before{left:8px;top:0;width:2px;height:18px}.cross:after{top:8px;left:0;height:2px;width:18px}`;
function build3d(design, engine) {
  const safe = JSON.stringify(design).replace(/</g, '\\u003c');
  const title = String(design.title).replace(/[<>&"]/g, '');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><title>${title}</title><style>${CSS}</style></head><body>
<div id="hud"></div><div id="toast"></div><div id="tb"></div>
<div id="ov"><h1 id="ovt">${title}</h1><div id="ovb"></div><button id="ovbtn">Play</button></div>
<script>/*THREE-VENDOR-START*/${three}/*THREE-VENDOR-END*/</script>
<script>const D=${safe};
${common}
${engines[engine]}
showOverlay(D.title, '<p>'+D.tagline+'</p>'+HELP+'<p>Best: <b>'+hi+'</b></p>', 'Play');
if(typeof TOUCHBTN!=='undefined')touchButtons(TOUCHBTN);
requestAnimationFrame(frame);</script></body></html>`;
}
module.exports = { build3d, three };
