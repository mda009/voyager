/* Voyager Slipstream Race (3.7.0, asked for: replaces Bounty Hunt). Viewers race each other to the Voyager gate.
     JOIN      !race (or !join) while the grid is forming
     FREE      !boost   a five-second burst of speed, twice a race for each racer
     CHEERS    bits     an ion pulse that slows the leaders
     SUBS      a sub or resub puts a tractor beam on the leader; gifted subs lay a minefield across the front of the pack
     HAZARDS   every twenty seconds or so something upsets the race: asteroids, a solar flare, a wormhole, stalled engines, a tailwind
   A race takes about two and a half minutes (raceSeconds). The first across the line wins.
   Tickets (3.7.1, the owner's rule): every racer earns `tickets` (2) for taking part; a racer who cheered 100 bits or more
   during the race earns `bitsTickets` more, and a racer who gifted subs during the race earns `giftTickets` more, each once
   a race however much they gave; the winner earns `winnerTickets` more, so 12 in all by default, plus Voyager points.
   The extras go to racers only: cheering or gifting without lining up earns nothing. A racer who has just been slowed is
   shielded for a few seconds so nobody can be held back for a whole race. Practice races pay nothing. */
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

export const JOIN_WORDS=['!race','!join'],BOOST_WORDS=['!boost'];
export const RACE_DEFAULTS={enabled:true,announce:true,practice:false,lobbySeconds:30,raceSeconds:150,cooldownSeconds:120,tickets:2,bitsTickets:2,giftTickets:2,winnerTickets:10,winnerPoints:50}; // 3.7.1: 2 for taking part, winner 12 in all
// Speeds are fractions of the track per second. pace: an average racer with no help needs raceSeconds × pace to finish, so the
// winner (good form, two boosts) crosses the line at about raceSeconds.
export const RULES={pace:1.06,boosts:2,boostSeconds:5,boostFactor:1.7,formEvery:8000,formSpread:.07,draft:.05,
  bitsMin:100,bitsTargets:3,bitsFactor:.55,bitsBase:4,bitsPer:2,bitsCap:12,subFactor:.35,subSeconds:8,giftFactor:.5,giftSeconds:8,giftCap:5,
  shield:6000,hazardFirst:[18000,28000],hazardEvery:[16000,26000],hazardStop:15000,finishTail:12000,overtime:30000,result:25000,maxRacers:2000};
export const HAZARDS=[
  {key:'asteroids',label:'ASTEROID FIELD',line:'Asteroids across the track: some of the pack is picking its way through'},
  {key:'flare',label:'SOLAR FLARE',line:'A solar flare hits the front of the pack'},
  {key:'wormhole',label:'WORMHOLE',line:'A wormhole opens at the back of the field'},
  {key:'stall',label:'ENGINE STALL',line:'Engines cut out'},
  {key:'tailwind',label:'SLIPSTREAM SURGE',line:'A surge lifts the back half of the field'}];
const LIMITS={lobbySeconds:[10,120],raceSeconds:[60,300],cooldownSeconds:[0,3600],tickets:[0,100],bitsTickets:[0,100],giftTickets:[0,100],winnerTickets:[0,100],winnerPoints:[0,100000]};
const LABELS={lobbySeconds:'Seconds to join before the race',raceSeconds:'Race seconds',cooldownSeconds:'Cooldown between races',tickets:'Tickets for each racer',bitsTickets:'Extra tickets for a racer who cheered',giftTickets:'Extra tickets for a racer who gifted subs',winnerTickets:'Extra tickets for the winner',winnerPoints:'Voyager points for the winner'};
const PLATFORMS=['twitch','youtube','kick'];
const clean=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);

