import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SlipstreamRace,RULES,RACE_DEFAULTS,HAZARDS,normalizeRaceSettings} from '../local/race.mjs';
import {CALL_GAMES} from '../local/game-calls.mjs';
import {AWARD_GAMES} from '../local/awards.mjs';

async function make(seed=42,settings={}){
  let s=seed,now=1_800_000_000_000;const rnd=()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296;},said=[],tickets=[],results=[];
  const r=await new SlipstreamRace({dataDir:await mkdtemp(join(tmpdir(),'voyager-race-')),now:()=>now,random:rnd,say:t=>said.push(t),onTickets:g=>tickets.push(g),onResult:x=>results.push(x)}).load();
  r.configure({cooldownSeconds:0,...settings});
  const chat=(i,text)=>r.chat({text,platform:'twitch',userId:String(i),login:'racer'+i,name:'Racer'+i});
  const run=(ms,each=()=>{})=>{for(let t=0;t<ms&&r.race;t+=100){now+=100;each();r.tick();}};
  return {r,said,tickets,results,chat,run,add:ms=>{now+=ms;},now:()=>now,rnd};
}
const names=['NebulaKnight','AuroraFox','StarlingVex','QuasarJo','OrbitOtter','CometCass'];

test('3.7.0 Slipstream Race: line up with !race, race for about two and a half minutes, everyone earns tickets and the winner a bonus',async()=>{
  assert.equal(RACE_DEFAULTS.raceSeconds,150);assert.equal(RULES.boosts,2);
  const t=await make(7),{r}=t;assert.equal(t.chat(1,'!race'),null,'nothing to join before a race is started');
  r.start({});assert.match(t.said[0],/SLIPSTREAM RACE: the grid is forming\. Type !race in the next 30 seconds/);assert.throws(()=>r.start({}),/already under way/);
  for(let i=0;i<8;i++)assert.deepEqual(t.chat(i,i%2?'!race':'!join'),{ok:true,joined:true});assert.deepEqual(t.chat(0,'!race'),{ok:true,joined:true},'typing it twice is harmless');assert.equal(r.race.racers.size,8);
  assert.equal(t.chat(3,'hello'),null);assert.equal(r.overlay().race.grid.length,8);
  t.run(30000);assert.equal(r.race.phase,'race');assert.match(t.said.at(-1),/GO! 8 racers off the line\. Type !boost/);
  assert.deepEqual(t.chat(99,'!race'),{ok:false,late:true},'the grid closes at the start');assert.equal(r.race.racers.size,8);
  assert.equal(r.overlay().race.phase,'race');assert.equal(r.overlay().race.lanes.length,8);r.stop();assert.equal(r.race,null);assert.match(t.said.at(-1),/called off/);assert.equal(t.tickets.length,0);
});

test('3.7.0 a whole race: length, hazards, podium, tickets and the winner\'s points',async()=>{
  for(const seed of [3,11,29,57,101]){const t=await make(seed),{r}=t;r.start({});for(let i=0;i<10;i++)t.chat(i,'!race');t.run(30000);const t0=t.now();let winAt=0,lanes=0;
    while(r.race&&r.race.phase==='race'){t.add(100);if(t.rnd()<.02)t.chat(Math.floor(t.rnd()*10),'!boost');r.tick();if(!winAt&&r.race.winnerAt)winAt=r.race.winnerAt-t0;lanes=Math.max(lanes,r.overlay().race.lanes.length);}
    const x=r.race.result,secs=winAt/1000;assert.ok(secs>120&&secs<180,'seed '+seed+': the winner took '+secs+' s, about two and a half minutes');assert.equal(x.outcome,'finished');assert.equal(x.racers,10);assert.equal(lanes,10);
    assert.ok(x.hazards>=4&&x.hazards<=8,'hazards '+x.hazards);assert.equal(x.podium.length,3);assert.equal(x.podium[0].name,x.winner.name);assert.equal(new Set(x.podium.map(p=>p.name)).size,3);
    assert.equal(t.tickets.length,1);const g=t.tickets[0];assert.match(g.id,/^race-/);assert.equal(g.grants.length,10,'every racer is paid');assert.deepEqual([...new Set(g.grants.map(z=>z.tickets))].sort((a,b)=>a-b),[2,12],'3.7.1: 2 for taking part, the winner 12');assert.equal(g.grants.filter(z=>z.tickets===12).length,1);assert.equal(g.grants.find(z=>z.tickets===12).name,x.winner.name);assert.equal(x.winnerTotal,12);
    assert.equal(t.results[0].mvpPoints,50);assert.equal(t.results[0].crewList.filter(m=>m.mvp).length,1);assert.match(t.said.at(-1),new RegExp(x.winner.name+' WINS the Slipstream Race! 2nd: .* Every racer \\(10\\) earns 2 giveaway tickets\\. The winner takes 12\\.'));
    t.run(26000);assert.equal(r.race,null);assert.equal(r.history[0].winner.name,x.winner.name);assert.equal(r.stats.races,1);}
});

