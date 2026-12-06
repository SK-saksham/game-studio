const { shell } = require('./common');
const S = String.raw;

const platformer = S`
let pl,plats,coins,foes,flag,camX,worldW,coyote,flash;
function init(){worldW=2600+level*500;plats=[{x:0,y:390,w:worldW+400,h:60,g:1}];
 let x=260;while(x<worldW-200){const w=rnd(90,200),y=rnd(230,350);plats.push({x,y,w,h:16});x+=w+rnd(70,190);}
 // carve gaps in ground
 const gaps=[];for(let g=500;g<worldW-300;g+=rnd(420,700))gaps.push([g,g+rnd(70,120)]);
 const segs=[];let cx=0;gaps.forEach(([a,b])=>{segs.push({x:cx,y:390,w:a-cx,h:60,g:1});cx=b;});segs.push({x:cx,y:390,w:worldW+400-cx,h:60,g:1});plats=plats.slice(1).concat(segs);
 coins=[];plats.forEach((p,i)=>{if(i%2===0&&!p.g)for(let k=0;k<3;k++)coins.push({x:p.x+20+k*28,y:p.y-34,t:0});});
 foes=[];plats.forEach((p,i)=>{if(p.w>160&&i%2===1&&foes.length<4+level*2)foes.push({x:p.x+p.w/2,y:p.y-34,w:34,h:34,p,dir:1,sp:40+level*10+D.difficulty*8,alive:1,kind:D.enemies[i%D.enemies.length]});});
 flag={x:worldW-60,y:390-90};pl={x:60,y:300,vx:0,vy:0,w:36,h:42,face:1,ground:0,inv:0};camX=0;coyote=0;flash=0;}
function update(dt){const sp=230;pl.vx=0;if(K.left()){pl.vx=-sp;pl.face=-1;}if(K.right()){pl.vx=sp;pl.face=1;}
 pl.vy+=1500*dt;coyote-=dt;if(pl.ground)coyote=.1;
 if(hit('up')&&coyote>0){pl.vy=-560;pl.ground=0;coyote=0;SFX.jump();}
 if(!(K.up()||K.act())&&pl.vy<-200)pl.vy+=2400*dt; // variable jump
 pl.x+=pl.vx*dt;pl.x=Math.max(0,pl.x);
 plats.forEach(p=>{if(pl.x+pl.w>p.x&&pl.x<p.x+p.w&&pl.y+pl.h>p.y&&pl.y+pl.h<p.y+p.h+14&&pl.vy>=0&&pl.y+pl.h-pl.vy*dt<=p.y+6){}});
 const prevBottom=pl.y+pl.h;pl.y+=pl.vy*dt;pl.ground=0;
 plats.forEach(p=>{if(pl.x+pl.w-6>p.x&&pl.x+6<p.x+p.w&&prevBottom<=p.y+4&&pl.y+pl.h>=p.y&&pl.vy>=0){pl.y=p.y-pl.h;pl.vy=0;pl.ground=1;}});
 if(pl.y>H+80)hurt(true);
 foes.forEach(f=>{if(!f.alive)return;f.x+=f.dir*f.sp*dt;if(f.x<f.p.x||f.x+f.w>f.p.x+f.p.w)f.dir*=-1;
  if(pl.x+pl.w>f.x&&pl.x<f.x+f.w&&pl.y+pl.h>f.y&&pl.y<f.y+f.h){if(pl.vy>80&&pl.y+pl.h<f.y+f.h*.7){f.alive=0;pl.vy=-380;score+=50;SFX.hit();}else hurt();}});
 coins.forEach(c=>{c.t+=dt;if(!c.got&&Math.abs(pl.x+18-c.x)<24&&Math.abs(pl.y+20-c.y)<28){c.got=1;score+=10;SFX.coin();}});
 if(pl.inv>0)pl.inv-=dt;
 if(pl.x+pl.w>flag.x){score+=100*level;level++;SFX.win();if(level>5)endGame(true);else init();}
 camX=clamp(pl.x-W*.35,0,worldW+400-W);}
function hurt(fall){if(pl.inv>0&&!fall)return;lives--;SFX.hit();if(lives<=0){endGame(false);return;}pl.inv=1.2;if(fall){pl.x=Math.max(0,camX+40);pl.y=100;pl.vy=0;}else pl.vy=-300;}
function draw(){bg(-camX*.004);ctx.save();ctx.translate(-camX,0);
 plats.forEach(p=>{rr(p.x,p.y,p.w,p.h,5,P.ground);rect(p.x,p.y,p.w,6,shade(P.ground,40));});
 coins.forEach(c=>{if(c.got)return;const s=Math.abs(Math.sin(c.t*4));ctx.fillStyle=P.item;ctx.beginPath();ctx.ellipse(c.x,c.y,9*s+2,9,0,0,7);ctx.fill();});
 foes.forEach(f=>{if(f.alive)sprite(f.kind.kind,f.x,f.y,f.w,f.h,f.kind.color,tAll,f.dir<0);});
 rect(flag.x,flag.y,5,90,'#ddd');ctx.fillStyle=P.accent;ctx.beginPath();ctx.moveTo(flag.x+5,flag.y);ctx.lineTo(flag.x+45,flag.y+15);ctx.lineTo(flag.x+5,flag.y+30);ctx.fill();
 if(pl.inv<=0||Math.floor(tAll*12)%2)sprite(D.hero.kind,pl.x,pl.y,pl.w,pl.h,D.hero.color,pl.vx?tAll:0,pl.face<0);ctx.restore();}
`;

