/* Voyager viewer game calls (2.42.0). Viewers can start a game themselves, the way !versus calls a battle: a chat
   command per game, and a button per game on the website. One shared cooldown (60 minutes by default since 2.53.0; 45 before) covers every
   game, so only one viewer-called game can start in that time. A call is refused while any game is already running.

   Chat:     !battleship · !race · !prospect · !boss
   Website:  the buttons post to the site's Worker (/api/request, keys callbattleship, callbounty, callprospect,
             calldreadnought); this host reads the Worker's list (requests.mjs poll) and hands those entries to web().
   The streamer starting a game from Voyager Control never uses, or is blocked by, the viewer cooldown. */
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';

export const CALL_GAMES=[
  {key:'battleship',label:'Battleship',words:['!battleship'],join:'type !fire A1 to shoot'},
  {key:'race',label:'Slipstream Race',words:['!race','!sliprace'],join:'type !race to line up'}, // 3.7.0: took Bounty Hunt's place
  {key:'prospect',label:'Prospect Run',words:['!prospect'],join:'type !mine to join the crew'},
  {key:'dreadnought',label:'Dreadnought',words:['!boss'],join:'type !join to board'},
  // 2.46.0: a Bridge Quiz round (ten questions). !quiz keeps its old meaning (repeat the question) while a round is running.
  {key:'quiz',label:'Bridge Quiz',words:['!quiz','!bridgequiz'],join:'be first to answer each question in chat'},
  // 2.56.0: a raffle. It runs beside the games (its own panel, ten minutes), so it is never queued and never holds a game up:
  // `free`. While one is open !raffle keeps its old meaning (take a ticket); !callraffle always means "start one".
  {key:'raffle',label:'Raffle',words:['!raffle','!callraffle'],join:'type !join for a free ticket'}];
// 3.0.9 (asked for): one thing at a time. The raffle no longer starts beside a running game; like the others it waits its turn.
// 2.45.0: perGame = every game has its own timer (off = one timer shared by all games, as in 2.42.0);
// announce = an on-screen card (the viewer request overlay) when a game becomes ready to call.
// 3.0.9 (asked for): globalMinutes = after ANY viewer-called game, no game can be called for this long (0 = off).
// 3.4.1 (asked for): one game an hour: the shared wait is 60 minutes. 3.5.4: Voyager Versus is NOT part of it (own 45 minutes);
// external() is kept for any future game called outside this module.
export const CALL_DEFAULTS={enabled:true,cooldownMinutes:60,globalMinutes:60,onlyLive:true,chat:true,website:true,perGame:true,announce:true,announceSeconds:10,remindMinutes:45,games:{battleship:true,race:true,prospect:true,dreadnought:true,quiz:true,raffle:true}};
const clean=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const GAP_MS=20000; // after a game ends, before the next may start or a card may show
const mins=ms=>{const m=Math.ceil(ms/60000);return m+' minute'+(m===1?'':'s');};
export const webKey=key=>'call'+key;

export function normalizeCallSettings(raw={},base=CALL_DEFAULTS){
  const r=raw&&typeof raw==='object'?raw:{},cd=Number(r.cooldownMinutes??base.cooldownMinutes);
  if(!Number.isFinite(cd)||cd<1||cd>720)throw new Error('The time between viewer-called games is 1 to 720 minutes.');
  const gl=Number(r.globalMinutes??base.globalMinutes);if(!Number.isFinite(gl)||gl<0||gl>720)throw new Error('The time between any two viewer-called games is 0 to 720 minutes (0 = no shared wait).');
  const on=(k)=>r[k]===undefined?base[k]:!!r[k],games={};for(const g of CALL_GAMES)games[g.key]=r.games?.[g.key]===undefined?base.games[g.key]!==false:!!r.games[g.key];
  const sec=Number(r.announceSeconds??base.announceSeconds);if(!Number.isFinite(sec)||sec<4||sec>60)throw new Error('The ready announcement stays on screen for 4 to 60 seconds.');
  const rem=Number(r.remindMinutes??base.remindMinutes);if(!Number.isFinite(rem)||rem<0||rem>240)throw new Error('The ready reminder repeats every 0 to 240 minutes (0 = no reminder).');
  return {enabled:on('enabled'),cooldownMinutes:Math.round(cd),globalMinutes:Math.round(gl),onlyLive:on('onlyLive'),chat:on('chat'),website:on('website'),perGame:on('perGame'),announce:on('announce'),announceSeconds:Math.round(sec),remindMinutes:Math.round(rem),games};
}

