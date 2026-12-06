import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,appendFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LiveFeed,sourceOf} from '../local/live-feed.mjs';
import {buildLive,buildFeed,DEFAULT_SETTINGS} from '../../public-feed-model.mjs';
import {uploadFeed} from '../local/public-site.mjs';

const MIN=60000,T0=Date.parse('2026-12-05T08:00:00Z'),W='Watchtime / 1 point per 10 minutes',V=t=>'Voyager control / '+t;
const line=(key,name,delta,label,at)=>JSON.stringify({kind:'movement',key,name,delta,actionLabel:label,happenedAt:at,at})+'\n';

test('where points came from is named for viewers; spending-side labels have no name',()=>{
  const cases=[[W,'Watch time'],['StreamUP / TwitchFirstWord','First words'],['StreamUP / TwitchCheer','Bits'],['StreamUP / TwitchGiftBomb','Gifted subs'],['StreamUP / TwitchReSub','Subscription'],['StreamUP / TwitchRaid','Raid'],
    [V('Voyager Dreadnought: The Dreadnought defeated (12/5/2026)'),'Dreadnought victory'],[V('Voyager Dreadnought: The Dreadnought MVP · 1,770 damage (12/5/2026)'),'Dreadnought MVP'],[V('Battleship MVP (Game MVP)'),'Battleship MVP'],
    [V('Mission: Hold the Line (week of 30/11/2026)'),'Mission: Hold the Line'],[V('Daily muster (Muster)'),'Daily muster'],[V('Crew surge x1.5: 200 bits (Crew surge 5/12/2026)'),'Crew surge'],[V('Community goal: Sub Goal Twitch (Christmas 2026)'),'Goal: Sub Goal Twitch'],
    ['unclassified','Stream activity'],['Gold Membership Purchase',''],['GOLD FAST TRACK',''],[V('Correction: repeated Dreadnought MVP bonus'),'']];
  for(const [label,want] of cases)assert.equal(sourceOf(label),want,label);
});

test('the live board follows the ledger as it is written: points by source, tickets by game, places, a feed of awards',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'voyager-live-')),file=join(folder,'ledger-2026-12-05.jsonl');let now=T0+25*MIN;const grants=[];
  let text='';for(let i=0;i<=2;i++)for(const [k,n] of [['twitch:1','NebulaKnight'],['youtube:2','OrbitOtter'],['kick:3','AuroraFox']])text+=line(k,n,1,W,T0+i*10*MIN);
  text+=line('twitch:1','NebulaKnight',2,V('Daily muster (Muster)'),T0+3*MIN)+line('twitch:9','CometCass',300,V('Old stream reward'),T0-600*MIN)+line('twitch:8','mdavoyagergold',3000,'unclassified',T0+4*MIN)+line('youtube:2','OrbitOtter',-1200,'Silver Membership Purchase',T0+5*MIN);
  await writeFile(file,'﻿'+text);
  const f=new LiveFeed({folder,now:()=>now,tickets:()=>grants});await f.tick();assert.equal(f.ready,true);
  let b=f.build();assert.equal(b.stream.start,T0);assert.equal(b.stream.live,true);assert.deepEqual(b.top.map(r=>[r[0],r[1],r[2]]),[['NebulaKnight','twitch',5],['AuroraFox','kick',3],['OrbitOtter','youtube',3]]);
  assert.deepEqual(b.members.nebulaknight.slice(0,4),[1,5,0,[['Watch time',3,'p'],['Daily muster',2,'p']]]);assert.equal(b.members.cometcass,undefined,'an earlier stream');assert.equal(b.members.mdavoyagergold,undefined);
  assert.deepEqual(b.recent.map(e=>[e[1],e[3],e[4],e[5]]),[['NebulaKnight','p',2,'Daily muster']],'watch time is not in the everyone feed');
  // new lines arrive: a game bonus, a Dreadnought win, and a half-written line that completes later
  now=T0+31*MIN;await appendFile(file,line('kick:3','AuroraFox',50,V('Battleship MVP (Game MVP)'),T0+30*MIN)+line('twitch:1','NebulaKnight',100,V('Voyager Dreadnought: The Dreadnought defeated (12/5/2026)'),T0+30*MIN+5000)+'{"kind":"movement","key":"youtube:2","name":"OrbitOt');
  const rev=f.rev;await f.tick();assert.ok(f.rev>rev);b=f.build();assert.deepEqual(b.top.map(r=>[r[0],r[2]]),[['NebulaKnight',105],['AuroraFox',53],['OrbitOtter',3]]);
  await appendFile(file,'ter","delta":25,"actionLabel":"'+V('Mission: Hold the Line (week of 30/11/2026)')+'","happenedAt":'+(T0+31*MIN)+'}\n');await f.tick();b=f.build();assert.equal(b.members.orbitotter[1],28);assert.deepEqual(b.members.orbitotter[4][0],[T0+31*MIN,'p',25,'Mission: Hold the Line']);
  assert.deepEqual(b.members.aurorafox.slice(0,3),[2,53,0]);assert.equal(b.members.aurorafox[5],'kick');
  // tickets: only once the giveaway has taken them
  grants.push({id:'battleship-a',game:'battleship',at:T0+30*MIN,pending:true,rows:[{key:'kick:3',name:'AuroraFox',tickets:12},{key:'twitch:1',name:'NebulaKnight',tickets:10}]},{id:'boss-b',game:'dreadnought',at:T0+31*MIN,refused:true,rows:[{key:'twitch:1',name:'NebulaKnight',tickets:20}]});
  await f.tick();assert.equal(f.build().total.tickets,0,'still waiting, or refused');grants[0].pending=false;await f.tick();await f.tick();b=f.build();assert.equal(b.total.tickets,22,'counted once');
  assert.deepEqual(b.members.aurorafox[3],[['Battleship MVP',50,'p'],['Watch time',3,'p'],['Battleship',12,'t']]);assert.deepEqual(b.recent[0].slice(1),['NebulaKnight','twitch','t',10,'Battleship']);
  // the next day's file is picked up; a gap of more than half an hour in watch time starts a new stream
  now=T0+20*60*MIN;await writeFile(join(folder,'ledger-2026-12-06.jsonl'),line('twitch:1','NebulaKnight',1,W,T0+19*60*MIN)+line('twitch:1','NebulaKnight',1,W,T0+19*60*MIN+10*MIN));await f.tick();b=f.build();
  assert.equal(b.stream.start,T0+19*60*MIN);assert.deepEqual(b.top.map(r=>[r[0],r[2]]),[['NebulaKnight',2]],'yesterday\'s stream is gone from the board');
  const none=new LiveFeed({folder:'',now:()=>now});await none.tick();assert.match(none.view().error,/Points Ledger folder was not found/);
});