const shooter = S`
let sh,bul,en,ebul,pw,wave,fireT,spawnT,shake;
function init(){sh={x:W/2-24,y:H-80,w:48,h:48,rapid:0,shield:0};bul=[];en=[];ebul=[];pw=[];wave=1;fireT=0;spawnT=0;shake=0;spawnWave();}
function spawnWave(){const n=6+wave*2;const boss=wave%5===0;if(boss){en.push({x:W/2-50,y:-100,w:100,h:90,hp:30+wave*4,boss:1,vx:90,kind:D.enemies[0],t:0,shoot:0});return;}
 for(let i=0;i<n;i++)en.push({x:60+(i%8)*85,y:-40-Math.floor(i/8)*60,w:38,h:38,hp:1+(wave>3?1:0),vx:0,t:i*.4,kind:D.enemies[i%D.enemies.length],base:60+(i%8)*85,shoot:rnd(1,4)});}
function update(dt){const sp=380;if(K.left())sh.x-=sp*dt;if(K.right())sh.x+=sp*dt;if(K.up())sh.y-=sp*dt*.7;if(K.down())sh.y+=sp*dt*.7;sh.x=clamp(sh.x,0,W-sh.w);sh.y=clamp(sh.y,H*.5,H-sh.h-6);
 fireT-=dt;if((K.act()||pointerDown)&&fireT<=0){fireT=sh.rapid>0?.1:.24;bul.push({x:sh.x+sh.w/2-3,y:sh.y,vy:-640});if(sh.rapid>0)bul.push({x:sh.x+sh.w/2-3,y:sh.y,vy:-640,vx:90},{x:sh.x+sh.w/2-3,y:sh.y,vy:-640,vx:-90});SFX.shoot();}
 sh.rapid-=dt;sh.shield-=dt;
 bul.forEach(b=>{b.y+=b.vy*dt;b.x+=(b.vx||0)*dt;});bul=bul.filter(b=>b.y>-20);
 const spd=1+wave*.08+D.difficulty*.06;
 en.forEach(e=>{e.t+=dt;if(e.boss){e.x+=e.vx*dt;if(e.x<20||e.x>W-e.w-20)e.vx*=-1;e.y=Math.min(40,e.y+60*dt);}else{e.y+=(28*spd)*dt;e.x=e.base+Math.sin(e.t*2)*50;}
  e.shoot-=dt;if(e.shoot<=0&&e.y>0){e.shoot=e.boss?.6:rnd(2.5,5)/spd;const n=e.boss?3:1;for(let i=0;i<n;i++)ebul.push({x:e.x+e.w/2,y:e.y+e.h,vy:200*spd,vx:(i-(n-1)/2)*70});}
  bul.forEach(b=>{if(!b.dead&&b.x>e.x&&b.x<e.x+e.w&&b.y>e.y&&b.y<e.y+e.h){b.dead=1;e.hp--;if(e.hp<=0){e.dead=1;score+=e.boss?500:20;SFX.hit();shake=e.boss?.4:.08;if(Math.random()<.12||e.boss)pw.push({x:e.x,y:e.y,type:Math.random()<.5?'rapid':'shield'});}}});
  if(!e.dead&&e.y+e.h>sh.y&&e.x<sh.x+sh.w&&e.x+e.w>sh.x&&e.y<sh.y+sh.h){e.dead=!e.boss;ouch();}
  if(e.y>H){e.dead=1;ouch();}});
 bul=bul.filter(b=>!b.dead);en=en.filter(e=>!e.dead);
 ebul.forEach(b=>{b.y+=b.vy*dt;b.x+=(b.vx||0)*dt;if(Math.abs(b.x-(sh.x+sh.w/2))<18&&Math.abs(b.y-(sh.y+sh.h/2))<20){b.dead=1;ouch();}});ebul=ebul.filter(b=>!b.dead&&b.y<H+20);
 pw.forEach(p=>{p.y+=90*dt;if(Math.abs(p.x-sh.x)<40&&Math.abs(p.y-sh.y)<40){p.dead=1;SFX.power();if(p.type==='rapid')sh.rapid=8;else sh.shield=6;}});pw=pw.filter(p=>!p.dead&&p.y<H);
 shake=Math.max(0,shake-dt);if(!en.length){wave++;level=wave;score+=50;SFX.win();spawnWave();}}
function ouch(){if(sh.shield>0)return;lives--;sh.shield=1.5;SFX.hit();shake=.25;if(lives<=0)endGame(false);}
let pointerDown=false;cv.addEventListener('pointerdown',()=>pointerDown=true);addEventListener('pointerup',()=>pointerDown=false);
cv.addEventListener('pointermove',e=>{if(state==='play'&&e.pointerType!=='mouse'||pointerDown){const p=pt(e);sh.x=clamp(p.x-sh.w/2,0,W-sh.w);}});
function draw(){ctx.save();if(shake>0)ctx.translate(rnd(-4,4)*shake*5,rnd(-4,4)*shake*5);bg(tAll*3);
 en.forEach(e=>sprite(e.kind.kind,e.x,e.y,e.w,e.h,e.kind.color,tAll,0,e.kind.kind==='ship'?Math.PI:0));
 if(en.some(e=>e.boss)){const b=en.find(e=>e.boss);rect(200,50,400,6,'#333');rect(200,50,400*b.hp/(30+wave*4),6,P.enemy);}
 bul.forEach(b=>rect(b.x,b.y,6,16,P.accent));ebul.forEach(b=>{ctx.fillStyle=P.enemy;ctx.beginPath();ctx.arc(b.x,b.y,5,0,7);ctx.fill();});
 pw.forEach(p=>{ctx.fillStyle=p.type==='rapid'?'#ffd166':'#4cc9f0';ctx.beginPath();ctx.arc(p.x,p.y,11,0,7);ctx.fill();text(p.type==='rapid'?'R':'S',p.x,p.y+5,13,'#000','center');});
 if(sh.shield>0){ctx.strokeStyle='#4cc9f0';ctx.lineWidth=3;ctx.beginPath();ctx.arc(sh.x+24,sh.y+24,34,0,7);ctx.stroke();}
 sprite(D.hero.kind==='ship'?'ship':D.hero.kind,sh.x,sh.y,sh.w,sh.h,D.hero.color,tAll);ctx.restore();}
`;

