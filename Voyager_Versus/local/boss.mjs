// Voyager Dreadnought (2.17): a chat co-op boss fight.
// The streamer calls the boss (Voyager Control, or !dreadnought from a moderator/broadcaster); chat types !join to
// board the fleet, then !fire (free) to attack. Cheers / Super Chats deal more damage and gifted subs the most.
// Events arrive from the "Voyager - Dreadnought" Streamer.bot action as voyager.boss.event broadcasts.
// Paid support only ever changes damage: the victory reward is the same points for every pilot who joined.
import {readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';

const FILE='dreadnought.json';
// 2.20.12: easier to defeat. Less hull (1,000 + 150 per pilot, was 4,000 + 350), harder-hitting !fire (15–30, was 12–22)
// every 3 s (was 4), four minutes on the clock (was three), and the Dreadnought's return fire knocks pilots out for 6 s
// (was 10) every 20 s (was 15). Cheers and gifted subs are unchanged.
export const BOSS_DEFAULTS={name:'The Dreadnought',lobbySeconds:60,battleSeconds:240,baseHp:1000,hpPerPilot:150,lateJoinHp:75,
  fireMin:15,fireMax:30,fireCooldown:3,bitDamage:2.5,giftDamage:600,victoryPoints:0,mvpBonus:50,victoryTickets:10,mvpTickets:10,chatCall:true,announce:true,stages:true,
  // 2.20.44 speed goals: destroyed within legendarySeconds of the battle starting → Legendary medal; within heroSeconds → Hero medal.
  // Either one adds speedBonusPct % to every fighting pilot's victory points.
  legendarySeconds:60,heroSeconds:120,speedBonusPct:10};
// Saved settings still on the old 2.20 balance move to the new one; anything you changed yourself is kept.
const OLD_BALANCE={battleSeconds:180,baseHp:4000,hpPerPilot:350,lateJoinHp:150,fireMin:12,fireMax:22,fireCooldown:4};
const BALANCE=2,STUN_MS=6000,ATTACK_MS=20000,ENRAGED_ATTACK_MS=10000;
/* 2.54.0 stages: the fight changes every quarter of the hull (setting `stages`, on by default).
   1  100–75%  Approach      as before: the main guns knock a few pilots out every 20 s.
   2   75–50%  Fighter screen the Dreadnought launches fighters; they strafe the fleet every 12 s (pilots hit are out for 3 s).
   3   50–25%  Bombing runs   shields go up (as before) and bombers join: a bombing run every 15 s (4 s out). Fighters keep coming.
   4   25–0%   Last stand     enraged (was at 20%): the main guns fire twice as often, starting with a double barrage. Everything keeps coming.
   A stage is never left once reached, and one big hit can pass through several at once. */
export const STAGES=[null,{name:'Approach',line:''},{name:'Fighter screen',line:'The Dreadnought launches its fighters! They strafe the fleet: pilots they hit are out for 3 seconds.'},
  {name:'Bombing runs',line:'Shields up, and bombers are inbound! Pilots caught in a bombing run are out for 4 seconds.'},{name:'Last stand',line:'It is ENRAGED and throwing everything it has. Finish it!'}];
export const stageOf=frac=>frac>.75?1:frac>.5?2:frac>.25?3:4;
const FIGHTER_MS=12000,FIGHTER_STUN=3000,BOMBER_MS=15000,BOMBER_STUN=4000;
const LIMITS={lobbySeconds:[10,300],battleSeconds:[60,900],baseHp:[500,1e6],hpPerPilot:[0,1e5],lateJoinHp:[0,1e5],fireMin:[1,1000],fireMax:[1,2000],
  fireCooldown:[1,60],bitDamage:[0,100],giftDamage:[0,1e5],victoryPoints:[0,1e6],mvpBonus:[0,1e5],victoryTickets:[0,1000],mvpTickets:[0,1000],legendarySeconds:[0,900],heroSeconds:[0,900],speedBonusPct:[0,500]};
const RESULT_MS=25000,FEED=12,EFFECTS=40;
const clean=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max);
const PLATFORMS=['twitch','youtube','kick'];

