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
  mode='down';sent.length=0;r=await p.tick({connected:true});assert.equal(r.failed,0,'3.11.0: Streamer.bot being down is not this row\'s failure');assert.equal(r.waiting,2,'both rows stay owed');assert.equal(sent.length,1,'stops after the first row when Streamer.bot cannot be reached');assert.match(p.view().waitWhy,/Waiting for Streamer\.bot/);assert.equal(await p.tick({connected:true}),null,'and waits a minute before trying again');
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

// ---- 3.11.0 payment review ----
const row=(i,o={})=>({week:100,missionId:'muster-'+i,key:'twitch:'+i,name:'Pilot'+i,reward:2,title:'Daily muster',label:'18 Dec',scope:'engage',payable:true,...o});
function ledgerBot(p,{sent,lose=()=>false,applied=new Set(),refuse=null}){return async a=>{sent.push(a);const op=a.pointsOperation;
  if(refuse&&op==='admin_preview'){setTimeout(()=>p.resolve({requestId:a.requestId,ok:false,error:refuse()}),1);return {ok:true};}
  if(op==='admin_preview'){setTimeout(()=>p.resolve({requestId:a.requestId,ok:true,planId:'plan'+a.adminUserKey.replace(/\D/g,'')}),1);return {ok:true};}
  if(op==='admin_apply'){applied.add(a.adminPlanId);if(lose(a))return {ok:false,message:'No answer from the Points Ledger in 150 s.'};setTimeout(()=>p.resolve({requestId:a.requestId,ok:true,operation:'admin_result'}),1);return {ok:true};}
  if(op==='admin_status'){setTimeout(()=>p.resolve(applied.has(a.adminPlanId)?{requestId:a.requestId,ok:true,operation:'admin_result',status:'completed'}:{requestId:a.requestId,ok:true,operation:'admin_status',status:'not_started'}),1);return {ok:true};}
  return {ok:true};};}
