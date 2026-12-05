/* Voyager: one-click correction for the repeated Dreadnought MVP bonus (2.48.2).
   Between 12 November and 4 December 2026 auto-pay paid each Dreadnought MVP bonus again every 10 minutes (fixed in
   2.48.1). This works out, from the Points Ledger's own movement files, how much each member was paid too much, and
   takes exactly that back through the Points Ledger (the same audited route auto-pay uses).

   - Overpaid = every payment under an MVP title, minus the one payment that title should have had.
   - The ledger does not allow a negative balance, so a member who has already spent some of it is taken to 0 and the
     rest is reported as "already spent" (it is not carried as a debt).
   - It can be run again safely: what has been taken back is recorded here AND recognised in the ledger by its reason,
     so nobody is corrected twice.
   - Optional (on by default): lifetime points, which drive rank progression, come down by the full overpaid amount. */
import {createReadStream} from 'node:fs';
import {readdir,readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {join} from 'node:path';

export const REASON='Correction: repeated Dreadnought MVP bonus';
export const SINCE=Date.parse('2026-11-10T00:00:00Z'); // promotions before the fault are never touched
const PAID=/Voyager control \/ Voyager Dreadnought: .*MVP/,FROM='2026-11-10';
export const ledgerFolder=()=>process.env.VOYAGER_POINTS_LEDGER||(process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,'MDA009','VoyagerPoints'):'');

// Reads the ledger's daily movement files. Returns {members:{key:{name,paid,payments,titles,takenBack}},files,through}.
export async function scanLedger(folder){
  if(!folder)throw new Error('The Points Ledger folder was not found on this PC.');
  let names;try{names=(await readdir(folder)).filter(n=>/^ledger-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)&&n.slice(7,17)>=FROM).sort();}catch{throw new Error('The Points Ledger folder could not be read: '+folder);}
  const members={};let through=0;
  for(const name of names){
    const rl=createInterface({input:createReadStream(join(folder,name),{encoding:'utf8'}),crlfDelay:Infinity});
    for await(const raw of rl){
      if(!raw.includes('"movement"')||!(raw.includes('MVP')||raw.includes(REASON)))continue;
      let o;try{o=JSON.parse(raw.charCodeAt(0)===0xFEFF?raw.slice(1):raw);}catch{continue;}
      if(o.kind!=='movement'||!o.key||!Number.isFinite(o.delta))continue;const label=String(o.actionLabel||'');
      const m=members[o.key]||(members[o.key]={name:o.name||o.key,paid:0,payments:0,titles:{},takenBack:0});
      if(label.includes(REASON)){if(o.delta<0)m.takenBack+=-o.delta;}
      else if(PAID.test(label)&&o.delta>0){const t=label.split('Voyager control / ')[1];if(!(t in m.titles))m.titles[t]=o.delta;m.paid+=o.delta;m.payments++;m.name=o.name||m.name;}
      if(o.at>through)through=o.at;
    }
  }
  for(const k of Object.keys(members))if(!members[k].payments&&!members[k].takenBack)delete members[k];
  return {members,files:names.length,through};
}
export function overpaidOf(m){const due=Object.values(m.titles).reduce((a,b)=>a+b,0);return Math.max(0,Math.round(m.paid-due));}

