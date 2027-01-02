/* Voyager Subathon (3.14.0). The crew's support adds up to one total: a gifted sub, a new sub or a resub counts 1, and every
   500 bits counts 1. The route is a list of stops. Each stop has a target (crew total), an optional deadline (for New Year's
   Eve: that city's midnight), a prize, a quantity and who may enter. Reaching a stop's target in time unlocks its giveaway.
   The first stops can be guaranteed (the stream runs to them whatever happens: only the giveaway is at stake). From the first
   stop that is not guaranteed, a missed target ends the route, so the next target is always what keeps the stream live.
   - Power window: for some minutes after each stop's deadline, everything counts double.
   - Last call: a stop missed by a few gets a short overtime before it is lost.
   - Passport: being in chat around a stop's deadline earns a free stamp; enough stamps earn a medal and giveaway tickets.
   - Boarding pass: anyone whose support counted earns a medal.
   Giveaways are drawn with the Raffle (free !join, one entry each). Support never adds entries. */
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomInt} from 'node:crypto';

const clean=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const int=(v,min,max,label)=>{const n=Number(v);if(!Number.isInteger(n)||n<min||n>max)throw new Error(label+' must be a whole number from '+min+' to '+max+'.');return n;};
// 3.23.2: what a Twitch sub tier is worth. Streamer.bot sends "tier 1" / "tier 2" / "tier 3" (or 1000 / 2000 / 3000); anything else is 1.
export function tierUnits(tier,count={}){const m=/^(?:tier\s*)?([123])(?:000)?$/i.exec(String(tier??'').trim());return m&&m[1]==='2'?Math.max(1,Number(count.tier2)||1):m&&m[1]==='3'?Math.max(1,Number(count.tier3)||1):1;}
export const WHO=['everyone','subs','silver','gold'],WHO_LABEL={everyone:'Everyone in chat',subs:'Subscribers and members',silver:'Silver tier and above',gold:'Gold tier and above'};
export const SUBATHON_DEFAULTS={enabled:false,name:'Subathon',banner:'',alerts:true,announce:true,
  count:{gift:true,sub:true,bits:true,bitsPer:500,twitch:true,youtube:true,kick:true,tier2:2,tier3:4}, // 3.23.2: a Twitch Tier 2 / Tier 3 sub or gift counts for more

  power:{minutes:15,multiplier:2},lastCall:{within:5,minutes:10},entryMinutes:2,
  passport:{windowMinutes:5,stamps:5,tickets:10},hardStop:'',stops:[],wheel:{enabled:false,cap:0,slices:[]}};
/* 3.22.0 Prize wheel. With the wheel on, every stop's giveaway has one winner, and the prize is decided by a spin. A slice with an
   "unlock at" number stays padlocked until the crew total reaches it (the ships); a slice marked "once" leaves the wheel when it is won.
   With the wheel on, a guaranteed stop whose target was missed still has its giveaway: only what the target unlocks is lost. */
export const WHEEL_GROUPS=['sub','gear','paint','bundle','merch','ship','other'],WHEEL_LIMIT=40,WHEEL_STORE=1500,SPIN_LEAD_MS=6000,SPIN_MS=60000; // 3.22.5: a 60-second spin (was 9)
export function normalizeWheel(raw={},base=SUBATHON_DEFAULTS.wheel){
  const r=raw&&typeof raw==='object'?raw:{},list=Array.isArray(r.slices)?r.slices:base.slices;if(list.length>WHEEL_STORE)throw new Error('The prize list can hold '+WHEEL_STORE+' rows at most.');
  const ids=new Set(),cap=Number(r.cap===undefined?base.cap:r.cap);if(!Number.isFinite(cap)||cap<0||cap>1000000)throw new Error('The spend cap must be from 0 to 1,000,000.');
  const slices=list.map((x,i)=>{const label=clean(x?.label,60);if(!label)throw new Error('Wheel slice '+(i+1)+' needs a name.');
    let id=clean(x?.id,24).toLowerCase().replace(/[^a-z0-9-]/g,'');if(!id||ids.has(id)){id='w'+(i+1);while(ids.has(id))id+='x';}ids.add(id);
    const cost=Number(x?.cost||0);if(!Number.isFinite(cost)||cost<0||cost>100000)throw new Error(label+': the cost must be from 0 to 100,000.');
    return {id,label,group:WHEEL_GROUPS.includes(x?.group)?x.group:'other',cost:Math.round(cost*100)/100,unlock:int(x?.unlock===undefined||x?.unlock===''?0:x.unlock,0,1000000,label+': unlock at'),once:!!x?.once,on:x?.on!==false};});
  // 3.22.1: a row can be kept in the list but left off the wheel (the ships added from the pledge store start that way)
  const shown=slices.filter(x=>x.on).length;if(shown>WHEEL_LIMIT)throw new Error('The wheel can show '+WHEEL_LIMIT+' slices at most; '+shown+' are switched on. Switch some off.');
  return {enabled:r.enabled===undefined?!!base.enabled:!!r.enabled,cap:Math.round(cap*100)/100,slices};
}
// The New Year's Eve wheel plan of 30 Dec 2026: a stop every two hours, small prizes always open, a ship unlocked at each target.
export const NEW_YEAR_WHEEL_ROUTE=[['Auckland','AKL','Pacific/Auckland',10,'Bundles'],['Sydney','SYD','Australia/Sydney',30,'Cutter'],['Tokyo','TYO','Asia/Tokyo',50,'Avenger Titan'],['Bangkok','BKK','Asia/Bangkok',85,'Nomad'],
  ['Karachi','KHI','Asia/Karachi',130,'Cutlass Black'],['Moscow','MOW','Europe/Moscow',185,'Freelancer MAX'],['Paris','PAR','Europe/Paris',255,'F7C Hornet Mk II'],['London','LON','Europe/London',355,'Corsair']];
