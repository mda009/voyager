/* Voyager Flight: the live Star Citizen flight deck behind the website's Flight page (3.3.0).

   Who talks to it
     · The Voyager Flight recorder on a gaming PC (Voyager_Flight/recorder.mjs) opens one WebSocket to
       /api/flight/source, says hello with a key, then sends its session state about once a second and events as they
       happen. Key FLIGHT_KEY is the streamer's own recorder; FLIGHT_CREW_KEY is shared with org pilots for the org board.
     · Viewers' browsers open a WebSocket to /api/flight/live and are only ever sent to. GET /api/flight is the same
       view as JSON, for browsers that cannot hold a socket open and for the Voyager app.

   Why a Durable Object: one place holds the live state, so every viewer sees the same second, and a socket costs one
   request however long it stays open (the free plan counts requests, not messages sent). Nothing here calls out.

   Nothing from a recorder is trusted beyond its key: every string is cleaned and cut, every number is checked, event
   types come from a fixed list. The pure functions are exported for the tests (tools/flight.test.mjs). */

export const LIMITS={name:40,text:160,place:60,ship:60,events:400,eventsPerMessage:40,viewEvents:80,route:40,ledger:60,chapters:60,crew:24,crewFeed:60,messageBytes:16000,viewers:3000};
export const LIVE_MS=20000,CREW_SHOW_MS=10*60000,CREW_KEEP_MS=6*3600000,MIN_STATE_GAP_MS=400,SAVE_EVERY_MS=30000,SAVE_SOON_MS=5000;
const EVENT_TYPES=new Set(['session','board','takeoff','landing','jump','kill','shipkill','death','downed','respawn','shiplost','place','zone','contract','money']);
// What makes the chapter list and the crew's shared feed: the moments worth jumping to.
const CHAPTER_TYPES=new Set(['board','jump','kill','shipkill','death','shiplost','contract']),CREW_FEED_TYPES=new Set(['kill','shipkill','death','downed','shiplost','jump','landing','contract']);
const TOTAL_KEYS=['flightMs','distanceM','topSpeed','maxG','takeoffs','landings','jumps','kills','npcKills','shipKills','deaths','shipsLost','contractsDone','contractsFailed','earned','spent'];

const text=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
// A number within limits, or null. Nothing (null, '', a missing field) stays nothing: it is never turned into 0.
const num=(v,min,max,digits=0)=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);if(!Number.isFinite(n))return null;const f=10**digits;return Math.min(max,Math.max(min,Math.round(n*f)/f));};
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','access-control-allow-origin':'*',...headers}});
async function sha(value){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(value))))].map(b=>b.toString(16).padStart(2,'0')).join('');}
// Which key was given: 'streamer', 'crew' or ''. Hashes are compared, so the comparison time says nothing about the key.
export async function roleForKey(key,env){
  const k=String(key||'');if(k.length<16||k.length>200)return '';
  const h=await sha(k);
  if(env.FLIGHT_KEY&&h===await sha(env.FLIGHT_KEY))return 'streamer';
  if(env.FLIGHT_CREW_KEY&&env.FLIGHT_CREW_KEY!==env.FLIGHT_KEY&&h===await sha(env.FLIGHT_CREW_KEY))return 'crew';
  return '';
}