export function normalizeBossSettings(raw={}){
  const r=raw&&typeof raw==='object'?raw:{},s={...BOSS_DEFAULTS};
  for(const [k,[min,max]] of Object.entries(LIMITS)){if(r[k]===undefined)continue;const n=Number(r[k]);if(!Number.isFinite(n)||n<min||n>max)throw new Error(k+' must be between '+min+' and '+max+'.');s[k]=k==='bitDamage'?Math.round(n*100)/100:Math.round(n);}
  if(s.fireMax<s.fireMin)throw new Error('The most !fire damage must be at least the least damage.');
  if(s.heroSeconds<s.legendarySeconds)throw new Error('The Hero time must be at least the Legendary time.');
  if(r.name!==undefined){const n=clean(r.name,40);if(!n)throw new Error('Give the boss a name.');s.name=n;}
  for(const k of ['chatCall','announce','stages'])if(r[k]!==undefined)s[k]=r[k]===true;
  return s;
}

// Speed goal for a victory: 'legendary', 'hero' or '' (0 seconds turns a goal off). mm:ss for chat and the overlay.
export function speedGoal(s,elapsedMs){if(s.legendarySeconds>0&&elapsedMs<=s.legendarySeconds*1000)return 'legendary';if(s.heroSeconds>0&&elapsedMs<=s.heroSeconds*1000)return 'hero';return '';}
export const clock=ms=>{const t=Math.max(0,Math.round(ms/1000));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};
export class BossFight{
  constructor({dataDir,now=Date.now,random=Math.random,say=()=>{},onResult=()=>{},onTickets=()=>{}}={}){
    this.onResult=onResult;this.onTickets=onTickets;this.dataDir=dataDir;this.now=now;this.random=random;this.say=say;this.settings={...BOSS_DEFAULTS};this.history=[];this.battle=null;
    this.receipts=new Map();this.saving=Promise.resolve();this.seq=0;
  }
  async load(){try{const raw=JSON.parse(await readFile(join(this.dataDir,FILE),'utf8'));const saved={...(raw.settings||{})};if(raw.balance!==BALANCE)for(const [k,v] of Object.entries(OLD_BALANCE))if(saved[k]===v)delete saved[k];if(!raw.ticketRewards){saved.victoryPoints=0;saved.mvpBonus=50;saved.victoryTickets=10;saved.mvpTickets=10;}this.settings=normalizeBossSettings(saved);if(raw.balance!==BALANCE||!raw.ticketRewards)this.persist();this.history=Array.isArray(raw.history)?raw.history.slice(0,30):[];}catch{}return this;}
  persist(){if(!this.dataDir)return this.saving;const data=JSON.stringify({schema:1,balance:BALANCE,ticketRewards:true,settings:this.settings,history:this.history}),tmp=join(this.dataDir,FILE+'.tmp');this.saving=this.saving.then(async()=>{await writeFile(tmp,data);await rename(tmp,join(this.dataDir,FILE));}).catch(()=>{});return this.saving;}
  configure(raw){if(this.active())throw new Error('Change settings between fights.');this.settings=normalizeBossSettings({...this.settings,...raw});this.persist();return this.view();}
  active(){return !!this.battle&&['lobby','battle'].includes(this.battle.phase);}
  busy(){return !!this.battle&&this.battle.phase!=='done';}
  announce(text){if(this.settings.announce&&!this.battle?.demo)try{this.say(text);}catch{}}
  note(text,kind='system'){const b=this.battle;if(!b)return;b.feed.unshift({id:++this.seq,at:this.now(),text,kind});b.feed.length=Math.min(b.feed.length,FEED);}