export const NEW_YEAR_WHEEL=[['F7C Toy Pistol','sub',3],['Paladin Helmet','sub',4],['Overlord Helmets Pack','sub',5],['Hornet Kiddie Ride','sub',7],['F7C Hornet Play Kit','sub',10],
  ['Aegis Gear Pack','gear',3.5],['Kruger Flight Suit','gear',8],['Mining Career Kit','gear',10],['Star Kitten Racing Gear','gear',13],['Racing Weapons Pack','gear',15],
  ['Ship paint of your choice','paint',7],['Ship paint of your choice','paint',7],['Greycat Paint & Armor Kit','bundle',18,10],['Streamline Bundle','bundle',23,10],
  ['Unprofessionals merch','merch',0],['Unprofessionals merch','merch',0],['Unprofessionals merch','merch',0],
  ['Cutter','ship',45,30,true],['Avenger Titan','ship',60,50,true],['Nomad','ship',80,85,true],['Cutlass Black','ship',110,130,true],['Freelancer MAX','ship',150,185,true],['F7C Hornet Mk II','ship',175,255,true],['Corsair','ship',250,355,true]];
export function newYearWheel(year){return {stops:NEW_YEAR_WHEEL_ROUTE.map(([name,code,zone,target,prize])=>({id:code.toLowerCase(),name,code,at:midnightIn(zone,year),target,prize,qty:1,who:'everyone',guaranteed:true})),
  wheel:{enabled:true,cap:1000,slices:NEW_YEAR_WHEEL.map(([label,group,cost,unlock=0,once=false],i)=>({id:'w'+(i+1),label,group,cost,unlock,once}))}};}
export const STAMP_LIMIT=20000,LOG_LIMIT=200,ALERT_LIMIT=40,ALERT_KINDS=['follow','sub','resub','gift','bits','raid'];

// The instant a city's clock reads 1 January 00:00 of the given year.
export function midnightIn(zone,year){
  const guess=Date.UTC(year,0,1,0,0,0),p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).formatToParts(new Date(guess)).map(x=>[x.type,x.value]));
  const local=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute),Number(p.second));
  return guess-(local-guess);
}
// New Year's Eve route: each city's midnight is a stop. Targets rise by about 10 per extra hour live.
export const NEW_YEAR_ROUTE=[['Auckland','AKL','Pacific/Auckland',5,'Flight suit',true],['Sydney','SYD','Australia/Sydney',15,'Weapon pack and armor set',true],['Tokyo','TYO','Asia/Tokyo',35,'Heavy armor and backpack',false],
  ['Singapore','SIN','Asia/Singapore',45,'Ground vehicle',false],['Bangkok','BKK','Asia/Bangkok',55,'500,000 aUEC',false],['Dubai','DXB','Asia/Dubai',85,'Ship components pack',false],
  ['Moscow','MOW','Europe/Moscow',95,'Starter ship',false],['Paris','PAR','Europe/Paris',115,'Second starter ship',false],['London','LON','Europe/London',125,'Medium ship',false]];
export function newYearStops(year){return NEW_YEAR_ROUTE.map(([name,code,zone,target,prize,guaranteed])=>({id:code.toLowerCase(),name,code,at:midnightIn(zone,year),target,prize,qty:1,who:'everyone',guaranteed}));}

