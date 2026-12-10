// Voyager Flight: the private flight deck on the site Worker (site/flight-deck.mjs), the page's engine (voyager-flight.js),
// the app's side (Voyager_Versus/local/flight.mjs: the key, reading the deck, the end-of-show summary) and the overlay.
// The recorder has its own tests in Voyager_Flight/tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {FlightDeck,flightApi,roleForKey,cleanState,cleanEvents,crewId,emptyDeck,joinDeck,applyState,applyEvents,pruneDeck,tickView,fullView,LIMITS,LIVE_MS,CREW_SHOW_MS,CREW_KEEP_MS} from '../site/flight-deck.mjs';
import worker from '../site/worker.mjs';
import {wranglerConfig} from '../site/cloudflare.mjs';
import {buildSite} from '../site/build-site.mjs';
import {EXCLUDE} from './build-release.mjs';
import {FlightDesk,buildSummary,sampleFlight,normalizeFlightSettings,FLIGHT_SITE} from '../Voyager_Versus/local/flight.mjs';

const NOW=Date.UTC(2026,11,10,5,0,0),START=NOW-3600000,read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const KEYS={FLIGHT_KEY:'streamer-key-0123456789abcdef',FLIGHT_CREW_KEY:'crew-key-0123456789abcdefgh'};
const get=(deck,key=KEYS.FLIGHT_KEY,path='/api/flight')=>deck.fetch(new Request('https://voyagercommand.com'+path,{headers:key?{authorization:'Bearer '+key}:{}}));
const state=(over={},now={})=>({sid:'stest1',startedAt:START,ended:false,
  now:{ship:'Drake Cutlass Black',lastShip:'Drake Cutlass Black',seated:true,role:'PILOT',loco:'SEATED',landed:false,quantum:false,speed:212,alt:1500,heading:90,hFuel:.82,qFuel:.5,g:2.4,gMax:11,boost:false,health:100,where:{name:'Lorville',body:'Hurston',system:'Stanton'},jurisdiction:'Hurston Dynamics',...now},
  totals:{flightMs:600000,distanceM:52000,topSpeed:900,maxG:6.5,takeoffs:1,landings:0,jumps:1,kills:1,npcKills:2,shipKills:1,deaths:0,shipsLost:0,contractsDone:1,contractsFailed:0,earned:48500,spent:1000},...over});
const event=(type,at,text,extra={})=>({id:type+':'+at,type,at,text,...extra});

