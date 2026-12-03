import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {Moments,normalizeSettings,DEFAULTS} from '../local/moments.mjs';
async function make(){let now=1_700_000_000_000;let boss=null,recent=[],promos=[];
  const m=await new Moments({dataDir:await mkdtemp(join(tmpdir(),'voyager-moments-')),now:()=>now,boss:()=>boss,medals:()=>recent,promotions:()=>promos}).load();
  return {m,at:ms=>{now+=ms;},setBoss:b=>{boss=b;},medals:l=>{recent=l;},promos:l=>{promos=l;}};}
const q=(...ids)=>({state:{queue:ids.map(id=>({id,stage:3,name:'Gifter '+id,amount:1}))}});
test('fleet queue entries become support events after the first sync; supports alone never start a crew surge (2.51.0)',async()=>{
  const {m,at}=await make();m.fleet(q('a'));assert.equal(m.events.length,0,'first sync only primes');
  m.fleet(q('a','b'));assert.equal(m.events.length,1);assert.equal(m.events[0].kind,'support');assert.equal(m.events[0].sub,'gift');assert.equal(m.events[0].name,'Gifter b');
  m.fleet(q('a','b'));assert.equal(m.events.length,1,'no repeats');
  for(const id of ['c','d','e','f','g'])m.fleet(q(id));assert.equal(m.surge().active,false,'any number of supports is not a surge');
  at(0);const o=m.overlay();assert.equal(o.events[0].name,'Gifter g');assert.ok(o.events.length<=DEFAULTS.tickerCount);
});
test('test alerts in the fleet queue are ignored and the support window expires',async()=>{
  const {m,at}=await make();m.fleet(q());m.fleet({state:{queue:[{id:'t',stage:1,name:'Tester',test:true}]}});assert.equal(m.events.length,0);
  for(const id of ['a','b','c','d'])m.fleet(q(id));at(4*60000);m.fleet(q('e'));assert.equal(m.surge().active,false);
});
test('medals, promotions, Versus results and Dreadnought results feed the ticker',async()=>{
  const {m,at,medals,promos,setBoss}=await make();medals([{id:1,name:'Old',medal:'x',title:'Old',grade:0}]);m.tick();
  medals([{id:2,name:'Nova',platform:'twitch',medal:'watch',title:'Night Watch',grade:0},{id:1,name:'Old',medal:'x',title:'Old',grade:0}]);m.tick();
  assert.equal(m.events.length,1,'only ids above the primed one');assert.equal(m.events[0].kind,'medal');assert.equal(m.events[0].title,'Night Watch');
  promos([{at:1_700_000_000_500,name:'Quillon',platform:'twitch',from:7,to:8}]);m.tick();assert.equal(m.events[0].kind,'promo');assert.equal(m.events[0].to,8);
  m.versus({type:'finish',players:[{name:'Lyra'},{name:'Corvid'}],winner:0,duration:40});assert.equal(m.events[0].kind,'versus');assert.equal(m.events[0].winner,'Lyra');assert.equal(m.events[0].loser,'Corvid');
  m.versus({type:'finish',demo:true,players:[{name:'A'},{name:'B'}],winner:1});assert.equal(m.events[0].winner,'Lyra','demo matches are ignored');
  setBoss({phase:'fight',id:'b1',hp:50,maxHp:100,leaders:[{name:'Nova',damage:9}]});m.tick();assert.equal(m.events[0].kind,'versus');
  setBoss({phase:'result',id:'b1',outcome:'victory',speed:'hero',elapsed:98,bonus:10,leaders:[{name:'Nova',damage:9}],pilots:3});m.tick();m.tick();
  assert.equal(m.events[0].kind,'dread');assert.equal(m.events[0].top,'Nova');assert.equal(m.events.filter(e=>e.kind==='dread').length,1,'one event per result');
  const o=m.overlay();assert.equal(o.dread.phase,'result');assert.equal(o.dread.leaders[0].name,'Nova');
});
test('next-celebration chip reads the goal samples and goes stale after two minutes',async()=>{
  const {m,at}=await make();assert.equal(m.nextCelebration(),null);
  m.goalsReading({samples:{silver:{points:22,targetPoints:25},gold:{points:22,targetPoints:50},platinum:{points:22,targetPoints:100}}});
  const n=m.nextCelebration();assert.equal(n.tier,'silver');assert.equal(n.remaining,3);assert.equal(n.next.tier,'gold');
  m.goalsReading({samples:{silver:{points:30,targetPoints:25},gold:{points:30,targetPoints:50},platinum:{points:30,targetPoints:100}}});assert.equal(m.nextCelebration().tier,'gold');
  m.goalsReading({samples:{silver:{points:120,targetPoints:25},gold:{points:120,targetPoints:50},platinum:{points:120,targetPoints:100}}});assert.equal(m.nextCelebration().done,true);
  at(121000);assert.equal(m.nextCelebration(),null);
});
test('settings validate, persist and toggle elements; command use quiets the hints',async()=>{
  const {m,at}=await make();assert.throws(()=>m.configure({hintSeconds:1}),/hintSeconds/);assert.throws(()=>m.configure({surge:{hypeLevel:0}}),/hypeLevel/);
  m.configure({hints:[{cmd:'!voyager',text:'Your card'},{cmd:'',text:'dropped'}],surge:{hypeLevel:6,label:''},promoMin:5});
  assert.equal(m.settings.hints.length,1);assert.equal(m.settings.surge.label,'CREW SURGE');assert.equal(m.settings.promoMin,5);
  m.setElement('ticker',false);assert.equal(m.overlay().elements.ticker,false);assert.throws(()=>m.setElement('nope',true),/Unknown/);
  await m.saving;const again=await new Moments({dataDir:m.dataDir,now:()=>0}).load();assert.equal(again.settings.surge.hypeLevel,6);assert.equal(again.settings.elements.ticker,false);
  m.commandSeen();assert.equal(m.overlay().hintsQuietUntil,1_700_000_000_000+10*60000);
  assert.equal(normalizeSettings({}).elements.toast,false,'medal toasts are off by default (medals.html has its own)');
  assert.equal(m.test('surge').kind,'surge');assert.equal(m.surge().active,true);m.clearSurge();assert.equal(m.surge().active,false);
});
test('points added and stream streaks become batch events, largest first, with the small ones only counted (2.20.65)',async()=>{
  const {m}=await make();
  const e=m.points([{name:'A',platform:'twitch',amount:10,total:100},{name:'B',platform:'kick',amount:150,total:900},{name:'C',platform:'twitch',amount:2,total:50},{name:'D',amount:0}]);
  assert.equal(e.kind,'points');assert.deepEqual(e.items.map(x=>x.name),['B','A'],'2 points is below pointsMin');assert.equal(e.count,3);assert.equal(e.sum,162);assert.equal(e.top.name,'B');
  assert.equal(m.points([]),null);
  const s=m.streaks([{name:'A',platform:'twitch',streak:1,best:4},{name:'B',platform:'twitch',streak:5,best:5},{name:'C',platform:'twitch',streak:2,best:2}]);
  assert.equal(s.kind,'streak');assert.deepEqual(s.items.map(x=>x.streak),[5,2],'a single day is not a streak');assert.equal(s.count,2);
  m.configure({pointsMax:1,streakMax:1,pointsMin:1});const e2=m.points([{name:'A',amount:3},{name:'B',amount:7}]);assert.equal(e2.items.length,1);assert.equal(e2.items[0].name,'B');
  assert.equal(m.overlay().elements.points,true);assert.equal(m.overlay().pointsSeconds,4);assert.equal(m.test('points').kind,'points');assert.equal(m.test('streak').items[0].streak,5);
});
test('screen layout: positions validate, the streak spans the width, the ticker keeps its width, markers toggle (2.20.66)',async()=>{
  const {m}=await make();assert.equal(m.overlay().layout.hints.x,28);
  m.configure({layout:{hints:{x:100,y:200},ticker:{x:40,y:1000,w:900},streak:{x:700,y:300}},markers:{camera:{x:1400,y:700,w:400,h:230,on:false},goals:{on:true}}});
  const o=m.overlay();assert.deepEqual(o.layout.hints,{x:100,y:200,w:420,h:58});assert.deepEqual(o.layout.ticker,{x:40,y:1000,w:900,h:56});assert.equal(o.layout.streak.x,0,'the streak always spans the width');
  assert.deepEqual(m.settings.markers.camera,{x:1400,y:700,w:400,h:230,on:false});assert.equal(m.settings.markers.goals.on,true);
  assert.throws(()=>m.configure({layout:{hints:{x:5000}}}),/Command hints/);assert.throws(()=>m.configure({markers:{camera:{w:1}}}),/Camera/);
  await m.saving;const again=await new Moments({dataDir:m.dataDir,now:()=>0}).load();assert.equal(again.settings.layout.hints.x,100);assert.equal(again.view().layoutDefaults.hints.x,28);
});
test('giveaway goals strip: the switch is an element with no layout box; the goal reading still feeds the chip (2.20.69)',async()=>{
  const {m}=await make();assert.equal(m.overlay().elements.goals,true);assert.equal(m.overlay().layout.goals,undefined);assert.equal(m.settings.markers.goals.on,true);
  m.setElement('goals',false);assert.equal(m.overlay().elements.goals,false);
  m.goalsReading({samples:{silver:{points:30,targetPoints:25},gold:{points:30,targetPoints:50}}});assert.equal(m.nextCelebration().tier,'gold');
});
test('crew surge bonus (2.20.79): bits and gifted subs during a surge owe the extra part of the multiplier, keyed to the account',async()=>{
  const {m,at}=await make();const q=(list)=>({state:{queue:list.map(([id,stage,name,amount,extra])=>({id,stage,name,amount,platform:'twitch',userId:'1'+id.charCodeAt(0),login:name.toLowerCase(),...extra}))}});
  m.fleet(q([]));for(const id of ['a','b','c','d'])m.fleet(q([[id,3,'Fan'+id,1]]));
  assert.equal(m.bonuses.length,0,'no surge yet: gifts outside a surge earn no bonus');
  m.startSurge('manual');m.fleet(q([['e',3,'Gifter',5]]));assert.equal(m.surge().active,true);
  assert.equal(m.bonuses.length,1);assert.equal(m.bonuses[0].bonus,250,'5 gifts x 100 pts x 0.5');assert.equal(m.bonuses[0].key,'twitch:1101');
  m.fleet(q([['f',5,'Cheerer',1000]]));assert.equal(m.bonuses[1].bonus,500,'1000 bits x 1 pt x 0.5');
  m.fleet(q([['g',2,'Subber',1]]));assert.equal(m.bonuses.length,2,'subs are not part of the bits & gifts bonus');
  const pay=m.bonusPayables();assert.equal(pay.length,2);assert.equal(pay[0].scope,'surge');assert.match(pay[0].title,/5 gifted subs/);assert.equal(pay[1].reward,500);
  assert.equal(m.surge().bonus,1.5);assert.equal(m.surge().bonusOwed,750);assert.equal(m.events.find(e=>e.name==='Gifter').bonus,250);
  m.configure({surge:{bonus:false}});m.fleet(q([['h',3,'Late',2]]));assert.equal(m.bonuses.length,2,'bonus off');
  m.configure({surge:{bonus:true,multiplier:2,pointsPerGift:50}});m.fleet(q([['i',3,'Double',2]]));assert.equal(m.bonuses[2].bonus,100,'2 gifts x 50 x 1.0');
  await m.saving;const again=await new Moments({dataDir:m.dataDir,now:()=>0}).load();assert.equal(again.bonuses.length,3,'bonuses persist');
  assert.throws(()=>m.configure({surge:{multiplier:9}}),/multiplier/);
});