test('3.7.0 !boost is free, twice a race each, and only for racers on the track',async()=>{
  const t=await make(5),{r}=t;r.start({});t.chat(1,'!race');t.chat(2,'!race');assert.deepEqual(t.chat(1,'!boost'),{ok:true,joined:true},'in the lobby !boost only lines you up');t.run(30000);
  const m=r.race.racers.get('twitch:1'),other=r.race.racers.get('twitch:2');t.run(3000);const before=m.p-other.p;
  assert.deepEqual(t.chat(1,'!boost'),{ok:true,boosted:true,left:1});assert.deepEqual(t.chat(1,'!boost'),{ok:false,burning:true},'one at a time');t.run(5200);assert.ok(m.p-other.p>before+.012,'a boost is worth about two per cent of the track');
  assert.deepEqual(t.chat(1,'!boost'),{ok:true,boosted:true,left:0});t.run(5200);assert.deepEqual(t.chat(1,'!boost'),{ok:false,spent:true});assert.deepEqual(t.chat(7,'!boost'),{ok:false,late:true});
  assert.equal(r.overlay().race.lanes.find(l=>l.name==='Racer1').boosts,0);assert.equal(r.overlay().race.lanes.find(l=>l.name==='Racer2').boosts,2);
});

test('3.7.0 cheers and subs slow the leaders; a racer just slowed is shielded; someone who is not racing earns nothing',async()=>{
  const t=await make(9),{r}=t;r.start({});for(let i=0;i<6;i++)t.chat(i,'!race');t.run(30000);t.run(8000);
  assert.equal(r.support({kind:'bits',platform:'twitch',userId:'p1',name:'AuroraFox',amount:50}).ok,false,'under 100 bits does nothing');
  let front=r.order().map(m=>m.key);const a=r.support({kind:'bits',platform:'twitch',userId:'p1',name:'AuroraFox',amount:300});assert.deepEqual([a.kind,a.hit,a.seconds],['pulse',3,10]);
  for(const k of front.slice(0,3)){const m=r.race.racers.get(k);assert.ok(m.slowUntil>t.now());assert.equal(m.slow,RULES.bitsFactor);}for(const k of front.slice(3))assert.equal(r.race.racers.get(k).slowUntil,0);
  assert.equal(r.overlay().race.lanes.filter(l=>l.slow==='slow').length,3);assert.equal(r.race.racers.has('twitch:p1'),false,'paying does not put you in the race');
  const lead=r.race.racers.get(front[0]);t.run(10200);assert.ok(lead.slowUntil<=t.now());assert.ok(lead.shieldUntil>t.now());
  const again=r.support({kind:'sub',platform:'twitch',userId:'p2',name:'StarlingVex'});assert.equal(again.kind,'beam');const now1=r.order()[0];
  if(now1.key===lead.key)assert.equal(again.hit,0,'shielded for six seconds after a slow-down ends');else assert.equal(again.hit,1);
  t.run(RULES.shield+9000);const g=r.support({kind:'gift',platform:'kick',userId:'p3',name:'QuasarJo',amount:3,receipts:['a','b','c']});assert.equal(g.kind,'mines');assert.ok(g.hit>=1&&g.hit<=4);
  assert.equal(r.support({kind:'gift',platform:'kick',userId:'p3',name:'QuasarJo',amount:3,receipts:['a','b','c']}).ok,false,'the same gifts reported twice count once');
  assert.equal(r.support({kind:'bits',platform:'mixer',userId:'x',amount:500}).ok,false);
  while(r.race&&r.race.phase==='race'){t.add(100);r.tick();}assert.equal(t.tickets[0].grants.length,6);assert.ok(!t.tickets[0].grants.some(z=>/AuroraFox|StarlingVex|QuasarJo/.test(z.name)));
});