test('keys: the streamer key, the crew key, and nothing else',async()=>{
  assert.equal(await roleForKey(KEYS.FLIGHT_KEY,KEYS),'streamer');assert.equal(await roleForKey(KEYS.FLIGHT_CREW_KEY,KEYS),'crew');
  for(const bad of ['', 'short', 'x'.repeat(40), KEYS.FLIGHT_KEY+'x', null, 'y'.repeat(300)])assert.equal(await roleForKey(bad,KEYS),'');
  assert.equal(await roleForKey(KEYS.FLIGHT_KEY,{}),'','a site without a key accepts no one');
  assert.equal(await roleForKey('same-key-0123456789abcdef',{FLIGHT_KEY:'same-key-0123456789abcdef',FLIGHT_CREW_KEY:'same-key-0123456789abcdef'}),'streamer','a crew key equal to the streamer key is never a crew key');
});
test('what a recorder sends is cleaned: no markup, no wild numbers, no unknown event types',()=>{
  const s=cleanState(state({},{ship:'<img src=x onerror=1>Cutlass',speed:1e99,alt:-5,heading:'abc',hFuel:7,where:{name:'<b>Lorville</b>\u0000',body:'Hurston',system:'Stanton'},extra:'dropped'}),NOW);
  assert.equal(s.now.ship,'img src=x onerror=1 Cutlass');assert.equal(s.now.speed,4e8);assert.equal(s.now.alt,0);assert.equal(s.now.heading,null);assert.equal(s.now.hFuel,1);
  assert.equal(s.now.where.name,'b Lorville /b');assert.ok(!('extra' in s.now));assert.ok(!JSON.stringify(s).includes('<'));
  assert.equal(cleanState({...state(),sid:'../x'},NOW),null);assert.equal(cleanState({...state(),startedAt:NOW-30*86400000},NOW),null,'a session from weeks ago is refused');
  assert.equal(cleanState(null,NOW),null);assert.equal(cleanState({...state(),totals:{maxG:500,earned:-9,kills:'x'}},NOW).totals.maxG,99);
  const ev=cleanEvents([event('kill',NOW-1000,'Killed <script>x</script>',{npc:true}),event('hack',NOW,'nope'),{id:'kill:1;drop',type:'kill',at:NOW,text:'bad id'},event('money',NOW-500,'+1 aUEC',{delta:'abc'}),event('money',NOW-400,'+1,000 aUEC',{delta:1000}),
    event('place',NOW-300,'At Lorville',{place:'Lorville',body:'Hurston',system:'Stanton'}),event('kill',START-2*3600000,'before the session'),event('kill',NOW+999999999,'from the future')],START,NOW);
  assert.deepEqual(ev.map(e=>e.type),['kill','money','place']);assert.equal(ev[0].text,'Killed script x /script');assert.equal(ev[0].npc,true);assert.equal(ev[1].delta,1000);
  assert.equal(cleanEvents(Array.from({length:100},(_,i)=>event('kill',NOW-i,'k')),START,NOW).length,LIMITS.eventsPerMessage);assert.deepEqual(cleanEvents('nope',START,NOW),[]);
  assert.equal(crewId('  Tarn Okoro!! '),'c:tarn-okoro');
});
test('the deck: sessions, events kept once, the org board and its limits',()=>{
  const deck=emptyDeck();
  assert.equal(joinDeck(deck,'streamer','MDA009',NOW),'streamer');assert.equal(joinDeck(deck,'crew','',NOW),'','an org pilot needs a name');
  assert.equal(applyState(deck,'streamer',cleanState(state(),NOW),NOW),true,'the first state starts the session');
  assert.equal(applyEvents(deck,'streamer','other-session',[event('kill',NOW-5,'x')]),0,'events for another session are dropped');
  const evs=[event('place',START+1000,'At Area18, ArcCorp',{place:'Area18',body:'ArcCorp',system:'Stanton'}),event('board',START+2000,'Boarded the Drake Cutlass Black'),event('money',START+3000,'+48,500 aUEC',{delta:48500}),event('place',START+4000,'At Lorville, Hurston',{place:'Lorville',body:'Hurston',system:'Stanton'}),event('zone',START+4500,'Entered UEE jurisdiction')];
  assert.equal(applyEvents(deck,'streamer','stest1',evs),5);assert.equal(applyEvents(deck,'streamer','stest1',evs),0,'the same events again change nothing');
  assert.equal(applyEvents(deck,'streamer','stest1',[{...evs[1],text:'Boarded the Cutlass'}]),1,'an event sent again with new text replaces the old one');
  const view=fullView(deck,NOW+1000);
  assert.equal(view.v,1);assert.equal(view.live,true);assert.equal(view.name,'MDA009');assert.equal(view.startedAt,START);
  assert.deepEqual(view.route.map(r=>r.name),['Area18','Lorville']);assert.deepEqual(view.ledger,[{at:START+3000,delta:48500,text:'+48,500 aUEC'}]);
  assert.deepEqual(view.chapters.map(c=>c.text),['Boarded the Cutlass']);assert.equal(view.events.length,5);
  assert.equal(fullView(deck,NOW+LIVE_MS+1).live,false,'no word for 20 seconds: no longer live');
  // org pilots
  const tarn=joinDeck(deck,'crew','Tarn Okoro',NOW);applyState(deck,tarn,cleanState(state({sid:'screw1'},{landed:true,ship:'Aegis Gladius'}),NOW),NOW);
  applyEvents(deck,tarn,'screw1',[event('kill',NOW-10,'Took down a hostile',{npc:true}),event('place',NOW-20,'At Lorville',{place:'Lorville'})]);
  const board=fullView(deck,NOW+500);
  assert.deepEqual(board.crew,[{name:'Tarn Okoro',status:'landed',ship:'Aegis Gladius',where:'Lorville',speed:212,kills:4,deaths:0}]);
  assert.deepEqual(board.crewFeed.map(e=>[e.name,e.type]),[['Tarn Okoro','kill']],'the org feed carries the moments, not every stop');
  assert.equal(tickView(deck,NOW+LIVE_MS+1).crew[0].status,'offline');assert.equal(fullView(deck,NOW+CREW_SHOW_MS+1).crew.length,0,'a pilot who left drops off the board');
  // a new session clears the old events
  assert.equal(applyState(deck,'streamer',cleanState(state({sid:'stest2',startedAt:NOW-1000}),NOW),NOW),true);assert.equal(fullView(deck,NOW).events.length,0);
  // the board holds 24 pilots; a stale one makes room, an active board is full
  for(let i=0;i<LIMITS.crew+3;i++){const id=joinDeck(deck,'crew','Pilot '+i,NOW);if(id)applyState(deck,id,cleanState(state({sid:'sp'+i}),NOW),NOW);}
  assert.equal(Object.keys(deck.pilots).length,LIMITS.crew+1);assert.equal(joinDeck(deck,'crew','One More',NOW+1000),'');assert.notEqual(joinDeck(deck,'crew','One More',NOW+CREW_SHOW_MS+5),'');
  assert.deepEqual(Object.keys(pruneDeck(deck,NOW+CREW_KEEP_MS+CREW_SHOW_MS+10).pilots),['streamer'],'the streamer session is kept as the last flight');
});

