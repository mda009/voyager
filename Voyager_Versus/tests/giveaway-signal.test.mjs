import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url),root=new URL('../../',import.meta.url);
const S=require('../../giveaway-signal-model.js'),M=require('../../wheel-assets/wheel-model.js'),Q=require('../../giveaway-sequence-model.js');

test('3.6.0 Signal lock: the board only ever thins, ends on one, and the winner is never dropped',()=>{
  for(const n of [1,2,3,4,7,12,40,333,5000]){let prev=n;for(let u=0;u<=1.0001;u+=.005){const v=S.left(n,u);assert.ok(v<=prev&&v>=1&&v<=n,n+' at '+u);prev=v;}
    assert.equal(S.left(n,0),n);assert.equal(S.left(n,S.ONE),1);if(n>=3){assert.equal(S.left(n,.82),3);assert.equal(S.left(n,.86),2);}}
  for(const mode of ['chat','tickets'])for(const size of [12]){
    const state=Q.wheelState(Q.previewState(mode,1e12)),view=M.phase(state,1e12+Q.LEAD+1000);assert.equal(view.visible,true);assert.equal(view.duration,30000);
    const p=view.plan,l=S.layout(p);assert.equal(l.n,size);assert.ok(!l.order.includes(p.index));assert.ok(l.board.includes(p.index));assert.equal(new Set(l.board).size,l.board.length);assert.equal(l.hidden,0);
    for(let u=0;u<=1;u+=.01){assert.equal(S.gone(l,p.index,u),false);assert.equal(l.board.filter(i=>!S.gone(l,i,u)).length,S.left(l.n,u));}
    const tk=S.ticks(view.duration);assert.ok(tk.length>80&&tk.at(-1)<view.duration*S.ONE);for(let ms=0;ms<view.duration*S.ONE;ms+=250){const r=S.reel(l,p,tk,ms,view.duration);assert.equal(r.count,S.left(l.n,ms/view.duration));assert.equal(S.gone(l,r.index,ms/view.duration),false,'the decoder only shows names still on the board');}
  }
});

test('3.6.0 Signal lock: a large pool lists 32 names with the winner among them; the same draw always plays the same way',()=>{
  const pool=Array.from({length:500},(_,i)=>({key:'twitch:'+i,name:'Entrant'+i,weight:1+i%9})),plan={pool,index:377,draw:{id:'draw-A'}};
  const a=S.layout(plan),b=S.layout(plan),c=S.layout({...plan,draw:{id:'draw-B'}});assert.deepEqual(a.board,b.board);assert.deepEqual(a.order,b.order);assert.notDeepEqual(a.order,c.order);
  assert.equal(a.board.length,32);assert.ok(a.board.includes(377));assert.equal(a.hidden,468);assert.equal(a.total,pool.reduce((s,u)=>s+u.weight,0));
  const drops=a.board.filter(i=>i!==377).map(i=>a.rank[i]).sort((x,y)=>x-y);assert.ok(drops[0]<40&&drops.at(-1)>460,'listed names drop off through the whole draw, not all at once');
  assert.equal(S.decoded('CometRider',S.ONE),0);assert.equal(S.decoded('CometRider',S.DECODED),10);assert.ok(S.decoded('CometRider',.92)>0&&S.decoded('CometRider',.92)<10);assert.ok(S.LOCK<1);
});

test('3.6.0 the sequence shows the Signal lock by default and keeps the wheel behind ?draw=wheel',async()=>{
  const player=await readFile(new URL('giveaway-sequence-player.js',root),'utf8'),page=await readFile(new URL('Voyager_Giveaway_Sequence.html',root),'utf8'),signal=await readFile(new URL('giveaway-signal.js',root),'utf8');
  assert.match(player,/get\('draw'\)==='wheel'\?'wheel':'signal'/);assert.match(player,/Voyager_Giveaway_Signal\.html\?embedded=1/);assert.match(player,/Voyager_Giveaway_Wheel\.html\?embedded=1/);assert.match(player,/active:style==='wheel'&&/);
  assert.doesNotMatch(page,/src="Voyager_Giveaway_Wheel/);assert.match(signal,/voyager\.wheel\.preview\.v1/);assert.match(signal,/voyager\.wheel\.preview\.ready\.v1/);
  assert.doesNotMatch(signal,/Math\.random/,'nothing random: the animation plays to the saved draw');
  assert.match(player,/location\.reload\(\)/,'3.6.2: reloads itself after an update, only while hidden');assert.match(player,/dataset\.phase==='hidden'\)location\.reload/);
  // Every live sequence (group, chat, ticketed, leaderboard panel, test reveal) is hosted by the one sequence page.
  for(const f of ['giveaway-sequence-overlay.js','ticket-giveaway-overlay.js','leaderboard-panel.js'])assert.match(await readFile(new URL(f,root),'utf8'),/Voyager_Giveaway_Sequence\.html/);
  const test=Q.wheelState({schema:1,revision:3,view:'reveal',reveal:{id:'t',at:1e12,winner:'MDA009 · TEST',title:'TEST REVEAL',sequenceVersion:2,test:true}}),view=M.phase(test,1e12+Q.LEAD+5000);assert.equal(view.visible,true,'the test reveal plays the draw');assert.equal(view.plan.pool[view.plan.index].name,'MDA009 · TEST');assert.ok(S.layout(view.plan).board.includes(view.plan.index));
  for(const f of ['giveaway-sequence-overlay.js','ticket-giveaway-overlay.js','leaderboard-panel.js'])assert.match(await readFile(new URL(f,root),'utf8'),/\?draw=wheel/);
});
