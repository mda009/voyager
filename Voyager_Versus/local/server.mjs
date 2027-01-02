import http from 'node:http';
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir,rename,access,readdir,cp,stat,unlink} from 'node:fs/promises';
import {homedir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {dirname,resolve,extname,sep,join} from 'node:path';
import {randomBytes,timingSafeEqual,randomUUID} from 'node:crypto';
import {Arena,REWARDS} from '../dist/engine.mjs';
import {StreamerBot} from './streamerbot.mjs';
import {EconomyStore,RewardDispatcher} from './rewards.mjs';
import {AvailabilityAnnouncer} from './availability.mjs';
import {MatchChat} from './match-chat.mjs';
import {StreamEntries} from './stream-entries.mjs';
import {PilotLeaderboard} from './pilot-leaderboard.mjs';
import {LiveOverlay} from './live-overlay.mjs';
import {PublicSite} from './public-site.mjs';
import {readConnection,updateConnection,savedConnection} from './connection-config.mjs';
import {Community} from './community.mjs';
import {BossFight} from './boss.mjs';
import {Medals,MEDAL_ICONS,honourId,medalById} from './medals.mjs';
import {Actions,INSTALL,csVersion} from './actions.mjs';
import {Cards,INSIGNIA as RANK_INSIGNIA} from './cards.mjs';
import {FleetCamera} from './fleet-camera.mjs';
import {Moments} from './moments.mjs';
import {Engage} from './engage.mjs';
import {Stage} from './stage.mjs';
import {Sources} from './sources.mjs';
import {Rotation} from './rotation.mjs';
import {Payer} from './payer.mjs';
import {MvpCorrection} from './mvp-correction.mjs';
import {TierCredit,tierPrice} from './tier-credit.mjs';
import {ledgerFolder as tierLedgerFolder,readMovements as readLedgerMovements} from './points-audit.mjs';
import {scanTierSubs,TIER_REASON} from './tier-sub-correction.mjs';
import {LostCredit} from './lost-credit.mjs';
import {BackPay} from './back-pay.mjs';
import {Finance} from './finance.mjs';
import {PointsAudit} from './points-audit.mjs';
import {StreamAwards} from './awards.mjs';
import {Wrapped} from './wrapped.mjs';
import {FlightDesk} from './flight.mjs';
import {LiveFeed} from './live-feed.mjs';
import {YoutubeSubs} from './youtube-subs.mjs';
import {Intel} from './intel.mjs';
import {Requests} from './requests.mjs';
import {GameCalls} from './game-calls.mjs';
import {Doorframe} from './doorframe.mjs';
import {ProspectRun} from './prospect.mjs';
import {BountyHunt} from './bounty.mjs';
import {SlipstreamRace} from './race.mjs';
import {Battleship} from './battleship.mjs';
import {Raffle} from './raffle.mjs';
import {Subathon} from './subathon.mjs';
import {pledgeStore} from './pledge-store.mjs';
import {FleetLook} from './fleet-look.mjs';
import {SctcLog} from './sctc-log.mjs';
import {SquadronWar} from './squadron-war.mjs';
import {TicketGranter} from './tickets.mjs';
let VERSION='unknown';try{VERSION=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;}catch{}
const major=Number(process.versions.node.split('.')[0]);
if(major<22||typeof WebSocket==='undefined'){console.error('Voyager Versus requires Node.js 22.4 or newer. Install it from https://nodejs.org/');process.exit(1);}
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const controlRoot=resolve(root,'..');
let hasControl=false;try{await access(resolve(controlRoot,'Voyager_Command_Center.html'));hasControl=true;}catch{}
const dist=resolve(root,'dist');
// Live data (rankings, rewards, entries) lives outside the program folder so updates,
// re-extracting a release or sharing the folder never overwrite or leak it.
function defaultDataDir(env=process.env,platform=process.platform,home=homedir()){
  if(platform==='win32')return join(env.APPDATA||join(home,'AppData','Roaming'),'Voyager','data');
  if(platform==='darwin')return join(home,'Library','Application Support','Voyager','data');
  return join(env.XDG_DATA_HOME||join(home,'.local','share'),'voyager','data');
}
const legacyDataDir=resolve(root,'local/data');
// The desktop app keeps the files you edit (config.js etc.) beside your data instead of in the read-only program folder.
const userFilesDir=process.env.VOYAGER_USER_FILES?resolve(process.env.VOYAGER_USER_FILES):null;
const userFiles=new Set(['config.js','stream-command-settings.js']);
const dataDir=resolve(process.env.VOYAGER_DATA_DIR||defaultDataDir());
async function hasJson(dir){try{return (await readdir(dir)).some(name=>name.endsWith('.json'));}catch{return false;}}
// One-time import: only into an empty data folder, never overwriting, and the source is left untouched.
async function importLegacyData(){
  const source=process.env.VOYAGER_IMPORT_FROM?resolve(process.env.VOYAGER_IMPORT_FROM):process.env.VOYAGER_DATA_DIR?null:legacyDataDir;
  if(!source||source===dataDir||await hasJson(dataDir)||!await hasJson(source))return '';
  if(!(await stat(source)).isDirectory())return '';
  await cp(source,dataDir,{recursive:true,force:false,errorOnExist:false});
  try{await writeFile(join(source,'MOVED_TO_APPDATA.txt'),'Voyager copied this folder to:\r\n'+dataDir+'\r\n\r\nVoyager now reads and saves live data there. This folder is kept only as a backup and can be deleted once you have checked your rankings and rewards.\r\n');}catch{}
  return source;
}
const port=Number(process.env.VOYAGER_PORT||8740);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid VOYAGER_PORT.');
await mkdir(dataDir,{recursive:true});
const importedFrom=await importLegacyData();
if(importedFrom)console.log('Copied existing Voyager data from '+importedFrom+' to '+dataDir);
const liveOverlay=await new LiveOverlay(dataDir).load();
// Public website feed (needs the Voyager Control bundle for the shared allow-list model).
let publicSite=null,community=null;
if(hasControl){try{community=await new Community({dataDir}).load();}catch(e){console.warn('Missions and seasons unavailable: '+e.message);}}
if(hasControl){try{publicSite=await new PublicSite({dataDir,model:await import(pathToFileURL(resolve(controlRoot,'public-feed-model.mjs')).href)}).load();}catch(e){console.warn('Public website feed unavailable: '+e.message);}}
let saved=[],savedRankings=null;try{saved=JSON.parse(await readFile(resolve(dataDir,'rankings.json'),'utf8'));if(!Array.isArray(saved))throw Error("Invalid rankings format");savedRankings=structuredClone(saved);}catch(e){saved=[];savedRankings=null;if(e.code!=='ENOENT')console.warn('Rankings could not be loaded. Existing file will be retained as rankings-backup.json.');try{await rename(resolve(dataDir,'rankings.json'),resolve(dataDir,'rankings-backup.json'));}catch{}}
const clients=new Set(),adminToken=randomBytes(32).toString('hex');let saving=Promise.resolve(),storageMessage='';
const economy=new EconomyStore(dataDir);
const entries=new StreamEntries(dataDir);
const game=new Arena({entryGate:(pilot,role)=>entries.claim(pilot,role),stats:saved,cooldownUntil:economy.data.cooldownUntil,onCooldown:until=>economy.cooldown(until),onRewards:rewards=>economy.enqueue(rewards),onSave:stats=>{const copy=structuredClone(stats);saving=saving.then(async()=>{try{await writeFile(resolve(dataDir,'rankings.tmp'),JSON.stringify(copy,null,2));await rename(resolve(dataDir,'rankings.tmp'),resolve(dataDir,'rankings.json'));savedRankings=copy;pilots.changed();}catch{if(!storageMessage){storageMessage='Rankings could not be saved. Check the game folder is writable.';game.note(storageMessage,'system');}}});}});
let wasConnected=false;
// Voyager Dreadnought (2.17): chat co-op boss fight. Chat lines go out through the "Voyager - Dreadnought" action.
let bossActionId=null,bossActionAt=0;
async function bossSay(text){
  try{
    if(!bossActionId||Date.now()-bossActionAt>300000){const r=await bot.request('GetActions');const a=(r.actions||[]).filter(x=>x.name==='Voyager - Dreadnought'&&x.enabled!==false);bossActionId=a.length===1?a[0].id:null;bossActionAt=Date.now();}
    if(bossActionId)await bot.request('DoAction',{action:{id:bossActionId},args:{bossSay:String(text).slice(0,450)}});
  }catch{}
}
// Voyager Medals (2.18): data comes from (and chat goes out through) the "Voyager - Medals" action.
const actionIds=new Map();let lastChatAt=0;
// Looks an action up by its exact name: found, missing, disabled or duplicate (a missing one is re-checked every 20 s).
async function findAction(name){
  let e=actionIds.get(name);
  if(!e||Date.now()-e.at>(e.id?300000:20000)){
    const r=await bot.request('GetActions'),all=(r.actions||[]).filter(x=>x.name===name),on=all.filter(x=>x.enabled!==false);
    e={id:on.length===1?on[0].id:null,state:on.length===1?'found':on.length>1?'duplicate':all.length?'disabled':'missing',at:Date.now()};actionIds.set(name,e);
  }
  return e;
}
async function actionStatus(name){if(!bot.status.connected)return {state:'offline'};try{const e=await findAction(name);return {state:e.state};}catch{return {state:'offline'};}}
// Never throws: when Streamer.bot is offline a chat reply is simply skipped (an unhandled rejection would stop the host).
async function runAction(name,args){return (await runActionResult(name,args)).ok;}
// 2.21.5: says why a chat reply did not go out, so pages can show it (Streamer.bot offline, action missing/disabled/duplicate, refused).
async function runActionResult(name,args){
  if(!bot.status.connected)return {ok:false,message:'Voyager is not connected to Streamer.bot'};
  try{
    const e=await findAction(name);
    if(!e.id)return {ok:false,message:e.state==='duplicate'?'more than one enabled action called "'+name+'" in Streamer.bot — keep one':e.state==='disabled'?'"'+name+'" is disabled in Streamer.bot':'"'+name+'" is not in Streamer.bot (Settings & Streamer.bot › install hub)'};
    const r=await bot.request('DoAction',{action:{id:e.id},args});
    return r?.status==='error'?{ok:false,message:'Streamer.bot refused: '+(r.error||'unknown error')}:{ok:true,message:'sent to Streamer.bot · "'+name+'"'};
  }catch(err){return {ok:false,message:err.message||'Streamer.bot did not answer'};}
}
const medals=await new Medals({dataDir,say:text=>{void runAction('Voyager - Medals',{medalSay:String(text).slice(0,450)}).catch(()=>{});}}).load();
let medalsAction={found:null,at:0};
// Membership cards (2.19): replies go out through the "Voyager - Membership Card" action.
const cards=await new Cards({dataDir,medals,community:()=>community,rankings:()=>savedRankings||[],say:text=>{void runAction('Voyager - Membership Card',{cardSay:String(text).slice(0,450)}).catch(()=>{});}}).load();
async function medalSync(){
  if(!bot.status.connected)return;
  try{medalsAction={found:await runAction('Voyager - Medals',{medalExport:'1',since:String(medals.exportSince()),requestId:'medals-'+Date.now()}),at:Date.now()};}catch{}
}
// !voyager straight from chat (any platform): ask the Membership Card action (tier groups and points), and fall back to
// Voyager's own Points Ledger data if it doesn't answer within 3 seconds.
function voyagerCommand(chat){
  void (async()=>{let sent=false;const started=Date.now(),key=chat.platform+':'+(chat.userId||'@'+chat.login);
    try{sent=await runAction('Voyager - Membership Card',{command:'!voyager',commandSource:chat.platform,userType:chat.platform,userId:chat.userId,userName:chat.login,user:chat.name,rawInput:chat.text.trim().replace(/^!voyager\b/i,'').trim()});}catch{}
    if(sent)await new Promise(r=>setTimeout(r,3000));
    if(!sent||!cards.requestedSince(key,started))try{cards.receive(cards.fromChat(chat));}catch(e){console.warn('Membership card: '+e.message);}})();
}
function medalTick(){try{if(community)medals.observeCommunity(community);medals.observePilots(savedRankings||[]);medals.evaluate();}catch(e){console.warn('Medals: '+e.message);}}
function rankTick(){try{cards.tickRanks();}catch(e){console.warn('Ranks: '+e.message);}}
let engage=null,war=null; // war (3.20.0): the squadron war scoreboard, created once chat engagement has loaded
// 2.28.0: tickets for the active ticketed giveaway, awarded by games (a Dreadnought victory) through the Ticket Giveaway action.
const ticketGranter=await new TicketGranter({dataDir,run:args=>runActionResult('Voyager - Ticket Giveaway',args),log:m=>console.log('[tickets] '+m)}).load();
const boss=await new BossFight({dataDir,say:text=>{void bossSay(text);},onResult:r=>{medals.observeBoss(r);try{engage?.observeBoss(r);}catch{}try{war?.dread(r);}catch{}try{gameCalls.played('dreadnought');}catch{}},onTickets:g=>{ticketGranter.grant(g);}}).load();
// 2.20.22 chat engagement: Comms Relay, !report, Bridge Quiz, Squadrons, arrival cards and the Captain's Log. Chat replies go out
// through the Voyager - Medals action (it posts on Twitch, YouTube and Kick).
engage=await new Engage({dataDir,say:(text,platform='')=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:['twitch','kick','youtube'].includes(platform)?platform:''}),boss:()=>boss,cards:()=>cards,community:()=>community,pilots:()=>savedRankings||[]}).load();
// 3.20.0 Squadron war: the wings face each other in every game. Membership stays with chat engagement; this keeps the scores.
war=await new SquadronWar({dataDir,members:()=>engage.state.squadrons.members,names:()=>engage.state.settings.squadrons.names,
  say:text=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:''}),
  onChampions:list=>{for(const c of list)try{medals.flag(c.key,{name:c.name,platform:c.platform},'sqchampion');}catch{}}}).load();