test('3.7.1 payout: 2 for taking part, +2 for a racer who cheered, +2 for a racer who gifted subs, winner 12 in all',async()=>{
  assert.deepEqual([RACE_DEFAULTS.tickets,RACE_DEFAULTS.bitsTickets,RACE_DEFAULTS.giftTickets,RACE_DEFAULTS.winnerTickets],[2,2,2,10]);
  const t=await make(21),{r}=t;r.start({});for(let i=0;i<6;i++)t.chat(i,'!race');t.run(30000);t.run(5000);
  const pay=(kind,i,amount,extra={})=>r.support({kind,platform:'twitch',userId:String(i),login:'racer'+i,name:'Racer'+i,amount,...extra});
  pay('bits',1,100);pay('bits',1,5000);pay('bits',2,99);                       // racer 1 cheered (twice: still one bonus); 99 bits is under the minimum
  t.run(20000);pay('gift',3,5);pay('gift',4,1);pay('bits',4,250);              // racer 3 gifted; racer 4 did both
  pay('sub',5,1);                                                              // a plain sub slows the leader but is not a gift
  r.support({kind:'bits',platform:'twitch',userId:'outsider',name:'CometCass',amount:10000});r.support({kind:'gift',platform:'twitch',userId:'outsider',name:'CometCass',amount:50}); // not in the race
  while(r.race&&r.race.phase==='race'){t.add(100);r.tick();}
  const x=r.race.result,g=Object.fromEntries(t.tickets[0].grants.map(z=>[z.name,z.tickets])),w=x.winner.name,bonus=n=>n===w?10:0;
  assert.equal(g.Racer0,2+bonus('Racer0'));assert.equal(g.Racer1,4+bonus('Racer1'),'cheering twice is still one bonus');assert.equal(g.Racer2,2+bonus('Racer2'));assert.equal(g.Racer3,4+bonus('Racer3'));assert.equal(g.Racer4,6+bonus('Racer4'));assert.equal(g.Racer5,2+bonus('Racer5'));
  assert.equal(g.CometCass,undefined,'the extras are for racers only');assert.equal(Object.keys(g).length,6);
  assert.deepEqual([x.tickets,x.bitsTickets,x.giftTickets,x.cheered,x.gifted],[2,2,2,2,2]);assert.equal(x.winnerTotal,g[w]);assert.ok(x.winnerTotal>=12);
  assert.match(t.said.at(-1),/Every racer \(6\) earns 2 giveaway tickets\. The winner takes \d+\. \+2 for the 2 racers who cheered\. \+2 for the 2 who gifted subs\./);
  // The extras can be switched off, and a practice race still pays nothing.
  const off=await make(22,{bitsTickets:0,giftTickets:0});off.r.start({});off.chat(1,'!race');off.chat(2,'!race');off.run(31000);off.r.support({kind:'bits',platform:'twitch',userId:'1',name:'Racer1',amount:500});while(off.r.race&&off.r.race.phase==='race'){off.add(100);off.r.tick();}
  assert.deepEqual(off.tickets[0].grants.map(z=>z.tickets).sort((a,b)=>a-b),[2,12]);
  // An install that saved the 3.7.0 defaults is moved to the new payout once; a value the owner chose is kept.
  const {writeFile}=await import('node:fs/promises');const d1=await mkdtemp(join(tmpdir(),'voyager-race-old-'));await writeFile(join(d1,'race.json'),JSON.stringify({schema:1,settings:{...RACE_DEFAULTS,tickets:10,winnerTickets:2}}));
  const moved=await new SlipstreamRace({dataDir:d1}).load();assert.deepEqual([moved.settings.tickets,moved.settings.winnerTickets,moved.settings.bitsTickets],[2,10,2]);
  const d2=await mkdtemp(join(tmpdir(),'voyager-race-own-'));await writeFile(join(d2,'race.json'),JSON.stringify({schema:2,settings:{...RACE_DEFAULTS,tickets:10,winnerTickets:2}}));
  const kept=await new SlipstreamRace({dataDir:d2}).load();assert.deepEqual([kept.settings.tickets,kept.settings.winnerTickets],[10,2]);
});

test('3.7.0 hazards upset the race at random, and the settings are checked',async()=>{
  const seen=new Set();for(const seed of [1,2,3,4,5,6,7,8]){const t=await make(seed),{r}=t;r.start({practice:true});for(let i=0;i<12;i++)t.chat(i,'!race');t.run(30000);
    while(r.race&&r.race.phase==='race'){t.add(100);r.tick();for(const e of r.race.events)if(e.kind==='hazard')seen.add(e.hazard);}
    assert.equal(t.tickets.length,0,'a practice race pays nothing');assert.equal(r.race.result.tickets,0);assert.equal(r.history.length,0);assert.match(t.said.at(-1),/Practice race, no tickets/);}
  assert.deepEqual([...seen].sort(),HAZARDS.map(h=>h.key).sort(),'all five hazards turn up');
  const e=await make(1);e.r.start({});e.run(31000);assert.equal(e.r.race.result.outcome,'empty');assert.match(e.said.at(-1),/Nobody lined up/);e.run(9000);assert.equal(e.r.race,null);
  assert.throws(()=>normalizeRaceSettings({raceSeconds:30}),/Race seconds must be 60 to 300/);assert.throws(()=>normalizeRaceSettings({tickets:1.5}),/Tickets for each racer/);
  const off=await make(1);off.r.configure({enabled:false});assert.throws(()=>off.r.start({}),/Turn Slipstream Race on first/);assert.equal(off.r.overlay().race,null);
});

test('3.7.0 Slipstream Race took Bounty Hunt\'s place: viewer calls, the awards show and the website',async()=>{
  assert.ok(CALL_GAMES.some(g=>g.key==='race'&&g.words.includes('!race')));assert.ok(!CALL_GAMES.some(g=>g.key==='bounty'));
  assert.ok(AWARD_GAMES.some(g=>g.key==='race'&&g.prefix==='race-'));assert.ok(!AWARD_GAMES.some(g=>g.key==='bounty'));
  const t=await make(13),{r}=t;r.start({});for(let i=0;i<4;i++)r.chat({text:'!race',platform:'twitch',userId:String(i),name:names[i]});assert.deepEqual([r.share().phase,r.share().racers,r.share().leader],['lobby',4,'']);
  t.run(30000);t.run(5000);const s=r.share();assert.equal(s.phase,'race');assert.ok(names.includes(s.leader));assert.ok(s.pct>0&&s.pct<10);assert.ok(!JSON.stringify(r.overlay()).includes('twitch:'),'the overlay carries display names only');
});
