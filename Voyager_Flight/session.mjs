// Voyager Flight: one play session, built from the telemetry stream and Game.log.
// No I/O here: frame() takes decoded telemetry, log() takes parsed log lines, and state()/drainEvents() give what the
// recorder sends on. Everything a viewer sees is worked out here, on the player's own PC.
//
// What is never sent: the wallet balance (only changes to it, and only when "earnings" is shared), other players'
// names (unless "names" is shared), raw log lines, anything about the PC.
import {place,ship,isNpcName} from './places.mjs';

export const QT_ENTER=5000,QT_LEAVE=3000; // m/s: above any ship's normal top speed, so this is quantum travel
const MAX_EVENTS=400,DEATH_WINDOW=20000,MONEY_SETTLE=3000,REBOARD_QUIET=120000,MAX_STEP=1000;
const TOTALS=()=>({flightMs:0,distanceM:0,topSpeed:0,maxG:0,takeoffs:0,landings:0,jumps:0,kills:0,npcKills:0,shipKills:0,deaths:0,shipsLost:0,contractsDone:0,contractsFailed:0,earned:0,spent:0});
const fmt=n=>Math.round(n).toLocaleString('en-US');
const clock=ms=>{const s=Math.max(0,Math.round(ms/1000)),m=Math.floor(s/60);return m?m+'m '+String(s%60).padStart(2,'0')+'s':s+'s';};
export const distanceText=m=>m>=1e9?(m/1e9).toFixed(m>=1e10?0:1)+' Gm':m>=1e6?(m/1e6).toFixed(m>=1e7?0:1)+' Mm':m>=1000?fmt(m/1000)+' km':fmt(m)+' m';
const same=(a,b)=>String(a||'').toLowerCase()===String(b||'').toLowerCase();

export const sessionId=startedAt=>startedAt?'s'+Math.round(startedAt/1000).toString(36):'';

export class FlightSession{
  constructor({handle='',share={},saved=null}={}){
    this.handle=String(handle||'');this.share={earnings:share.earnings!==false,names:share.names===true,vitals:share.vitals!==false};
    this.startedAt=0;this.lastAt=0;this.ended=false;this.totals=TOTALS();this.events=[];this.dirty=new Set();this.seq=0;
    this.now={ship:null,lastShip:null,seated:false,role:'',loco:'',landed:null,quantum:false,speed:0,alt:null,heading:null,hFuel:null,qFuel:null,g:0,gMax:null,boost:false,health:null,where:null,jurisdiction:''};
    this.frameAt=0;this.leftSeatAt=0;this.deathAt=0;this.lossAt=0;this.jump=null;this.destination=null;this.balance=null;this.moneyDelta=0;this.moneyAt=0;this.seen=new Set();this.replayUntil=0;this.fixedStart=false;
    if(saved)this.restore(saved);
  }
  // ---------- events ----------
  add(type,at,text,extra={}){
    const when=Math.round(at||this.lastAt||0);let id=type+':'+when;while(this.events.some(e=>e.id===id))id=type+':'+when+':'+(++this.seq);
    const e={id,type,at:when,text:String(text).slice(0,160),...extra};
    this.events.push(e);if(this.events.length>MAX_EVENTS)this.events.splice(0,this.events.length-MAX_EVENTS);this.dirty.add(id);
    return e;
  }
  amend(e,changes){Object.assign(e,changes);this.dirty.add(e.id);}
  // Events added or changed since the last call. The server keeps one copy per id, so sending one twice is harmless.
  drainEvents(){const out=this.events.filter(e=>this.dirty.has(e.id));this.dirty.clear();return out;}
  // The session is one run of the game: it starts at the first line of that run's Game.log (or the first telemetry frame).
  begin(at){if(at>0){this.startedAt=at;this.fixedStart=true;if(at>this.lastAt)this.lastAt=at;}}
  touch(at){if(!at)return;if(!this.fixedStart&&(!this.startedAt||at<this.startedAt))this.startedAt=at;if(at>this.lastAt)this.lastAt=at;}
  hereText(){const w=this.now.where;return w?(w.body&&w.body!==w.name?w.name+', '+w.body:w.name):'';}

