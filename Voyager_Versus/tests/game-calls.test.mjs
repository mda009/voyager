import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {GameCalls,CALL_DEFAULTS,webKey} from '../local/game-calls.mjs';
import {Requests} from '../local/requests.mjs';
import {requestApi} from '../../site/worker.mjs';

const tick=()=>new Promise(r=>setTimeout(r,5));
async function make(over={}){
  let now=1.8e12,running='',live=true;const started=[],said=[],on={battleship:true,bounty:true,prospect:true};
  const starters={};for(const k of ['battleship','bounty','prospect','dreadnought'])starters[k]={on:()=>on[k]!==false,start:by=>{if(over.fail===k)throw new Error('Cooling down: 30 seconds.');started.push([k,by]);running=k;}};
  const c=await new GameCalls({dataDir:await mkdtemp(join(tmpdir(),'voyager-calls-')),starters,busy:()=>running,onAir:()=>live,known:n=>/^aurorafox$/i.test(n)?'AuroraFox':null,say:t=>said.push(t),now:()=>now}).load();
  if(!over.shared)c.settings.globalMinutes=0; // 3.0.9 added a shared wait between any two calls; the earlier tests are about each game's own timer
  if(!over.stock){c.settings.cooldownMinutes=45;c.settings.remindMinutes=15;} // the tests below were written around 45-minute timers; the 60-minute default has its own test
  return {c,started,said,on,set:v=>{now=v;},add:ms=>{now+=ms;},end:()=>{running='';},live:v=>{live=v;},now:()=>now};
}
test('a viewer calls a game from chat; one call for everyone every 45 minutes; never while a game runs',async()=>{
  const t=await make(),{c}=t;c.configure({perGame:false,announce:false}); // the shared timer of 2.42.0
  assert.equal(c.chat({text:'hello',name:'NebulaKnight'}),null);assert.equal(c.chat({text:'!fire A1',name:'NebulaKnight'}),null);
  assert.equal(c.chat({text:'!battleship',name:'NebulaKnight'}).ok,true);assert.deepEqual(t.started,[['battleship','NebulaKnight']]);await tick();assert.match(t.said[0],/NebulaKnight called Battleship.*!fire.*45 minutes/);
  let r=c.chat({text:'!bounty',name:'OrbitOtter'});assert.equal(r.reason,'cooldown','with one shared timer nothing else can be called, so nothing queues');await tick();assert.match(t.said[1],/@OrbitOtter The next game can be called in 45 minutes/);
  t.end();t.add(5000);r=c.chat({text:'!prospect',name:'OrbitOtter'});assert.equal(r.reason,'cooldown');await tick();assert.equal(t.said.length,2,'refusals are not repeated within 20 seconds');
  t.add(44*60000);r=c.chat({text:'!boss',name:'OrbitOtter'});assert.equal(r.reason,'cooldown');await tick();assert.match(t.said[2],/next game can be called in 1 minute \(Battleship was called by NebulaKnight\)/);
  t.add(60000);assert.equal(c.chat({text:'!bountyhunt',name:'OrbitOtter'}).ok,true);assert.deepEqual(t.started[1],['bounty','OrbitOtter']);
  assert.equal(c.view().left,45*60000);assert.equal(c.reset().left,0);
});
test('switches: off, a game off, the game itself off, chat off, not live, a start that fails keeps the call available',async()=>{
  const t=await make({fail:'prospect'}),{c}=t;
  c.configure({games:{bounty:false}});assert.equal(c.chat({text:'!bounty',name:'A'}).reason,'off');assert.equal(c.settings.games.battleship,true);
  t.on.battleship=false;assert.equal(c.chat({text:'!battleship',name:'A'}).reason,'off');assert.deepEqual(c.share().options.map(o=>o.key),['callprospect','calldreadnought']);
  assert.equal(c.chat({text:'!prospect',name:'A'}).reason,'start');assert.equal(c.cooldownLeft(),0);
  t.live(false);assert.equal(c.chat({text:'!boss',name:'A'}).reason,'closed');assert.equal(c.share().open,false);t.live(true);
  c.configure({chat:false});assert.equal(c.chat({text:'!boss',name:'A'}),null);assert.equal(c.share().options[0].command,'');
  c.configure({enabled:false});assert.deepEqual(c.share().options,[]);
  assert.throws(()=>c.configure({cooldownMinutes:0}),/1 to 720/);
  await c.persist();const again=await new GameCalls({dataDir:c.dataDir}).load();assert.equal(again.settings.enabled,false);assert.equal(again.settings.games.bounty,false);
});
test('a website call travels Worker → request poll → game start, for known crew names only, once',async()=>{
  const t=await make(),{c}=t;c.configure({cooldownMinutes:45,perGame:false,announce:false});
  const store=new Map(),env={FEED_URL:'https://x.test/feed.json',PUSH:{get:async(k,type)=>store.has(k)?(type==='json'?JSON.parse(store.get(k)):store.get(k)):null,put:async(k,v)=>{store.set(k,v);}}};
  const feed=()=>({schema:1,generatedAt:t.now(),requests:{open:true,round:4,options:[{key:'quiz',label:'Bridge Quiz'}]},calls:c.share()});
  const fetcher=async()=>({ok:true,json:async()=>feed()});
  const post=(body)=>requestApi(new Request('https://x.test/api/request',{method:'POST',body:JSON.stringify(body)}),env,new URL('https://x.test/api/request'),fetcher,t.now());
  const dev=ch=>ch.repeat(32);
  assert.equal((await post({name:'AuroraFox',key:'callmarbles',device:dev('a')})).status,400,'not a listed game');
  assert.equal((await post({name:'AuroraFox',key:webKey('battleship'),device:dev('a')})).status,200);
  assert.equal((await post({name:'AuroraFox',key:webKey('bounty'),device:dev('a')})).status,409,'one call per person every 2 minutes');
  assert.equal((await post({name:'Stranger',key:webKey('bounty'),device:dev('b')})).status,200);
  const list=async()=>(await (await requestApi(new Request('https://x.test/api/requests'),env,new URL('https://x.test/api/requests?after=0'),fetcher,t.now())).json());
  const rq=await new Requests({dataDir:c.dataDir,calls:c,siteUrl:()=>'https://x.test/',known:()=>'AuroraFox',round:()=>4,onAir:()=>true,now:t.now,fetchJson:async()=>list()}).load();
  // Stranger's entry is newer but is not on the crew list; AuroraFox's starts Battleship.
  const res=await rq.poll();assert.equal(res.taken,0,'game calls are not requests');assert.deepEqual(t.started,[['battleship','AuroraFox']]);await tick();assert.match(t.said[0],/AuroraFox called Battleship from the website/);
  assert.equal(rq.items.length,0);await rq.poll();assert.equal(t.started.length,1,'read once');
  // The feed now carries the cooldown, so the Worker turns the next call away without bothering the app.
  t.end();t.add(3*60000);const r=await post({name:'AuroraFox',key:webKey('prospect'),device:dev('a')});assert.equal(r.status,409);assert.match((await r.json()).message,/next game can be called in 42 min/);
  // A call that sat in the list while the app was closed is not acted on later.
  assert.equal(c.web({id:'late',key:'callbounty',name:'AuroraFox',at:t.now()-10*60000}).reason,'old');
});

