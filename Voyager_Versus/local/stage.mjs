// Voyager stage (2.20.84 Dreadnought; 2.20.91 Voyager Versus too). When the Dreadnought is called, one full-screen OBS browser source (stage.html) takes
// over the screen: the Dreadnought scene in the middle, stream panels in the slots around it, the streamer's own scene shrunk
// to a corner. The host decides when the stage is up (boarding, battle and the battle report), keeps the slot layout the
// streamer chose, keeps a short multichat feed for the chat slot, and sends the shrink / restore cue to the
// "Voyager - Dreadnought Stage" Streamer.bot action (which animates the OBS scene item). Everything here is also usable with
// the Streamer.bot action missing: the stage still draws, the game simply stays where it is behind the picture-in-picture frame.
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

export const SLOT_KINDS={none:'Nothing',leaderboard:'Leaderboard panel',pilots:'Voyager Versus top pilots',standings:'Community goal standings',goals:'Community goals',bar:'Goal progress bar (compact)',helpers:'Community goal contributors',hall:'Hall of Fame',missions:"This week's missions",christmas:'Christmas goal panel',chat:'Chat (Twitch · YouTube · Kick)',squadron:'Squadron war panel',dread:'Game leaderboard HUD (Dreadnought damage · Prospect Run crew · Bounty Hunt hunters)',camera:'Camera window (transparent)'};
export const STACK_KINDS={bucket:'Giveaway goals strip',ticker:'Right now ticker',moments:'Command hints & medal toasts',dread:'Dreadnought damage HUD',camera2:'Second camera window (takes the whole place)'};
export const SLOTS=['left','right','bottomLeft'];
export const LAYOUTS={balanced:'Balanced: the game is the largest thing on screen and your scene the next largest (clear on a phone), with two camera windows',wide:'Big game window: the game fills most of the screen, your scene is larger, panels are small',classic:'Classic: game in the middle, a column either side'};
export const FITS={screen:'Same view as on stream: fills the window',source:'Whole source shrunk to fit (as before 3.9.1)'};
// 3.11.1 (asked for): the stage waits for both Versus pilots. While a call is open a small card says who is calling.
export const CALL_MODES=['card','stage','none'],CALL_CORNERS=['top','tl','tr','bl','br'];
export const STAGE_DEFAULTS={enabled:true,layout:'wide',fit:'screen',trimTop:0,trimBottom:0,camera:'',camera2:'',slots:{left:'leaderboard',right:'helpers',bottomLeft:'chat'},stack:['bucket','ticker','moments'],pip:'br',scene:'',source:'',hide:[],resultSeconds:20,splashSeconds:6,mvpSeconds:10,animationMs:1200,chat:{twitch:true,youtube:true,kick:true,commands:false,game:false,names:true},versus:{enabled:true,onCall:'card',callCorner:'top',splashSeconds:6,winnerSeconds:10,winnerBonus:0,slots:{left:'pilots',right:'',bottomLeft:''}},games:{prospect:true,bounty:true,battleship:true,race:true}}; // 2.38.0: the same takeover for Prospect Run and Bounty Hunt // 2.21.9: versus.slots override the panels while Versus is on ('' = same as the Dreadnought stage); top pilots top-left by default // 2.20.92: a Versus win stays 50 points; the champion bonus is off unless set
const CHAT_MAX=80,CHAT_SHOW=40;
const clean=(v,n)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,n);
export function normalizeSettings(raw={},prev=STAGE_DEFAULTS){
  const s=JSON.parse(JSON.stringify(prev)),r=raw&&typeof raw==='object'?raw:{};s.games={...STAGE_DEFAULTS.games,...(s.games||{})};if(r.games&&typeof r.games==='object')for(const k of ['prospect','bounty','battleship','race'])if(r.games[k]!==undefined)s.games[k]=!!r.games[k];s.versus={...STAGE_DEFAULTS.versus,...(s.versus||{}),slots:{...STAGE_DEFAULTS.versus.slots,...(s.versus?.slots||{})}};
  if(r.enabled!==undefined)s.enabled=!!r.enabled;
  if(!Object.hasOwn(LAYOUTS,s.layout))s.layout=STAGE_DEFAULTS.layout;if(r.layout!==undefined){if(!Object.hasOwn(LAYOUTS,r.layout))throw new Error('Unknown stage layout.');s.layout=r.layout;}
  if(r.slots&&typeof r.slots==='object')for(const k of SLOTS){if(r.slots[k]===undefined)continue;if(!Object.hasOwn(SLOT_KINDS,r.slots[k]))throw new Error('Unknown panel for the '+k+' slot.');s.slots[k]=r.slots[k];}
  if(r.stack!==undefined){if(!Array.isArray(r.stack))throw new Error('Stack must be a list.');const out=[];for(const k of r.stack){if(!Object.hasOwn(STACK_KINDS,k))throw new Error('Unknown item in the bottom stack.');if(!out.includes(k))out.push(k);}s.stack=out.slice(0,4);}
  // 3.9.1: how the streamer's own scene is put into its window (needs Voyager - Dreadnought Stage v1.5), and an extra zoom
  if(!Object.hasOwn(FITS,s.fit))s.fit=STAGE_DEFAULTS.fit;if(r.fit!==undefined){if(!Object.hasOwn(FITS,r.fit))throw new Error('Unknown window fit.');s.fit=r.fit;}
  for(const k of ['trimTop','trimBottom']){if(!(s[k]>=0&&s[k]<=40))s[k]=0;if(r[k]!==undefined){const n=Number(r[k]);if(!Number.isFinite(n)||n<0||n>40)throw new Error('Trim must be 0 to 40 per cent.');s[k]=Math.round(n*10)/10;}}
  if(r.pip!==undefined){if(!['br','bl'].includes(r.pip))throw new Error('Picture-in-picture corner must be bottom-right or bottom-left.');s.pip=r.pip;}
  if(r.scene!==undefined)s.scene=clean(r.scene,120);
  if(r.source!==undefined)s.source=clean(r.source,120);
  if(typeof s.camera!=='string')s.camera='';if(r.camera!==undefined)s.camera=clean(r.camera,120);if(typeof s.camera2!=='string')s.camera2='';if(r.camera2!==undefined)s.camera2=clean(r.camera2,120); // 3.9.2: the OBS source shown in the "Camera window" slot while the stage is up
  if(r.hide!==undefined){const list=Array.isArray(r.hide)?r.hide:String(r.hide).split(/[,\n]/);s.hide=[...new Set(list.map(x=>clean(x,120)).filter(Boolean))].slice(0,12);}
  if(r.resultSeconds!==undefined){const n=Number(r.resultSeconds);if(!Number.isFinite(n)||n<5||n>60)throw new Error('Battle report hold must be 5 to 60 seconds.');s.resultSeconds=Math.round(n);}
  if(r.splashSeconds!==undefined){const n=Number(r.splashSeconds);if(!Number.isFinite(n)||n<0||n>30)throw new Error('Splash hold must be 0 to 30 seconds.');s.splashSeconds=Math.round(n);}
  if(r.mvpSeconds!==undefined){const n=Number(r.mvpSeconds);if(!Number.isFinite(n)||n<0||n>60)throw new Error('MVP celebration must be 0 to 60 seconds.');s.mvpSeconds=Math.round(n);}
  if(r.animationMs!==undefined){const n=Number(r.animationMs);if(!Number.isFinite(n)||n<200||n>4000)throw new Error('Animation must be 200 to 4000 ms.');s.animationMs=Math.round(n);}
  if(r.chat&&typeof r.chat==='object')for(const k of ['twitch','youtube','kick','commands','game','names'])if(r.chat[k]!==undefined)s.chat[k]=!!r.chat[k];
  if(r.versus&&typeof r.versus==='object'){const v=r.versus;if(v.enabled!==undefined)s.versus.enabled=!!v.enabled;
    // 3.11.1: what shows while a !versus call waits for a challenger: a small card (default), the full stage as before, or nothing
    if(v.onCall!==undefined){if(!CALL_MODES.includes(v.onCall))throw new Error('Unknown choice for the Versus call: '+v.onCall);s.versus.onCall=v.onCall;}
    if(v.callCorner!==undefined){if(!CALL_CORNERS.includes(v.callCorner))throw new Error('Unknown place for the Versus call card: '+v.callCorner);s.versus.callCorner=v.callCorner;}
    for(const [k,min,max,label] of [['splashSeconds',0,30,'Versus splash hold'],['winnerSeconds',0,60,'Versus winner celebration'],['winnerBonus',0,100000,'Versus winner bonus']])if(v[k]!==undefined){const n=Number(v[k]);if(!Number.isFinite(n)||n<min||n>max)throw new Error(label+' must be '+min+' to '+max+'.');s.versus[k]=Math.round(n);}
    if(v.slots&&typeof v.slots==='object')for(const k of SLOTS)if(v.slots[k]!==undefined){const kind=String(v.slots[k]||'');if(kind&&!SLOT_KINDS[kind])throw new Error('Unknown panel "'+kind+'" for the Versus '+k+' slot.');s.versus.slots[k]=kind;}}
  return s;
}
// The picture-in-picture window and the main feature on the 1920 x 1080 canvas; stage.html and the OBS cue share these numbers.
export const GEOMETRY={main:{x:384,y:20,w:1152,h:648},pip:{w:640,h:360,y:704,br:{x:1252},bl:{x:28}},columns:{w:346,h:648,y:20,left:20,right:1554},bottomLeft:{w:300,h:372,y:690,br:{x:20},bl:{x:1600}},stack:{x:340,y:690,w:892,h:372}};
/* 3.9.0 (asked for 14 Dec 2026: "my camera and game screen needs to be larger with the game screen also taking up most of
   the screen, minimise the other screen elements"). The "wide" layout: the game window is 1440 x 810 (56% of the screen,
   was 36%), the streamer's own scene 768 x 432 (was 640 x 360), one side panel beside the game and one short strip under it.
   Two 16:9 windows cannot both grow side by side on a 1920 canvas (their widths were already 1792 of it), so the scene
   window sits over the game window's bottom corner; stage.js cuts that corner out of the game window. Slots keep their names:
   left = the side panel, right and bottomLeft = the first two places in the bottom strip, stack = the rest of it. */
