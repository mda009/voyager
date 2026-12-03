import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PointsAudit,audit,classify,findStreams,readMovements,normalizeAuditSettings} from '../local/points-audit.mjs';

const MIN=60000,T0=Date.parse('2026-12-05T08:00:00Z');
const W='Watchtime / 1 point per 10 minutes',V=t=>'Voyager control / '+t;
const mv=(key,name,delta,label,at)=>({key,name,delta,label,at});
// a clean 3-hour stream: watch time every 10 minutes for three members, one muster each, one Battleship MVP
function clean(){const m=[];for(let i=0;i<=18;i++)for(const [k,n] of [['twitch:1','NebulaKnight'],['twitch:2','OrbitOtter'],['twitch:3','AuroraFox']])m.push(mv(k,n,1,W,T0+i*10*MIN));
  for(const [k,n] of [['twitch:1','NebulaKnight'],['twitch:2','OrbitOtter']])m.push(mv(k,n,2,V('Daily muster (Muster)'),T0+5*MIN));
  m.push(mv('twitch:1','NebulaKnight',50,V('Battleship MVP (Game MVP)'),T0+60*MIN),mv('twitch:3','AuroraFox',5,'StreamUP / TwitchFirstWord',T0+MIN),mv('twitch:2','OrbitOtter',700,'StreamUP / TwitchGiftBomb',T0+90*MIN),mv('twitch:2','OrbitOtter',-1200,'Silver Membership Purchase',T0+95*MIN));
  return m.sort((a,b)=>a.at-b.at);}
const GAMES=[{game:'battleship',at:T0+59*MIN,mvpPoints:50}];

test('labels are sorted into groups, and a stream is a run of watch-time points',()=>{
  assert.deepEqual(classify(W),{group:'watch',points:1,minutes:10});assert.equal(classify('Watchtime / 5 points per 15 minutes').points,5);
  assert.deepEqual(classify(V('Bounty Hunt MVP (Game MVP)')),{group:'voyager',title:'Bounty Hunt MVP (Game MVP)',game:'bounty'});assert.equal(classify(V('Mission: Hold the Line (week of 1/12/2026)')).game,'');
  assert.equal(classify('StreamUP / KickFirstWords').group,'first');assert.equal(classify('[Currency Core] - First Words').group,'first');assert.equal(classify('StreamUP / TwitchReSub').group,'events');
  assert.equal(classify('Gold Membership Purchase').group,'membership');assert.equal(classify('GOLD FAST TRACK').group,'membership');assert.equal(classify('unclassified').group,'unclassified');assert.equal(classify('').group,'unclassified');
  const m=clean();m.push(mv('twitch:1','NebulaKnight',1,W,T0+400*MIN),mv('twitch:1','NebulaKnight',1,W,T0+405*MIN));   // a 5-minute blip later is not a stream
  assert.deepEqual(findStreams(m.sort((a,b)=>a.at-b.at)),[{start:T0,end:T0+180*MIN}]);
});

test('a clean stream passes: time, games and rewards all add up',()=>{
  const r=audit({start:T0,end:T0+180*MIN,movements:clean(),games:GAMES});
  assert.equal(r.verdict,'ok');assert.equal(r.flags.length,0);assert.equal(r.minutes,180);assert.equal(r.excess,0);assert.deepEqual(r.games,[{game:'battleship',name:'Battleship',played:1}]);
  assert.equal(r.earners,3);assert.equal(r.total,19*3+4+50+5+700);assert.equal(r.members[0].name,'OrbitOtter');assert.equal(r.members[0].spent,1200,'spending is shown but is not a fault');
  assert.deepEqual(r.groups.map(g=>[g.group,g.points]),[['events',700],['watch',57],['voyager',54],['first',5]]);
});

test('a reward paid again and again is a fault, with the points that should not have been paid',()=>{
  const m=clean();for(let i=0;i<12;i++)m.push(mv('twitch:2','OrbitOtter',50,V('Voyager Dreadnought: The Dreadnought MVP · 1,770 damage (Invalid Date)'),T0+(20+i*10)*MIN));
  const r=audit({start:T0,end:T0+180*MIN,movements:m,games:[...GAMES,{game:'dreadnought',at:T0+15*MIN,mvpPoints:50},{game:'dreadnought',at:T0+100*MIN,mvpPoints:50}]});
  assert.equal(r.verdict,'fault');assert.equal(r.excess,550);const f=r.flags[0];assert.equal(f.kind,'repeat');assert.equal(f.name,'OrbitOtter');assert.match(f.text,/paid 12 times \(600 points\); it should be paid once/);
  assert.equal(r.members.find(x=>x.name==='OrbitOtter').flags,1);
});

