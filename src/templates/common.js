// Shared runtime injected into every template game: canvas scaling, input, sprites, sound, HUD, state flow.
const RUNTIME = String.raw`
const W=800,H=450,cv=document.getElementById('c'),ctx=cv.getContext('2d');
function fit(){const s=Math.min(innerWidth/W,(innerHeight-0)/H);cv.style.width=W*s+'px';cv.style.height=H*s+'px';}
addEventListener('resize',fit);fit();
const P=D.palette,keys={},pressed={};
addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();if(!keys[e.key])pressed[e.key]=1;keys[e.key]=1;});
addEventListener('keyup',e=>{keys[e.key]=0;});
const K={left:()=>keys.ArrowLeft||keys.a||keys.A,right:()=>keys.ArrowRight||keys.d||keys.D,up:()=>keys.ArrowUp||keys.w||keys.W,down:()=>keys.ArrowDown||keys.s||keys.S,act:()=>keys[' ']||keys.z||keys.Z||keys.Enter};
const hit=k=>{const v=(k==='act'?(pressed[' ']||pressed.z||pressed.Enter):k==='up'?(pressed.ArrowUp||pressed.w||pressed[' ']):0);return !!v;};
document.querySelectorAll('[data-k]').forEach(b=>{const k=b.dataset.k;const on=e=>{e.preventDefault();if(!keys[k])pressed[k]=1;keys[k]=1;};const off=e=>{e.preventDefault();keys[k]=0;};b.addEventListener('touchstart',on,{passive:false});b.addEventListener('touchend',off);b.addEventListener('mousedown',on);b.addEventListener('mouseup',off);b.addEventListener('mouseleave',off);});
function pt(e){const r=cv.getBoundingClientRect();const t=e.touches?e.touches[0]||e.changedTouches[0]:e;return{x:(t.clientX-r.left)*W/r.width,y:(t.clientY-r.top)*H/r.height};}
let AC;function sfx(f,d=.08,type='square',v=.06,slide=0){try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();const o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.value=f;if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(30,f+slide),AC.currentTime+d);g.gain.value=v;g.gain.exponentialRampToValueAtTime(.0001,AC.currentTime+d);o.connect(g);g.connect(AC.destination);o.start();o.stop(AC.currentTime+d);}catch(e){}}
const SFX={coin:()=>{sfx(880,.07);setTimeout(()=>sfx(1320,.1),60)},jump:()=>sfx(300,.15,'square',.05,400),hit:()=>sfx(120,.25,'sawtooth',.08,-60),shoot:()=>sfx(700,.08,'square',.03,-400),power:()=>{sfx(500,.1);setTimeout(()=>sfx(900,.15),90)},over:()=>sfx(200,.6,'sawtooth',.08,-150),win:()=>{[523,659,784,1046].forEach((f,i)=>setTimeout(()=>sfx(f,.15),i*110))}};
const GS=(typeof window.GameStudio!=='undefined')?window.GameStudio:{score(){},event(){}};
let hi=0;try{hi=+(localStorage.getItem('hi_'+D.title)||0)}catch(e){}
function saveHi(s){if(s>hi){hi=s;try{localStorage.setItem('hi_'+D.title,s)}catch(e){}}}
const rnd=(a,b)=>a+Math.random()*(b-a),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function rect(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,y,w,h);}
function rr(x,y,w,h,r,c){if(/^#[0-9a-f]{6}$/i.test(c)){const g=ctx.createLinearGradient(0,y,0,y+h);g.addColorStop(0,shade(c,34));g.addColorStop(.5,c);g.addColorStop(1,shade(c,-26));ctx.fillStyle=g;}else ctx.fillStyle=c;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
function text(s,x,y,size=20,c=P.text,al='left'){ctx.fillStyle=c;ctx.font='bold '+size+'px system-ui,sans-serif';ctx.textAlign=al;ctx.fillText(s,x,y);}
function bg(t=0){const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,P.bg);g.addColorStop(1,P.bg2);ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
 const ox=W*.78,oy=H*.27,rg=ctx.createRadialGradient(ox,oy,0,ox,oy,190);rg.addColorStop(0,P.accent+'66');rg.addColorStop(1,P.accent+'00');ctx.fillStyle=rg;ctx.fillRect(0,0,W,H);ctx.globalAlpha=.55;ctx.fillStyle=P.accent;ctx.beginPath();ctx.arc(ox,oy,24,0,7);ctx.fill();ctx.globalAlpha=1;
 for(let i=0;i<46;i++){const x=(i*197+t*(6+i%5*3))%W,y=(i*83)%(H*.7);ctx.globalAlpha=Math.max(0,.18+(i%4)*.08+Math.sin(t*2.2+i*1.7)*.16);ctx.fillStyle=P.text;const z=1+(i%3);ctx.fillRect(W-x,y,z,z);}ctx.globalAlpha=1;
 for(let k=0;k<3;k++){const base=H*(.58+k*.1),off=t*(5+k*9),a=18+k*8;ctx.fillStyle=shade(P.bg2,(k-1)*16+10);ctx.globalAlpha=.55+k*.15;ctx.beginPath();ctx.moveTo(0,H);for(let x=0;x<=W;x+=16){ctx.lineTo(x,base+Math.sin((x+off)*.012*(1+k*.4)+k*2)*a+Math.sin((x+off)*.031+k)*a*.4);}ctx.lineTo(W,H);ctx.closePath();ctx.fill();}ctx.globalAlpha=1;
 for(let i=0;i<14;i++){const x=(i*131+Math.sin(t*.6+i)*40+t*8*(i%3+1))%W,y=H*.35+((i*53)%(H*.6))+Math.cos(t*.8+i*2)*14;ctx.globalAlpha=Math.max(0,.15+Math.sin(t*2+i*3)*.25);ctx.fillStyle=P.accent;ctx.beginPath();ctx.arc(x,y,2.2,0,7);ctx.fill();}ctx.globalAlpha=1;}
function vig(){const g=ctx.createRadialGradient(W/2,H/2,H*.38,W/2,H/2,H*1.0);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(0,0,0,.42)');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);}
function shade(c,a){const n=parseInt(c.slice(1),16);let r=n>>16,g=n>>8&255,b=n&255;r=clamp(r+a,0,255);g=clamp(g+a,0,255);b=clamp(b+a,0,255);return'#'+((1<<24)+(r<<16)+(g<<8)+b).toString(16).slice(1);}
function eyes(x,y,w,h,flip){const d=flip?-1:1;ctx.fillStyle='#fff';[[.3],[.7]].forEach(([k])=>{ctx.beginPath();ctx.ellipse(x+w*k,y+h*.38,w*.12,h*.14,0,0,7);ctx.fill();});ctx.fillStyle='#111';[[.3],[.7]].forEach(([k])=>{ctx.beginPath();ctx.arc(x+w*k+d*w*.04,y+h*.4,w*.055,0,7);ctx.fill();});}
function sprite(kind,x,y,w,h,c,t=0,flip=false,rot=0){ctx.save();ctx.shadowColor=/^#/.test(c)?c+'aa':'#ffffff55';ctx.shadowBlur=12;ctx.translate(x+w/2,y+h/2);if(rot)ctx.rotate(rot);if(flip)ctx.scale(-1,1);ctx.translate(-w/2,-h/2);const b=Math.sin(t*8)*h*.04;const dk=shade(c,-50),lt=shade(c,45);
 if(kind==='blob'){rr(0,b,w,h-b,h*.45,c);ctx.fillStyle=lt;ctx.beginPath();ctx.ellipse(w*.3,h*.2+b,w*.12,h*.07,0,0,7);ctx.fill();eyes(0,b,w,h,0);}
 else if(kind==='robot'){rr(w*.1,h*.2,w*.8,h*.7,6,c);rr(w*.2,h*.3,w*.6,h*.25,4,'#0b1020');ctx.fillStyle=P.accent;ctx.fillRect(w*.28,h*.38,w*.12,h*.1);ctx.fillRect(w*.6,h*.38,w*.12,h*.1);rect(w*.47,0,w*.06,h*.2,dk);ctx.fillStyle=P.accent;ctx.beginPath();ctx.arc(w*.5,h*.03,w*.07,0,7);ctx.fill();rect(w*.2,h*.9,w*.2,h*.1,dk);rect(w*.6,h*.9,w*.2,h*.1,dk);}
 else if(kind==='cat'){rr(w*.05,h*.25,w*.9,h*.7,h*.3,c);ctx.fillStyle=c;[[.1,.35],[.6,.35]].forEach(([a,bb])=>{ctx.beginPath();ctx.moveTo(w*a,h*.4);ctx.lineTo(w*(a+.15),h*.02);ctx.lineTo(w*(a+.3),h*.4);ctx.fill();});eyes(0,h*.12,w,h,0);ctx.fillStyle=dk;ctx.fillRect(w*.47,h*.58,w*.06,h*.08);ctx.strokeStyle=dk;ctx.lineWidth=1.5;[-1,1].forEach(s=>{ctx.beginPath();ctx.moveTo(w*.5+s*w*.1,h*.62);ctx.lineTo(w*.5+s*w*.4,h*.55+Math.sin(t*6)*2);ctx.stroke();});}
 else if(kind==='ship'){ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(w/2,0);ctx.lineTo(w,h*.85);ctx.lineTo(w/2,h*.65);ctx.lineTo(0,h*.85);ctx.closePath();ctx.fill();ctx.fillStyle=dk;ctx.beginPath();ctx.moveTo(w/2,h*.2);ctx.lineTo(w*.62,h*.6);ctx.lineTo(w*.38,h*.6);ctx.fill();ctx.fillStyle='#ffb347';ctx.beginPath();ctx.moveTo(w*.4,h*.7);ctx.lineTo(w/2,h*(.9+Math.random()*.1));ctx.lineTo(w*.6,h*.7);ctx.fill();}
 else if(kind==='ghost'){ctx.fillStyle=c;ctx.beginPath();ctx.arc(w/2,h*.45,w/2,Math.PI,0);ctx.lineTo(w,h);for(let i=0;i<4;i++)ctx.lineTo(w-(i+.5)*w/4,h*(i%2?1:.82)+b);ctx.lineTo(0,h);ctx.closePath();ctx.fill();eyes(0,h*.1,w,h,0);}
 else if(kind==='alien'){ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(w/2,h*.55,w*.5,h*.42,0,0,7);ctx.fill();ctx.strokeStyle=dk;ctx.lineWidth=2;[[.3,-1],[.7,1]].forEach(([k,s])=>{ctx.beginPath();ctx.moveTo(w*k,h*.2);ctx.lineTo(w*(k+s*.1),0);ctx.stroke();ctx.fillStyle=lt;ctx.beginPath();ctx.arc(w*(k+s*.1),h*.02,3,0,7);ctx.fill();});ctx.fillStyle='#fff';ctx.beginPath();ctx.ellipse(w*.5,h*.5,w*.28,h*.2,0,0,7);ctx.fill();ctx.fillStyle='#111';ctx.beginPath();ctx.arc(w*.5,h*.5,h*.1,0,7);ctx.fill();}
 else if(kind==='knight'){rr(w*.15,h*.3,w*.7,h*.65,5,c);rr(w*.2,h*.02,w*.6,h*.34,8,'#c9d1e0');ctx.fillStyle='#222';ctx.fillRect(w*.3,h*.14,w*.4,h*.07);ctx.fillStyle=P.accent;ctx.beginPath();ctx.moveTo(w*.5,h*.02);ctx.quadraticCurveTo(w*.9,-h*.1,w*.8,h*.15);ctx.lineTo(w*.55,h*.1);ctx.fill();rect(w*.8,h*.35,w*.12,h*.5,'#dfe6f0');}
 else if(kind==='bug'){ctx.strokeStyle=dk;ctx.lineWidth=2;for(let i=0;i<3;i++){const yy=h*(.45+i*.18),s=Math.sin(t*10+i)*3;ctx.beginPath();ctx.moveTo(w*.2,yy);ctx.lineTo(-2,yy+s+4);ctx.moveTo(w*.8,yy);ctx.lineTo(w+2,yy-s+4);ctx.stroke();}ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(w/2,h*.6,w*.4,h*.32,0,0,7);ctx.fill();ctx.fillStyle=dk;ctx.beginPath();ctx.arc(w/2,h*.35,w*.2,0,7);ctx.fill();ctx.fillStyle='#fff';ctx.fillRect(w*.38,h*.3,w*.08,h*.1);ctx.fillRect(w*.54,h*.3,w*.08,h*.1);}
 else if(kind==='fish'){ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(w*.45,h/2,w*.4,h*.35,0,0,7);ctx.fill();ctx.beginPath();ctx.moveTo(w*.8,h/2);ctx.lineTo(w,h*(.15+Math.sin(t*8)*.05));ctx.lineTo(w,h*.85);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(w*.25,h*.42,h*.1,0,7);ctx.fill();ctx.fillStyle='#111';ctx.beginPath();ctx.arc(w*.23,h*.42,h*.05,0,7);ctx.fill();}
 else {rr(0,0,w,h,6,c);}
 ctx.restore();}
// ---- game flow ----
let state='title',tAll=0,last=performance.now(),score=0,lives=3,level=1,over=false;
function startGame(){score=0;lives=3;level=1;state='play';over=false;init();GS.event('game_start');}
function endGame(win){if(state==='over')return;state='over';over=true;saveHi(score);GS.score(score);GS.event(win?'win':'game_over',{score,level});(win?SFX.win:SFX.over)();}
function titleScreen(){bg(tAll);const hx=W/2-40,hy=170+Math.sin(tAll*3)*8;sprite(D.hero.kind,hx,hy,80,80,D.hero.color,tAll);text(D.title,W/2,100,44,P.accent,'center');text(D.tagline,W/2,132,16,P.text,'center');text('Press SPACE / tap to start',W/2,300,22,P.text,'center');text('Best: '+hi,W/2,332,18,P.accent,'center');const cl=(D.controls||'').slice(0,90);text(cl,W/2,H-24,13,P.text,'center');}
function overScreen(){ctx.fillStyle='rgba(0,0,0,.65)';ctx.fillRect(0,0,W,H);text(state==='over'&&score>=hi&&score>0?'NEW BEST!':'GAME OVER',W/2,170,44,P.accent,'center');text('Score '+score+'   Best '+hi,W/2,215,24,P.text,'center');text('SPACE / tap to play again',W/2,270,20,P.text,'center');}
function hud(){text('Score '+score,14,28,20);text('Lives '+'♥'.repeat(Math.max(0,lives)),W-14,28,20,P.hero||P.accent,'right');text('Lv '+level,W/2,28,18,P.accent,'center');}
cv.addEventListener('pointerdown',()=>{if(state!=='play'){startGame();}});
function loop(now){const dt=Math.min(.033,(now-last)/1000);last=now;tAll+=dt;
 if(state==='title'){titleScreen();vig();if(hit('act')||pressed.ArrowUp)startGame();}
 else if(state==='play'){update(dt);draw();vig();hud();}
 else{draw();vig();hud();overScreen();if(hit('act')||pressed.Enter)startGame();}
 for(const k in pressed)pressed[k]=0;requestAnimationFrame(loop);}
`;

