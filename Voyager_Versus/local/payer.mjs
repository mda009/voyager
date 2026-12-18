/* Voyager auto-pay (2.21.12). Everything Voyager owes a viewer — mission rewards, community-goal payouts, Dreadnought victory and
   MVP points, Versus champion bonuses, muster (!report) and Bridge Quiz points, crew-surge bonuses — lands in one "points owed"
   list (community.payables()). Until now the streamer paid it from Missions › Points owed by hand. The payer does exactly what
   that button did, from the host, as soon as something is owed and Streamer.bot is connected: Points Ledger admin_preview →
   admin_apply for each row, then the row is marked paid (or failed, with the reason, and retried later). Switch it off with
   autoPay=false to go back to paying by hand; the button still works either way. */
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';

const RETRY_MS=10*60*1000,TIMEOUT_MS=150000,MAX_PER_RUN=25;
/* 3.11.0 payment review. Why payments kept failing, from the owner's own records (405 failed rows):
   - "Pay all owed now" ran in the page, outside this queue, with none of the guards. A slow answer was treated as a failure and
     the row paid again later (the muster paid two and three times), and every unanswered preview stayed open in the Points
     Ledger until twenty were open, after which every other row failed for five minutes ("Several previews are already open").
   - A problem with Streamer.bot or the ledger was written on each member's row as that row's failure.
   What changed:
   1. One queue. Paying by hand (payNow) runs the same loop as auto-pay, in the host, one row at a time. The pages no longer
      talk to the Points Ledger themselves.
   2. Nothing is paid twice. Before a row is paid the ledger itself is read (ledgerPaid): if the member already has that reward
      under that reason, the row is marked paid and no points move. This also covers a lost payer.json and payments made elsewhere.
   3. An unanswered apply is never repeated blind. Its preview id is kept (pendingPlans, on disk) and the ledger is asked what
      became of it (admin_status) before anything else is tried for that row.
   4. A system problem (not connected, no answer, too many previews, an upgrade running) stops the run and waits; the rows stay
      owed instead of being marked failed one by one.
   5. A row is checked before it is sent: a whole number of points above zero and a reason of 3 to 200 characters. */