export class GameCalls{
  // starters: {battleship:{on():bool, start(by)}, …}. busy(): the name of whatever is running now, or ''. known(name): crew display name or null.
  constructor({dataDir,starters={},busy=()=>'',onAir=()=>false,known=()=>null,say=()=>{},now=Date.now,log=()=>{}}={}){
    this.dataDir=dataDir;this.file=join(dataDir,'game-calls.json');this.starters=starters;this.busy=busy;this.onAir=onAir;this.known=known;this.say=say;this.now=now;this.log=log;
    this.settings=normalizeCallSettings({});this.last=null;this.history=[];this.seen=new Set();this.toldAt=0;
    this.queue=[];this.times={};this.told={};this.flags={};this.onReady=()=>{};this.onWait=()=>{};this.waitAt={}; // told: when each game was last announced as ready (0 = not yet) // times: when each game was last viewer-called; told: games already announced as ready
  }
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));this.settings=normalizeCallSettings(raw.settings||{});if(raw.last&&Number(raw.last.at)>0)this.last={at:Number(raw.last.at),key:clean(raw.last.key,20),label:clean(raw.last.label,30),name:clean(raw.last.name,60),source:raw.last.source==='website'?'website':'chat'};
    this.history=(Array.isArray(raw.history)?raw.history:[]).slice(0,100);if(raw.flags&&typeof raw.flags==='object')this.flags={...raw.flags};
    // 2.53.0 (asked for), once: each game can be called once every 60 minutes (it was 45). A timer already running simply ends 15 minutes later.
    if(!this.flags.hour2530){if(this.settings.cooldownMinutes===45)this.settings.cooldownMinutes=60;this.flags.hour2530=true;void this.persist();}
    // 2.53.1 (asked for), once: a game that is ready and has not been called is announced again every 45 minutes (it was 15).
    if(!this.flags.remind2531){if(this.settings.remindMinutes===15)this.settings.remindMinutes=45;this.flags.remind2531=true;void this.persist();}
    // 3.4.1 (asked for), once: the shared wait between any two viewer-called games goes from 45 minutes to 60.
    if(!this.flags.hour3410){this.flags.hour3410=true;if(this.settings.globalMinutes===45)this.settings.globalMinutes=60;void this.persist();}
    for(const g of CALL_GAMES){const at=Number(raw.times?.[g.key])||(this.history.find(h=>h.key===g.key)?.at)||0;if(at>0)this.times[g.key]=at;}}catch{}return this;}
  async persist(){try{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,JSON.stringify({schema:1,settings:this.settings,last:this.last,flags:this.flags,times:this.times,history:this.history.slice(0,100)},null,1));await rename(tmp,this.file);}catch{}}
  configure(raw={}){this.settings=normalizeCallSettings({...this.settings,...raw,games:{...this.settings.games,...(raw.games||{})}});void this.persist();return this.view();}
  // Clear the timers: every game (or just one) can be called straight away.
  clearQueue(){this.queue=[];return this.view();}
  reset(key){if(key&&this.settings.perGame)delete this.times[key];else{this.last=null;this.times={};}void this.persist();return this.view();}
  // When a game can next be called. With its own timer that is the set time (60 minutes) after IT was last called; with the shared timer, after ANY game was.
  // 3.4.1: a viewer call made outside this module (Voyager Versus, called with !versus) counts as the hour's game too.
  external(key,label,name){const now=this.now();this.last={at:now,key,label:clean(label,40),name:clean(name,60)||'A viewer',source:'chat'};this.times[key]=now;this.busyAt=now;void this.persist();this.log('viewer call noted: '+label+' by '+this.last.name);}
  // How long until any viewer may call a game again (0 = now).
  sharedLeft(now=this.now()){return this.settings.enabled?Math.max(0,this.readyAt()-now):0;}
  // 3.0.9: and never sooner than globalMinutes after the last viewer-called game of any kind.
  globalAt(){const gl=this.settings.perGame?this.settings.globalMinutes*60000:0;return gl>0&&this.last?this.last.at+gl:0;}
  readyAt(key){const cd=this.settings.cooldownMinutes*60000;if(this.settings.perGame&&key)return Math.max(this.times[key]?this.times[key]+cd:0,this.globalAt());if(this.settings.perGame)return this.globalAt();return this.last?this.last.at+cd:0;}
  cooldownLeft(now=this.now(),key){return Math.max(0,this.readyAt(key)-now);}
  open(){return this.settings.enabled&&(!this.settings.onlyLive||!!this.onAir());}
  // The games a viewer may call right now (switched on here AND the game itself is switched on).
  games(){return CALL_GAMES.filter(g=>this.settings.games[g.key]&&this.starters[g.key]&&this.starters[g.key].on()!==false);}
  // One call. Returns {ok:true,game} or {ok:false,reason,message}. Nothing is said in chat here; chat()/web() decide that.
  call({key,name,source='chat'}={}){
    const g=CALL_GAMES.find(x=>x.key===key),who=clean(name,60)||'A viewer',now=this.now();
    if(!this.settings.enabled||!g||!this.games().includes(g))return {ok:false,reason:'off',message:''};
    if(!this.open())return {ok:false,reason:'closed',message:'Games can be called while the stream is live.'};
    if(this.queue.some(q=>q.key===g.key))return {ok:false,reason:'queued',message:g.label+' is already in the queue (number '+(this.queue.findIndex(q=>q.key===g.key)+1)+').'};
    const left0=this.cooldownLeft(now,g.key),shared=this.settings.perGame&&this.settings.globalMinutes>0;
    // 3.0.9: with the shared wait only one call can be waiting; a second would start straight after the first, inside the wait.
    if(shared&&this.queue.length&&left0<=0)return {ok:false,reason:'queued-other',message:this.queue[0].label+' is already waiting to start. The next game can be called '+this.settings.globalMinutes+' minutes after it does.'};
    // 2.48.0: games never start on top of each other. A call made while something is running, or while other calls are
    // waiting, joins a queue (one place per game) and starts by itself when its turn comes.
    const running=this.busy(),settling=now-(this.busyAt||0)<GAP_MS;
    // 3.4.1 (asked for): from the website only one game can be called at a time. While a game is running, or a call is
    // already waiting, a website call is turned away instead of joining the queue.
    if(source==='website'&&left0<=0&&(running||this.queue.length||settling))return {ok:false,reason:'busy',message:(running||this.queue[0]?.label||'A game')+(running?' is running':this.queue.length?' is about to start':' has just finished')+'. One game at a time: call again when it is over.'};
    if(!g.free&&left0<=0&&(running||this.queue.length||settling)){this.queue.push({key:g.key,label:g.label,name:who,source,at:now,tries:0});const pos=this.queue.length;this.log('game queued: '+who+' → '+g.label+' (#'+pos+')');
      const line='⏳ '+who+' queued '+g.label+(source==='website'?' from the website':'')+'. It starts '+(pos===1?'as soon as '+(running||'the last game')+' has finished.':'after '+this.queue.slice(0,pos-1).map(q=>q.label).join(', ')+' (number '+pos+' in the queue).');
      Promise.resolve().then(()=>this.say(line)).catch(()=>{});return {ok:true,queued:true,position:pos,game:g};}
    const left=left0;if(left>0)return {ok:false,reason:'cooldown',left,message:this.settings.perGame?(shared&&this.last&&this.globalAt()>=(this.times[g.key]?this.times[g.key]+this.settings.cooldownMinutes*60000:0)?'The next game can be called in '+mins(left)+' ('+this.last.label+' was called by '+this.last.name+').':g.label+' can be called again in '+mins(left)+'.'):'The next game can be called in '+mins(left)+' ('+this.last.label+' was called by '+this.last.name+').'};
    return this.begin(g,who,source,now);
  }
  // Actually start a game and start its timer.
  begin(g,who,source,now=this.now()){
    try{this.starters[g.key].start(who);}catch(e){return {ok:false,reason:'start',message:g.label+' cannot start right now: '+clean(e?.message,160)};}
    if(!g.free)this.busyAt=now;this.last={at:now,key:g.key,label:g.label,name:who,source};this.times[g.key]=now;if(this.settings.perGame)this.told[g.key]=false;else this.told={};this.history.unshift({...this.last});this.history=this.history.slice(0,100);void this.persist();
    this.log('game call: '+who+' → '+g.label+' ('+source+')');
    const line='🎮 '+who+' called '+g.label+(source==='website'?' from the website':'')+'! Everyone: '+g.join+'. '+(this.settings.perGame?g.label+' can be called again':'Next viewer call')+' in '+this.settings.cooldownMinutes+' minutes'+(this.settings.perGame&&this.settings.globalMinutes>0?', any other game in '+this.settings.globalMinutes:'')+'.';
    Promise.resolve().then(()=>this.say(line)).catch(()=>{});
    return {ok:true,game:g};
  }
  // A chat line. Refusals are answered at most once every 20 seconds so a row of calls cannot flood chat.
  chat(chat){
    if(!this.settings.enabled||!this.settings.chat)return null;const word=clean(chat?.text,40).toLowerCase().split(' ')[0];if(word[0]!=='!')return null;
    const g=CALL_GAMES.find(x=>x.words.includes(word));if(!g)return null;
    if(this.starters[g.key]?.running?.())return null; // already going: the game's own handler answers (for example !quiz repeats the question)
    const r=this.call({key:g.key,name:chat.name||chat.login,source:'chat'});
    // 2.47.0: called too early: its countdown goes on screen (at most once every 20 seconds a game)
    if(!r.ok&&r.reason==='cooldown'&&this.settings.announce&&this.now()-(this.waitAt[g.key]||0)>=20000){this.waitAt[g.key]=this.now();try{this.onWait({key:g.key,label:g.label,command:g.words[0],readyAt:this.readyAt(g.key),by:clean(chat.name||chat.login,60),seconds:this.settings.announceSeconds});}catch{}}
    if(!r.ok&&r.message&&this.now()-this.toldAt>=20000){this.toldAt=this.now();const line='@'+(clean(chat.name||chat.login,60)||'viewer')+' '+r.message;Promise.resolve().then(()=>this.say(line)).catch(()=>{});}
    return r;
  }
  // Is this Worker entry a game call? (requests.mjs asks before treating it as an ordinary request.)
  isWeb(r){const k=clean(r?.key,20).toLowerCase();return CALL_GAMES.some(g=>webKey(g.key)===k);}
  // A website call read from the Worker. Old entries (the app was closed) and repeats are dropped silently.
  web(r){
    const id=clean(r?.id,40),k=clean(r?.key,20).toLowerCase(),g=CALL_GAMES.find(x=>webKey(x.key)===k);if(!id||!g||this.seen.has(id))return {ok:false,reason:'seen'};this.seen.add(id);if(this.seen.size>2000)this.seen=new Set([...this.seen].slice(-500));
    if(!this.settings.website)return {ok:false,reason:'off'};if(this.now()-(Number(r.at)||0)>3*60000)return {ok:false,reason:'old'};
    const name=this.known(clean(r.name,60));if(!name)return {ok:false,reason:'unknown name'};
    return this.call({key:g.key,name,source:'website'});
  }
  // Called every second. When a game becomes ready to call (its timer reaches zero, or the stream goes live with it ready)
  // it is announced once on screen: the game and the command that calls it. Games that become ready together share one card.
  tick(now=this.now()){
    if(!this.settings.enabled||!this.open()){if(this.queue.length){this.queue=[];}if(!this.open())this.told={};return null;}
    // Never over a game: nothing while one is running, nor for 20 seconds after it (its result card is still up).
    if(this.busy()){this.busyAt=now;return null;}if(now-(this.busyAt||0)<GAP_MS)return null;
    // 2.48.0: the queue. The next waiting game starts now. A game that cannot start yet (its own short cooldown) is tried
    // again every 5 seconds for 3 minutes, then given up; a call that has waited 45 minutes is dropped.
    while(this.queue.length){const q=this.queue[0],g=CALL_GAMES.find(x=>x.key===q.key);
      if(!g||!this.games().includes(g)||now-q.at>Math.max(45,this.settings.cooldownMinutes)*60000||this.cooldownLeft(now,q.key)>0){this.queue.shift();continue;}
      if(now<(q.retryAt||0))return null;const r=this.begin(g,q.name,q.source,now);
      if(r.ok){this.queue.shift();return null;}
      q.tries++;q.retryAt=now+5000;if(q.tries>=36){this.queue.shift();const line='⏳ '+g.label+' could not start and has left the queue. '+clean(r.message,160);Promise.resolve().then(()=>this.say(line)).catch(()=>{});continue;}
      return null;}
    if(!this.settings.announce)return null;
    // First time: as soon as it is ready. After that (2.47.0): a reminder every remindMinutes for as long as nobody calls it.
    const every=this.settings.remindMinutes*60000,idle=g=>!this.starters[g.key]?.running?.(),fresh=this.games().filter(g=>idle(g)&&!this.told[g.key]&&this.cooldownLeft(now,g.key)<=0),again=every>0?this.games().filter(g=>idle(g)&&this.told[g.key]&&this.cooldownLeft(now,g.key)<=0&&now-this.told[g.key]>=every):[];
    const ready=fresh.length?fresh:again;if(!ready.length)return null;for(const g of ready)this.told[g.key]=now;
    const card={games:ready.map(g=>({key:g.key,label:g.label,command:this.settings.chat?g.words[0]:''})),website:this.settings.website,seconds:this.settings.announceSeconds,reminder:!fresh.length};
    try{this.onReady(card);}catch{}return card;
  }
  // What the public website gets: the buttons, and when the next call is possible.
  share(){const games=this.settings.enabled&&this.settings.website?this.games():[],now=this.now();
    return {open:this.open()&&this.settings.website,queue:this.queue.map(q=>webKey(q.key)),cooldownMinutes:this.settings.cooldownMinutes,globalMinutes:this.settings.perGame?this.settings.globalMinutes:0,globalAt:this.globalAt()>now?this.globalAt():0,perGame:this.settings.perGame,readyAt:!this.settings.perGame&&this.cooldownLeft(now)>0?this.readyAt():0,busy:this.busy()||'',
      last:this.last?{name:this.last.name,label:this.last.label,at:this.last.at}:null,options:games.map(g=>({key:webKey(g.key),label:g.label,command:this.settings.chat?g.words[0]:'',readyAt:this.cooldownLeft(now,g.key)>0?this.readyAt(g.key):0}))};}
  // A game was played (however it was started): its reminder clock starts again.
  played(key){if(this.told[key])this.told[key]=this.now();}
  // For the on-screen Versus timer: which games can be called right now, and when the others can.
  strip(){const now=this.now(),on=this.settings.enabled&&this.open();return {open:on,busy:this.busy()||'',queue:this.queue.map(q=>q.label),games:on?this.games().map(g=>({label:g.label,command:this.settings.chat?g.words[0]:'',readyAt:this.cooldownLeft(now,g.key)>0?this.readyAt(g.key):0})):[]};}
  view(){const now=this.now();return {settings:this.settings,queue:this.queue.map(q=>({key:q.key,label:q.label,name:q.name,source:q.source,at:q.at})),open:this.open(),readyAt:this.readyAt(),left:this.cooldownLeft(now),busy:this.busy()||'',last:this.last,history:this.history.slice(0,20),
    games:CALL_GAMES.map(g=>({key:g.key,label:g.label,words:g.words,readyAt:this.readyAt(g.key),left:this.cooldownLeft(now,g.key),enabled:this.settings.games[g.key],gameOn:!!this.starters[g.key]&&this.starters[g.key].on()!==false}))};}
}