// ---------- the Durable Object, with stand-ins for the Workers runtime ----------
class FakeSocket{constructor(){this.sent=[];this.closed=null;this.attachment=null;}send(d){if(this.closed)throw new Error('closed');this.sent.push(JSON.parse(d));}close(code,reason){this.closed=[code,reason];}serializeAttachment(a){this.attachment=JSON.parse(JSON.stringify(a));}deserializeAttachment(){return this.attachment;}}
function makeDeck(env=KEYS,saved){
  const sockets=[],stored=new Map(saved?[['deck',saved]]:[]);
  let alarm=null;const ctx={storage:{get:async k=>stored.get(k),put:async(k,v)=>{stored.set(k,JSON.parse(JSON.stringify(v)));},getAlarm:async()=>alarm,setAlarm:async t=>{alarm=t;}},alarmAt:()=>alarm,blockConcurrencyWhile:fn=>fn(),acceptWebSocket:(ws,tags)=>sockets.push({ws,tags}),getWebSockets:tag=>sockets.filter(s=>s.tags.includes(tag)&&!s.ws.closed).map(s=>s.ws)};
  return {deck:new FlightDeck(ctx,env),sockets,stored,ctx};
}
// Stands in for the runtime's WebSocketPair and for a 101 answer, which Node's Response does not allow.
async function connect(deck,sockets,path){
  globalThis.WebSocketPair=class{constructor(){this[0]=new FakeSocket();this[1]=new FakeSocket();}};
  const RealResponse=globalThis.Response;globalThis.Response=class extends RealResponse{constructor(body,init={}){if(init.status===101){super(null,{status:200});this.upgraded=true;}else super(body,init);}};
  try{const before=sockets.length,r=await deck.fetch(new Request('https://voyagercommand.com'+path,{headers:{upgrade:'websocket'}}));return {r,ws:sockets[before]?.ws};}
  finally{globalThis.Response=RealResponse;delete globalThis.WebSocketPair;}
}
const say=(deck,ws,m)=>deck.webSocketMessage(ws,typeof m==='string'?m:JSON.stringify(m));

