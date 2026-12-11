import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {TierCredit,tierPrice,fastTrackRan} from '../local/tier-credit.mjs';
import {LiveFeed} from '../local/live-feed.mjs';
import {pointsBoard} from '../local/awards.mjs';

const T0=Date.parse('2026-12-11T10:35:00Z'),MIN=60000;
const mv=(key,name,delta,at,label='',extra={})=>JSON.stringify({kind:'movement',key,name,delta,happenedAt:at,at,actionLabel:label,user:{key},...extra});
async function make({lines=[],connected=true,fail=false,deposit=true}={}){
  const dir=await mkdtemp(join(tmpdir(),'voyager-tier-credit-')),folder=await mkdtemp(join(tmpdir(),'voyager-ledger-'));
  await writeFile(join(folder,'ledger-2026-12-11.jsonl'),lines.join('\n')+'\n');
  let now=T0;const events=[],calls=[],board=[];
  const c=await new TierCredit({dataDir:dir,events:()=>events,folder:()=>folder,connected:()=>connected,now:()=>now,board:r=>board.push(r),
    call:async(op,a)=>{calls.push([op,a]);if(fail)throw new Error('Streamer.bot said no');return op==='admin_preview'?{planId:'p1'}:{ok:true};}}).load();
  c.deposit=deposit; // 3.5.5: off unless switched on
  return {c,dir,folder,events,calls,board,add:ms=>{now+=ms;},now:()=>now};
}

test('tier strings from Twitch alerts',()=>{
  assert.equal(tierPrice('tier 3'),3000);assert.equal(tierPrice('Tier 3'),3000);assert.equal(tierPrice('3000'),3000);assert.equal(tierPrice('tier 2'),1200);assert.equal(tierPrice('2000'),1200);
  for(const t of ['tier 1','1000','prime','Prime','',undefined,'Level 3 Member'])assert.equal(tierPrice(t),0,String(t));
});

test('3.5.2 a Platinum member\'s Tier 3 sub (no fast track): counted for the member and added to the Gold account, once',async()=>{
  // The ledger has only the normal sub reward: +305.
  const t=await make({lines:[mv('twitch:101','AuroraFox',305,T0,'StreamUP / TwitchReSub')]}),{c}=t;
  t.events.push({id:7,at:T0,kind:'support',sub:'resub',name:'AuroraFox',tier:'tier 3',platform:'twitch',userId:'101'});
  await c.tick();assert.equal(c.items.length,1);assert.equal(c.items[0].state,'waiting');assert.equal(t.calls.length,0,'nothing before the two minutes are up');
  t.add(2*MIN+1000);await c.tick();
  assert.equal(c.items[0].state,'credit');assert.equal(t.board.length,1);assert.deepEqual(t.calls.map(x=>x[0]),['admin_preview','admin_apply']);
  assert.equal(t.calls[0][1].adminTask,'bucket');assert.equal(t.calls[0][1].adminBucket,'gold');assert.equal(t.calls[0][1].adminBucketMode,'add');assert.equal(t.calls[0][1].adminBucketAmount,'3000');assert.match(t.calls[0][1].adminReason,/Tier 3 sub by AuroraFox/);
  assert.ok(c.items[0].deposited>0);assert.deepEqual(c.credits(T0-MIN).map(x=>x.name),['AuroraFox']);assert.deepEqual(c.credits(T0+MIN),[]);
  // Again and again, after a restart, and for a replayed alert: no second deposit.
  await c.tick();t.add(10*MIN);await c.tick();t.events.push({id:8,at:t.now(),kind:'support',sub:'resub',name:'AuroraFox',tier:'tier 3',platform:'twitch',userId:'101'});await c.tick();t.add(3*MIN);await c.tick();
  assert.equal(t.calls.length,2);assert.equal(c.items.length,1);await c.persist();
  const again=await new TierCredit({dataDir:t.dir,events:()=>t.events,folder:()=>t.folder,connected:()=>true,now:t.now,call:async(op)=>{t.calls.push([op]);return {planId:'x'};}}).load();
  again.deposit=true;assert.equal(again.items[0].state,'credit');await again.tick();assert.equal(t.calls.length,2,'the record survives a restart');assert.equal(again.view().items[0].account,'Gold');
});

test('3.5.2 when the fast track ran (Gold member), nothing is added: it is already counted and deposited',async()=>{
  const t=await make({lines:[mv('twitch:202','NebulaKnight',280,T0),mv('twitch:202','NebulaKnight',3000,T0+300),mv('twitch:202','NebulaKnight',-3000,T0+7000,'Gold Membership Purchase')]}),{c}=t;
  t.events.push({id:1,at:T0+500,kind:'support',sub:'sub',name:'NebulaKnight',tier:'tier 3',platform:'twitch',userId:'202'});
  await c.tick();t.add(3*MIN);await c.tick();assert.equal(c.items[0].state,'fasttrack');assert.equal(t.calls.length,0);assert.equal(t.board.length,0);assert.deepEqual(c.credits(0),[]);
  assert.equal(await fastTrackRan(t.folder,'twitch:202',3000,T0),true);assert.equal(await fastTrackRan(t.folder,'twitch:202',1200,T0),false);assert.equal(await fastTrackRan(t.folder,'twitch:999',3000,T0),false);
});

