import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {StreamAwards,gameWinners,pointsBoard,normalizeAwardSettings,AWARD_GAMES} from '../local/awards.mjs';

const MIN=60000,T0=Date.parse('2026-12-05T08:00:00Z'),W='Watchtime / 1 point per 10 minutes',V=t=>'Voyager control / '+t;
const mv=(key,name,delta,label,at)=>({key,name,delta,label,at});
function moves(){const m=[];for(let i=0;i<=18;i++)for(const [k,n] of [['twitch:1','NebulaKnight'],['twitch:2','OrbitOtter'],['twitch:3','AuroraFox']])m.push(mv(k,n,1,W,T0+i*10*MIN));
  m.push(mv('twitch:1','NebulaKnight',50,V('Battleship MVP (Game MVP)'),T0+60*MIN),mv('twitch:1','NebulaKnight',25,V('Mission: Hold the Line (week of 30/11/2026)'),T0+61*MIN),mv('twitch:3','AuroraFox',5,'StreamUP / TwitchFirstWord',T0+MIN),
    mv('twitch:2','OrbitOtter',5000,'StreamUP / TwitchGiftBomb',T0+90*MIN),mv('twitch:2','OrbitOtter',-1200,'Silver Membership Purchase',T0+95*MIN),mv('twitch:2','OrbitOtter',1200,'SILVER FAST TRACK',T0+94*MIN),mv('twitch:9','mdavoyagergold',3000,'unclassified',T0+96*MIN),
    mv('twitch:4','CometCass',400,V('Old reward'),T0-600*MIN));return m.sort((a,b)=>a.at-b.at);}
const line=m=>JSON.stringify({kind:'movement',key:m.key,name:m.name,delta:m.delta,actionLabel:m.label,happenedAt:m.at,at:m.at})+'\n';
const sources={
  dreadnought:[{endedAt:T0+30*MIN,outcome:'victory',mvp:{key:'twitch:1',name:'NebulaKnight',platform:'twitch',damage:4120}},{endedAt:T0+120*MIN,outcome:'victory',mvp:{key:'twitch:2',name:'OrbitOtter',platform:'twitch',damage:900}},{endedAt:T0+150*MIN,outcome:'victory',mvp:{key:'twitch:1',name:'NebulaKnight',platform:'twitch',damage:2000}},{endedAt:T0+160*MIN,outcome:'escaped',mvp:{key:'twitch:3',name:'AuroraFox',damage:9999}}],
  battleship:[{at:T0+40*MIN,outcome:'victory',practice:false,mvp:{name:'AuroraFox',platform:'kick',hits:3,sinks:1}},{at:T0+50*MIN,outcome:'victory',practice:true,mvp:{name:'CometCass',hits:9}},{at:T0-900*MIN,outcome:'victory',mvp:{name:'CometCass',hits:9}}],
  bounty:[{at:T0+55*MIN,outcome:'escaped',mvp:{name:'QuasarJo',tracks:20}}],prospect:[],
  quiz:[{at:T0+10*MIN,winner:{key:'twitch:3',name:'AuroraFox',platform:'twitch'}},{at:T0+11*MIN,winner:{key:'twitch:3',name:'AuroraFox'}},{at:T0+12*MIN,winner:{key:'twitch:1',name:'NebulaKnight'}},{at:T0+13*MIN,winner:null}],
  versus:[{role:'winner',userId:'7',name:'StarlingVex',createdAt:T0+70*MIN},{role:'runnerUp',userId:'8',name:'QuasarJo',createdAt:T0+70*MIN},{role:'winner',userId:'7',name:'StarlingVex',createdAt:T0+100*MIN},{role:'winner',userId:'8',name:'QuasarJo',createdAt:T0+130*MIN}],
  raffle:[{at:T0+80*MIN,prize:10,winners:[{name:'CometCass',platform:'twitch',ticket:4821},{name:'OrbitOtter',platform:'twitch',ticket:1203}]}]};

