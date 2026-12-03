import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Payer} from '../local/payer.mjs';

const dir=()=>mkdtemp(join(tmpdir(),'voyager-payer-'));
function fakeCommunity(rows){const payouts={};return {rows,payouts,payKey:(w,m,k)=>w+'|'+m+'|'+k,payables(){return rows.map(r=>({...r,status:payouts[w(r)]?.status||r.status||'owed'}));},recordPayout({week,missionId,key,status,note}){payouts[week+'|'+missionId+'|'+key]={status,note};return {ok:true};}};function w(r){return r.week+'|'+r.missionId+'|'+r.key;}}

test('Auto-pay: every owed, payable row is previewed and applied through the Points Ledger, then marked paid with the reason',async()=>{
  let now=1000;let n=0;const sent=[];let answer=null;
  const c=fakeCommunity([
    {week:100,missionId:'muster-1',key:'twitch:1',name:'Nova',reward:2,title:'Daily muster',label:'Muster',scope:'engage',payable:true},
    {week:100,missionId:'boss',key:'twitch:2',name:'Rook',reward:100,title:'Dreadnought victory',label:'Dreadnought',scope:'boss',payable:true},
    {week:100,missionId:'m1',key:'twitch:3',name:'NoAccount',reward:25,title:'Mission',label:'this week',scope:'week',payable:false},
    {week:100,missionId:'g1',key:'twitch:4',name:'Later',reward:500,title:'Goal',label:'Christmas',scope:'season',payable:false,status:'accruing'}]);
  const p=new Payer({dataDir:await dir(),community:c,now:()=>now,uuid:()=>'q'+(++n),run:async a=>{sent.push(a);answer=a;setTimeout(()=>p.resolve(a.pointsOperation==='admin_preview'?{type:'voyager.points.v1',requestId:a.requestId,ok:true,planId:'plan-'+a.requestId}:{type:'voyager.points.v1',requestId:a.requestId,ok:true,operation:'admin_apply'}),1);return {ok:true};}});
  await p.load();assert.equal(p.view().pending,2,'two rows are payable and owed');assert.equal(p.view().pendingPoints,102);
  const r=await p.tick({connected:true});assert.equal(r.paid,2);assert.equal(r.failed,0);
  assert.equal(sent.length,4);assert.equal(sent[0].pointsOperation,'admin_preview');assert.equal(sent[0].adminUserKey,'twitch:1');assert.equal(sent[0].adminDelta,'2');assert.match(sent[0].adminReason,/Daily muster \(Muster\)/);
  assert.equal(sent[1].pointsOperation,'admin_apply');assert.equal(sent[1].adminPlanId,'plan-q1');assert.equal(sent[1].adminConfirm,'APPLY');
  assert.match(sent[2].adminReason,/Voyager Dreadnought: Dreadnought victory/);
  assert.equal(c.payouts['100|muster-1|twitch:1'].status,'paid');assert.match(c.payouts['100|muster-1|twitch:1'].note,/Auto-paid/);assert.equal(c.payouts['100|boss|twitch:2'].status,'paid');
  assert.equal(c.payouts['100|m1|twitch:3'],undefined,'no points account: left for the streamer');assert.equal(c.payouts['100|g1|twitch:4'],undefined,'accruing goals wait for the run to end');
  assert.equal(await p.tick({connected:true}),null,'nothing left');assert.equal(p.view().pending,0);assert.equal(p.view().history.length,2);
});

