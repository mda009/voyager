// 3.8.2: ships glide at a measured speed between host updates instead of surging after each one (the stutter reported 14 Dec).
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {Motion} from '../../race-motion.js';
const root=new URL('../../',import.meta.url),read=f=>readFileSync(new URL(f,root),'utf8');
// A host that ticks about ten times a second, read about five times a second, drawn at `fps`.
function drive(fps,seconds,speedAt=()=>1){let s=7;const rnd=()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296;};
  const base=1/159,m=new Motion(1),dt=1/fps,speeds=[],gaps=[];let p=0,tick=0,nextTick=.1,nextPoll=.05,T=0,sample={p:0,at:0},last=0;
  for(let f=0;f<fps*seconds;f++){T+=dt;
    while(nextTick<=T){p+=base*speedAt(nextTick)*(nextTick-tick);tick=nextTick;nextTick+=.1+(rnd()-.5)*.03;}
    while(nextPoll<=T){sample={p:Math.round(p*1e6)/1e6,at:tick};nextPoll+=.2+(rnd()-.5)*.05;}
    const n=m.step(0,sample.p,sample.at,T,dt);if(T>4){speeds.push((n-last)/dt/base);gaps.push(p+base*speedAt(T)*(T-tick)-n);}last=n;}
  return {speeds,gaps,end:last,truth:p};}