test('Stream MVP: points from taking part this stream; supporter points only if asked; purchases and the tier accounts never',()=>{
  let b=pointsBoard(moves(),T0-5*MIN);assert.deepEqual(b.rows.map(r=>[r.rank,r.name,r.value]),[[1,'NebulaKnight',94],[2,'AuroraFox',24],[3,'OrbitOtter',19]]);assert.equal(b.players,3);assert.equal(b.total,137);
  b=pointsBoard(moves(),T0-5*MIN,{support:true});assert.deepEqual(b.rows.map(r=>[r.name,r.value]).slice(0,2),[['OrbitOtter',6219],['NebulaKnight',94]],'with supporter points counted the gift bomb leads; 3.5.3: the fast-track credit of a Tier 2 sub (1,200) is points the member generated, counted once');
  assert.equal(pointsBoard(moves(),T0-5*MIN,{n:2}).rows.length,2);
});

test('Game winners this stream: most MVPs, most correct answers, most Versus wins, and the raffle tickets',()=>{
  const g=gameWinners(sources,T0-5*MIN,T0+300*MIN);
  assert.deepEqual(g.dreadnought.rows.map(r=>[r.name,r.value]),[['NebulaKnight',2],['OrbitOtter',1]],'an escape has no MVP');assert.equal(g.dreadnought.played,3);assert.match(g.dreadnought.rows[0].note,/4,120 damage in one fight/);
  assert.deepEqual(g.battleship.rows.map(r=>[r.name,r.value,r.note]),[['AuroraFox',1,'3 hits · 1 sunk in one battle']],'practice runs and earlier streams do not count');
  assert.deepEqual(g.bounty.rows,[],'a target that escaped has no winner');assert.equal(g.prospect.played,0);
  assert.deepEqual(g.quiz.rows.map(r=>[r.name,r.value]),[['AuroraFox',2],['NebulaKnight',1]]);assert.equal(g.quiz.played,4);
  assert.deepEqual(g.versus.rows.map(r=>[r.name,r.value]),[['StarlingVex',2],['QuasarJo',1]]);assert.equal(g.versus.played,3);
  assert.deepEqual(g.raffle.rows.map(r=>[r.name,r.value,r.note]),[['CometCass',10,'ticket #4821'],['OrbitOtter',10,'ticket #1203']]);
  assert.equal(AWARD_GAMES.length,7);
});