test('Auto-pay: a refused row is marked failed with the reason and retried after 10 minutes; a dead Streamer.bot stops the run; it can be switched off',async()=>{
  let now=5000;let n=0;let mode='refuse';const sent=[];
  const c=fakeCommunity([{week:1,missionId:'a',key:'twitch:1',name:'A',reward:10,title:'T',label:'L',scope:'week',payable:true},{week:1,missionId:'b',key:'twitch:2',name:'B',reward:10,title:'T',label:'L',scope:'week',payable:true}]);
  const p=new Payer({dataDir:await dir(),community:c,now:()=>now,uuid:()=>'r'+(++n),run:async a=>{sent.push(a);if(mode==='down')return {ok:false,message:'Voyager is not connected to Streamer.bot.'};setTimeout(()=>p.resolve(mode==='refuse'?{requestId:a.requestId,ok:false,error:'Unknown user.'}:a.pointsOperation==='admin_preview'?{requestId:a.requestId,ok:true,planId:'p'}:{requestId:a.requestId,ok:true}),1);return {ok:true};}});
  let r=await p.tick({connected:true});assert.equal(r.failed,2);assert.equal(c.payouts['1|a|twitch:1'].status,'failed');assert.match(c.payouts['1|a|twitch:1'].note,/Unknown user/);
  assert.equal(p.view().pending,0,'not retried straight away');now+=RETRY();assert.equal(p.view().pending,2,'retried after 10 minutes');
  mode='down';sent.length=0;r=await p.tick({connected:true});assert.equal(r.failed,1,'stops after the first row when Streamer.bot cannot be reached');assert.equal(sent.length,1);
  now+=RETRY();mode='ok';r=await p.tick({connected:true});assert.equal(r.paid,2);
  assert.equal(await p.tick({connected:false}),null,'offline: nothing');
  p.configure({enabled:false});assert.equal(p.view().enabled,false);await p.saving;const again=await new Payer({dataDir:p.dataDir,community:c,now:()=>now}).load();assert.equal(again.enabled,false,'the switch persists');
  function RETRY(){return 10*60*1000+1;}
});

test('2.48.1 a reward is paid once: the Dreadnought MVP ("<fight>-mvp") is recorded under the name it is looked up by, and is never paid twice in a session even if the books fail',async()=>{
  const {Community}=await import('../local/community.mjs');
  let now=Date.UTC(2026,11,3,8);const c=await new Community({dataDir:await dir(),now:()=>now}).load();
  c.receive([{key:'twitch:1',name:'NebulaKnight',login:'nebulaknight',capturedIn:10}]);
  c.setBoss(()=>[{id:1794904774371,title:'The Dreadnought defeated',reward:100,pilots:[{key:'twitch:1',name:'NebulaKnight',platform:'twitch'}]},{id:'1794904774371-mvp',title:'The Dreadnought MVP · 1,770 damage',reward:50,pilots:[{key:'twitch:1',name:'NebulaKnight',platform:'twitch'}]}]);
  let n=0,applied=0;const p=new Payer({dataDir:await dir(),community:c,now:()=>now,uuid:()=>'q'+(++n),run:async a=>{if(a.pointsOperation==='admin_apply')applied++;setTimeout(()=>p.resolve({type:'voyager.points.v1',requestId:a.requestId,ok:true,planId:'plan-'+a.requestId,operation:a.pointsOperation}),1);return {ok:true};}});
  await p.load();assert.equal((await p.tick({connected:true})).paid,2);assert.equal(applied,2);
  assert.deepEqual(c.payables().filter(x=>x.scope==='boss').map(x=>x.status),['paid','paid'],'both are on the books as paid');
  assert.ok(c.state.payouts['1794904774371-mvp|boss|twitch:1'],'under its real name');assert.equal(Object.keys(c.state.payouts).some(k=>k.startsWith('null|')),false);assert.doesNotMatch(c.state.payouts['1794904774371-mvp|boss|twitch:1'].note,/Invalid Date/);
  for(let i=0;i<5;i++){now+=11*60000;assert.equal(await p.tick({connected:true}),null,'nothing more to pay, ever');}assert.equal(applied,2);
  // A long mission id is no longer cut short when it is recorded.
  const at=now; c.extraPayables=()=>[{missionId:'versus-stage-d117c42f-2bed-4bc1-a216-90d458b6ade8_0',title:'Versus stage bonus',reward:5,key:'twitch:1',name:'NebulaKnight',platform:'twitch',week:at,scope:'versus',label:'Versus'}];
  assert.equal((await p.tick({connected:true})).paid,1);now+=11*60000;assert.equal(await p.tick({connected:true}),null);assert.equal(applied,3);
  assert.throws(()=>c.recordPayout({week:undefined,missionId:'boss',key:'twitch:1',status:'paid'}),/cannot be identified/);
  // Even if the books cannot be written, the same row is not paid again by this running app.
  const broken={payKey:(w,m,k)=>w+'|'+m+'|'+k,payables:()=>[{week:'x-mvp',missionId:'boss',key:'twitch:2',name:'OrbitOtter',reward:50,title:'MVP',scope:'boss',payable:true,status:'owed'}],recordPayout(){throw new Error('disk full');},isPaid:()=>false};
  let hits=0;const p2=new Payer({dataDir:await dir(),community:broken,now:()=>now,uuid:()=>'z'+(++n),run:async a=>{if(a.pointsOperation==='admin_apply')hits++;setTimeout(()=>p2.resolve({type:'voyager.points.v1',requestId:a.requestId,ok:true,planId:'plan',operation:a.pointsOperation}),1);return {ok:true};}});
  await p2.load();await p2.tick({connected:true});for(let i=0;i<4;i++){now+=11*60000;await p2.tick({connected:true});}assert.equal(hits,1);
});