test('what is published is allow-listed, gated by names + points + activity, and unchanged files are not uploaded again',async()=>{
  const raw={stream:{start:T0,live:true},total:{points:160,tickets:22,members:2},top:[['NebulaKnight','twitch',105,10],['<b>x</b>','myspace',-5,'9']],recent:[[T0+MIN,'NebulaKnight','twitch','t',10,'Battleship'],[0,'x','twitch','p',5,'y']],
    members:{NebulaKnight:[1,105,10,[['Watch time',3,'p'],['Battleship',10,'t'],['',5,'p']],[[T0+MIN,'t',10,'Battleship']],'twitch','secret'],bad:'nope'},token:'ghp_secret',logins:['x']};
  const l=buildLive(raw,{...DEFAULT_SETTINGS,showNames:true},T0+2*MIN);assert.deepEqual(Object.keys(l).sort(),['generatedAt','members','recent','schema','stream','top','total']);
  assert.deepEqual(l.members,{nebulaknight:[1,105,10,[['Watch time',3,'p'],['Battleship',10,'t']],[[T0+MIN,'t',10,'Battleship']],'twitch']});assert.equal(l.recent.length,1);assert.deepEqual(l.top[1],['<b>x</b>','',0,9]);
  assert.equal(buildLive(raw,{...DEFAULT_SETTINGS,showNames:false}),null);assert.equal(buildLive(raw,{...DEFAULT_SETTINGS,showNames:true,sections:{...DEFAULT_SETTINGS.sections,activity:false}}),null);
  const feed=buildFeed({collected:{},settings:{...DEFAULT_SETTINGS,showNames:true},companion:{},liveAt:T0});assert.deepEqual(feed.liveBoard,{file:'live.json',at:T0});assert.equal(buildFeed({collected:{},settings:{...DEFAULT_SETTINGS,showNames:false},companion:{},liveAt:T0}).liveBoard,undefined);
  const calls=[],cache=new Map();let fail=false;const fetchImpl=async(url,o)=>{const body=o.body?JSON.parse(o.body):null;calls.push([o.method,url.split('/git/')[1],body]);
    if(/trees$/.test(url)){if(fail&&body.tree.some(t=>t.sha)){return {ok:false,status:422,json:async()=>({})};}return {ok:true,json:async()=>({sha:'tree',tree:body.tree.map(t=>({path:t.path,sha:t.sha||'sha-'+t.path+'-'+t.content.length}))})};}return {ok:true,json:async()=>({sha:'c'})};};
  const up=files=>uploadFeed({fetchImpl,apiBase:'https://api.test',repo:'me/site',token:'t',content:'{}',files,cache});
  await up([{path:'crew.json',content:'CARDS'},{path:'live.json',content:'LIVE1'},{path:'evil.txt',content:'no'}]);let tree=calls.find(c=>c[1]==='trees')[2].tree;assert.deepEqual(tree.map(t=>[t.path,!!t.content]),[['feed.json',true],['crew.json',true],['live.json',true]]);
  calls.length=0;await up([{path:'crew.json',content:'CARDS'},{path:'live.json',content:'LIVE2'}]);tree=calls.find(c=>c[1]==='trees')[2].tree;assert.deepEqual(tree.map(t=>[t.path,t.sha||'content']),[['feed.json','content'],['crew.json','sha-crew.json-5'],['live.json','content']],'the unchanged cards are not sent again');
  calls.length=0;fail=true;await up([{path:'crew.json',content:'CARDS'},{path:'live.json',content:'LIVE2'}]);assert.equal(calls.filter(c=>c[1]==='trees').length,2,'GitHub no longer has the old copy: sent in full once more');assert.ok(calls.filter(c=>c[1]==='trees')[1][2].tree.every(t=>t.content!==undefined));
});