export function normalizeSubathonSettings(raw={},base=SUBATHON_DEFAULTS){
  const r=raw&&typeof raw==='object'?raw:{},pick=(k,sub)=>r[k]&&typeof r[k]==='object'&&r[k][sub]!==undefined?r[k][sub]:base[k][sub];
  const out={enabled:r.enabled===undefined?!!base.enabled:!!r.enabled,name:clean(r.name===undefined?base.name:r.name,40)||'Subathon',banner:clean(r.banner===undefined?base.banner:r.banner,50),alerts:r.alerts===undefined?!!base.alerts:!!r.alerts,announce:r.announce===undefined?!!base.announce:!!r.announce};
  out.count={};for(const k of ['gift','sub','bits','twitch','youtube','kick'])out.count[k]=!!pick('count',k);
  out.count.bitsPer=int(pick('count','bitsPer'),100,100000,'Bits for 1');
  out.count.tier2=int(pick('count','tier2'),1,20,'Tier 2 counts as');out.count.tier3=int(pick('count','tier3'),1,20,'Tier 3 counts as');
  out.power={minutes:int(pick('power','minutes'),0,120,'Power window minutes'),multiplier:int(pick('power','multiplier'),1,5,'Power window multiplier')};
  out.lastCall={within:int(pick('lastCall','within'),0,100,'Last call: missed by'),minutes:int(pick('lastCall','minutes'),0,60,'Last call minutes')};
  out.entryMinutes=int(r.entryMinutes===undefined?base.entryMinutes:r.entryMinutes,1,30,'Minutes to enter');
  out.passport={windowMinutes:int(pick('passport','windowMinutes'),1,30,'Stamp window minutes'),stamps:int(pick('passport','stamps'),1,50,'Stamps for the passport'),tickets:int(pick('passport','tickets'),0,100,'Passport tickets')};
  const list=Array.isArray(r.stops)?r.stops:base.stops;if(list.length>40)throw new Error('A route can have 40 stops at most.');
  const ids=new Set();let last=0;
  out.stops=list.map((s,i)=>{
    const name=clean(s?.name,40);if(!name)throw new Error('Stop '+(i+1)+' needs a name.');
    let id=clean(s?.id,24).toLowerCase().replace(/[^a-z0-9-]/g,'');if(!id||ids.has(id)){id='s'+(i+1);while(ids.has(id))id+='x';}ids.add(id);
    const at=s?.at?Number(s.at):0;if(!Number.isFinite(at)||at<0)throw new Error(name+': the time is not valid.');
    const target=int(s?.target,1,1000000,name+': the target');if(target<=last)throw new Error(name+': the target must be higher than the stop before it ('+last+').');last=target;
    const who=WHO.includes(s?.who)?s.who:'everyone';
    return {id,name,code:clean(s?.code,4).toUpperCase()||name.slice(0,3).toUpperCase(),at:Math.round(at),target,prize:clean(s?.prize,60),qty:int(s?.qty===undefined?1:s.qty,1,5,name+': the quantity'),who,guaranteed:!!s?.guaranteed};
  });
  for(let i=1;i<out.stops.length;i++){const a=out.stops[i-1],b=out.stops[i];if(a.at&&b.at&&b.at<=a.at)throw new Error(b.name+' must be later than '+a.name+'.');}
  const hs=clean(r.hardStop===undefined?base.hardStop:r.hardStop,24);out.hardStop=out.stops.some(s=>s.id===hs)?hs:'';
  out.wheel=normalizeWheel(r.wheel===undefined?base.wheel:r.wheel,base.wheel||SUBATHON_DEFAULTS.wheel);
  return out;
}
const freshState=()=>({startedAt:0,total:0,bitsCarry:0,counts:{gift:0,sub:0,bits:0,manual:0},stops:{},people:{},stamps:{},log:[],alerts:[],ended:null,powerUntil:0,powerStop:'',seq:0,event:null,wheel:{won:{},spins:[],spend:0},spin:null});

