/* Voyager: a sub credit lost when two payments landed together (3.24.3).
   Found 1 January 2027. On a Tier 2 / Tier 3 sub two Streamer.bot rules pay at the same moment: the fast track (credit
   the tier price, buy the tier) and StreamUP's sub reward. Each reads the balance, adds its amount and writes it back. When
   they overlap, the second write replaces the first, so one of the two credits vanishes:
     - the tier price vanishes and the purchase still takes it  → the member ends 3,000 (or 1,200) short, or
     - the sub reward vanishes                                  → the member ends a few hundred short.
   The Points Ledger shows it plainly: both credits start from the same "before" balance.

   This reads the ledger's recent files and, around every tier-price movement, checks the sums:
     expected = balance before the group of movements + everything in the group
     actual   = balance the next movement started from
   When the member ended lower than the sums say, and the shortfall is exactly one of the credits in the group, that credit
   was lost. It is paid back through the Points Ledger (same audited route as every other payment), once, and recorded.
   Lifetime points come down by the same amount, because the lost credit was already counted there when it was first
   written, and the repayment counts again.
   Only ever pays; never takes. A group with no movement after it yet is left for the next look. */
import {createReadStream} from 'node:fs';
import {readdir,readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {join} from 'node:path';

export const LOST_REASON='Correction: sub credit lost when two payments landed together';
export const LOST_FROM='2026-12-31';      // the first stream checked for it (the ledger's files are named by UTC day)
const PRICES=[3000,1200],GROUP_MS=10000,DAYS=14,BUCKET=/^mdavoyager(silver|gold|platinum)$/i;

// moves = one member's movements in ledger order: {at, seq, before, after, delta}. Returns the lost credits found.
export function lostCredits(moves){
  const out=[],used=new Set();
  for(let i=0;i<moves.length;i++){
    if(used.has(i)||!PRICES.includes(Math.abs(moves[i].delta)))continue;
    // the group: every movement within 10 seconds of a neighbour, around the tier-price movement
    let a=i,b=i;while(a>0&&moves[a].at-moves[a-1].at<=GROUP_MS)a--;while(b<moves.length-1&&moves[b+1].at-moves[b].at<=GROUP_MS)b++;
    for(let k=a;k<=b;k++)used.add(k);
    if(a===0||b===moves.length-1)continue;                       // no balance before it, or nothing after it yet
    const group=moves.slice(a,b+1),base=moves[a-1].after,actual=moves[b+1].before,expected=base+group.reduce((t,m)=>t+m.delta,0),short=Math.round(expected-actual);
    if(!(short>0))continue;
    const clash=group.some((m,x)=>m.delta>0&&group.some((n,y)=>y!==x&&n.delta>0&&n.before===m.before));  // two credits from the same balance
    if(!clash||!group.some(m=>m.delta===short))continue;         // the shortfall must be exactly one of the credits
    out.push({at:group[0].at,lost:short,price:PRICES.find(p=>group.some(m=>Math.abs(m.delta)===p)),base,expected,actual,moves:group.map(m=>m.delta)});
  }
  return out;
}

// Reads the recent ledger files. Returns {members:{key:{name,events:[…],paidBack}},files,through}.
export async function scanLost(folder,{from=LOST_FROM,now=Date.now()}={}){
  if(!folder)throw new Error('The Points Ledger folder was not found on this PC.');
  const oldest=new Date(now-DAYS*86400000).toISOString().slice(0,10),first=from>oldest?from:oldest;
  let names;try{names=(await readdir(folder)).filter(n=>/^ledger-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)&&n.slice(7,17)>=first).sort();}catch{throw new Error('The Points Ledger folder could not be read: '+folder);}
  // Two passes keep it light: first find who had a tier-price movement at all, then read only those members' movements.
  const who=new Set(),TIER=/"delta":-?(3000|1200)(\.0)?[,}]/,KEY=/"key":"([^"]+)"/;
  const lines=async function*(file){const rl=createInterface({input:createReadStream(join(folder,file),{encoding:'utf8'}),crlfDelay:Infinity});for await(const raw of rl)if(raw.includes('"movement"'))yield raw;};
  for(const file of names)for await(const raw of lines(file)){if(!TIER.test(raw)&&!raw.includes(LOST_REASON))continue;const k=KEY.exec(raw);if(k)who.add(k[1]);}
  const per=new Map(),paid=new Map();let through=0;
  if(who.size)for(const file of names)for await(const raw of lines(file)){
    const k=KEY.exec(raw);if(!k||!who.has(k[1]))continue;
    let o;try{o=JSON.parse(raw.charCodeAt(0)===0xFEFF?raw.slice(1):raw);}catch{continue;}
    if(o.kind!=='movement'||!o.key||!Number.isFinite(o.delta)||!Number.isFinite(o.beforePoints)||!Number.isFinite(o.afterPoints)||o.accountType==='bucket'||BUCKET.test(o.name||''))continue;
    const at=Number(o.at)||0;if(at>through)through=at;
    if(String(o.actionLabel||'').includes(LOST_REASON)){if(o.delta>0)paid.set(o.key,(paid.get(o.key)||0)+o.delta);}
    let m=per.get(o.key);if(!m){m={name:o.name||o.key,moves:[]};per.set(o.key,m);}m.name=o.name||m.name;
    m.moves.push({at,seq:Number(o.seq)||0,before:o.beforePoints,after:o.afterPoints,delta:o.delta});
  }
  const members={};
  for(const [key,m] of per){if(!m.moves.some(x=>PRICES.includes(Math.abs(x.delta))))continue;
    // a repayment is itself a movement; it never has a tier price beside it, so it is not mistaken for a sub
    const events=lostCredits(m.moves.sort((x,y)=>x.seq-y.seq||x.at-y.at));if(events.length||paid.get(key))members[key]={name:m.name,events,paidBack:paid.get(key)||0};}
  return {members,files:names.length,through};
}