const CSS = `*{box-sizing:border-box}html,body{margin:0;height:100%;background:#000;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none}
body{display:flex;align-items:center;justify-content:center}canvas{background:#000;image-rendering:auto;max-width:100%;filter:saturate(1.15) contrast(1.05)}
.pad{position:fixed;bottom:10px;display:none;gap:10px;z-index:5}.pad.l{left:10px}.pad.r{right:10px}
.pad button{width:64px;height:64px;border-radius:50%;border:2px solid rgba(255,255,255,.5);background:rgba(255,255,255,.18);color:#fff;font:700 22px system-ui}
@media (pointer:coarse){.pad{display:flex}}`;

function shell(design, script, pad = 'lr+a') {
  const left = pad.includes('lr') ? `<button data-k="ArrowLeft">◀</button><button data-k="ArrowRight">▶</button>` : '';
  const up = pad.includes('ud') ? `<button data-k="ArrowUp">▲</button><button data-k="ArrowDown">▼</button>` : '';
  const a = pad.includes('+a') ? `<button data-k=" ">●</button>` : '';
  const safe = JSON.stringify(design).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<title>${String(design.title).replace(/[<>&]/g, '')}</title><style>${CSS}</style></head><body>
<canvas id="c" width="800" height="450"></canvas>
<div class="pad l">${left}${up}</div><div class="pad r">${a}</div>
<script>const D=${safe};${RUNTIME}
${script}
requestAnimationFrame(loop);</script></body></html>`;
}
module.exports = { shell };