engage.onSquadChat=key=>{war.chat(key);};engage.onQuizAnswer=who=>{war.quizAnswer(who);};engage.warLine=()=>war.on?war.line():'';
let warBusy='';function warTick(){try{war.stream(engage.state.stream.id);war.missions(engage.missionCount());war.tick();const b=typeof gameBusy==='function'?gameBusy():'';if(b&&b!==warBusy)war.called(b);warBusy=b;}catch(e){console.warn('Squadron war: '+e.message);}}
// Fleet alert state as last broadcast by the Streamer.bot action (2.20.55): the camera frame overlay reads it from here.
let fleetState=null;
// 2.20.75: when each OBS overlay page last asked for its data, so the Stream deck can say whether a source is loaded in OBS.
const sourceSeen={community:0,engage:0};
// Camera spotlight cues from the host (2.20.61), so the camera follows alerts even when the OBS overlay copy is old.
// Dreadnought stage (2.20.84): the screen takeover while the Dreadnought is called; the shrink/restore cue goes to the "Voyager - Dreadnought Stage" action.
// OBS sources (2.21.0): which overlay pages are loaded in OBS, for Screen & overlays and the status bar.
const sources=new Sources();
const stage=await new Stage({dataDir,version:VERSION,run:args=>actions.doAction('Voyager - Dreadnought Stage',args),log:m=>console.log('[stage] '+m)}).load();
// 2.21.10: timed OBS sources (show 30 s, hide 10 min, repeat) through the same Stage action (v1.4). First run seeds the SC Ref cycle asked for.
const rotation=await new Rotation({dataDir,run:args=>actions.doAction('Voyager - Dreadnought Stage',args),uuid:randomUUID}).load();
if(rotation.seeded&&!rotation.settings.items.length){rotation.configure({items:[{name:'SC Ref',showSeconds:30,hideSeconds:600,enabled:true}]});}
// What the stage decides from: the Dreadnought overlay and the Versus arena (phase, caller, players, result).
// 2.38.1: while the stage shows Prospect Run or Bounty Hunt, the game's own full-screen OBS source must show nothing, or it covers
// the stage (and the picture-in-picture corner) when it sits above it in the scene. The host decides, from the address of the page
// that is asking, so an OBS source still running an older cached copy of the overlay steps aside too.
const fromStage=req=>/[?&]stage=1(&|$)/.test(String(req.headers.referer||''));
const stageState=()=>[boss.overlay(),{phase:game.phase,matchId:game.matchId,caller:game.caller,players:game.players,result:game.result},(()=>{try{return {prospect:prospect.overlay().run,bounty:bounty.overlay().hunt,battleship:battleship.overlay().battle,race:race.overlay().race};}catch{return {};}})()]; // 2.38.0: Prospect Run and Bounty Hunt use the stage too
// 3.10.5 (asked for): the on-screen chat box leaves out commands for a game that is running, so real chat stays readable.
// The command still counts: this only decides what the chat box shows. A line is a game command when a running game took it
// (each game's chat() answers non-null only for its own words while it is on), or it is a Dreadnought or Versus word while
// that fight is on. Quiz answers are ordinary sentences and stay in the chat box.
const VERSUS_WORDS=new Set(['!versus','!leave','!ship','!fire','!missile','!shield','!dodge','!help']),BOSS_WORDS=new Set(['!join','!fire','!shoot']);
const fightCommand=(chat,twitch)=>{const word=String(chat?.text||'').trim().toLowerCase().split(/\s+/)[0];try{if(boss.active()&&BOSS_WORDS.has(word))return true;if(twitch&&game.phase!=='lobby'&&VERSUS_WORDS.has(word))return true;}catch{}return false;};
const fleetCamera=new FleetCamera({run:args=>actions.doAction('Voyager - Fleet Alerts',args),log:m=>console.log('[fleet] '+m)});
const bot=new StreamerBot({onOtherChat:chat=>{
  let gameLine=fightCommand(chat,false); // 3.10.5: set by any running game that takes this line; the stage hears it last
  try{medals.chatSeen(chat);}catch{}
  try{engage.chat(chat);}catch{}
  try{intel.chat(chat);}catch{}
  try{if(doorframe.chat(chat))gameLine=true;}catch{}
  try{if(prospect.chat(chat))gameLine=true;}catch{}
  try{if(bounty.chat(chat))gameLine=true;}catch{}
  let raced=null;try{raced=race.chat(chat);if(raced)gameLine=true;}catch{} // 3.7.0: !race lines up for a race that is forming; it only calls a new one when none is on
  try{if(battleship.chat(chat))gameLine=true;}catch{}
  try{if(raffle.chat(chat))gameLine=true;}catch{}
  try{subathon.chat(chat,engage.key(chat));}catch{}
  try{sctcLog.chat(chat);}catch{}
  try{stage.chat({...chat,game:gameLine});}catch{}
  if(!raced)try{gameCalls.chat(chat);}catch{}
  // Kick and YouTube (2.20.8): same direct commands as Twitch, except Voyager Versus (Twitch only).
  const word=chat.text.trim().toLowerCase().split(/\s+/)[0];
  if(word==='!voyager'){voyagerCommand(chat);return;}
  if(word==='!medals'){try{medals.command({kind:'medals',platform:chat.platform,userId:chat.userId,login:chat.login,name:chat.name});}catch{}return;}
  if(boss.active()&&(word==='!join'||word==='!fire'||word==='!shoot')){try{boss.receive({kind:word.slice(1),platform:chat.platform,userId:chat.userId,login:chat.login,name:chat.name,direct:true});}catch{}}
},onCards:ev=>{cards.receive(ev);},onFleet:ev=>{fleetState={at:Date.now(),serverAt:Number(ev.serverAt)||Date.now(),state:ev.state};cards.fromFleet(ev.state,ev.serverAt);fleetCamera.receive(ev);try{moments.fleet(ev);}catch{}},onGoals:packet=>{try{moments.goalsReading(packet);}catch{}},onStage:r=>{try{if(r.phase==='show'||r.phase==='hide'){rotation.result(r);console.log('[timed] OBS: '+(r.ok?'':'FAILED: ')+r.message);return;}const x=stage.result(r);console.log('[stage] OBS: '+(x.ok?'':'FAILED: ')+x.message);}catch{}},onPoints:p=>{try{if(payer?.resolve(p))return;if(p?.operation!=='snapshot'||p?.ok!==true||p.schema!==1||!Array.isArray(p.users))return;
  // Same shape the Public website page sends to /api/community/members — now the host keeps itself current (VIP ribbons, tiers, balances).
  const members=p.users.filter(u=>u&&u.key&&u.pointsFresh!==false).map(u=>({key:u.key,name:u.name||u.login||'',login:u.login||'',capturedIn:Number.isFinite(Number(u.capturedIn))?Number(u.capturedIn):null,opening:u.captureOpeningPoints!==null&&u.captureOpeningPoints!==undefined&&Number.isFinite(Number(u.captureOpeningPoints))?Number(u.captureOpeningPoints):null,points:Number.isFinite(Number(u.points))?Number(u.points):null,tier:typeof u.tier==='string'?u.tier:'',vip:Array.isArray(u.groups)&&u.groups.includes('vip'),emerald:Array.isArray(u.groups)&&u.groups.includes('emerald')}));
  if(members.length)community.receive(members);}catch{}},
onTickets:p=>{try{ticketGranter.resolve(p);}catch{}},
onStats:p=>{try{const m=p?.metrics?.twitch?.subscriptions;if(p?.ok!==false&&m&&m.value!==null&&m.value!==undefined)community?.twitchSubs({value:m.value,at:Number(p.serverAt)||Date.now()});}catch{}},onHypeTrain:h=>{try{const r=moments.hypeTrain(h);if(r)console.log('[surge] hype train level '+h.level+': crew surge started for '+r.minutes+' min');}catch{}},onWatchStreak:w=>{try{const r=medals.syncStreak(w);if(r)console.log('[streak] '+r.name+' shared a Twitch watch streak of '+r.streak+(r.before!==r.streak?' (Voyager had '+r.before+')':''));}catch{}},onMedals:ev=>{if(ev.type==='voyager.medals.data')medals.ingestExport(ev);else medals.command(ev);},onBoss:ev=>{
  if(ev.kind==='call'&&!['lobby','result'].includes(game.phase)){game.note('Finish the Versus battle before calling the Dreadnought.','system');return;}
  // 2.37.0: cheers and gifted subs during a Bounty Hunt fire scanner pulses and launch wingmen (the Dreadnought ignores them when it is not here).
  if((ev.kind==='bits'||ev.kind==='gift')&&race.active()&&!boss.active()){try{race.support(ev);}catch{}return;} // 3.7.0 Slipstream Race: cheers and gifted subs slow the leaders
  if((ev.kind==='bits'||ev.kind==='gift')&&bounty.active()&&!boss.active()){try{bounty.support(ev);}catch{}return;}
  if((ev.kind==='bits'||ev.kind==='gift')&&battleship.active()&&!boss.active()){try{battleship.support(ev);}catch{}return;} // 2.40.0: sonar pings and air strikes
  boss.receive(ev);
},onChat:chat=>{
  lastChatAt=Date.now();if(/^!/.test(String(chat.text||'')))try{moments.commandSeen();}catch{}
  let gameLine=fightCommand(chat,true); // 3.10.5
  try{medals.chatSeen({...chat,platform:chat.platform||'twitch'});}catch{}
  try{engage.chat({...chat,platform:chat.platform||'twitch'});}catch{}
  try{intel.chat({...chat,platform:chat.platform||'twitch'});}catch{}
  try{if(doorframe.chat({...chat,platform:chat.platform||'twitch'}))gameLine=true;}catch{}
  try{if(prospect.chat({...chat,platform:chat.platform||'twitch'}))gameLine=true;}catch{}
  try{if(bounty.chat({...chat,platform:chat.platform||'twitch'}))gameLine=true;}catch{}
  let raced=null;try{raced=race.chat({...chat,platform:chat.platform||'twitch'});if(raced)gameLine=true;}catch{}
  try{if(battleship.chat({...chat,platform:chat.platform||'twitch'}))gameLine=true;}catch{}
  try{if(raffle.chat({...chat,platform:chat.platform||'twitch'}))gameLine=true;}catch{}
  try{subathon.chat({...chat,platform:chat.platform||'twitch'},engage.key({...chat,platform:chat.platform||'twitch'}));}catch{}
  try{sctcLog.chat(chat);}catch{}
  try{stage.chat({...chat,platform:'twitch',game:gameLine});}catch{}
  if(!raced)try{gameCalls.chat({...chat,platform:chat.platform||'twitch'});}catch{}
  // Dreadnought (2.20.3): Twitch !join and !fire also work straight from chat, so a missing Streamer.bot command trigger
  // can't stop the fight. The action's copy of the same message is ignored (already boarded / !fire cooldown).
  const word=chat.text.trim().toLowerCase().split(/\s+/)[0];
  // Membership card (2.20.4): Twitch !voyager also asks the "Voyager - Membership Card" action directly (it reads the tier
  // groups and points); if that action can't be reached, Voyager builds the card from the Points Ledger data it has.
  if(word==='!voyager'){voyagerCommand({...chat,platform:'twitch'});return;}
  if(boss.active()&&(word==='!join'||word==='!fire'||word==='!shoot')){try{boss.receive({kind:word.slice(1),platform:'twitch',userId:chat.userId,login:chat.login,name:chat.name,direct:true});}catch{}return;}
  // 2.48.0: a Versus battle cannot be called over another game either.
  {const other=otherGameBusy();if(other&&['lobby','cooldown','result'].includes(game.phase)&&/^!versus\b/i.test(chat.text.trim())){const now=Date.now(),last=failures.get(chat.login)||0;if(now-last>4000){game.note(`${chat.name}: Voyager Versus is paused while ${other} is on.`,'system');failures.set(chat.login,now);}return;}}
  if(boss.busy()&&/^!versus\b/i.test(chat.text.trim())){const now=Date.now(),last=failures.get(chat.login)||0;if(now-last>4000){game.note(`${chat.name}: Voyager Versus is paused while the Dreadnought fight is on.`,'system');failures.set(chat.login,now);}return;}
  // 3.5.4 (asked for): Voyager Versus is outside the one-game-an-hour rule again. It keeps its own 45-minute recharge,
  // is not held by the other games' hour and does not start it (3.4.1 had tied the two together).
  let result;try{result=game.command(chat);}catch{game.paused=true;game.note('Cannot save battle cooldown or stream entries. Check host storage and restart.');return;}
  // Accepted match transitions are announced by MatchChat; weapon feedback stays on-screen.
  if(!result.ok&&!result.ignored&&result.message&&!result.message.startsWith('Wait a moment')){
    const now=Date.now(),last=failures.get(chat.login)||0;
    if(now-last>4000){game.note(`${chat.name}: ${result.message}`,'system');failures.set(chat.login,now);}
  }
},onStreamOnline:async stream=>{
  try{engage.newStream();}catch{}
  try{
    const response=await bot.request('GetBroadcaster');
    if(String(response.platforms?.twitch?.broadcastUserId||'')!==stream.channelId)return;
    if(entries.observe(stream)){economy.update(d=>d.availability=null);game.note('Twitch stream detected. Entry limits now track this stream: one initiator and one challenger per viewer.');}
  }catch(e){game.note('Could not confirm the new Twitch stream. Use Start new stream in Stream setup if this is a new broadcast.');}
},onStatus:status=>{
  if(wasConnected&&!status.connected&&['calling','battle','countdown'].includes(game.phase)&&(game.players.some(p=>!p.demo)||(game.caller&&!game.caller.demo))){
    game.paused=true;game.note('Chat connection lost. Arena paused; reconnect and press Resume.','system');
  }
  if(!status.connected){rewards.action=null;rewards.ready=false;rewards.nextCheck=0;}
  wasConnected=status.connected;
}});
const pilots=new PilotLeaderboard({bot,records:()=>savedRankings});
publicSite?.setVersus(()=>{const now=Date.now(),cooldown=Number(economy.data.cooldownUntil)||0;
  const status=cooldown>now?'cooldown':['calling','countdown','battle','result'].includes(game.phase)?'live':bot.status.connected?'ready':'offline';
  return {pilots:savedRankings||[],versus:{status,cooldownUntil:cooldown,winnerPoints:REWARDS.winner}};});