// 3.9.3: the three places in the bottom strip are the same size (368 x 226), so two camera windows side by side match.
const WIDE={main:{x:8,y:8,w:1440,h:810},pip:{x:1144,y:640,w:768,h:432},left:{x:1460,y:8,w:452,h:606},right:{x:8,y:846,w:368,h:226},bottomLeft:{x:384,y:846,w:368,h:226},stack:{x:760,y:846,w:368,h:226}};
// Every window's rectangle for a layout and a corner; "bl" is the mirror image of "br".
/* 3.12.0 (asked for, from the owner's approved mock-up): "the stage game should be the largest on screen however my gaming scene
   should be the next largest and be clearly viewable on mobile", "add all my camera sources the same as the old version".
   The "balanced" layout: game 1120 x 630 (still the largest), your scene 1004 x 565 (1.7 times the area it has in "wide"; about
   440 px wide on a phone held sideways), the scoreboard top right, two equal 16:9 camera windows side by side under the game and
   chat beneath them. The scene sits over the game's bottom corner by no more than "wide" does (398 x 276 in the game's own
   1920 x 1080), so every game's ?notch= clearance still fits. Same slot names as "wide": left = scoreboard, bottomLeft and stack =
   the two camera places, right = the wide strip under them. */
const BALANCED={main:{x:8,y:8,w:1120,h:630},pip:{x:908,y:507,w:1004,h:565},left:{x:1136,y:8,w:776,h:469},bottomLeft:{x:8,y:666,w:438,h:246},stack:{x:454,y:666,w:438,h:246},right:{x:8,y:920,w:884,h:152}};
export function geometryFor(layout='wide',pip='br'){
  if(layout==='classic'){const g=GEOMETRY;return {main:{...g.main},pip:{x:g.pip[pip].x,y:g.pip.y,w:g.pip.w,h:g.pip.h},left:{x:g.columns.left,y:g.columns.y,w:g.columns.w,h:g.columns.h},right:{x:g.columns.right,y:g.columns.y,w:g.columns.w,h:g.columns.h},bottomLeft:{x:g.bottomLeft[pip].x,y:g.bottomLeft.y,w:g.bottomLeft.w,h:g.bottomLeft.h},stack:{...g.stack}};}
  const out={};for(const [k,r] of Object.entries(layout==='balanced'?BALANCED:WIDE))out[k]={x:pip==='bl'?1920-r.x-r.w:r.x,y:r.y,w:r.w,h:r.h};return out;
}
// 3.9.1: trimming t% off the top and b% off the bottom of the streamer's screen = zooming the view by 1/(1-t-b) about the middle of what is kept.
export function windowView(s){const t=(Number(s.trimTop)||0)/100,b=(Number(s.trimBottom)||0)/100;return {stageZoom:Math.round(1/(1-t-b)*1e4)/1e4,stageShift:Math.round((t-b)/2*1e4)/1e4};}
export class Stage{
  constructor({dataDir='.',now=()=>Date.now(),run=null,uuid=randomUUID,log=()=>{},version=''}={}){this.version=String(version||'');
    this.dataDir=dataDir;this.file=join(dataDir,'stage.json');this.now=now;this.run=run;this.uuid=uuid;this.log=log;
    this.settings=normalizeSettings({});this.revision=0;this.messages=[];this.saving=Promise.resolve();
    this.cue={on:false,sending:false,last:null,battleId:0,dueAt:0};this.forcedUntil=0;this.forcedMode='dread';this.lastResult=null;this.lastVersus=null;this.lastGame={};this.versusRewards=[];
  }
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));this.settings=normalizeSettings(raw.settings||{});this.revision=Number(raw.revision)||0;this.versusRewards=Array.isArray(raw.versusRewards)?raw.versusRewards.slice(-20):[];
    // 2.20.92: 2.20.91 shipped a 25-point champion bonus by default; a Versus win is back to 50 points, so clear that default and any rows it created.
    if((Number(raw.schema)||1)<2){if(this.settings.versus.winnerBonus===25)this.settings.versus.winnerBonus=0;this.versusRewards=[];void this.persist();}}catch{}return this;}
  persist(){const data=JSON.stringify({schema:2,settings:this.settings,revision:this.revision,versusRewards:this.versusRewards});this.saving=this.saving.then(async()=>{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,data);await rename(tmp,this.file);}).catch(e=>this.log('stage save failed: '+e.message));return this.saving;}
  configure(raw){this.settings=normalizeSettings(raw,this.settings);this.revision++;void this.persist();return this.view();}
  // Chat feed for the chat slot: every platform the host already hears from Streamer.bot.
  chat({platform='twitch',userId='',login='',name='',text='',color='',role=0,sub=false,messageId=null,game=false}={}){
    const t=clean(text,400);if(!t||!clean(name,60))return null;
    const m={id:messageId?String(messageId).slice(0,80):'m'+this.now().toString(36)+Math.random().toString(36).slice(2,6),at:this.now(),platform:['twitch','youtube','kick'].includes(platform)?platform:'twitch',userId:clean(userId,64),login:clean(login,60).toLowerCase(),name:clean(name,60),text:t,color:/^#[0-9a-f]{6}$/i.test(String(color||''))?String(color).toLowerCase():'',role:Math.max(0,Math.min(4,Number(role)||0)),sub:!!sub};if(game)m.game=true; // 3.10.5: a command for a game that was running
    if(this.messages.some(x=>x.id===m.id))return null;
    this.messages.push(m);if(this.messages.length>CHAT_MAX)this.messages.splice(0,this.messages.length-CHAT_MAX);return m;
  }
  // 3.10.5: commands for a running game are left out unless "Show game commands" is ticked, whatever "Show !commands" says.
  chatFeed(){const c=this.settings.chat;return this.messages.filter(m=>c[m.platform]!==false&&(c.game||!m.game)&&(c.commands||m.game||!/^!/.test(m.text))).slice(-CHAT_SHOW).map(({game,...m})=>m);}
  // Up while the fight is being boarded, fought and reported (the report for resultSeconds), or forced from the control page.
  // Remember the battle report (the boss overlay goes idle before the MVP celebration is over).
  observe(boss){if(boss&&boss.phase==='result'){const id=String(boss.id||('r'+(boss.endedAt||0)));if(this.lastResult&&this.lastResult.id===id)return;const top=boss.leaders?.[0]||null;
    this.lastResult={id,endedAt:Number(boss.endedAt)||this.now(),outcome:boss.outcome||'',name:boss.name||'The Dreadnought',demo:!!boss.demo,damage:Math.max(0,(boss.maxHp||0)-(boss.hp||0)),pilots:boss.pilots||0,mvp:top&&top.damage>0?{name:top.name,platform:top.platform,damage:top.damage}:null,bonus:boss.outcome==='victory'?Number(boss.mvpBonus)||0:0};}}
  // Battle report for resultSeconds, then the MVP celebration for mvpSeconds (when someone dealt damage).
  window(){const r=this.lastResult;if(!r)return null;const now=this.now(),since=now-r.endedAt,report=this.settings.resultSeconds*1000,mvp=r.mvp?this.settings.mvpSeconds*1000:0;
    if(since<report)return 'result';if(since<report+mvp)return 'mvp';return null;}
  // Voyager Versus (2.20.91): remember the result (the arena returns to the lobby 8 s later); a real win earns the winner bonus.
  observeVersus(v){if(!v||v.phase!=='result'||!v.result)return;const id=String(v.matchId||('m'+(v.result.at||0)));if(this.lastVersus&&this.lastVersus.id===id)return;
    const r=v.result,players=Array.isArray(v.players)?v.players:[],win=r.winner===0||r.winner===1?players[r.winner]:null,lose=win?players[1-r.winner]:null;
    this.lastVersus={id,endedAt:this.now(),cancelled:!!r.cancelled,demo:!!r.demo,duration:Number(r.duration)||0,reason:String(r.reason||''),rewardAmount:Number(r.rewards?.find?.(x=>x.role==='winner')?.amount)||0,
      winner:win&&!r.cancelled?{name:String(win.name||win.login||'Pilot'),login:String(win.login||'').toLowerCase(),userId:String(win.userId||''),platform:'twitch'}:null,loser:lose?String(lose.name||lose.login||''):''};
    const bonus=this.settings.versus.winnerBonus;if(this.lastVersus.winner&&!r.demo&&bonus>0&&!this.versusRewards.some(x=>x.id===id)){const w=this.lastVersus.winner;
      this.versusRewards.push({id,at:this.now(),bonus,winner:{...w,key:/^\d{1,25}$/.test(w.userId)?'twitch:'+w.userId:''},loser:this.lastVersus.loser,duration:this.lastVersus.duration});this.versusRewards=this.versusRewards.slice(-20);void this.persist();}}
  versusWindow(){const r=this.lastVersus;if(!r)return null;const since=this.now()-r.endedAt,report=8000,win=r.winner?this.settings.versus.winnerSeconds*1000:0;if(since<report)return 'result';if(since<report+win)return 'winner';return null;}
  // 2.38.0 Prospect Run and Bounty Hunt on the same stage. The game is "live" while its run exists (splash card, play and its
  // own result card); afterwards the MVP celebration holds the stage for mvpSeconds, exactly like the Dreadnought's.
  observeGame(kind,g){
    const r=this.lastGame[kind],now=this.now();
    if(!g){if(r&&r.endsAt>now)r.endsAt=now;return;} // called off (or over): the celebration, if any, starts now
    if(g.phase!=='result'||!g.result||(r&&r.id===g.id))return;const x=g.result,tix=Number(x.mvpTickets)||0;
    if(kind==='race'){if(x.outcome!=='finished')return;this.lastGame.race={id:g.id,endsAt:Number(g.phaseEndsAt)||now,practice:!!x.practice,mvp:x.winner?{name:x.winner.name,platform:x.winner.platform}:null,points:Number(x.winnerTotal??x.winnerTickets)||0,
        line:'FIRST ACROSS THE LINE · '+x.racers+' RACER'+(x.racers===1?'':'S')+(x.winnerPoints?' · MVP +'+x.winnerPoints+' POINTS':''),sub:(x.podium?.[1]?'2nd '+x.podium[1].name+(x.podium[2]?' · 3rd '+x.podium[2].name:'')+' · ':'')+x.hazards+' hazard'+(x.hazards===1?'':'s')+' · '+x.boosts+' boost'+(x.boosts===1?'':'s')+(x.practice?' · practice race, no tickets':'')};return;}
    this.lastGame[kind]=kind==='battleship'
      ?{id:g.id,endsAt:Number(g.phaseEndsAt)||now,practice:!!x.practice,mvp:x.mvp?{name:x.mvp.name,platform:x.mvp.platform}:null,points:tix,line:x.mvp?x.mvp.hits+' HIT'+(x.mvp.hits===1?'':'S')+(x.mvp.sinks?' · '+x.mvp.sinks+' SHIP'+(x.mvp.sinks===1?'':'S')+' SUNK':'')+' · TOP GUNNER':'',
        sub:(x.outcome==='victory'?'Enemy fleet sunk':x.sunk+' of '+x.ships+' ships sunk')+' · '+x.players+' player'+(x.players===1?'':'s')+' · '+x.accuracy+'% accuracy'+(x.practice?' · practice battle, no tickets':'')}
      :kind==='prospect'
      ?{id:g.id,endsAt:Number(g.phaseEndsAt)||now,practice:!!x.practice,mvp:x.mvp?{name:x.mvp.name,platform:x.mvp.platform}:null,points:tix,line:x.mvp?x.mvp.acts+' COMMAND'+(x.mvp.acts===1?'':'S')+' · MOST OF THE CREW':'',
        sub:x.title+' · '+x.crew+' crew · '+(x.grade==='fail'?'nothing sold':x.cargo+' CU delivered · haul score '+x.score)+(x.practice?' · practice run, no tickets':'')}
      :{id:g.id,endsAt:Number(g.phaseEndsAt)||now,practice:!!x.practice,mvp:x.mvp?{name:x.mvp.name,platform:x.mvp.platform}:null,points:tix,line:x.mvp?x.mvp.tracks+' TRACK'+(x.mvp.tracks===1?'':'S')+' · MOST OF THE HUNTERS':'',
        sub:x.target+(x.outcome==='captured'?' captured':' escaped')+' · '+x.hunters+' hunter'+(x.hunters===1?'':'s')+(x.practice?' · practice hunt, no tickets':'')};
  }
  gameWindow(kind){const r=this.lastGame[kind];if(!r||!r.mvp)return null;const since=this.now()-r.endsAt;return since>=0&&since<this.settings.mvpSeconds*1000?'mvp':null;}
  // Which takeover is on: the Dreadnought first, then a Versus call / battle / result / winner, then Prospect Run, then Bounty Hunt, then a forced showing.
  mode(boss,versus,games){
    this.observe(boss);this.observeVersus(versus);const s=this.settings,now=this.now(),pr=games?.prospect||null,bh=games?.bounty||null,bs=games?.battleship||null,rc=games?.race||null;if(games){this.observeGame('prospect',pr);this.observeGame('bounty',bh);this.observeGame('battleship',bs);this.observeGame('race',rc);}
    if(s.enabled&&((boss&&(boss.phase==='lobby'||boss.phase==='battle'))||this.window()))return 'dread';
    if(s.versus.enabled&&versus&&((s.versus.onCall==='stage'?['calling','countdown','battle']:['countdown','battle']).includes(versus.phase)||this.versusWindow()))return 'versus';
    if(s.games.prospect&&(pr||this.gameWindow('prospect')))return 'prospect';
    if(s.games.bounty&&(bh||this.gameWindow('bounty')))return 'bounty';
    if(s.games.battleship&&(bs||this.gameWindow('battleship')))return 'battleship';
    if(s.games.race&&(rc||this.gameWindow('race')))return 'race';
    if(this.forcedUntil>now)return this.forcedMode;
    return '';
  }
  active(boss,versus,games){return !!this.mode(boss,versus,games);}
  // Winner bonuses as payables (Missions › Points owed), like the crew surge and Dreadnought rewards.
  bonusPayables(){return this.versusRewards.map(r=>({missionId:'versus-stage-'+r.id,title:'Versus champion'+(r.loser?' · beat '+r.loser:'')+(r.duration?' in '+Math.floor(r.duration/60)+':'+String(r.duration%60).padStart(2,'0'):''),reward:r.bonus,key:r.winner.key,name:r.winner.name,platform:'twitch',week:r.at,scope:'versus',label:'Versus stage',...(r.winner.key?{}:{account:false})}));}
  // 3.10.3: Reset Versus. Forget the last Versus result (so the stage stops holding its report and winner card), end any forced
  // stage, and tell the stage page to reload itself.
  release(){this.lastVersus=null;this.forcedUntil=0;this.resetId=(this.resetId||0)+1;return this.resetId;}
  force(seconds,mode='dread'){const n=Math.max(0,Math.min(600,Number(seconds)||0));this.forcedUntil=n?this.now()+n*1000:0;this.forcedMode=['versus','prospect','bounty','battleship','race'].includes(mode)?mode:'dread';if(n&&!this.messages.length)this.sampleChat();return {ok:true,until:this.forcedUntil,mode:this.forcedMode};}
  // Fictional sample lines for a test showing, so the chat window is not empty before anyone has typed.
  sampleChat(){const now=this.now();[['twitch','StarNova','#9fd4ff','o7 fleet, boarding now',0,true],['youtube','Quillon','','!join',2,false],['kick','PixelDrift','','that hull bar is huge',0,false],['twitch','Ashgrove','#ffd56a','!fire !fire !fire',3,true],['twitch','Lumen_7','#7ff0b5','gifted 5 subs, torpedoes away 🚀',0,true],['youtube','Tamsin','','gg pilots',0,false]].forEach(([platform,name,color,text,role,sub],i)=>this.chat({platform,name,login:name.toLowerCase(),text,color,role,sub,messageId:'sample'+i}));}
  layout(mode=''){const s=this.settings,slots=mode==='versus'?{...s.slots,...Object.fromEntries(Object.entries(s.versus.slots||{}).filter(([,v])=>v))}:['prospect','bounty','battleship','race'].includes(mode)?{...s.slots,left:'dread'}:s.slots; /* 2.39.0: the game's leaderboard panel sits top-left during Prospect Run and Bounty Hunt */
    // 3.9.2: a camera window chosen for that slot is kept during the games; the game's scoreboard goes to the strip instead
    let stack=s.stack;if(slots.left==='dread'&&s.slots.left==='camera'&&mode!=='versus'){slots.left='camera';if(!stack.includes('dread'))stack=['dread',...stack].slice(0,4);}
    const geometry=geometryFor(s.layout,s.pip),camKey=SLOTS.find(k=>slots[k]==='camera')||'';
    // 3.9.3: a second camera window in the last place of the strip; it takes the whole place, so nothing else is stacked there
    if(stack.includes('camera2'))stack=['camera2'];
    return {slots,stack,pip:s.pip,layout:s.layout,geometry,camera:camKey&&s.camera?{slot:camKey,...geometry[camKey]}:null,camera2:stack[0]==='camera2'&&s.camera2?{slot:'stack',...geometry.stack}:null};}
  overlay(boss,versus,games){const now=this.now(),mode=this.mode(boss,versus,games),s=this.settings,common={serverAt:now,version:this.version,resetId:this.resetId||0,active:!!mode,mode,forced:this.forcedUntil>now,...this.layout(mode),chat:this.chatFeed(),chatNames:s.chat.names,animationMs:s.animationMs,cue:this.cue.last,
      // 3.11.1: the small call card, only while the stage itself is down
      call:!mode&&s.versus.enabled&&s.versus.onCall==='card'&&versus?.phase==='calling'&&versus.caller?{name:String(versus.caller.name||versus.caller.login||'A pilot').slice(0,40),platform:'twitch',demo:!!versus.caller.demo,corner:s.versus.callCorner}:null};
    if(mode==='versus'){const w=this.versusWindow(),r=this.lastVersus,live=versus&&['calling','countdown','battle'].includes(versus.phase),phase=live?versus.phase:w==='winner'?'winner':w==='result'?'result':'idle',caller=versus?.caller?.name||'',players=(versus?.players||[]).map(p=>p.name||p.login).filter(Boolean);
      const amount=(r?.rewardAmount||0)+(r&&!r.demo?s.versus.winnerBonus:0);
      return {...common,phase,demo:!!(versus?.players?.some?.(p=>p.demo)||(w&&r?.demo)),splashMs:(phase==='countdown'?Math.min(s.versus.splashSeconds,4):s.versus.splashSeconds)*1000,splashOn:phase==='calling'||phase==='countdown'||(this.forcedUntil>now&&phase==='idle'),
        main:{url:'/index.html?overlay=1&stage=1&hideIdle=0',label:'VOYAGER VERSUS · LIVE',accent:'#7de0ff'},
        splash:{eyebrow:'⚔ VERSUS CHALLENGE',title:caller?caller.toUpperCase()+' CALLS':players.length===2?players[0].toUpperCase()+' VS '+players[1].toUpperCase():'VERSUS CALLED',chips:['!VERSUS']},
        celebrate:w==='winner'&&r?.winner?{eyebrow:'★ VERSUS CHAMPION ★',name:r.winner.name,platform:'twitch',line:(r.loser?'DEFEATED '+r.loser.toUpperCase():'VICTORY')+(r.duration?' · '+Math.floor(r.duration/60)+':'+String(r.duration%60).padStart(2,'0'):''),points:amount,pointsLabel:'VOYAGER POINTS',sub:(r.reason||'Hull destroyed')+(r.demo?' · training battle, no points':s.versus.winnerBonus&&r.rewardAmount?' · '+r.rewardAmount+' winner reward + '+s.versus.winnerBonus+' champion bonus':r.rewardAmount?' · Versus winner reward':''),until:r.endedAt+8000+s.versus.winnerSeconds*1000}:null};}
    if(mode==='race'){const g=games?.race||null,r=this.lastGame.race,w=!g&&this.gameWindow('race'),phase=g?g.phase:w?'mvp':'idle';
      return {...common,phase,demo:!!(g?.practice||(w&&r?.practice)),splashMs:s.splashSeconds*1000,splashOn:phase==='lobby'||(this.forcedUntil>now&&phase==='idle'),mvpMs:s.mvpSeconds*1000,
        main:{url:'/control/Voyager_Race_Overlay.html?stage=1',label:'SLIPSTREAM RACE · LIVE',accent:'#7de5ff'},splash:{eyebrow:'🏁 THE GRID IS FORMING',title:'SLIPSTREAM RACE',chips:['!RACE','!BOOST']},
        celebrate:w&&r?.mvp?{eyebrow:'★ RACE WINNER ★',name:r.mvp.name,platform:r.mvp.platform||'',line:r.line,points:r.points,pointsLabel:'GIVEAWAY TICKET'+(r.points===1?'':'S'),sub:r.sub,until:r.endsAt+s.mvpSeconds*1000}:null};}
    if(mode==='battleship'){const g=games?.battleship||null,r=this.lastGame.battleship,w=!g&&this.gameWindow('battleship'),phase=g?g.phase:w?'mvp':'idle';
      return {...common,phase,demo:!!(g?.practice||(w&&r?.practice)),splashMs:s.splashSeconds*1000,splashOn:phase==='lobby'||(this.forcedUntil>now&&phase==='idle'),mvpMs:s.mvpSeconds*1000,
        main:{url:'/control/Voyager_Battleship_Overlay.html?stage=1',label:'BATTLESHIP · LIVE',accent:'#72d8ff'},splash:{eyebrow:'⚠ ENEMY FLEET SIGHTED',title:'BATTLESHIP',chips:['!FIRE B5']},
        celebrate:w&&r?.mvp?{eyebrow:'★ BATTLESHIP MVP ★',name:r.mvp.name,platform:r.mvp.platform||'',line:r.line,points:r.points,pointsLabel:'GIVEAWAY TICKET'+(r.points===1?'':'S'),sub:r.sub,until:r.endsAt+s.mvpSeconds*1000}:null};}
    if(mode==='prospect'||mode==='bounty'){const g=games?.[mode]||null,r=this.lastGame[mode],w=!g&&this.gameWindow(mode),P=mode==='prospect',first=P?'contract':'lobby',phase=g?g.phase:w?'mvp':'idle';
      return {...common,phase,demo:!!(g?.practice||(w&&r?.practice)),splashMs:s.splashSeconds*1000,splashOn:phase===first||(this.forcedUntil>now&&phase==='idle'),mvpMs:s.mvpSeconds*1000,
        main:P?{url:'/control/Voyager_Prospect_Overlay.html?stage=1',label:'PROSPECT RUN · LIVE',accent:'#ffb060'}:{url:'/control/Voyager_Bounty_Overlay.html?stage=1',label:'BOUNTY HUNT · LIVE',accent:'#f2cd73'},
        splash:P?{eyebrow:'⛏ CONTRACT POSTED',title:'PROSPECT RUN',chips:['!MINE','!FIRE','!SELL']}:{eyebrow:'⚠ WANTED · BOUNTY POSTED',title:g?.target?.name?String(g.target.name).toUpperCase():'BOUNTY HUNT',chips:['!TRACK']},
        celebrate:w&&r?.mvp?{eyebrow:P?'★ PROSPECT RUN MVP ★':'★ BOUNTY HUNT MVP ★',name:r.mvp.name,platform:r.mvp.platform||'',line:r.line,points:r.points,pointsLabel:'GIVEAWAY TICKET'+(r.points===1?'':'S'),sub:r.sub,until:r.endsAt+s.mvpSeconds*1000}:null};}
    const w=this.window(),r=this.lastResult,live=boss&&(boss.phase==='lobby'||boss.phase==='battle'),phase=mode?(live?boss.phase:w==='mvp'?'mvp':w==='result'?'result':boss?.phase||'idle'):(boss?.phase||'idle');
    return {...common,phase,demo:!!(boss?.demo||(w&&r?.demo)),splashMs:s.splashSeconds*1000,splashOn:phase==='lobby'||(this.forcedUntil>now&&phase==='idle'),mvpMs:s.mvpSeconds*1000,
      main:{url:'/dreadnought.html?stage=1',label:'VOYAGER DREADNOUGHT · LIVE',accent:'#ff7b8c'},
      splash:{eyebrow:'⚠ INCOMING CAPITAL SHIP',title:'DREADNOUGHT CALLED',chips:['!JOIN','!FIRE','!SHOOT']},
      celebrate:w==='mvp'&&r?.mvp?{eyebrow:'★ DREADNOUGHT MVP ★',name:r.mvp.name,platform:r.mvp.platform||'',line:Number(r.mvp.damage).toLocaleString('en')+' DAMAGE · MOST OF THE FLEET',points:r.bonus,pointsLabel:'VOYAGER POINTS',sub:(r.outcome==='victory'?r.name+' destroyed':r.name+' escaped')+' · '+r.pilots+' pilot'+(r.pilots===1?'':'s')+' · '+Number(r.damage).toLocaleString('en')+' damage dealt',until:r.endedAt+(s.resultSeconds+s.mvpSeconds)*1000}:null,
      // kept for older stage pages
      mvp:w==='mvp'&&r?.mvp?{...r.mvp,bonus:r.bonus,outcome:r.outcome,boss:r.name,damageTotal:r.damage,pilots:r.pilots,until:r.endedAt+(s.resultSeconds+s.mvpSeconds)*1000}:null};}
  // Send the cue for the current state again (the control page's "Move my scene again" after fixing the action or the names).
  async resend(boss,versus,games){this.cue.on=!this.active(boss,versus,games);this.cue.dueAt=this.cue.on?0:1;return this.tick(boss,versus,games);}
  // What OBS did, reported by the Streamer.bot action.
  result(r){this.cue.obs={at:Number(r.at)||this.now(),phase:String(r.phase||''),ok:!!r.ok,message:String(r.message||'').slice(0,300),version:String(r.backendVersion||'')};return this.cue.obs;}
  // 3.21.8: the stage action's last answer says OBS did not respond (no scene list, or an empty current scene): Streamer.bot is not connected to OBS.
  obsLink(){const o=this.cue.obs;if(!o||o.ok)return {down:false};const down=/not found in OBS|Not found in '':/.test(o.message);return down?{down:true,at:o.at}:{down:false};}
  view(){return {obsLink:this.obsLink(),settings:this.settings,defaults:STAGE_DEFAULTS,slotKinds:SLOT_KINDS,stackKinds:STACK_KINDS,layouts:LAYOUTS,fits:FITS,geometry:geometryFor(this.settings.layout,this.settings.pip),cue:this.cue.last,obs:this.cue.obs||null,forced:this.forcedUntil>this.now(),forcedMode:this.forcedMode,chatCount:this.messages.length,versusRewards:this.versusRewards.slice(-5)};}
  // Shrink / restore cue to Streamer.bot: once when the stage comes up, once when it goes down. Needs the scene and the
  // source that shows the streamer's game: named on the Dreadnought page, or (3.25.0) left empty and found by the action.
  async tick(boss,versus,games){
    const mode=this.mode(boss,versus,games),want=!!mode,s=this.settings;if(want===this.cue.on||this.cue.sending)return null;
    // Coming up: wait out the splash first, so the game shrinks when the panels arrive, not under the "called" slam.
    if(want){if(!this.cue.dueAt)this.cue.dueAt=this.now()+(mode==='versus'?(versus?.phase==='calling'?s.versus.splashSeconds:versus?.phase==='countdown'?Math.min(s.versus.splashSeconds,4):0):s.splashSeconds)*1000;if(this.now()<this.cue.dueAt)return null;}
    this.cue.dueAt=0;this.cue.on=want;if(!this.run||!s.scene)return null; /* 3.25.0: no source named = the action finds the game capture itself */
    this.cue.sending=true;const pip=geometryFor(s.layout,s.pip).pip;
    try{const args={stagePhase:want?'on':'off',stageScene:s.scene,stageSource:s.source||'auto',stageX:pip.x,stageY:pip.y,stageW:pip.w,stageH:pip.h,stageFit:s.fit,...windowView(s),...(()=>{const c=want?this.layout(mode).camera:null;return c?{stageCam:s.camera,stageCamX:c.x,stageCamY:c.y,stageCamW:c.w,stageCamH:c.h}:{stageCam:''};})(),...(()=>{const c=want?this.layout(mode).camera2:null;return c?{stageCam2:s.camera2,stageCam2X:c.x,stageCam2Y:c.y,stageCam2W:c.w,stageCam2H:c.h}:{stageCam2:''};})(),stageMs:s.animationMs,stageHide:JSON.stringify(s.hide),requestId:this.uuid()};
      let r;try{r=await this.run(args);}catch(e){r={ok:false,message:e.message};}
      this.cue.last={at:this.now(),phase:args.stagePhase,ok:!!r?.ok,message:String(r?.message||'')};this.log('stage '+args.stagePhase+' cue: '+(r?.ok?'sent':r?.message));return this.cue.last;}
    finally{this.cue.sending=false;}
  }
}