const SYSTEM_FAULT=/not connected|Could not run|No answer|No points response|Several previews|upgrade is running|Connect to Streamer\.bot/i,PREVIEW_WAIT_MS=5*60*1000+15000,LEDGER_CACHE_MS=90000,LEDGER_DAYS=6;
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
  constructor({dataDir,community,run=null,ledger=null,now=Date.now,uuid=()=>Math.random().toString(16).slice(2),log=()=>{}}={}){
    this.dataDir=dataDir;this.file=join(dataDir,'payer.json');this.community=community;this.run=run;this.now=now;this.uuid=uuid;this.log=log;
    this.enabled=true;this.guard={...GUARD_DEFAULTS};this.paid={};this.stopped=[];this.held=[];this.pausedBy='';this.pausedAt=0;this.waiters=new Map();this.tried=new Map();this.done=new Set();this.busy=false;this.last={at:0,paid:0,failed:0,message:''};this.history=[];
    this.ledger=ledger;this.ledgerAt=0;this.ledgerSeen=null;this.pendingPlans={};this.waitUntil=0;this.waitWhy='';this.progress=null;this.found=[];
  }
  // 3.11.0: a damaged payer.json no longer wipes the record of what was paid: the spare copy written beside it is read instead.
  async load(){let raw=null;for(const f of [this.file,this.file+'.bak']){try{raw=JSON.parse(await readFile(f,'utf8'));if(raw&&typeof raw==='object')break;raw=null;}catch{raw=null;}}
    try{if(!raw)throw new Error('none');if(raw.pendingPlans&&typeof raw.pendingPlans==='object')this.pendingPlans=raw.pendingPlans;if(raw.enabled!==undefined)this.enabled=!!raw.enabled;
    this.guard={memberDayLimit:lim(raw.guard?.memberDayLimit,GUARD_DEFAULTS.memberDayLimit),dayLimit:lim(raw.guard?.dayLimit,GUARD_DEFAULTS.dayLimit)};if(raw.paid&&typeof raw.paid==='object')this.paid=raw.paid;if(Array.isArray(raw.stopped))this.stopped=raw.stopped.slice(0,30);this.pausedBy=String(raw.pausedBy||'').slice(0,300);this.pausedAt=Number(raw.pausedAt)||0;}catch{}return this;}
  // Saves run one after another: two at once would fight over the same temporary file.
  persist(){this.writing=(this.writing||Promise.resolve()).catch(()=>{}).then(()=>this.write());return this.writing;}
  async write(){await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp',body=JSON.stringify({schema:3,enabled:this.enabled,guard:this.guard,paid:this.paid,stopped:this.stopped,pausedBy:this.pausedBy,pausedAt:this.pausedAt,pendingPlans:this.pendingPlans});await writeFile(tmp,body);await rename(tmp,this.file);await writeFile(this.file+'.bak',body).catch(()=>{});}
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
    if(this.now()<this.waitUntil)return null;
    const due=this.due().slice(0,MAX_PER_RUN);if(!due.length)return null;
    return this.pay(due,{manual:false});
  }
  // "Pay all owed now" (3.11.0): the same guarded loop, started by hand. It runs whether or not auto-pay is ticked, ignores the
  // ten-minute retry wait and the daily limits (you asked for these rows), and keeps every other guard. scope narrows it to one
  // kind of reward ('boss' for the Dreadnought page). Answers at once; the page follows view().progress.
  payNow({connected=false,scope=''}={}){
    if(!this.run)throw new Error('The Points Ledger action is not available.');if(!connected)throw new Error('Streamer.bot is not connected. Connect it, then pay again.');
    if(this.busy)return {ok:true,started:false,message:'Payments are already being made. Watch the list.'};
    this.waitUntil=0;this.waitWhy='';
    const due=(this.community?.payables?.()||[]).filter(p=>p.payable&&p.status!=='paid'&&p.status!=='accruing'&&p.reward>0&&(!scope||p.scope===scope)).filter(p=>!this.done.has(this.community.payKey(p.week,p.missionId,p.key)));
    if(!due.length)return {ok:true,started:false,message:'Nothing is owed.'};
    void this.pay(due,{manual:true}).catch(e=>this.log('pay-now stopped · '+(e?.message||e)));
    return {ok:true,started:true,rows:due.length,points:due.reduce((a,p)=>a+p.reward,0),message:'Paying '+due.length+' rewards. This list updates as each one is paid.'};
  }
  // What the ledger already holds: member key + reason → how many times, and the points each time. Read at most every 90 s.
  async ledgerIndex(force=false){
    if(!this.ledger)return null;if(!force&&this.ledgerSeen&&this.now()-this.ledgerAt<LEDGER_CACHE_MS)return this.ledgerSeen;
    try{const rows=await this.ledger(this.now()-LEDGER_DAYS*DAY),seen=new Map();for(const m of rows){if(!(m.delta>0)||!m.label)continue;const list=seen.get(m.key)||[];list.push({label:m.label.replace(/^Voyager control \/ /,''),delta:m.delta,at:m.at});seen.set(m.key,list);}
      this.ledgerSeen=seen;this.ledgerAt=this.now();return seen;}catch(e){this.log('The ledger could not be read before paying · '+(e?.message||e));return this.ledgerSeen;}
  }
  // How many times the ledger already holds this reward for this member. Counted under the reason auto-pay writes and, because
  // "Pay all owed now" used to write its own wording from the page ("Mission: <title> (week of …)"), under that wording too when
  // the payment falls inside the row's own week.
  ledgerPaid(seen,p,reason){const list=seen?.get(p.key);if(!list)return 0;const week=Number(p.week)||0,old='Mission: '+p.title+' (week of ';
    return list.filter(m=>m.delta===p.reward&&(m.label===reason||(m.label.startsWith(old)&&week>0&&m.at>=week-DAY&&m.at<week+8*DAY))).length;}
  // What became of an apply that was never answered. true = it is in the ledger; false = it never ran and the preview is gone; null = not known yet.
  async planOutcome(k){const pl=this.pendingPlans[k];if(!pl)return false;
    try{const st=await this.call('admin_status',{adminPlanId:pl.planId});if(st?.operation==='admin_result'&&st?.status!=='failed')return true;if(st?.status==='failed'){delete this.pendingPlans[k];return false;}}catch(e){if(SYSTEM_FAULT.test(e?.message||''))return null;}
    if(this.now()-pl.at>PREVIEW_WAIT_MS){delete this.pendingPlans[k];return false;}return null;}
  async pay(due,{manual=false}={}){
    this.busy=true;let paid=0,failed=0,lastMsg='',waiting=0;const all=this.community?.payables?.()||[];this.held=[];this.progress={manual,total:due.length,done:0,paid:0,failed:0,already:0,startedAt:this.now()};
    const markPaid=(p,k,note)=>{this.done.add(k);delete this.pendingPlans[k];try{this.community.recordPayout({week:p.week,missionId:p.missionId,key:p.key,status:'paid',note});}catch{}};
    try{
      let seen=await this.ledgerIndex(manual);
      for(const p of due){
        this.progress.done++;
        const k=this.community.payKey(p.week,p.missionId,p.key);this.tried.set(k,this.now());
        const reason=Payer.reason(p);
        // 3.11.0 check the row before anything is sent
        if(!Number.isInteger(p.reward)||p.reward<=0||p.reward>1000000000||reason.trim().length<3){failed++;this.progress.failed++;lastMsg='This reward cannot be sent as it stands ('+p.reward+' points). It needs a whole number of points above zero.';try{this.community.recordPayout({week:p.week,missionId:p.missionId,key:p.key,status:'failed',note:lastMsg});}catch{}continue;}
        // 3.11.0 an apply that was never answered: find out what became of it before doing anything else with this row
        if(this.pendingPlans[k]){const was=await this.planOutcome(k);
          if(was===true){this.notePaid(p,reason);markPaid(p,k,'Paid · confirmed with the ledger after a slow answer · '+reason);this.found=[{at:this.now(),name:p.name,reward:p.reward,title:p.title,how:'slow answer'},...this.found].slice(0,30);paid++;this.progress.paid++;void this.persist().catch(()=>{});continue;}
          if(was===null){waiting++;continue;}}
        // 3.11.0 already in the ledger under this reason: mark it paid, move no points
        {const have=this.ledgerPaid(seen,p,reason),onFile=Math.max(1,all.filter(x=>x.key===p.key&&x.reward===p.reward&&Payer.reason(x)===reason).length),marked=all.filter(x=>x.key===p.key&&x.reward===p.reward&&Payer.reason(x)===reason&&x.status==='paid').length;
          if(have>=onFile||have>marked){markPaid(p,k,'Already in the ledger · not paid again · '+reason);this.progress.already++;this.found=[{at:this.now(),name:p.name,reward:p.reward,title:p.title,how:'in the ledger'},...this.found].slice(0,30);this.log('already in the ledger: '+p.reward+' to '+p.name+' · '+p.title);continue;}}
        // guard 1: never the same reward to the same member more often than Voyager has it on file
        const rep=this.repeatOf(p,reason,all);
        if(rep.count>=rep.allowed){this.done.add(k);try{this.community.recordPayout({week:p.week,missionId:p.missionId,key:p.key,status:'paid',note:'Already paid · repeat stopped by the guard'});}catch{}
          this.stopped=[{at:this.now(),name:p.name,reward:p.reward,title:p.title},...this.stopped].slice(0,30);this.log('STOPPED a repeat: '+p.reward+' to '+p.name+' · '+p.title+' (already paid '+rep.count+'×)');void this.persist().catch(()=>{});continue;}
        // guard 2: daily limits; over the limit it stays owed for you to look at
        const g=this.guard,mine=this.paidToday(p.key),every=this.paidToday('');
        if(!manual&&((g.memberDayLimit&&mine+p.reward>g.memberDayLimit)||(g.dayLimit&&p.scope!=='season'&&every+p.reward>g.dayLimit))){this.held.push({name:p.name,reward:p.reward,title:p.title,why:g.memberDayLimit&&mine+p.reward>g.memberDayLimit?'member':'day'});continue;}
        try{
          const plan=await this.call('admin_preview',{adminTask:'points',adminUserKey:p.key,adminTwitchLogin:'',adminDelta:String(p.reward),adminReason:reason});
          if(!plan?.planId)throw new Error(plan?.error||'No preview returned.');
          this.pendingPlans[k]={planId:plan.planId,at:this.now()};await this.persist().catch(()=>{}); // if the answer to the apply is lost, this is how it is found again
          const result=await this.call('admin_apply',{adminPlanId:plan.planId,adminConfirm:'APPLY',adminClearConfirm:''});
          if(result?.ok===false)throw new Error(result.error||'Not applied.');
          this.done.add(k); // the points are in the ledger: from here this row must never be paid again
          delete this.pendingPlans[k];if(seen){const list=seen.get(p.key)||[];list.push({label:reason,delta:p.reward,at:this.now()});seen.set(p.key,list);}
          this.notePaid(p,reason);await this.persist().catch(()=>{});
          try{this.community.recordPayout({week:p.week,missionId:p.missionId,key:p.key,status:'paid',note:'Auto-paid · '+reason});}catch(e){this.log('PAID BUT NOT RECORDED '+p.name+' · '+p.title+' · '+(e?.message||''));}
          if(!this.community.isPaid?.(p))this.log('WARNING: '+p.title+' for '+p.name+' still shows as owed after being paid; it will not be paid again this session.');paid++;this.progress.paid++;
          this.history.unshift({at:this.now(),name:p.name,reward:p.reward,title:p.title,ok:true});
          this.log('paid '+p.reward+' to '+p.name+' · '+p.title);
        }catch(e){
          lastMsg=e?.message||'failed';
          // 3.11.0: Streamer.bot or the ledger is the problem, not this member's reward. The row stays owed, the run stops and
          // waits (five minutes when too many previews are open, so they can expire), and nothing is marked failed.
          if(SYSTEM_FAULT.test(lastMsg)){const previews=/Several previews/i.test(lastMsg);this.waitUntil=this.now()+(previews?PREVIEW_WAIT_MS:60000);this.waitWhy=previews?'The Points Ledger has too many unanswered previews open. Waiting five minutes for them to clear, then carrying on.':'Waiting for Streamer.bot and the Points Ledger: '+lastMsg;
            this.tried.delete(k);waiting+=due.length-this.progress.done+1;this.log('WAITING · '+this.waitWhy);break;}
          if(/Preview expired/i.test(lastMsg))delete this.pendingPlans[k];
          failed++;this.progress.failed++;
          if(!this.done.has(k))try{this.community.recordPayout({week:p.week,missionId:p.missionId,key:p.key,status:'failed',note:(manual?'':'Auto-pay: ')+lastMsg});}catch{}
          this.history.unshift({at:this.now(),name:p.name,reward:p.reward,title:p.title,ok:false,message:lastMsg});
          this.log('FAILED '+p.reward+' to '+p.name+' · '+p.title+' · '+lastMsg);
        }
      }
      this.history=this.history.slice(0,30);
    }finally{this.busy=false;if(this.progress)this.progress.endedAt=this.now();void this.persist().catch(()=>{});}
    this.last={at:this.now(),paid,failed,waiting,already:this.progress?.already||0,manual,message:failed||waiting?lastMsg:''};return this.last;
  }
  view(){const due=this.due();return {waitUntil:this.waitUntil>this.now()?this.waitUntil:0,waitWhy:this.waitUntil>this.now()?this.waitWhy:'',progress:this.progress,found:this.found.slice(0,10),unanswered:Object.keys(this.pendingPlans).length,enabled:this.enabled,guard:this.guard,guardDefaults:GUARD_DEFAULTS,pausedBy:this.pausedBy,pausedAt:this.pausedAt,stopped:this.stopped.slice(0,10),held:this.held.slice(0,20),paidToday:this.paidToday(''),busy:this.busy,pending:due.length,pendingPoints:due.reduce((a,p)=>a+p.reward,0),last:this.last,history:this.history.slice(0,12)};}
}
