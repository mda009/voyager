import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {BossFight,normalizeBossSettings} from '../local/boss.mjs';

async function make(settings={}){
  let now=1_800_000_000_000;const said=[];
  const b=await new BossFight({dataDir:await mkdtemp(join(tmpdir(),'voyager-boss-')),now:()=>now,random:()=>0.5,say:t=>said.push(t)}).load();
  if(Object.keys(settings).length)b.configure(settings);
  return {b,said,at:ms=>{now+=ms;b.tick();},now:()=>now};
}
const ev=(kind,id,extra={})=>({kind,platform:extra.platform||'twitch',userId:id,login:id,name:id.toUpperCase(),...extra});

test('Only joined pilots can fire, !fire is free and rate-limited, and the fight starts after the countdown',async()=>{
  const {b,said,at}=await make({lobbySeconds:30,baseHp:1000,hpPerPilot:100});
  b.call();assert.match(said[0],/!join/);
  assert.equal(b.receive(ev('fire','nova')).ignored,true,'no firing before the battle');
  b.receive(ev('join','nova'));b.receive(ev('join','lyra',{platform:'kick'}));b.receive(ev('join','nova'));
  at(30000);let o=b.overlay();assert.equal(o.phase,'battle');assert.equal(o.maxHp,1200);assert.equal(o.pilots,2);
  assert.equal(b.receive(ev('fire','orion')).ignored,true,'must !join first');
  const first=b.receive(ev('fire','nova'));assert.ok(first.ok&&first.damage>=15&&first.damage<=30);
  assert.equal(b.receive(ev('fire','nova')).ignored,true,'cooldown');
  at(3000);assert.equal(b.receive(ev('fire','nova')).ok,true);
  // 2.21.11 !shoot: a second free command on its own cooldown, half the damage, a cannon on screen
  assert.equal(b.receive(ev('shoot','orion')).ignored,true,'must !join first');
  const shot=b.receive(ev('shoot','nova'));assert.equal(shot.ok,true,'usable right after !fire: separate cooldown');assert.ok(shot.damage>=8&&shot.damage<=15,'half of 15–30: '+shot.damage);assert.equal(shot.kind,'shoot');
  assert.equal(b.receive(ev('shoot','nova')).ignored,true,'its own cooldown');assert.equal(b.receive(ev('fire','nova')).ignored,true,'!fire still cooling');
  at(3000);assert.equal(b.receive(ev('shoot','nova')).ok,true);
  const fx=b.overlay().effects;assert.ok(fx.some(e=>e.kind==='cannon'),'cannon effect for the overlay');assert.ok(fx.some(e=>e.kind==='laser'));
  assert.equal(b.battle.pilots.get('twitch:nova').shots,2);
  b.receive(ev('join','late'));assert.equal(b.overlay().maxHp,1275,'late pilots add hull');
});

test('Cheers hit harder than !fire and gifted subs hardest; paid support boards automatically',async()=>{
  const {b,at}=await make({lobbySeconds:10,baseHp:100000});
  b.call();b.receive(ev('join','nova'));at(10000);
  const fire=b.receive(ev('fire','nova')).damage,bits=b.receive(ev('bits','orion',{amount:100})).damage,gift=b.receive(ev('gift','lyra',{amount:1,platform:'youtube'})).damage;
  assert.ok(fire<bits&&bits<gift,[fire,bits,gift].join(' < '));assert.equal(bits,250);assert.equal(gift,600);
  assert.equal(b.overlay().pilots,3,'cheering and gifting join the fleet');
  assert.equal(b.receive(ev('gift','kick1',{platform:'kick',amount:5,receipts:['kick:a:1','kick:b:1']})).damage,1200,'counted by receipts');
  assert.equal(b.receive(ev('gift','kick1',{platform:'kick',amount:1,receipts:['kick:a:1']})).ignored,true,'a single gift already counted in the mass gift');
});