export class Subathon{
  // say(text): chat. draw({stop,minutes,allow}): start the giveaway for a stop (the Raffle). onBoarding / onPassport: medals and tickets.
  constructor({dataDir,now=Date.now,say=()=>{},draw=()=>{throw new Error('The raffle is not available.');},drawing=()=>false,onBoarding=()=>{},onPassport=()=>{},tierOf=()=>''}={}){
    this.dataDir=dataDir;this.file=join(dataDir||'.','subathon.json');this.now=now;this.say=say;this.draw=draw;this.drawing=drawing;this.onBoarding=onBoarding;this.onPassport=onPassport;this.tierOf=tierOf;
    this.settings=normalizeSubathonSettings({});this.state=freshState();this.saving=Promise.resolve();
  }
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));this.settings=normalizeSubathonSettings(raw.settings||{});this.state={...freshState(),...(raw.state||{})};if(!this.state.wheel||typeof this.state.wheel!=='object')this.state.wheel={won:{},spins:[],spend:0};}catch{}return this;}
  persist(){if(!this.dataDir)return this.saving;const body=JSON.stringify({schema:1,settings:this.settings,state:this.state},null,1);
    this.saving=this.saving.then(async()=>{try{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,body);await rename(tmp,this.file);}catch{}});return this.saving;}
  tell(text){if(this.settings.announce)try{this.say(text);}catch{}}
  st(id){return this.state.stops[id]||(this.state.stops[id]={});}
  // Settings. A stop that has been drawn keeps its target (its giveaway has been given away at that number).
  configure(raw={}){
    const next=normalizeSubathonSettings({...this.settings,...raw});
    for(const old of this.settings.stops){const st=this.state.stops[old.id];if(!st?.drawnAt)continue;const now=next.stops.find(s=>s.id===old.id);
      if(!now)throw new Error(old.name+' has been drawn and cannot be removed. Start over to clear the route.');if(now.target!==old.target)throw new Error(old.name+' has been drawn: its target stays at '+old.target+'.');}
    const was=this.settings.enabled;this.settings=next;
    if(next.enabled&&!was){if(!this.state.startedAt||this.state.ended)this.state={...freshState(),startedAt:this.now()};this.tell('🚀 '+next.name+' is on! Gifted subs, subs and bits all move the crew total. Each target unlocks a giveaway everyone can enter.');}
    void this.persist();return this.view();
  }
  loadNewYear(year){const y=Number(year)||new Date(this.now()).getFullYear()+(new Date(this.now()).getMonth()>=6?1:0);
    if(Object.values(this.state.stops).some(s=>s.drawnAt))throw new Error('A giveaway on this route has been drawn. Start over first.');
    return this.configure({name:'Chasing midnight',banner:'New Year\'s Eve Subathon '+y,stops:newYearStops(y),hardStop:'lon'});}
  loadNewYearWheel(year){const y=Number(year)||new Date(this.now()).getFullYear()+(new Date(this.now()).getMonth()>=6?1:0);
    if(Object.values(this.state.stops).some(s=>s.drawnAt))throw new Error('A giveaway on this route has been drawn. Start over first.');
    return this.configure({name:'Chasing midnight',banner:'New Year\'s Eve Subathon '+y,...newYearWheel(y),hardStop:'lon'});}
  // ---- 3.22.0 prize wheel ----
  wheelOn(){const w=this.settings.wheel;return !!w&&w.enabled&&w.slices.some(x=>x.on);}
  // Every slice with where it stands: open, locked (crew total below its number, or the spend cap reached) or won.
  wheelSlices(){const w=this.settings.wheel,W=this.state.wheel,capped=w.cap>0&&W.spend>=w.cap;
    return w.slices.filter(x=>x.on).map(x=>{const won=x.once&&!!W.won[x.id],locked=!won&&x.unlock>0&&(this.state.total<x.unlock||capped);return {...x,state:won?'won':locked?'locked':'open'};});}
  // One spin: every open slice has the same chance. A test spin is shown but nothing is recorded.
  // 3.22.7: prizeOnly = the wheel decides the prize and nobody is named (the owner picks the winner their own way).
  spin(stop,winner,test=false,prizeOnly=false){
    const S=this.state,slices=this.wheelSlices(),open=slices.map((x,i)=>[x,i]).filter(([x])=>x.state==='open');if(!open.length)return null;
    const [slice,index]=open[randomInt(open.length)],now=this.now(),who=prizeOnly?{name:'',platform:''}:{name:clean(winner?.name,40)||'Winner',platform:winner?.platform||''};
    S.spin={id:++S.seq,at:now+SPIN_LEAD_MS,stop:stop?.id||'',stopName:stop?.name||'',winner:who,index,label:slice.label,group:slice.group,slices:slices.map(({label,group,unlock,state})=>({label,group,unlock,state})),...(test?{test:true}:{}),...(prizeOnly?{prize:true}:{})};
    if(!test){const W=S.wheel;W.spins.unshift({at:now,stop:stop?.id||'',stopName:stop?.name||'',slice:slice.id,label:slice.label,cost:slice.cost,winner:who});W.spins=W.spins.slice(0,100);if(slice.once)W.won[slice.id]=true;W.spend=Math.round((W.spend+slice.cost)*100)/100;try{this.onPrize?.({at:now,label:slice.label,cost:slice.cost,slice:slice.id,stop:stop?.name||''});}catch{} // 3.27.0: Finance books the prize as an expense
      
      const t=setTimeout(()=>this.tell(prizeOnly?'🎡 The prize wheel has landed: this giveaway\'s prize is '+slice.label+'!':'🎡 @'+who.name+' spun the prize wheel and won: '+slice.label+'! Congratulations.'),SPIN_LEAD_MS+SPIN_MS+1500);t.unref?.();}
    return {slice,index};
  }
  // 3.22.7: spin the wheel on stream to pick the prize only. No entry, no winner; it is recorded in Prizes won.
  spinPrize(){if(!this.settings.enabled)throw new Error('Turn the subathon on first.');if(!this.wheelOn())throw new Error('Turn the prize wheel on and put a slice on it first.');
    const S=this.state;if(S.spin&&this.now()<S.spin.at+SPIN_MS)throw new Error('The wheel is still spinning.');
    if(!this.spin({id:'',name:''},null,false,true))throw new Error('Every slice on the wheel is locked or won.');void this.persist();return this.view();}
  testSpin(){if(!this.settings.enabled)throw new Error('Turn the subathon on first.');if(!this.wheelOn())throw new Error('Turn the prize wheel on and add a slice first.');
    if(!this.spin({id:'',name:'Test'},{name:'NebulaKnight',platform:'twitch'},true))throw new Error('Every slice is locked or won.');void this.persist();return this.view();}
  // 3.22.4: forget which prizes were won, the spend tally and the spins list; the route, total and prize list stay
  resetWheel(){this.state.wheel={won:{},spins:[],spend:0};this.state.spin=null;void this.persist();return this.view();}
  reset(){this.state={...freshState(),startedAt:this.settings.enabled?this.now():0};void this.persist();return this.view();}
  inPower(now=this.now()){return now<this.state.powerUntil&&this.settings.power.multiplier>1;}
  person(key,name,platform){if(!key)return null;const p=this.state.people[key]||(this.state.people[key]={name:'',platform:'',units:0,gift:0,sub:0,bits:0});if(name)p.name=clean(name,40);if(platform)p.platform=platform;return p;}
  // 3.14.2: an on-screen alert (the overlay plays each one once, with fireworks). Follows and raids are shown but never count.
  alert(kind,name,extra={}){
    const S=this.state;if(!this.settings.alerts)return null;
    const a={id:++S.seq,at:this.now(),kind,name:clean(name,40)||'Anonymous',platform:['twitch','youtube','kick'].includes(extra.platform)?extra.platform:'',amount:Math.max(0,Math.floor(Number(extra.amount)||0)),months:Math.max(0,Math.floor(Number(extra.months)||0)),tier:clean(extra.tier,16),units:0,...(extra.test?{test:true}:{})};
    S.alerts.push(a);if(S.alerts.length>ALERT_LIMIT)S.alerts=S.alerts.slice(-ALERT_LIMIT);return a;
  }
  // The streamer's rehearsal button: a sample alert that counts for nothing.
  testAlert(kind){if(!this.settings.enabled)throw new Error('Turn the subathon on first.');if(!this.settings.alerts)throw new Error('Alerts are switched off in the rules.');
    const sample={follow:['OrbitOtter',{}],sub:['NebulaKnight',{tier:'1'}],resub:['StarlingVex',{months:14}],gift:['AuroraFox',{amount:5}],bits:['QuasarJo',{amount:1000}],raid:['CometCass',{amount:42}],midnight:['Sydney',{}]}[kind];
    if(!sample)throw new Error('Unknown alert.');this.alert(kind,sample[0],{...sample[1],platform:kind==='midnight'?'':'twitch',test:true});return this.view();}
  // A support event from the Fleet Alerts queue: follow, sub, resub, gift, bits or raid. Gifts, subs and bits count.
  support(kind,name,extra={}){
    const s=this.settings,S=this.state,now=this.now();if(!s.enabled)return null;
    const shown=ALERT_KINDS.includes(kind)?this.alert(kind,name,extra):null;if(shown)void this.persist();
    if(S.ended||extra.test)return null;
    const k=kind==='resub'?'sub':kind;if(!['gift','sub','bits'].includes(k)||!s.count[k])return null;
    const platform=['twitch','youtube','kick'].includes(extra.platform)?extra.platform:'';if(platform&&!s.count[platform])return null;
    const mult=this.inPower(now)?s.power.multiplier:1,amount=Math.max(0,Math.floor(Number(extra.amount)||0));let units=0;
    const worth=k!=='bits'&&platform!=='youtube'&&platform!=='kick'?tierUnits(extra.tier,s.count):1; // Tier 2 / Tier 3 on Twitch
    if(k==='gift'){units=Math.max(1,amount)*worth*mult;S.counts.gift+=Math.max(1,amount);}
    else if(k==='sub'){units=worth*mult;S.counts.sub+=1;}
    else{if(amount<=0)return null;S.counts.bits+=amount;S.bitsCarry+=amount*mult;units=Math.floor(S.bitsCarry/s.count.bitsPer);S.bitsCarry-=units*s.count.bitsPer;}
    const id=String(extra.userId||''),key=platform&&/^\d{1,25}$|^[A-Za-z0-9_-]{2,64}$/.test(id)?platform+':'+id:'',p=this.person(key,name,platform);
    if(p){p.units+=units;p[k]+=k==='gift'?Math.max(1,amount):k==='sub'?1:amount;if(!p.boarded){p.boarded=now;try{this.onBoarding({key,name:p.name,login:String(extra.login||'').toLowerCase(),platform});}catch{}}}
    S.total+=units;if(shown)shown.units=units;const ev={id:++S.seq,at:now,kind:k,name:clean(name,40)||'Anonymous',platform,amount:k==='sub'?1:Math.max(1,amount),units,power:mult>1};
    S.log.unshift(ev);S.log=S.log.slice(0,LOG_LIMIT);this.tick();void this.persist();return ev;
  }
  // The streamer's correction: add or take off whole units.
  adjust(n){const S=this.state,d=int(n,-10000,10000,'The amount');if(!d)return this.view();if(!this.settings.enabled)throw new Error('Turn the subathon on first.');
    S.total=Math.max(0,S.total+d);S.counts.manual+=d;S.log.unshift({id:++S.seq,at:this.now(),kind:'manual',name:'Added by hand',platform:'',amount:d,units:d});S.log=S.log.slice(0,LOG_LIMIT);this.tick();void this.persist();return this.view();}
  // A free passport stamp for anyone who chats around a stop's deadline.
  chat(chat,key){
    const s=this.settings,S=this.state;if(!s.enabled||!key)return null;const now=this.now(),win=s.passport.windowMinutes*60000;
    const stop=s.stops.find(x=>x.at&&Math.abs(now-x.at)<=win);if(!stop)return null;
    let p=S.stamps[key];if(!p){if(Object.keys(S.stamps).length>=STAMP_LIMIT)return null;p=S.stamps[key]={name:'',platform:String(key).split(':')[0],stops:[]};}
    p.name=clean(chat?.name||chat?.login,40)||p.name;if(p.stops.includes(stop.id))return null;p.stops.push(stop.id);
    if(p.stops.length===s.passport.stamps&&!p.passportAt){p.passportAt=now;try{this.onPassport({key,name:p.name,login:clean(chat?.login,60).toLowerCase(),platform:p.platform,tickets:s.passport.tickets});}catch{}
      this.tell('🛂 @'+p.name+' has '+s.passport.stamps+' passport stamps and earns the Midnight Passport'+(s.passport.tickets?' and '+s.passport.tickets+' giveaway tickets':'')+'.');}
    void this.persist();return {stop:stop.id,stamps:p.stops.length};
  }
  // Where a stop stands: drawn, drawing, ready (reached and its time has come), reached, lastcall, missed, closed (route ended before it), next or locked.
  status(stop,now=this.now()){
    const st=this.state.stops[stop.id]||{},S=this.state;
    if(st.drawnAt)return 'drawn';if(st.drawing)return 'drawing';if(st.missedAt)return this.wheelOn()&&stop.guaranteed?'ready':'missed';
    if(st.reachedAt)return !stop.at||now>=stop.at?'ready':'reached';
    if(S.ended)return 'closed';if(st.lastCallUntil&&now<st.lastCallUntil)return 'lastcall';
    const next=this.settings.stops.find(x=>!this.state.stops[x.id]?.reachedAt&&!this.state.stops[x.id]?.missedAt);return next&&next.id===stop.id?'next':'locked';
  }
  event(kind,stop,extra={}){this.state.event={id:++this.state.seq,at:this.now(),kind,stop:stop.id,name:stop.name,prize:stop.prize,target:stop.target,...extra};}
  // Called a few times a second by the host, and after every change to the total.
  tick(){
    const s=this.settings,S=this.state,now=this.now();if(!s.enabled||!S.startedAt)return null;let changed=false;
    for(const stop of s.stops){
      const st=this.st(stop.id);
      if(!S.ended&&!st.reachedAt&&!st.missedAt&&S.total>=stop.target){
        st.reachedAt=now;changed=true;this.event('reached',stop);
        if(this.wheelOn())this.tell('🎯 '+stop.target+' reached! '+(stop.prize?stop.prize+' is now unlocked on the prize wheel.':'The '+stop.name+' target is in.')+' Everyone can enter the '+stop.name+' giveaway with !join when it opens.');
        else this.tell('🎯 '+stop.target+' reached! The '+stop.name+' giveaway is unlocked'+(stop.prize?': '+(stop.qty>1?stop.qty+' × ':'')+stop.prize:'')+'. '+(stop.at&&now<stop.at?'It is drawn after '+stop.name+'’s midnight.':'Everyone can enter when it opens.'));
      }
      if(stop.at&&now>=stop.at&&!st.passedAt){
        st.passedAt=now;changed=true;
        if(now-stop.at<120000&&!S.ended)this.alert('midnight',stop.name,{}); // the city's New Year, on screen
        if(s.power.minutes>0&&s.power.multiplier>1&&!S.ended){S.powerUntil=stop.at+s.power.minutes*60000;S.powerStop=stop.id;if(now<S.powerUntil)this.tell('⚡ Happy New Year '+stop.name+'! For '+s.power.minutes+' minutes everything counts ×'+s.power.multiplier+' towards the next target.');}
        if(!st.reachedAt&&!S.ended){const short=stop.target-S.total;
          if(s.lastCall.minutes>0&&short<=s.lastCall.within){st.lastCallUntil=stop.at+s.lastCall.minutes*60000;this.event('lastcall',stop,{short});this.tell('⏳ LAST CALL: '+short+' short of the '+stop.name+' target. '+s.lastCall.minutes+' minutes to make it.');}
          else this.miss(stop,st,now);}
      }
      if(st.lastCallUntil&&!st.reachedAt&&!st.missedAt&&now>=st.lastCallUntil){this.miss(stop,st,now);changed=true;}
      if(stop.id===s.hardStop&&st.passedAt&&!S.ended&&!(st.lastCallUntil&&!st.reachedAt&&!st.missedAt)){S.ended={at:now,stop:stop.id,reason:'complete'};changed=true;this.tell('🏁 '+stop.name+' was the last stop. Thank you, crew!');}
    }
    if(changed)void this.persist();return changed;
  }
  miss(stop,st,now){
    const S=this.state;st.missedAt=now;this.event('missed',stop);
    if(stop.guaranteed){this.tell(this.wheelOn()?'The '+stop.name+' target was missed'+(stop.prize?', so '+stop.prize+' stays locked for now':'')+'. The prize wheel still spins for '+stop.name+'.':'The '+stop.name+' target was missed, so there is no '+stop.name+' giveaway. The stream carries on.');return;}
    S.ended={at:now,stop:stop.id,reason:'missed'};this.tell('🛑 The '+stop.name+' target was missed. The route ends here. Thank you, crew!');
  }
  // Who may enter a stop's giveaway. Support never matters here.
  allows(stop,chat,key){if(stop.who==='everyone')return true;if(stop.who==='subs')return !!chat?.sub||Number(chat?.role)>=4;
    const tier=String(this.tierOf(key)||'').toLowerCase(),rank={silver:1,gold:2,platinum:3}[tier]||0;return rank>=(stop.who==='gold'?2:1);}
  run(id){
    const stop=this.settings.stops.find(s=>s.id===id);if(!stop)throw new Error('That stop is not on the route.');const st=this.st(id),state=this.status(stop);
    if(state==='drawn')throw new Error(stop.name+' has already been drawn.');if(state==='drawing'||this.drawing())throw new Error('A giveaway is already running.');
    // 3.22.6: the owner can run a stop's giveaway at any time, also before its target is reached. Each stop is still drawn once.
    const wheel=this.wheelOn();if(!this.settings.enabled)throw new Error('Turn the subathon on first.');
    if(wheel&&!this.wheelSlices().some(x=>x.state==='open'))throw new Error('Every slice on the wheel is locked or won. Add a slice first.');
    this.draw({stop,minutes:this.settings.entryMinutes,winners:wheel?1:stop.qty,label:stop.name+' giveaway'+(wheel?': a spin of the prize wheel':stop.prize?': '+stop.prize:''),allow:(chat,key)=>this.allows(stop,chat,key),tag:'subathon:'+stop.id});
    st.drawing=this.now();this.event('drawing',stop);void this.persist();return this.view();
  }
  // 3.22.6: a bonus giveaway that belongs to no stop: one winner, a spin of the wheel, as often as the owner likes.
  runBonus(){if(!this.settings.enabled)throw new Error('Turn the subathon on first.');if(!this.wheelOn())throw new Error('Turn the prize wheel on and put a slice on it first.');
    if(this.drawing())throw new Error('A giveaway is already running.');if(!this.wheelSlices().some(x=>x.state==='open'))throw new Error('Every slice on the wheel is locked or won. Add a slice first.');
    const stop={id:'bonus',name:'Bonus',who:'everyone'};this.draw({stop,minutes:this.settings.entryMinutes,winners:1,label:'Bonus giveaway: a spin of the prize wheel',allow:(chat,key)=>this.allows(stop,chat,key),tag:'subathon:bonus'});return this.view();}
  // The Raffle's result for a draw this module started.
  drawn(tag,winners=[]){const id=String(tag||'').startsWith('subathon:')?String(tag).slice(9):'';
    if(id==='bonus'){if(winners.length&&this.wheelOn())this.spin({id:'',name:'Bonus'},{name:clean(winners[0].name,40),platform:winners[0].platform||''});void this.persist();return true;}
    const stop=this.settings.stops.find(s=>s.id===id);if(!stop)return false;
    const st=this.st(id);delete st.drawing;if(winners.length){st.drawnAt=this.now();st.winners=winners.map(w=>({name:clean(w.name,40),platform:w.platform||''}));if(this.wheelOn()){const r=this.spin(stop,st.winners[0]);if(r)st.won=r.slice.label;}this.event('drawn',stop,{winners:st.winners});}
    void this.persist();return true;}
  cancelled(tag){const id=String(tag||'').startsWith('subathon:')?String(tag).slice(9):'';const st=this.state.stops[id];if(st){delete st.drawing;void this.persist();}}
  stopsView(now=this.now()){return this.settings.stops.map(s=>{const st=this.state.stops[s.id]||{};return {...s,state:this.status(s,now),reachedAt:st.reachedAt||0,missedAt:st.missedAt||0,lastCallUntil:st.lastCallUntil||0,drawnAt:st.drawnAt||0,winners:st.winners||[],won:st.won||''};});}
  // The stream is live until this stop: every guaranteed stop, then each later stop reached in turn.
  liveUntil(stops){let last=null;for(const s of stops){if(s.guaranteed||['reached','ready','drawing','drawn'].includes(s.state)||s.reachedAt)last=s;else break;}return last;}
  top(n=5){return Object.values(this.state.people).filter(p=>p.units>0).sort((a,b)=>b.units-a.units).slice(0,n).map(p=>({name:p.name,platform:p.platform,units:p.units}));}
  // What the OBS overlay and the website draw: display names, numbers and the route. Nothing private.
  overlay(){
    const s=this.settings,S=this.state,now=this.now();if(!s.enabled||!S.startedAt)return {serverAt:now,on:false};
    const stops=this.stopsView(now),next=stops.find(x=>['next','lastcall'].includes(x.state))||null,clock=stops.find(x=>x.at&&x.at>now)||null,live=this.liveUntil(stops);
    return {serverAt:now,on:true,name:s.name,total:S.total,startedAt:S.startedAt,stops:stops.map(({id,name,code,at,target,prize,qty,who,guaranteed,state,lastCallUntil,winners})=>({id,name,code,at,target,prize,qty,who,guaranteed,state,lastCallUntil,winners})),
      next:next?next.id:'',clock:clock?clock.id:'',liveUntil:live?live.id:'',power:this.inPower(now)?{until:S.powerUntil,multiplier:s.power.multiplier}:null,
      wheel:this.wheelOn()?{on:true,slices:this.wheelSlices().map(({label,group,unlock,state})=>({label,group,unlock,state}))}:null,spin:S.spin&&now-S.spin.at<120000?S.spin:null,
      banner:s.banner,alerts:S.alerts.filter(a=>now-a.at<120000),ended:S.ended,event:S.event&&now-S.event.at<600000?S.event:null,latest:S.log.find(e=>e.kind!=='manual')||null,top:this.top(5),bitsPer:s.count.bits?s.count.bitsPer:0,counts:{gift:s.count.gift,sub:s.count.sub,bits:s.count.bits}};
  }
  share(){const o=this.overlay();if(!o.on)return null;const {serverAt,event,alerts,wheel,spin,...rest}=o;return {...rest,stamps:Object.keys(this.state.stamps).length,passport:this.settings.passport.stamps};}
  view(){const now=this.now(),S=this.state;return {serverAt:now,settings:this.settings,who:WHO_LABEL,total:S.total,counts:S.counts,bitsCarry:S.bitsCarry,startedAt:S.startedAt,ended:S.ended,powerUntil:S.powerUntil,
    stops:this.stopsView(now),log:S.log.slice(0,40),top:this.top(10),people:Object.keys(S.people).length,stamps:Object.keys(S.stamps).length,passports:Object.values(S.stamps).filter(p=>p.passportAt).length,drawing:!!this.drawing(),
    wheel:{on:this.wheelOn(),slices:this.wheelSlices(),limit:WHEEL_LIMIT,spend:S.wheel.spend,capped:this.settings.wheel.cap>0&&S.wheel.spend>=this.settings.wheel.cap,spins:S.wheel.spins.slice(0,40),groups:WHEEL_GROUPS}};}
}