test('2.45.0 each game has its own timer; a game is announced on screen once when it becomes ready, with its command',async()=>{
  const t=await make(),{c}=t,cards=[];c.onReady=x=>cards.push(x);c.configure({remindMinutes:0});assert.equal(c.settings.perGame,true);assert.equal(c.settings.announceSeconds,10);
  // Going live with everything ready: one card naming all four.
  let card=c.tick();assert.deepEqual(card.games.map(g=>g.label+' '+g.command),['Battleship !battleship','Bounty Hunt !bountyhunt','Prospect Run !prospect','Dreadnought !boss']);assert.equal(card.seconds,10);assert.equal(c.tick(),null,'said once');
  assert.equal(c.chat({text:'!battleship',name:'NebulaKnight'}).ok,true);await tick();assert.match(t.said[0],/Battleship can be called again in 45 minutes/);
  assert.equal(c.tick(),null,'nothing while a game is running');t.end();t.add(60000);
  // Another game straight away: its own timer has not started. Battleship itself is refused.
  let r=c.chat({text:'!battleship',name:'OrbitOtter'});assert.equal(r.reason,'cooldown');await tick();assert.match(t.said[1],/@OrbitOtter Battleship can be called again in 44 minutes\./);
  assert.equal(c.chat({text:'!bountyhunt',name:'OrbitOtter'}).ok,true);t.end();
  const sh=c.share();assert.equal(sh.perGame,true);assert.equal(sh.readyAt,0);assert.deepEqual(sh.options.map(o=>o.readyAt>0),[true,true,false,false]);assert.equal(sh.options[0].readyAt,1.8e12+45*60000);
  t.add(43*60000);assert.equal(c.tick(),null);t.add(60000+1);card=c.tick();assert.deepEqual(card.games.map(g=>g.key),['battleship'],'Battleship is back first');
  t.add(60000);assert.deepEqual(c.tick().games.map(g=>g.key),['bounty']);assert.equal(c.cards,undefined);assert.equal(cards.length,3);
  // Off air the flags clear, so the next stream announces again; switching announcements off is respected.
  t.live(false);assert.equal(c.tick(),null);t.live(true);assert.equal(c.tick().games.length,4);c.configure({announce:false});t.live(false);c.tick();t.live(true);assert.equal(c.tick(),null);
  assert.equal(c.reset('battleship').games[0].left,0);
  await c.persist();const again=await new GameCalls({dataDir:c.dataDir,now:t.now}).load();assert.ok(again.times.bounty>0);assert.equal(again.settings.perGame,true);
  assert.throws(()=>c.configure({announceSeconds:2}),/4 to 60/);
});
test('2.45.0 the ready card rides the viewer request overlay for its own time, even with requests switched off, and the Worker checks each game\'s timer',async()=>{
  let now=1.8e12;const rq=await new Requests({dataDir:await mkdtemp(join(tmpdir(),'voyager-rq-')),now:()=>now}).load();rq.configure({enabled:false});
  assert.equal(rq.overlay().alert,null);rq.announce({games:[{label:'Battleship',command:'!battleship'}],website:true,seconds:10});
  let o=rq.overlay();assert.equal(o.enabled,true);assert.equal(o.alert.kind,'ready');assert.deepEqual(o.alert.games,[{label:'Battleship',command:'!battleship'}]);assert.equal(o.alert.until-o.alert.at,10000);
  now+=9000;assert.equal(rq.overlay().alert.kind,'ready');now+=1001;o=rq.overlay();assert.equal(o.alert,null);assert.equal(o.enabled,false);
  const store=new Map(),env={FEED_URL:'https://x.test/feed.json',PUSH:{get:async(k,type)=>store.has(k)?(type==='json'?JSON.parse(store.get(k)):store.get(k)):null,put:async(k,v)=>{store.set(k,v);}}};
  const feed={schema:1,generatedAt:now,requests:{open:false,round:1,options:[]},calls:{open:true,perGame:true,readyAt:0,options:[{key:'callbattleship',label:'Battleship',readyAt:now+30*60000},{key:'callbounty',label:'Bounty Hunt',readyAt:0}]}};
  const post=body=>requestApi(new Request('https://x.test/api/request',{method:'POST',body:JSON.stringify(body)}),env,new URL('https://x.test/api/request'),async()=>({ok:true,json:async()=>feed}),now);
  const r=await post({name:'AuroraFox',key:'callbattleship',device:'a'.repeat(32)});assert.equal(r.status,409);assert.match((await r.json()).message,/Battleship can be called again in 30 min/);
  assert.equal((await post({name:'AuroraFox',key:'callbounty',device:'a'.repeat(32)})).status,200);
});