  // ---------- telemetry ----------
  frame(f,at){
    if(!f||!at)return;this.touch(at);this.ended=false;
    const n=this.now,t=this.totals,v=f.vehicle?.state,inst=v?.flight?.instruments,fl=v?.flight?.state,actor=f.actor;
    const dt=this.frameAt?Math.min(Math.max(at-this.frameAt,0),MAX_STEP):0;this.frameAt=at;
    if(v){
      const s=ship(v.class_name||v.name);
      if(s&&(!n.ship||n.ship.cls!==s.cls)){
        const again=n.lastShip?.cls===s.cls&&at-this.leftSeatAt<REBOARD_QUIET; // standing up and sitting back down is not news
        n.ship=s;n.lastShip=s;n.landed=null;if(!again)this.add('board',at,'Boarded the '+s.name,{ship:s.name});
      }
      n.seated=true;
      const landed=!!fl?.is_landed;
      if(n.landed!==null&&landed!==n.landed){
        const here=this.hereText();
        if(landed){t.landings++;this.add('landing',at,'Landed'+(here?' at '+here:''));}else{t.takeoffs++;this.add('takeoff',at,'Took off'+(here?' from '+here:''));}
      }
      n.landed=landed;
      const speed=Number(inst?.speed)||0;n.speed=Math.round(speed);
      if(!n.quantum&&speed>QT_ENTER){n.quantum=true;this.jump={at,from:this.hereText(),meters:0};}
      else if(n.quantum&&speed<QT_LEAVE)this.endJump(at);
      if(!landed){t.flightMs+=dt;t.distanceM+=speed*dt/1000;if(this.jump)this.jump.meters+=speed*dt/1000;}
      if(!n.quantum&&speed>t.topSpeed)t.topSpeed=Math.round(speed);
      // The G meter spikes far past the ship's limit for a frame on mode switches and touchdown; real pulls top out at it.
      const cap=Number(inst?.g_meter?.max)||0,g=Number(inst?.g_meter?.current)||0,real=cap?Math.min(g,cap):g<40?g:0;
      n.g=Math.round(real*10)/10;n.gMax=cap?Math.round(cap*10)/10:null;if(real>t.maxG)t.maxG=n.g;
      const alt=Number(inst?.altitude);n.alt=Number.isFinite(alt)&&alt>0&&alt<1e38?Math.round(alt):null;
      n.heading=inst?.heading===undefined?null:Math.round(((Number(inst.heading)%360)+360)%360);
      n.hFuel=inst?.hydrogen_fuel?Math.round(inst.hydrogen_fuel*100)/100:null; // missing is "unknown", not "empty"
      n.qFuel=inst?.quantum_fuel?Math.round(inst.quantum_fuel*100)/100:null;
      n.boost=!!inst?.boost?.engaged;
    }else if(n.seated){
      n.seated=false;n.ship=null;n.landed=null;n.speed=0;n.alt=null;n.heading=null;n.hFuel=null;n.qFuel=null;n.g=0;n.gMax=null;n.boost=false;this.leftSeatAt=at;
      if(n.quantum)this.endJump(at);
    }
    if(actor){
      n.loco=actor.state?.locomotion&&actor.state.locomotion!=='UNSPECIFIED'?actor.state.locomotion:n.loco;
      n.role=actor.state?.crew_role&&actor.state.crew_role!=='UNSPECIFIED'?actor.state.crew_role:(v?n.role:'');
      const hp=actor.vitals?.health;n.health=this.share.vitals&&hp&&hp.max?Math.round(100*hp.current/hp.max):null;
      this.wallet(Number(actor.state?.uec_balance)||0,at);
    }
    for(const e of f.events?.events||[]){
      if(e.type==='ACTOR_DEAD')this.death(at,'');
      else if(e.type==='ACTOR_DOWNED')this.add('downed',at,'Went down');
      else if(e.type==='ACTOR_RESPAWN')this.add('respawn',at,'Respawned'+(this.hereText()?' at '+this.hereText():''));
    }
    if(this.moneyDelta&&at-this.moneyAt>=MONEY_SETTLE)this.settleMoney(at);
  }
  endJump(at){
    const j=this.jump,n=this.now;n.quantum=false;this.jump=null;if(!j||at-j.at<3000)return;
    const to=this.destination&&at-this.destination.at<30*60000?this.destination.name:'';
    this.totals.jumps++;this.add('jump',at,'Quantum jump'+(to?' to '+to:'')+' · '+clock(at-j.at)+' · '+distanceText(j.meters),{ms:at-j.at,meters:Math.round(j.meters)});
    this.destination=null;
  }
  // The balance itself never leaves this PC: only the change, and only when earnings are shared.
  wallet(balance,at){
    if(!(balance>0))return;
    if(this.balance===null){this.balance=balance;return;}
    if(balance===this.balance)return;
    this.moneyDelta+=balance-this.balance;this.balance=balance;this.moneyAt=at;
  }
  settleMoney(at){
    const d=this.moneyDelta;this.moneyDelta=0;if(!d)return;
    if(d>0)this.totals.earned+=d;else this.totals.spent-=d;
    if(this.share.earnings)this.add('money',at,(d>0?'+':'−')+fmt(Math.abs(d))+' aUEC'+(this.hereText()?' at '+this.hereText():''),{delta:d});
  }
  death(at,cause){
    if(at-this.deathAt<DEATH_WINDOW){const last=[...this.events].reverse().find(e=>e.type==='death');if(last&&cause&&!last.cause)this.amend(last,{text:'Died: '+cause,cause});return;}
    this.deathAt=at;this.totals.deaths++;this.add('death',at,cause?'Died: '+cause:'Died',cause?{cause}:{});
  }
  lostShip(at,name,how){
    if(at-this.lossAt<DEATH_WINDOW)return;this.lossAt=at;this.totals.shipsLost++;
    this.add('shiplost',at,'Lost the '+(name||'ship')+(how?' ('+how+')':''));
  }

