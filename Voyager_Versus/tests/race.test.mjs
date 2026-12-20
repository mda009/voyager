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
    assert.equal(t.tickets.length,1);const g=t.tickets[0];assert.match(g.id,/^race-/);assert.equal(g.grants.length,10);assert.deepEqual(g.grants.map(z=>z.tickets),[10,9,8,7,6,5,4,3,2,1],'3.7.2: by finishing place');assert.equal(g.grants[0].name,x.winner.name);assert.equal(x.winnerTotal,10);
    assert.equal(t.results[0].mvpPoints,50);assert.equal(t.results[0].crewList.filter(m=>m.mvp).length,1);assert.match(t.said.at(-1),new RegExp(x.winner.name+' WINS the Slipstream Race! 2nd: .* Giveaway tickets for the top 10: 10, 9, 8, 7, 6, 5, 4, 3, 2, 1\\.'));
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

test('3.7.2 payout: only the top ten are paid, 10 for the winner down to 1 for tenth; cheers and subs pay nothing; the winner is MVP for 50 points',async()=>{
  assert.deepEqual([RACE_DEFAULTS.winnerTickets,RACE_DEFAULTS.places,RACE_DEFAULTS.winnerPoints],[10,10,50]);assert.equal(RACE_DEFAULTS.tickets,undefined);
  const t=await make(21),{r}=t;r.start({});for(let i=0;i<14;i++)t.chat(i,'!race');t.run(30000);t.run(5000);
  // Heavy cheering and gifting by racers and by an outsider: the race is upset, the payout is not.
  for(const [kind,id,amount] of [['bits','1',5000],['gift','3',5],['sub','5',1],['bits','outsider',10000],['gift','outsider',50]])assert.equal(r.support({kind,platform:'twitch',userId:id,login:'racer'+id,name:'Racer'+id,amount}).ok,true);
  while(r.race&&r.race.phase==='race'){t.add(100);r.tick();}
  const x=r.race.result,g=t.tickets[0].grants,order=r.standings().map(m=>m.name);
  assert.equal(g.length,10,'ten of the fourteen racers are paid');assert.deepEqual(g.map(z=>z.tickets),[10,9,8,7,6,5,4,3,2,1]);assert.deepEqual(g.map(z=>z.name),order.slice(0,10),'by finishing place');assert.match(t.tickets[0].reason,/top 10 of 14/);
  assert.equal(g[0].name,x.winner.name);assert.deepEqual([x.places,x.winnerTotal,x.winnerTickets,x.winnerPoints],[10,10,10,50]);assert.deepEqual(x.top.map(m=>[m.place,m.tickets]),g.map((z,i)=>[i+1,10-i]));
  assert.ok(r.race.finished>=10,'the race runs on until the paid places have crossed the line');assert.ok(!g.some(z=>z.name==='Racerxoutsider'||/outsider/.test(z.name)));
  assert.equal(t.results[0].mvpPoints,50);assert.deepEqual(t.results[0].crewList.filter(m=>m.mvp).map(m=>m.name),[x.winner.name],'the winner is the MVP');
  assert.match(t.said.at(-1),new RegExp('Giveaway tickets for the top 10: 10, 9, 8, 7, 6, 5, 4, 3, 2, 1\\. '+x.winner.name+' also earns 50 Voyager points as MVP\\.'));
  // Fewer racers than places: each still gets their place's amount. Other settings: winner 5, three places.
  const few=await make(22);few.r.start({});for(let i=0;i<3;i++)few.chat(i,'!race');few.run(31000);while(few.r.race&&few.r.race.phase==='race'){few.add(100);few.r.tick();}assert.deepEqual(few.tickets[0].grants.map(z=>z.tickets),[10,9,8]);
  const own=await make(23,{winnerTickets:5,places:3});own.r.start({});for(let i=0;i<8;i++)own.chat(i,'!race');own.run(31000);while(own.r.race&&own.r.race.phase==='race'){own.add(100);own.r.tick();}assert.deepEqual(own.tickets[0].grants.map(z=>z.tickets),[5,4,3]);
  // Payouts saved by 3.7.0 / 3.7.1 meant something else: they are replaced once; later choices are kept.
  const {writeFile}=await import('node:fs/promises');for(const [schema,saved,want] of [[1,{tickets:10,winnerTickets:2},[10,10]],[2,{tickets:2,bitsTickets:2,giftTickets:2,winnerTickets:10},[10,10]],[3,{winnerTickets:6,places:4},[6,4]]]){
    const d=await mkdtemp(join(tmpdir(),'voyager-race-old-'));await writeFile(join(d,'race.json'),JSON.stringify({schema,settings:{enabled:true,announce:true,lobbySeconds:30,raceSeconds:150,cooldownSeconds:120,winnerPoints:50,...saved}}));
    const got=await new SlipstreamRace({dataDir:d}).load();assert.deepEqual([got.settings.winnerTickets,got.settings.places],want,'schema '+schema);assert.equal(got.settings.bitsTickets,undefined);}
});