const runner = S`
let hero,obs,coins2,speed,dist,spawnT,gy;
function init(){gy=360;hero={x:110,y:gy-50,w:44,h:50,vy:0,duck:0,on:1};obs=[];coins2=[];speed=330+D.difficulty*30;dist=0;spawnT=1;}
function update(dt){dist+=speed*dt;speed+=8*dt;score=Math.floor(dist/10)+(score%1000===0?0:0);level=1+Math.floor(dist/3000);
 hero.duck=(K.down()&&hero.on)?1:0;const hh=hero.duck?28:50;
 hero.vy+=1900*dt;hero.y+=hero.vy*dt;if(hero.y+hh>=gy){hero.y=gy-hh;hero.vy=0;hero.on=1;}else hero.on=0;hero.h=hh;
 if((hit('up')||hit('act'))&&hero.on){hero.vy=-720;hero.on=0;SFX.jump();}
 spawnT-=dt;if(spawnT<=0){spawnT=rnd(.7,1.5)*(380/speed)*1.2+.35;const r=Math.random();
  if(r<.5)obs.push({x:W+20,y:gy-40,w:36,h:40,kind:D.enemies[0],air:0});else if(r<.8)obs.push({x:W+20,y:gy-80,w:44,h:34,kind:D.enemies[1]||D.enemies[0],air:1});else obs.push({x:W+20,y:gy-70,w:34,h:70,kind:D.enemies[0],air:0});
  if(Math.random()<.7)for(let i=0;i<4;i++)coins2.push({x:W+120+i*34,y:gy-rnd(60,120),t:0});}
 obs.forEach(o=>{o.x-=speed*dt;if(o.x+o.w>hero.x+8&&o.x<hero.x+hero.w-8&&o.y+o.h>hero.y+4&&o.y<hero.y+hero.h-2){o.x=-999;lives--;SFX.hit();if(lives<=0)endGame(false);}});
 coins2.forEach(c=>{c.x-=speed*dt;c.t+=dt;if(!c.got&&Math.abs(c.x-hero.x-22)<26&&Math.abs(c.y-hero.y-20)<32){c.got=1;dist+=150;SFX.coin();}});
 obs=obs.filter(o=>o.x>-100);coins2=coins2.filter(c=>c.x>-30&&!c.got);}
function draw(){bg(dist*.002);for(let i=0;i<6;i++){const x=((i*260-dist*.15)%1700+1700)%1700-200;ctx.fillStyle=shade(P.bg2,20);ctx.beginPath();ctx.moveTo(x,gy);ctx.lineTo(x+110,gy-110-(i%3)*30);ctx.lineTo(x+220,gy);ctx.fill();}
 rect(0,gy,W,H-gy,P.ground);rect(0,gy,W,6,shade(P.ground,45));for(let i=0;i<20;i++)rect(((i*60-dist)%W+W)%W,gy+20+(i%3)*14,26,3,shade(P.ground,-35));
 coins2.forEach(c=>{const s=Math.abs(Math.sin(c.t*5));ctx.fillStyle=P.item;ctx.beginPath();ctx.ellipse(c.x,c.y,8*s+2,8,0,0,7);ctx.fill();});
 obs.forEach(o=>sprite(o.kind.kind,o.x,o.y,o.w,o.h,o.kind.color,tAll,1));
 sprite(D.hero.kind,hero.x,hero.y,hero.w,hero.h,D.hero.color,hero.on?tAll:0);}
`;

