// Voyager Flight: reads Star Citizen's Game.log, the file the game writes by itself.
// Only reads. Nothing here touches the game, its memory or its files.
//
// The log is the source for what the telemetry stream does not carry: who the player is, where they are, kills,
// contracts and ship losses. Line formats change between patches, so every pattern is optional: a line that no longer
// matches is ignored, never an error. Formats here cover 4.0 to 4.10 (both the old and the 4.9+ death lines).
import {open,stat} from 'node:fs/promises';

const TS=/^<(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)>\s?/;
const PATTERNS=[
  ['handle',/<Legacy login response>.*?Handle\[([^\]]+)\]/,m=>({handle:m[1]})],
  ['handle',/<AccountLoginCharacterStatus_Character>.*? name ([\w-]+) - state STATE_CURRENT/,m=>({handle:m[1]})],
  ['place',/<RequestLocationInventory> Player\[([^\]]+)\] requested inventory for Location\[([^\]]+)\]/,m=>({player:m[1],code:m[2]})],
  ['notification',/Added notification "(.*?)(?::\s*)?" \[\d+\]/,m=>({text:m[1].trim()})],
  ['destination',/Player has selected point (\S+) as their destination/,m=>({code:m[1]})],
  ['death',/<Actor Death> CActor::Kill: '([^']+)' \[\d+\] in zone '([^']*)' killed by '([^']+)' \[\d+\] using '([^']*)' \[Class ([^\]]*)\] with damage type '([^']*)'/,
    m=>({victim:m[1],zone:m[2],killer:m[3],weapon:m[5]&&m[5]!=='unknown'?m[5]:m[4],damage:m[6]})],
  ['dead',/<\[ActorState\] Dead>.*?Actor '([^']+)' \[\d+\](.*)/,m=>({actor:m[1],fromZone:/ejected from zone '([^']+)'/.exec(m[2])?.[1]||''})],
  ['vehicle',/<Vehicle Destruction> CVehicle::OnAdvanceDestroyLevel: Vehicle '([^']+)' \[\d+\] in zone '([^']*)'.*?driven by '([^']*)' \[\d+\] advanced from destroy level (\d+) to (\d+) caused by '([^']*)' \[[\d_]+\] with '([^']*)'/,
    m=>({vehicle:m[1],zone:m[2],driver:m[3],from:Number(m[4]),to:Number(m[5]),causer:m[6],cause:m[7]})],
  ['vehicle',/<Vehicle Destroyed> Vehicle '([^']+)' \[\d+\] class '([^']+)'.*?destroyed: reason \[(\w+)\] level \[(\d+)\] -> \[(\d+)\].*?killer '([^']*)' \[\d+\]/,
    m=>({vehicle:m[2],zone:'',driver:'',from:Number(m[4]),to:Number(m[5]),causer:m[6],cause:m[3]})],
  ['collision',/<FatalCollision> Fatal Collision occured for vehicle (\S+) \[Part: [^,]+,.*?Zone: ([^,\]]+), PlayerPilot: (\d+)\]/,m=>({vehicle:m[1],zone:m[2],pilot:m[3]==='1'})],
  ['quit',/<SystemQuit> CSystem::Quit invoked|<CDisciplineServiceExternal::EndSession> Ending session/,()=>({})]
];
const NOTICES=[
  ['contract',/^Contract (Accepted|Complete|Failed):\s*(.+?)\s*$/,m=>({outcome:m[1].toLowerCase(),title:m[2]})],
  ['jurisdiction',/^(?:Entered (.+?) Jurisdiction|Journal Entry Added: Jurisdiction: (.+?))\s*$/,m=>({name:m[1]||m[2]})]
];

// The time at the start of a log line in milliseconds, or 0.
export const lineTime=line=>{const m=TS.exec(String(line??''));return m?Date.parse(m[1])||0:0;};

// One log line -> {type, at, …} or null. `at` is the line's own time in milliseconds, or null when it has none.
export function parseLine(line){
  const text=String(line??'');if(text.length<12||text.length>4000)return null;
  const ts=TS.exec(text),at=ts?Date.parse(ts[1]):NaN,body=ts?text.slice(ts[0].length):text;
  for(const [type,rx,make] of PATTERNS){
    const m=rx.exec(body);if(!m)continue;
    const event={type,at:Number.isFinite(at)?at:null,...make(m)};
    if(type!=='notification')return event;
    for(const [kind,nrx,nmake] of NOTICES){const n=nrx.exec(event.text);if(n)return {type:kind,at:event.at,...nmake(n)};}
    return null; // other on-screen notifications are of no use here
  }
  return null;
}

// Where the game usually keeps its log. The player can set the exact path in flight-config.json.
export function defaultLogPaths(env=process.env){
  const out=[],roots=['Roberts Space Industries\\StarCitizen','Games\\StarCitizen','StarCitizen'];
  for(const drive of ['C','D','E','F','G'])for(const base of [drive+':\\Program Files\\',drive+':\\'])for(const r of roots)for(const channel of ['LIVE','HOTFIX','PTU'])out.push(base+r+'\\'+channel+'\\Game.log');
  if(env.VOYAGER_GAME_LOG)out.unshift(env.VOYAGER_GAME_LOG);
  return out;
}

// Follows a file as the game appends to it. The log is replaced on every game start, so a file that got shorter is read
// again from the top (onReset is called first). onLine(line, replay): replay is true for lines that were already there
// when the tail started or restarted.
export function tailFile(path,onLine,{intervalMs=500,onStatus=()=>{},onReset=()=>{},maxChunk=4*1024*1024}={}){
  let offset=0,partial='',first=true,running=null,closed=false,status='';
  const say=s=>{if(s!==status){status=s;onStatus(s);}};
  // One read at a time: a call made while one is running gets that one's result.
  const poll=()=>running??=read().finally(()=>{running=null;});
  async function read(){
    if(closed)return;
    try{
      const info=await stat(path);
      if(info.size<offset){offset=0;partial='';first=true;onReset();} // a new game start
      while(info.size>offset&&!closed){
        const fh=await open(path,'r');
        try{
          const len=Math.min(maxChunk,info.size-offset),buf=Buffer.alloc(len),{bytesRead}=await fh.read(buf,0,len,offset);
          if(!bytesRead)break;
          offset+=bytesRead;const lines=(partial+buf.toString('latin1',0,bytesRead)).split(/\r?\n/);partial=lines.pop()??'';
          for(const line of lines)if(line)onLine(line,first);
        }finally{await fh.close();}
      }
      first=false;say('reading');
    }catch(e){say(e?.code==='ENOENT'?'missing':'error: '+(e?.message||e));}
  }
  const timer=setInterval(poll,intervalMs);timer.unref?.();void poll();
  return {close(){closed=true;clearInterval(timer);},poll};
}
