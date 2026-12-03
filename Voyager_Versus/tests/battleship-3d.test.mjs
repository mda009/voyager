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