community?.setPilots(()=>savedRankings||[]);community?.setMedals(()=>medals);community?.setBoss(()=>boss.rewardBatches());community?.setEngage(()=>engage.rewardBatches());publicSite?.setCommunity(()=>community?.publicView()||null);
// 2.20.17: the public site as a stream companion. Only display names, tiers, ranks, medals and game results; never watch time, tickets or IDs.
publicSite?.setCompanion(()=>{
  const ev=engage.publicView(),d=boss.overlay(),rv=cards.ranksView(25),cat=medals.catalogue().map(m=>({...m,icon:MEDAL_ICONS[m.id]||''}));
  return {live:{onAir:Date.now()-lastChatAt<10*60000},squadrons:ev.squadrons?{...ev.squadrons,war:war?.on?war.share():null}:ev.squadrons,log:ev.log,
    dreadnought:{...d,history:boss.history.slice(0,6)},
    ranks:{ladder:rv.ranks,top:rv.members.slice(0,25),promotions:rv.promotions},
    medals:{catalogue:cat,honour:medals.leaderboard(10),recent:medals.state.recent.slice(0,12)},
    intel:intel.share(),requests:(()=>{const r=requests.share();if(r&&!prospect.settings.enabled)r.options=(r.options||[]).filter(o=>o.key!=='prospect');if(r&&!battleship.settings.enabled)r.options=(r.options||[]).filter(o=>o.key!=='battleship');return r;})(),calls:gameCalls.share(),awards:awards.share(12),raffle:raffle.share(),subathon:subathon.share(),prospect:prospect.share(),bounty:bounty.share(),race:race.share(),battleship:battleship.share(), // game off: viewers cannot ask for it either
    quiz:(()=>{const b=engage.quizBoard(10);return {all:b.all,stream:b.stream};})()};
});
publicSite?.setCrew(()=>cards.crewRows(2000));
const rewards=new RewardDispatcher({store:economy,bot,onCredit:r=>{game.note(`${r.name}: +${r.amount} Voyager points credited.`, 'reward');matchChat.credit(r);}});
const announcements=new AvailabilityAnnouncer({store:economy,bot,game,action:()=>rewards.ready?rewards.action:null});
const matchChat=new MatchChat({directory:dataDir,game,bot,action:()=>rewards.ready?rewards.action:null,protocol:()=>rewards.chatProtocol,reward:id=>economy.data.rewards.find(r=>r.id===id)});
// On-screen moments (2.20.64): ticker, surge, hints, next-celebration chip, promotion ceremony, Dreadnought HUD.
// 2.39.0: the leaderboard panel for Prospect Run and Bounty Hunt (the stage's top-left HUD slot, drawn like the Dreadnought's damage HUD):
// what the crew is working on, how far along it is, and who has done the most, with the MVP on top.
function gameHud(){
  const now=Date.now(),left=t=>{const s=Math.max(0,Math.ceil((t-now)/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
  const bs=battleship.game;if(bs&&battleship.settings.enabled){const n=bs.players.size,r=bs.result,total=bs.ships.reduce((a,x)=>a+x.len,0),hit=total-bs.ships.reduce((a,x)=>a+x.len-x.hits,0),sunk=bs.ships.filter(x=>x.hits>=x.len).length;
    return {kind:'battleship',tone:'blue',eyebrow:'BATTLESHIP · '+(bs.phase==='lobby'?'FLEET SIGHTED':bs.phase==='battle'?'LIVE':'RESULT'),
      title:bs.phase==='lobby'?'Battle starts in '+left(bs.phaseEndsAt):bs.phase==='battle'?sunk+' of '+bs.ships.length+' ships sunk · '+left(bs.phaseEndsAt)+' left':r?.outcome==='victory'?'Enemy fleet sunk':sunk+' of '+bs.ships.length+' ships sunk',
      pct:total?Math.floor(100*hit/total):0,unit:'HIT',count:n,leaders:n?battleship.leaders(8).filter(x=>x.shots>0).map(x=>({name:x.name,platform:x.platform,value:x.hits})):[],
      empty:bs.phase==='lobby'?n+' player'+(n===1?'':'s')+' signed on · type !fire':'No shots yet · type !fire B5',practice:bs.practice};}
  const rc=race.race;if(rc&&race.settings.enabled){const n=rc.racers.size,x=rc.result,L=race.leaders(8),lead=L[0];
    return {kind:'race',tone:'blue',eyebrow:'SLIPSTREAM RACE · '+(rc.phase==='lobby'?'GRID FORMING':rc.phase==='race'?'LIVE':'RESULT'),
      title:rc.phase==='lobby'?'Race starts in '+left(rc.phaseEndsAt):rc.phase==='race'?(lead?lead.name+' leads':'Racing')+' · '+left(now+(now-rc.phaseAt))+' on the clock':x?.winner?x.winner.name+' wins':'Nobody lined up',
      pct:lead?lead.pct:0,unit:'%',count:n,leaders:rc.phase==='lobby'?[]:L.map(m=>({name:m.name,platform:m.platform,value:m.pct})),
      empty:rc.phase==='lobby'?n+' racer'+(n===1?'':'s')+' on the grid · type !race':'Type !boost for a burst of speed',practice:rc.practice};}
  const h=bounty.hunt;if(h&&bounty.settings.enabled){const pct=Math.floor(Math.min(1,h.fix)*100),n=h.hunters.size,r=h.result;
    return {kind:'bounty',tone:'gold',eyebrow:'BOUNTY HUNT · '+(h.phase==='lobby'?'BOUNTY POSTED':h.phase==='hunt'?'LIVE':'RESULT'),
      title:h.phase==='lobby'?'Hunt starts in '+left(h.phaseEndsAt):h.phase==='hunt'?'Position fix '+pct+'% · '+left(h.phaseEndsAt)+' left':r?.outcome==='captured'?h.target.name+' captured':'The target jumped',
      pct:h.phase==='result'?(r?.fix??pct):pct,unit:'TRK',count:n,leaders:bounty.leaders(8).map(x=>({name:x.name,platform:x.platform,value:x.score})),
      empty:h.phase==='lobby'?n+' hunter'+(n===1?'':'s')+' signed on · type !track':'No tracks yet · type !track',practice:h.practice};}
  const p=prospect.run;if(p&&prospect.settings.enabled){const n=p.crew.size,r=p.result;let pct=0,title='';
    if(p.phase==='contract'){title='Mining starts in '+left(p.phaseEndsAt);}
    else if(p.phase==='mine'){pct=Math.round((p.cracked?1:p.crack)*100);title=(p.cracked?'Rock cracked':'Rock broken '+pct+'%')+' · '+left(p.phaseEndsAt)+' left';}
    else if(p.phase==='haul'){pct=p.pirate?Math.round(100*(1-p.pirate.hp/p.pirate.max)):0;title=(p.killedAt?'Pirate destroyed':p.pirate?'Pirate hull '+p.pirate.hp+' / '+p.pirate.max:'Jump drive spooling')+' · '+left(p.phaseEndsAt)+' left';}
    else if(p.phase==='sell'){pct=Math.round(100*Math.min(1,p.votes.size/Math.max(1,p.need)));title=(p.soldAt?'Sold at ×'+(p.price||1).toFixed(2):p.votes.size+' of '+p.need+' votes to sell')+' · '+left(p.phaseEndsAt)+' left';}
    else{pct=100;title=r?r.title+(r.grade==='fail'?'':' · haul score '+r.score):'Run over';}
    return {kind:'prospect',tone:'blue',eyebrow:'PROSPECT RUN · '+({contract:'CONTRACT',mine:'PHASE 1 · MINE',haul:'PHASE 2 · HAUL',sell:'PHASE 3 · SELL',result:'RESULT'})[p.phase],title,pct,unit:'CMD',count:n,
      leaders:prospect.leaders(8).map(x=>({name:x.name,platform:x.platform,value:x.acts})),empty:p.phase==='contract'?n+' crew aboard · type !mine, !fire or !sell':'No commands counted yet',practice:p.practice};}
  return null;
}
const moments=await new Moments({dataDir,game:()=>gameHud(),boss:()=>boss.overlay(),medals:()=>medals.state.recent,promotions:()=>cards.state.promotions,medalToasts:()=>medals.state.toasts,medalIcon:id=>MEDAL_ICONS[id]||''}).load();
game.onEvent=event=>{matchChat.capture(event);try{moments.versus(event);}catch{}try{war?.versus(event);}catch{}};
if(community)community.extraPayables=()=>[...moments.bonusPayables(),...stage.bonusPayables()];
// 2.21.12: points owed are paid by the host itself through the Points Ledger as soon as they are owed (Missions › Points owed can switch it off).
// 2.21.15 SC Intel: Star Citizen news, ships in the store, deals and events — panel + !news !sales !deals !events.
const intel=await new Intel({dataDir,say:(text,platform='')=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:['twitch','kick','youtube'].includes(platform)?platform:''}),log:m=>console.log('[sc-intel] '+m)}).load();
// 2.27.0 Doorframe: the game only the streamer can start (Voyager Control › Doorframe). Chat votes with !duck !hop !squeeze.
const doorframe=await new Doorframe({dataDir,key:chat=>engage.key(chat),stream:()=>engage?.state?.stream?.id||0,
  reward:(id,title,points,label,who)=>{try{engage.addReward(id,title,points,label,who);engage.persist(true);}catch{}},
  say:text=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:''})}).load();
// 2.33.0 Prospect Run: mine, haul, sell — the crew game only the streamer can start. Pays giveaway tickets; feeds Voyager Medals.
// 2.46.0: the MVP of a won game also earns Voyager points. They are listed under Missions › Points owed (and paid by auto-pay) like muster points.
function gameMvp(title,slug,r){try{gameCalls.played(slug);}catch{}try{const m=(r?.crewList||[]).find(x=>x.mvp);if(!m||!(r.mvpPoints>0)||r.practice)return;engage.addReward(slug+'-mvp-'+r.id,title+' MVP',r.mvpPoints,'Game MVP',{key:m.key,name:m.name,platform:m.platform});engage.persist(true);}catch{}}
const prospect=await new ProspectRun({dataDir,key:chat=>engage.key(chat),onTickets:g=>{ticketGranter.grant(g);},onResult:r=>{try{medals.observeProspect(r);}catch{}try{war?.prospect(r);}catch{}gameMvp('Prospect Run','prospect',r);},
  say:text=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:''})}).load();
// 2.37.0 Bounty Hunt: chat closes a search ring on a wanted ship. !track is free; cheers and gifted subs help the whole crew.
// 2.40.0 Battleship: chat calls squares to find and sink a hidden enemy fleet. Shots are free; cheers ping the sonar and gifted subs call air strikes.
const battleship=await new Battleship({dataDir,key:chat=>engage.key(chat),onTickets:g=>{ticketGranter.grant(g);},onResult:r=>{try{medals.observeBattleship(r);}catch{}try{war?.battleship(r);}catch{}gameMvp('Battleship','battleship',r);},
  say:text=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:''})}).load();
const bounty=await new BountyHunt({dataDir,key:chat=>engage.key(chat),onTickets:g=>{ticketGranter.grant(g);},onResult:r=>{try{medals.observeBounty(r);}catch{}gameMvp('Bounty Hunt','bounty',r);},
  say:text=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:''})}).load();
// 3.7.0 Slipstream Race (replaces Bounty Hunt for viewers): racers line up with !race, two free !boost each, cheers and subs slow the leaders.
const race=await new SlipstreamRace({dataDir,key:chat=>engage.key(chat),onTickets:g=>{ticketGranter.grant(g);},onResult:r=>{try{war?.race(r);}catch{}gameMvp('Slipstream Race','race',r);},
  say:text=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:''})}).load();
// A plain sub or resub during a race puts a tractor beam on the leader. Subs reach the host as alerts (moments), not as Dreadnought events.
const raceSubsSeen=new Set();function raceSubs(){try{for(const e of moments.events){if(e.kind!=='support'||(e.sub!=='sub'&&e.sub!=='resub'))continue;const id=e.id+':'+e.at;if(raceSubsSeen.has(id))continue;raceSubsSeen.add(id);
  if(e.test||Date.now()-e.at>20000||!race.race||race.race.phase!=='race')continue;race.support({kind:'sub',platform:e.platform||'twitch',userId:e.userId,name:e.name});}if(raceSubsSeen.size>500){const keep=[...raceSubsSeen].slice(-200);raceSubsSeen.clear();for(const k of keep)raceSubsSeen.add(k);}}catch{}}
// 2.34.0 Raffle: ten minutes to join with !raffle, a random ticket each, up to five winners who get giveaway tickets. Only the streamer can start one.
const raffle=await new Raffle({dataDir,key:chat=>engage.key(chat),onTickets:g=>{ticketGranter.grant(g);},onResult:r=>{try{if(r.cancelled)subathon.cancelled(r.tag);else subathon.drawn(r.tag,r.winners);}catch{}},
  say:text=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:''})}).load();
// 3.14.0 Subathon: gifted subs, subs and bits add to one crew total; each stop on the route unlocks a giveaway (drawn with the
// raffle: free !join, one entry each). Stops can carry a deadline, such as each city's midnight on New Year's Eve.
const subathon=await new Subathon({dataDir,say:text=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:''}),
  draw:o=>raffle.start(o),drawing:()=>!!raffle.raffle,tierOf:key=>community?.state?.members?.[key]?.tier||'',
  onBoarding:p=>{try{medals.flag(p.key,p,'boardingpass');}catch{}},
  onPassport:p=>{try{medals.flag(p.key,p,'passport');}catch{}if(p.tickets>0)try{ticketGranter.grant({id:'subathon-passport-'+p.key,reason:'Subathon passport',grants:[{key:p.key,name:p.name,login:p.login,tickets:p.tickets}]});}catch{}}}).load();
moments.onSupport=(kind,name,extra)=>{subathon.support(kind,name,extra);};
// 3.27.0 Finance: income from every support event as it arrives; prize-wheel prizes as expenses. Owner-only, this computer only.
const finance=await new Finance({dataDir,log:m=>console.log('[finance] '+m)}).load();
moments.onFleet=e=>{finance.record(e);};
subathon.onPrize=p=>{if(p.cost>0)finance.addExpense({category:'Giveaway prize',label:p.label+(p.stop?' ('+p.stop+')':''),amount:p.cost,at:p.at,auto:true,ref:'wheel:'+p.at+':'+p.slice,note:'Prize wheel'});};
const sctcLog=new SctcLog({dataDir}); // 3.18.1: keeps the SCTC chat bot's own lines (sctc-lines.jsonl) so its key events can be turned into notifications later
const fleetLook=await new FleetLook({dataDir}).load(); // 3.17.0: how the slim support alert line looks (Support alerts page)
// 3.21.6: test alerts from the Subathon tab, played by the alert line. kind → [stage, sample name, amount, months]
const FLEET_TEST={follow:[1,'OrbitOtter',1,1],sub:[2,'NebulaKnight',1,1],gift:[3,'AuroraFox',5,1],resub:[4,'StarlingVex',1,14],bits:[5,'QuasarJo',1000,1],raid:[6,'CometCass',42,1]};let fleetTest=null;
// 2.24.0 viewer requests from the companion website: read from the site's Worker, checked here, shown on an overlay and in chat.
// 2.42.0: viewers call a game from chat or the website; one shared cooldown for all games.
const crewName=name=>{const k=String(name||'').toLowerCase();try{return cards.crewRows(5000).find(r=>String(r.name||'').toLowerCase()===k)?.name||null;}catch{return null;}};
const otherGameBusy=()=>{try{return engage.quizRound()?'Bridge Quiz':prospect.run&&prospect.run.phase!=='result'?'Prospect Run':bounty.active()?'Bounty Hunt':race.active()?'Slipstream Race':battleship.active()?'Battleship':'';}catch{return '';}};
const gameBusy=()=>engage.quizRound()?'Bridge Quiz':boss.active()?boss.settings.name||'The Dreadnought':prospect.run&&prospect.run.phase!=='result'?'Prospect Run':bounty.active()?'Bounty Hunt':race.active()?'Slipstream Race':battleship.active()?'Battleship':['calling','countdown','battle','result'].includes(game.phase)?'A Versus battle':'';
const wrapped=new Wrapped({dataDir,log:m=>console.log('[wrapped] '+m)}); // 3.23.0: the end-of-year show
setInterval(()=>{wrapped.syncWins().catch(()=>{});},5*60000).unref?.(); // 3.24.2: keep the raffle-wins tally for the Lucky Star award
// 2.57.0: the end-of-stream awards show (Stream MVP by points, ticket champion, each game's winner). Reads only.
let tierCredit=null; // 3.5.2, set further down
const awards=await new StreamAwards({dataDir,tierCredits:()=>tierCredit?.credits(0)||[],say:text=>{void runActionResult('Voyager - Medals',{medalSay:text,medalSayPlatform:''});},log:m=>console.log('[awards] '+m),
  grantStatus:id=>ticketGranter.history.find(j=>j.id===id)?.status||'',
  sources:()=>({dreadnought:boss.history,battleship:battleship.history,bounty:bounty.history,race:race.history,prospect:prospect.history,quiz:engage.state.quiz.history,versus:economy.data.rewards,raffle:raffle.history})}).load();
// 3.4.0 Voyager Flight: the Flight page and the end-of-show flight summary. Reads the website's private flight deck with the flight key.
const flight=await new FlightDesk({dataDir,siteUrl:()=>publicSite?.view?.().siteUrl||'',log:m=>console.log('[flight] '+m)}).load();
{const grant=ticketGranter.grant.bind(ticketGranter);ticketGranter.grant=g=>{const job=grant(g);try{awards.noteTickets(g);}catch{}return job;};} // every game grant is noted, per member, for the ticket leaderboard
// 2.58.0: the website's live board follows the Points Ledger and the game ticket grants as they happen.
const liveFeed=new LiveFeed({support:()=>moments.events.filter(e=>e.kind==='support'),log:m=>console.log('[live] '+m),tickets:()=>awards.grants.map(g=>{const st=ticketGranter.history.find(j=>j.id===g.id)?.status||'';return {...g,pending:!st,refused:st==='skipped'||st==='failed'};})});
liveFeed.onBig=()=>{tierFixDue=Date.now()+2*60000+5000;lostFixDue=Date.now()+2*60000+20000;};   // a large credit just landed: look for a tier sub two minutes from now
publicSite?.setLive(()=>liveFeed.ready&&liveFeed.start?liveFeed.build():null);
const gameCalls=await new GameCalls({dataDir,busy:gameBusy,onAir:()=>Date.now()-lastChatAt<10*60000,known:crewName,
  starters:{battleship:{on:()=>battleship.settings.enabled,start:()=>battleship.start({})},race:{on:()=>race.settings.enabled,start:()=>race.start({})},prospect:{on:()=>prospect.settings.enabled,start:()=>prospect.start({})},dreadnought:{on:()=>true,start:by=>boss.call({by})},quiz:{on:()=>engage.state.settings.quiz.enabled,running:()=>!!engage.quizRound(),start:by=>engage.startRound({by})},
    raffle:{on:()=>raffle.settings.enabled,running:()=>!!raffle.raffle,start:()=>raffle.start()}},
  say:text=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:''}),log:m=>console.log('[calls] '+m)}).load();