test('2.47.0 a ready game is announced again every 15 minutes until someone plays it; a command sent too early puts that game\'s countdown on screen',async()=>{
  const t=await make(),{c}=t,cards=[],waits=[];c.onReady=x=>cards.push(x);c.onWait=x=>waits.push(x);assert.equal(c.settings.remindMinutes,15);
  assert.equal(c.tick().games.length,4);assert.equal(cards[0].reminder,false);
  t.add(14*60000);assert.equal(c.tick(),null);t.add(60000);let card=c.tick();assert.equal(card.reminder,true);assert.equal(card.games.length,4,'still ready, still nobody has called');
  // Battleship is called; a second call a minute later shows its countdown instead.
  assert.equal(c.chat({text:'!battleship',name:'NebulaKnight'}).ok,true);assert.equal(c.tick(),null,'nothing over a running game');t.end();t.add(60000);
  assert.equal(c.chat({text:'!battleship',name:'OrbitOtter'}).reason,'cooldown');assert.equal(waits.length,1);assert.deepEqual([waits[0].label,waits[0].command,waits[0].by,waits[0].seconds],['Battleship','!battleship','OrbitOtter',10]);assert.equal(waits[0].readyAt-t.now(),44*60000);
  assert.equal(c.chat({text:'!battleship',name:'QuasarJo'}).reason,'cooldown');assert.equal(waits.length,1,'not again within 20 seconds');t.add(21000);c.chat({text:'!battleship',name:'QuasarJo'});assert.equal(waits.length,2);
  // The other three are reminded 15 minutes after their last card; Battleship is not (it is counting down).
  t.add(14*60000);card=c.tick();assert.deepEqual(card.games.map(g=>g.key),['bounty','prospect','dreadnought']);assert.equal(card.reminder,true);
  // The streamer plays Bounty Hunt from Voyager Control: its reminder clock starts again.
  t.add(10*60000);c.played('bounty');t.add(5*60000);assert.deepEqual(c.tick().games.map(g=>g.key),['prospect','dreadnought']);
  c.configure({remindMinutes:0});t.add(60*60000);assert.deepEqual(c.tick().games.map(g=>g.key),['battleship'],'its timer ended: announced once');t.add(60*60000);assert.equal(c.tick(),null,'reminders off');
  assert.deepEqual(c.strip().games.map(g=>g.readyAt),[0,0,0,0]);assert.equal(c.strip().open,true);
  assert.throws(()=>c.configure({remindMinutes:500}),/0 to 240/);
});
test('2.47.0 cards on the request overlay never overlap: one at a time, a pause between them, one countdown per game',async()=>{
  let now=1.8e12;const rq=await new Requests({dataDir:await mkdtemp(join(tmpdir(),'voyager-rq2-')),now:()=>now}).load();
  rq.announce({games:[{label:'Battleship',command:'!battleship'}],website:true,seconds:10});
  rq.announceWait({label:'Bounty Hunt',command:'!bountyhunt',by:'OrbitOtter',readyAt:now+30*60000,seconds:10});rq.announceWait({label:'Bounty Hunt',command:'!bountyhunt',by:'QuasarJo',readyAt:now+30*60000,seconds:10});
  assert.equal(rq.announceWait({label:'Prospect Run',readyAt:now-1}),null,'already ready: nothing to count down');
  let o=rq.overlay();assert.equal(o.alert.kind,'ready');assert.equal(o.waiting,1,'the two early calls for one game are one card');
  now+=10001;assert.equal(rq.overlay().alert,null);now+=1000;assert.equal(rq.overlay().alert,null,'still leaving the screen');now+=600;o=rq.overlay();
  assert.equal(o.alert.kind,'wait');assert.equal(o.enabled,true);assert.deepEqual([o.alert.label,o.alert.by,o.alert.until-o.alert.at],['Bounty Hunt','QuasarJo',10000]);
  assert.equal(rq.announceWait({label:'Bounty Hunt',readyAt:now+60000}),null,'that game is on screen now');now+=10001;assert.equal(rq.overlay().alert,null);
});