export class MvpCorrection{
  // 3.0.2: the same engine serves other corrections (tier-sub-correction.mjs): file, reason, scan and since can be given.
  constructor({dataDir,folder=ledgerFolder,balances=()=>({}),call=async()=>{throw new Error('Not connected.');},lifetime=null,ranks=null,now=Date.now,log=()=>{},file='mvp-correction.json',reason=REASON,scan=scanLedger,since=SINCE,detail=null}={}){
    this.reason=reason;this.scan=scan;this.since=since;this.detail=detail||(r=>' ('+r.payments+' payments for '+r.wins+' MVP win'+(r.wins===1?'':'s')+')');
    this.ranks=ranks; // 2.48.3: {preview(adjust), settle(keys,{dry})} from cards.mjs, so ranks and the promotions log follow the corrected lifetime points
    this.dataDir=dataDir;this.file=join(dataDir,file);this.folder=folder;this.balances=balances;this.call=call;this.lifetime=lifetime;this.now=now;this.log=log;this.done={};this.busy=false;this.last=null;}
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));if(raw.done&&typeof raw.done==='object')this.done=raw.done;this.last=raw.last||null;}catch{}return this;}
  async persist(){try{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,JSON.stringify({schema:1,done:this.done,last:this.last},null,1));await rename(tmp,this.file);}catch{}}
  // What would be taken back right now. balance = the member's current balance as Voyager last read it.
  async plan(){
    const scan=await this.scan(typeof this.folder==='function'?this.folder():this.folder),bal=this.balances()||{},rows=[];
    for(const [key,m] of Object.entries(scan.members)){
      const overpaid=overpaidOf(m);if(!overpaid)continue;const rec=this.done[key]||{taken:0,lifetime:0};
      const taken=Math.max(m.takenBack,rec.taken||0),owing=Math.max(0,overpaid-taken-(rec.spent||0)),b=bal[key],balance=Number.isFinite(b?.balance)?b.balance:null;
      const take=balance===null?owing:Math.min(owing,Math.max(0,Math.floor(balance)));
      rows.push({events:m.events||null,key,name:b?.name||m.name,payments:m.payments,wins:Object.keys(m.titles).length,overpaid,taken,owing,balance,take,spent:owing-take,after:balance===null?null:balance-take,lifetimeDone:rec.lifetime||0,lifetimeLeft:Math.max(0,overpaid-(rec.lifetime||0))});
    }
    rows.sort((a,b)=>b.overpaid-a.overpaid);
    // ranks: what the lifetime correction still to do would change, and what is left to tidy for corrections already made
    let rankChanges=[],settle={changes:[],removedPromotions:0};
    if(this.ranks){try{const adjust={};for(const r of rows)if(r.lifetimeLeft>0)adjust[r.key]=r.lifetimeLeft;rankChanges=Object.keys(adjust).length?this.ranks.preview(adjust):[];
      const doneKeys=Object.keys(this.done).filter(k=>this.done[k].lifetime>0);settle=doneKeys.length?this.ranks.settle(doneKeys,{dry:true,since:this.since}):settle;}catch{}
      for(const r of rows){const c=rankChanges.find(x=>x.key===r.key);r.rankFrom=c?c.fromName:'';r.rankTo=c?c.toName:'';}}
    return {unsure:Object.entries(scan.members).flatMap(([key,m])=>(m.unsure||[]).map(u=>({key,name:m.name,...u}))),rows,rankChanges,rankOthers:rankChanges.filter(c=>!rows.some(r=>r.key===c.key)),toSettle:settle.changes.length+settle.removedPromotions,through:scan.through,files:scan.files,total:rows.reduce((a,r)=>a+r.overpaid,0),toTake:rows.reduce((a,r)=>a+r.take,0),alreadyTaken:rows.reduce((a,r)=>a+r.taken,0),spent:rows.reduce((a,r)=>a+r.spent,0),lifetimeLeft:rows.reduce((a,r)=>a+r.lifetimeLeft,0),last:this.last,busy:this.busy};
  }
  // Do it. One member at a time; each step is recorded before the next, so a stop half-way never repeats a removal.
  async apply({lifetime=true}={}){
    if(this.busy)throw new Error('The correction is already running.');this.busy=true;const results=[];
    try{
      const plan=await this.plan();
      for(const r of plan.rows){
        const rec=this.done[r.key]||(this.done[r.key]={taken:0,lifetime:0,spent:0,name:r.name});const out={key:r.key,name:r.name,took:0,spent:0,lifetime:0,ok:true,message:''};
        if(r.take>0){
          try{
            const p=await this.call('admin_preview',{adminTask:'points',adminUserKey:r.key,adminTwitchLogin:'',adminDelta:String(-r.take),adminReason:this.reason+this.detail(r)});
            if(!p?.planId)throw new Error(p?.error||'No preview returned.');
            const a=await this.call('admin_apply',{adminPlanId:p.planId,adminConfirm:'APPLY',adminClearConfirm:''});if(a?.ok===false)throw new Error(a.error||'Not applied.');
            rec.taken=r.taken+r.take;rec.at=this.now();out.took=r.take;await this.persist();this.log('took back '+r.take+' from '+r.name);
          }catch(e){out.ok=false;out.message=String(e?.message||'failed').slice(0,200);results.push(out);this.log('FAILED '+r.name+' · '+out.message);if(/not connected|Could not run|No answer/i.test(out.message))break;continue;}
        }
        // What had already been spent cannot be taken (the ledger has no negative balances): note it once, so it is not asked for again.
        if(r.spent>0){rec.spent=(rec.spent||0)+r.spent;out.spent=r.spent;}
        if(lifetime&&this.lifetime&&r.lifetimeLeft>0){try{this.lifetime(r.key,r.lifetimeLeft);rec.lifetime=(rec.lifetime||0)+r.lifetimeLeft;out.lifetime=r.lifetimeLeft;}catch(e){out.message=(out.message?out.message+' ':'')+'Lifetime: '+String(e?.message||'failed').slice(0,120);}}
        await this.persist();results.push(out);
      }
      // 2.48.3: ranks and the promotions log follow the corrected lifetime points (also tidies a correction made before this version)
      let ranks={changes:[],removedPromotions:0};if(this.ranks){try{const keys=Object.keys(this.done).filter(k=>this.done[k].lifetime>0);if(keys.length)ranks=this.ranks.settle(keys,{since:this.since});}catch(e){this.log('ranks: '+(e?.message||'failed'));}}
      // the lifetime correction itself already moved each corrected member's rank: report those moves with whatever settling added
      const moved=lifetime?plan.rankChanges.filter(c=>c.to<c.from&&results.some(x=>x.key===c.key&&x.lifetime>0)):[];ranks={...ranks,changes:[...moved,...ranks.changes.filter(c=>!moved.some(m=>m.key===c.key))]};
      this.lastRanks=ranks;
      this.last={at:this.now(),members:results.filter(x=>x.ok).length,ranksChanged:ranks.changes.length,promotionsRemoved:ranks.removedPromotions,took:results.reduce((a,x)=>a+x.took,0),spent:results.reduce((a,x)=>a+x.spent,0),lifetime:results.reduce((a,x)=>a+x.lifetime,0),failed:results.filter(x=>!x.ok).length};await this.persist();
      return {ok:true,results,ranks:this.lastRanks,last:this.last};
    }finally{this.busy=false;}
  }
}
