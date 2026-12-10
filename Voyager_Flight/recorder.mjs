#!/usr/bin/env node
// Voyager Flight recorder: runs on the PC that runs Star Citizen and sends the flight to your Voyager website's private
// flight deck, where only your own Voyager app can read it (Voyager Control > Flight).
//
//   node recorder.mjs            record and send (START-FLIGHT-RECORDER.bat does this)
//   node recorder.mjs --check    show what it can read for 20 seconds; sends nothing
//   node recorder.mjs --demo     send a two-minute made-up flight, to see Flight in Voyager Control work without the game
//   node recorder.mjs --new-key  print two new random keys (one for you, one for your org pilots); changes nothing
//
// It reads two things, and only reads:
//   · Game.log, the file the game writes by itself (who you are, where you are, kills, contracts);
//   · the game's own local telemetry stream on 127.0.0.1:2942, when you have turned it on (speed, fuel, G, landings).
// It never touches the game, its memory or its files, and has no input automation. Settings: flight-config.json.
import {readFile,writeFile,access,open} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {FlightSession,sessionId} from './session.mjs';
import {parseLine,lineTime,tailFile,defaultLogPaths} from './game-log.mjs';
import {openTelemetry,TELEMETRY_PORT} from './telemetry-client.mjs';
import {openUplink,sourceUrl} from './uplink.mjs';

const here=dirname(fileURLToPath(import.meta.url));
export const CONFIG_FILE='flight-config.json',SESSION_FILE='flight-session.json';
export const EXAMPLE_CONFIG={site:'https://voyagercommand.com',key:'',role:'streamer',name:'',gameLog:'',telemetry:{host:'127.0.0.1',port:TELEMETRY_PORT},share:{earnings:true,names:false,vitals:true}};

export const newKey=()=>randomBytes(32).toString('base64url');

export function readConfig(raw){
  const c=raw&&typeof raw==='object'?raw:{},problems=[];
  const cfg={site:String(c.site||EXAMPLE_CONFIG.site).trim(),key:String(c.key||'').trim(),role:c.role==='crew'?'crew':'streamer',name:String(c.name||'').trim().slice(0,40),gameLog:String(c.gameLog||'').trim(),
    telemetry:{host:'127.0.0.1',port:Number(c.telemetry?.port)||TELEMETRY_PORT},
    share:{earnings:c.share?.earnings!==false,names:c.share?.names===true,vitals:c.share?.vitals!==false}};
  try{sourceUrl(cfg.site);}catch(e){problems.push('"site": '+e.message);}
  if(cfg.key.length<16)problems.push('"key": paste the flight key from your site owner (at least 16 characters).');
  if(cfg.role==='crew'&&!cfg.name)problems.push('"name": org pilots need the name to show on the org board.');
  // The game only serves telemetry to this computer, and this recorder will not ask any other.
  if(c.telemetry?.host&&!/^(127\.0\.0\.1|localhost)$/.test(String(c.telemetry.host)))problems.push('"telemetry.host": only 127.0.0.1 is read.');
  return {cfg,problems};
}
async function exists(p){try{await access(p);return true;}catch{return false;}}
export async function findGameLog(cfg,env=process.env){
  if(cfg.gameLog)return (await exists(cfg.gameLog))?cfg.gameLog:null;
  for(const p of defaultLogPaths(env))if(await exists(p))return p;
  return null;
}
// The time on the log's first line: it names the session, so a restarted recorder carries on with the same one.
export async function firstLogTime(path){
  try{const fh=await open(path,'r');try{const buf=Buffer.alloc(4096),{bytesRead}=await fh.read(buf,0,4096,0);
    for(const line of buf.toString('latin1',0,bytesRead).split(/\r?\n/)){const m=/^<(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)>/.exec(line);if(m)return Date.parse(m[1]);}}finally{await fh.close();}}catch{}
  return 0;
}