const breakout = S`
let pad,balls,bricks,pups,widen;
function init(){pad={x:W/2-50,y:H-36,w:100,h:14};widen=0;balls=[{x:W/2,y:H-60,vx:180,vy:-300,stuck:1,r:7}];pups=[];bricks=[];
 const rows=4+Math.min(4,level),cols=10,bw=68,bh=22;for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){if(level>1&&(r+c)%7===3)continue;bricks.push({x:36+c*(bw+4),y:60+r*(bh+4),w:bw,h:bh,hp:r<Math.floor(level/2)?2:1,c:[P.enemy,'#ff9f43',P.accent,'#7bd88f','#4cc9f0','#b388ff','#f78fb3','#ffd166'][r%8]});}}
cv.addEventListener('pointermove',e=>{if(state==='play'){pad.x=clamp(pt(e).x-pad.w/2,0,W-pad.w);}});
function update(dt){const sp=520;if(K.left())pad.x-=sp*dt;if(K.right())pad.x+=sp*dt;pad.x=clamp(pad.x,0,W-pad.w);widen-=dt;const pw=widen>0?160:100;pad.w+=(pw-pad.w)*Math.min(1,dt*8);
 balls.forEach(b=>{if(b.stuck){b.x=pad.x+pad.w/2;b.y=pad.y-9;if(K.act()||hit('up')||pointerClicked){b.stuck=0;SFX.jump();}return;}
  const k=1+(level-1)*.07+D.difficulty*.04;b.x+=b.vx*dt*k;b.y+=b.vy*dt*k;if(b.x<b.r){b.x=b.r;b.vx*=-1;}if(b.x>W-b.r){b.x=W-b.r;b.vx*=-1;}if(b.y<b.r){b.y=b.r;b.vy*=-1;}
  if(b.vy>0&&b.y+b.r>pad.y&&b.y<pad.y+pad.h&&b.x>pad.x-4&&b.x<pad.x+pad.w+4){const o=(b.x-pad.x)/pad.w-.5;const s=Math.hypot(b.vx,b.vy);b.vx=o*s*1.5;b.vy=-Math.sqrt(Math.max(s*s-b.vx*b.vx,s*s*.4));SFX.coin();}
  for(const br of bricks){if(br.dead)continue;if(b.x+b.r>br.x&&b.x-b.r<br.x+br.w&&b.y+b.r>br.y&&b.y-b.r<br.y+br.h){br.hp--;if(br.hp<=0){br.dead=1;score+=10*level;if(Math.random()<.14)pups.push({x:br.x+br.w/2,y:br.y,t:Math.random()<.6?'wide':'multi'});}else score+=2;SFX.hit();const ox=Math.min(b.x+b.r-br.x,br.x+br.w-(b.x-b.r)),oy=Math.min(b.y+b.r-br.y,br.y+br.h-(b.y-b.r));if(ox<oy)b.vx*=-1;else b.vy*=-1;break;}}
  if(b.y>H+20)b.dead=1;});
 pointerClicked=false;balls=balls.filter(b=>!b.dead);if(!balls.length){lives--;SFX.hit();if(lives<=0){endGame(false);return;}balls=[{x:W/2,y:H-60,vx:180,vy:-300,stuck:1,r:7}];}
 bricks=bricks.filter(b=>!b.dead);
 pups.forEach(p=>{p.y+=140*dt;if(p.y>pad.y&&p.y<pad.y+30&&p.x>pad.x&&p.x<pad.x+pad.w){p.dead=1;SFX.power();if(p.t==='wide')widen=10;else{const b=balls[0];if(b&&!b.stuck)balls.push({...b,vx:-b.vx,stuck:0},{...b,vx:b.vx*.5,stuck:0});}}});pups=pups.filter(p=>!p.dead&&p.y<H);
 if(!bricks.length){level++;score+=100;SFX.win();if(level>8)endGame(true);else init();}}
let pointerClicked=false;cv.addEventListener('pointerdown',()=>pointerClicked=true);
function draw(){bg(tAll*.5);bricks.forEach(b=>{rr(b.x,b.y,b.w,b.h,4,b.hp>1?shade(b.c,-40):b.c);rect(b.x+3,b.y+2,b.w-6,3,'rgba(255,255,255,.25)');});
 pups.forEach(p=>{rr(p.x-14,p.y-8,28,16,8,p.t==='wide'?'#4cc9f0':'#ffd166');text(p.t==='wide'?'W':'x3',p.x,p.y+5,11,'#000','center');});
 rr(pad.x,pad.y,pad.w,pad.h,7,D.hero.color);sprite(D.hero.kind,pad.x+pad.w/2-9,pad.y-14,18,18,D.hero.color,tAll);
 balls.forEach(b=>{ctx.fillStyle=P.text;ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,7);ctx.fill();});}
`;