test('The show: tickets are tallied per member as games grant them, each segment can be played, and the whole show runs in order',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'voyager-awards-ledger-')),dataDir=await mkdtemp(join(tmpdir(),'voyager-awards-'));await writeFile(join(folder,'ledger-2026-12-05.jsonl'),moves().map(line).join(''));
  let now=T0+200*MIN;const said=[],status={};
  const a=await new StreamAwards({dataDir,folder,now:()=>now,say:t=>said.push(t),sources:()=>sources,grantStatus:id=>status[id]||''}).load();
  await assert.rejects(()=>a.play('tickets'),/No game tickets have been won/);
  now=T0+41*MIN;a.noteTickets({id:'battleship-aa',reason:'Battleship',grants:[{key:'twitch:1',name:'NebulaKnight',tickets:10},{key:'kick:5',name:'AuroraFox',tickets:12},{key:'twitch:6',name:'Ghost',tickets:0}]});a.noteTickets({id:'battleship-aa',grants:[{key:'twitch:1',name:'NebulaKnight',tickets:10}]});
  now=T0+90*MIN;a.noteTickets({id:'quiz-1',grants:[{key:'twitch:1',name:'NebulaKnight',tickets:1}]});a.noteTickets({id:'boss-9',grants:[{key:'twitch:2',name:'OrbitOtter',tickets:20}]});status['boss-9']='skipped';
  a.noteTickets({id:'ytgoal-x',grants:[{key:'youtube:1',name:'CometCass',tickets:15}]});a.noteTickets({id:'raffle-r',grants:[{key:'twitch:4',name:'CometCass',tickets:10}]});
  now=T0-900*MIN;a.noteTickets({id:'bounty-old',grants:[{key:'twitch:7',name:'IonWake',tickets:99}]});now=T0+200*MIN;
  const st=await a.standings();assert.equal(st.window.from,'ledger');assert.equal(st.window.start,T0-5*MIN);
  assert.deepEqual(st.tickets.rows.map(r=>[r.name,r.value]),[['AuroraFox',12],['NebulaKnight',11],['CometCass',10]],'a repeat grant, a goal reward, an earlier stream and a grant the giveaway refused are all left out');assert.equal(st.tickets.total,33);
  assert.equal(st.points.rows[0].name,'NebulaKnight');
  let s=await a.play('points');assert.equal(s.kind,'points');assert.equal(s.title,'Stream MVP');assert.equal(s.rows[0].name,'NebulaKnight');assert.equal(s.endsAt-s.startedAt,28000);assert.equal(a.overlay().show.id,s.id);
  await Promise.resolve();assert.match(said.at(-1),/Stream MVP: NebulaKnight with 94 Voyager points earned this stream! Runners-up: AuroraFox, OrbitOtter\./);
  s=await a.play('game',{game:'quiz'});assert.equal(s.title,'Quiz Master');assert.equal(s.unit,'correct answer');await Promise.resolve();assert.match(said.at(-1),/Bridge Quiz · Quiz Master: AuroraFox \(2 correct answers this stream\)/);
  await assert.rejects(()=>a.play('game',{game:'race'}),/No Slipstream Race winner this stream/);await assert.rejects(()=>a.play('game',{game:'bounty'}),/Unknown game/,'3.7.0: Slipstream Race took Bounty Hunt\'s place in the show');await assert.rejects(()=>a.play('game',{game:'chess'}),/Unknown game/);
  // a practice run uses invented names and says nothing
  const before=said.length;s=await a.play('tickets',{preview:true});assert.equal(s.preview,true);assert.equal(s.rows[0].name,'NebulaKnight');assert.equal(said.length,before);assert.equal((await a.play('game',{game:'raffle',preview:true})).rows.length,5);
  // the whole show: points, tickets, then each game with a winner; one after another
  await a.playAll();const order=[a.overlay().show.kind];assert.deepEqual(a.view().queued,['tickets','watch','dreadnought','battleship','quiz','versus','raffle']);
  for(let i=0;i<8&&a.show;i++){const more=a.queue.length>0;now=a.show.endsAt+1300;a.tick();for(let k=0;k<100&&more&&!a.show;k++)await new Promise(r=>setTimeout(r,10));if(a.show)order.push(a.show.kind==='game'?a.show.game:a.show.kind);}
  assert.deepEqual(order,['points','tickets','watch','dreadnought','battleship','quiz','versus','raffle']);assert.equal(a.overlay().show,null);
  await a.playAll();a.stop();assert.equal(a.overlay().show,null);assert.deepEqual(a.view().queued,[]);
  // settings, and what is kept
  assert.deepEqual(normalizeAwardSettings({top:8,boardSeconds:20,support:true}),{top:5,support:true,announce:true,boardSeconds:20,gameSeconds:11});a.configure({announce:false,top:3});await a.persist();
  const again=await new StreamAwards({dataDir,folder,now:()=>now,sources:()=>sources}).load();assert.equal(again.settings.top,3);assert.equal((await again.standings()).tickets.rows.length,3);
  // no ledger on this PC: tickets and games still work, the points board says why
  const bare=await new StreamAwards({dataDir:await mkdtemp(join(tmpdir(),'voyager-awards-b-')),folder:'',now:()=>now,sources:()=>sources}).load();const b=await bare.standings();assert.equal(b.window.from,'clock');assert.equal(b.points.rows.length,0);assert.equal(b.games.versus.rows[0].name,'StarlingVex');await assert.rejects(()=>bare.play('points'),/Points Ledger could not be read/);
});