test('a ship at steady speed moves at steady speed on screen, at 60 and at 30 frames a second',()=>{
  for(const fps of [60,30]){const {speeds,gaps}=drive(fps,40);
    assert.ok(Math.min(...speeds)>.93&&Math.max(...speeds)<1.07,fps+' fps: speed stays within 7% (was 0.5x to 1.7x): '+Math.min(...speeds).toFixed(2)+'..'+Math.max(...speeds).toFixed(2));
    assert.ok(Math.max(...gaps.map(Math.abs))*4500<3,fps+' fps: never more than 3 track units from the host position');}
});
test('it follows a boost and a stall, never runs backwards and never passes the line early',()=>{
  const {speeds,gaps,end,truth}=drive(60,40,t=>t>12&&t<17?1.7:t>24&&t<27.5?0:1);
  assert.ok(Math.min(...speeds)>=0,'never backwards');
  assert.ok(Math.max(...speeds)<2,'a boost does not overshoot wildly');
  assert.ok(Math.abs(end-truth)*4500<3,'back on the host position afterwards');
  assert.ok(Math.max(...gaps.map(Math.abs))*4500<25,'within a few ship lengths through the changes');
  const m=new Motion(1);m.step(0,.99,10,10,.016);let v=0;for(let i=1;i<=200;i++)v=m.step(0,Math.min(1,.99+i*.0002),10+i*.1,10+i*.1,.1);assert.equal(v<=1,true);assert.ok(v>.999);
});
test('a jump up the track (wormhole) is closed smoothly, and a new race starts from its own positions',()=>{
  const m=new Motion(2);let t=0,p=.2,v=0;for(let i=0;i<300;i++){t+=1/60;if(i%12===0)p+=.0013;v=m.step(0,p,Math.floor(t*5)/5,t,1/60);}
  p+=.07;const before=v;let maxStep=0;for(let i=0;i<300;i++){t+=1/60;if(i%12===0)p+=.0013;const n=m.step(0,p,Math.floor(t*5)/5,t,1/60);maxStep=Math.max(maxStep,n-v);v=n;}
  assert.ok(Math.abs(v-p)<.004,'caught up');assert.ok(maxStep<.07/20,'not in one jump');assert.ok(v>before);
  assert.equal(m.step(0,.01,t+1,t+1,1/60),.01,'a restart snaps back');m.clear();assert.equal(m.step(1,.5,1,1,1/60),.5);
});
test('the host says when the positions were worked out, with finer steps',()=>{
  const src=read('Voyager_Versus/local/race.mjs');assert.match(src,/at:r\.phase==='race'\?r\.tickAt\|\|now:now/);assert.match(src,/p:Math\.round\(m\.p\*1e6\)\/1e6,f:/);
});
test('the overlay uses it: motion module, steady camera subject, graphics layer repainted only on change',()=>{
  const d=read('race-3d.js'),o=read('race-overlay.js'),h=read('Voyager_Race_Overlay.html');
  assert.match(d,/import \{Motion\} from '\.\/race-motion\.js'/);assert.match(d,/sp_\[i\]=motion\.step\(i,m\.p,atS,nowS,dt,!!stall\)/);assert.ok(!d.includes('Math.min(1,dt*3.2)'));
  assert.match(d,/raw\[leadI\]-raw\[cam\.sub\]>\.004/);
  assert.match(o,/if\(key!==hudKey\)\{hudKey=key;g\.setTransform/);assert.ok(!o.includes('drawImage(hudC'),'3.9.6: the graphics canvas is not copied to the screen every frame');assert.match(o,/race-3d\.js\?v=3\.13\.0/);assert.match(h,/race-overlay\.js\?v=3\.13\.0/);
});

test('3.9.6 a late reading from the host does not hitch the field: ships glide on for up to 1.5 s',()=>{
  const m=new Motion(1),base=1/159,dt=1/60;let T=0,p=0,v=0,last=0;
  for(let i=0;i<600;i++){T+=dt;p+=base*dt;if(i%12===0)v=m.step(0,p,T,T,dt);else v=m.step(0,m.tp[0],m.tAt[0],T,dt);last=v;}
  const heldP=m.tp[0],heldAt=m.tAt[0],speeds=[];
  for(let i=0;i<60;i++){T+=dt;p+=base*dt;const n=m.step(0,heldP,heldAt,T,dt);speeds.push((n-last)/dt/base);last=n;} // one second with no new reading
  assert.ok(Math.min(...speeds)>.9&&Math.max(...speeds)<1.1,'speed held through the gap: '+Math.min(...speeds).toFixed(2)+'..'+Math.max(...speeds).toFixed(2));
  assert.ok(Math.abs(p-last)*4500<3,'and the ship is where the host will say it is');
  for(let i=0;i<300;i++){T+=dt;last=m.step(0,heldP,heldAt,T,dt);}const stopped=last;T+=dt;assert.ok(m.step(0,heldP,heldAt,T,dt)-stopped<base*dt*.05,'a host silent for several seconds: the ship rolls to a stop');
});
test('3.9.6 every racer of a 50-ship race has a ship, and a ship is given up when its racer leaves the list',()=>{
  const d=read('race-3d.js'),o=read('race-overlay.js'),h=read('Voyager_Race_Overlay.html'),host=read('Voyager_Versus/local/race.mjs');
  assert.match(d,/export const LAPS=3,MAX=64,HALF=11;/);assert.match(host,/pack:all\.slice\(0,64\)\.map\(/);
  assert.match(d,/i=free\.length\?free\.pop\(\):shown<MAX\?shown\+\+:-1;if\(i<0\)continue;/);
  assert.match(d,/if\(lastSeen\[i\]!==frameNo\)\{slot\.delete\(n\);nOf\[i\]=-1;names\[i\]='';raw\[i\]=-1;ships\.setMatrixAt\(i,gone\);free\.push\(i\);\}/);
  assert.match(d,/IcosahedronGeometry\(1,2\)/);assert.match(d,/get half\(\)\{return half;\}/);
  assert.match(o,/if\(scene&&\(fps30\|\|scene\.half\)\)\{skip=!skip;if\(skip\)\{owed\+=frameMs;return;\}frameMs\+=owed;owed=0;\}/);
  assert.match(o,/el\.style\.transform='translate\('/);assert.match(h,/<div id="tags" aria-hidden="true">/);assert.match(o,/Number\(q\.get\('racers'\)\)/);
});