  // ---------- streamer controls ----------
  call({demo=false,by='Voyager Control'}={}){
    if(this.active())throw new Error(this.settings.name+' is already here.');
    const now=this.now(),s=this.settings;
    this.battle={id:now,demo,phase:'lobby',calledBy:clean(by,60),calledAt:now,lobbyEndsAt:now+s.lobbySeconds*1000,startedAt:0,endsAt:0,
      hp:s.baseHp,maxHp:s.baseHp,pilots:new Map(),feed:[],effects:[],shieldUntil:0,shieldsUsed:0,enraged:false,stage:1,nextFighterAt:0,nextBomberAt:0,barrage:false,nextAttackAt:0,outcome:null,endedAt:0,anonymous:{damage:0,bits:0,gifts:0},demoAt:0};
    this.note(s.name+' is approaching! Type !join to board the fleet.','alert');
    this.announce('⚠ '+s.name+' is approaching! Type !join in the next '+s.lobbySeconds+' seconds to board the Voyager fleet, then !fire and !shoot to attack. Cheers and gifted subs hit harder.');
    return this.view();
  }
  start(){const b=this.battle;if(!b||b.phase!=='lobby')throw new Error('Call the boss first.');this.begin(this.now());return this.view();}
  cancel(){if(!this.busy())throw new Error('No fight is running.');const demo=this.battle.demo;this.battle=null;if(!demo)this.announce('The Dreadnought has withdrawn. Stand down, pilots.');return this.view();}
  begin(now){
    const b=this.battle,s=this.settings;b.phase='battle';b.startedAt=now;b.endsAt=now+s.battleSeconds*1000;
    b.maxHp=b.hp=s.baseHp+s.hpPerPilot*b.pilots.size;b.nextAttackAt=now+ATTACK_MS;
    this.note('Battle stations! '+b.pilots.size+' pilot'+(b.pilots.size===1?'':'s')+' engage '+s.name+'.','alert');
    this.announce('🚀 '+b.pilots.size+' pilot'+(b.pilots.size===1?'':'s')+' engage '+s.name+'! Type !fire and !shoot to attack — one of each every '+s.fireCooldown+' s counts, extra messages are ignored, so no need to spam (Twitch mutes spammers). '+Math.round(s.battleSeconds/60*10)/10+' minutes on the clock. Late pilots can still !join.');
  }