test('3.7.0 hazards upset the race at random, and the settings are checked',async()=>{
  const seen=new Set();for(const seed of [1,2,3,4,5,6,7,8]){const t=await make(seed),{r}=t;r.start({practice:true});for(let i=0;i<12;i++)t.chat(i,'!race');t.run(30000);
    while(r.race&&r.race.phase==='race'){t.add(100);r.tick();for(const e of r.race.events)if(e.kind==='hazard')seen.add(e.hazard);}
    assert.equal(t.tickets.length,0,'a practice race pays nothing');assert.equal(r.race.result.places,0);assert.equal(r.race.result.winnerPoints,0);assert.equal(r.history.length,0);assert.match(t.said.at(-1),/Practice race, no tickets/);}
  assert.deepEqual([...seen].sort(),HAZARDS.map(h=>h.key).sort(),'every hazard turns up');
  const e=await make(1);e.r.start({});e.run(31000);assert.equal(e.r.race.result.outcome,'empty');assert.match(e.said.at(-1),/Nobody lined up/);e.run(9000);assert.equal(e.r.race,null);
  assert.throws(()=>normalizeRaceSettings({raceSeconds:30}),/Race seconds must be 60 to 300/);assert.throws(()=>normalizeRaceSettings({winnerTickets:1.5}),/Tickets for the winner/);assert.throws(()=>normalizeRaceSettings({places:0}),/Places that earn tickets must be 1 to 50/);
  const off=await make(1);off.r.configure({enabled:false});assert.throws(()=>off.r.start({}),/Turn Slipstream Race on first/);assert.equal(off.r.overlay().race,null);
});

test('3.7.0 Slipstream Race took Bounty Hunt\'s place: viewer calls, the awards show and the website',async()=>{
  assert.ok(CALL_GAMES.some(g=>g.key==='race'&&g.words.includes('!race')));assert.ok(!CALL_GAMES.some(g=>g.key==='bounty'));
  assert.ok(AWARD_GAMES.some(g=>g.key==='race'&&g.prefix==='race-'));assert.ok(!AWARD_GAMES.some(g=>g.key==='bounty'));
  const t=await make(13),{r}=t;r.start({});for(let i=0;i<4;i++)r.chat({text:'!race',platform:'twitch',userId:String(i),name:names[i]});assert.deepEqual([r.share().phase,r.share().racers,r.share().leader],['lobby',4,'']);
  t.run(30000);t.run(5000);const s=r.share();assert.equal(s.phase,'race');assert.ok(names.includes(s.leader));assert.ok(s.pct>0&&s.pct<10);assert.ok(!JSON.stringify(r.overlay()).includes('twitch:'),'the overlay carries display names only');
});