test('the flight deck: a recorder says hello with the key, and only the streamer key can read the flight',async()=>{
  const {deck,sockets,stored}=makeDeck();
  const source=(await connect(deck,sockets,'/api/flight/source')).ws;
  await say(deck,source,{t:'state',s:state()});assert.deepEqual(source.closed,[1008,'Key not accepted.'],'state before hello is not accepted');
  const src=(await connect(deck,sockets,'/api/flight/source')).ws;
  await say(deck,src,{t:'hello',key:'wrong-key-0123456789abcdef',name:'x'});assert.equal(src.sent[0].t,'denied');assert.ok(src.closed);
  const rec=(await connect(deck,sockets,'/api/flight/source')).ws;
  await say(deck,rec,{t:'hello',key:KEYS.FLIGHT_KEY,name:'MDA009'});assert.deepEqual(rec.sent[0],{t:'ok',role:'streamer',name:'MDA009'});
  await say(deck,rec,{t:'state',s:{...state(),startedAt:Date.now()-60000}});
  assert.ok(stored.get('deck').pilots.streamer,'a new session is saved at once');
  // reading: the streamer key and nothing else. Where the streamer is flying is never public.
  const got=await get(deck);assert.equal(got.status,200);const view=await got.json();assert.equal(view.live,true);assert.equal(view.now.ship,'Drake Cutlass Black');assert.equal(view.now.where.name,'Lorville');
  assert.equal(got.headers.get('access-control-allow-origin'),null,'no other website may read it either');assert.equal(got.headers.get('cache-control'),'no-store');
  for(const key of ['',KEYS.FLIGHT_CREW_KEY,'wrong-key-0123456789abcdef']){const r=await get(deck,key);assert.equal(r.status,401);assert.ok(!(await r.text()).includes('Lorville'));}
  assert.equal((await deck.fetch(new Request('https://voyagercommand.com/api/flight?key='+KEYS.FLIGHT_KEY))).status,401,'a key in the address is not accepted');
  // there is no public viewer socket any more, and a recorder that sends junk is hung up on
  assert.equal((await connect(deck,sockets,'/api/flight/live')).r.status,404);
  const big=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,big,'x'.repeat(LIMITS.messageBytes+1));assert.equal(big.closed[0],1009);
  const junk=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,junk,'not json');assert.equal(junk.closed[0],1007);
  // a second recorder with the same key takes over
  const second=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,second,{t:'hello',key:KEYS.FLIGHT_KEY,name:'MDA009'});
  assert.equal(rec.sent.at(-1).t,'replaced');assert.ok(rec.closed);assert.equal(second.sent[0].t,'ok');
  assert.equal((await get(deck,KEYS.FLIGHT_KEY,'/api/flight/source')).status,426);assert.equal((await get(deck,KEYS.FLIGHT_KEY,'/api/flight/other')).status,404);
  // it wakes up with what it saved
  const woke=makeDeck(KEYS,stored.get('deck'));await new Promise(r=>setTimeout(r,0)); // the runtime holds requests until the saved deck is loaded
  assert.equal((await (await get(woke.deck)).json()).name,'MDA009');
});
test('the flight deck: events outlive a cut connection, and a finished session sent by an idle recorder is not live',async()=>{
  const {deck,sockets,stored,ctx}=makeDeck();
  const rec=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,rec,{t:'hello',key:KEYS.FLIGHT_KEY,name:''});
  const started=Date.now()-22*3600000,quitAt=started+7200000;
  await say(deck,rec,{t:'state',s:{...state({startedAt:started,ended:false},{alt:null,heading:null,hFuel:null,health:null}),idle:true,at:quitAt}});
  let view=await (await get(deck)).json();
  assert.equal(view.live,false,'the game is not running');assert.equal(view.seenAt,quitAt);assert.ok(view.at>quitAt);assert.equal(stored.get('deck').pilots.streamer.at,quitAt,'last seen is when the game last wrote something');
  assert.deepEqual([view.now.alt,view.now.heading,view.now.hFuel,view.now.health],[null,null,null,null],'unknown stays unknown, never 0');
  await say(deck,rec,{t:'events',sid:'stest1',events:[event('place',started+60000,'At Port Tressler, microTech',{place:'Port Tressler',body:'microTech',system:'Stanton'}),event('session',quitAt,'Left the game')]});
  assert.equal(stored.get('deck').pilots.streamer.events.length,0,'not written yet');assert.ok(ctx.alarmAt()>Date.now(),'a save is booked for a few seconds on');
  await deck.alarm();assert.equal(stored.get('deck').pilots.streamer.events.length,2);
  // the window is closed without a goodbye: what it sent is kept, and a deck that wakes later still has it
  await say(deck,rec,{t:'events',sid:'stest1',events:[event('kill',quitAt-5,'Took down a hostile',{npc:true})]});await deck.webSocketError(rec);
  const woke=makeDeck(KEYS,stored.get('deck'));await new Promise(r=>setTimeout(r,0));
  view=await (await get(woke.deck)).json();assert.deepEqual(view.events.map(e=>e.type),['place','kill','session']);assert.equal(view.name,'Pilot');
});
test('the flight deck: crew pilots join with the crew key only; without a key the site says Flight is off',async()=>{
  const {deck,sockets}=makeDeck();
  const crew=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,crew,{t:'hello',key:KEYS.FLIGHT_CREW_KEY,role:'streamer',name:'Tarn Okoro'});
  assert.deepEqual(crew.sent[0],{t:'ok',role:'crew',name:'Tarn Okoro'},'the key decides the role, not what the recorder claims');
  await say(deck,crew,{t:'state',s:{...state({sid:'screw1'}),startedAt:Date.now()-60000}});
  const view=await (await get(deck)).json();
  assert.equal(view.sid,'','a crew pilot never becomes the streamer');assert.equal(view.crew[0].name,'Tarn Okoro');
  const nameless=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,nameless,{t:'hello',key:KEYS.FLIGHT_CREW_KEY,name:''});assert.equal(nameless.sent[0].t,'denied');
  const off=makeDeck({});
  assert.equal((await get(off.deck)).status,503);assert.equal((await connect(off.deck,off.sockets,'/api/flight/source')).r.status,503);
  assert.equal((await flightApi(new Request('https://voyagercommand.com/api/flight'),{})).status,503);
});
test('the Worker sends /api/flight to the one deck and leaves /api/freight alone',async()=>{
  const asked=[],env={FLIGHT:{idFromName:n=>'id:'+n,get:id=>({fetch:async req=>{asked.push([id,new URL(req.url).pathname]);return new Response('{}');}})},ASSETS:{fetch:async()=>new Response('asset')},PUSH:{get:async()=>null}};
  await worker.fetch(new Request('https://voyagercommand.com/api/flight'),env);await worker.fetch(new Request('https://voyagercommand.com/api/flight/live'),env);
  assert.deepEqual(asked,[['id:deck','/api/flight'],['id:deck','/api/flight/live']]);
  assert.equal((await worker.fetch(new Request('https://voyagercommand.com/api/freight'),env)).status,404);assert.equal(await (await worker.fetch(new Request('https://voyagercommand.com/api/flights'),env)).text(),'asset');
  assert.equal(asked.length,2);
});