test('2.48.0 games never start on top of each other: calls made together queue up and start one after another',async()=>{
  const t=await make(),{c}=t;c.configure({announce:false});
  // Four viewers call four games at the same moment.
  assert.deepEqual(c.chat({text:'!battleship',name:'NebulaKnight'}).queued,undefined);assert.deepEqual(t.started.map(x=>x[0]),['battleship']);
  let r=c.chat({text:'!bountyhunt',name:'AuroraFox'});assert.equal(r.ok,true);assert.equal(r.queued,true);assert.equal(r.position,1);
  r=c.web({id:'w1',key:'callprospect',name:'aurorafox',at:t.now()});assert.equal(r.ok,false);assert.equal(r.reason,'busy','3.4.1: the website never queues behind a running game');assert.match(r.message,/One game at a time/);
  r=c.chat({text:'!prospect',name:'AuroraFox'});assert.equal(r.queued,true);assert.equal(r.position,2);
  r=c.chat({text:'!boss',name:'QuasarJo'});assert.equal(r.position,3);assert.deepEqual(t.started.map(x=>x[0]),['battleship'],'only one game is running');
  await tick();assert.match(t.said[1],/AuroraFox queued Bounty Hunt\. It starts as soon as battleship has finished\./);assert.match(t.said[2],/queued Prospect Run\. It starts after Bounty Hunt \(number 2 in the queue\)/);
  // The same game cannot take a second place; a game whose own timer is running does not queue.
  r=c.chat({text:'!bounty',name:'OrbitOtter'});assert.equal(r.reason,'queued');assert.equal(c.chat({text:'!battleship',name:'OrbitOtter'}).reason,'cooldown');
  assert.deepEqual(c.share().queue,['callbounty','callprospect','calldreadnought']);assert.deepEqual(c.strip().queue,['Bounty Hunt','Prospect Run','Dreadnought']);assert.equal(c.view().queue[0].name,'AuroraFox');
  // Nothing starts while Battleship runs, nor in the 20 seconds after it ends.
  t.add(60000);c.tick();assert.equal(t.started.length,1);t.end();t.add(1000);c.tick();assert.equal(t.started.length,1);t.add(18000);c.tick();assert.equal(t.started.length,1);
  t.add(1100);c.tick();assert.deepEqual(t.started[1],['bounty','AuroraFox']);await tick();assert.match(t.said.at(-1),/AuroraFox called Bounty Hunt!/);assert.equal(c.cooldownLeft(t.now(),'bounty'),45*60000,'its timer starts when it starts');
  c.tick();assert.equal(t.started.length,2,'one at a time');t.add(90000);c.tick();t.end();t.add(21000);c.tick();assert.deepEqual(t.started[2],['prospect','AuroraFox']);
  // A call made in the gap between two queued games joins the back instead of jumping in.
  t.add(60000);c.tick();t.end();t.add(5000);r=c.chat({text:'!boss',name:'OrbitOtter'});assert.equal(r.reason,'queued');
  t.add(16000);c.tick();assert.deepEqual(t.started[3],['dreadnought','QuasarJo']);assert.equal(c.view().queue.length,0);
  // Going off air, or clearing by hand, empties the queue.
  t.end();t.add(46*60000);assert.equal(c.chat({text:'!battleship',name:'A'}).ok,true);assert.equal(c.chat({text:'!bounty',name:'B'}).queued,true);assert.equal(c.clearQueue().queue.length,0);
  assert.equal(c.chat({text:'!bounty',name:'B'}).queued,true);t.live(false);c.tick();assert.equal(c.queue.length,0);
});
test('2.48.0 a queued game that cannot start yet is tried again, then dropped with a word in chat',async()=>{
  const t=await make({fail:'prospect'}),{c}=t;c.configure({announce:false});
  c.chat({text:'!battleship',name:'A'});assert.equal(c.chat({text:'!prospect',name:'B'}).queued,true);assert.equal(c.chat({text:'!bounty',name:'C'}).position,2);
  t.end();t.add(21000);c.tick();assert.equal(t.started.length,1);assert.equal(c.queue[0].tries,1);c.tick();assert.equal(c.queue[0].tries,1,'not every second');
  for(let i=0;i<36;i++){t.add(5001);c.tick();}await tick();assert.ok(t.said.some(x=>/Prospect Run could not start and has left the queue/.test(x)));
  assert.deepEqual(t.started.at(-1),['bounty','C'],'the next in line goes ahead');
});