// A made-up flight for --demo: frames and log events on a timeline (seconds from the start).
export function demoScript(){
  const steps=[],ship={name:'DRAK_Cutlass_Black_1',class_name:'DRAK_Cutlass_Black',type:'SPACESHIP'};
  const frame=(speed,landed,extra={})=>({vehicle:{state:{...ship,flight:{state:{is_landed:landed},instruments:{speed,hydrogen_fuel:.82,quantum_fuel:.64,g_meter:{current:extra.g||1,max:11},altitude:extra.alt??1200,heading:extra.heading??140,boost:{engaged:!!extra.boost}}}}},
    actor:{vitals:{health:{current:100,max:100}},state:{locomotion:'SEATED',crew_role:'PILOT',uec_balance:extra.balance||500000}},...(extra.events?{events:{events:extra.events.map(type=>({type}))}}:{})});
  steps.push([0,'log',{type:'place',player:'demo',code:'stanton3_area18'}],[1,'log',{type:'jurisdiction',name:'ArcCorp'}],[2,'frame',frame(0,true)],[6,'log',{type:'contract',outcome:'accepted',title:'Demo delivery to Lorville'}]);
  for(let t=8;t<=20;t++)steps.push([t,'frame',frame(Math.min(900,(t-8)*90),false,{g:2.4,alt:1200+(t-8)*900,boost:t<12})]);
  steps.push([21,'log',{type:'destination',code:'stanton1_lorville'}]);
  for(let t=22;t<=52;t++)steps.push([t,'frame',frame(t<50?2.4e7:900,false,{alt:0,heading:210})]);
  for(let t=53;t<=70;t++)steps.push([t,'frame',frame(Math.max(60,900-(t-53)*50),false,{g:3.1,alt:Math.max(40,9000-(t-53)*520),heading:215})]);
  steps.push([66,'log',{type:'jurisdiction',name:'Hurston Dynamics'}],[71,'log',{type:'place',player:'demo',code:'stanton1_lorville'}],[72,'frame',frame(0,true,{alt:0})],[80,'log',{type:'contract',outcome:'complete',title:'Demo delivery to Lorville'}],[82,'frame',frame(0,true,{alt:0,balance:548500})],[90,'frame',frame(0,true,{alt:0,balance:548500})],[100,'log',{type:'quit'}]);
  return steps;
}