test('2.39.0 the HUD carries the game leaderboard for Prospect Run and Bounty Hunt, and the Dreadnought comes first',async()=>{
  const {mkdtemp}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {Moments}=await import('../local/moments.mjs');
  let boss=null,game={kind:'bounty',title:'Position fix 40%',pct:40,leaders:[{name:'Nova',value:5}]};
  const m=await new Moments({dataDir:await mkdtemp(join(tmpdir(),'voyager-mom-')),boss:()=>boss,game:()=>game}).load();
  assert.deepEqual(m.overlay().game,game);assert.equal(m.overlay().dread,null);
  boss={phase:'battle',hp:50,maxHp:100,leaders:[]};assert.equal(m.overlay().game,null);assert.equal(m.overlay().dread.phase,'battle');
  boss=null;game=null;assert.equal(m.overlay().game,null);
});

test('2.51.0 crew surge: only a hype train above level 4 or the streamer starts one, for 3 minutes, and supports do not extend it',async()=>{
  const {m,at}=await make();const g=(id,stage,name,amount)=>({state:{queue:[{id,stage,name,amount,platform:'twitch',userId:'9'+id.charCodeAt(0),login:name.toLowerCase()}]}});m.fleet({state:{queue:[]}});
  assert.equal(DEFAULTS.surge.durationMinutes,3);assert.equal(DEFAULTS.surge.hypeLevel,5);assert.equal(DEFAULTS.surge.multiplier,1.5);
  assert.equal(m.hypeTrain({type:'HypeTrainStart',level:1}),null);for(const level of [2,3,4])assert.equal(m.hypeTrain({type:'HypeTrainLevelUp',level}),null,'level '+level+' is not enough');assert.equal(m.surge().active,false);
  const s=m.hypeTrain({type:'HypeTrainLevelUp',level:5});assert.equal(s.active,true);assert.equal(s.source,'hype');assert.equal(s.level,5);const T=s.until-3*60000;assert.equal(T,1700000000000);
  at(60000);assert.equal(m.hypeTrain({type:'HypeTrainUpdate',level:5}),null,'the same level does not start it again');assert.equal(m.surge().until,T+3*60000);
  m.fleet(g('a',3,'Gifter',2));m.fleet(g('b',5,'Cheerer',400));m.fleet(g('c',2,'Subber',1));m.fleet(g('d',1,'Follower',1));
  assert.deepEqual(m.bonuses.map(b=>[b.name,b.kind,b.base,b.bonus,b.multiplier]),[['Gifter','gift',200,100,1.5],['Cheerer','bits',400,200,1.5]],'gifted subs and bits only, the extra half');
  assert.equal(m.surge().until,T+3*60000,'supports do not extend the surge');assert.equal(m.surge().count,2);
  at(60000);assert.equal(m.hypeTrain({type:'HypeTrainLevelUp',level:6}).until,T+4*60000,'2.51.1: the next level adds one minute');assert.equal(m.hypeTrain({type:'HypeTrainLevelUp',level:7}).until,T+5*60000,'and the one after that another');assert.equal(m.surge().level,7);
  at(3*60000);assert.equal(m.surge().active,false);assert.equal(m.hypeTrain({type:'HypeTrainLevelUp',level:8}).until,T+6*60000,'a level reached after it ran out: one minute');at(60000);assert.equal(m.surge().active,false);at(-60000);m.clearSurge();m.fleet(g('e',3,'Late',5));assert.equal(m.bonuses.length,2,'after the surge: no bonus');
  m.hypeTrain({type:'HypeTrainEnd',level:6});assert.equal(m.hypeTrain({type:'HypeTrainLevelUp',level:5}).active,true,'a new train can start one again');m.clearSurge();assert.equal(m.surge().active,false);
  // by hand
  at(5*60000);const h=m.startSurge('manual');assert.equal(h.source,'manual');assert.equal(h.until,T+13*60000);at(3*60000);assert.equal(m.surge().active,false);
  // hype trains can be switched off, and the level changed
  m.configure({surge:{hype:false}});m.hypeTrain({type:'HypeTrainEnd'});assert.equal(m.hypeTrain({type:'HypeTrainLevelUp',level:9}),null);m.configure({surge:{hype:true,hypeLevel:3}});assert.equal(m.hypeTrain({type:'HypeTrainLevelUp',level:3}).active,true);
  // an install from before 2.51.0 is moved to the new rules once; later changes are kept
  const {writeFile}=await import('node:fs/promises');const {join}=await import('node:path');const {mkdtemp}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const dir=await mkdtemp(join(tmpdir(),'voyager-surge-'));
  await writeFile(join(dir,'moments.json'),JSON.stringify({schema:1,settings:{surge:{count:5,windowMinutes:3,durationMinutes:5,multiplier:2,pointsPerGift:80}}}));
  const old=await new Moments({dataDir:dir,now:()=>0}).load();assert.deepEqual([old.settings.surge.durationMinutes,old.settings.surge.multiplier,old.settings.surge.hypeLevel,old.settings.surge.pointsPerGift],[3,1.5,5,80]);
  old.configure({surge:{durationMinutes:4}});await old.saving;assert.equal((await new Moments({dataDir:dir,now:()=>0}).load()).settings.surge.durationMinutes,4);
});