test('2.53.0 each game can be called once every 60 minutes; an install on 45 is moved once',async()=>{
  assert.equal(CALL_DEFAULTS.cooldownMinutes,60);const t=await make({stock:true}),{c}=t;c.configure({announce:false});
  assert.equal(c.chat({text:'!battleship',name:'NebulaKnight'}).ok,true);await tick();assert.match(t.said[0],/Battleship can be called again in 60 minutes/);t.end();
  t.add(59*60000);assert.equal(c.chat({text:'!battleship',name:'OrbitOtter'}).reason,'cooldown');assert.equal(c.chat({text:'!bounty',name:'OrbitOtter'}).ok,true,'another game has its own hour');t.end();
  t.add(60001);assert.equal(c.chat({text:'!battleship',name:'OrbitOtter'}).ok,true,'after the hour');
  const dir=await mkdtemp(join(tmpdir(),'voyager-calls-hour-'));await writeFile(join(dir,'game-calls.json'),JSON.stringify({schema:1,settings:{cooldownMinutes:45,perGame:true},times:{battleship:1.8e12-40*60000},flags:{rewards2460:true}}));
  let now=1.8e12;const old=await new GameCalls({dataDir:dir,starters:{battleship:{on:()=>true,start(){}}},busy:()=>'',onAir:()=>true,say(){},now:()=>now}).load();
  assert.equal(old.settings.cooldownMinutes,60);assert.equal(old.settings.globalMinutes,60,'3.4.1: the shared wait is on for existing installs, and an install on 45 is moved to the hour once');assert.equal(old.cooldownLeft(now,'battleship'),20*60000,'a timer already running ends 15 minutes later');
  await tick();old.configure({cooldownMinutes:45});await old.persist();assert.equal((await new GameCalls({dataDir:dir,starters:{},busy:()=>'',onAir:()=>true,say(){},now:()=>now}).load()).settings.cooldownMinutes,45,'only once: your own later choice is kept');
});