test('Victory pays every pilot who fought the same points; the boss escapes when time runs out',async()=>{
  const {b,said,at}=await make({lobbySeconds:10,battleSeconds:60,baseHp:500,hpPerPilot:0,lateJoinHp:0,victoryPoints:100,legendarySeconds:0,heroSeconds:0});
  b.call();b.receive(ev('join','nova'));b.receive(ev('join','idle'));at(10000);
  b.receive(ev('fire','nova'));b.receive(ev('gift','orion',{amount:1}));
  assert.equal(b.overlay().phase,'result');assert.equal(b.overlay().outcome,'victory');
  const [batch,mvpBatch]=b.rewardBatches();assert.equal(batch.reward,100);assert.deepEqual(batch.pilots.map(p=>p.key).sort(),['twitch:nova','twitch:orion'],'pilots who never fired get nothing');
  assert.equal(mvpBatch.reward,50,'2.20.90: the MVP bonus is a second batch (50 points from 2.28.0)');assert.equal(mvpBatch.pilots.length,1);assert.equal(mvpBatch.pilots[0].key,b.history[0].mvp.key);assert.match(mvpBatch.title,/MVP/);
  assert.match(said.at(-1),/MVP: ORION/);
  b.tick();at(30000);assert.equal(b.overlay().phase,'idle');
  b.call();b.receive(ev('join','nova'));at(10000);at(61000);
  assert.equal(b.history[0].outcome,'escaped');assert.equal(b.rewardBatches().length,2,'no reward for an escape (the two batches are the earlier victory and its MVP bonus)');
});

test('2.20.44 speed goals: a kill within the Legendary or Hero time adds a bonus to the victory points and is announced',async()=>{
  const {b,said,at}=await make({lobbySeconds:10,battleSeconds:240,baseHp:500,hpPerPilot:0,lateJoinHp:0,victoryPoints:100});
  assert.equal(b.settings.legendarySeconds,60);assert.equal(b.settings.heroSeconds,120);assert.equal(b.settings.speedBonusPct,10);
  // Legendary: destroyed 45 s into the battle.
  b.call();b.receive(ev('join','nova'));at(10000);at(45000);b.receive(ev('gift','nova',{amount:1}));
  let h=b.history[0];assert.equal(h.outcome,'victory');assert.equal(h.speed,'legendary');assert.equal(h.elapsed,45000);assert.equal(h.base,100);assert.equal(h.bonus,10);assert.equal(h.reward,110);
  let [batch]=b.rewardBatches();assert.equal(batch.reward,110);assert.match(batch.title,/Legendary kill in 0:45 \(\+10 bonus\)/);
  assert.match(said.at(-1),/LEGENDARY: destroyed in 0:45/);assert.match(said.at(-1),/Legendary Strike medal and 10 giveaway tickets and 110 Voyager points \(\+10% speed bonus\)/);
  const o=b.overlay();assert.equal(o.speed,'legendary');assert.equal(o.bonus,10);assert.equal(o.victoryPoints,110);assert.deepEqual(o.goals,{legendary:60,hero:120,bonusPct:10});
  b.tick();at(30000);
  // Hero: destroyed 90 s in.
  b.call();b.receive(ev('join','nova'));at(10000);at(90000);b.receive(ev('gift','nova',{amount:1}));
  h=b.history[0];assert.equal(h.speed,'hero');assert.equal(h.reward,110);assert.match(said.at(-1),/HEROIC: destroyed in 1:30/);assert.match(said.at(-1),/Hero of the Fleet medal/);
  b.tick();at(30000);
  // Too slow: 150 s in, plain victory points, no bonus.
  b.call();b.receive(ev('join','nova'));at(10000);at(150000);b.receive(ev('gift','nova',{amount:1}));
  h=b.history[0];assert.equal(h.speed,'');assert.equal(h.bonus,0);assert.equal(h.reward,100);assert.match(said.at(-1),/earns 10 giveaway tickets and 100 Voyager points\./);assert.doesNotMatch(said.at(-1),/medal/);
  assert.equal(b.rewardBatches().length,6,'three victories, each with a victory batch and an MVP batch');
  // Goals off and limits.
  b.tick();at(30000);b.configure({legendarySeconds:0,heroSeconds:0});
  b.call();b.receive(ev('join','nova'));at(10000);at(5000);b.receive(ev('gift','nova',{amount:1}));assert.equal(b.history[0].speed,'');assert.equal(b.history[0].reward,100);
  b.tick();at(30000);assert.throws(()=>b.configure({legendarySeconds:120,heroSeconds:60}),/Hero time/);
  assert.throws(()=>normalizeBossSettings({speedBonusPct:600}),/between/);
});