test('a Dreadnought MVP win is counted once however many times it was paid',async()=>{
  const {LiveFeed}=await import('../local/live-feed.mjs');const f=new LiveFeed({folder:'',now:()=>2e12});const t=1.9e12;
  f.movement({key:'twitch:1',name:'NebulaKnight',delta:1,actionLabel:'Watchtime / 1 point per 5 minutes',happenedAt:t});
  for(let i=0;i<5;i++)f.movement({key:'twitch:1',name:'NebulaKnight',delta:50,actionLabel:'Voyager control / Voyager Dreadnought: The Dreadnought MVP · 12,345 damage (x)',happenedAt:t+1000+i});
  f.movement({key:'twitch:1',name:'NebulaKnight',delta:50,actionLabel:'Voyager control / Voyager Dreadnought: The Dreadnought MVP · 9,000 damage (x)',happenedAt:t+9000});
  const m=f.build().members.nebulaknight;assert.equal(m[1],101);
});

test('2.58.2 website promotions carry the rank the member was promoted to',()=>{
  const ladder=Array.from({length:6},(_,i)=>({id:'r'+i,name:'Rank '+i,abbr:'R'+i,points:i*100}));
  const feed=buildFeed({collected:{},settings:{...DEFAULT_SETTINGS,showNames:true},companion:{ranks:{ladder,top:[],promotions:[{at:T0,key:'twitch:1',name:'NebulaKnight',platform:'twitch',from:2,to:3}]}},now:T0});
  assert.equal(feed.ranks.promotions.length,1);assert.equal(feed.ranks.promotions[0].rank,3);
});

test('3.0.1 an unlabelled credit taken straight back is not counted as earned',async()=>{
  const {LiveFeed}=await import('../local/live-feed.mjs');const {reversedCredits}=await import('../local/points-audit.mjs');
  const f=new LiveFeed({folder:'',now:()=>2e12});const t=1.9e12,k='twitch:1',n='NebulaKnight';
  f.movement({key:k,name:n,delta:1,actionLabel:'Watchtime / 1 point per 5 minutes',happenedAt:t});
  f.movement({key:k,name:n,delta:3000,actionLabel:'',happenedAt:t+1000});
  f.movement({key:k,name:n,delta:-3000,actionLabel:'',happenedAt:t+2000});
  f.movement({key:k,name:n,delta:5,actionLabel:'',happenedAt:t+3000});
  f.movement({key:k,name:n,delta:3055,actionLabel:'StreamUP / TwitchReSub',happenedAt:t+9000});
  const b=f.build(),m=b.members.nebulaknight;assert.equal(m[1],3061);assert.equal(b.recent.some(r=>r[4]===3000&&r[5]==='Stream activity'),false);assert.deepEqual(m[3].find(x=>x[0]==='Subscription'),['Subscription',3055,'p']);
  const mv=[{key:k,delta:3000,label:'',at:1},{key:k,delta:-3000,label:'',at:900},{key:k,delta:5,label:'',at:950}];assert.deepEqual([...reversedCredits(mv)],[mv[0]]);
});

