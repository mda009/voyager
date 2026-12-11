/* Voyager tier credit (3.5.2, asked for). A Tier 2 / Tier 3 sub generates 1,200 / 3,000 points that buy the Silver / Gold
   tier: Streamer.bot's fast track credits them and moves them to the tier account, and the live board counts them once
   for the member. A member who is already in a HIGHER tier (Platinum; Gold on a Tier 2 sub) skips the fast track so
   the sub does not demote them, which meant their sub generated nothing: no points on the board for their name and
   nothing in the tier account. This module fills that gap from the host:

     sub alert with a tier  →  wait two minutes  →  did the fast track move the tier price for this member?
       yes → nothing to do (already counted and deposited)
       no  → count the tier price for the member on this stream's board, and add it to the tier account through the
             Points Ledger's own bucket adjustment (preview, then apply). The member's balance is never touched.

   Each alert is acted on once and the record is kept on disk, so a restart neither loses the board credit nor repeats
   the deposit. A second alert for the same member and tier within six hours (a replayed alert) is ignored.

   3.5.5 (owner's decision reversed the same evening): the tier account is NOT topped up. The board credit stays; the
   deposit is off unless switched on again, and a deposit that was already made is taken back out of the tier
   account once (bucket adjustment "deduct"), also through the Points Ledger. */
import {readFile,writeFile,mkdir,rename,readdir} from 'node:fs/promises';
import {join} from 'node:path';

export const TIER_CREDIT={3000:{bucket:'gold',label:'Tier 3',account:'Gold'},1200:{bucket:'silver',label:'Tier 2',account:'Silver'}};
const WAIT_MS=2*60000,WINDOW_MS=5*60000,REPEAT_MS=6*3600000,RETRY_MS=5*60000,GIVE_UP_MS=24*3600000,KEEP_MS=45*86400000;
const clean=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
// Twitch sends "tier 3" / "tier 2" / "tier 1" / "prime"; some set-ups pass 3000 / 2000 / 1000.
export function tierPrice(tier){const t=String(tier||'').toLowerCase().replace(/\s+/g,'');if(/^(tier)?3(000)?$/.test(t))return 3000;if(/^(tier)?2(000)?$/.test(t))return 1200;return 0;}
// Did the fast track move this price for this member around this time? (a credit or a debit of exactly the price)
export async function fastTrackRan(folder,key,price,at){
  if(!folder)throw new Error('The Points Ledger folder was not found on this PC.');
  const days=new Set([at-WINDOW_MS,at+WINDOW_MS].flatMap(t=>[new Date(t).toISOString().slice(0,10),new Date(t+11*3600000).toISOString().slice(0,10),new Date(t-12*3600000).toISOString().slice(0,10)]));
  let names;try{names=(await readdir(folder)).filter(n=>/^ledger-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)&&days.has(n.slice(7,17)));}catch{throw new Error('The Points Ledger folder could not be read.');}
  const needle='"'+key+'"';
  for(const n of names){let text;try{text=await readFile(join(folder,n),'utf8');}catch{continue;}
    for(const line of text.split('\n')){if(!line.includes(needle)||!line.includes('"movement"'))continue;let o;try{o=JSON.parse(line);}catch{continue;}
      if(o.kind!=='movement'||o.user?.key!==key&&o.key!==key)continue;const t=Number(o.happenedAt||o.at)||0;if(Math.abs(t-at)<=WINDOW_MS&&Math.abs(Number(o.delta))===price)return true;}}
  return false;
}

