import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Pacer,LEVELS} from '../../game-pacer.js';

const run=(p,frames,dt,work=2)=>{let l=p.level;for(let i=0;i<frames;i++)l=p.push(typeof dt==='function'?dt(i):dt,work);return l;};
test('Battleship 3D keeps full resolution while frames arrive steadily, at 60 or at 30 a second (OBS browser sources often run at 30)',()=>{
  assert.equal(run(new Pacer(),1200,16.7),0);assert.equal(run(new Pacer(),1200,33.3),0);
  assert.equal(run(new Pacer(),1200,i=>16.7+(i%50===0?17:0)),0,'an occasional late frame is not a reason to drop');
});
test('it steps the resolution down when frames stutter, run very slowly or cost too much, one level at a time, and never when pinned',()=>{
  const stutter=i=>i%4===0?34:16.7;
  let p=new Pacer();assert.equal(run(p,120+180,stutter),1,'two bad windows in a row');assert.equal(LEVELS[1].name,'medium');
  assert.equal(run(p,60+180,stutter),2);assert.equal(run(p,2000,stutter),2,'never below the lowest level');
  p=new Pacer();assert.equal(run(p,120+90,stutter),0,'one bad window alone is forgiven');assert.equal(run(p,180,16.7),0);
  assert.equal(run(new Pacer(),300,55),1,'under about 22 frames a second');assert.equal(run(new Pacer(),300,16.7,14),1,'the page itself is taking too long');
  assert.equal(run(new Pacer({level:0,pinned:true}),3000,stutter),0);
});
test('the overlay loads the 3D sea with the release number, keeps the flat board as a fallback, and draws nothing while idle',async()=>{
  const root=new URL('../../',import.meta.url),version=JSON.parse(await readFile(new URL('package.json',root),'utf8')).version,html=await readFile(new URL('Voyager_Battleship_Overlay.html',root),'utf8');
  assert.ok(html.includes("from './battleship-3d.js?v="+version+"'"),'battleship-3d.js?v= must be '+version);assert.match(html,/sea=null;\}\}/);assert.match(html,/if\(S&&!aside\)\{hud\(S,now\);if\(sea\)draw3d/);
  const js=await readFile(new URL('battleship-3d.js',root),'utf8');assert.match(js,/renderer\.compile\(scene,camera\)/);assert.ok(!/https?:\/\//.test(js),'no outside files');
  for(const f of ['Voyager_Bounty_Overlay.html','Voyager_Prospect_Overlay.html']){const h=await readFile(new URL(f,root),'utf8');assert.match(h,/game-pacer\.js|bounty-3d\.js/,f+' uses the shared pacing');}assert.ok((await readFile(new URL('Voyager_Bounty_Overlay.html',root),'utf8')).includes("from './bounty-3d.js?v="+version+"'"));
});

test('2.55.0 cinematic camera: it is never still, eases into a shot and back, shakes and settles, and allocates nothing while held',async()=>{
  const {CineCam,orbitFrom}=await import('../../game-pacer.js');
  const base=orbitFrom([-20.6,110,169.2],[-4,0,-5]);assert.ok(Math.abs(base.dist-207)<1);assert.ok(Math.abs(base.az+.095)<.01);
  const c=new CineCam(base,{shake:1});const at0=[c.x,c.y,c.z];assert.ok(Math.abs(Math.hypot(c.x+4,c.y,c.z+5)-base.dist)<base.dist*.06,'starts on its orbit');
  let moved=0,maxStep=0,px=c.x,pz=c.z;for(let i=0;i<600;i++){c.update(1/60);const st=Math.hypot(c.x-px,c.z-pz);maxStep=Math.max(maxStep,st);moved+=st;px=c.x;pz=c.z;}
  assert.ok(moved>8,'ten seconds of drift moves the camera');assert.ok(maxStep<.2,'but smoothly: no jumps');
  // a hit: leans in towards the square, then returns by itself
  const before=Math.hypot(c.x-c.tx,c.y-c.ty,c.z-c.tz);assert.equal(c.shot('hit',{look:[40,0,30],pull:.34,dist:.9,ease:3},1.3,1),true);
  for(let i=0;i<60;i++)c.update(1/60);assert.equal(c.shotName,'hit');assert.ok(c.tx>5,'the aim moved towards the hit');assert.ok(Math.hypot(c.x-c.tx,c.y-c.ty,c.z-c.tz)<before*.95,'and the camera is closer');
  for(let i=0;i<300;i++)c.update(1/60);assert.equal(c.shotName,'');assert.ok(Math.abs(c.tx+4)<3,'back on the board');
  // rank: a sinking is not interrupted by an ordinary hit; the same shot asked again is only extended
  c.shot('sunk',{dist:.74},3,2);assert.equal(c.shot('hit',{dist:.9},1.3,1),false);assert.equal(c.shotName,'sunk');const s=c.s;c.shot('sunk',{dist:.74},3,2);assert.equal(c.s,s,'held in place: no new object');
  // a held orbit keeps turning, and unwinds when it ends
  const o=new CineCam(base);const a0=o.c.az;for(let i=0;i<300;i++){o.shot('win',{spin:.06,ease:.7},.5,3);o.update(1/60);}assert.ok(o.c.az-a0>.15,'five seconds of orbit');
  // a kick shakes and dies away; the camera never goes under the floor
  const k=new CineCam(base,{shake:2,az:0,el:0,dist:0,look:0});k.update(1/60);const rest=[k.x,k.y,k.z];k.kick(1);k.update(1/60);assert.ok(Math.hypot(k.x-rest[0],k.y-rest[1],k.z-rest[2])>.01);for(let i=0;i<240;i++)k.update(1/60);assert.ok(Math.hypot(k.x-rest[0],k.y-rest[1],k.z-rest[2])<.01);assert.equal(k.shake,0);
  const low=new CineCam(base,{minEl:.2});low.shot('dive',{el:-2},5,1);for(let i=0;i<300;i++)low.update(1/60);assert.ok(low.y>base.dist*.15,'kept above the water');
  const j=new CineCam(base);j.jump({az:-.55,el:-.3,dist:1.5});j.update(0);assert.ok(Math.hypot(j.x+4,j.y,j.z+5)>base.dist*1.3,'an establishing move starts far out');for(let i=0;i<900;i++)j.update(1/60);assert.ok(Math.hypot(j.x+4,j.y,j.z+5)<base.dist*1.1,'and settles in');
  for(const f of ['battleship-3d.js','bounty-3d.js','Voyager_Prospect_Overlay.html'])assert.match(await readFile(new URL('../../'+f,import.meta.url),'utf8'),/CineCam/);
});
