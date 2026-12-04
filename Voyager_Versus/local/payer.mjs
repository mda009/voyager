/* Voyager auto-pay (2.21.12). Everything Voyager owes a viewer — mission rewards, community-goal payouts, Dreadnought victory and
   MVP points, Versus champion bonuses, muster (!report) and Bridge Quiz points, crew-surge bonuses — lands in one "points owed"
   list (community.payables()). Until now the streamer paid it from Missions › Points owed by hand. The payer does exactly what
   that button did, from the host, as soon as something is owed and Streamer.bot is connected: Points Ledger admin_preview →
   admin_apply for each row, then the row is marked paid (or failed, with the reason, and retried later). Switch it off with
   autoPay=false to go back to paying by hand; the button still works either way. */
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';

const RETRY_MS=10*60*1000,TIMEOUT_MS=150000,MAX_PER_RUN=25;
/* 2.50.0 over-allocation guard. Three independent stops, so one fault cannot pay points out again and again:
   1. A record of what auto-pay has paid (member + reason + size), kept on disk for 21 days. A reward is paid no more
      often than Voyager has separate rewards on file under that exact reason, even after a restart and even if the
      books lose track of it. A refused repeat is marked paid and listed as "stopped".
   2. Daily limits: the most auto-pay gives one member in a day, and the most it gives everyone in a day. Anything over
      is held (it stays owed; you can pay it by hand) and listed.
   3. pause(reason): the points check switches auto-pay off the moment it finds a reward paid too often. */
export const GUARD_DEFAULTS={memberDayLimit:2500,dayLimit:15000};
const DAY=86400000,KEEP=21*DAY;
const lim=(v,d)=>{const n=Math.round(Number(v));return Number.isFinite(n)&&n>=0&&n<=100000000?n:d;};

