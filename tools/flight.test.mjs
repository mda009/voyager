// Voyager Flight: the flight deck on the site Worker (site/flight-deck.mjs), the page's engine (voyager-flight.js) and
// how both are built into the website. The recorder has its own tests in Voyager_Flight/tests.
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

const NOW=Date.UTC(2026,11,10,5,0,0),START=NOW-3600000,read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const KEYS={FLIGHT_KEY:'streamer-key-0123456789abcdef',FLIGHT_CREW_KEY:'crew-key-0123456789abcdefgh'};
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

test('the flight deck: a recorder says hello and viewers get the view, then ticks',async()=>{
  const {deck,sockets,stored}=makeDeck();
  const viewer=(await connect(deck,sockets,'/api/flight/live')).ws;
  assert.equal(viewer.sent[0].t,'view');assert.equal(viewer.sent[0].view.sid,'');
  const source=(await connect(deck,sockets,'/api/flight/source')).ws;
  await say(deck,source,{t:'state',s:state()});assert.deepEqual(source.closed,[1008,'Key not accepted.'],'state before hello is not accepted');
  const src=(await connect(deck,sockets,'/api/flight/source')).ws;
  await say(deck,src,{t:'hello',key:'wrong-key-0123456789abcdef',name:'x'});assert.equal(src.sent[0].t,'denied');assert.ok(src.closed);
  const rec=(await connect(deck,sockets,'/api/flight/source')).ws;
  await say(deck,rec,{t:'hello',key:KEYS.FLIGHT_KEY,name:'MDA009'});assert.deepEqual(rec.sent[0],{t:'ok',role:'streamer',name:'MDA009'});
  await say(deck,rec,{t:'state',s:{...state(),startedAt:Date.now()-60000}});
  const last=viewer.sent.at(-1);assert.equal(last.t,'view');assert.equal(last.view.live,true);assert.equal(last.view.now.ship,'Drake Cutlass Black');
  assert.ok(stored.get('deck').pilots.streamer,'a new session is saved at once');
  // a viewer who talks is hung up on; an oversized or non-JSON message from a recorder closes it
  await say(deck,viewer,'hello?');assert.deepEqual(viewer.closed,[1008,'Viewers only listen.']);
  const big=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,big,'x'.repeat(LIMITS.messageBytes+1));assert.equal(big.closed[0],1009);
  const junk=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,junk,'not json');assert.equal(junk.closed[0],1007);
  // a second recorder with the same key takes over
  const second=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,second,{t:'hello',key:KEYS.FLIGHT_KEY,name:'MDA009'});
  assert.equal(rec.sent.at(-1).t,'replaced');assert.ok(rec.closed);assert.equal(second.sent[0].t,'ok');
  // GET gives the same view; other paths and plain requests are refused
  const got=await deck.fetch(new Request('https://voyagercommand.com/api/flight'));assert.equal(got.status,200);assert.equal((await got.json()).now.ship,'Drake Cutlass Black');assert.equal(got.headers.get('access-control-allow-origin'),'*');
  assert.equal((await deck.fetch(new Request('https://voyagercommand.com/api/flight/live'))).status,426);assert.equal((await deck.fetch(new Request('https://voyagercommand.com/api/flight/other'))).status,404);
  assert.equal((await deck.fetch(new Request('https://voyagercommand.com/api/flight',{method:'OPTIONS'}))).status,204);
  // it wakes up with what it saved
  const woke=makeDeck(KEYS,stored.get('deck'));await new Promise(r=>setTimeout(r,0)); // the runtime holds requests until the saved deck is loaded
  assert.equal((await (await woke.deck.fetch(new Request('https://voyagercommand.com/api/flight'))).json()).name,'MDA009');
});
test('the flight deck: events outlive a cut connection, and a finished session sent by an idle recorder is not live',async()=>{
  const {deck,sockets,stored,ctx}=makeDeck();
  const rec=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,rec,{t:'hello',key:KEYS.FLIGHT_KEY,name:''});
  const started=Date.now()-22*3600000,quitAt=started+7200000;
  await say(deck,rec,{t:'state',s:{...state({startedAt:started,ended:false},{alt:null,heading:null,hFuel:null,health:null}),idle:true,at:quitAt}});
  let view=await (await deck.fetch(new Request('https://voyagercommand.com/api/flight'))).json();
  assert.equal(view.live,false,'the game is not running');assert.equal(view.seenAt,quitAt);assert.ok(view.at>quitAt);assert.equal(stored.get('deck').pilots.streamer.at,quitAt,'last seen is when the game last wrote something');
  assert.deepEqual([view.now.alt,view.now.heading,view.now.hFuel,view.now.health],[null,null,null,null],'unknown stays unknown, never 0');
  await say(deck,rec,{t:'events',sid:'stest1',events:[event('place',started+60000,'At Port Tressler, microTech',{place:'Port Tressler',body:'microTech',system:'Stanton'}),event('session',quitAt,'Left the game')]});
  assert.equal(stored.get('deck').pilots.streamer.events.length,0,'not written yet');assert.ok(ctx.alarmAt()>Date.now(),'a save is booked for a few seconds on');
  await deck.alarm();assert.equal(stored.get('deck').pilots.streamer.events.length,2);
  // the window is closed without a goodbye: what it sent is kept, and a deck that wakes later still has it
  await say(deck,rec,{t:'events',sid:'stest1',events:[event('kill',quitAt-5,'Took down a hostile',{npc:true})]});await deck.webSocketError(rec);
  const woke=makeDeck(KEYS,stored.get('deck'));await new Promise(r=>setTimeout(r,0));
  view=await (await woke.deck.fetch(new Request('https://voyagercommand.com/api/flight'))).json();assert.deepEqual(view.events.map(e=>e.type),['place','kill','session']);assert.equal(view.name,'Pilot');
});
test('the flight deck: crew pilots join with the crew key only; without a key the site says Flight is off',async()=>{
  const {deck,sockets}=makeDeck();
  const crew=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,crew,{t:'hello',key:KEYS.FLIGHT_CREW_KEY,role:'streamer',name:'Tarn Okoro'});
  assert.deepEqual(crew.sent[0],{t:'ok',role:'crew',name:'Tarn Okoro'},'the key decides the role, not what the recorder claims');
  await say(deck,crew,{t:'state',s:{...state({sid:'screw1'}),startedAt:Date.now()-60000}});
  const view=await (await deck.fetch(new Request('https://voyagercommand.com/api/flight'))).json();
  assert.equal(view.sid,'','a crew pilot never becomes the streamer');assert.equal(view.crew[0].name,'Tarn Okoro');
  const nameless=(await connect(deck,sockets,'/api/flight/source')).ws;await say(deck,nameless,{t:'hello',key:KEYS.FLIGHT_CREW_KEY,name:''});assert.equal(nameless.sent[0].t,'denied');
  const off=makeDeck({});
  assert.equal((await off.deck.fetch(new Request('https://voyagercommand.com/api/flight'))).status,503);assert.equal((await connect(off.deck,off.sockets,'/api/flight/source')).r.status,503);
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
test('the page never builds markup from what it is sent',async()=>{
  const js=await read('voyager-flight.js');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(js),'text only: textContent and created elements');
  assert.ok(!/\.send\(/.test(js),'the page only listens on its socket');
});

// ---------- built into the site ----------
test('the website build carries the Flight page, and the deploy binds the flight deck',async()=>{
  const out=await mkdtemp(join(tmpdir(),'vflight-site-'));
  try{
    await buildSite('mda009/voyager',out);
    const html=await readFile(join(out,'index.html'),'utf8');
    assert.match(html,/<section id="flight" data-tab="flight" aria-labelledby="h-flight" hidden>/,'out of the menu until the site answers');
    assert.match(html,/<script src="flight\.js\?v=[\d.]+" defer><\/script>/);assert.match(html,/href="flight\.css\?v=[\d.]+"/);assert.match(html,/VoyagerFlight\?\.mount\(document\.getElementById\('flight-root'\),\{dataUrl:'api\/flight'/);
    assert.equal(await readFile(join(out,'flight.js'),'utf8'),await read('voyager-flight.js'));assert.equal(await readFile(join(out,'flight.css'),'utf8'),await read('voyager-flight.css'));
    const companion=await readFile(join(out,'companion.js'),'utf8');assert.match(companion,/\['flight','Flight',/);assert.match(companion,/flight:'more'/);
  }finally{await rm(out,{recursive:true,force:true});}
  const sw=await read('site/viewer/sw.js');assert.match(sw,/'flight\.js','flight\.css'/);assert.match(sw,/if\(url\.pathname\.includes\('\/api\/flight'\)\)return;/,'live data is never served from the cache');
  const w=wranglerConfig('./_site',{pushKv:'0123456789abcdef0123456789abcdef',feedUrl:'https://example.com/feed.json'});
  assert.deepEqual(w.durable_objects,{bindings:[{name:'FLIGHT',class_name:'FlightDeck'}]});assert.deepEqual(w.migrations,[{tag:'flight-v1',new_sqlite_classes:['FlightDeck']}]);
  assert.ok(!JSON.stringify(w).includes('FLIGHT_KEY'),'the keys are Worker secrets, never written into the deploy settings');
  const flow=await read('.github/workflows/public-site.yml');assert.match(flow,/'voyager-flight\.js', 'voyager-flight\.css'/);assert.match(flow,/secrets\.VOYAGER_FLIGHT_KEY/);assert.ok(!/echo[^\n]*\$FLIGHT_(CREW_)?KEY/.test(flow),'a key is never printed');
});
test('the recorder settings never leave the PC: they are kept out of the repository and the release',async()=>{
  const ignore=await read('.gitignore');assert.match(ignore,/^Voyager_Flight\/flight-config\.json$/m);assert.match(ignore,/^Voyager_Flight\/flight-session\.json$/m);
  for(const f of ['Voyager_Flight/flight-config.json','Voyager_Flight/flight-session.json'])assert.ok(EXCLUDE.some(rx=>rx.test(f)),f+' is left out of the release zip');
  assert.ok(!EXCLUDE.some(rx=>rx.test('Voyager_Flight/recorder.mjs')));
});