// ---------- the page ----------
test('the page engine: clocks, status, chapters and the map',async()=>{
  const ctx={globalThis:null};ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(await read('voyager-flight.js'),ctx);
  const e=ctx.VoyagerFlight.engine;
  assert.equal(e.clock(3723000),'1:02:03');assert.equal(e.clock(-5),'0:00:00');assert.equal(e.span(134*60000),'2h 14m');assert.equal(e.span(9*60000),'9m');
  assert.equal(e.distance(840),'840 m');assert.equal(e.distance(6.72e8),'672 Mm');assert.equal(e.money(48500),'+48,500 aUEC');assert.equal(e.money(-1000),'−1,000 aUEC');assert.equal(e.netOf({earned:5,spent:2}),3);
  assert.equal(e.statusOf(null).key,'none');assert.equal(e.statusOf({sid:'s',live:true,now:{seated:true,landed:false}}).label,'Flying');assert.equal(e.statusOf({sid:'s',live:true,now:{seated:true,quantum:true}}).key,'quantum');
  assert.equal(e.statusOf({sid:'s',live:true,now:{seated:false,loco:'EVA'}}).key,'eva');assert.equal(e.statusOf({sid:'s',live:true,now:{seated:true,landed:true}},true).live,false,'stale data is never shown as live');
  assert.equal(e.statusOf({sid:'s',live:false,ended:true,now:{}}).label,'Flight ended');
  const view={startedAt:START,chapters:[{at:START+125000,type:'jump',text:'Quantum jump to Lorville'},{at:START+3725000,type:'kill',text:'Killed another pilot'}]};
  assert.deepEqual([...e.chapterLines(view,0)],['0:00:00 Start','0:02:05 Quantum jump to Lorville','1:02:05 Killed another pilot']);
  assert.deepEqual([...e.chapterLines(view,10)],['0:00:00 Start','0:12:05 Quantum jump to Lorville','1:12:05 Killed another pilot'],'the stream started ten minutes before the game');
  const map=e.mapOf([{name:'Area18',body:'ArcCorp',system:'Stanton'},{name:'GrimHEX',body:'Yela',system:'Stanton'},{name:'Lorville',body:'Hurston',system:'Stanton'}]);
  assert.equal(map.system,'Stanton');assert.deepEqual([...map.worlds.filter(w=>w.visited).map(w=>w.name)].sort(),['ArcCorp','Crusader','Hurston']);assert.equal(map.worlds.find(w=>w.now).name,'Hurston');assert.equal(map.path.length,3);
  assert.equal(e.mapOf([{name:'Levski',body:'Delamar',system:'Nyx'}]),null);assert.equal(e.mapOf([]),null);
  assert.equal(e.mapOf([{name:'Area18',body:'ArcCorp',system:'Stanton'},{name:'Ruin Station',body:'Terminus',system:'Pyro'}]).system,'Pyro','the map follows the pilot to the next system');
});
test('the page never builds markup from what it is sent, and never talks to the website itself',async()=>{
  for(const f of ['voyager-flight.js','flight-control.js','Voyager_Flight_Overlay.html']){const js=await read(f);assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(js),f+': text only');}
  const js=await read('voyager-flight.js');assert.ok(!/WebSocket|fetch\(|voyagercommand/.test(js),'the host page supplies the flight; this script reaches nothing');
});

