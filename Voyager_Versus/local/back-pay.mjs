// 3.26.1 Back-pay the owner has approved (asked for: "backpay richo's first words for every stream").
// A short list of one-off point payments kept in back-pay.json. Each is paid once through the Points Ledger as soon as
// Streamer.bot is connected, and recorded, so it can never be paid twice:
//   preview (changes nothing) -> mark "started" on disk -> apply -> mark "paid" on disk.
// If the app stops between "started" and "paid", the payment is NOT tried again by itself: it is shown as unconfirmed for
// the owner to check in the Points Ledger. Only additions, 1 to 5,000 points each.
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const BACK_PAY_MAX=5000;
const clean=(v,n)=>String(v??'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n);

export class BackPay{
  constructor({dataDir,call=async()=>{throw new Error('Not connected.');},now=Date.now,log=()=>{},file='back-pay.json'}={}){
    this.dataDir=dataDir;this.file=join(dataDir,file);this.call=call;this.now=now;this.log=log;this.grants=[];this.busy=false;}
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));if(Array.isArray(raw.grants))this.grants=raw.grants.map(g=>this.shape(g)).filter(Boolean);}catch{}return this;}
  shape(g){const key=clean(g?.key,160),amount=Math.round(Number(g?.amount)),id=clean(g?.id,60);
    if(!id||!/^(twitch|youtube|kick):.+/.test(key)||!(amount>=1&&amount<=BACK_PAY_MAX))return null;
    return {id,key,name:clean(g.name,60)||key,amount,reason:clean(g.reason,160),addedAt:Number(g.addedAt)||this.now(),startedAt:Number(g.startedAt)||0,paidAt:Number(g.paidAt)||0,failed:clean(g.failed,200)};}
  async persist(){try{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,JSON.stringify({schema:1,grants:this.grants},null,1));await rename(tmp,this.file);}catch{}}
  state(g){return g.paidAt?'paid':g.startedAt?'unconfirmed':'waiting';}
  view(){const rows=this.grants.map(g=>({...g,state:this.state(g)}));return {grants:rows,waiting:rows.filter(g=>g.state==='waiting').reduce((t,g)=>t+g.amount,0),busy:this.busy};}
  async add(input){const g=this.shape({...input,addedAt:this.now(),startedAt:0,paidAt:0,failed:''});
    if(!g)throw new Error('A back-pay needs an id, a member key (platform:id) and 1 to '+BACK_PAY_MAX+' points.');
    if(!g.reason)throw new Error('Say what the back-pay is for.');
    if(this.grants.some(x=>x.id===g.id))throw new Error('That back-pay is already on the list.');
    this.grants.push(g);await this.persist();this.log('queued '+g.amount+' for '+g.name+' ('+g.reason+')');return g;}
  pending(){return this.grants.filter(g=>!g.paidAt&&!g.startedAt);}
  async pay(){
    if(this.busy)return {paid:0,failed:0};this.busy=true;let paid=0,failed=0;
    try{
      for(const g of this.pending()){
        let plan;
        try{plan=await this.call('admin_preview',{adminTask:'points',adminUserKey:g.key,adminTwitchLogin:'',adminDelta:String(g.amount),adminReason:'Back-pay: '+g.reason});if(!plan?.planId)throw new Error(plan?.error||'No preview returned.');}
        catch(e){g.failed=clean(e?.message||'failed',200);failed++;await this.persist();this.log('not paid yet: '+g.name+' · '+g.failed);if(/not connected|Could not run|No answer/i.test(g.failed))break;continue;}
        g.startedAt=this.now();g.failed='';await this.persist();
        try{const a=await this.call('admin_apply',{adminPlanId:plan.planId,adminConfirm:'APPLY',adminClearConfirm:''});if(a?.ok===false)throw new Error(a.error||'Not applied.');
          g.paidAt=this.now();paid+=g.amount;await this.persist();this.log('paid '+g.amount+' to '+g.name);}
        catch(e){g.failed=clean(e?.message||'failed',200);failed++;await this.persist();this.log('UNCONFIRMED '+g.name+' · '+g.failed+' (not retried: check the Points Ledger)');}
      }
    }finally{this.busy=false;}
    return {paid,failed};
  }
}