test('Shields halve !fire at 50% hull, the boss knocks pilots out, and only moderators can call it from chat',async()=>{
  const {b,at}=await make({lobbySeconds:10,baseHp:1000,hpPerPilot:0,lateJoinHp:0});
  assert.equal(b.receive(ev('call','viewer',{role:1})).ignored,true);
  assert.equal(b.receive(ev('call','mod',{role:3})).ok,true);
  for(const n of ['a','b','c','d','e','f'])b.receive(ev('join',n));at(10000);
  b.receive(ev('bits','x',{amount:200}));assert.equal(b.overlay().shield,true);
  assert.equal(b.receive(ev('fire','a')).damage,12,'random 0.5 → 23, halved');
  at(20000);assert.ok(b.overlay().fleet.some(p=>p.stunned),'boss attack');
  assert.throws(()=>b.configure({fireMin:50,fireMax:10}),/between fights|at least/);
  assert.throws(()=>normalizeBossSettings({fireMin:50,fireMax:10}),/at least/);
});

test('A preview fight simulates chat and is never rewarded or announced',async()=>{
  const {b,said,at}=await make({lobbySeconds:10,battleSeconds:60});
  b.call({demo:true});for(let i=0;i<40;i++)at(400);
  assert.ok(b.overlay().pilots>0);for(let i=0;i<200;i++)at(400);
  assert.equal(said.length,0);assert.equal(b.history.length,0);
});

test('Dreadnought victories appear in Missions › Points owed, payable once per pilot',async()=>{
  const {Community}=await import('../local/community.mjs');
  const c=await new Community({dataDir:await mkdtemp(join(tmpdir(),'voyager-c-')),now:()=>1_800_000_000_000}).load();
  c.setBoss(()=>[{id:42,title:'The Dreadnought defeated',reward:100,pilots:[{key:'twitch:1',name:'Nova',platform:'twitch'},{key:'kick:2',name:'Orion',platform:'kick'}]}]);
  c.receive([{key:'twitch:1',name:'Nova',login:'nova',capturedIn:5}]);
  const rows=c.payables().filter(p=>p.scope==='boss');
  assert.deepEqual(rows.map(r=>[r.key,r.payable,r.status]),[['twitch:1',true,'owed'],['kick:2',false,'owed']]);
  c.recordPayout({week:42,missionId:'boss',key:'twitch:1',status:'paid'});
  assert.equal(c.payables().find(p=>p.key==='twitch:1'&&p.scope==='boss').status,'paid');
});

test('An escape (or a fight ended early) never awards points',async()=>{
  const {b,said,at}=await make({lobbySeconds:10,battleSeconds:60,baseHp:100000,hpPerPilot:0});
  b.call();b.receive(ev('join','nova'));at(10000);b.receive(ev('fire','nova'));b.receive(ev('gift','orion',{amount:3}));
  at(61000);
  assert.equal(b.history[0].outcome,'escaped');assert.deepEqual(b.history[0].rewarded,[]);assert.equal(b.rewardBatches().length,0);
  assert.match(said.at(-1),/No tickets/);assert.match(b.overlay().feed[0].text,/No tickets awarded/);
  at(30000);b.call();b.receive(ev('join','nova'));at(10000);b.receive(ev('fire','nova'));b.cancel();
  assert.equal(b.rewardBatches().length,0,'cancelled fights pay nothing');
});