  // ---------- chat events (from the Streamer.bot action) ----------
  receive(ev){
    if(!ev||typeof ev!=='object')return {ok:false,ignored:true};
    const kind=ev.kind,platform=String(ev.platform||'').toLowerCase();if(!PLATFORMS.includes(platform))return {ok:false,ignored:true};
    this.lastEvent={at:this.now(),kind:clean(kind,10),platform};
    const userId=clean(ev.userId,128),name=clean(ev.name||ev.login,60)||'Anonymous',login=clean(ev.login,60).toLowerCase(),key=userId?platform+':'+userId:login&&(kind==='join'||kind==='fire'||kind==='shoot')?platform+':@'+login:'';
    if(kind==='call'){
      if(!this.settings.chatCall||!(Number(ev.role)>=3||ev.broadcaster===true))return {ok:false,ignored:true};
      if(this.active())return {ok:false,message:'Already here.'};
      this.call({by:name});return {ok:true};
    }
    const b=this.battle;if(!b||!['lobby','battle'].includes(b.phase))return {ok:false,ignored:true};
    if(kind==='join')return this.join(key,name,login,platform);
    if(kind==='fire')return this.fire(key);
    if(kind==='shoot')return this.fire(key,'shoot'); // 2.21.11: second free command, its own cooldown, half the damage
    if(kind==='bits'||kind==='gift'){
      let amount=Math.floor(Number(ev.amount));if(!Number.isFinite(amount)||amount<=0)return {ok:false,ignored:true};
      amount=Math.min(amount,kind==='gift'?1000:1e6);
      // The same Kick gift can arrive as a mass gift and as single gifts: count each recipient receipt once.
      if(kind==='gift'&&Array.isArray(ev.receipts)&&ev.receipts.length){
        const fresh=ev.receipts.map(r=>clean(r,200)).filter(r=>r&&!this.receipts.has(r));
        for(const r of fresh)this.receipts.set(r,this.now());while(this.receipts.size>5000)this.receipts.delete(this.receipts.keys().next().value);
        amount=fresh.length;if(!amount)return {ok:false,ignored:true};
      }
      return this.support(kind,key,name,login,platform,amount);
    }
    return {ok:false,ignored:true};
  }
  join(key,name,login,platform){
    const b=this.battle;if(!key)return {ok:false,ignored:true};
    if(b.pilots.has(key))return {ok:false,ignored:true};
    if(b.pilots.size>=500)return {ok:false,message:'The fleet is full.'};
    const p={key,name,login,platform,slot:b.pilots.size,damage:0,fires:0,bits:0,gifts:0,joinedAt:this.now(),stunnedUntil:0,lastFire:0};b.pilots.set(key,p);
    if(b.phase==='battle'&&this.settings.lateJoinHp){b.maxHp+=this.settings.lateJoinHp;b.hp+=this.settings.lateJoinHp;}
    this.note(name+' boarded the fleet.','join');return {ok:true};
  }
  // !fire (lasers) and, since 2.21.11, !shoot (cannons): two free commands with separate cooldowns, so a pilot can use both each
  // cooldown window; !shoot deals half of what !fire would.
  fire(key,kind='fire'){
    const b=this.battle,now=this.now(),s=this.settings,p=b.pilots.get(key),last=kind==='shoot'?'lastShoot':'lastFire';
    if(b.phase!=='battle'||!p)return {ok:false,ignored:true};
    if(now-(p[last]||0)<s.fireCooldown*1000)return {ok:false,ignored:true};
    p[last]=now;
    if(p.stunnedUntil>now)return {ok:false,ignored:true};
    let dmg=s.fireMin+Math.floor(this.random()*(s.fireMax-s.fireMin+1));const crit=this.random()<.06;if(crit)dmg*=3;
    if(kind==='shoot')dmg=Math.max(1,Math.round(dmg/2));
    if(b.shieldUntil>now)dmg=Math.max(1,Math.round(dmg/2));
    p.fires++;if(kind==='shoot')p.shots=(p.shots||0)+1;this.hit(p,dmg,kind==='shoot'?'cannon':'laser',crit);return {ok:true,damage:dmg,kind};
  }
  support(kind,key,name,login,platform,amount){
    const b=this.battle,s=this.settings;let p=key?b.pilots.get(key):null;
    if(key&&!p){this.join(key,name,login,platform);p=b.pilots.get(key);}
    const dmg=Math.round(kind==='gift'?amount*s.giftDamage:amount*s.bitDamage);
    if(p){p[kind==='gift'?'gifts':'bits']+=amount;}else{b.anonymous[kind==='gift'?'gifts':'bits']+=amount;}
    const label=kind==='gift'?amount+' gifted sub'+(amount===1?'':'s'):amount.toLocaleString('en')+(platform==='youtube'?' Super Chat power':' bits');
    if(b.phase==='lobby'){
      // Support during the countdown is stored as a strike that lands the moment battle starts.
      b.pending=(b.pending||[]).concat({key,dmg,kind,name:p?.name||name});this.note((p?.name||name)+' loaded '+label+' of firepower!',kind);return {ok:true,damage:dmg};
    }
    this.hit(p,dmg,kind==='gift'?'torpedo':'missile',false,p?null:name);this.note((p?.name||name)+' unleashed '+label+' · '+dmg.toLocaleString('en')+' damage!',kind);
    return {ok:true,damage:dmg};
  }
  // 2.20.22 Comms Relay: chat charges the relay; when it fires, the whole fleet hits for a share of the hull.
  relayStrike(pct,crew){
    const b=this.battle;if(!b||b.phase!=='battle')return 0;
    const dmg=Math.max(1,Math.round(b.maxHp*Math.max(.1,Math.min(20,Number(pct)||2))/100));
    this.note('COMMS RELAY! '+crew+' crew charged a fleet barrage: '+dmg.toLocaleString('en')+' damage.','alert');
    this.hit(null,dmg,'relay',false,'Comms relay');return dmg;
  }
  hit(p,dmg,kind,crit,anonName){
    const b=this.battle,now=this.now();if(b.phase!=='battle')return;
    const real=Math.min(dmg,b.hp);b.hp-=real;if(p)p.damage+=real;else b.anonymous.damage+=real;
    if(real>0&&b.hp<=0)b.lastHit={key:p?.key||'',at:now};
    b.effects.push({id:++this.seq,at:now,kind,damage:dmg,crit,slot:p?p.slot:-1,name:p?.name||anonName||'Anonymous'});if(b.effects.length>EFFECTS)b.effects.splice(0,b.effects.length-EFFECTS);
    const frac=b.hp/b.maxHp;
    if(b.shieldsUsed===0&&frac<=.5&&b.hp>0){b.shieldsUsed=1;b.shieldUntil=now+8000;this.note('SHIELDS UP! !fire and !shoot damage is halved for 8 seconds. Missiles and torpedoes punch through.','alert');}
    // 2.54.0: with stages on, each quarter of the hull lost starts the next stage (and the enrage moves from 20% to the last quarter).
    if(this.settings.stages&&b.hp>0){const want=stageOf(frac);while(b.stage<want){b.stage++;const st=STAGES[b.stage];
      if(b.stage===2)b.nextFighterAt=now+2500;if(b.stage===3)b.nextBomberAt=now+3000;if(b.stage===4)b.barrage=true;
      b.effects.push({id:++this.seq,at:now,kind:'stage',stage:b.stage,name:st.name});this.note('STAGE '+b.stage+' · '+st.name.toUpperCase()+': '+st.line,'alert');
      if(b.stage<4)this.announce((b.stage===2?'🛩':'💣')+' Stage '+b.stage+' of 4, '+st.name+': '+this.settings.name+' is at '+Math.ceil(frac*100)+'%. '+st.line+' Keep firing!');}}
    if(!b.enraged&&frac<=(this.settings.stages?.25:.2)&&b.hp>0){b.enraged=true;b.nextAttackAt=Math.min(b.nextAttackAt,now+4000);this.note(this.settings.name+' is ENRAGED! It attacks faster.','alert');this.announce('🔥 '+(this.settings.stages?'Stage 4 of 4, Last stand: ':'')+this.settings.name+' is down to '+(this.settings.stages?25:20)+'% and ENRAGED! Keep firing!');}
    if(b.hp<=0)this.finish('victory');
  }
  bossAttack(now){
    const b=this.battle,ready=[...b.pilots.values()].filter(p=>p.stunnedUntil<=now);if(!ready.length)return;
    let n=Math.max(1,Math.min(5,Math.floor(ready.length/5)+(b.enraged?1:0)));const hits=[];if(b.barrage){b.barrage=false;n=Math.min(8,n*2);} // the last stand opens with a double barrage
    for(let i=0;i<n&&ready.length;i++){const p=ready.splice(Math.floor(this.random()*ready.length),1)[0];p.stunnedUntil=now+STUN_MS;hits.push(p);}
    b.effects.push({id:++this.seq,at:now,kind:'boss',slots:hits.map(p=>p.slot),names:hits.map(p=>p.name)});
    this.note(this.settings.name+' hit '+hits.map(p=>p.name).join(', ')+'! Systems down for '+STUN_MS/1000+' seconds.','boss');
  }
  // 2.54.0: a fighter strafing run or a bombing run. A small fleet is often missed (the run is still shown), so one or two
  // pilots are not kept out of the fight.
  run(now,kind){
    const b=this.battle,bomb=kind==='bombers',ready=[...b.pilots.values()].filter(p=>p.stunnedUntil<=now),hits=[];
    let n=bomb?Math.max(1,Math.min(4,Math.floor(ready.length/6))):Math.max(1,Math.min(3,Math.floor(ready.length/8)));
    if(ready.length<4&&this.random()<.5)n=0;
    for(let i=0;i<n&&ready.length;i++){const p=ready.splice(Math.floor(this.random()*ready.length),1)[0];p.stunnedUntil=now+(bomb?BOMBER_STUN:FIGHTER_STUN);hits.push(p);}
    b.effects.push({id:++this.seq,at:now,kind,slots:hits.map(p=>p.slot),names:hits.map(p=>p.name)});
    if(hits.length)this.note((bomb?'Bombing run on ':'Fighters strafed ')+hits.map(p=>p.name).join(', ')+'! Out for '+(bomb?BOMBER_STUN:FIGHTER_STUN)/1000+' seconds.','boss');
    return hits.length;
  }
  finish(outcome){
    const b=this.battle,now=this.now(),s=this.settings;if(!b||b.phase!=='battle')return;
    b.phase='result';b.outcome=outcome;b.endedAt=now;
    const pilots=[...b.pilots.values()].sort((a,c)=>c.damage-a.damage||a.joinedAt-c.joinedAt),mvp=pilots[0]&&pilots[0].damage>0?pilots[0]:null;
    const total=b.maxHp-b.hp,elapsed=now-b.startedAt;
    // 2.20.44 speed goals: a fast kill earns the Legendary or Hero medal and a bonus on the victory points.
    const speed=outcome==='victory'?speedGoal(s,elapsed):'',bonus=speed?Math.round(s.victoryPoints*s.speedBonusPct/100):0,reward=s.victoryPoints+bonus;
    b.speed=speed;b.bonus=bonus;b.reward=reward;b.elapsed=elapsed;
    this.note(outcome==='victory'?(speed==='legendary'?'LEGENDARY! ':speed==='hero'?'HEROIC! ':'')+s.name+' destroyed in '+clock(elapsed)+'! Victory, pilots!':s.name+' escaped with '+Math.ceil(b.hp/b.maxHp*100)+'% hull left. No tickets awarded.','alert');
    if(!b.demo){
      // 2.28.0: a victory pays tickets for the active ticketed giveaway (victoryTickets each, mvpTickets more for the MVP); points are optional.
      const fought=outcome==='victory'?pilots.filter(p=>p.fires>0||p.bits>0||p.gifts>0):[],rewarded=reward>0?fought:[];
      const tix=outcome==='victory'?fought.map(p=>({key:p.key,name:p.name,login:p.login||'',tickets:s.victoryTickets+(mvp&&p.key===mvp.key?s.mvpTickets:0)})).filter(g=>g.tickets>0):[];
      if(mvp&&outcome==='victory'&&s.mvpTickets>0&&!tix.some(g=>g.key===mvp.key))tix.push({key:mvp.key,name:mvp.name,login:mvp.login||'',tickets:s.mvpTickets});
      this.history.unshift({id:b.id,name:s.name,outcome,startedAt:b.startedAt,endedAt:now,maxHp:b.maxHp,damage:total,pilots:pilots.length,
        mvp:mvp?{key:mvp.key,name:mvp.name,platform:mvp.platform,damage:mvp.damage}:null,mvpBonus:mvp&&outcome==='victory'?s.mvpBonus:0,top:pilots.slice(0,5).map(p=>({name:p.name,platform:p.platform,damage:p.damage})),
        stage:b.stage||1,reward,base:s.victoryPoints,bonus,speed,elapsed,rewarded:rewarded.map(p=>({key:p.key,name:p.name,platform:p.platform})),tickets:outcome==='victory'?s.victoryTickets:0,mvpTickets:mvp&&outcome==='victory'?s.mvpTickets:0,ticketPilots:tix.length});
      this.history=this.history.slice(0,30);this.persist();
      // Voyager Medals (2.18): who fought, torpedoes fired, the MVP, the killing blow and (2.20.44) the speed goal.
      try{this.onResult({id:b.id,outcome,endsAt:b.endsAt,endedAt:now,mvpKey:mvp?.key||'',lastHit:b.lastHit||null,speed,elapsed,
        pilots:pilots.map(p=>({key:p.key,name:p.name,platform:p.platform,damage:p.damage,fires:p.fires,bits:p.bits,gifts:p.gifts}))});}catch{}
      if(tix.length)try{this.onTickets({id:'boss-'+b.id,reason:'Voyager Dreadnought victory: '+s.name,grants:tix});}catch{}
      const prize=[s.victoryTickets>0?s.victoryTickets+' giveaway ticket'+(s.victoryTickets===1?'':'s'):'',reward>0?reward+' Voyager points'+(bonus>0?' (+'+s.speedBonusPct+'% speed bonus)':''):''].filter(Boolean).join(' and ');
      const mvpPrize=mvp?[s.mvpBonus>0?s.mvpBonus+' Voyager points':'',s.mvpTickets>0?s.mvpTickets+' more ticket'+(s.mvpTickets===1?'':'s'):''].filter(Boolean).join(' and '):'';
      const medal=speed==='legendary'?' LEGENDARY: destroyed in '+clock(elapsed)+' — every pilot who fought earns the Legendary Strike medal':speed==='hero'?' HEROIC: destroyed in '+clock(elapsed)+' — every pilot who fought earns the Hero of the Fleet medal':'';
      this.announce(outcome==='victory'
        ?'💥 '+s.name+' is destroyed! '+pilots.length+' pilots dealt '+total.toLocaleString('en')+' damage.'+(mvp?' MVP: '+mvp.name+' ('+mvp.damage.toLocaleString('en')+')'+(mvpPrize?' earns '+mvpPrize:'')+'.':'')+(medal?medal+(prize?' and '+prize+'.':'.'):prize&&fought.length?' Every pilot who fought earns '+prize+'.':'')
        :'☠ '+s.name+' escaped with '+Math.ceil(b.hp/b.maxHp*100)+'% hull left. No tickets this time. Regroup, pilots: it will be back.');
    }
  }
  // Called about ten times a second by the host.
  tick(){
    const b=this.battle;if(!b)return;const now=this.now();
    if(b.demo)this.demoStep(now);
    if(b.phase==='lobby'&&now>=b.lobbyEndsAt){
      if(!b.pilots.size&&!(b.pending||[]).length){this.note('Nobody boarded. '+this.settings.name+' moves on.','alert');b.phase='result';b.outcome='empty';b.endedAt=now;if(!b.demo)this.announce('Nobody boarded the fleet. '+this.settings.name+' drifts away… for now.');return;}
      this.begin(now);for(const x of b.pending||[])this.hit(x.key?b.pilots.get(x.key):null,x.dmg,x.kind==='gift'?'torpedo':'missile',false,x.name);b.pending=[];
    }
    if(b.phase==='battle'){
      if(now>=b.nextAttackAt){this.bossAttack(now);b.nextAttackAt=now+(b.enraged?ENRAGED_ATTACK_MS:ATTACK_MS);}
      if(b.stage>=2&&now>=b.nextFighterAt){this.run(now,'fighters');b.nextFighterAt=now+FIGHTER_MS;}
      if(b.stage>=3&&now>=b.nextBomberAt){this.run(now,'bombers');b.nextBomberAt=now+BOMBER_MS;}
      if(now>=b.endsAt)this.finish('escaped');
    }
    if(b.phase==='result'&&now-b.endedAt>RESULT_MS)b.phase='done';
  }
  // Preview with simulated chat (never rewarded, never announced).
  demoStep(now){
    const b=this.battle;if(now-b.demoAt<350)return;b.demoAt=now;
    const names=['NebulaKnight','AuroraFox','StarDrifter','Lyra','OrbitKeeper','CometRider','NovaCaptain','LunarScout','VoidRunner','Quasar','Halcyon','Ion'];
    const i=Math.floor(this.random()*names.length),platform=PLATFORMS[i%3],key=platform+':demo'+i;
    if(b.phase==='lobby'&&b.pilots.size<names.length)this.join(key,names[i],names[i].toLowerCase(),platform);
    if(b.phase==='battle'){const r=this.random();if(r<.03)this.support('gift',key,names[i],'',platform,1+Math.floor(this.random()*3));else if(r<.08)this.support('bits',key,names[i],'',platform,100*(1+Math.floor(this.random()*5)));else{const p=b.pilots.get(key);if(p)p.lastFire=0;this.fire(key);}}
  }
  // Victory rewards for Missions › Points owed (same points for every pilot who fought).
  rewardBatches(){return [...this.history.filter(h=>h.outcome==='victory'&&h.reward>0&&h.rewarded?.length).slice(0,10).map(h=>({id:h.id,title:h.name+' defeated'+(h.speed==='legendary'?' · Legendary kill in '+clock(h.elapsed)+' (+'+h.bonus+' bonus)':h.speed==='hero'?' · Heroic kill in '+clock(h.elapsed)+' (+'+h.bonus+' bonus)':''),reward:h.reward,pilots:h.rewarded})),
    // 2.20.90: on a victory the MVP (most damage) earns a bonus on top, celebrated on the Dreadnought stage. An escape still pays nothing.
    ...this.history.filter(h=>h.mvp?.key&&h.mvpBonus>0).slice(0,10).map(h=>({id:h.id+'-mvp',title:h.name+' MVP · '+Number(h.mvp.damage).toLocaleString('en')+' damage',reward:h.mvpBonus,pilots:[{key:h.mvp.key,name:h.mvp.name,platform:h.mvp.platform}]}))];}
  overlay(){
    const b=this.battle,now=this.now(),s=this.settings;
    if(!b||b.phase==='done')return {serverAt:now,phase:'idle',name:s.name};
    const pilots=[...b.pilots.values()];
    return {serverAt:now,phase:b.phase,id:b.id,demo:b.demo,name:s.name,hp:b.hp,maxHp:b.maxHp,lobbyEndsAt:b.lobbyEndsAt,endsAt:b.endsAt,startedAt:b.startedAt,endedAt:b.endedAt,
      outcome:b.outcome,shield:b.shieldUntil>now,shieldUntil:b.shieldUntil,enraged:b.enraged,stages:!!s.stages,step:b.stage||1,stepName:STAGES[b.stage||1].name, // 'step', because the overlay route already uses 'stage' for the Dreadnought stage page
      victoryPoints:b.phase==='result'&&b.reward!==undefined?b.reward:s.victoryPoints,
      victoryTickets:s.victoryTickets,mvpTickets:s.mvpTickets,speed:b.speed||'',bonus:b.bonus||0,elapsed:b.phase==='result'?b.elapsed||0:0,mvpBonus:s.mvpBonus,goals:{legendary:s.legendarySeconds,hero:s.heroSeconds,bonusPct:s.speedBonusPct},
      pilots:pilots.length,cooldown:s.fireCooldown,fleet:pilots.slice(0,12).map(p=>({slot:p.slot,name:p.name,platform:p.platform,stunned:p.stunnedUntil>now,fireAt:(p.lastFire||0)+s.fireCooldown*1000,shootAt:(p.lastShoot||0)+s.fireCooldown*1000})), // 2.21.14: reload timers for the stage
      leaders:pilots.filter(p=>p.damage>0).sort((a,c)=>c.damage-a.damage).slice(0,5).map(p=>({name:p.name,platform:p.platform,damage:p.damage})),
      feed:b.feed.slice(0,6),effects:b.effects.filter(e=>now-e.at<6000),
      damage:{fire:pilots.reduce((a,p)=>a+p.fires,0),bits:pilots.reduce((a,p)=>a+p.bits,0)+b.anonymous.bits,gifts:pilots.reduce((a,p)=>a+p.gifts,0)+b.anonymous.gifts}};
  }
  view(){return {settings:this.settings,defaults:BOSS_DEFAULTS,live:this.overlay(),lastEvent:this.lastEvent||null,history:this.history.slice(0,10).map(({rewarded,...h})=>({...h,rewardedCount:rewarded?.length||0}))};}
}