test('3.2.0 awards shown on stream are kept per stream and published for the website; practice runs are not',async()=>{
  const {StreamAwards}=await import('../local/awards.mjs');const {projectCompanion,DEFAULT_SETTINGS}=await import('../../public-feed-model.mjs');const {mkdtemp}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
  let now=Date.parse('2026-12-10T10:00:00Z');const dir=await mkdtemp(join(tmpdir(),'awards-hall-'));
  const a=new StreamAwards({dataDir:dir,folder:'',now:()=>now,sources:()=>({raffle:[{id:'r1',at:now-600000,winners:[{name:'NebulaKnight',platform:'twitch',ticket:1234},{name:'AuroraFox',platform:'kick',ticket:4321}]}]})});a.settings.announce=false;
  a.noteTickets({id:'battleship-1',grants:[{key:'twitch:1',name:'NebulaKnight',tickets:12},{key:'twitch:2',name:'AuroraFox',tickets:10}]});
  await a.play('tickets',{preview:true});assert.equal(a.hall.length,0,'a practice run is not recorded');
  await a.play('tickets');assert.equal(a.hall.length,1);assert.deepEqual(a.hall[0].awards.map(x=>[x.key,x.title,x.rows[0].name,x.rows[0].value]),[['tickets','Ticket Champion','NebulaKnight',12]]);
  now+=60000;await a.play('tickets');assert.equal(a.hall[0].awards.length,1,'showing it again replaces it');
  const b=await new StreamAwards({dataDir:dir,folder:'',now:()=>now}).load();await new Promise(r=>setTimeout(r,30));
  const share=a.share();assert.equal(share[0].awards[0].unit,'tickets');
  const out=projectCompanion({awards:share},{...DEFAULT_SETTINGS,showNames:true},true);assert.equal(out.awards.length,1);assert.equal(out.awards[0].awards[0].rows[0].name,'NebulaKnight');assert.equal(out.awards[0].awards[0].rows[0].value,12);
  const hidden=projectCompanion({awards:share},{...DEFAULT_SETTINGS,showNames:false},true);assert.notEqual(hidden.awards[0].awards[0].rows[0].name,'NebulaKnight','initials when names are hidden');
  assert.equal(projectCompanion({awards:share},{...DEFAULT_SETTINGS,showNames:true,sections:{...DEFAULT_SETTINGS.sections,winners:false}},true).awards,undefined);
  a.removeStream(a.hall[0].start);assert.equal(a.hall.length,0);void b;
});

test('3.24.0 Viewer of the Stream: time watched from the watch-time payments; bots, tier accounts and the streamer are out; ties go to the first arrival',async()=>{
  const {watchBoard,hm,StreamAwards}=await import('../local/awards.mjs');const T=Date.UTC(2026,11,30,8),L='Watchtime / 1 point per 10 minutes',mv=(min,key,name,delta=1,label=L)=>({at:T+min*60000,key,name,label,delta,reason:''});
  const moves=[mv(-60,'twitch:1','NebulaKnight'),...[0,10,20,30,40].map(m=>mv(m,'twitch:1','NebulaKnight')),...[10,20,30,40,50].map(m=>mv(m,'twitch:2','AuroraFox')),...[0,10,20].map(m=>mv(m,'kick:3','StarlingVex')),
    ...[0,10,20,30,40,50,60].map(m=>mv(m,'twitch:8','StreamElements')),...[0,10,20,30,40,50,60].map(m=>mv(m,'twitch:9','MDA009')),...[0,10,20,30,40,50].map(m=>mv(m,'twitch:7','mdavoyagergold')),mv(15,'twitch:2','AuroraFox',500,'Mission / Chat')];
  const b=watchBoard(moves,T-5*60000,{n:5});assert.deepEqual(b.rows.map(r=>[r.rank,r.name,r.value,r.note,r.platform]),[[1,'NebulaKnight',50,'50 min watched','twitch'],[2,'AuroraFox',50,'50 min watched','twitch'],[3,'StarlingVex',30,'30 min watched','kick']]);
  assert.equal(b.players,3);assert.equal(b.total,130);assert.deepEqual([hm(412),hm(45),hm(120)],['6 h 52 min','45 min','2 h']);
  // a payment without "per N minutes" in its label falls back to the usual gap between payments
  const loose=watchBoard([0,15,30,45].map(m=>mv(m,'twitch:1','NebulaKnight',1,'Watchtime')),T-1,{});assert.equal(loose.step,15);assert.equal(loose.rows[0].value,60);
  const dataDir=await mkdtemp(join(tmpdir(),'voyager-awards-w-'));const a=await new StreamAwards({dataDir,folder:'',now:()=>T}).load();
  const show=await a.play('watch',{preview:true});assert.equal(show.title,'Viewer of the Stream');assert.equal(show.unit,'minutes');assert.equal(show.rows[0].note,'6 h 52 min watched');
  await assert.rejects(a.play('watch'),/watch-time leaderboard/);
});