// ---------- cleaning what a recorder sends ----------
export function cleanState(raw,now=Date.now()){
  const s=raw&&typeof raw==='object'?raw:{},n=s.now&&typeof s.now==='object'?s.now:{},t=s.totals&&typeof s.totals==='object'?s.totals:{};
  const sid=text(s.sid,24);if(!/^[a-z0-9]{3,24}$/.test(sid))return null;
  const startedAt=num(s.startedAt,0,now+60000);if(!startedAt||now-startedAt>7*86400000)return null;
  const where=n.where&&typeof n.where==='object'?{name:text(n.where.name,LIMITS.place),body:text(n.where.body,LIMITS.place),system:text(n.where.system,24)}:null;
  const totals={};for(const k of TOTAL_KEYS)totals[k]=num(t[k],0,k==='maxG'?99:1e13,k==='maxG'?1:0)??0;
  // idle: the recorder is connected but the game is not running (it is sending a finished or interrupted session).
  return {sid,startedAt,ended:s.ended===true,idle:s.idle===true,lastAt:num(s.at,startedAt,now)??now,
    now:{ship:text(n.ship,LIMITS.ship),lastShip:text(n.lastShip,LIMITS.ship),seated:n.seated===true,role:text(n.role,12),loco:text(n.loco,12),landed:n.landed===true?true:n.landed===false?false:null,quantum:n.quantum===true,
      speed:num(n.speed,0,4e8)??0,alt:num(n.alt,0,1e9),heading:num(n.heading,0,360),hFuel:num(n.hFuel,0,1,2),qFuel:num(n.qFuel,0,1,2),g:num(n.g,0,99,1)??0,gMax:num(n.gMax,0,99,1),boost:n.boost===true,health:num(n.health,0,100),
      where:where?.name?where:null,jurisdiction:text(n.jurisdiction,LIMITS.place)},
    totals};
}
export function cleanEvents(list,startedAt,now=Date.now()){
  const out=[];
  for(const e of (Array.isArray(list)?list:[]).slice(0,LIMITS.eventsPerMessage)){
    const id=text(e?.id,48),type=text(e?.type,12),at=num(e?.at,0,now+60000),body=text(e?.text,LIMITS.text);
    if(!/^[a-z]+:\d+(:\d+)?$/.test(id)||!EVENT_TYPES.has(type)||!at||!body||at<startedAt-60000||Number(e.at)>now+60000)continue;
    const ev={id,type,at,text:body};
    if(type==='money'){const d=num(e.delta,-1e12,1e12);if(d===null)continue;ev.delta=d;}
    if(type==='place'){ev.place=text(e.place,LIMITS.place);ev.body=text(e.body,LIMITS.place);ev.system=text(e.system,24);}
    if(type==='kill')ev.npc=e.npc===true;
    out.push(ev);
  }
  return out;
}
export const crewId=name=>'c:'+text(name,LIMITS.name).toLowerCase().replace(/[^a-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,LIMITS.name);

// ---------- the deck: every pilot's latest state and events ----------
export const emptyDeck=()=>({v:1,pilots:{}});
// A recorder said hello. Returns the pilot's id, or '' when the board is full.
export function joinDeck(deck,role,name,now=Date.now()){
  const clean=text(name,LIMITS.name),id=role==='streamer'?'streamer':crewId(clean);
  if(role!=='streamer'&&(id==='c:'||!clean))return '';
  if(!deck.pilots[id]){
    if(role!=='streamer'&&Object.keys(deck.pilots).filter(k=>k!=='streamer').length>=LIMITS.crew){
      const stale=Object.values(deck.pilots).filter(p=>p.id!=='streamer'&&now-p.at>CREW_SHOW_MS).sort((a,b)=>a.at-b.at)[0];if(!stale)return '';delete deck.pilots[stale.id];
    }
    deck.pilots[id]={id,role,name:clean,sid:'',startedAt:0,at:0,ended:false,now:null,totals:null,events:[]};
  }
  deck.pilots[id].name=clean;return id;
}
// Returns true when the session is a new one (the old one's events are dropped).
export function applyState(deck,id,state,now=Date.now()){
  const p=deck.pilots[id];if(!p||!state)return false;
  const fresh=p.sid!==state.sid;if(fresh)p.events=[];
  Object.assign(p,{sid:state.sid,startedAt:state.startedAt,ended:state.ended,idle:state.idle,now:state.now,totals:state.totals,at:state.idle?state.lastAt:now}); // an idle recorder's "last seen" is when the game last wrote something
  return fresh;
}
export function applyEvents(deck,id,sid,events){
  const p=deck.pilots[id];if(!p||p.sid!==sid||!events.length)return 0;
  let changed=0;
  for(const e of events){const i=p.events.findIndex(x=>x.id===e.id);if(i<0){p.events.push(e);changed++;}else if(JSON.stringify(p.events[i])!==JSON.stringify(e)){p.events[i]=e;changed++;}}
  if(changed){p.events.sort((a,b)=>a.at-b.at||(a.id<b.id?-1:1));if(p.events.length>LIMITS.events)p.events.splice(0,p.events.length-LIMITS.events);}
  return changed;
}
export function pruneDeck(deck,now=Date.now()){for(const p of Object.values(deck.pilots))if(p.id!=='streamer'&&now-p.at>CREW_KEEP_MS)delete deck.pilots[p.id];return deck;}

// ---------- what viewers get ----------
const isLive=(p,now)=>!!p?.now&&!p.ended&&!p.idle&&now-p.at<LIVE_MS;
const statusOf=(p,now)=>!isLive(p,now)?'offline':p.now.quantum?'quantum':p.now.seated?(p.now.landed?'landed':'flying'):p.now.loco==='EVA'?'eva':'on foot';
// The small part that changes every second.
export function tickView(deck,now=Date.now()){
  const p=deck.pilots.streamer;
  // at: the server's clock now. seenAt: when the pilot's recorder last had something from the game.
  return {at:now,seenAt:p?.at||0,live:isLive(p,now),sid:p?.sid||'',ended:!!p?.ended,now:p?.now||null,totals:p?.totals||null,
    crew:Object.values(deck.pilots).filter(c=>c.id!=='streamer'&&c.now&&now-c.at<CREW_SHOW_MS).sort((a,b)=>a.name.toLowerCase()<b.name.toLowerCase()?-1:1).slice(0,LIMITS.crew)
      .map(c=>({name:c.name,status:statusOf(c,now),ship:c.now.ship||c.now.lastShip||'',where:c.now.where?.name||'',speed:c.now.speed,kills:(c.totals?.kills||0)+(c.totals?.npcKills||0)+(c.totals?.shipKills||0),deaths:c.totals?.deaths||0}))};
}
// Everything: the tick plus the lists that only change when something happens.
export function fullView(deck,now=Date.now()){
  const p=deck.pilots.streamer,events=p?.events||[];
  const route=[];for(const e of events)if(e.type==='place'&&route.at(-1)?.name!==e.place)route.push({at:e.at,name:e.place,body:e.body,system:e.system});
  const crewFeed=[];for(const c of Object.values(deck.pilots))if(c.id!=='streamer'&&now-c.at<CREW_SHOW_MS)for(const e of c.events)if(CREW_FEED_TYPES.has(e.type))crewFeed.push({at:e.at,type:e.type,name:c.name,text:e.text});
  crewFeed.sort((a,b)=>a.at-b.at);
  return {v:1,...tickView(deck,now),name:p?.name||'',startedAt:p?.startedAt||0,
    events:events.slice(-LIMITS.viewEvents),route:route.slice(-LIMITS.route),
    ledger:events.filter(e=>e.type==='money').slice(-LIMITS.ledger).map(e=>({at:e.at,delta:e.delta,text:e.text})),
    chapters:events.filter(e=>CHAPTER_TYPES.has(e.type)).slice(-LIMITS.chapters).map(e=>({at:e.at,type:e.type,text:e.text})),
    crewFeed:crewFeed.slice(-LIMITS.crewFeed)};
}

// ---------- the Durable Object ----------
export class FlightDeck{
  constructor(state,env){
    this.state=state;this.env=env;this.deck=emptyDeck();this.savedAt=0;this.dirty=false;this.lastFull=0;this.lastTick=0;this.fullDue=false;
    state.blockConcurrencyWhile(async()=>{const saved=await state.storage.get('deck');if(saved?.v===1&&saved.pilots)this.deck=pruneDeck(saved);});
  }
  sockets(tag){return this.state.getWebSockets(tag);}
  send(ws,data){try{ws.send(typeof data==='string'?data:JSON.stringify(data));}catch{}}
  broadcast(now){
    // A full view when a list changed (at most one a second), otherwise the small tick (at most one a second).
    const full=this.fullDue&&now-this.lastFull>=1000;if(!full&&now-this.lastTick<1000)return;
    const message=JSON.stringify(full?{t:'view',view:fullView(this.deck,now)}:{t:'tick',tick:tickView(this.deck,now)});
    if(full){this.fullDue=false;this.lastFull=now;}this.lastTick=now;
    for(const ws of this.sockets('viewer'))this.send(ws,message);
  }
  async save(now,force=false){if(!this.dirty||(!force&&now-this.savedAt<SAVE_EVERY_MS))return;this.dirty=false;this.savedAt=now;await this.state.storage.put('deck',pruneDeck(this.deck,now));}
  // Events are saved a few seconds after they arrive (one write for a burst), by an alarm, so they survive this object
  // being put to sleep even when the recorder's connection is cut without a goodbye.
  async saveSoon(now){if(!this.dirty)return;if(now-this.savedAt>=SAVE_SOON_MS)return this.save(now,true);try{if(!(await this.state.storage.getAlarm()))await this.state.storage.setAlarm(now+SAVE_SOON_MS);}catch{}}
  async alarm(){await this.save(Date.now(),true);}

  async fetch(req){
    const url=new URL(req.url),now=Date.now(),path=url.pathname.replace(/\/+$/,'');
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET','access-control-max-age':'86400'}});
    // Without a key no recorder can ever connect, so the site says so and the Flight page stays out of the menu.
    if(!this.env.FLIGHT_KEY)return json({message:'Flight is not set up on this site: add the VOYAGER_FLIGHT_KEY secret and run the Public website workflow.'},503);
    if(path==='/api/flight'&&req.method==='GET')return json(fullView(this.deck,now),200,{'cache-control':'public, max-age=2'});
    if(path!=='/api/flight/live'&&path!=='/api/flight/source')return json({message:'Not found.'},404);
    if((req.headers.get('upgrade')||'').toLowerCase()!=='websocket')return json({message:'Open this address as a WebSocket.'},426);
    const source=path==='/api/flight/source';
    if(!source&&this.sockets('viewer').length>=LIMITS.viewers)return json({message:'The flight deck is full right now.'},503);
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];
    // A recorder that connected but never said hello is hung up on when the next one arrives.
    if(source)for(const ws of this.sockets('source')){const a=ws.deserializeAttachment();if(a?.role==='pending'&&now-a.at>15000){try{ws.close(1008,'No hello.');}catch{}}}
    this.state.acceptWebSocket(server,[source?'source':'viewer']);
    server.serializeAttachment(source?{role:'pending',at:now}:{role:'viewer'});
    if(!source)this.send(server,{t:'view',view:fullView(this.deck,now)});
    return new Response(null,{status:101,webSocket:client});
  }
  async webSocketMessage(ws,message){
    const now=Date.now(),who=ws.deserializeAttachment()||{};
    if(who.role==='viewer'){try{ws.close(1008,'Viewers only listen.');}catch{}return;}
    if(typeof message!=='string'||message.length>LIMITS.messageBytes){try{ws.close(1009,'Too large.');}catch{}return;}
    let m=null;try{m=JSON.parse(message);}catch{}
    if(!m||typeof m!=='object'){try{ws.close(1007,'Send JSON.');}catch{}return;}
    if(who.role==='pending'){
      const role=m.t==='hello'?await roleForKey(m.key,this.env):'';
      if(!role){this.send(ws,{t:'denied',reason:'That key is not accepted here. Check the key in flight-config.json.'});try{ws.close(1008,'Key not accepted.');}catch{}return;}
      const id=joinDeck(this.deck,role,role==='streamer'?(m.name||'Pilot'):m.name,now);
      if(!id){this.send(ws,{t:'denied',reason:role==='crew'?'The org board is full, or the pilot name is missing.':'Not accepted.'});try{ws.close(1008,'Not accepted.');}catch{}return;}
      // One recorder per pilot: a newer one takes over.
      for(const other of this.sockets('source'))if(other!==ws&&other.deserializeAttachment()?.id===id){this.send(other,{t:'replaced'});try{other.close(1000,'Another recorder took over.');}catch{}}
      ws.serializeAttachment({role,id,last:0});this.dirty=true;
      this.send(ws,{t:'ok',role,name:this.deck.pilots[id].name});return;
    }
    if(!who.id||!this.deck.pilots[who.id]){try{ws.close(1008,'Say hello first.');}catch{}return;}
    if(m.t==='state'){
      if(now-(who.last||0)<MIN_STATE_GAP_MS)return;
      const state=cleanState(m.s,now);if(!state)return;
      const wasLive=isLive(this.deck.pilots[who.id],now),fresh=applyState(this.deck,who.id,state,now);
      ws.serializeAttachment({...who,last:now});this.dirty=true;
      if(fresh||state.ended||!wasLive)this.fullDue=true;
      this.broadcast(now);await this.save(now,fresh||state.ended);
    }else if(m.t==='events'){
      const p=this.deck.pilots[who.id];
      if(applyEvents(this.deck,who.id,text(m.sid,24),cleanEvents(m.events,p.startedAt,now))){this.dirty=true;this.fullDue=true;this.broadcast(now);await this.saveSoon(now);}
    }
  }
  async webSocketClose(ws){
    const who=ws.deserializeAttachment()||{};
    if(who.id){await this.save(Date.now(),true);}
  }
  async webSocketError(){await this.save(Date.now(),true);} // a cut connection: keep what it had sent
}

// The Worker's side: every /api/flight request goes to the one deck.
export async function flightApi(req,env){
  if(!env.FLIGHT)return json({message:'Flight is not set up on this site.'},503);
  return env.FLIGHT.get(env.FLIGHT.idFromName('deck')).fetch(req);
}