test('2.50.0 guard: a reward is not paid twice even after a restart and lost books; daily limits hold the rest; a check can pause auto-pay',async()=>{
  let now=Date.parse('2026-12-05T10:00:00Z'),n=0,applied=[];const dataDir=await dir();
  let rows=[{week:'f1-mvp',missionId:'boss',key:'twitch:1',name:'NebulaKnight',reward:50,title:'The Dreadnought MVP · 1,770 damage',scope:'boss',payable:true,status:'owed'}];
  // books that never remember (the 2.48.0 fault): every row looks owed for ever
  const amnesiac={payKey:(w,m,k)=>w+'|'+m+'|'+k,payables:()=>rows.map(r=>({...r})),recordPayout(){},isPaid:()=>false};
  const make=async()=>{const p=new Payer({dataDir,community:amnesiac,now:()=>now,uuid:()=>'g'+(++n),run:async a=>{if(a.pointsOperation==='admin_apply')applied.push(a.adminPlanId);setTimeout(()=>p.resolve({type:'voyager.points.v1',requestId:a.requestId,ok:true,planId:'plan',operation:a.pointsOperation}),1);return {ok:true};}});return p.load();};
  let p=await make();assert.equal((await p.tick({connected:true})).paid,1);await p.saving;
  for(let i=0;i<3;i++){now+=11*60000;p=await make();const r=await p.tick({connected:true});assert.equal(r.paid,0,'a fresh start does not pay it again');}
  assert.equal(applied.length,1);assert.equal(p.view().stopped[0].name,'NebulaKnight');
  // two separate rewards with the same wording (two identical crew surges) are both paid, a third is not
  const surge=k=>({week:now,missionId:'surge-'+k,key:'twitch:2',name:'OrbitOtter',reward:100,title:'Crew surge x1.5: 200 bits',scope:'surge',label:'Crew surge 5/12/2026',payable:true,status:'owed'});
  rows=[surge('a'),surge('b')];now+=11*60000;p=await make();assert.equal((await p.tick({connected:true})).paid,2);now+=11*60000;p=await make();assert.equal((await p.tick({connected:true})).paid,0);assert.equal(applied.length,3);
  // daily limits: over the member's limit it is held, not paid, and stays owed
  p=await make();p.configure({memberDayLimit:300,dayLimit:0});rows=[{week:now,missionId:'big',key:'twitch:2',name:'OrbitOtter',reward:150,title:'Fleet Gifter',scope:'week',payable:true,status:'owed'},{week:now,missionId:'ok',key:'twitch:3',name:'AuroraFox',reward:150,title:'Fleet Gifter',scope:'week',payable:true,status:'owed'}];
  now+=11*60000;let r=await p.tick({connected:true});assert.equal(r.paid,1,'AuroraFox is paid; OrbitOtter already had 200 today');assert.deepEqual(p.view().held.map(h=>[h.name,h.why]),[['OrbitOtter','member']]);assert.equal(p.view().paidToday,400);
  p.configure({memberDayLimit:0,dayLimit:450});now+=11*60000;await p.tick({connected:true});assert.deepEqual(p.view().held.map(h=>h.why),['day'],'the limit for everyone together');
  now+=24*3600000;p.configure({dayLimit:15000});assert.equal((await p.tick({connected:true})).paid,1,'a new day, and it was still owed');
  // a check can switch auto-pay off; it stays off, with the reason, until you switch it back on
  assert.equal(p.pause('The points check found 1 reward paid too often.'),true);await p.saving;const q=await make();assert.equal(q.view().enabled,false);assert.match(q.view().pausedBy,/paid too often/);assert.equal(await q.tick({connected:true}),null);assert.equal(q.pause('again'),false);
  q.configure({enabled:true});assert.equal(q.view().pausedBy,'');
});