export class TierCredit{
  // events() → support alerts [{id,at,sub,name,tier,platform,userId,test}]; call(op,args) → Points Ledger; board(rec) adds to the live board.
  constructor({dataDir,events=()=>[],folder=()=>'',call=null,connected=()=>false,board=()=>{},now=Date.now,log=()=>{}}={}){
    this.dataDir=dataDir;this.file=join(dataDir,'tier-credit.json');this.events=events;this.folder=folder;this.call=call;this.connected=connected;this.board=board;this.now=now;this.log=log;
    this.items=[];this.seen=new Set();this.saving=Promise.resolve();this.busy=false;this.enabled=true;this.deposit=false;
  }
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));if(Array.isArray(raw.items))this.items=raw.items.filter(x=>x&&x.key&&TIER_CREDIT[x.price]).slice(-500);if(raw.enabled===false)this.enabled=false;this.deposit=raw.off3550===true&&raw.deposit===true;}catch{}return this;} // a deposit setting saved before 3.5.5 is not carried over
  persist(){const data=JSON.stringify({schema:1,off3550:true,enabled:this.enabled,deposit:this.deposit,items:this.items.filter(x=>this.now()-x.at<KEEP_MS).slice(-500)});this.saving=this.saving.then(async()=>{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,data);await rename(tmp,this.file);}).catch(()=>{});return this.saving;}
  configure(r={}){if(typeof r.enabled==='boolean')this.enabled=r.enabled;if(typeof r.deposit==='boolean')this.deposit=r.deposit;void this.persist();return this.view();}
  // A sub that needs looking at. Returns the record, or null when it is not a Tier 2 / Tier 3 sub or was already noted.
  note({id='',key='',name='',price=0,at=this.now(),manual=false}={}){
    if(!TIER_CREDIT[price]||!/^twitch:\d{1,25}$/.test(key))return null;
    if(this.items.some(x=>x.key===key&&x.price===price&&Math.abs(x.at-at)<REPEAT_MS&&x.state!=='fasttrack'))return null;
    const rec={id:clean(id,60)||('m'+at.toString(36)),key,name:clean(name,40)||key,price,at,state:'waiting',deposited:0,tries:0,nextAt:0,manual:!!manual,note:''};
    this.items.push(rec);void this.persist();this.log(rec.name+': '+TIER_CREDIT[price].label+' sub noted');return rec;
  }
  // Records whose tier price counts for the member on a stream that began at `start`.
  credits(start=0){return this.items.filter(x=>(x.state==='credit')&&x.at>=start);}
  async tick(){
    if(this.busy||!this.enabled)return;this.busy=true;
    try{const now=this.now();
      for(const e of this.events()||[]){const id='a'+e.id+'-'+e.at;if(this.seen.has(id))continue;this.seen.add(id);if(e.test||e.platform!=='twitch'||(e.sub!=='sub'&&e.sub!=='resub'))continue;
        const price=tierPrice(e.tier);if(price&&now-e.at<GIVE_UP_MS)this.note({id,key:'twitch:'+e.userId,name:e.name,price,at:e.at});}
      if(this.seen.size>2000)this.seen=new Set([...this.seen].slice(-1000));
      for(const r of this.items){
        if(r.state==='waiting'&&now-r.at>=WAIT_MS){
          try{if(await fastTrackRan(this.folder(),r.key,r.price,r.at)){r.state='fasttrack';r.note='The fast track moved the tier price.';}else{r.state='credit';r.note='No fast track (already in a higher tier): counted for the member.';try{this.board(r);}catch{}this.log(r.name+': '+r.price+' counted on the board; no fast track ran');}}
          catch(e){r.note=e?.message||'Could not read the ledger.';if(now-r.at>GIVE_UP_MS)r.state='failed';}
          void this.persist();}
        if(r.state==='credit'&&this.deposit&&!r.deposited&&this.call&&this.connected()&&now>=r.nextAt&&now-r.at<GIVE_UP_MS){
          r.tries++;r.nextAt=now+RETRY_MS;const t=TIER_CREDIT[r.price];
          try{const p=await this.call('admin_preview',{adminTask:'bucket',adminBucket:t.bucket,adminBucketMode:'add',adminBucketAmount:String(r.price),adminReason:t.label+' sub by '+r.name+' (already in a higher tier): tier price to the '+t.account+' account'});
            if(!p?.planId)throw new Error(p?.error||'No preview returned.');
            const a=await this.call('admin_apply',{adminPlanId:p.planId,adminConfirm:'APPLY',adminClearConfirm:''});if(a?.ok===false)throw new Error(a.error||'Not applied.');
            r.deposited=now;r.note='Counted for the member; '+r.price+' added to the '+t.account+' account.';this.log(r.name+': '+r.price+' added to the '+t.account+' account');}
          catch(e){r.note='Counted for the member. Tier account: '+(e?.message||'failed')+' (tried '+r.tries+'×).';}
          void this.persist();}
        // 3.5.5: with the deposit off, one that was already made is taken back out of the tier account, once.
        if(!this.deposit&&r.deposited&&!r.reversed&&this.call&&this.connected()&&now>=(r.undoAt||0)&&now-r.at<KEEP_MS){
          r.undoAt=now+RETRY_MS;const t=TIER_CREDIT[r.price];
          try{const p=await this.call('admin_preview',{adminTask:'bucket',adminBucket:t.bucket,adminBucketMode:'deduct',adminBucketAmount:String(r.price),adminReason:'Reversal: '+t.label+' sub by '+r.name+' is not added to the '+t.account+' account (decision reversed)'});
            if(!p?.planId)throw new Error(p?.error||'No preview returned.');
            const a=await this.call('admin_apply',{adminPlanId:p.planId,adminConfirm:'APPLY',adminClearConfirm:''});if(a?.ok===false)throw new Error(a.error||'Not applied.');
            r.reversed=now;r.note='Counted for the member. The '+r.price+' added to the '+t.account+' account was taken back out.';this.log(r.name+': '+r.price+' taken back out of the '+t.account+' account');}
          catch(e){r.note='Counted for the member. Taking '+r.price+' back out of the '+t.account+' account: '+(e?.message||'failed')+'.';}
          void this.persist();}
      }
    }finally{this.busy=false;}
  }
  view(){return {enabled:this.enabled,deposit:this.deposit,items:this.items.slice(-40).reverse().map(x=>({id:x.id,name:x.name,price:x.price,tier:TIER_CREDIT[x.price].label,account:TIER_CREDIT[x.price].account,at:x.at,state:x.state,deposited:x.deposited,reversed:x.reversed||0,manual:x.manual,note:x.note}))};}
}