const requests=await new Requests({dataDir,calls:gameCalls,siteUrl:()=>publicSite?.view?.().siteUrl||'',round:()=>engage?.state?.stream?.id||0,onAir:()=>Date.now()-lastChatAt<10*60000,
  known:name=>{const k=String(name||'').toLowerCase();try{return cards.crewRows(5000).find(r=>String(r.name||'').toLowerCase()===k)?.name||null;}catch{return null;}},
  say:text=>runActionResult('Voyager - Medals',{medalSay:String(text).slice(0,450),medalSayPlatform:''}),log:m=>console.log('[requests] '+m)}).load();
engage.onTickets=g=>{ticketGranter.grant(g);};engage.onRoundEnd=()=>{try{gameCalls.played('quiz');}catch{}try{war?.quizRound();}catch{}}; // 2.46.0: a correct quiz answer wins a giveaway ticket
// 2.46.0, once: 10 tickets a win in every callable game (only where the figure is still the old default).
if(!gameCalls.flags.rewards2460){try{if(bounty.settings.tickets===5)bounty.configure({tickets:10});if(battleship.settings.tickets===5)battleship.configure({tickets:10});if(prospect.settings.ticketsGold===8)prospect.configure({ticketsGold:10});}catch{}gameCalls.flags.rewards2460=true;void gameCalls.persist();}
gameCalls.onWait=card=>{requests.announceWait(card);};
gameCalls.onReady=card=>{requests.announce(card);console.log('[calls] ready: '+card.games.map(g=>g.label).join(', '));};
// 2.41.0: YouTube's subscriber number for a "YouTube subscribers" goal; reaching the goal queues its tickets and says so in chat.
const youtubeSubs=community?await new YoutubeSubs({dataDir,onReading:r=>{try{community.youtubeSubs(r);}catch{}},log:m=>console.log('[youtube] '+m)}).load():null;
if(community){
  community.onTickets=g=>{ticketGranter.grant(g);};
  community.onGoalReached=g=>{console.log('[youtube] goal reached: '+g.title+' · '+g.accounts+' YouTube accounts');
    void runActionResult('Voyager - Medals',{medalSay:('🎉 '+g.title+' reached: '+g.target.toLocaleString('en-US')+' YouTube subscribers! Every YouTube crew member gets '+[g.tickets?g.tickets+' giveaway tickets':'',g.reward?g.reward.toLocaleString('en-US')+' Voyager points':''].filter(Boolean).join(' and ')+'. Thank you!').slice(0,450),medalSayPlatform:''}).catch(()=>{});};
  if(youtubeSubs?.reading)try{community.youtubeSubs(youtubeSubs.reading);}catch{}
}
// 2.48.1, once: rewards that were paid while their record was being written under the wrong name ("null|boss|<member>")
// are marked paid under their real name, so the fix does not pay each of them one more time.
if(community&&!community.state.payKeyFix2481){try{let n=0;for(const p of community.payables()){if(p.status==='paid')continue;const old=community.state.payouts['null|'+String(p.missionId).slice(0,32)+'|'+p.key];
  if(old?.status==='paid'){community.state.payouts[community.payKey(p.week,p.missionId,p.key)]={status:'paid',at:old.at,note:'Already paid (recorded by the 2.48.1 repeat-payment fix)'};n++;}}
  community.state.payKeyFix2481=true;community.persist();console.log('[auto-pay] 2.48.1 fix: '+n+' reward(s) marked as already paid');}catch(e){console.error('[auto-pay] 2.48.1 fix failed',e?.message);}}
const payer=community?await new Payer({dataDir,community,ledger:from=>readLedgerMovements(tierLedgerFolder(),from),run:args=>actions.doAction('Voyager - Points Ledger',args),uuid:randomUUID,log:m=>console.log('[auto-pay] '+m)}).load():null;
// 2.49.0: end-of-stream points check (reads the Points Ledger's own files; reports only).
const AUDIT_BUCKETS=/^mdavoyager(silver|gold|platinum)$/i;
function auditGames(){const out=[],add=(game,list,at)=>{for(const h of list||[]){const t=Number(at(h))||0;if(t)out.push({game,at:t,mvpPoints:Number(h.mvpPoints??h.mvpBonus)||0,practice:!!h.practice});}};
  try{add('battleship',battleship.history,h=>h.at);}catch{}try{add('bounty',bounty.history,h=>h.at);}catch{}try{add('race',race.history,h=>h.at);}catch{}try{add('prospect',prospect.history,h=>h.at);}catch{}try{add('dreadnought',boss.history,h=>h.endedAt);}catch{}
  try{add('quiz',engage.state.quiz.history,h=>h.at);}catch{}return out;}
const pointsAudit=await new PointsAudit({dataDir,games:auditGames,skip:m=>AUDIT_BUCKETS.test(m.name||''),
  expected:()=>{try{return (community?.payables()||[]).filter(p=>p.key&&p.reward>0).map(p=>({key:p.key,reason:Payer.reason(p),reward:p.reward}));}catch{return [];}},
  onFault:(r,found,over)=>{try{if(r.final&&Date.now()-r.end>45*60000)return; // an old stream: report it, but do not stop today's payments for it
    if(payer?.pause('The points check found '+found.length+' reward'+(found.length===1?'':'s')+' paid too often this stream ('+over.toLocaleString('en-US')+' points too many), e.g. '+(found[0].name?found[0].name+': ':'')+found[0].text))console.log('[points-check] auto-pay paused');}catch{}},
  log:m=>console.log('[points-check] '+m)}).load();
// 2.48.2: one-click correction for the repeated Dreadnought MVP bonus (reads the Points Ledger's own files; takes back through the ledger).
const mvpFix=await new MvpCorrection({dataDir,balances:()=>community?.state.members||{},call:(op,a)=>{if(!payer)throw new Error('The Points Ledger is not available.');return payer.call(op,a);},
  lifetime:(key,amount)=>{const cur=cards.memberLife(key);if(!cur)throw new Error('not in the points list');cards.correctLifetime(key,Math.max(0,Math.round(cur.lifetime-amount)));},
  ranks:{preview:adjust=>cards.rankPreview(adjust),settle:(keys,o)=>cards.settleRanks(keys,o)},log:m=>console.log('[mvp-correction] '+m)}).load();
// 3.0.2: Tier 2 / Tier 3 sub points that stayed in a balance (tier-sub-correction.mjs). Same engine, its own record.
const tierFix=await new MvpCorrection({dataDir,file:'tier-sub-correction.json',reason:TIER_REASON,scan:scanTierSubs,since:Date.parse('2026-10-18T00:00:00Z'),
  detail:r=>' ('+r.payments+' sub'+(r.payments===1?'':'s')+': the tier price was left in the balance)',
  balances:()=>community?.state.members||{},call:(op,a)=>{if(!payer)throw new Error('The Points Ledger is not available.');return payer.call(op,a);},
  lifetime:(key,amount)=>{const cur=cards.memberLife(key);if(!cur)throw new Error('not in the points list');cards.correctLifetime(key,Math.max(0,Math.round(cur.lifetime-amount)));},
  ranks:{preview:adjust=>cards.rankPreview(adjust),settle:(keys,o)=>cards.settleRanks(keys,o)},log:m=>console.log('[tier-sub-correction] '+m)}).load();
// 3.24.3: a sub credit lost when the fast track and the sub reward wrote the balance at the same moment (lost-credit.mjs).
// Found in the ledger's own sums and paid back by itself: two minutes after a large credit, a minute after start, and every half hour.
const lostFix=await new LostCredit({dataDir,folder:tierLedgerFolder,call:(op,a)=>{if(!payer)throw new Error('The Points Ledger is not available.');return payer.call(op,a);},
  lifetime:(key,amount)=>{const cur=cards.memberLife(key);if(!cur)throw new Error('not in the points list');cards.correctLifetime(key,Math.max(0,Math.round(cur.lifetime-amount)));},log:m=>console.log('[lost-credit] '+m)}).load();
let lostFixAt=Date.now()-29*60000,lostFixDue=0;
// 3.26.1: one-off back-pay the owner approved (back-pay.mjs): paid once, by itself, when Streamer.bot is connected.
const backPay=await new BackPay({dataDir,call:(op,a)=>{if(!payer)throw new Error('The Points Ledger is not available.');return payer.call(op,a);},log:m=>console.log('[back-pay] '+m)}).load();
async function backPayAuto(){if(backPay.busy||!bot.status.connected||!payer||!backPay.pending().length)return;try{await backPay.pay();}catch(e){console.log('[back-pay] '+(e?.message||'failed'));}}
async function lostFixAuto(){const now=Date.now(),due=lostFixDue&&now>=lostFixDue;if((!due&&now-lostFixAt<30*60000)||lostFix.busy||!bot.status.connected||!payer)return;lostFixAt=now;if(due)lostFixDue=0;
  try{const plan=await lostFix.plan();if(!(plan.toPay>0)&&!plan.rows.some(r=>r.lifetimeLeft>0))return;const r=await lostFix.apply();if(r.last.paid||r.last.failed)console.log('[lost-credit] automatic: paid back '+r.last.paid+' to '+r.last.members+' member(s)'+(r.last.failed?', '+r.last.failed+' failed':''));}catch(e){console.log('[lost-credit] automatic: '+(e?.message||'failed'));}}
// Once the owner has run it once, new cases are corrected by themselves. 3.0.4: two minutes after the sub instead of twenty.
// In every case in the ledger the tier purchase landed within 7 seconds of the sub credit (or before it), so two minutes is ample.
let tierFixAt=0,tierFixDue=0;
// 3.5.2 (asked for): a Tier 2 / Tier 3 sub by a member already in a higher tier skips the fast track. Its tier price is
// still counted for the member on this stream's boards and added to the tier account (tier-credit.mjs).
tierCredit=await new TierCredit({dataDir,events:()=>moments.events.filter(e=>e.kind==='support'),folder:tierLedgerFolder,connected:()=>bot.status.connected,
  call:(op,a)=>{if(!payer)throw new Error('The Points Ledger is not available.');return payer.call(op,a);},log:m=>console.log('[tier-credit] '+m)}).load();
function tierCreditBoard(){try{if(!liveFeed.ready||!liveFeed.start)return;for(const r of tierCredit.credits(liveFeed.start))liveFeed.extra('tier-'+r.id,r.key,r.name,r.price,'Subscription',r.at);}catch{}}
function tierCreditAdd(input){const name=String(input?.name||'').trim().toLowerCase().replace(/^@/,''),price=tierPrice(input?.tier);if(!name||!price)throw new Error('Give the member\'s Twitch name and the tier (2 or 3).');
  const hit=Object.entries(community?.state.members||{}).find(([k,v])=>k.startsWith('twitch:')&&(String(v.login||'').toLowerCase()===name||String(v.name||'').toLowerCase()===name));if(!hit)throw new Error('No Twitch member called '+name+' is on the points list.');
  const at=Number(input?.at)>0?Number(input.at):Date.now();if(Math.abs(Date.now()-at)>24*3600000)throw new Error('The sub must be from the last 24 hours.');
  const rec=tierCredit.note({key:hit[0],name:hit[1].name||hit[1].login,price,at,manual:true});if(!rec)throw new Error('That sub is already on the list.');return rec;}
async function tierFixAuto(){const now=Date.now(),due=tierFixDue&&now>=tierFixDue;if((!due&&now-tierFixAt<10*60000)||!tierFix.last||tierFix.busy||!bot.status.connected||!payer)return;tierFixAt=now;if(due)tierFixDue=0;
  try{const plan=await tierFix.plan();if(!(plan.toTake>0))return;const newest=Math.max(0,...plan.rows.flatMap(r=>(r.events||[]).map(e=>e.at)));if(now-newest<2*60000){tierFixDue=newest+2*60000+5000;return;}
    const r=await tierFix.apply({lifetime:true});console.log('[tier-sub-correction] automatic: took '+r.last.took+' from '+r.last.members+' member(s)');}catch(e){console.log('[tier-sub-correction] automatic: '+(e?.message||'failed'));}}
// 2.54.1: Voyager's own copy of the balances is only as new as its last reading from the Points Ledger. If that reading is
// older than the correction, the points taken back are taken off the copy as well (once per reading), so the pages do not
// show a balance above the corrected lifetime until Streamer.bot is connected again.
async function correctionOnBalances(){try{if(!community)return 0;const s=community.state,read=Number(s.membersAt)||0;let n=0;
  // What was taken back comes from the ledger's own files where they can be read (a removal whose reply never reached Voyager
  // is still counted), otherwise from Voyager's record.
  for(const fix of [mvpFix,tierFix]){
  const taken={};for(const [key,rec] of Object.entries(fix.done||{}))taken[key]=Number(rec.taken)||0;
  try{for(const r of (await fix.plan()).rows)taken[r.key]=Math.max(taken[r.key]||0,r.taken||0);}catch{}
  for(const [key,amount] of Object.entries(taken)){const m=s.members[key],rec=fix.done[key]||(fix.done[key]={taken:0,lifetime:0,spent:0}),at=Number(rec.at)||Number(cards.state.fixes?.[key]?.at)||0;
    if(!m||!(amount>0)||!at||read>=at||rec.shownFor===read||!Number.isFinite(m.balance))continue;
    m.balance=Math.max(0,m.balance-amount);rec.shownFor=read;n++;}}
  if(n){community.persist();void mvpFix.persist();void tierFix.persist();console.log('[mvp-correction] balances shown brought into line for '+n+' member(s); the last ledger reading predates the correction');}return n;}catch{return 0;}}