const memory = S`
let cards,first,second,lock,moves,timeLeft,cols,rows,cw,chh,ox,oy,streak;
function init(){const n=Math.min(D.grid||4,3+level)>=4?(level<2?4:level<4?4:6):4;cols=level<3?4:6;rows=level<2?3:4;if(level>=3)rows=4;if(level>=5){cols=6;rows=5;}
 const pairs=cols*rows/2|0;const syms=[];const kinds=['blob','robot','cat','ghost','alien','knight','bug','fish'];const cs=[D.hero.color,P.enemy,'#7bd88f','#4cc9f0','#b388ff','#ffd166'];
 for(let i=0;i<pairs;i++)syms.push({k:kinds[i%kinds.length],c:cs[(i/kinds.length|0)%cs.length+(i%2)]||cs[i%cs.length]});
 cards=[...syms,...syms].map((s,i)=>({s,up:0,done:0,flip:0}));for(let i=cards.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[cards[i],cards[j]]=[cards[j],cards[i]];}
 if(cards.length<cols*rows)cols=Math.ceil(cards.length/rows);
 cw=Math.min(100,(W-80)/cols-10);chh=Math.min(110,(H-120)/rows-10);ox=(W-cols*(cw+10)+10)/2;oy=70;first=second=null;lock=0;moves=0;streak=0;timeLeft=70+level*20-D.difficulty*5;}
cv.addEventListener('pointerdown',e=>{if(state!=='play'||lock)return;const p=pt(e);cards.forEach((c,i)=>{const x=ox+(i%cols)*(cw+10),y=oy+(i/cols|0)*(chh+10);if(!c.up&&!c.done&&p.x>x&&p.x<x+cw&&p.y>y&&p.y<y+chh){c.up=1;SFX.jump();if(!first)first=c;else{second=c;moves++;lock=.7;}}});});
function update(dt){timeLeft-=dt;if(timeLeft<=0){endGame(false);return;}
 if(second){lock-=dt;if(lock<=0){if(first.s===second.s){first.done=second.done=1;streak++;score+=20+streak*10;SFX.coin();}else{first.up=second.up=0;streak=0;SFX.hit();}first=second=null;lock=0;
  if(cards.every(c=>c.done)){score+=Math.floor(timeLeft)*3;level++;SFX.win();if(level>6)endGame(true);else init();}}}
 cards.forEach(c=>{c.flip+=((c.up||c.done?1:0)-c.flip)*Math.min(1,dt*14);});}
function draw(){bg(tAll*.3);text('Time '+Math.ceil(timeLeft),W-14,58,18,timeLeft<10?P.enemy:P.text,'right');text('Moves '+moves,14,58,18);if(streak>1)text('Streak x'+streak,W/2,58,18,P.accent,'center');
 cards.forEach((c,i)=>{const x=ox+(i%cols)*(cw+10),y=oy+(i/cols|0)*(chh+10);const sx=Math.abs(Math.cos(c.flip*Math.PI));ctx.save();ctx.translate(x+cw/2,y+chh/2);ctx.scale(Math.max(.05,sx),1);ctx.translate(-cw/2,-chh/2);
  if(c.flip>.5){rr(0,0,cw,chh,10,c.done?shade(P.bg2,20):'#f5f5ff');sprite(c.s.k,cw*.15,chh*.15,cw*.7,chh*.7,c.s.c,tAll);}else{rr(0,0,cw,chh,10,P.ground);rr(6,6,cw-12,chh-12,8,shade(P.ground,-30));text('?',cw/2,chh/2+10,30,P.accent,'center');}ctx.restore();});}
`;