test('2.53.1 a ready game that nobody calls is announced again every 45 minutes; an install on 15 is moved once',async()=>{
  assert.equal(CALL_DEFAULTS.remindMinutes,45);const t=await make({stock:true}),{c}=t,cards=[];c.onReady=card=>cards.push(card);
  c.tick();assert.equal(cards.length,1,'ready at the start of the stream: announced once');
  t.add(44*60000);c.tick();assert.equal(cards.length,1,'not again inside 45 minutes');
  t.add(60001);c.tick();assert.equal(cards.length,2);assert.equal(cards[1].reminder,true);
  t.add(45*60000+1);c.tick();assert.equal(cards.length,3,'and every 45 minutes after that');
  const dir=await mkdtemp(join(tmpdir(),'voyager-calls-remind-'));await writeFile(join(dir,'game-calls.json'),JSON.stringify({schema:1,settings:{cooldownMinutes:60,remindMinutes:15},flags:{hour2530:true}}));
  const mk=()=>new GameCalls({dataDir:dir,starters:{},busy:()=>'',onAir:()=>true,say(){},now:()=>1.8e12}).load();
  const old=await mk();assert.equal(old.settings.remindMinutes,45);await tick();old.configure({remindMinutes:15});await old.persist();assert.equal((await mk()).settings.remindMinutes,15,'only once');
});