  // ---------- Game.log ----------
  log(ev){
    if(!ev||!ev.type)return;const at=ev.at||this.lastAt,n=this.now,t=this.totals,me=x=>!!this.handle&&same(x,this.handle);
    // Lines this session already counted before the recorder was restarted: only pick up where the player is.
    if(ev.at&&ev.at<=this.replayUntil){
      if(ev.type==='handle'&&!this.handle)this.handle=ev.handle;
      else if(ev.type==='place'&&(!this.handle||me(ev.player))){const p=place(ev.code);if(p)n.where=p;}
      else if(ev.type==='jurisdiction'&&ev.name)n.jurisdiction=String(ev.name).slice(0,60);
      return;
    }
    if(ev.at)this.touch(ev.at);
    switch(ev.type){
      case 'handle':if(!this.handle)this.handle=ev.handle;break;
      case 'place':{
        if(this.handle&&!me(ev.player))break;
        const p=place(ev.code);if(!p||(n.where&&n.where.code===p.code))break;
        const moved=!n.where||n.where.name!==p.name;n.where=p;if(moved)this.add('place',at,'At '+this.hereText(),{place:p.name,body:p.body,system:p.system});
        break;}
      case 'jurisdiction':if(ev.name&&ev.name!==n.jurisdiction){n.jurisdiction=String(ev.name).slice(0,60);this.add('zone',at,'Entered '+n.jurisdiction+' jurisdiction');}break;
      case 'destination':{const p=place(ev.code);if(p)this.destination={name:p.name,at};break;}
      case 'contract':
        if(ev.outcome==='complete')t.contractsDone++;else if(ev.outcome==='failed')t.contractsFailed++;
        this.add('contract',at,'Contract '+ev.outcome+': '+String(ev.title).slice(0,90),{outcome:ev.outcome});break;
      case 'death':
        if(me(ev.victim)){
          const self=me(ev.killer),npc=isNpcName(ev.killer);
          this.death(at,self?(ev.damage==='Crash'||ev.damage==='Collision'?'crashed':ev.damage==='Suicide'?'backspaced':'by their own hand'):npc?'killed by a hostile':this.share.names?'killed by '+ev.killer:'killed by another pilot');
        }else if(me(ev.killer)){
          if(isNpcName(ev.victim)){t.npcKills++;this.add('kill',at,'Took down a hostile',{npc:true});}
          else{t.kills++;this.add('kill',at,this.share.names?'Killed '+ev.victim:'Killed another pilot',{npc:false});}
        }
        break;
      case 'dead':if(me(ev.actor)){if(ev.fromZone)this.lostShip(at,ship(ev.fromZone)?.name,'destroyed');this.death(at,ev.fromZone?'ship destroyed':'');}break;
      case 'vehicle':{
        if(ev.to<2)break; // level 1 is disabled ("soft death"), level 2 is destroyed
        const key=ev.vehicle+':'+ev.to;if(this.seen.has(key))break;this.seen.add(key);if(this.seen.size>500)this.seen.clear();
        // Mine when I was driving it. The 4.9+ line names no driver: then it is mine only when I caused it myself in the ship
        // I am in or have just left (a self-destruct); another pilot destroying my ship shows up as my own death instead.
        const s=ship(ev.vehicle),noDriver=!ev.driver||ev.driver==='unknown',inIt=!!n.lastShip&&s?.cls===n.lastShip.cls&&(n.seated||at-this.leftSeatAt<DEATH_WINDOW);
        const mine=me(ev.driver)||(noDriver&&me(ev.causer)&&inIt);
        if(mine)this.lostShip(at,s?.name,/collision|crash/i.test(ev.cause)?'collision':me(ev.causer)?'self-destruct':'destroyed');
        else if(me(ev.causer)){t.shipKills++;this.add('shipkill',at,'Destroyed '+(s?(/^[aeiou]/i.test(s.name)?'an ':'a ')+s.name:'a ship'),{ship:s?.name||''});}
        break;}
      case 'collision':if(ev.pilot)this.lostShip(at,ship(ev.vehicle)?.name,'collision');break;
      case 'quit':if(!this.ended){this.ended=true;if(this.now.quantum)this.endJump(at);if(this.moneyDelta)this.settleMoney(at);this.add('session',at,'Left the game');}break;
    }
  }