test('!join and !fire still work when the chat event has no user ID (keyed by login)',async()=>{
  let now=1_800_000_000_000;
  const b=await new BossFight({dataDir:await mkdtemp(join(tmpdir(),'voyager-boss-')),now:()=>now,random:()=>0.5}).load();
  b.configure({lobbySeconds:10});b.call();
  assert.equal(b.receive({kind:'join',platform:'twitch',userId:'',login:'nova',name:'Nova'}).ok,true);
  assert.equal(b.receive({kind:'join',platform:'twitch',userId:'',login:'nova',name:'Nova'}).ignored,true,'boards once');
  now+=10000;b.tick();assert.equal(b.receive({kind:'fire',platform:'twitch',userId:'',login:'nova'}).ok,true);
});

test('2.20.12 balance: saved settings on the old defaults move to the easier ones; your own changes stay',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'voyager-boss-'));
  await writeFile(join(dir,'dreadnought.json'),JSON.stringify({schema:1,settings:{baseHp:4000,hpPerPilot:350,lateJoinHp:150,fireMin:12,fireMax:22,fireCooldown:4,battleSeconds:300,victoryPoints:250},history:[]}));
  const b=await new BossFight({dataDir:dir}).load();
  assert.equal(b.settings.baseHp,1000);assert.equal(b.settings.hpPerPilot,150);assert.equal(b.settings.fireMin,15);assert.equal(b.settings.fireCooldown,3);
  assert.equal(b.settings.battleSeconds,300,'changed by the streamer, kept');assert.equal(b.settings.victoryPoints,0,'2.28.0: victories pay tickets, so saved victory points move to 0 once');
  b.configure({baseHp:4000});await b.saving;
  assert.equal((await new BossFight({dataDir:dir}).load()).settings.baseHp,4000,'choosing the old value again after the update sticks');
});

test('2.21.14: the overlay carries each pilot\'s reload timers (fireAt / shootAt) and the cooldown, and the battle call says the cadence',async()=>{
  const {b,at,said}=await make({lobbySeconds:10,fireCooldown:6,announce:true});
  b.receive(ev('call','mod',{role:3}));b.receive(ev('join','a'));at(10000);
  const t0=b.now();b.receive(ev('fire','a'));
  const o=b.overlay();assert.equal(o.cooldown,6);const p=o.fleet.find(x=>x.name==='A');
  assert.equal(p.fireAt,t0+6000,'laser reloads over the cooldown');assert.equal(p.shootAt,6000,'cannon never fired: ready at once');
  assert.equal(b.receive(ev('fire','a')).ignored,true,'spam inside the cooldown is dropped');
  b.receive(ev('shoot','a'));assert.equal(b.overlay().fleet[0].shootAt,b.now()+6000);
  assert.ok(said.some(m=>/one of each every 6 s counts/.test(m)),'cadence in the battle call');
});