test('3.11.0 a reward already in the ledger is marked paid and no points move, even with no record of having paid it',async()=>{
  let now=50000,n=0;const sent=[],c=fakeCommunity([row(1),row(2)]);
  const ledger=async()=>[{key:'twitch:1',delta:2,label:'Voyager control / Daily muster (18 Dec)',at:now-1000},{key:'twitch:2',delta:5,label:'Voyager control / Daily muster (18 Dec)',at:now-1000},{key:'twitch:2',delta:1,label:'Watchtime / 1 point per 10 minutes',at:now}];
  const p=new Payer({dataDir:await dir(),community:c,now:()=>now,uuid:()=>'r'+(++n),ledger});p.run=ledgerBot(p,{sent});
  const r=await p.tick({connected:true});assert.equal(r.paid,1,'only the member the ledger has not paid');assert.equal(r.already,1);assert.equal(r.failed,0);
  assert.match(c.payouts['100|muster-1|twitch:1'].note,/Already in the ledger · not paid again/);assert.equal(c.payouts['100|muster-1|twitch:1'].status,'paid');
  assert.deepEqual(sent.map(a=>a.pointsOperation+' '+(a.adminUserKey||a.adminPlanId)),['admin_preview twitch:2','admin_apply plan2'],'a different amount under the same reason is not mistaken for this reward');
  assert.equal(p.view().found[0].how,'in the ledger');
});
test('3.11.0 an apply that is never answered is not paid again: the ledger is asked what became of it',async()=>{
  let now=50000,n=0;const sent=[],applied=new Set(),c=fakeCommunity([row(1),row(2)]);let lost=true;
  const p=new Payer({dataDir:await dir(),community:c,now:()=>now,uuid:()=>'r'+(++n)});p.run=ledgerBot(p,{sent,applied,lose:a=>lost&&a.adminPlanId==='plan1'});
  let r=await p.tick({connected:true});assert.equal(r.paid,0);assert.equal(r.failed,0,'a lost answer is a system problem, not a failed row');assert.ok(r.waiting>=1);assert.equal(c.payouts['100|muster-1|twitch:1'],undefined,'the row is not marked failed');
  assert.equal(p.view().unanswered,1);assert.equal(JSON.parse(await (await import('node:fs/promises')).readFile(p.file,'utf8')).pendingPlans['100|muster-1|twitch:1'].planId,'plan1','kept on disk, so a restart still knows');
  lost=false;now+=61000;sent.length=0;r=await p.tick({connected:true});assert.equal(r.paid,2);assert.equal(r.failed,0);
  assert.deepEqual(sent.map(a=>a.pointsOperation),['admin_status','admin_preview','admin_apply'],'member 1: status only, no second apply; member 2: paid normally');
  assert.match(c.payouts['100|muster-1|twitch:1'].note,/confirmed with the ledger after a slow answer/);assert.equal([...applied].filter(x=>x==='plan1').length,1);assert.equal(p.view().unanswered,0);
});
test('3.11.0 too many open previews stops the run for five minutes instead of failing every row',async()=>{
  let now=50000,n=0;const sent=[],c=fakeCommunity([row(1),row(2),row(3)]);let msg='Several previews are already open. Wait five minutes or close the other control pages.';
  const p=new Payer({dataDir:await dir(),community:c,now:()=>now,uuid:()=>'r'+(++n)});p.run=ledgerBot(p,{sent,refuse:()=>msg});
  let r=await p.tick({connected:true});assert.equal(r.failed,0);assert.equal(r.waiting,3);assert.equal(sent.length,1,'one try, then it stops');assert.equal(Object.keys(c.payouts).length,0,'no row is marked failed');
  assert.match(p.view().waitWhy,/too many unanswered previews/);now+=4*60000;assert.equal(await p.tick({connected:true}),null,'still waiting at four minutes');
  now+=90000;p.run=ledgerBot(p,{sent});r=await p.tick({connected:true});assert.equal(r.paid,3);
});
test('3.11.0 Pay all owed now uses the same guarded queue: works with auto-pay off, skips the daily limit, keeps the ledger check, can be narrowed to the Dreadnought',async()=>{
  let now=50000,n=0;const sent=[],c=fakeCommunity([row(1,{reward:3000}),row(2),{week:100,missionId:'boss',key:'twitch:9',name:'Rook',reward:100,title:'Dreadnought victory',label:'x',scope:'boss',payable:true},row(4,{reward:2.5}),row(5,{payable:false})]);
  const p=new Payer({dataDir:await dir(),community:c,now:()=>now,uuid:()=>'r'+(++n),ledger:async()=>[]});p.run=ledgerBot(p,{sent});p.configure({enabled:false});
  assert.equal(await p.tick({connected:true}),null,'auto-pay is off');assert.throws(()=>p.payNow({connected:false}),/Streamer\.bot is not connected/);
  let s=p.payNow({connected:true,scope:'boss'});assert.equal(s.started,true);assert.equal(s.rows,1);assert.equal(p.payNow({connected:true}).started,false,'one run at a time');
  while(p.busy)await new Promise(r=>setTimeout(r,5));assert.equal(c.payouts['100|boss|twitch:9'].status,'paid');assert.equal(Object.keys(c.payouts).length,1);
  s=p.payNow({connected:true});assert.equal(s.rows,3);while(p.busy)await new Promise(r=>setTimeout(r,5));
  assert.equal(c.payouts['100|muster-1|twitch:1'].status,'paid','3,000 is over the 2,500 auto-pay limit, but you asked for it');assert.equal(c.payouts['100|muster-2|twitch:2'].status,'paid');
  assert.equal(c.payouts['100|muster-4|twitch:4'].status,'failed');assert.match(c.payouts['100|muster-4|twitch:4'].note,/whole number of points above zero/);assert.equal(sent.filter(a=>a.adminUserKey==='twitch:4').length,0,'never sent');
  assert.equal(c.payouts['100|muster-5|twitch:5'],undefined);const v=p.view();assert.equal(v.progress.manual,true);assert.equal(v.progress.paid,2);assert.equal(v.progress.failed,1);assert.ok(v.progress.endedAt);
});
test('3.11.0 a damaged payer.json falls back to its spare copy, so the record of what was paid survives',async()=>{
  let now=50000,n=0;const sent=[],c=fakeCommunity([row(1)]);const p=new Payer({dataDir:await dir(),community:c,now:()=>now,uuid:()=>'r'+(++n)});p.run=ledgerBot(p,{sent});
  await p.tick({connected:true});await p.persist();const fs=await import('node:fs/promises');await fs.writeFile(p.file,'{"schema":3,"enab');
  const again=await new Payer({dataDir:p.dataDir,community:c,now:()=>now}).load();assert.equal(Object.keys(again.paid).length,1);assert.equal(again.enabled,true);
});

test('3.11.0 a reward the page paid under its old wording is recognised in the ledger and not paid again',async()=>{
  const week=Date.UTC(2026,11,18),now0=week+13*3600000;let now=now0,n=0;const sent=[];
  const c=fakeCommunity([row(1,{week}),row(2,{week}),row(3,{week,title:'Hold the Line'})]);
  const ledger=async()=>[{key:'twitch:1',delta:2,label:'Voyager control / Mission: Daily muster (week of 12/18/2026)',at:now0-600000},
    {key:'twitch:2',delta:2,label:'Voyager control / Mission: Daily muster (week of 12/9/2026)',at:week-9*86400000},   // an earlier week: not this reward
    {key:'twitch:3',delta:2,label:'Voyager control / Mission: Daily muster (week of 12/18/2026)',at:now0-600000}];     // another mission's title: not this reward
  const p=new Payer({dataDir:await dir(),community:c,now:()=>now,uuid:()=>'r'+(++n),ledger});p.run=ledgerBot(p,{sent});
  const r=await p.tick({connected:true});assert.equal(r.already,1);assert.equal(r.paid,2);assert.deepEqual(sent.filter(a=>a.pointsOperation==='admin_preview').map(a=>a.adminUserKey),['twitch:2','twitch:3']);
});