const snake = S`
let sn,dir,nd,food,walls,acc,gs,gw,gh,stepT;
function init(){gs=25;gw=W/gs|0;gh=(H-50)/gs|0;sn=[{x:8,y:9},{x:7,y:9},{x:6,y:9}];dir={x:1,y:0};nd=dir;acc=0;stepT=Math.max(.06,.16-level*.012-D.difficulty*.008);walls=[];
 for(let i=0;i<Math.min(level*3,14);i++)walls.push({x:Math.floor(rnd(12,gw-2)),y:Math.floor(rnd(1,gh-1))});place();}
function place(){do{food={x:Math.floor(rnd(0,gw)),y:Math.floor(rnd(0,gh))};}while(sn.some(s=>s.x===food.x&&s.y===food.y)||walls.some(w=>w.x===food.x&&w.y===food.y));}
let sx0=0,sy0=0;cv.addEventListener('pointerdown',e=>{const p=pt(e);sx0=p.x;sy0=p.y;});cv.addEventListener('pointerup',e=>{if(state!=='play')return;const p=pt(e),dx=p.x-sx0,dy=p.y-sy0;if(Math.abs(dx)<20&&Math.abs(dy)<20)return;if(Math.abs(dx)>Math.abs(dy))turn(dx>0?1:-1,0);else turn(0,dy>0?1:-1);});
function turn(x,y){if(x===-dir.x&&y===-dir.y)return;nd={x,y};}
function update(dt){if(pressed.ArrowLeft||pressed.a)turn(-1,0);if(pressed.ArrowRight||pressed.d)turn(1,0);if(pressed.ArrowUp||pressed.w)turn(0,-1);if(pressed.ArrowDown||pressed.s)turn(0,1);
 acc+=dt;while(acc>=stepT){acc-=stepT;dir=nd;const h={x:(sn[0].x+dir.x+gw)%gw,y:(sn[0].y+dir.y+gh)%gh};
  if(sn.some(s=>s.x===h.x&&s.y===h.y)||walls.some(w=>w.x===h.x&&w.y===h.y)){lives--;SFX.hit();if(lives<=0){endGame(false);return;}init();return;}
  sn.unshift(h);if(h.x===food.x&&h.y===food.y){score+=10*level;SFX.coin();place();if(sn.length%8===0){level++;SFX.win();const keep=sn.slice();const sc=score;init();sn=keep;score=sc;}else stepT=Math.max(.05,stepT*.985);}else sn.pop();}}
function draw(){bg(tAll*.2);ctx.save();ctx.translate(0,50);for(let x=0;x<gw;x++)for(let y=0;y<gh;y++)if((x+y)%2)rect(x*gs,y*gs,gs,gs,'rgba(255,255,255,.04)');
 walls.forEach(w=>rr(w.x*gs+1,w.y*gs+1,gs-2,gs-2,4,P.ground));
 ctx.fillStyle=P.item;ctx.beginPath();ctx.arc(food.x*gs+gs/2,food.y*gs+gs/2,gs*.35+Math.sin(tAll*6)*2,0,7);ctx.fill();
 sn.forEach((s,i)=>{if(i===0)sprite(D.hero.kind==='ship'?'blob':D.hero.kind,s.x*gs-2,s.y*gs-2,gs+4,gs+4,D.hero.color,tAll,dir.x<0);else rr(s.x*gs+2,s.y*gs+2,gs-4,gs-4,6,shade(D.hero.color,-i%2*25));});ctx.restore();}
`;

const MAP = { platformer: [platformer, 'lr+a'], shooter: [shooter, 'lr+a'], runner: [runner, 'ud+a'], breakout: [breakout, 'lr+a'], memory: [memory, ''], snake: [snake, 'lr+ud'] };
const { build3d } = require('../templates3d/shell');
const THREE_D = ['voxel', 'raft', 'city'];
function build(design) {
  if (THREE_D.includes(design.genre)) return build3d(design, design.genre);
  const [script, pad] = MAP[design.genre] || MAP.platformer;
  return shell(design, script, pad);
}
module.exports = { build, GENRE_IDS: [...Object.keys(MAP), ...THREE_D] };