test('2.28.0: a victory gives every pilot who fought 10 tickets for the ticketed giveaway and the MVP 50 points and 10 more; nothing for an escape',async()=>{
  let now=1_800_000_000_000;const said=[],grants=[];const dir=await mkdtemp(join(tmpdir(),'voyager-boss-'));
  const b=await new BossFight({dataDir:dir,now:()=>now,random:()=>0.5,say:t=>said.push(t),onTickets:g=>grants.push(g)}).load();
  assert.deepEqual([b.settings.victoryPoints,b.settings.mvpBonus,b.settings.victoryTickets,b.settings.mvpTickets],[0,50,10,10]);
  b.configure({lobbySeconds:10,battleSeconds:60,baseHp:500,hpPerPilot:0,lateJoinHp:0,legendarySeconds:0,heroSeconds:0});const at=ms=>{now+=ms;b.tick();};
  b.call();b.receive(ev('join','nova'));b.receive(ev('join','idle'));at(10000);b.receive(ev('fire','nova'));b.receive(ev('gift','orion',{amount:1}));
  assert.equal(b.history[0].outcome,'victory');assert.equal(grants.length,1);assert.equal(grants[0].id,'boss-'+b.history[0].id);assert.match(grants[0].reason,/Dreadnought victory/);
  assert.deepEqual(grants[0].grants.map(g=>[g.key,g.tickets]).sort(),[['twitch:nova',10],['twitch:orion',20]],'the MVP gets 10 more; the pilot who never fired gets none');
  const batches=b.rewardBatches();assert.equal(batches.length,1,'no victory points any more, only the MVP bonus');assert.equal(batches[0].reward,50);assert.match(batches[0].title,/MVP/);
  assert.match(said.at(-1),/MVP: ORION \(\d+\) earns 50 Voyager points and 10 more tickets\. Every pilot who fought earns 10 giveaway tickets\./);
  assert.equal(b.overlay().victoryTickets,10);assert.equal(b.history[0].tickets,10);assert.equal(b.history[0].ticketPilots,2);
  at(30000);b.call();b.receive(ev('join','nova'));at(10000);b.receive(ev('fire','nova'));at(61000);assert.equal(b.history[0].outcome,'escaped');assert.equal(grants.length,1,'an escape gives no tickets');
  // the move happens once: later changes to the reward settings stay
  b.configure({victoryPoints:25,mvpTickets:0});await b.saving;const again=await new BossFight({dataDir:dir}).load();assert.equal(again.settings.victoryPoints,25);assert.equal(again.settings.mvpTickets,0);
});

test('2.54.0 stages: every quarter of the hull starts the next stage: fighters at 75%, bombers and shields at 50%, the last stand at 25%',async()=>{
  const {b,said,at,now}=await make({lobbySeconds:10,baseHp:10000,hpPerPilot:0,lateJoinHp:0,bitDamage:1,battleSeconds:900});
  b.call();const names=['nebulaknight','aurorafox','orbitotter','cometcass','quasarjo','starlingvex','ionwake','lunarscout','voidrunner','novacaptain','halcyonray','driftwell','emberlane','skyharbor','tidalnorth','glassfern'];
  for(const n of names)b.receive(ev('join',n));at(10000);
  let o=b.overlay();assert.equal(o.step,1);assert.equal(o.stepName,'Approach');assert.equal(o.stages,true);
  const kinds=()=>b.battle.effects.map(e=>e.kind);
  b.receive(ev('bits','nebulaknight',{amount:2400}));assert.equal(b.overlay().step,1,'76%: still stage 1');at(13000);assert.equal(kinds().includes('fighters'),false,'no fighters in stage 1');
  b.receive(ev('bits','nebulaknight',{amount:200}));o=b.overlay();assert.equal(o.step,2);assert.equal(o.stepName,'Fighter screen');assert.equal(o.shield,false);
  assert.deepEqual(b.battle.effects.at(-1),{id:b.battle.effects.at(-1).id,at:now(),kind:'stage',stage:2,name:'Fighter screen'});assert.match(said.at(-1),/Stage 2 of 4, Fighter screen.*74%/);
  at(2000);assert.equal(kinds().includes('fighters'),false);at(600);let run=b.battle.effects.at(-1);assert.equal(run.kind,'fighters','the first strafing run comes 2.5 s into the stage');assert.equal(run.slots.length,2,'16 pilots: two are hit');
  assert.equal([...b.battle.pilots.values()].filter(p=>p.stunnedUntil===now()+3000).length,2,'out for 3 seconds');
  at(12000);assert.equal(b.battle.effects.filter(e=>e.kind==='fighters').length,2,'and again every 12 seconds');assert.equal(kinds().includes('bombers'),false);
  b.receive(ev('bits','nebulaknight',{amount:2500}));o=b.overlay();assert.equal(o.step,3);assert.equal(o.shield,true,'shields go up at 50% as before');assert.match(said.at(-1),/Stage 3 of 4, Bombing runs/);
  at(3100);run=b.battle.effects.filter(e=>e.kind==='bombers').at(-1);assert.ok(run,'bombers join in stage 3');assert.ok(run.slots.length>=1&&run.slots.length<=4);
  const fightersBefore=b.battle.effects.filter(e=>e.kind==='fighters').length;at(12000);assert.ok(b.battle.effects.filter(e=>e.kind==='fighters').length>fightersBefore,'fighters keep coming');
  assert.equal(b.overlay().enraged,false,'49%: not enraged yet');
  b.receive(ev('bits','nebulaknight',{amount:2500}));o=b.overlay();assert.equal(o.step,4);assert.equal(o.stepName,'Last stand');assert.equal(o.enraged,true,'enraged from 25% with stages on');assert.match(said.at(-1),/Stage 4 of 4, Last stand.*25% and ENRAGED/);
  at(4100);const boss=b.battle.effects.filter(e=>e.kind==='boss').at(-1);assert.ok(boss.slots.length>=4,'the last stand opens with a double barrage');
  // a stage is never left, even if late joiners add hull
  b.settings.lateJoinHp=5000;b.receive(ev('join','latecomer'));assert.ok(b.battle.hp/b.battle.maxHp>.25);assert.equal(b.overlay().step,4);
  b.receive(ev('gift','nebulaknight',{amount:1000}));assert.equal(b.overlay().outcome,'victory');assert.equal(b.history[0].stage,4);
});