test('2.56.0 a raffle can be called once an hour from chat or the website; 3.0.9 it waits its turn like any other game',async()=>{
  let now=1.8e12,running='',open=false;const started=[],said=[],cards=[];
  const starters={battleship:{on:()=>true,start:by=>{started.push(['battleship',by]);running='Battleship';}},raffle:{on:()=>true,running:()=>open,start:()=>{if(open)throw new Error('A raffle is already running.');open=true;started.push(['raffle']);}}};
  const c=await new GameCalls({dataDir:await mkdtemp(join(tmpdir(),'voyager-calls-raffle-')),starters,busy:()=>running,onAir:()=>true,known:n=>/^orbitotter$/i.test(n)?'OrbitOtter':null,say:t=>said.push(t),now:()=>now}).load();c.onReady=card=>cards.push(card);c.settings.globalMinutes=0;
  assert.equal(CALL_DEFAULTS.games.raffle,true);assert.deepEqual(c.share().options.map(o=>[o.key,o.label,o.command]).at(-1),['callraffle','Raffle','!raffle']);
  c.tick();assert.ok(cards[0].games.some(g=>g.key==='raffle'&&g.command==='!raffle'),'announced as ready with the other games');
  // a game is running: the raffle is queued and starts when the game has finished
  assert.equal(c.chat({text:'!battleship',name:'NebulaKnight'}).ok,true);
  let r=c.chat({text:'!raffle',name:'AuroraFox'});assert.equal(r.ok,true);assert.equal(r.queued,true,'queued behind Battleship');assert.deepEqual(started,[['battleship','NebulaKnight']]);
  running='';c.tick();now+=21000;c.tick();assert.deepEqual(started,[['battleship','NebulaKnight'],['raffle']]);
  await tick();assert.match(said.at(-1),/AuroraFox called Raffle! Everyone: type !join for a free ticket\. Raffle can be called again in 60 minutes/);
  // while it is open, !raffle is a ticket (the raffle's own handler), not a call; and it is not offered on a ready card
  assert.equal(c.chat({text:'!raffle',name:'CometCass'}),null);assert.equal(c.chat({text:'!callraffle',name:'CometCass'}),null);
  open=false;running='';now+=30*60000;r=c.chat({text:'!raffle',name:'CometCass'});assert.equal(r.reason,'cooldown');await tick();assert.match(said.at(-1),/Raffle can be called again in 30 minutes/);
  // the website button, once the hour is up
  now+=30*60000+1;r=c.web({id:'w1',key:'callraffle',name:'orbitotter',at:now});assert.equal(r.ok,true);assert.equal(started.length,3);await tick();assert.match(said.at(-1),/OrbitOtter called Raffle from the website/);
  cards.length=0;c.told={};now+=61*60000;c.tick();assert.equal(cards.at(-1).games.some(g=>g.key==='raffle'),false,'a raffle that is still open is not announced as ready');
  open=false;c.tick();now+=1000;c.tick();assert.ok(cards.some(k=>k.games.some(g=>g.key==='raffle')));
  c.configure({games:{raffle:false}});assert.equal(c.chat({text:'!callraffle',name:'CometCass'}).reason,'off');assert.equal(c.share().options.some(o=>o.key==='callraffle'),false);
});