void correctionOnBalances();
if(community)community.pointsAdjust=()=>{const out={};for(const fix of [mvpFix,tierFix,lostFix])for(const [k,r] of Object.entries(fix.done||{}))if(r.lifetime>0)out[k]=(out[k]||0)+r.lifetime;return out;}; // 2.52.0: corrected points are not run points
if(community)community.onPoints=list=>{try{moments.points(list);}catch{}};medals.onStreak=list=>{try{moments.streaks(list);}catch{}};
// 3.5.1 (asked for): run Versus at any time. From the app: end the arena recharge, open entries and resume the arena.
// Viewers then call it in chat as usual (Versus is not part of the one-game-an-hour wait).
function openArena(){
  if(game.phase!=='lobby'||game.caller)return {ok:false,message:'A Versus call or battle is already on. Viewers can answer it with !versus.'};
  let other='';try{other=otherGameBusy()||(boss.busy()?'the Dreadnought fight':'');}catch{}
  try{if(game.cooldownUntil>Date.now()){game.onCooldown(0);game.cooldownUntil=0;}}catch{return {ok:false,message:'Could not save the arena timer. Check host storage.'};}
  game.open=true;game.paused=false;
  game.note('Voyager Versus opened from Voyager Control. The next !versus in chat starts a call.','system');
  return {ok:true,message:other?'Versus is open, but '+other+' is running: !versus works as soon as it ends.':'Versus is open. The next !versus in chat starts a call.'};
}
function packet(){const snapshot=game.snapshot();let calls=null;try{calls=gameCalls.strip();}catch{}for(const r of snapshot.result?.rewards||[])r.status=economy.data.rewards.find(x=>x.id===r.id)?.status||r.status;return {serverTime:Date.now(),version:VERSION,calls,stage:stage.mode(...stageState())==='versus',game:snapshot,connection:bot.status,rewards:rewards.snapshot(),announcements:announcements.snapshot(),matchChat:matchChat.snapshot(),entries:entries.snapshot(),pilotLeaderboard:pilots.snapshot()};}
const failures=new Map();
const allowedHosts=new Set([`127.0.0.1:${port}`,`localhost:${port}`]);
function response(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function validToken(req){const token=req.headers['x-voyager-token'];return typeof token==='string'&&token.length===adminToken.length&&timingSafeEqual(Buffer.from(token),Buffer.from(adminToken));}
async function body(req,limit=8192){let size=0,parts=[];for await(const chunk of req){size+=chunk.length;if(size>limit)throw new Error('Request too large.');parts.push(chunk);}return JSON.parse(Buffer.concat(parts).toString());}
const mime={'.cs':'text/plain; charset=utf-8','.wav':'audio/wav','.mp3':'audio/mpeg','.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.sb':'application/octet-stream','.csv':'text/csv; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.ctm':'application/octet-stream','.woff2':'font/woff2','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8','.md':'text/plain; charset=utf-8','.zip':'application/zip','.cs':'text/plain; charset=utf-8','.json':'application/json; charset=utf-8'};
// Streamer.bot actions page (2.20.41): run any action, the Voyager presets and Goal FX plays from Voyager Control.
// 2.21.1: the version each shipped C# file declares, for the install hub.
const csVersions={};for(const i of INSTALL){try{csVersions[i.file]=csVersion(await readFile(resolve(controlRoot,i.file),'utf8'));}catch{}}
const actions=new Actions({bot,medalsSince:()=>medals.exportSince(),version:VERSION,versions:csVersions});
const server=http.createServer(async(req,res)=>{
  if(!allowedHosts.has(req.headers.host)){response(res,403,{message:'Invalid host.'});return;}
  const origin=req.headers.origin,goalPoll=req.method==='GET'&&(req.url.startsWith('/api/goalfx/overlay')||req.url.startsWith('/api/fleet/overlay')||req.url.startsWith('/api/fleet/look')||req.url.startsWith('/api/ranks/insignia')||req.url.startsWith('/api/cards/ranks/overlay')||req.url.startsWith('/api/moments/overlay'));if(origin&&!goalPoll&&!['http://127.0.0.1:'+port,'http://localhost:'+port].includes(origin)){response(res,403,{message:'Cross-origin requests are not allowed.'});return;}
  if(req.headers['sec-fetch-site']==='cross-site'&&!goalPoll){response(res,403,{message:'Cross-site requests are not allowed.'});return;}
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');
  const url=new URL(req.url,'http://127.0.0.1:'+port);
  if(url.pathname.startsWith('/api/'))sources.touch(req,url.pathname);
  try{
    if(url.pathname==='/api/admin'&&req.method==='GET'){response(res,200,{token:adminToken});return;}
    if(url.pathname==='/api/health'&&req.method==='GET'){response(res,200,{ok:true,version:VERSION,voyagerControl:hasControl,sources:sources.summary(),obsLink:stage.obsLink()});return;}
    if(url.pathname==='/api/sources'&&req.method==='GET'){if(!validToken(req)){response(res,403,{message:'Open the local control panel.'});return;}response(res,200,{origin:'http://127.0.0.1:'+port,sources:sources.list(),...sources.summary()});return;}
    if(url.pathname==='/api/shutdown'&&req.method==='POST'){if(!validToken(req)||!req.headers['content-type']?.startsWith('application/json')){response(res,403,{message:'Open the local control panel.'});return;}response(res,200,{ok:true,message:'Saving and stopping Voyager.'});setImmediate(()=>void stop());return;}
    if(url.pathname==='/api/system'&&req.method==='GET'){if(!validToken(req)){response(res,403,{message:'Open the local control panel.'});return;}let writable=true;try{const probe=join(dataDir,'.write-test');await writeFile(probe,'ok');await unlink(probe);}catch{writable=false;}response(res,200,{version:VERSION,node:process.versions.node,platform:process.platform,dataDir,dataWritable:writable,importedFrom,legacyDataPresent:await hasJson(legacyDataDir)&&legacyDataDir!==dataDir,controlBundled:hasControl});return;}
    // (awards.share() also feeds the public website's Stream awards list, 3.2.0)
    // 3.4.0 Voyager Flight. The overlay address is read by the OBS source (only the summary that is playing, never the key).
    if(url.pathname==='/api/flight/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,flight.overlay());return;}
    if(url.pathname==='/api/flight'||url.pathname.startsWith('/api/flight/')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Flight.'});return;}
      if(url.pathname==='/api/flight'&&req.method==='GET'){await flight.refresh();response(res,200,flight.view());return;}
      if(req.method==='POST'&&req.headers['content-type']?.startsWith('application/json')){
        try{const input=await body(req,8192);
          if(url.pathname==='/api/flight/settings'){response(res,200,{ok:true,...await flight.configure(input||{})});return;}
          if(url.pathname==='/api/flight/play'){response(res,200,{ok:true,...await flight.play({preview:input?.preview===true})});return;}
          if(url.pathname==='/api/flight/stop'){response(res,200,{ok:true,...flight.stop()});return;}
        }catch(e){response(res,400,{ok:false,message:e.message});return;}
      }
      response(res,404,{message:'Not found.'});return;
    }
    // 3.23.0 Voyager Wrapped: the end-of-year show. Reads only.
    if(url.pathname==='/api/wrapped/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,wrapped.overlay());return;} // OBS source: display names and totals, only while it plays
    if(url.pathname.startsWith('/api/wrapped')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Stream awards.'});return;}
      if(url.pathname==='/api/wrapped'&&req.method==='GET'){response(res,200,await wrapped.view());return;}
      if(req.method==='POST'){const input=await body(req,4096);
        try{if(url.pathname==='/api/wrapped/play'){response(res,200,{ok:true,...await wrapped.play({practice:input?.practice===true})});return;}
          if(url.pathname==='/api/wrapped/stop'){response(res,200,{ok:true,...wrapped.stop()});return;}
          if(url.pathname==='/api/wrapped/honours'){if(input?.confirm!=='AWARD'){response(res,400,{message:'Send confirm: AWARD.'});return;}const honours=await wrapped.awardHonours(medals,{honourId,medalById});response(res,200,{ok:true,honours,...await wrapped.view()});return;}}catch(e){response(res,409,{message:e.message});return;}}
      response(res,404,{message:'Not found.'});return;}
    if(url.pathname==='/api/awards/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,awards.overlay());return;} // OBS source: display names and totals
    if(url.pathname.startsWith('/api/awards')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Stream awards.'});return;}
      if(url.pathname==='/api/awards/stream'&&req.method==='GET'){const b=liveFeed.ready&&liveFeed.start?liveFeed.build():null;response(res,200,{...liveFeed.view(),summary:b?{stream:b.stream,total:b.total}:null});return;} // 2.59.0: this stream's totals for the Live page
      if(url.pathname==='/api/awards'&&req.method==='GET'){let standings=null;try{standings=await awards.standings();}catch(e){standings={error:e.message};}response(res,200,{...awards.view(),standings});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,8192);
        if(url.pathname==='/api/awards/settings'){response(res,200,{ok:true,...awards.configure(input||{})});return;}
        if(url.pathname==='/api/awards/play'){if(input?.kind==='all')await awards.playAll({preview:input?.preview===true});else await awards.play(String(input?.kind||''),{game:String(input?.game||''),preview:input?.preview===true});response(res,200,{ok:true,...awards.view()});return;}
        if(url.pathname==='/api/awards/stop'){response(res,200,{ok:true,...awards.stop()});return;}
        if(url.pathname==='/api/awards/hall/remove'){response(res,200,{ok:true,...awards.removeStream(input?.start)});return;} // 3.2.0: take one stream off the website's Stream awards list
        response(res,404,{message:'Not found.'});
      }catch(e){response(res,400,{message:e.message||'That did not work.'});}
      return;
    }
    if(url.pathname==='/api/subathon/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');const o=subathon.overlay();
      // 3.18.0: while the support alert line adds its own fireworks, the subathon overlay keeps only its own moments (a city's midnight); follows, subs, gifts, bits and raids are shown once, by the alert line.
      // 3.21.6: always. The subathon overlay no longer has alert cards of its own for support; the usual alert line shows every one, with fireworks.
      if(o.on&&Array.isArray(o.alerts))o.alerts=o.alerts.filter(a=>!FLEET_TEST[a.kind]);
      response(res,200,o);return;} // OBS overlay: names, numbers and the route
    if(url.pathname.startsWith('/api/subathon')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Subathon.'});return;}
      if(url.pathname==='/api/subathon'&&req.method==='GET'){response(res,200,{...subathon.view(),connected:bot.status.connected,raffleOn:raffle.settings.enabled});return;}
      if(req.method==='GET'&&url.pathname==='/api/subathon/ship-catalogue'){try{response(res,200,{ok:true,...(await intel.catalogue())});}catch(e){response(res,502,{ok:false,message:'The pledge store list could not be read: '+(e.message||'failed')});}return;}
      // 3.22.2: the dated pledge-store snapshot (gear, weapons, paints, add-ons, packs, ships) for the prize list
      if(req.method==='GET'&&url.pathname==='/api/subathon/pledge-store'){response(res,200,{ok:true,...pledgeStore()});return;}
      if(req.method==='POST'){
        const input=await body(req,786432);
        try{
          if(url.pathname==='/api/subathon/settings'){response(res,200,{ok:true,...subathon.configure(input||{})});return;}
          if(url.pathname==='/api/subathon/new-year'){response(res,200,{ok:true,...subathon.loadNewYear(input?.year)});return;}
          if(url.pathname==='/api/subathon/new-year-wheel'){response(res,200,{ok:true,...subathon.loadNewYearWheel(input?.year)});return;}
          if(url.pathname==='/api/subathon/wheel-reset'){response(res,200,{ok:true,...subathon.resetWheel()});return;}
          if(url.pathname==='/api/subathon/wheel-test'){response(res,200,{ok:true,...subathon.testSpin()});return;}
          if(url.pathname==='/api/subathon/adjust'){response(res,200,{ok:true,...subathon.adjust(input?.amount)});return;}
          if(url.pathname==='/api/subathon/wheel-spin'){response(res,200,{ok:true,...subathon.spinPrize()});return;}
          if(url.pathname==='/api/subathon/run-bonus'){response(res,200,{ok:true,...subathon.runBonus()});return;}
          if(url.pathname==='/api/subathon/run'){response(res,200,{ok:true,...subathon.run(String(input?.stop||''))});return;}
          if(url.pathname==='/api/subathon/reset'){response(res,200,{ok:true,...subathon.reset()});return;}
          if(url.pathname==='/api/subathon/test'){const kind=String(input?.kind||''),t=FLEET_TEST[kind];
            // 3.21.6: a support test plays on the usual alert line (the OBS source picks it up from /api/fleet/look), with the subathon fireworks
            if(t){fleetTest={id:Date.now(),at:Date.now(),kind,stage:t[0],name:t[1],amount:t[2],months:t[3],platform:'twitch'};response(res,200,{ok:true,...subathon.view(),line:true});return;}
            response(res,200,{ok:true,...subathon.testAlert(kind)});return;}
        }catch(error){response(res,400,{ok:false,message:error.message});return;}
      }
      response(res,404,{message:'Not found.'});return;
    }
    if(url.pathname==='/api/raffle/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,raffle.overlay());return;} // OBS panel and overlay: display names and ticket numbers
    if(url.pathname.startsWith('/api/raffle')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Raffle.'});return;} // only the streamer can start a raffle
      if(url.pathname==='/api/raffle'&&req.method==='GET'){response(res,200,{...raffle.view(),ticketGrants:ticketGranter.view(),ticketAction:await actionStatus('Voyager - Ticket Giveaway'),connected:bot.status.connected});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,8192);
        if(url.pathname==='/api/raffle/settings'){response(res,200,{ok:true,...raffle.configure(input||{})});return;}
        if(url.pathname==='/api/raffle/start'){response(res,200,{ok:true,...raffle.start()});return;}
        if(url.pathname==='/api/raffle/close'){response(res,200,{ok:true,...raffle.closeNow()});return;}
        if(url.pathname==='/api/raffle/cancel'){response(res,200,{ok:true,...raffle.cancel()});return;}
        response(res,404,{message:'Not found.'});
      }catch(e){response(res,400,{message:e.message||'That did not work.'});}
      return;
    }
    if(url.pathname==='/api/prospect/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');{const up=stage.mode(...stageState())==='prospect',o=prospect.overlay();response(res,200,up&&!fromStage(req)?{serverAt:o.serverAt,run:null,stage:true,version:VERSION}:{...o,stage:up,version:VERSION});}return;} // OBS overlay; the standalone source steps aside while the stage shows the game
    if(url.pathname.startsWith('/api/prospect')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Prospect Run.'});return;} // only the streamer can start a run
      if(url.pathname==='/api/prospect'&&req.method==='GET'){response(res,200,{...prospect.view(),ticketGrants:ticketGranter.view(),ticketAction:await actionStatus('Voyager - Ticket Giveaway'),connected:bot.status.connected});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,8192);
        if(url.pathname==='/api/prospect/settings'){response(res,200,{ok:true,...prospect.configure(input||{})});return;}
        if(url.pathname==='/api/prospect/start'){if(bounty.hunt)throw new Error('Finish the Bounty Hunt first.');if(race.race)throw new Error('Finish the Slipstream Race first.');if(battleship.game)throw new Error('Finish the Battleship battle first.');response(res,200,{ok:true,...prospect.start({practice:input?.practice===true})});return;}
        if(url.pathname==='/api/prospect/stop'){response(res,200,{ok:true,...prospect.stop()});return;}
        response(res,404,{message:'Not found.'});
      }catch(e){response(res,400,{message:e.message||'That did not work.'});}
      return;
    }
    if(url.pathname==='/api/race/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');{const up=stage.mode(...stageState())==='race',o=race.overlay();response(res,200,up&&!fromStage(req)?{serverAt:o.serverAt,race:null,stage:true,version:VERSION}:{...o,stage:up,version:VERSION});}return;} // OBS overlay: display names only
    if(url.pathname.startsWith('/api/race')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Slipstream Race.'});return;}
      if(url.pathname==='/api/race'&&req.method==='GET'){response(res,200,{...race.view(),ticketGrants:ticketGranter.view(),ticketAction:await actionStatus('Voyager - Ticket Giveaway'),connected:bot.status.connected});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,8192);
        if(url.pathname==='/api/race/settings'){response(res,200,{ok:true,...race.configure(input||{})});return;}
        if(url.pathname==='/api/race/start'){if(boss.active())throw new Error('Finish the Dreadnought fight first.');if(prospect.run)throw new Error('Finish the Prospect Run first.');if(battleship.game)throw new Error('Finish the Battleship battle first.');if(bounty.hunt)throw new Error('Finish the Bounty Hunt first.');response(res,200,{ok:true,...race.start({practice:input?.practice===true})});return;}
        if(url.pathname==='/api/race/stop'){response(res,200,{ok:true,...race.stop()});return;}
        response(res,404,{message:'Not found.'});
      }catch(e){response(res,400,{message:e.message||'That did not work.'});}
      return;
    }
    if(url.pathname==='/api/bounty/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');{const up=stage.mode(...stageState())==='bounty',o=bounty.overlay();response(res,200,up&&!fromStage(req)?{serverAt:o.serverAt,hunt:null,stage:true,version:VERSION}:{...o,stage:up,version:VERSION});}return;} // OBS overlay; the standalone source steps aside while the stage shows the game
    if(url.pathname.startsWith('/api/bounty')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Bounty Hunt.'});return;} // only the streamer can start a hunt
      if(url.pathname==='/api/bounty'&&req.method==='GET'){response(res,200,{...bounty.view(),ticketGrants:ticketGranter.view(),ticketAction:await actionStatus('Voyager - Ticket Giveaway'),connected:bot.status.connected});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,8192);
        if(url.pathname==='/api/bounty/settings'){response(res,200,{ok:true,...bounty.configure(input||{})});return;}
        if(url.pathname==='/api/bounty/start'){if(boss.active())throw new Error('Finish the Dreadnought fight first.');if(prospect.run)throw new Error('Finish the Prospect Run first.');if(battleship.game)throw new Error('Finish the Battleship battle first.');response(res,200,{ok:true,...bounty.start({practice:input?.practice===true})});return;}
        if(url.pathname==='/api/bounty/stop'){response(res,200,{ok:true,...bounty.stop()});return;}
        response(res,404,{message:'Not found.'});
      }catch(e){response(res,400,{message:e.message||'That did not work.'});}
      return;
    }
    if(url.pathname==='/api/battleship/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');{const up=stage.mode(...stageState())==='battleship',o=battleship.overlay();response(res,200,up&&!fromStage(req)?{serverAt:o.serverAt,battle:null,stage:true,version:VERSION}:{...o,stage:up,version:VERSION});}return;} // OBS overlay; the standalone source steps aside while the stage shows the game
    if(url.pathname.startsWith('/api/battleship')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Battleship.'});return;} // only the streamer can start a battle
      if(url.pathname==='/api/battleship'&&req.method==='GET'){response(res,200,{...battleship.view(),ticketGrants:ticketGranter.view(),ticketAction:await actionStatus('Voyager - Ticket Giveaway'),connected:bot.status.connected});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,8192);
        if(url.pathname==='/api/battleship/settings'){response(res,200,{ok:true,...battleship.configure(input||{})});return;}
        if(url.pathname==='/api/battleship/start'){if(boss.active())throw new Error('Finish the Dreadnought fight first.');if(prospect.run)throw new Error('Finish the Prospect Run first.');if(bounty.hunt)throw new Error('Finish the Bounty Hunt first.');if(race.race)throw new Error('Finish the Slipstream Race first.');response(res,200,{ok:true,...battleship.start({practice:input?.practice===true})});return;}
        if(url.pathname==='/api/battleship/stop'){response(res,200,{ok:true,...battleship.stop()});return;}
        response(res,404,{message:'Not found.'});
      }catch(e){response(res,400,{message:e.message||'That did not work.'});}
      return;
    }
    if(url.pathname==='/api/doorframe/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,doorframe.overlay());return;} // OBS overlay; never says which command is right while a vote is open
    if(url.pathname.startsWith('/api/doorframe')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Doorframe.'});return;} // starting a round needs the control token: only the streamer can
      if(url.pathname==='/api/doorframe'&&req.method==='GET'){response(res,200,{...doorframe.view(),connected:bot.status.connected});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,65536);
        if(url.pathname==='/api/doorframe/settings'){response(res,200,{ok:true,...doorframe.configure(input||{})});return;}
        if(url.pathname==='/api/doorframe/start'){response(res,200,{ok:true,...doorframe.start()});return;}
        if(url.pathname==='/api/doorframe/stop'){response(res,200,{ok:true,...doorframe.stop()});return;}
      }catch(e){response(res,400,{message:e.message});return;}
      response(res,404,{message:'Not found.'});return;}
    if(url.pathname==='/api/requests/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,requests.overlay());return;} // OBS alert: names and labels only
    if(url.pathname==='/api/requests/latest'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,requests.latest());return;} // the in-app alert: a name and a label
    if(url.pathname.startsWith('/api/requests')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Viewer requests.'});return;}
      if(url.pathname==='/api/requests'&&req.method==='GET'){response(res,200,{...requests.view(),calls:gameCalls.view(),connected:bot.status.connected});return;}
      if(url.pathname==='/api/requests/log'&&req.method==='GET'){response(res,200,{csv:requests.csv(),...requests.history({q:url.searchParams.get('q')||'',limit:2000})});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,65536);
        if(url.pathname==='/api/requests/calls'){if(input?.testAnnounce===true){const v=gameCalls.view(),g=v.games.filter(x=>x.enabled&&x.gameOn).slice(0,1);requests.announce({games:g.map(x=>({label:x.label,command:v.settings.chat?x.words[0]:''})),website:v.settings.website,seconds:v.settings.announceSeconds,test:true});response(res,200,{ok:true,calls:v});return;}
          if(input?.clearQueue===true){response(res,200,{ok:true,calls:gameCalls.clearQueue()});return;}
          /* 3.4.2: the app overrides. Make every game ready now also ends the Versus arena's own recharge. */
          if(input?.reset===true&&!(typeof input.game==='string'&&input.game)&&game.cooldownUntil>Date.now()){try{game.onCooldown(0);game.cooldownUntil=0;game.note('Arena recharge cleared from Voyager Control. A battle can be called now.','system');}catch{}}
          response(res,200,{ok:true,calls:input?.reset===true?gameCalls.reset(typeof input.game==='string'?input.game:''):gameCalls.configure(input||{})});return;}
        if(url.pathname==='/api/requests/settings'){response(res,200,{ok:true,...requests.configure(input||{})});return;}
        if(url.pathname==='/api/requests/mark'){response(res,200,{ok:true,...requests.mark(String(input?.id||''),String(input?.status||''))});return;}
        if(url.pathname==='/api/requests/test'){response(res,200,{ok:true,...requests.test(String(input?.key||''))});return;}
        if(url.pathname==='/api/requests/option'){response(res,200,{ok:true,...requests.toggle(String(input?.key||''),input?.enabled===true)});return;}
        if(url.pathname==='/api/requests/log/clear'){response(res,200,{ok:true,...requests.clearLog()});return;}
        if(url.pathname==='/api/requests/clear'){response(res,200,{ok:true,...requests.clear()});return;}
        if(url.pathname==='/api/requests/check'){await requests.poll();response(res,200,{ok:true,...requests.view()});return;}
      }catch(e){response(res,400,{message:e.message});return;}
      response(res,404,{message:'Not found.'});return;}
    if(url.pathname==='/api/intel/panel'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,intel.panel());return;} // OBS panel: public-safe (no keys, no tokens)
    if(url.pathname.startsWith('/api/intel')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › SC Intel.'});return;}
      if(url.pathname==='/api/intel'&&req.method==='GET'){response(res,200,{...intel.view(),connected:bot.status.connected,action:await actionStatus('Voyager - Medals')});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,65536);
        if(url.pathname==='/api/intel/settings'){response(res,200,{ok:true,...intel.configure(input||{})});return;}
        if(url.pathname==='/api/intel/deals'){response(res,200,{ok:true,...intel.setDeals(input?.deals||[])});return;}
        if(url.pathname==='/api/intel/refresh'){response(res,200,{ok:true,...await intel.refresh()});return;}
        if(url.pathname==='/api/intel/say'){const kind=String(input?.kind||'');const text=intel.reply(kind);if(!text){response(res,400,{message:'Unknown command.'});return;}const r=await runActionResult('Voyager - Medals',{medalSay:text.slice(0,450),medalSayPlatform:''});response(res,r.ok?200:400,{ok:r.ok,message:r.message,text});return;}
      }catch(e){response(res,400,{message:e.message});return;}
      response(res,404,{message:'Not found.'});return;}
    if(url.pathname==='/api/stage/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,stage.overlay(...stageState()));return;}
    if(url.pathname.startsWith('/api/stage')||url.pathname.startsWith('/api/rotation')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Voyager Dreadnought.'});return;}
      if(url.pathname==='/api/stage'&&req.method==='GET'){response(res,200,{...stage.view(),connected:bot.status.connected,action:await actionStatus('Voyager - Dreadnought Stage')});return;}
      if(url.pathname==='/api/rotation'&&req.method==='GET'){response(res,200,{...rotation.view(),connected:bot.status.connected,action:await actionStatus('Voyager - Dreadnought Stage'),stageUp:!!stage.mode(...stageState())});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,65536);
        if(url.pathname==='/api/stage/settings'){response(res,200,{ok:true,...stage.configure(input||{})});return;}
        if(url.pathname==='/api/rotation/settings'){response(res,200,{ok:true,...rotation.configure(input||{})});return;}
        if(url.pathname==='/api/rotation/test'){const name=String(input?.name||'').trim();if(!name){response(res,400,{message:'Name the source.'});return;}const r=await rotation.test(name,input?.show!==false);response(res,r?.ok===false?502:200,{ok:r?.ok!==false,message:r?.message||''});return;}
        if(url.pathname==='/api/stage/force'){response(res,200,{ok:true,...stage.force(input?.seconds,input?.mode),...stage.view()});return;}
        if(url.pathname==='/api/stage/cue'){const r=await stage.resend(...stageState());response(res,200,{ok:true,cue:r||stage.cue.last,...stage.view()});return;}
      }catch(e){response(res,400,{message:e.message});return;}
      response(res,404,{message:'Not found.'});return;}
    if(url.pathname.startsWith('/api/community')||url.pathname.startsWith('/api/finance')||url.pathname==='/api/points/back-pay'){ // 3.27.0: finance and back-pay share this block (3.26.1 left back-pay unreachable)
      if(!community){response(res,404,{message:'Missions and seasons need the full Voyager Control package.'});return;}
      // The OBS panel reads this without the control token (local only, no member keys), like /api/live-overlay.
      if(url.pathname==='/api/community/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');sourceSeen.community=Date.now();response(res,200,{...community.overlay(),stage:stage.active(...stageState())});return;}
      if(!validToken(req)){response(res,403,{message:'Open the local Missions or Seasons page.'});return;}
      if(url.pathname==='/api/community/points-check'&&req.method==='GET'){response(res,200,{ok:true,...pointsAudit.view()});return;}
      if(url.pathname==='/api/community/mvp-correction'&&req.method==='GET'){try{response(res,200,{ok:true,connected:bot.status.connected,...await mvpFix.plan()});}catch(e){response(res,200,{ok:false,message:e?.message||'Could not read the Points Ledger.',rows:[]});}return;}
      if(url.pathname==='/api/community/tier-credit'&&req.method==='GET'){response(res,200,{ok:true,connected:bot.status.connected,...tierCredit.view()});return;}
      if(url.pathname==='/api/finance'&&req.method==='GET'){response(res,200,{ok:true,connected:bot.status.connected,...finance.view()});return;}
      if(url.pathname==='/api/finance/export'&&req.method==='GET'){response(res,200,{ok:true,csv:finance.csv()});return;}
      if(url.pathname==='/api/points/back-pay'&&req.method==='GET'){response(res,200,{ok:true,connected:bot.status.connected,...backPay.view()});return;}
      if(url.pathname==='/api/community/lost-credit'&&req.method==='GET'){try{response(res,200,{ok:true,connected:bot.status.connected,...await lostFix.plan()});}catch(e){response(res,200,{ok:false,message:e?.message||'Could not read the Points Ledger.',rows:[]});}return;}
      if(url.pathname==='/api/community/tier-correction'&&req.method==='GET'){try{response(res,200,{ok:true,connected:bot.status.connected,...await tierFix.plan()});}catch(e){response(res,200,{ok:false,message:e?.message||'Could not read the Points Ledger.',rows:[]});}return;}
      if(url.pathname==='/api/community'&&req.method==='GET'){community.roll(Date.now());response(res,200,{...community.view(),sourceAt:sourceSeen.community,autoPay:payer?.view()||null,youtube:youtubeSubs?.view()||null,ticketGrants:ticketGranter.view()});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{
        const input=await body(req,['/api/community/members','/api/community/support'].includes(url.pathname)?8*1024*1024:65536);
        if(url.pathname==='/api/community/members'){community.receive(input?.members);response(res,200,{ok:true});return;}
        if(url.pathname==='/api/community/support'){community.receiveSupport(input?.support);response(res,200,{ok:true});return;}
        if(url.pathname==='/api/community/import'){const C=community.constructor;if(input?.action==='parse'){response(res,200,{ok:true,rows:C.parseSupportText(String(input.text||''))});return;}if(input?.action==='clear'){response(res,200,{ok:true,...community.clearImport()});return;}response(res,200,{ok:true,...community.importSupport(input||{})});return;}
        if(url.pathname==='/api/community/explain'){response(res,200,{ok:true,...community.explain(String(input?.query||''))});return;}
        if(url.pathname==='/api/community/missions'){response(res,200,{ok:true,...community.setMissions(input?.missions)});return;}
        if(url.pathname==='/api/community/season'){try{response(res,200,{ok:true,...(input?.action==='end'?community.endSeason():input?.action==='start'?community.startSeason(input):community.configureSeason(input||{}))});}catch(e){response(res,400,{ok:false,message:e.message});}return;}
        if(url.pathname==='/api/community/youtube'){const v=youtubeSubs.configure(input||{});if(input?.read===true||input?.apiKey||input?.channel!==undefined){youtubeSubs.triedAt=0;await youtubeSubs.tick({wanted:true});}response(res,200,{ok:true,youtube:youtubeSubs.view()});return;}
        if(url.pathname==='/api/community/goal-tickets'){response(res,200,{ok:true,...community.queueYoutubeTickets(String(input?.id||''),true)});return;}
        if(url.pathname==='/api/community/panel'){response(res,200,{ok:true,panel:community.setPanel(input||{})});return;}
        if(url.pathname==='/api/community/payout'){response(res,200,community.recordPayout(input||{}));return;}
        if(url.pathname==='/api/community/points-check/run'){const r=await pointsAudit.run();response(res,200,{ok:true,report:r,...pointsAudit.view()});return;}
        if(url.pathname==='/api/community/points-check/settings'){response(res,200,{ok:true,...pointsAudit.configure(input||{})});return;}
        if(url.pathname==='/api/community/mvp-correction-balances'){response(res,200,{ok:true,adjusted:await correctionOnBalances()});return;}
        if(url.pathname==='/api/community/mvp-correction'){if(!bot.status.connected&&(await mvpFix.plan()).toTake>0)throw new Error('Voyager is not connected to Streamer.bot, so the Points Ledger cannot be reached.');if(input?.confirm!=='REMOVE')throw new Error('Not confirmed.');response(res,200,await mvpFix.apply({lifetime:input?.lifetime!==false}));return;}
        if(url.pathname==='/api/community/tier-credit'){if(input?.add)tierCreditAdd(input.add);else tierCredit.configure(input||{});await tierCredit.tick();tierCreditBoard();response(res,200,{ok:true,...tierCredit.view()});return;}
        if(url.pathname==='/api/finance/settings'){finance.configure(input||{});response(res,200,{ok:true,...finance.view()});return;}
        if(url.pathname==='/api/finance/income'){finance.addIncome(input||{});response(res,200,{ok:true,...finance.view()});return;}
        if(url.pathname==='/api/finance/expense'){finance.addExpense(input||{});response(res,200,{ok:true,...finance.view()});return;}
        if(url.pathname==='/api/finance/amend'){finance.amend(String(input?.id||''),input||{});response(res,200,{ok:true,...finance.view()});return;}
        if(url.pathname==='/api/finance/remove'){finance.remove(String(input?.id||''));response(res,200,{ok:true,...finance.view()});return;}
        if(url.pathname==='/api/points/back-pay'){if(input?.confirm!=='QUEUE')throw new Error('Not confirmed.');await backPay.add(input);void backPayAuto();response(res,200,{ok:true,...backPay.view()});return;}
        if(url.pathname==='/api/community/lost-credit'){if(!bot.status.connected)throw new Error('Voyager is not connected to Streamer.bot, so the Points Ledger cannot be reached.');if(input?.confirm!=='PAY')throw new Error('Not confirmed.');response(res,200,await lostFix.apply());return;}
        if(url.pathname==='/api/community/tier-correction'){if(!bot.status.connected&&(await tierFix.plan()).toTake>0)throw new Error('Voyager is not connected to Streamer.bot, so the Points Ledger cannot be reached.');if(input?.confirm!=='REMOVE')throw new Error('Not confirmed.');const out=await tierFix.apply({lifetime:input?.lifetime!==false});try{await correctionOnBalances();}catch{}response(res,200,out);return;}
        if(url.pathname==='/api/community/autopay'){response(res,200,{ok:true,autoPay:payer?payer.configure(input||{}):null});return;}
        // 3.11.0: Pay all owed now runs in the host's one guarded queue (the pages no longer pay through their own connection).
        if(url.pathname==='/api/community/pay-now'){if(!payer)throw new Error('The Points Ledger is not available.');const r=payer.payNow({connected:bot.status.connected,scope:['boss'].includes(input?.scope)?input.scope:''});response(res,200,{...r,autoPay:payer.view()});return;}
        response(res,404,{message:'Not found.'});
      }catch(e){response(res,400,{ok:false,message:e.message});}
      return;
    }
    if(url.pathname==='/api/settings/connection'){
      if(!hasControl){response(res,404,{message:'Settings need the full Voyager Control package.'});return;}
      if(!validToken(req)){response(res,403,{message:'Open the local Settings page.'});return;}
      const target=userFilesDir?join(userFilesDir,'config.js'):resolve(controlRoot,'config.js');
      const current=async()=>{try{return await readFile(target,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;return readFile(resolve(controlRoot,'config.js'),'utf8');}};
      if(req.method==='GET'){try{response(res,200,{...readConnection(await current()),file:target});}catch(e){response(res,500,{message:e.message});}return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const next=updateConnection(await current(),await body(req,4096));if(userFilesDir)await mkdir(userFilesDir,{recursive:true});const tmp=target+'.tmp';await writeFile(tmp,next);await rename(tmp,target);response(res,200,{ok:true,...readConnection(next),file:target});}
      catch(e){response(res,400,{ok:false,message:e.message});}
      return;
    }
    if(url.pathname.startsWith('/api/public-site')||url.pathname.startsWith('/public/')||url.pathname==='/public'){
      if(!publicSite){response(res,404,{message:'The public website needs the full Voyager Control package.'});return;}
      const json=req.headers['content-type']?.startsWith('application/json');
      if(url.pathname==='/public'){res.writeHead(302,{Location:'/public/'});res.end();return;}
      const proofMatch=/^\/public\/proofs\/([a-z0-9]{1,16})\.json$/i.exec(url.pathname);
      if(proofMatch&&req.method==='GET'){const p=publicSite.proof(proofMatch[1]);if(!p){response(res,404,{message:'No proof for that giveaway.'});return;}res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(p));return;}
      if(url.pathname==='/public/live.json'&&req.method==='GET'){const c=publicSite.liveFile();if(!c){response(res,404,{message:'The live board is off or there is no stream yet.'});return;}res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(c);return;}
      if(url.pathname==='/public/crew.json'&&req.method==='GET'){const c=publicSite.crewFile();if(!c){response(res,404,{message:'The crew lookup is off.'});return;}res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(c);return;}
      if(url.pathname==='/public/feed.json'&&req.method==='GET'){if(!publicSite.feed)publicSite.rebuild();res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*'});res.end(publicSite.feedJson);return;}
      if(url.pathname.startsWith('/public/')&&req.method==='GET'){
        const assets={'':'site/viewer/index.html','index.html':'site/viewer/index.html','fair-draw.js':'site/viewer/fair-draw.js','assets/voyager.png':'brand-assets/voyager.png','assets/icon.png':'desktop/build/icon.png','assets/Rajdhani-600.ttf':'brand-assets/Rajdhani-600.ttf','assets/Rajdhani-700.ttf':'brand-assets/Rajdhani-700.ttf','assets/SpaceGrotesk-var.woff2':'brand-assets/SpaceGrotesk-var.woff2','assets/Inter-var.woff2':'brand-assets/Inter-var.woff2','manifest.webmanifest':'site/viewer/manifest.webmanifest','sw.js':'site/viewer/sw.js','companion.js':'site/viewer/companion.js','card-template.js':'Voyager_Versus/dist/card-template.mjs','brand/voyager.png':'brand-assets/voyager.png'};
        const name=url.pathname.slice('/public/'.length);if(!Object.hasOwn(assets,name)){response(res,404,{message:'File not found.'});return;}
        const file=resolve(controlRoot,assets[name]),bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Length':bytes.length});res.end(bytes);return;
      }
      if(!validToken(req)){response(res,403,{message:'Open the local Public website page.'});return;}
      if(url.pathname==='/api/public-site'&&req.method==='GET'){response(res,200,publicSite.view());return;}
      if(!json||req.method!=='POST'){response(res,405,{message:'Method not allowed.'});return;}
      if(url.pathname==='/api/public-site/feed'){const r=publicSite.receive(await body(req,2*1024*1024));response(res,200,{ok:true,feed:r.feed,status:publicSite.view()});return;}
      if(url.pathname==='/api/public-site/settings'){try{response(res,200,{ok:true,...await publicSite.configure(await body(req,32768))});}catch(e){response(res,400,{ok:false,message:e.message});}return;}
      if(url.pathname==='/api/public-site/publish-now'){await body(req);if(!publicSite.view().upload.enabled){response(res,400,{ok:false,message:'Turn on publishing and add the repository and token first.'});return;}publicSite.rebuild();await publicSite.push();const v=publicSite.view();response(res,200,{ok:!v.upload.lastError,message:v.upload.lastError||'Published. The public site shows it within about 5 minutes.',status:v});return;}
      response(res,404,{message:'Not found.'});return;
    }
    if(url.pathname==='/api/cards/ranks/overlay'&&req.method==='GET'){res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');response(res,200,{...cards.rankOverlay(),stage:stage.active(...stageState())});return;}
    if(url.pathname==='/api/cards/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,cards.overlay());return;}
    if(url.pathname.startsWith('/api/cards')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Membership cards.'});return;}
      if(url.pathname==='/api/cards/ranks'&&req.method==='GET'){response(res,200,cards.ranksView());return;}
      if(url.pathname==='/api/cards/lifetime/find'&&req.method==='GET'){response(res,200,{members:cards.findMembers(url.searchParams.get('q')||'')});return;}
      if(url.pathname==='/api/cards'&&req.method==='GET'){response(res,200,{...cards.view(),connected:bot.status.connected,action:await actionStatus('Voyager - Membership Card'),lastChatAt,otherChat:bot.otherChat});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{
        const input=await body(req,65536);
        if(url.pathname==='/api/cards/lifetime'){const key=String(input?.key||''),v=cards.correctLifetime(key,input?.value??null);publicSite?.refreshCrew?.();response(res,200,{ok:true,...v,member:cards.memberLife(key)});return;}
        if(url.pathname==='/api/cards/settings'){response(res,200,{ok:true,...cards.configure(input||{})});return;}
        if(url.pathname==='/api/cards/preview'){const item=cards.preview(input||{});response(res,200,{ok:true,id:item.id});return;}
        response(res,404,{message:'Not found.'});
      }catch(e){response(res,400,{ok:false,message:e.message});}
      return;
    }
    if(url.pathname==='/api/moments/overlay'&&req.method==='GET'){res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');response(res,200,{...moments.overlay(),stage:stage.active(...stageState())});return;}
    if(url.pathname.startsWith('/api/moments')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › On-screen moments.'});return;}
      if(url.pathname==='/api/moments'&&req.method==='GET'){response(res,200,{...moments.view(),connected:bot.status.connected,hypeEvents:bot.hypeSubscribed});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{const input=await body(req,65536);
        if(url.pathname==='/api/moments/settings'){response(res,200,{ok:true,...moments.configure(input||{})});return;}
        if(url.pathname==='/api/moments/element'){response(res,200,{ok:true,...moments.setElement(String(input?.key||''),input?.on===true)});return;}
        if(url.pathname==='/api/moments/test'){const ev=moments.test(String(input?.kind||''));response(res,200,{ok:true,event:ev});return;}
        if(url.pathname==='/api/moments/surge'){if(input?.action==='start')moments.startSurge('manual');else moments.clearSurge();response(res,200,{ok:true,...moments.view()});return;}
        response(res,404,{message:'Not found.'});}
      catch(e){response(res,400,{ok:false,message:e.message});}
      return;}
    if(url.pathname==='/api/medals/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,medals.overlay());return;}
    if(url.pathname.startsWith('/api/medals')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Medals.'});return;}
      if(url.pathname==='/api/medals'&&req.method==='GET'){response(res,200,{...medals.view(),action:medalsAction,connected:bot.status.connected});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{
        const input=await body(req,65536);
        if(url.pathname==='/api/medals/settings'){response(res,200,{ok:true,...medals.configure(input||{})});return;}
        if(url.pathname==='/api/medals/preview'){response(res,200,{ok:true,toast:medals.preview()});return;}
        if(url.pathname==='/api/medals/sync'){await medalSync();medalTick();response(res,200,{ok:true,action:medalsAction});return;}
        response(res,404,{message:'Not found.'});
      }catch(e){response(res,400,{ok:false,message:e.message});}
      return;
    }
    // Goal FX overlay poll (no token: it only carries queued test plays) and the Streamer.bot actions page.
    // Camera frame overlay (2.20.55): the fleet alert queue and camera state, so the frame can follow the camera from any browser source.
    if(url.pathname==='/api/fleet/overlay'&&req.method==='GET'){res.setHeader('Access-Control-Allow-Origin','*');const st=fleetState?.state;
      response(res,200,{serverAt:Date.now(),fleetAt:fleetState?.at||0,connected:bot.status.connected,hostCue:fleetCamera.view(),
        state:st?{enabled:st.enabled!==false,queue:(st.queue||[]).filter(e=>e&&e.status==='queued').map(e=>({id:e.id,stage:e.stage,startAt:Number(e.startAt),endAt:Number(e.endAt)})),camera:st.camera||null,cameraLast:st.cameraLast||null}:null});return;}
    // 3.17.0 Support alerts: the saved look of the slim alert line, with what the card may add from the rest of Voyager
    // (a running crew surge, the points rates the surge uses, the next subathon giveaway). Read by the OBS overlay.
    // 3.19.0: the rank insignia artwork (sleeve lace), for the promotion ceremony in the glass style
    if(url.pathname==='/api/ranks/insignia'&&req.method==='GET'){res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','max-age=3600');response(res,200,{order:['mid','aslt','slt','lt','lcdr','cdr','capt','cdre','radm','vadm','adml','af'],insignia:RANK_INSIGNIA});return;}
    if(url.pathname==='/api/fleet/look'&&req.method==='GET'){res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');
      const sg=moments.surge(),ss=moments.settings.surge;let sub=null,party=false;try{const o=subathon.overlay();if(o.on&&!o.ended){party=subathon.settings.alerts!==false;const n=(o.stops||[]).find(x=>x.id===o.next);if(n)sub={total:o.total,target:n.target,name:n.name,prize:n.prize,counts:o.counts,bitsPer:o.bitsPer};}}catch{}
      response(res,200,{serverAt:Date.now(),...fleetLook.view(),surge:{active:!!sg.active,multiplier:sg.bonus||0,label:sg.label},rates:{gift:Number(ss.pointsPerGift)||0,bit:Number(ss.pointsPerBit)||0},subathon:sub,party,test:fleetTest&&Date.now()-fleetTest.at<8000?fleetTest:null});return;}
    if(url.pathname==='/api/fleet/look'&&req.method==='POST'){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Support alerts.'});return;}
      const input=await body(req,16384);response(res,200,{ok:true,...(input?.reset===true?fleetLook.reset():fleetLook.save(input?.look||{}))});return;}
    if(url.pathname==='/api/goalfx/overlay'&&req.method==='GET'){res.setHeader('Access-Control-Allow-Origin','*');response(res,200,actions.goalOverlay(url.searchParams.get('since')));return;}
    if(url.pathname.startsWith('/api/streamerbot')||url.pathname==='/api/goalfx/control'){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Streamer.bot actions.'});return;}
      if(url.pathname==='/api/streamerbot'&&req.method==='GET'){const list=await actions.actions(url.searchParams.has('refresh'));response(res,200,{...list,...actions.view()});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      const input=await body(req,16384);
      if(url.pathname==='/api/streamerbot/run'){const r=await actions.run(input||{});response(res,200,{...r,...actions.view()});return;}
      if(url.pathname==='/api/goalfx/control'){const r=actions.goalFx(input||{});response(res,r.ok?200:400,{...r,...actions.view()});return;}
      response(res,404,{message:'Unknown Streamer.bot request.'});return;
    }
    if(url.pathname==='/api/boss/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');{const b=boss.overlay();response(res,200,{...b,relay:engage.relayView(),stage:stage.active(b)});}return;}
    if(url.pathname==='/api/engage/quiz/board'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');response(res,200,engage.quizBoard(Number(url.searchParams.get('rows'))||10));return;} // OBS panel: names and scores only
    // 3.20.0 Squadron war: scores, settings and the buttons on Chat engagement › Squadrons
    if(url.pathname.startsWith('/api/squadron-war')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Chat engagement.'});return;}
      if(url.pathname==='/api/squadron-war'&&req.method==='GET'){response(res,200,war.view());return;}
      if(req.method==='POST'){const input=await body(req,65536);
        try{
          if(url.pathname==='/api/squadron-war/settings'){response(res,200,{ok:true,...war.configure(input||{})});return;}
          if(url.pathname==='/api/squadron-war/settle'){const r=war.settle();response(res,200,{ok:true,result:r,...war.view()});return;}
          if(url.pathname==='/api/squadron-war/test'){war.test();response(res,200,{ok:true,...war.view()});return;}
          if(url.pathname==='/api/squadron-war/show'){war.showFor(Math.max(0,Math.min(3600,Number(input?.seconds)||60)));response(res,200,{ok:true,...war.view()});return;}
          if(url.pathname==='/api/squadron-war/reset-night'){response(res,200,{ok:true,...war.resetNight()});return;}
        }catch(e){response(res,400,{message:e.message});return;}}
      response(res,404,{message:'Not found.'});return;}
    if(url.pathname==='/api/engage/overlay'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');const inStage=url.searchParams.get('stage')==='1';if(!inStage)sourceSeen.engage=Date.now();response(res,200,{...engage.overlay({always:inStage}),war:inStage?null:war.overlay({busy:gameBusy()}),stage:stage.active(...stageState())});return;}
    if(url.pathname.startsWith('/api/engage')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control › Chat engagement.'});return;}
      if(url.pathname==='/api/engage'&&req.method==='GET'){response(res,200,{...engage.view(),sourceAt:sourceSeen.engage,connected:bot.status.connected,medalsAction:await actionStatus('Voyager - Medals'),lastChatAt,otherChat:bot.otherChat});return;}
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){response(res,405,{message:'Method not allowed.'});return;}
      try{
        const input=await body(req,262144)||{};
        if(url.pathname==='/api/engage/settings'){response(res,200,{ok:true,...engage.configure(input)});return;}
        if(url.pathname==='/api/engage/quiz/board/reset'){engage.resetQuizBoard();response(res,200,{ok:true,...engage.view()});return;}
        if(url.pathname==='/api/engage/quiz/ask'){engage.ask(input.id||'');response(res,200,{ok:true,...engage.view()});return;}
        if(url.pathname==='/api/engage/quiz/round'){{const on=gameBusy();if(on)throw new Error(on+' is running. Start the quiz round when it has finished.');}engage.startRound({});response(res,200,{ok:true,...engage.view()});return;}
        if(url.pathname==='/api/engage/quiz/cancel'){engage.cancelQuiz();response(res,200,{ok:true,...engage.view()});return;}
        if(url.pathname==='/api/engage/quiz/bank'){engage.setBank(input.bank);response(res,200,{ok:true,...engage.view()});return;}
        if(url.pathname==='/api/engage/quiz/starters'){engage.loadStarters();response(res,200,{ok:true,...engage.view()});return;}
        if(url.pathname==='/api/engage/log'){engage.moderateLog(String(input.id||''),input);response(res,200,{ok:true,...engage.view()});return;}
        if(url.pathname==='/api/engage/panel'){engage.showPanel(Number(input.seconds)||0);response(res,200,{ok:true,...engage.view()});return;}
        // 2.20.35: start a new stream by hand. Everyone can !report again, squadron chat caps, arrival cards and
        // Captain's Log allowances reset. Points already earned or owed are untouched.
        if(url.pathname==='/api/engage/stream/new'){engage.newStream(); // 2.27.1: the button clears the !report muster again (everyone can report afresh)
          response(res,200,{ok:true,...engage.view()});return;}
        response(res,404,{message:'Not found.'});
      }catch(e){response(res,400,{ok:false,message:e.message});}
      return;
    }
    if(url.pathname.startsWith('/api/boss')){
      if(!validToken(req)){response(res,403,{message:'Open Voyager Control to run the Dreadnought.'});return;}
      if(url.pathname==='/api/boss'&&req.method==='GET'){response(res,200,{...boss.view(),ticketGrants:ticketGranter.view(),ticketAction:await actionStatus('Voyager - Ticket Giveaway'),connected:bot.status.connected,action:await actionStatus('Voyager - Dreadnought'),lastChatAt,otherChat:bot.otherChat});return;}
      if(url.pathname==='/api/boss/control'&&req.method==='POST'){
        if(!req.headers['content-type']?.startsWith('application/json')){response(res,403,{message:'Invalid request.'});return;}
        const {action,value}=await body(req);
        try{
          if(['call','demo'].includes(action)&&!['lobby','result'].includes(game.phase))throw new Error('Finish the Voyager Versus battle first.');
          if(action==='test'){const ok=await runAction('Voyager - Dreadnought',{bossSay:'✅ Voyager Dreadnought is connected. When the boss is called, type !join to board and !fire to attack.'}).catch(()=>false);
            if(!ok)throw new Error(bot.status.connected?'Streamer.bot has no enabled action named exactly "Voyager - Dreadnought".':'Voyager is not connected to Streamer.bot. Connect it in Voyager Versus › Stream setup.');
            response(res,200,{ok:true,message:'Test message sent: check your chat.'});return;}
          const r=action==='call'?boss.call():action==='demo'?boss.call({demo:true,by:'Preview'}):action==='start'?boss.start():action==='cancel'?boss.cancel():action==='settings'?boss.configure(value||{}):null;
          if(!r)throw new Error('Unknown Dreadnought action.');
          response(res,200,{ok:true,...r});
        }catch(e){response(res,400,{ok:false,message:e.message});}
        return;
      }
      response(res,404,{message:'Not found.'});return;
    }
    if(url.pathname==='/api/live-overlay'&&req.method==='GET'){response(res,200,liveOverlay.snapshot());return;}
    if(['/api/live-overlay/feed','/api/live-overlay/settings'].includes(url.pathname)&&req.method==='POST'){
      if(!validToken(req)||!req.headers['content-type']?.startsWith('application/json')){response(res,403,{message:'Open the local Live dashboard to update the overlay.'});return;}
      const input=await body(req);response(res,200,url.pathname.endsWith('/feed')?liveOverlay.publish(input):await liveOverlay.configure(input));return;
    }
    if(url.pathname==='/api/events'&&req.method==='GET'){
      if(clients.size>=20){response(res,429,{message:'Too many connected views.'});return;}
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive'});
      res.write('data: '+JSON.stringify(packet())+'\n\n');clients.add(res);sources.stream(req,res);req.on('close',()=>clients.delete(res));return;
    }
    if(url.pathname==='/api/state'&&req.method==='GET'){response(res,200,packet());return;}
    if(url.pathname==='/api/control'&&req.method==='POST'){
      if(!validToken(req)||!req.headers['content-type']?.startsWith('application/json')){response(res,403,{message:'Open the local control panel to send commands.'});return;}
      const {type,value}=await body(req);let result;
      if(type==='connect'){bot.connect(value||{});result={ok:true,message:'Connecting to Streamer.bot…'};}
      // Home page "Connect chat" (2.20.43): the address and password saved in Settings (config.js), read on the host.
      else if(type==='connect_saved'){
        if(!hasControl)result={ok:false,message:'Connecting with saved settings needs the full Voyager Control package.'};
        else{try{const target=userFilesDir?join(userFilesDir,'config.js'):resolve(controlRoot,'config.js');let text;try{text=await readFile(target,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;text=await readFile(resolve(controlRoot,'config.js'),'utf8');}
          const saved=savedConnection(text);bot.connect(saved);result={ok:true,message:'Connecting to Streamer.bot at '+saved.url+(saved.password?'':' (no password saved)')+'…'};}
          catch(e){result={ok:false,message:e.message};}}
      }
      else if(type==='disconnect'){bot.disconnect();result={ok:true};}
      else if(type==='new_stream'){
        if(value?.confirm!==true)result={ok:false,message:'Confirm that you are starting a new stream.'};
        else if(game.phase!=='lobby'||game.queue.length||game.matches.length||game.invites.length)result={ok:false,message:'Finish the active battle and clear waiting entries before starting a new stream.'};
        else {result=entries.newStream();economy.update(d=>d.availability=null);game.note(result.message);}
      }
      else if(type==='ready_alert_test')result=announcements.preview();
      else if(type==='open_arena')result=openArena();
      // 3.10.3: Reset Versus. Clears the arena, drops the stage's hold on the last battle, and sends the stage-off cue to Streamer.bot again.
      else if(type==='reset'){result=game.control('reset');try{stage.release();const cue=await stage.resend(...stageState());result.stage=cue?.message||stage.cue.last?.message||'';}catch(e){result.stage='Stage: '+e.message;}if(result.stage)result.message+=' Stage: '+result.stage;}
      else if(type==='rewards_check'){try{result=await rewards.checkAction();}catch(e){result={ok:false,message:e.message};}}
      else if(type==='rewards_preview'){try{result=await rewards.previewRepair();}catch(e){result={ok:false,message:e.message};}}
      else if(type==='rewards_apply'){try{result=await rewards.applyRepair(value?.planId);}catch(e){result={ok:false,message:e.message};}}
      else if(type==='rewards_resolve'){try{result=await rewards.resolveUnpaid(value||{});}catch(e){result={ok:false,message:e.message};}}
      else if(type==='command')result={ok:false,message:'Live games accept commands only from Twitch chat. Type !versus there, or open the separate training preview.'};
      else result=game.control(type,value);
      response(res,200,result);return;
    }
    if(req.method!=='GET'&&req.method!=='HEAD'){response(res,405,{message:'Method not allowed.'});return;}
    let pathname=decodeURIComponent(url.pathname);const inControl=pathname.startsWith('/control/');
    if(inControl&&!hasControl){response(res,404,{message:'Voyager Control is not bundled with this installation.'});return;}
    const staticRoot=inControl?controlRoot:dist;
    if(inControl)pathname=pathname.slice('/control'.length);
    const filename=resolve(staticRoot,'.'+(pathname==='/'?(inControl?'/Voyager_Stream_Deck.html':'/index.html'):pathname));
    if(!filename.startsWith(staticRoot+sep)||inControl&&filename.startsWith(resolve(controlRoot,'Voyager_Versus')+sep)&&!filename.startsWith(resolve(dist,'vendor')+sep)||!Object.hasOwn(mime,extname(filename))){response(res,404,{message:'File not found.'});return;}
    let bytes;
    if(inControl&&userFilesDir&&userFiles.has(pathname.slice(1))){try{bytes=await readFile(join(userFilesDir,pathname.slice(1)));}catch{}}
    bytes??=await readFile(filename);const headers={'Content-Type':mime[extname(filename)],'Cache-Control':'no-cache','Content-Length':bytes.length};
    // Audio needs a known length and byte ranges for metadata and late-cue seeking.
    if(extname(filename)==='.wav'){
      headers['Accept-Ranges']='bytes';
      if(req.headers.range){
        const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        let start=range?.[1]?Number(range[1]):0,end=range?.[2]?Number(range[2]):bytes.length-1;
        if(range&&!range[1]&&range[2]){start=Math.max(0,bytes.length-Number(range[2]));end=bytes.length-1;}
        if(!range||(!range[1]&&!range[2])||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=bytes.length||end<start){res.writeHead(416,{'Content-Range':'bytes */'+bytes.length});res.end();return;}
        end=Math.min(end,bytes.length-1);headers['Content-Range']=`bytes ${start}-${end}/${bytes.length}`;headers['Content-Length']=end-start+1;
        res.writeHead(206,headers);res.end(req.method==='HEAD'?undefined:bytes.subarray(start,end+1));return;
      }
    }
    res.writeHead(200,headers);res.end(req.method==='HEAD'?undefined:bytes);
  }catch(e){response(res,e.code==='ENOENT'?404:400,{message:e.code==='ENOENT'?'File not found.':e.message==='Invalid URL'?'Invalid WebSocket address.':'Request could not be processed. Check your inputs.'});}
});
let ticks=0,lastStatsAsk=0,lastPointsAsk=0;const timer=setInterval(()=>{
  try{boss.tick();}catch{}
  if(ticks%5===0)void fleetCamera.tick();
  if(ticks%2===0)void stage.tick(...stageState()).catch(()=>{});
  if(ticks%50===20)void ticketGranter.tick({connected:bot.status.connected}).catch(()=>{});
  if(ticks%50===40&&payer)void payer.tick({connected:bot.status.connected}).then(r=>{if(r&&(r.paid||r.failed))console.log('[auto-pay] '+r.paid+' paid, '+r.failed+' failed'+(r.message?' · '+r.message:''));}).catch(()=>{});
  if(ticks%300===7)void intel.tick().catch(()=>{});
  try{doorframe.tick();}catch{}
  try{prospect.tick();}catch{}
  try{bounty.tick();}catch{}
  try{race.tick();}catch{}if(ticks%5===2)raceSubs();
  try{battleship.tick();}catch{}
  try{raffle.tick();}catch{}
  if(ticks%5===4)try{subathon.tick();}catch{}
  if(ticks%5===2)try{awards.tick();}catch{}
  if(ticks%5===3)try{flight.tick();}catch{}
  if(ticks%50===7)void liveFeed.tick();if(ticks%50===31)void tierFixAuto().catch(()=>{});if(ticks%50===37)void lostFixAuto().catch(()=>{});if(ticks%50===41)void backPayAuto().catch(()=>{});if(ticks%50===43)void tierCredit.tick().then(tierCreditBoard).catch(()=>{}); // every 5 s: new ledger lines and ticket grants
  if(ticks%100===33)void requests.poll().catch(()=>{}); // every 10 s
  if(ticks%10===5)void rotation.tick({stageUp:!!stage.mode(...stageState()),connected:bot.status.connected}).catch(()=>{});
  if(ticks%20===0)try{moments.tick();}catch{}
  try{game.tick(.1);}catch{game.paused=true;game.note('Host storage error. Check the game folder before restarting.');}ticks++;
  // 2.21.8: the member snapshot from the Points Ledger (tiers, VIP / Emerald groups) every 10 minutes while connected, so cards and
  // the website carry the right ribbons without the Public website page having to be open.
  if(ticks%50===25&&bot.status.connected&&Date.now()-lastPointsAsk>600000){lastPointsAsk=Date.now();void runAction('Voyager - Points Ledger',{requestId:randomUUID(),pointsOperation:'snapshot'});}
  // 2.21.7: a live-subscriber goal needs Twitch's count: ask Stream Stats within seconds of connecting and every 5 minutes after (any dashboard's own request is heard too).
  if(ticks%50===0&&bot.status.connected&&Date.now()-lastStatsAsk>300000&&(community?.state.goals||[]).some(g=>g.metric==='activeSubs')){lastStatsAsk=Date.now();void runAction('Voyager - Stream Stats',{requestId:randomUUID(),includeSupport:'0'});}
  if(ticks%50===10&&youtubeSubs)void youtubeSubs.tick({wanted:(community?.state.goals||[]).some(g=>g.metric==='youtubeSubs')}).catch(()=>{});
  if(ticks%10===5){try{gameCalls.tick();}catch{}}
  if(ticks%10===0){try{engage.tick();engage.observePilots();}catch{}warTick();community?.roll(Date.now());void publicSite?.tick();void pilots.tick();void rewards.tick();void announcements.tick();void matchChat.tick();}
  // Medals: read the action's export every minute, work out medals every 30 s, post grouped chat lines.
  if(ticks%600===50)void medalSync();
  if(ticks%3000===1500)void pointsAudit.tick().catch(()=>{}); // every 5 minutes: checks a stream once it has ended
  if(ticks%300===0)medalTick();
  if(ticks%100===0&&bot.status.connected)medals.tickChat();
  if(ticks%300===150)rankTick();
  if(ticks%100===50&&bot.status.connected)cards.tickChat();
  if(ticks%300===0){for(const [key,t] of failures)if(Date.now()-t>120000)failures.delete(key);}
  const update='data: '+JSON.stringify(packet())+'\n\n';
  for(const client of clients){if(client.writableLength>1024*1024){client.destroy();clients.delete(client);}else client.write(update);}
},100);
server.on('error',err=>{console.error(err.code==='EADDRINUSE'?`Port ${port} is already in use. Voyager may already be running. Open http://127.0.0.1:${port}/`:'Could not start Voyager host: '+err.message);clearInterval(timer);process.exit(1);});
server.listen(port,'127.0.0.1',()=>{
  if(process.argv.includes('--open')||process.argv.includes('--open-control')){
    const address='http://127.0.0.1:'+port+(hasControl&&process.argv.includes('--open-control')?'/control/Voyager_Stream_Deck.html':'/');
    const command=process.platform==='win32'?'cmd.exe':process.platform==='darwin'?'open':'xdg-open';
    const args=process.platform==='win32'?['/c','start','',address]:[address];
    const browser=spawn(command,args,{detached:true,stdio:'ignore'});browser.on('error',()=>{});browser.unref();
  }
  if(hasControl)console.log(`Voyager Control: http://127.0.0.1:${port}/control/Voyager_Stream_Deck.html`);
  console.log(`\nVOYAGER VERSUS ${VERSION} — MDA009\n\nData folder:   ${dataDir}\nControl panel: http://127.0.0.1:${port}/\nOBS overlay:   http://127.0.0.1:${port}/?overlay=1&hideIdle=1\nCooldown:      http://127.0.0.1:${port}/cooldown.html\n\nKeep this window open while streaming. Press Ctrl+C to stop.\n`);});
async function stop(){clearInterval(timer);await publicSite?.goOffline().catch(()=>{});await publicSite?.saving;await medals.flush();await cards.saving;bot.disconnect();for(const client of clients)client.end();server.close();await saving;await liveOverlay.saving.catch(()=>{});process.exit(0);}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