test('3.8.0 the 3D circuit: the overlay carries up to 40 ships with their state, and the flat view is the fallback',async()=>{
  const {readFile}=await import('node:fs/promises'),root=new URL('../../',import.meta.url);
  const t=await make(31),{r}=t;r.start({practice:true});for(let i=0;i<70;i++)t.chat(i,'!race');let o=r.overlay().race;assert.equal(o.pack.length,64,'3.9.6: up to 64 ships, so a race of 50 shows everyone');assert.equal(o.lanes.length,12);assert.ok(o.pack.every(m=>m.p===0&&m.f===0&&typeof m.name==='string'));
  t.run(30000);t.run(4000);t.chat(3,'!boost');r.support({kind:'bits',platform:'twitch',userId:'x',name:'CometCass',amount:100});o=r.overlay().race;
  assert.deepEqual(o.pack.slice(0,12).map(m=>m.n),o.lanes.map(m=>m.n),'the same order as the timing tower');assert.equal(o.pack.filter(m=>m.f&2).length,3,'three slowed by the ion pulse');assert.ok(o.pack.find(m=>m.n===3)?.f&1||!o.pack.some(m=>m.n===3),'a boosting ship is flagged');
  for(let i=1;i<o.pack.length;i++)assert.ok(o.pack[i-1].p>=o.pack[i].p);assert.ok(!JSON.stringify(o.pack).includes('twitch:'));
  while(r.race&&r.race.phase==='race'){t.add(100);r.tick();}assert.ok(r.overlay().race.pack.filter(m=>m.f&16).length>=10,'finishers are flagged');
  const scene=await readFile(new URL('race-3d.js',root),'utf8'),hud=await readFile(new URL('race-overlay.js',root),'utf8'),page=await readFile(new URL('Voyager_Race_Overlay.html',root),'utf8');
  assert.match(scene,/export const LAPS=3,MAX=64/);assert.match(scene,/'\/vendor\/three\.module\.min\.js'/);for(const shot of ['chase','side','nose','heli','battle','wide','finish','winner','grid'])assert.ok(scene.includes("'"+shot+"'"),shot);
  assert.doesNotMatch(scene,/https?:\/\//,'no outside files');assert.match(hud,/import\('\.\/race-3d\.js\?v=/);assert.match(hud,/using the flat view/);assert.match(hud,/get\('flat'\)==='1'/);assert.match(page,/id="world"/);assert.match(page,/id="stage"/);
});

test('3.10.1 the overlay is told which platform each racer joined from, in the lobby, the race and the result',async()=>{
  const t=await make(21),{r}=t;r.start({});const from=['twitch','youtube','kick','youtube'];
  from.forEach((platform,i)=>r.chat({text:'!race',platform,userId:'u'+i,login:'u'+i,name:['NebulaKnight','AuroraFox','StarlingVex','QuasarJo'][i]}));
  let o=r.overlay().race;assert.equal(o.phase,'lobby');assert.deepEqual(o.grid.map(m=>m.platform),from);
  t.run(RACE_DEFAULTS.lobbySeconds*1000+2000);o=r.overlay().race;assert.equal(o.phase,'race');
  const byName=Object.fromEntries(o.lanes.map(m=>[m.name,m.platform]));assert.deepEqual(byName,{NebulaKnight:'twitch',AuroraFox:'youtube',StarlingVex:'kick',QuasarJo:'youtube'});
  t.run(400000);const x=t.results[0];assert.ok(x&&x.podium.length===3);for(const m of [...x.podium,...x.top])assert.ok(from.includes(m.platform),m.name);
  const {readFile}=await import('node:fs/promises'),o2=await readFile(new URL('../../race-overlay.js',import.meta.url),'utf8'),h=await readFile(new URL('../../Voyager_Race_Overlay.html',import.meta.url),'utf8');
  assert.match(o2,/const PLAT=\{twitch:\['TW','TWITCH'/);assert.match(o2,/plat\(m\.platform,x0\+58/);assert.match(o2,/ON THE GRID/);assert.match(h,/#tags i\.youtube\{/);assert.match(h,/race-overlay\.js\?v=3\.13\.0/);
});

test('3.13.0 hazards: no wormhole, turret fire hits the leaders, a debris field and an asteroid shower, never the same one twice running',async()=>{
  assert.deepEqual(HAZARDS.map(h=>h.key),['turrets','debris','asteroids','flare','stall','tailwind']);assert.ok(!HAZARDS.some(h=>/wormhole/i.test(h.key+h.label+h.line)));
  const kinds=[],byKind={};for(const seed of [11,12,13,14,15,16]){const t=await make(seed),{r}=t;r.start({practice:true});for(let i=0;i<24;i++)t.chat(i,'!race');t.run(30000);let last=0,prev='';
    while(r.race&&r.race.phase==='race'){const before=new Map([...r.race.racers.values()].map(m=>[m.name,m.p]));t.add(100);r.tick();
      for(const e of r.race.events)if(e.kind==='hazard'&&e.seq>last){last=e.seq;kinds.push(e.hazard);assert.notEqual(e.hazard,prev,'not the same hazard twice running');prev=e.hazard;(byKind[e.hazard]||(byKind[e.hazard]=[])).push(e);
        assert.ok(Array.isArray(e.targets)&&e.targets.length>=e.hit.length&&e.targets.length<=16,'the screen is told who was hit');
        for(const m of r.race.racers.values())assert.ok(m.p-before.get(m.name)<.02,'nobody is thrown forward by a hazard');}}}
  assert.deepEqual([...new Set(kinds)].sort(),['asteroids','debris','flare','stall','tailwind','turrets']);
  for(const e of byKind.turrets){assert.ok(e.targets.length>=1&&e.targets.length<=4,'one to four ships');assert.equal(e.amount,e.targets.length);}
  for(const e of byKind.asteroids)assert.ok(e.targets.length<=Math.ceil(24/3)+1,'only the middle of the pack');
  const {readFile}=await import('node:fs/promises'),s3=await readFile(new URL('../../race-3d.js',import.meta.url),'utf8'),ov=await readFile(new URL('../../race-overlay.js',import.meta.url),'utf8'),h=await readFile(new URL('../../Voyager_Race_Overlay.html',import.meta.url),'utf8');
  assert.match(s3,/function hazardStart\(kind,list\)/);assert.match(s3,/event\(kind,list,hazard='',targets=null\)/);for(const k of ['tBase.count=tGun.count=0','junk.count=0','rock.count=0'])assert.ok(s3.includes(k),k+': hidden when its hazard is over');
  assert.match(ov,/scene\.event\(e\.kind,e\.kind==='boost'\|\|e\.kind==='win'\?\[e\.name\]:e\.hit,e\.hazard\|\|'',e\.targets\|\|null\)/);assert.match(ov,/function flareWash\(now\)/);assert.match(ov,/race-3d\.js\?v=3\.13\.0/);assert.match(h,/race-overlay\.js\?v=3\.13\.0/);
});