test('3.4.1 only one game can be called an hour, by anyone; a call noted from outside (external) holds the hour too',async()=>{
  assert.equal(CALL_DEFAULTS.globalMinutes,60);const t=await make({stock:true,shared:true}),{c}=t;c.configure({announce:false});const min=60000;
  assert.equal(c.sharedLeft(),0);
  assert.equal(c.chat({text:'!battleship',name:'NebulaKnight'}).ok,true);await tick();assert.match(t.said.at(-1),/Battleship can be called again in 60 minutes, any other game in 60\./);t.end();
  // another game inside the hour: refused, with the shared wait named
  t.add(10*min);let r=c.chat({text:'!bounty',name:'AuroraFox'});assert.equal(r.reason,'cooldown');assert.equal(r.left,50*min);await tick();assert.match(t.said.at(-1),/The next game can be called in 50 minutes \(Battleship was called by NebulaKnight\)/);
  assert.equal(c.share().options.find(o=>o.key==='callbounty').readyAt,c.last.at+60*min,'the website button counts down the shared wait');assert.equal(c.share().globalMinutes,60);
  assert.equal(c.sharedLeft(),50*min,'this is what holds a fresh !versus call');
  t.add(49*min);assert.equal(c.chat({text:'!bounty',name:'AuroraFox'}).reason,'cooldown','59 minutes: still held');
  t.add(min+1);assert.equal(c.sharedLeft(),0);assert.equal(c.chat({text:'!bounty',name:'AuroraFox'}).ok,true);t.end();
  // a Versus battle called in chat is noted here, and holds every other game for the hour
  t.add(61*min);assert.equal(c.sharedLeft(),0);c.external('versus','Voyager Versus','QuasarJo');assert.equal(c.sharedLeft(),60*min);
  r=c.chat({text:'!prospect',name:'CometCass'});assert.equal(r.reason,'cooldown');await tick();assert.match(t.said.at(-1),/The next game can be called in 60 minutes \(Voyager Versus was called by QuasarJo\)/);
  r=c.web({id:'w9',key:'callprospect',name:'aurorafox',at:t.now()});assert.equal(r.ok,false);assert.equal(r.reason,'cooldown');
  const again=await new GameCalls({dataDir:c.dataDir,starters:{},busy:()=>'',onAir:()=>true,say(){},now:t.now}).load();assert.equal(again.sharedLeft(),60*min,'kept over a restart');
  // only one call can wait: while the streamer's own game runs, the first chat call queues and a second is turned away;
  // from the website nothing queues at all
  t.add(61*min);t.c.busy=()=>'The Dreadnought';r=c.web({id:'w10',key:'callbattleship',name:'aurorafox',at:t.now()});assert.equal(r.reason,'busy');assert.match(r.message,/The Dreadnought is running/);assert.equal(c.queue.length,0);
  r=c.chat({text:'!battleship',name:'OrbitOtter'});assert.equal(r.queued,true);r=c.chat({text:'!prospect',name:'CometCass'});assert.equal(r.reason,'queued-other');assert.equal(c.queue.length,1);
  r=c.web({id:'w11',key:'callprospect',name:'aurorafox',at:t.now()});assert.equal(r.ok,false,'nor behind a call that is already waiting');
  // the app overrides: the shared wait can be cleared (Make every game ready now) or switched off (0)
  c.clearQueue();t.c.busy=()=>'';c.external('versus','Voyager Versus','QuasarJo');assert.equal(c.reset().left,0);assert.equal(c.sharedLeft(),0);
  c.external('versus','Voyager Versus','QuasarJo');c.configure({globalMinutes:0});assert.equal(c.sharedLeft(),0);t.add(30000);assert.equal(c.chat({text:'!prospect',name:'CometCass'}).ok,true);
  assert.throws(()=>c.configure({globalMinutes:-1}),/0 to 720/);
  // with the older single shared timer the hour still holds Versus
  c.configure({perGame:false,globalMinutes:60});assert.ok(c.sharedLeft()>59*min);
});