  // ---------- what goes to the website ----------
  get id(){return sessionId(this.startedAt);}
  state(at=this.lastAt){
    const n=this.now,t=this.totals;
    return {sid:this.id,startedAt:this.startedAt,at,ended:this.ended,idle:false,
      now:{ship:n.ship?.name||'',lastShip:n.lastShip?.name||'',seated:n.seated,role:n.role,loco:n.loco,landed:n.landed,quantum:n.quantum,speed:n.speed,alt:n.alt,heading:n.heading,hFuel:n.hFuel,qFuel:n.qFuel,g:n.g,gMax:n.gMax,boost:n.boost,health:n.health,
        where:n.where?{name:n.where.name,body:n.where.body,system:n.where.system}:null,jurisdiction:n.jurisdiction},
      totals:{...t,distanceM:Math.round(t.distanceM),flightMs:Math.round(t.flightMs),...(this.share.earnings?{}:{earned:0,spent:0})}};
  }
  // Kept in a small file beside the recorder, so restarting it mid-session does not lose the session's totals.
  save(){return {v:1,id:this.id,startedAt:this.startedAt,lastAt:this.lastAt,ended:this.ended,totals:this.totals,events:this.events.slice(-MAX_EVENTS),where:this.now.where,jurisdiction:this.now.jurisdiction,lastShip:this.now.lastShip};}
  restore(s){
    if(!s||s.v!==1||!s.startedAt)return false;
    this.startedAt=s.startedAt;this.fixedStart=true;this.lastAt=this.replayUntil=Number(s.lastAt)||s.startedAt;this.ended=s.ended===true;this.totals={...TOTALS(),...s.totals};this.events=Array.isArray(s.events)?s.events:[];this.now.where=s.where||null;this.now.jurisdiction=s.jurisdiction||'';this.now.lastShip=s.lastShip||null;
    for(const e of this.events)this.dirty.add(e.id);return true;
  }
}
