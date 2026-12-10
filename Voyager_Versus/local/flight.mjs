/* Voyager Flight in the Voyager app (3.4.0): the streamer's own view of the Star Citizen flight, and the end-of-show
   flight summary.

   The flight is recorded on the gaming PC (Voyager_Flight/recorder.mjs) and kept on the website's private flight deck
   (site/flight-deck.mjs). This module reads it from there with the flight key, for two things:
   - the Flight page in Voyager Control (GET /api/flight here), and
   - the flight summary, a takeover played by one OBS source (Voyager_Flight_Overlay.html) at the end of the show:
     a title, then a scene each for the flying, the journey, the combat, the ledger and the moments, then a sign-off.
     Scenes with nothing to show are left out. Started from Voyager Control › Flight; nothing plays by itself.

   The flight key is pasted once on the Flight page and kept in flight.json in Voyager's data folder on this PC, like the
   website token. It is sent only to the website, and no page is ever given it back. Nothing here writes to the
   website or to the game. */
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

export const FLIGHT_SITE='https://voyagercommand.com';
export const FLIGHT_DEFAULTS={sceneSeconds:8};
const TITLE_MS=5000,SIGNOFF_MS=5000,GAP_MS=1200,MIN_GAP_MS=1500,TIMEOUT_MS=8000;
const clean=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const int=(v,lo,hi,d)=>{const n=Math.round(Number(v));return Number.isFinite(n)&&n>=lo&&n<=hi?n:d;};
const count=v=>Math.max(0,Math.round(Number(v)||0));
export const normalizeFlightSettings=(r={},base=FLIGHT_DEFAULTS)=>({sceneSeconds:int(r.sceneSeconds,5,15,base.sceneSeconds)});
const clock=ms=>{const s=Math.max(0,Math.floor((Number(ms)||0)/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h+':'+String(m).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};

// A made-up flight for practice runs, so the source can be placed in OBS before the first real flight.
export function sampleFlight(now=Date.now()){
  const start=now-134*60000,at=m=>start+m*60000;
  return {v:1,sample:true,at:now,seenAt:now,live:false,ended:true,sid:'ssample',name:'',startedAt:start,
    now:{ship:'',lastShip:'Drake Cutlass Black',where:{name:'Lorville',body:'Hurston',system:'Stanton'}},
    totals:{flightMs:92*60000,distanceM:4.2e10,topSpeed:1184,maxG:9.6,takeoffs:5,landings:5,jumps:7,kills:1,npcKills:9,shipKills:2,deaths:1,shipsLost:1,contractsDone:3,contractsFailed:0,earned:486500,spent:62000},
    route:[['Area18','ArcCorp'],['Baijini Point','ArcCorp'],['Everus Harbor','Hurston'],['Lorville','Hurston'],['HUR-L1','Hurston'],['Lorville','Hurston']].map(([name,body],i)=>({at:at(3+i*22),name,body,system:'Stanton'})),
    chapters:[{at:at(21),type:'contract',text:'Contract accepted: Clear the bunker'},{at:at(48),type:'shiplost',text:'Lost the Drake Cutlass Black (destroyed)'},{at:at(72),type:'shipkill',text:'Destroyed an Aegis Gladius'},{at:at(111),type:'kill',text:'Killed another pilot'},{at:at(129),type:'contract',text:'Contract complete: Clear the bunker'}],
    events:[],ledger:[],crew:[],crewFeed:[]};
}

// The summary as a timeline of scenes. Each has `at` (ms from the start) and `ms` (how long it stays).
const MOMENT_RANK={shipkill:5,kill:4,shiplost:4,death:3,contract:2,jump:1,board:0};
export function buildSummary(view,{sceneSeconds=FLIGHT_DEFAULTS.sceneSeconds}={}){
  if(!view?.sid||!view.totals)return null;
  const t=view.totals,n=view.now||{},start=Number(view.startedAt)||0,end=Number(view.seenAt)||Number(view.at)||start,scenes=[],step=sceneSeconds*1000;let at=0;
  const push=(scene,ms)=>{scenes.push({...scene,at,ms});at+=ms;};
  push({kind:'title',ship:clean(n.ship||n.lastShip,60),name:clean(view.name,40),sessionMs:Math.max(0,end-start)},TITLE_MS);
  if(t.flightMs>0||t.distanceM>0)push({kind:'air',flightMs:count(t.flightMs),distanceM:count(t.distanceM),topSpeed:count(t.topSpeed),maxG:Math.round((Number(t.maxG)||0)*10)/10,jumps:count(t.jumps),landings:count(t.landings)},step);
  const stops=[];for(const r of view.route||[]){const name=clean(r?.name,60);if(name&&stops.at(-1)?.name!==name)stops.push({name,body:clean(r.body,60)});}
  if(stops.length){const shown=stops.length>6?[stops[0],...stops.slice(-5)]:stops;push({kind:'journey',stops:shown,skipped:stops.length-shown.length,total:stops.length,jumps:count(t.jumps)},step);}
  const fights=count(t.kills)+count(t.npcKills)+count(t.shipKills)+count(t.deaths)+count(t.shipsLost);
  if(fights)push({kind:'combat',kills:count(t.kills),npcKills:count(t.npcKills),shipKills:count(t.shipKills),deaths:count(t.deaths),shipsLost:count(t.shipsLost)},step);
  if(t.earned>0||t.spent>0||t.contractsDone>0)push({kind:'ledger',earned:count(t.earned),spent:count(t.spent),net:count(t.earned)-count(t.spent),contractsDone:count(t.contractsDone),contractsFailed:count(t.contractsFailed)},step);
  // The four moments worth showing: the biggest kinds first, then back in the order they happened.
  const moments=(view.chapters||[]).filter(c=>c?.text&&MOMENT_RANK[c.type]>0&&!/^Contract accepted/i.test(c.text)).map((c,i)=>({c,i})).sort((a,b)=>MOMENT_RANK[b.c.type]-MOMENT_RANK[a.c.type]||b.i-a.i).slice(0,4).sort((a,b)=>a.i-b.i)
    .map(({c})=>({type:clean(c.type,12),time:clock(c.at-start),text:clean(c.text,110)}));
  if(moments.length)push({kind:'moments',moments},step);
  push({kind:'signoff'},SIGNOFF_MS);
  return {scenes,ms:at};
}

export class FlightDesk{
  constructor({dataDir,siteUrl=()=>'',now=Date.now,fetchImpl=fetch,log=()=>{}}={}){
    this.dataDir=dataDir;this.file=join(dataDir,'flight.json');this.siteUrl=siteUrl;this.now=now;this.fetchImpl=fetchImpl;this.log=log;
    this.settings={...FLIGHT_DEFAULTS};this.key='';this.flight=null;this.status={lastAt:0,lastOkAt:0,lastError:''};this.show=null;this.pending=null;
  }
  async load(){
    try{const raw=JSON.parse(await readFile(this.file,'utf8'));this.settings=normalizeFlightSettings(raw.settings||{});this.key=typeof raw.key==='string'?raw.key:'';}
    catch(e){if(e.code!=='ENOENT')this.log('settings not read: '+e.message);}
    return this;
  }
  async persist(){
    await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';
    await writeFile(tmp,JSON.stringify({schema:1,settings:this.settings,key:this.key},null,2));await rename(tmp,this.file);
  }
  // The website with the flight deck: VOYAGER_FLIGHT_SITE when set (a site of your own, or a local copy for testing),
  // else the web address saved under Public website, else voyagercommand.com.
  site(){
    const ok=s=>/^(https:\/\/[a-z0-9.-]+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)\/?$/i.test(s);let s=String(process.env.VOYAGER_FLIGHT_SITE||'');
    if(!ok(s)){s='';try{s=String(this.siteUrl()||'');}catch{}if(!/^https:/i.test(s)||!ok(s))s=FLIGHT_SITE;}
    return s.replace(/\/+$/,'');
  }
  // What pages may see: settings, status and the flight. Never the key itself.
  view(){return {settings:this.settings,defaults:FLIGHT_DEFAULTS,hasKey:Boolean(this.key),site:this.site(),status:{...this.status},flight:this.flight,show:this.overlay().show};}
  async configure(input={}){
    if(typeof input.key==='string'&&input.key.trim()){
      const k=input.key.trim();
      if(!/^[A-Za-z0-9_-]{16,200}$/.test(k))throw new Error('That does not look like a flight key. Paste the first key NEW-FLIGHT-KEY.bat printed, with nothing before or after it.');
      this.key=k;this.status={lastAt:0,lastOkAt:0,lastError:''};this.flight=null;
    }
    if(input.clearKey===true){this.key='';this.flight=null;this.status={lastAt:0,lastOkAt:0,lastError:''};}
    if(input.settings)this.settings=normalizeFlightSettings(input.settings,this.settings);
    await this.persist();return this.view();
  }
  // Reads the flight from the website's deck. At most one request every 1.5 seconds, and one at a time.
  async refresh(force=false){
    if(!this.key)return this.flight;
    const now=this.now();if(!force&&now-this.status.lastAt<MIN_GAP_MS)return this.flight;
    return this.pending??=this.read(now).finally(()=>{this.pending=null;});
  }
  async read(now){
    this.status.lastAt=now;const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),TIMEOUT_MS);
    try{
      const r=await this.fetchImpl(this.site()+'/api/flight',{headers:{authorization:'Bearer '+this.key,accept:'application/json','user-agent':'Voyager-Flight'},signal:ctl.signal});
      if(r.status===401)throw new Error('The website did not accept the flight key. Paste the same key that is in the GitHub secret VOYAGER_FLIGHT_KEY.');
      if(r.status===503)throw new Error('Flight is not switched on for the website yet. Add the GitHub secret VOYAGER_FLIGHT_KEY and run the Public website workflow.');
      if(r.status===404)throw new Error('The website has no flight deck. Run the Public website workflow so the site is on Voyager 3.4.0.');
      if(!r.ok)throw new Error('The website answered '+r.status+'.');
      const d=await r.json();if(d?.v!==1)throw new Error('The website sent something unexpected.');
      this.flight=d;this.status.lastOkAt=now;this.status.lastError='';
    }catch(e){this.status.lastError=e?.name==='AbortError'||/fetch failed|ENOTFOUND|ECONN|network/i.test(String(e?.message))?'The website could not be reached. Check the internet connection.':String(e?.message||e).slice(0,240);}
    finally{clearTimeout(timer);}
    return this.flight;
  }
  // Starts the summary. preview: a practice run (marked on screen); it uses the real flight when there is one.
  async play({preview=false}={}){
    await this.refresh(true);
    let flight=this.flight?.sid?this.flight:null;
    if(!flight){if(!preview)throw new Error(this.key?(this.status.lastError||'There is no flight to summarise yet. Fly with the recorder running first, or tick Practice to see a sample.'):'Paste the flight key first.');flight=sampleFlight(this.now());}
    const summary=buildSummary(flight,this.settings);if(!summary)throw new Error('There is no flight to summarise yet.');
    const now=this.now();this.show={id:randomUUID().slice(0,8),preview:preview===true,sample:flight.sample===true,startedAt:now+600,endsAt:now+600+summary.ms,scenes:summary.scenes};
    return this.view();
  }
  stop(){this.show=null;return this.view();}
  tick(){if(this.show&&this.now()>=this.show.endsAt+GAP_MS)this.show=null;}
  overlay(){const now=this.now(),s=this.show;return {serverAt:now,show:s&&now<s.endsAt+GAP_MS?s:null};}
}