test('3.5.2 Tier 2 goes to Silver; Tier 1, Prime, gifts, tests and other platforms are left alone; a failed deposit is retried',async()=>{
  const t=await make({fail:true}),{c}=t;
  t.events.push({id:1,at:T0,kind:'support',sub:'sub',name:'A',tier:'tier 1',platform:'twitch',userId:'1'},{id:2,at:T0,kind:'support',sub:'sub',name:'B',tier:'prime',platform:'twitch',userId:'2'},
    {id:3,at:T0,kind:'support',sub:'gift',name:'C',tier:'tier 3',platform:'twitch',userId:'3'},{id:4,at:T0,kind:'support',sub:'sub',name:'D',tier:'tier 3',platform:'twitch',userId:'4',test:true},
    {id:5,at:T0,kind:'support',sub:'sub',name:'E',tier:'Level 3',platform:'youtube',userId:'UCabc'},{id:6,at:T0,kind:'support',sub:'sub',name:'OrbitOtter',tier:'tier 2',platform:'twitch',userId:'606'});
  await c.tick();assert.deepEqual(c.items.map(x=>[x.name,x.price]),[['OrbitOtter',1200]]);
  t.add(3*MIN);await c.tick();assert.equal(c.items[0].state,'credit','the board credit does not wait for Streamer.bot');assert.equal(c.items[0].deposited,0);assert.equal(t.calls.length,1);assert.equal(t.calls[0][1].adminBucket,'silver');assert.match(c.items[0].note,/Streamer\.bot said no/);
  await c.tick();assert.equal(t.calls.length,1,'not every tick');t.add(5*MIN+1);await c.tick();assert.equal(t.calls.length,2,'tried again five minutes later');
  c.configure({deposit:false});t.add(6*MIN);await c.tick();assert.equal(t.calls.length,2,'the deposit can be switched off; the board credit stays');
});

test('3.5.2 the boards: the tier price shows once under the member\'s name on the live board and in the Stream MVP count',async()=>{
  const f=new LiveFeed({folder:()=>''});f.reset(T0-10*MIN);f.apply('twitch:101','AuroraFox',305,'StreamUP / TwitchReSub',T0);
  assert.equal(f.extra('tier-a7','twitch:101','AuroraFox',3000,'Subscription',T0),true);assert.equal(f.extra('tier-a7','twitch:101','AuroraFox',3000,'Subscription',T0),false,'once');
  assert.equal(f.members.get('twitch:101').points,3305);assert.equal(f.extra('tier-old','twitch:101','AuroraFox',3000,'Subscription',T0-20*MIN),false,'before this stream');
  f.reset(T0-10*MIN);assert.equal(f.extra('tier-a7','twitch:101','AuroraFox',3000,'Subscription',T0),true,'counted again when the board is rebuilt');
  const moves=[{key:'twitch:101',name:'AuroraFox',delta:305,at:T0,label:'StreamUP / TwitchReSub'}],extras=[{key:'twitch:101',name:'AuroraFox',price:3000,at:T0}];
  assert.equal(pointsBoard(moves,T0-MIN,{support:true,extras}).rows[0].value,3305);assert.equal(pointsBoard(moves,T0-MIN,{support:false,extras}).total,0,'supporter points only when that switch is on');
});