// ---------- the app: the key, reading the deck, the summary ----------
const reply=(status,data)=>({status,ok:status>=200&&status<300,json:async()=>data});
test('the app keeps the flight key on this PC, reads the private deck with it, and never hands the key back',async()=>{
  const dataDir=await mkdtemp(join(tmpdir(),'vflight-app-'));let now=NOW,asked=[];
  try{
    const deckView={v:1,at:NOW,seenAt:NOW,live:true,sid:'stest1',name:'MDA009',startedAt:START,now:state().now,totals:state().totals,route:[],chapters:[],events:[],ledger:[],crew:[],crewFeed:[]};
    let answer=()=>reply(200,deckView);
    const desk=await new FlightDesk({dataDir,now:()=>now,fetchImpl:async(url,init)=>{asked.push([url,init.headers.authorization]);return answer();}}).load();
    assert.equal(desk.view().hasKey,false);assert.equal(await desk.refresh(true),null);assert.equal(asked.length,0,'nothing is asked without a key');
    await assert.rejects(desk.configure({key:'short'}),/flight key/);await assert.rejects(desk.configure({key:'has spaces in it and is long enough'}),/flight key/);
    const v=await desk.configure({key:'  '+KEYS.FLIGHT_KEY+'  '});assert.equal(v.hasKey,true);assert.ok(!JSON.stringify(v).includes(KEYS.FLIGHT_KEY),'no page is given the key');
    assert.match(await readFile(join(dataDir,'flight.json'),'utf8'),new RegExp(KEYS.FLIGHT_KEY));
    assert.equal((await desk.refresh(true)).sid,'stest1');assert.deepEqual(asked[0],[FLIGHT_SITE+'/api/flight','Bearer '+KEYS.FLIGHT_KEY]);
    await desk.refresh();await desk.refresh();assert.equal(asked.length,1,'asked at most every second and a half');now+=2000;await desk.refresh();assert.equal(asked.length,2);
    assert.equal(desk.view().status.lastError,'');assert.equal(desk.view().flight.now.ship,'Drake Cutlass Black');
    // what the website says when something is wrong, in words that say what to do
    now+=2000;answer=()=>reply(401,{});await desk.refresh();assert.match(desk.view().status.lastError,/did not accept the flight key/);assert.equal(desk.view().flight.sid,'stest1','the last good flight stays');
    now+=2000;answer=()=>reply(503,{});await desk.refresh();assert.match(desk.view().status.lastError,/VOYAGER_FLIGHT_KEY/);
    now+=2000;answer=()=>{throw new TypeError('fetch failed');};await desk.refresh();assert.match(desk.view().status.lastError,/could not be reached/);
    // it is all still there after a restart; removing the key forgets the flight
    const again=await new FlightDesk({dataDir,now:()=>now}).load();assert.equal(again.view().hasKey,true);
    const gone=await desk.configure({clearKey:true});assert.equal(gone.hasKey,false);assert.equal(gone.flight,null);assert.ok(!(await readFile(join(dataDir,'flight.json'),'utf8')).includes(KEYS.FLIGHT_KEY));
    // where it reads: the saved web address when it is https, never anything else
    assert.equal(new FlightDesk({dataDir,siteUrl:()=>'https://flights.example.com/'}).site(),'https://flights.example.com');
    for(const bad of ['http://evil.example','https://mda009.github.io/voyager/','javascript:alert(1)',''])assert.equal(new FlightDesk({dataDir,siteUrl:()=>bad}).site(),FLIGHT_SITE);
    assert.deepEqual(normalizeFlightSettings({sceneSeconds:99}),{sceneSeconds:8});assert.deepEqual(normalizeFlightSettings({sceneSeconds:12}),{sceneSeconds:12});
  }finally{await rm(dataDir,{recursive:true,force:true});}
});
test('the flight summary: a scene for each part of the flight, quiet parts left out, timed end to end',async()=>{
  const full=buildSummary(sampleFlight(NOW),{sceneSeconds:8});
  assert.deepEqual(full.scenes.map(s=>s.kind),['title','air','journey','combat','ledger','moments','signoff']);
  assert.deepEqual(full.scenes.map(s=>s.at),[0,5000,13000,21000,29000,37000,45000]);assert.equal(full.ms,50000);
  const [title,air,journey,combat,ledger,moments]=full.scenes;
  assert.equal(title.ship,'Drake Cutlass Black');assert.equal(title.sessionMs,134*60000);assert.equal(air.topSpeed,1184);assert.equal(air.maxG,9.6);
  assert.deepEqual(journey.stops.map(s=>s.name),['Area18','Baijini Point','Everus Harbor','Lorville','HUR-L1','Lorville']);assert.equal(journey.skipped,0);
  assert.deepEqual([combat.kills,combat.npcKills,combat.shipKills,combat.deaths,combat.shipsLost],[1,9,2,1,1]);assert.equal(ledger.net,424500);
  assert.deepEqual(moments.moments.map(m=>m.type),['shiplost','shipkill','kill','contract'],'the four biggest, in the order they happened');assert.equal(moments.moments[0].time,'0:48:00');
  assert.ok(!moments.moments.some(m=>/accepted/i.test(m.text)),'taking a contract is not a moment; finishing one is');
  // a quiet flight: no combat, no money, nothing in the log worth a moment
  const quiet=buildSummary({v:1,sid:'s1',at:NOW,seenAt:NOW,startedAt:START,now:{lastShip:'<b>Aurora</b>'},totals:{flightMs:600000,distanceM:9000,topSpeed:200,maxG:2,jumps:0,landings:1,kills:0,npcKills:0,shipKills:0,deaths:0,shipsLost:0,earned:0,spent:0,contractsDone:0},route:[],chapters:[{at:START+5,type:'board',text:'Boarded the Aurora'}]},{sceneSeconds:6});
  assert.deepEqual(quiet.scenes.map(s=>s.kind),['title','air','signoff']);assert.equal(quiet.ms,16000);assert.equal(quiet.scenes[0].ship,'b Aurora /b','nothing that looks like markup reaches the overlay');
  // a long trip shows where it began and the last five stops
  const far=buildSummary({...sampleFlight(NOW),route:Array.from({length:11},(_,i)=>({at:START+i,name:'Stop '+i,body:'B',system:'Stanton'}))});
  assert.deepEqual(far.scenes.find(s=>s.kind==='journey').stops.map(s=>s.name),['Stop 0','Stop 6','Stop 7','Stop 8','Stop 9','Stop 10']);assert.equal(far.scenes.find(s=>s.kind==='journey').skipped,5);
  assert.equal(buildSummary(null),null);assert.equal(buildSummary({sid:''}),null);
});
test('playing the summary: the real flight when there is one, a sample only for practice, and it clears itself',async()=>{
  const dataDir=await mkdtemp(join(tmpdir(),'vflight-show-'));let now=NOW;
  try{
    const none=await new FlightDesk({dataDir,now:()=>now,fetchImpl:async()=>reply(200,{v:1,sid:'',totals:null})}).load();
    await assert.rejects(none.play(),/Paste the flight key first/);
    await none.configure({key:KEYS.FLIGHT_KEY});await assert.rejects(none.play(),/no flight to summarise yet/);
    const practice=await none.play({preview:true});assert.equal(practice.show.preview,true);assert.equal(practice.show.sample,true);assert.equal(practice.show.scenes[0].kind,'title');
    assert.equal(none.overlay().show.id,practice.show.id);none.stop();assert.equal(none.overlay().show,null);
    const real={...sampleFlight(NOW),sample:undefined,sid:'sreal',name:'MDA009'};
    const desk=await new FlightDesk({dataDir,now:()=>now,fetchImpl:async()=>reply(200,real)}).load();
    const v=await desk.play();assert.equal(v.show.preview,false);assert.equal(v.show.sample,false);assert.equal(v.show.startedAt,now+600);assert.equal(v.show.endsAt,now+600+50000);
    assert.ok(!JSON.stringify(desk.overlay()).includes(KEYS.FLIGHT_KEY),'the OBS source is never given the key');
    assert.equal(desk.overlay().serverAt,now);now=v.show.endsAt+500;desk.tick();assert.ok(desk.overlay().show,'a short pause before it clears');now+=1000;desk.tick();assert.equal(desk.overlay().show,null);
  }finally{await rm(dataDir,{recursive:true,force:true});}
});