test('game bonuses are held to the number of games played, and to what Voyager has on file',()=>{
  const m=clean();m.push(mv('twitch:1','NebulaKnight',50,V('Battleship MVP (Game MVP)'),T0+70*MIN),mv('twitch:2','OrbitOtter',50,V('Battleship MVP (Game MVP)'),T0+71*MIN));
  let r=audit({start:T0,end:T0+180*MIN,movements:m,games:GAMES});   // three bonuses, one game
  assert.deepEqual(r.flags.map(f=>[f.level,f.kind,f.excess]),[['fault','repeat',50],['fault','games',50]]);assert.match(r.flags[1].text,/Battleship: MVP bonuses for 2 games paid \(100 points\) but only 1 game was played/);assert.equal(r.excess,100);
  r=audit({start:T0,end:T0+180*MIN,movements:m,games:[...GAMES,{game:'battleship',at:T0+65*MIN,mvpPoints:50},{game:'battleship',at:T0+69*MIN,mvpPoints:50}]});assert.equal(r.verdict,'ok','three games, three bonuses');
  r=audit({start:T0,end:T0+180*MIN,movements:m,games:[]});assert.deepEqual(r.flags.filter(f=>f.kind==='games').map(f=>f.level),['review'],'no game on record: a late payment is possible, so it is a review');
  // the same title twice is fine when Voyager itself has two of them on file (two identical crew surges), and a wrong size is caught
  const s=clean(),surge='Crew surge x1.5: 200 bits (Crew surge 5/12/2026)';s.push(mv('twitch:2','OrbitOtter',100,V(surge),T0+30*MIN),mv('twitch:2','OrbitOtter',100,V(surge),T0+40*MIN));
  assert.equal(audit({start:T0,end:T0+180*MIN,movements:s,games:GAMES}).flags[0].kind,'repeat');
  assert.equal(audit({start:T0,end:T0+180*MIN,movements:s,games:GAMES,expected:[{key:'twitch:2',reason:surge,reward:100},{key:'twitch:2',reason:surge,reward:100}]}).verdict,'ok');
  r=audit({start:T0,end:T0+180*MIN,movements:s,games:GAMES,expected:[{key:'twitch:2',reason:surge,reward:60},{key:'twitch:2',reason:surge,reward:60}]});assert.deepEqual(r.flags.map(f=>[f.kind,f.excess]),[['amount',80]]);
});

test('watch time is held to the length of the stream; big unexplained movements and unusual totals are for review',()=>{
  const m=clean();for(let i=0;i<30;i++)m.push(mv('twitch:3','AuroraFox',1,W,T0+i*6*MIN+1));m.push(mv('twitch:1','NebulaKnight',3040,'unclassified',T0+50*MIN),mv('twitch:3','AuroraFox',5,'StreamUP / TwitchFirstWord',T0+120*MIN),mv('twitch:9','mdavoyagergold',6000,'unclassified',T0+51*MIN));
  const r=audit({start:T0,end:T0+180*MIN,movements:m.sort((a,b)=>a.at-b.at),games:GAMES,skip:x=>/^mdavoyager/.test(x.name)});
  assert.deepEqual(r.flags.map(f=>[f.level,f.kind,f.name,f.excess]),[['fault','watch','AuroraFox',30],['review','total','NebulaKnight',0],['review','large','NebulaKnight',0],['review','first','AuroraFox',0]]);
  assert.match(r.flags[0].text,/49 points in a 180-minute stream \(at most 19\)/);assert.equal(r.verdict,'fault');assert.equal(r.members.some(x=>x.name==='mdavoyagergold'),false,'the tier accounts are left out');
  assert.equal(audit({start:T0,end:T0+180*MIN,movements:m,games:GAMES,skip:x=>/^mdavoyager/.test(x.name),settings:{maxEarned:5000,large:4000}}).flags.some(f=>f.level==='review'&&f.kind!=='first'),false,'the limits are yours to set');
  assert.deepEqual(normalizeAuditSettings({quietMinutes:1,large:'x',maxEarned:2500,enabled:false}),{enabled:false,quietMinutes:30,large:500,maxEarned:2500});
});

test('the check runs by itself once the stream has ended, once, from the ledger files',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'voyager-audit-ledger-')),dataDir=await mkdtemp(join(tmpdir(),'voyager-audit-'));let now=T0+60*MIN;const got=[],faults=[];
  const line=m=>JSON.stringify({kind:'movement',key:m.key,name:m.name,delta:m.delta,actionLabel:m.label,happenedAt:m.at,at:m.at+3000})+'\n';
  const m=clean();for(let i=0;i<6;i++)m.push(mv('twitch:2','OrbitOtter',50,V('Bounty Hunt MVP (Game MVP)'),T0+(30+i*10)*MIN));
  await writeFile(join(folder,'ledger-2026-12-05.jsonl'),'﻿'+m.map(line).join('')+'{"kind":"label"}\nnot json "movement"\n'+JSON.stringify({kind:'movement',key:'twitch:1',delta:null})+'\n');
  assert.equal((await readMovements(folder,T0-MIN)).length,m.length);
  const a=await new PointsAudit({dataDir,folder,now:()=>now,games:()=>[{game:'bounty',at:T0+29*MIN,mvpPoints:50},{game:'bounty',at:T0+10*MIN,mvpPoints:50,practice:true},{game:'bounty',at:T0-600*MIN,mvpPoints:50}],onReport:r=>got.push(r),onFault:(r,f,over)=>faults.push(over)}).load();
  now=T0+190*MIN;const during=await a.tick();assert.equal(during.final,false,'still live: checked quietly');assert.equal(got.length,0);assert.equal(faults.length,1,'but a reward paid too often is raised at once');assert.equal(faults[0],250);await a.tick();assert.equal(faults.length,1,'and not again while it has not grown');
  const live=await a.run();assert.equal(live.final,false);assert.equal(live.verdict,'fault');assert.equal(got.length,0,'a look during the stream is not the end-of-stream report');
  now=T0+215*MIN;const r=await a.tick();assert.equal(r.final,true);assert.equal(r.excess,250);assert.equal(r.gamesPlayed,1,'practice runs and earlier streams are not counted');assert.equal(got.length,1);
  assert.equal(await a.tick(),null,'checked once');assert.equal(a.view().history.length,1);assert.equal(a.view().latest.verdict,'fault');
  const again=await new PointsAudit({dataDir,folder,now:()=>now}).load();assert.equal(again.view().latest.excess,250,'the report is kept');assert.equal(await again.tick(),null);
  again.configure({enabled:false});assert.equal(await again.tick(),null);
  const none=new PointsAudit({dataDir,folder:await mkdtemp(join(tmpdir(),'voyager-audit-empty-')),now:()=>now});assert.equal(await none.tick(),null);await assert.rejects(()=>none.run(),/No stream was found/);
});