test('3.5.3 the fast track counts once however the ledger recorded it (three shapes seen on 11 Dec)',async()=>{
  const HOURLY=T0-10*MIN,f=new LiveFeed({folder:()=>''});f.reset(HOURLY);
  // 1. Unlabelled credit reversed by the labelled purchase (reason fast_track_purchase), then nothing else: one tier price.
  f.apply('twitch:1','NebulaKnight',280,'',T0,'unclassified');f.apply('twitch:1','NebulaKnight',3000,'',T0+300,'unclassified');f.apply('twitch:1','NebulaKnight',-3000,'Gold Membership Purchase',T0+7000,'fast_track_purchase');
  assert.equal(f.members.get('twitch:1').points,3280);assert.equal(f.members.get('twitch:1').by.get('p|Stream activity')||0,0);
  // 2. Credit labelled GOLD FAST TRACK, unlabelled debit, the sub reward a minute later.
  f.apply('twitch:2','StarlingVex',3000,'GOLD FAST TRACK',T0,'fast_track_credit');f.apply('twitch:2','StarlingVex',-3000,'',T0+4000,'unclassified');f.apply('twitch:2','StarlingVex',280,'',T0+72000,'unclassified');
  assert.equal(f.members.get('twitch:2').points,3280);
  // 3. No credit captured: the sub reward, then only the Silver purchase with reason fast_track_purchase.
  f.apply('twitch:3','QuasarJo',295,'StreamUP / TwitchReSub',T0,'reward');f.apply('twitch:3','QuasarJo',-1200,'Silver Membership Purchase',T0+1000,'fast_track_purchase');
  assert.equal(f.members.get('twitch:3').points,1495);assert.equal(f.members.get('twitch:3').by.get('p|Subscription'),1495);
  // Buying a tier with your own points (!upgrade) is spending, not earning.
  f.apply('twitch:4','IonWake',-1200,'Silver Membership Purchase',T0,'upgrade');assert.equal(f.members.get('twitch:4')?.points||0,0);
  // The Stream MVP count agrees, and leaves all of it out when supporter points are off.
  const mv=(key,name,delta,label,reason,at)=>({key,name,delta,label,reason,at});
  const moves=[mv('twitch:1','NebulaKnight',280,'','unclassified',T0),mv('twitch:1','NebulaKnight',3000,'','unclassified',T0+300),mv('twitch:1','NebulaKnight',-3000,'Gold Membership Purchase','fast_track_purchase',T0+7000),
    mv('twitch:2','StarlingVex',3000,'GOLD FAST TRACK','fast_track_credit',T0),mv('twitch:2','StarlingVex',-3000,'','unclassified',T0+4000),mv('twitch:2','StarlingVex',280,'','unclassified',T0+72000),
    mv('twitch:3','QuasarJo',295,'StreamUP / TwitchReSub','reward',T0),mv('twitch:3','QuasarJo',-1200,'Silver Membership Purchase','fast_track_purchase',T0+1000),mv('twitch:4','IonWake',-1200,'Silver Membership Purchase','upgrade',T0)];
  const on=pointsBoard(moves,HOURLY,{support:true,n:10});assert.deepEqual(on.rows.map(r=>[r.name,r.value]),[['NebulaKnight',3280],['StarlingVex',3280],['QuasarJo',1495]]);
  assert.equal(pointsBoard(moves,HOURLY,{support:false,n:10}).total,0);
});

test('3.5.5 the tier account is not topped up by default; a deposit already made is taken back out once; the board credit stays',async()=>{
  const t=await make({deposit:false,lines:[mv('twitch:101','AuroraFox',305,T0,'StreamUP / TwitchReSub')]}),{c}=t;
  t.events.push({id:7,at:T0,kind:'support',sub:'resub',name:'AuroraFox',tier:'tier 3',platform:'twitch',userId:'101'});
  await c.tick();t.add(3*MIN);await c.tick();assert.equal(c.items[0].state,'credit');assert.equal(t.board.length,1);assert.equal(t.calls.length,0,'no deposit');assert.equal(c.items[0].deposited,0);
  // A record from 3.5.2 - 3.5.4 that did deposit: saved with the old setting, read by the new version.
  const dir=await mkdtemp(join(tmpdir(),'voyager-tier-credit-old-'));await writeFile(join(dir,'tier-credit.json'),JSON.stringify({schema:1,enabled:true,deposit:true,items:[{id:'m1',key:'twitch:202',name:'NebulaKnight',price:3000,at:T0,state:'credit',deposited:T0+3*MIN,tries:1,nextAt:0,manual:true,note:''}]}));
  const calls=[];let now=T0+2*60*MIN,connected=false;const old=await new TierCredit({dataDir:dir,events:()=>[],folder:()=>t.folder,connected:()=>connected,now:()=>now,call:async(op,a)=>{calls.push([op,a]);return op==='admin_preview'?{planId:'p2'}:{ok:true};}}).load();
  assert.equal(old.deposit,false,'the old setting is not carried over');await old.tick();assert.equal(calls.length,0,'waits for Streamer.bot');
  connected=true;await old.tick();assert.deepEqual(calls.map(x=>x[0]),['admin_preview','admin_apply']);assert.equal(calls[0][1].adminBucket,'gold');assert.equal(calls[0][1].adminBucketMode,'deduct');assert.equal(calls[0][1].adminBucketAmount,'3000');assert.match(calls[0][1].adminReason,/^Reversal: Tier 3 sub by NebulaKnight/);
  assert.ok(old.items[0].reversed>0);assert.equal(old.items[0].state,'credit','still counted for the member');assert.deepEqual(old.credits(0).map(x=>x.name),['NebulaKnight']);
  now+=10*MIN;await old.tick();await old.tick();assert.equal(calls.length,2,'once');await old.persist();
  const again=await new TierCredit({dataDir:dir,events:()=>[],folder:()=>t.folder,connected:()=>true,now:()=>now,call:async(op)=>{calls.push([op]);return {planId:'x'};}}).load();await again.tick();assert.equal(calls.length,2,'nor after a restart');
  again.configure({deposit:true});await again.persist();assert.equal((await new TierCredit({dataDir:dir}).load()).deposit,true,'switching it on again later is kept');
});