export class Payer{
  // run(args) → DoAction on "Voyager - Points Ledger" ({ok,message}); replies arrive through resolve(data) from the
  // voyager.points.v1 broadcast carrying the same requestId.
  constructor({dataDir,community,run=null,now=Date.now,uuid=()=>Math.random().toString(16).slice(2),log=()=>{}}={}){
    this.dataDir=dataDir;this.file=join(dataDir,'payer.json');this.community=community;this.run=run;this.now=now;this.uuid=uuid;this.log=log;
    this.enabled=true;this.guard={...GUARD_DEFAULTS};this.paid={};this.stopped=[];this.held=[];this.pausedBy='';this.pausedAt=0;this.waiters=new Map();this.tried=new Map();this.done=new Set();this.busy=false;this.last={at:0,paid:0,failed:0,message:''};this.history=[];
  }
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));if(raw.enabled!==undefined)this.enabled=!!raw.enabled;
    this.guard={memberDayLimit:lim(raw.guard?.memberDayLimit,GUARD_DEFAULTS.memberDayLimit),dayLimit:lim(raw.guard?.dayLimit,GUARD_DEFAULTS.dayLimit)};if(raw.paid&&typeof raw.paid==='object')this.paid=raw.paid;if(Array.isArray(raw.stopped))this.stopped=raw.stopped.slice(0,30);this.pausedBy=String(raw.pausedBy||'').slice(0,300);this.pausedAt=Number(raw.pausedAt)||0;}catch{}return this;}
  async persist(){await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,JSON.stringify({schema:2,enabled:this.enabled,guard:this.guard,paid:this.paid,stopped:this.stopped,pausedBy:this.pausedBy,pausedAt:this.pausedAt}));await rename(tmp,this.file);}
  configure({enabled,memberDayLimit,dayLimit}={}){if(enabled!==undefined){this.enabled=!!enabled;if(this.enabled){this.pausedBy='';this.pausedAt=0;}}
    if(memberDayLimit!==undefined)this.guard.memberDayLimit=lim(memberDayLimit,this.guard.memberDayLimit);if(dayLimit!==undefined)this.guard.dayLimit=lim(dayLimit,this.guard.dayLimit);
    this.saving=this.persist().catch(()=>{});return this.view();}
  // Switched off by a check (not by you): says why, and stays off until you switch auto-pay back on.
  pause(reason){if(!this.enabled)return false;this.enabled=false;this.pausedBy=String(reason||'A points check found a problem.').slice(0,300);this.pausedAt=this.now();this.log('PAUSED · '+this.pausedBy);this.saving=this.persist().catch(()=>{});return true;}
  paidKey(p,reason){return p.key+'|'+reason+'|'+p.reward;}
  // How often auto-pay has already paid this member this reward, and how many such rewards Voyager has on file.
  repeatOf(p,reason,all){const rec=this.paid[this.paidKey(p,reason)],onFile=all.filter(x=>x.key===p.key&&x.reward===p.reward&&Payer.reason(x)===reason).length;return {count:rec?.count||0,allowed:Math.max(1,onFile)};}
  dayOf(t){return Math.floor(t/DAY);}
  paidToday(key){const d=this.dayOf(this.now());let n=0;for(const [k,r] of Object.entries(this.paid)){if(key&&!k.startsWith(key+'|'))continue;if(!key&&r.goal)continue; // a community-goal reward goes to many members at once: it is not counted against the everyone-per-day limit
      for(const [day,pts] of Object.entries(r.days||{}))if(Number(day)===d)n+=pts;}return n;}
  notePaid(p,reason){const k=this.paidKey(p,reason),now=this.now(),r=this.paid[k]||(this.paid[k]={count:0,at:0,days:{}});r.count++;r.at=now;if(p.scope==='season')r.goal=true;const d=this.dayOf(now);r.days[d]=(r.days[d]||0)+p.reward;
    for(const [x,v] of Object.entries(this.paid))if(now-v.at>KEEP)delete this.paid[x];}
  // A points reply from Streamer.bot (any operation): hand it to whoever asked.
  resolve(data){const w=data?.requestId&&this.waiters.get(data.requestId);if(!w)return false;this.waiters.delete(data.requestId);clearTimeout(w.timer);w.resolve(data);return true;}
  call(operation,args){
    const requestId=this.uuid();
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.waiters.delete(requestId);reject(new Error('No answer from the Points Ledger in '+Math.round(TIMEOUT_MS/1000)+' s.'));},TIMEOUT_MS);
      this.waiters.set(requestId,{resolve:d=>{if(d?.ok===false||(d?.ok!==true&&d?.error))reject(new Error(String(d?.error||'Points Ledger refused.')));else resolve(d);},timer});
      Promise.resolve().then(()=>this.run({...args,requestId,pointsOperation:operation})).then(r=>{if(r&&r.ok===false){this.waiters.delete(requestId);clearTimeout(timer);reject(new Error(r.message||'Could not run the Points Ledger.'));}}).catch(e=>{this.waiters.delete(requestId);clearTimeout(timer);reject(e);});
    });
  }
  static reason(p){return (p.scope==='boss'?'Voyager Dreadnought: '+p.title+' ('+new Date(parseInt(p.week,10)).toLocaleDateString()+')':p.scope==='season'?p.title+' ('+p.label+')':p.scope==='surge'||p.scope==='versus'||p.scope==='engage'?p.title+' ('+p.label+')':'Mission: '+p.title+' (week of '+new Date(p.week).toLocaleDateString()+')').slice(0,200);}
  // 2.48.1: a reward this app has paid is never paid again while the app runs, whatever the books say (this.done).
  due(){const now=this.now();return (this.community?.payables?.()||[]).filter(p=>p.payable&&p.status!=='paid'&&p.status!=='accruing'&&p.reward>0).filter(p=>!this.done.has(this.community.payKey(p.week,p.missionId,p.key))).filter(p=>{const t=this.tried.get(this.community.payKey(p.week,p.missionId,p.key));return !t||now-t>RETRY_MS;});}
  // Called every few seconds with whether Streamer.bot is connected. Pays what is due, one row at a time.
  async tick({connected=false}={}){
    if(!this.enabled||!connected||!this.run||this.busy)return null;
    const due=this.due().slice(0,MAX_PER_RUN);if(!due.length)return null;
    this.busy=true;let paid=0,failed=0,lastMsg='';const all=this.community?.payables?.()||[];this.held=[];
    try{
      for(const p of due){
        const k=this.community.payKey(p.week,p.missionId,p.key);this.tried.set(k,this.now());
        const reason=Payer.reason(p);
        // guard 1: never the same reward to the same member more often than Voyager has it on file
        const rep=this.repeatOf(p,reason,all);
        if(rep.count>=rep.allowed){this.done.add(k);try{this.community.recordPayout({week:p.week,missionId:p.missionId,key:p.key,status:'paid',note:'Already paid · repeat stopped by the guard'});}catch{}
          this.stopped=[{at:this.now(),name:p.name,reward:p.reward,title:p.title},...this.stopped].slice(0,30);this.log('STOPPED a repeat: '+p.reward+' to '+p.name+' · '+p.title+' (already paid '+rep.count+'×)');void this.persist().catch(()=>{});continue;}
        // guard 2: daily limits; over the limit it stays owed for you to look at
        const g=this.guard,mine=this.paidToday(p.key),every=this.paidToday('');
        if((g.memberDayLimit&&mine+p.reward>g.memberDayLimit)||(g.dayLimit&&p.scope!=='season'&&every+p.reward>g.dayLimit)){this.held.push({name:p.name,reward:p.reward,title:p.title,why:g.memberDayLimit&&mine+p.reward>g.memberDayLimit?'member':'day'});continue;}
        try{
          const plan=await this.call('admin_preview',{adminTask:'points',adminUserKey:p.key,adminTwitchLogin:'',adminDelta:String(p.reward),adminReason:reason});
          if(!plan?.planId)throw new Error(plan?.error||'No preview returned.');
          const result=await this.call('admin_apply',{adminPlanId:plan.planId,adminConfirm:'APPLY',adminClearConfirm:''});
          if(result?.ok===false)throw new Error(result.error||'Not applied.');
          this.done.add(k); // the points are in the ledger: from here this row must never be paid again
          this.notePaid(p,reason);await this.persist().catch(()=>{});
          try{this.community.recordPayout({week:p.week,missionId:p.missionId,key:p.key,status:'paid',note:'Auto-paid · '+reason});}catch(e){this.log('PAID BUT NOT RECORDED '+p.name+' · '+p.title+' · '+(e?.message||''));}
          if(!this.community.isPaid?.(p))this.log('WARNING: '+p.title+' for '+p.name+' still shows as owed after being paid; it will not be paid again this session.');paid++;
          this.history.unshift({at:this.now(),name:p.name,reward:p.reward,title:p.title,ok:true});
          this.log('paid '+p.reward+' to '+p.name+' · '+p.title);
        }catch(e){
          failed++;lastMsg=e?.message||'failed';
          if(!this.done.has(k))try{this.community.recordPayout({week:p.week,missionId:p.missionId,key:p.key,status:'failed',note:'Auto-pay: '+lastMsg});}catch{}
          this.history.unshift({at:this.now(),name:p.name,reward:p.reward,title:p.title,ok:false,message:lastMsg});
          this.log('FAILED '+p.reward+' to '+p.name+' · '+p.title+' · '+lastMsg);
          if(/not connected|Could not run|No answer/i.test(lastMsg))break; // Streamer.bot is the problem, not the row: stop and try again later
        }
      }
      this.history=this.history.slice(0,30);
    }finally{this.busy=false;}
    this.last={at:this.now(),paid,failed,message:lastMsg};return this.last;
  }
  view(){const due=this.due();return {enabled:this.enabled,guard:this.guard,guardDefaults:GUARD_DEFAULTS,pausedBy:this.pausedBy,pausedAt:this.pausedAt,stopped:this.stopped.slice(0,10),held:this.held.slice(0,20),paidToday:this.paidToday(''),busy:this.busy,pending:due.length,pendingPoints:due.reduce((a,p)=>a+p.reward,0),last:this.last,history:this.history.slice(0,12)};}
}