// ---------- built into the site ----------
test('the public website shows nothing of Flight; the deploy still binds the private flight deck',async()=>{
  const out=await mkdtemp(join(tmpdir(),'vflight-site-'));
  try{
    await buildSite('mda009/voyager',out);
    for(const f of ['index.html','companion.js','sw.js']){const text=await readFile(join(out,f),'utf8');assert.ok(!/flight-root|VoyagerFlight|flight\.js|flight\.css|\['flight'/.test(text),f+' has no Flight page');}
    for(const f of ['flight.js','flight.css'])await assert.rejects(readFile(join(out,f)),/ENOENT/);
  }finally{await rm(out,{recursive:true,force:true});}
  assert.match(await read('site/viewer/sw.js'),/if\(url\.pathname\.includes\('\/api\/flight'\)\)return;/,'nothing under /api/flight is ever kept by the browser');
  const w=wranglerConfig('./_site',{pushKv:'0123456789abcdef0123456789abcdef',feedUrl:'https://example.com/feed.json'});
  assert.deepEqual(w.durable_objects,{bindings:[{name:'FLIGHT',class_name:'FlightDeck'}]});assert.deepEqual(w.migrations,[{tag:'flight-v1',new_sqlite_classes:['FlightDeck']}]);
  assert.ok(!JSON.stringify(w).includes('FLIGHT_KEY'),'the keys are Worker secrets, never written into the deploy settings');
  const flow=await read('.github/workflows/public-site.yml');assert.match(flow,/secrets\.VOYAGER_FLIGHT_KEY/);assert.ok(!/echo[^\n]*\$FLIGHT_(CREW_)?KEY/.test(flow),'a key is never printed');
});
test('Voyager Control has the Flight page, its server routes and the OBS source',async()=>{
  const page=await read('Voyager_Flight.html');assert.match(page,/voyager-flight\.js/);assert.match(page,/flight-control\.js/);assert.match(page,/Voyager_Flight_Overlay\.html/);assert.match(page,/type="password" id="key" autocomplete="off"/);
  assert.match(await read('voyager-shell.js'),/Voyager_Flight\.html/);
  const server=await read('Voyager_Versus/local/server.mjs');
  assert.match(server,/if\(url\.pathname==='\/api\/flight\/overlay'&&req\.method==='GET'\)/);assert.match(server,/if\(!validToken\(req\)\)\{response\(res,403,\{message:'Open Voyager Control › Flight\.'\}\);return;\}/,'everything but the overlay needs the control token');
  const {SOURCES}=await import('../Voyager_Versus/local/sources.mjs').catch(()=>({}));const src=await read('Voyager_Versus/local/sources.mjs');assert.match(src,/key:'flight',group:'Takeovers',name:'Flight summary',page:'\/control\/Voyager_Flight_Overlay\.html'/);
  const overlay=await read('Voyager_Flight_Overlay.html');assert.match(overlay,/fetch\('\/api\/flight\/overlay'/);for(const id of ['title','air','journey','combat','ledger','moments','signoff'])assert.match(overlay,new RegExp('class="scene" id="'+id+'"'));
});
test('the recorder settings never leave the PC: they are kept out of the repository and the release',async()=>{
  const ignore=await read('.gitignore');assert.match(ignore,/^Voyager_Flight\/flight-config\.json$/m);assert.match(ignore,/^Voyager_Flight\/flight-session\.json$/m);
  for(const f of ['Voyager_Flight/flight-config.json','Voyager_Flight/flight-session.json'])assert.ok(EXCLUDE.some(rx=>rx.test(f)),f+' is left out of the release zip');
  assert.ok(!EXCLUDE.some(rx=>rx.test('Voyager_Flight/recorder.mjs')));
});