test('2.54.0 stages: one big hit can pass several stages; a small fleet is often missed; stages can be switched off',async()=>{
  let r=0.9;const dir=await mkdtemp(join(tmpdir(),'voyager-boss-st-'));let now=1_800_000_000_000;
  const b=await new BossFight({dataDir:dir,now:()=>now,random:()=>r,say(){}}).load();b.configure({lobbySeconds:10,baseHp:10000,hpPerPilot:0,bitDamage:1,battleSeconds:900});
  const at=ms=>{now+=ms;b.tick();};b.call();b.receive(ev('join','nebulaknight'));b.receive(ev('join','aurorafox'));at(10000);
  b.receive(ev('bits','nebulaknight',{amount:6000}));assert.equal(b.overlay().step,3,'100% to 40% in one hit: stages 2 and 3 both begin');
  assert.deepEqual(b.battle.effects.filter(e=>e.kind==='stage').map(e=>e.stage),[2,3]);
  r=0.1;at(2600);let run=b.battle.effects.filter(e=>e.kind==='fighters').at(-1);assert.deepEqual(run.slots,[],'two pilots, unlucky roll for the fighters: a near miss, shown but nobody is out');
  r=0.9;at(500);run=b.battle.effects.filter(e=>e.kind==='bombers').at(-1);assert.equal(run.slots.length,1,'this time one is caught');
  b.cancel();
  const off=await new BossFight({dataDir:await mkdtemp(join(tmpdir(),'voyager-boss-off-')),now:()=>now,random:()=>0.5,say(){}}).load();off.configure({stages:false,lobbySeconds:10,baseHp:10000,hpPerPilot:0,bitDamage:1,battleSeconds:900});
  off.call();off.receive(ev('join','nebulaknight'));now+=10000;off.tick();off.receive(ev('bits','nebulaknight',{amount:7600}));now+=20000;off.tick();
  let o=off.overlay();assert.equal(o.step,1);assert.equal(o.stages,false);assert.equal(o.enraged,false,'24%: with stages off the enrage stays at 20%');assert.equal(off.battle.effects.some(e=>['stage','fighters','bombers'].includes(e.kind)),false);
  off.receive(ev('bits','nebulaknight',{amount:500}));assert.equal(off.overlay().enraged,true);
  assert.equal(normalizeBossSettings({}).stages,true);assert.equal(normalizeBossSettings({stages:false}).stages,false);
});