export class LostCredit{
  constructor({dataDir,folder,call=async()=>{throw new Error('Not connected.');},lifetime=null,now=Date.now,log=()=>{},file='lost-credit.json',scan=scanLost}={}){
    this.dataDir=dataDir;this.file=join(dataDir,file);this.folder=folder;this.call=call;this.lifetime=lifetime;this.now=now;this.log=log;this.scan=scan;this.done={};this.last=null;this.busy=false;}
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));if(raw.done&&typeof raw.done==='object')this.done=raw.done;this.last=raw.last||null;}catch{}return this;}
  async persist(){try{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,JSON.stringify({schema:1,done:this.done,last:this.last},null,1));await rename(tmp,this.file);}catch{}}
  // What is owed right now: per member, the lost credits found minus what has been paid back (Voyager's record or the ledger's).
  async plan(){
    const scan=await this.scan(typeof this.folder==='function'?this.folder():this.folder,{now:this.now()}),rows=[];
    for(const [key,m] of Object.entries(scan.members)){const rec=this.done[key]||{paid:0,lifetime:0},lost=m.events.reduce((t,e)=>t+e.lost,0),paid=Math.max(m.paidBack||0,rec.paid||0),owed=Math.max(0,lost-paid);
      if(lost>0)rows.push({key,name:m.name,events:m.events,lost,paid,owed,lifetimeLeft:Math.max(0,paid+owed-(rec.lifetime||0))});}
    rows.sort((a,b)=>b.owed-a.owed);
    return {rows,toPay:rows.reduce((t,r)=>t+r.owed,0),paid:rows.reduce((t,r)=>t+r.paid,0),files:scan.files,through:scan.through,last:this.last,busy:this.busy};
  }
  // Pay it back. One member at a time, each recorded before the next, so a stop half-way never pays twice.
  async apply(){
    if(this.busy)throw new Error('The repayment is already running.');this.busy=true;const results=[];
    try{
      const plan=await this.plan();
      for(const r of plan.rows){
        const rec=this.done[r.key]||(this.done[r.key]={paid:0,lifetime:0,name:r.name}),out={key:r.key,name:r.name,paid:0,lifetime:0,ok:true,message:''};
        if(r.owed>0){
          try{const p=await this.call('admin_preview',{adminTask:'points',adminUserKey:r.key,adminTwitchLogin:'',adminDelta:String(r.owed),adminReason:LOST_REASON});
            if(!p?.planId)throw new Error(p?.error||'No preview returned.');
            const a=await this.call('admin_apply',{adminPlanId:p.planId,adminConfirm:'APPLY',adminClearConfirm:''});if(a?.ok===false)throw new Error(a.error||'Not applied.');
            rec.paid=r.paid+r.owed;rec.at=this.now();rec.name=r.name;out.paid=r.owed;await this.persist();this.log('paid back '+r.owed+' to '+r.name);
          }catch(e){out.ok=false;out.message=String(e?.message||'failed').slice(0,200);results.push(out);this.log('FAILED '+r.name+' · '+out.message);if(/not connected|Could not run|No answer/i.test(out.message))break;continue;}
        }
        const left=Math.max(0,(rec.paid||0)-(rec.lifetime||0));
        if(this.lifetime&&left>0){try{this.lifetime(r.key,left);rec.lifetime=(rec.lifetime||0)+left;out.lifetime=left;}catch(e){out.message='Lifetime: '+String(e?.message||'failed').slice(0,120);}}
        await this.persist();if(out.paid||out.lifetime||!out.ok)results.push(out);
      }
      this.last={at:this.now(),members:results.filter(x=>x.ok&&x.paid).length,paid:results.reduce((t,x)=>t+x.paid,0),failed:results.filter(x=>!x.ok).length};await this.persist();
      return {ok:true,results,last:this.last};
    }finally{this.busy=false;}
  }
}