async function main(argv){
  if(argv.includes('--new-key')){console.log('Your own key (GitHub secret VOYAGER_FLIGHT_KEY, and "key" in your flight-config.json):\n  '+newKey()+'\n\nOrg pilots\' key (GitHub secret VOYAGER_FLIGHT_CREW_KEY, and "key" in each pilot\'s flight-config.json):\n  '+newKey()+'\n\nKeep them private. Nothing was changed; see FLIGHT_SETUP.html for where they go.');return 0;}
  const check=argv.includes('--check'),demo=argv.includes('--demo'),say=(...a)=>console.log(new Date().toLocaleTimeString(),'|',...a);
  const configPath=join(here,CONFIG_FILE),sessionPath=join(here,SESSION_FILE);
  let raw=null;try{raw=JSON.parse(await readFile(configPath,'utf8'));}catch(e){
    if(e?.code==='ENOENT'){await writeFile(configPath,JSON.stringify(EXAMPLE_CONFIG,null,2)+'\n');console.log('Created '+CONFIG_FILE+'. Open it in Notepad, paste your flight key between the quotes after "key", save, and start this again.\nSetup guide: FLIGHT_SETUP.html');return 1;}
    console.log(CONFIG_FILE+' could not be read ('+e.message+'). Fix it or delete it to get a fresh one.');return 1;
  }
  const {cfg,problems}=readConfig(raw);
  if(problems.length&&!check){console.log('Fix these in '+CONFIG_FILE+':\n  - '+problems.join('\n  - '));return 1;}

  const logPath=demo?null:await findGameLog(cfg);
  if(!demo)say(logPath?'Game.log: '+logPath:'Game.log not found. Put its full path in "gameLog" in '+CONFIG_FILE+' (for example C:\\\\Program Files\\\\Roberts Space Industries\\\\StarCitizen\\\\LIVE\\\\Game.log).');
  let saved=null;
  if(logPath&&!check){const first=await firstLogTime(logPath);try{const s=JSON.parse(await readFile(sessionPath,'utf8'));if(first&&s?.id===sessionId(first))saved=s;}catch{}}
  let session=new FlightSession({share:cfg.share,saved});
  if(saved)say('Carrying on with the session already in progress.');
  let dataAt=0,frames=0,lines=0,telemetry='waiting',needStart=!saved;

  const stop=[];
  if(logPath){
    const tail=tailFile(logPath,(line,replay)=>{
      // A session is one run of the game, and it starts at the first line of that run's log.
      if(needStart){const t=lineTime(line);if(t){session.begin(t);needStart=false;}}
      if(!replay)dataAt=Date.now();
      const ev=parseLine(line);if(!ev)return;
      lines++;session.log(ev);
    },{onStatus:s=>{if(s!=='reading')say('Game.log: '+s);},
      // The game starts a new Game.log on every launch: a new session begins.
      onReset:()=>{session=new FlightSession({share:cfg.share});needStart=true;say('New game session.');}});
    stop.push(()=>tail.close());
  }
  if(!demo){
    const tlm=openTelemetry({host:cfg.telemetry.host,port:cfg.telemetry.port,onFrame:(f,at)=>{frames++;dataAt=at;session.frame(f,at);},
      onStatus:s=>{telemetry=s;say('Telemetry: '+(s==='connected'?'connected (speed, fuel, G and landings are live)':s==='waiting'?'not available yet. Start the game, and turn telemetry on as FLIGHT_SETUP.html shows. Kills and places still work without it.':s));}});
    stop.push(()=>tlm.close());
  }

  if(check){
    say('Check mode: reading for 20 seconds, sending nothing.');
    await new Promise(r=>setTimeout(r,20000));for(const s of stop)s();
    const st=session.state(Date.now());
    console.log('\nWhat was read\n  Game.log lines understood: '+lines+'\n  Telemetry frames: '+frames+' ('+telemetry+')\n  Pilot: '+(session.handle||'(not seen yet)')+'\n  Where: '+(st.now.where?.name||'(not seen yet)')+'\n  Ship: '+(st.now.ship||st.now.lastShip||'(none)')+'\n  Speed: '+st.now.speed+' m/s\n  Events so far: '+session.events.length);
    if(problems.length)console.log('\nBefore it can send, fix these in '+CONFIG_FILE+':\n  - '+problems.join('\n  - '));
    return 0;
  }

  const uplink=openUplink({site:cfg.site,key:cfg.key,role:cfg.role,name:cfg.name||'',
    onStatus:s=>{say('Website: '+(s==='replaced'?'another recorder with the same key took over; this one has stopped sending.':s));},
    onReady:()=>{for(const e of session.events)session.dirty.add(e.id);lastSent='';hello=true;}});
  stop.push(()=>uplink.close());
  let lastSent='',lastSentAt=0,savedAt=0,sentEnded=false,hello=false;
  if(demo){
    say('Demo flight: about two minutes. Open Voyager Control > Flight on your streaming PC to watch it.');
    const start=Date.now();session.handle='demo';session.begin(start);
    for(const [t,kind,data] of demoScript()){const timer=setTimeout(()=>{const at=start+t*1000;dataAt=Date.now();if(kind==='frame')session.frame(data,at);else session.log({...data,at});},t*1000);stop.push(()=>clearTimeout(timer));}
    setTimeout(()=>{say('Demo finished.');shutdown();},112000);
  }
  const tick=setInterval(async()=>{
    const now=Date.now(),alive=now-dataAt<(frames?15000:60000);
    if(uplink.ready&&session.startedAt){
      const st={...session.state(alive?now:session.lastAt),idle:!alive},body=JSON.stringify({...st,at:0});
      // Send when something changed, and at least every 5 seconds while the game is running, so the site knows it is live.
      // Once after every (re)connect too, game running or not, so the site has the session before its events arrive;
      // "idle" tells it the game is not running, so a finished session is never shown as live.
      if(alive&&(body!==lastSent||now-lastSentAt>=5000)||st.ended&&!sentEnded||hello){
        if(uplink.sendState(st)){lastSent=body;lastSentAt=now;sentEnded=st.ended;hello=false;}
      }
      if(session.dirty.size&&lastSentAt)uplink.sendEvents(st.sid,session.drainEvents());
    }
    if(!demo&&logPath&&now-savedAt>15000&&session.startedAt){savedAt=now;try{await writeFile(sessionPath,JSON.stringify(session.save()));}catch{}}
  },1000);
  stop.push(()=>clearInterval(tick));
  let down=false;
  function shutdown(){if(down)return;down=true;for(const s of stop)s();setTimeout(()=>process.exit(0),300);}
  process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
  say('Recording. Leave this window open while you play; close it to stop.');
  return null; // keeps running
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main(process.argv.slice(2)).then(code=>{if(code!==null)process.exitCode=code;}).catch(e=>{console.error('Voyager Flight stopped: '+(e?.message||e));process.exitCode=1;});
}