test('3.0.4 a credit taken back by a labelled tier purchase is not counted either',async()=>{
  const {LiveFeed}=await import('../local/live-feed.mjs');const {reversedCredits}=await import('../local/points-audit.mjs');
  const f=new LiveFeed({folder:'',now:()=>2e12});const t=1.9e12,k='twitch:1',n='NebulaKnight';let big=0;f.onBig=()=>big++;
  f.movement({key:k,name:n,delta:1,actionLabel:'Watchtime / 1 point per 5 minutes',happenedAt:t});
  f.movement({key:k,name:n,delta:3000,actionLabel:'',happenedAt:t+1000});
  f.movement({key:k,name:n,delta:-3000,actionLabel:'Gold Membership Purchase',happenedAt:t+1000});
  f.movement({key:k,name:n,delta:3090,actionLabel:'StreamUP / TwitchReSub',happenedAt:t+24000});
  assert.equal(f.build().members.nebulaknight[1],3091);assert.equal(big,2);
  const mv=[{key:k,delta:3000,label:'',at:1},{key:k,delta:-3000,label:'Gold Membership Purchase',at:1}];assert.deepEqual([...reversedCredits(mv)],[mv[0]]);
});

test('3.0.6 a tier sub counts once at its full value for the member who generated it',async()=>{
  const {tierPart}=await import('../local/points-audit.mjs');const {pointsBoard}=await import('../local/awards.mjs');
  assert.equal(tierPart('StreamUP / TwitchReSub',3090),3000);assert.equal(tierPart('StreamUP / TwitchSub',1200),1200);assert.equal(tierPart('StreamUP / TwitchReSub',305),0);
  assert.equal(tierPart('',3040),3000);assert.equal(tierPart('',3000),0);assert.equal(tierPart('StreamUP / TwitchCheer',3000),0);
  const mv=[{key:'twitch:1',name:'NebulaKnight',delta:3090,label:'StreamUP / TwitchReSub',at:10},{key:'twitch:2',name:'AuroraFox',delta:400,label:'StreamUP / TwitchReSub',at:11}];
  const b=pointsBoard(mv,0,{support:true,n:5});assert.deepEqual(b.rows.map(r=>[r.name,r.value]),[['NebulaKnight',3090],['AuroraFox',400]]);
});

test('3.0.6 after the StreamUP amounts are lowered, the fast track pass-through carries the tier price',async()=>{
  const {LiveFeed}=await import('../local/live-feed.mjs');const {pointsBoard}=await import('../local/awards.mjs');
  const f=new LiveFeed({folder:'',now:()=>2e12}),t=1.9e12,k='twitch:1',n='NebulaKnight';
  f.movement({key:k,name:n,delta:1,actionLabel:'Watchtime / 1 point per 5 minutes',happenedAt:t});
  f.movement({key:k,name:n,delta:3000,actionLabel:'',happenedAt:t+1000});f.movement({key:k,name:n,delta:-3000,actionLabel:'Gold Membership Purchase',happenedAt:t+2000});
  f.movement({key:k,name:n,delta:340,actionLabel:'StreamUP / TwitchReSub',happenedAt:t+20000});
  f.movement({key:k,name:n,delta:-3000,actionLabel:'Voyager control / Correction: tier sub points credited twice (1 sub)',happenedAt:t+200000});
  assert.equal(f.build().members.nebulaknight[1],3341);
  const mv=[{key:k,name:n,delta:3000,label:'',at:1},{key:k,name:n,delta:-3000,label:'Gold Membership Purchase',at:2},{key:k,name:n,delta:3090,label:'StreamUP / TwitchReSub',at:30}];
  assert.equal(pointsBoard(mv,0,{support:true}).rows[0].value,3090);assert.equal(pointsBoard(mv,0,{support:false}).rows.length,0);
});

test('3.0.7 unlabelled payments are named from the support alert, and a single unlabelled point is watch time',async()=>{
  const {LiveFeed,sourceOf}=await import('../local/live-feed.mjs');const t=1.9e12,k='twitch:1',n='NebulaKnight',alerts=[];
  const f=new LiveFeed({folder:'',now:()=>2e12,support:()=>alerts});
  f.movement({key:k,name:n,delta:1,actionLabel:'Watchtime / 1 point per 10 minutes',happenedAt:t});
  f.movement({key:k,name:n,delta:1,actionLabel:'',happenedAt:t+60000});
  alerts.push({id:1,at:t+119000,kind:'support',sub:'resub',name:'nebulaknight',months:13});
  f.movement({key:k,name:n,delta:315,actionLabel:'',happenedAt:t+120000});
  f.movement({key:k,name:n,delta:500,actionLabel:'',happenedAt:t+300000});
  let m=f.build().members.nebulaknight;assert.deepEqual(m[3],[['Stream activity',500,'p'],['Subscription',315,'p'],['Watch time',2,'p']]);
  alerts.push({id:2,at:t+302000,kind:'support',sub:'bits',name:'NebulaKnight',amount:500});f.relabel();
  m=f.build().members.nebulaknight;assert.deepEqual(m[3],[['Bits',500,'p'],['Subscription',315,'p'],['Watch time',2,'p']]);assert.equal(m[1],817);
  assert.equal(sourceOf('',1),'Watch time');assert.equal(sourceOf('',315),'Stream activity');
});