export function normalizeRaceSettings(raw={},base=RACE_DEFAULTS){
  const r=raw&&typeof raw==='object'?raw:{},out={};
  for(const k of ['enabled','announce','practice'])out[k]=r[k]===undefined?!!base[k]:!!r[k];
  for(const [k,[min,max]] of Object.entries(LIMITS)){const n=Number(r[k]===undefined?base[k]:r[k]);if(!Number.isInteger(n)||n<min||n>max)throw new Error(LABELS[k]+' must be '+min+' to '+max+'.');out[k]=n;}
  return out;
}

export class SlipstreamRace{
  // say(text): chat. key(chat): the viewer's key. onTickets({id,reason,grants}): giveaway tickets. onResult(result): winner's points, stream awards.
  constructor({dataDir,say=()=>{},key=c=>(c?.platform||'twitch')+':'+String(c?.userId||c?.login||'').toLowerCase(),onTickets=()=>{},onResult=()=>{},now=Date.now,random=Math.random}={}){
    this.dataDir=dataDir;this.file=join(dataDir,'race.json');this.say=say;this.key=key;this.onTickets=onTickets;this.onResult=onResult;this.now=now;this.random=random;
    this.settings=normalizeRaceSettings({});this.stats={races:0,racers:0,boosts:0,hazards:0};this.history=[];this.race=null;this.lastEndedAt=0;this.receipts=new Map();this.seq=0;
  }
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));const saved={...(raw.settings||{})};
    if(!(raw.schema>=2)&&saved.tickets===10&&saved.winnerTickets===2){saved.tickets=2;saved.winnerTickets=10;} // 3.7.1, once: the 3.7.0 defaults become the new payout
    this.settings=normalizeRaceSettings(saved);this.stats={...this.stats,...(raw.stats||{})};this.history=Array.isArray(raw.history)?raw.history.slice(0,20):[];}catch{}return this;}
  async persist(){try{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,JSON.stringify({schema:2,settings:this.settings,stats:this.stats,history:this.history},null,1));await rename(tmp,this.file);}catch{}}
  configure(raw={}){this.settings=normalizeRaceSettings({...this.settings,...raw});if(!this.settings.enabled&&this.race)this.stop();void this.persist();return this.view();}
  cooldownLeft(now=this.now()){return Math.max(0,this.lastEndedAt+this.settings.cooldownSeconds*1000-now);}
  active(){return !!this.race&&this.race.phase!=='result';}
  between(pair){return pair[0]+this.random()*(pair[1]-pair[0]);}
  start({practice=false}={}){
    const s=this.settings,now=this.now();
    if(!s.enabled)throw new Error('Turn Slipstream Race on first.');if(this.race)throw new Error('A race is already under way.');
    const left=this.cooldownLeft(now);if(left>0)throw new Error('Cooling down: '+Math.ceil(left/1000)+' seconds until the next race.');
    this.race={id:randomUUID().slice(0,8),practice:!!(practice||s.practice),startedAt:now,phase:'lobby',phaseAt:now,phaseEndsAt:now+s.lobbySeconds*1000,racers:new Map(),tickAt:now,
      hazardAt:0,hazards:0,events:[],feed:[],finished:0,winnerAt:0,told:false,result:null};
    if(s.announce)this.say('🏁 SLIPSTREAM RACE: the grid is forming. Type !race in the next '+s.lobbySeconds+' seconds to line up. Two free !boost each once it starts.'+(this.race.practice?' (Practice race: no tickets.)':''));
    return this.view();
  }
  stop(){if(!this.race)return this.view();this.race=null;this.lastEndedAt=0;if(this.settings.announce)this.say('🏁 Slipstream Race called off.');return this.view();}
  note(kind,name,amount,extra){const r=this.race,e={seq:++this.seq,kind,name,amount,at:this.now(),...(extra||{})};r.events.push(e);if(r.events.length>24)r.events.shift();if(kind!=='join'){r.feed.push({kind,name,amount,...(extra||{})});if(r.feed.length>10)r.feed.shift();}}
  racer(key,name,login,platform){const r=this.race;let m=r.racers.get(key);
    if(!m){if(r.phase!=='lobby'||r.racers.size>=RULES.maxRacers)return null;
      m={key,name:clean(name||login,60)||'Racer',login:clean(login,60).toLowerCase(),platform,n:r.racers.size,joinedAt:this.now(),p:0,bits:0,gifts:0,boosts:0,boostUntil:0,slowUntil:0,slow:1,shieldUntil:0,liftUntil:0,form:1,formTo:1,formAt:0,finishedAt:0,place:0,hit:0};
      r.racers.set(key,m);this.note('join',m.name,r.racers.size);}return m;}
  chat(chat){
    const r=this.race;if(!r||r.phase==='result')return null;const word=clean(chat?.text,40).toLowerCase().split(' ')[0],joining=JOIN_WORDS.includes(word),boosting=BOOST_WORDS.includes(word);if(!joining&&!boosting)return null;
    const key=this.key(chat);if(!key)return null;const now=this.now();
    if(r.phase==='lobby'){const m=this.racer(key,chat.name,chat.login,String(key).split(':')[0]);return m?{ok:true,joined:true}:{ok:false,full:true};}
    const m=r.racers.get(key);if(!m)return {ok:false,late:true}; // the grid closed when the race started
    if(!boosting)return {ok:true,joined:true};
    if(m.finishedAt)return {ok:false,finished:true};if(m.boosts>=RULES.boosts)return {ok:false,spent:true};if(m.boostUntil>now)return {ok:false,burning:true};
    m.boosts++;m.boostUntil=now+RULES.boostSeconds*1000;this.stats.boosts++;this.note('boost',m.name,RULES.boosts-m.boosts);return {ok:true,boosted:true,left:RULES.boosts-m.boosts};
  }
  // Racers still on the track, leader first.
  order(){return [...this.race.racers.values()].filter(m=>!m.finishedAt).sort((a,b)=>b.p-a.p||a.n-b.n);}
  // Slow a racer unless they are shielded. Returns true when it landed.
  slowDown(m,factor,seconds,now){if(m.finishedAt||m.shieldUntil>now&&m.slowUntil<=now)return false;m.slow=m.slowUntil>now?Math.min(m.slow,factor):factor;m.slowUntil=Math.max(m.slowUntil,now+seconds*1000);m.shieldUntil=m.slowUntil+RULES.shield;m.hit++;return true;}
  // Cheers, subs and gifted subs: {kind:'bits'|'sub'|'gift', platform, userId, login, name, amount, receipts?}.
  support(ev){
    const r=this.race;if(!r||r.phase!=='race'||!ev||typeof ev!=='object')return {ok:false,ignored:true};
    const kind=ev.kind,platform=String(ev.platform||'').toLowerCase();if(!PLATFORMS.includes(platform)||!['bits','sub','gift'].includes(kind))return {ok:false,ignored:true};
    let amount=kind==='sub'?1:Math.floor(Number(ev.amount));if(!Number.isFinite(amount)||amount<=0)return {ok:false,ignored:true};
    const name=clean(ev.name||ev.login,60)||'Anonymous',now=this.now();
    if(kind==='gift'&&Array.isArray(ev.receipts)&&ev.receipts.length){ // Kick can report the same gifts twice: count each recipient once
      const fresh=ev.receipts.map(x=>clean(x,200)).filter(x=>x&&!this.receipts.has(x));for(const x of fresh)this.receipts.set(x,now);
      while(this.receipts.size>5000)this.receipts.delete(this.receipts.keys().next().value);amount=fresh.length;if(!amount)return {ok:false,ignored:true};}
    // 3.7.1: a racer's own cheers and gifts are remembered for their extra tickets (anyone else's still slow the leaders, for nothing).
    {const userId=clean(ev.userId,128),me=userId?r.racers.get(this.key({platform,userId,login:ev.login})||platform+':'+userId):null;if(me){if(kind==='bits'&&amount>=RULES.bitsMin)me.bits+=amount;else if(kind==='gift')me.gifts+=amount;}}
    const front=this.order();if(!front.length)return {ok:false,ignored:true};let targets,factor,seconds,label;
    if(kind==='bits'){if(amount<RULES.bitsMin)return {ok:false,ignored:true};targets=front.slice(0,RULES.bitsTargets);factor=RULES.bitsFactor;seconds=Math.min(RULES.bitsCap,RULES.bitsBase+RULES.bitsPer*Math.floor(amount/RULES.bitsMin));label='pulse';}
    else if(kind==='sub'){targets=front.slice(0,1);factor=RULES.subFactor;seconds=RULES.subSeconds;label='beam';}
    else{targets=front.slice(0,Math.min(RULES.giftCap,amount+1));factor=RULES.giftFactor;seconds=RULES.giftSeconds;label='mines';}
    const hit=targets.filter(m=>this.slowDown(m,factor,seconds,now));this.note(label,name,amount,{hit:hit.map(m=>m.name).slice(0,5),seconds});
    return {ok:true,kind:label,hit:hit.length,seconds};
  }
  hazard(now){
    const r=this.race,front=this.order();if(!front.length)return null;const h=HAZARDS[Math.min(HAZARDS.length-1,Math.floor(this.random()*HAZARDS.length))],n=front.length,hit=[];
    if(h.key==='asteroids'){for(const m of front)if(this.random()<.35&&this.slowDown(m,.5,5,now))hit.push(m);if(!hit.length&&this.slowDown(front[0],.5,5,now))hit.push(front[0]);}
    else if(h.key==='flare'){for(const m of front.slice(0,Math.max(1,Math.ceil(n/3))))if(this.slowDown(m,.6,6,now))hit.push(m);}
    else if(h.key==='wormhole'){const back=front.slice(Math.floor(n/2)),m=back[Math.min(back.length-1,Math.floor(this.random()*back.length))];if(m){m.p=Math.min(.97,m.p+.07);hit.push(m);}}
    else if(h.key==='stall'){const k=Math.min(n,1+Math.floor(this.random()*3));for(const m of [...front].sort(()=>this.random()-.5).slice(0,k))if(this.slowDown(m,0,3.5,now))hit.push(m);}
    else{for(const m of front.slice(Math.floor(n/2))){m.liftUntil=now+6000;hit.push(m);}}
    r.hazards++;this.stats.hazards++;this.note('hazard',h.label,hit.length,{hazard:h.key,line:h.line,hit:hit.map(m=>m.name).slice(0,5)});return h.key;
  }
  // Called every 100 ms or so by the host.
  tick(){
    const r=this.race,now=this.now();if(!r)return null;const s=this.settings,tell=t=>{if(s.announce)this.say(t);};
    if(r.phase==='lobby'){if(now<r.phaseEndsAt)return null;
      if(!r.racers.size){r.result={outcome:'empty',racers:0,practice:r.practice,tickets:0,bitsTickets:0,giftTickets:0,cheered:0,gifted:0,winnerTotal:0,winnerTickets:0,winnerPoints:0,winner:null,mvp:null,podium:[],seconds:0,hazards:0,boosts:0,bits:0,subs:0};r.phase='result';r.phaseAt=now;r.phaseEndsAt=now+8000;tell('🏁 Nobody lined up for the Slipstream Race this time.');return 'result';}
      r.phase='race';r.phaseAt=now;r.phaseEndsAt=now+s.raceSeconds*1000+RULES.overtime;r.tickAt=now;r.hazardAt=now+this.between(RULES.hazardFirst);
      for(const m of r.racers.values()){m.form=m.formTo=1+(this.random()*2-1)*RULES.formSpread;m.formAt=now+RULES.formEvery*(.5+this.random());}
      tell('🏁 GO! '+r.racers.size+' racer'+(r.racers.size===1?'':'s')+' off the line. Type !boost for a burst of speed (twice each). Cheers and subs slow the leaders, and the track has surprises.');return 'race';}
    if(r.phase==='race'){
      const dt=Math.max(0,Math.min(1000,now-r.tickAt))/1000;r.tickAt=now;const base=1/(s.raceSeconds*RULES.pace),lead=this.order()[0]?.p||0;
      for(const m of r.racers.values()){if(m.finishedAt)continue;
        if(now>=m.formAt){m.formTo=1+(this.random()*2-1)*RULES.formSpread;m.formAt=now+RULES.formEvery;}m.form+=(m.formTo-m.form)*Math.min(1,dt*.8);
        let v=base*m.form*(1+Math.min(RULES.draft,(lead-m.p)*.4));if(m.boostUntil>now)v*=RULES.boostFactor;if(m.liftUntil>now)v*=1.4;if(m.slowUntil>now)v*=m.slow;
        m.p+=v*dt;if(m.p>=1){m.p=1;m.finishedAt=now;m.place=++r.finished;if(m.place===1){r.winnerAt=now;this.note('win',m.name,1);}else if(m.place<=3)this.note('finish',m.name,m.place);}}
      if(r.hazardAt&&now>=r.hazardAt&&!r.winnerAt){if(r.phaseAt+s.raceSeconds*1000-now>RULES.hazardStop){this.hazard(now);r.hazardAt=now+this.between(RULES.hazardEvery);}else r.hazardAt=0;}
      if(!r.told&&!r.winnerAt&&lead>=.8){r.told=true;const f=this.order().slice(0,3).map(m=>m.name).join(', ');tell('🏁 Final stretch! Leading: '+f+'. Any !boost you have left, use it now.');}
      const everyone=r.finished>=r.racers.size,podium=r.finished>=Math.min(3,r.racers.size);
      if(everyone||(podium&&r.winnerAt)||(r.winnerAt&&now-r.winnerAt>=RULES.finishTail)||now>=r.phaseEndsAt)return this.finish(now);return null;}
    if(r.phase==='result'&&now>=r.phaseEndsAt){this.race=null;this.lastEndedAt=now;return 'done';}
    return null;
  }
  standings(){return [...this.race.racers.values()].sort((a,b)=>(a.place||1e9)-(b.place||1e9)||b.p-a.p||a.n-b.n);}
  finish(now=this.now()){
    const r=this.race,s=this.settings,all=this.standings(),win=all[0]||null,paid=!r.practice,each=paid?s.tickets:0,extra=paid&&win?s.winnerTickets:0,forBits=paid?s.bitsTickets:0,forGifts=paid?s.giftTickets:0;
    const owed=m=>each+(m.bits>0?forBits:0)+(m.gifts>0?forGifts:0)+(win&&m.key===win.key?extra:0),cheered=all.filter(m=>m.bits>0).length,gifted=all.filter(m=>m.gifts>0).length;
    r.result={outcome:'finished',racers:all.length,practice:r.practice,tickets:each,bitsTickets:forBits,giftTickets:forGifts,cheered,gifted,winnerTotal:win?owed(win):0,winnerTickets:extra,mvpTickets:win?owed(win):0,winnerPoints:paid&&win?s.winnerPoints:0,mvpPoints:paid&&win?s.winnerPoints:0,
      seconds:Math.round(((r.winnerAt||now)-r.phaseAt)/1000),hazards:r.hazards,boosts:all.reduce((a,m)=>a+m.boosts,0),
      winner:win?{name:win.name,platform:win.platform,boosts:win.boosts,hit:win.hit}:null,mvp:win?{name:win.name,platform:win.platform,boosts:win.boosts}:null,
      podium:all.slice(0,3).map((m,i)=>({place:i+1,name:m.name,platform:m.platform,finished:!!m.finishedAt,pct:Math.floor(m.p*100)}))};
    r.phase='result';r.phaseAt=now;r.phaseEndsAt=now+RULES.result;
    if(!r.practice){
      const st=this.stats;st.races++;st.racers+=all.length;this.history.unshift({id:r.id,at:now,...r.result});this.history=this.history.slice(0,20);void this.persist();
      if(all.length)try{const grants=all.map(m=>({key:m.key,name:m.name,login:m.login,tickets:owed(m)})).filter(g=>g.tickets>0);if(grants.length)this.onTickets({id:'race-'+r.id,reason:'Slipstream Race: '+all.length+' racer'+(all.length===1?'':'s'),grants});}catch{}
      try{this.onResult({id:r.id,...r.result,crewList:all.map(m=>({key:m.key,name:m.name,platform:m.platform,place:m.place||0,boosts:m.boosts,mvp:!!win&&m.key===win.key}))});}catch{}
    }
    if(s.announce&&win){const p=r.result.podium;this.say('🏁 '+win.name+' WINS the Slipstream Race!'+(p[1]?' 2nd: '+p[1].name+'.':'')+(p[2]?' 3rd: '+p[2].name+'.':'')+
      (r.practice?' Practice race, no tickets.':(each>0?' Every racer ('+all.length+') earns '+each+' giveaway ticket'+(each===1?'':'s')+'.':'')+(extra>0?' The winner takes '+r.result.winnerTotal+'.':'')+
        (forBits>0&&cheered?' +'+forBits+' for the '+cheered+' racer'+(cheered===1?'':'s')+' who cheered.':'')+(forGifts>0&&gifted?' +'+forGifts+' for the '+gifted+' who gifted subs.':'')));}
    return 'result';
  }
  leaders(limit=5){return this.standings().slice(0,limit).map(m=>({name:m.name,platform:m.platform,pct:Math.floor(m.p*100),place:m.place||0,boosts:RULES.boosts-m.boosts}));}
  // What the overlay draws: display names only.
  overlay(){
    const r=this.race,now=this.now();if(!r||!this.settings.enabled)return {serverAt:now,race:null};const s=this.settings,all=this.standings();
    return {serverAt:now,race:{id:r.id,practice:r.practice,phase:r.phase,phaseAt:r.phaseAt,phaseEndsAt:r.phaseEndsAt,raceSeconds:s.raceSeconds,racers:r.racers.size,finished:r.finished,
      lanes:all.slice(0,12).map((m,i)=>({n:m.n,pos:i+1,name:m.name,platform:m.platform,p:Math.round(m.p*10000)/10000,boost:m.boostUntil>now,slow:m.slowUntil>now?(m.slow===0?'stall':'slow'):'',lift:m.liftUntil>now,boosts:RULES.boosts-m.boosts,place:m.place||0})),
      grid:r.phase==='lobby'?[...r.racers.values()].slice(-40).map(m=>({n:m.n,name:m.name,platform:m.platform})):[],
      events:r.events.slice(-16),feed:r.feed.slice(-6),result:r.result,tickets:s.tickets,bitsTickets:s.bitsTickets,giftTickets:s.giftTickets,winnerTickets:s.winnerTickets,boostsEach:RULES.boosts}};
  }
  // For the public website: that a race is on, who leads, and the outcome.
  share(){const r=this.race;if(!r||!this.settings.enabled)return null;const x=r.result,lead=this.standings()[0];
    return {phase:r.phase,phaseEndsAt:r.phaseEndsAt,racers:r.racers.size,leader:r.phase==='race'&&lead?lead.name:'',pct:lead?Math.floor(lead.p*100):0,practice:r.practice,tickets:this.settings.tickets,
      result:x?{outcome:x.outcome,racers:x.racers,tickets:x.tickets,bitsTickets:x.bitsTickets||0,giftTickets:x.giftTickets||0,winnerTickets:x.winnerTotal||0,winner:x.winner?{name:x.winner.name,platform:x.winner.platform}:null,podium:(x.podium||[]).map(p=>({place:p.place,name:p.name}))}:null};}
  view(){const now=this.now();return {settings:this.settings,rules:RULES,stats:this.stats,history:this.history,cooldownLeft:this.cooldownLeft(now),running:!!this.race,...this.overlay()};}
}
