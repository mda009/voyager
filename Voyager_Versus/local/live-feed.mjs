/* Voyager live board (2.58.0): what the website shows each viewer about THIS stream, as it happens.
   - every point as the Points Ledger records it, with where it came from (watch time, a mission, the Dreadnought, a game
     MVP bonus, the quiz, a crew surge, first words, subs / bits / gifts…), read by following the ledger's daily file;
   - every giveaway ticket a game hands out (the awards module notes those per member);
   - from those: each member's points and tickets this stream, broken down by source, their place this stream, their
     latest awards, a top-earners board and a feed of notable awards for everyone.
   Only earnings are shown. Spending, membership purchases and the tier accounts never are, and nothing here is money
   or Bits: a cheer shows as the Voyager points it earned. Reads only. */
import {open,readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {readMovements,findStreams,classify,ledgerFolder,onceKey,reversedCredits,REVERSAL_MS,tierPart,fastTrackSign} from './points-audit.mjs';

const SUPPORT_SOURCE={sub:'Subscription',resub:'Subscription',gift:'Gifted subs',bits:'Bits'},TIER_PRICES=[3000,1200],MIN=60000,HOUR=60*MIN,GAP=30*MIN,BUCKET=/^mdavoyager(silver|gold|platinum)$/i;
const clean=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const GAME_LABEL={dreadnought:'The Dreadnought',battleship:'Battleship',bounty:'Bounty Hunt',race:'Slipstream Race',prospect:'Prospect Run',quiz:'Bridge Quiz',raffle:'Raffle'};

// A short, viewer-friendly name for where points came from, from the ledger's label.
export function sourceOf(label,delta=0){
  const c=classify(label),l=String(label||'');
  if(c.group==='watch')return 'Watch time';
  if(c.group==='first')return 'First words';
  if(c.group==='membership')return '';
  if(c.group==='events'){if(/cheer|bits/i.test(l))return 'Bits';if(/gift/i.test(l))return 'Gifted subs';if(/sub/i.test(l))return 'Subscription';if(/raid/i.test(l))return 'Raid';if(/follow/i.test(l))return 'Follow';if(/streak/i.test(l))return 'Stream streak';return 'Stream event';}
  if(c.group==='voyager'){const t=c.title;
    if(/ MVP · /.test(t))return 'Dreadnought MVP';if(/^Voyager Dreadnought:/.test(t))return 'Dreadnought victory';
    const g=/^(.*) MVP \(Game MVP\)$/.exec(t);if(g)return clean(g[1],24)+' MVP';
    const m=/^Mission: (.*?) \(week of/.exec(t);if(m)return 'Mission: '+clean(m[1],32);
    if(/^Daily muster/i.test(t))return 'Daily muster';if(/^Crew surge/i.test(t))return 'Crew surge';if(/^Community goal: /.test(t))return 'Goal: '+clean(t.slice(16).replace(/ \(.*$/,''),30);
    if(/quiz/i.test(t))return 'Bridge Quiz';if(/versus/i.test(t))return 'Voyager Versus';if(/^Points x/.test(t))return 'Goal bonus';if(/^Correction/i.test(t))return '';
    return clean(t.replace(/ \([^)]*\)$/,''),36)||'Voyager reward';}
  if(c.group==='unclassified')return delta===1?'Watch time':'Stream activity';   // 3.0.7: an unlabelled single point is a watch-time tick
  return clean(l.replace(/^[^/]*\/\s*/,''),30)||'Other';
}

export class LiveFeed{
  constructor({folder=ledgerFolder,tickets=()=>[],support=()=>[],now=Date.now,log=()=>{}}={}){this.support=support;this.usedSupport=new Set();
    this.folder=folder;this.tickets=tickets;this.now=now;this.log=log;this.onBig=null;
    this.start=0;this.lastWatch=0;this.members=new Map();this.recent=[];this.file='';this.offset=0;this.tail='';this.ready=false;this.busy=false;this.error='';this.rev=0;this.seenTickets=new Set();this.once=new Set();
  }
  dir(){return typeof this.folder==='function'?this.folder():this.folder;}
  // 3.5.2: an earning that is not in the ledger (tier-credit.mjs: the tier price of a sub by a member whose fast track was skipped). Once per id per stream.
  extra(id,key,name,amount,source,at){if(!this.start||at<this.start||!id)return false;if(!this.extraSeen)this.extraSeen=new Set();if(this.extraSeen.has(id))return false;this.extraSeen.add(id);this.add(key,name,'p',amount,source,at);this.rev++;return true;}
  reset(start){this.extraSeen=new Set();this.start=start;this.members=new Map();this.recent=[];this.seenTickets=new Set();this.once=new Set();this.usedSupport=new Set();this.rev++;}
  // True the first time a once-only reward is seen this stream; a repeat of the same win is not counted again.
  first(key,label){const k=onceKey(key,label);if(!k)return true;if(this.once.has(k))return false;this.once.add(k);return true;}
  member(key,name){let m=this.members.get(key);if(!m){m={key,name:clean(name,40)||key,platform:String(key).split(':')[0],points:0,tickets:0,by:new Map(),ev:[]};this.members.set(key,m);}if(name)m.name=clean(name,40)||m.name;return m;}
  // 3.0.1: an unlabelled credit that is taken straight back (a membership renewal passing through the member's balance)
  // was never earned. When the matching debit arrives, take the credit back off the board.
  undo(key,amount,at){const m=this.members.get(key),src='Stream activity',k='p|'+src;if(!m||!((m.by.get(k)||0)>=amount))return false;
    const i=(m.unl||[]).findLastIndex(c=>c.amount===amount&&at-c.at<=REVERSAL_MS&&at>=c.at);if(i<0)return false;const c=m.unl[i];m.unl.splice(i,1);
    m.points-=amount;const left=m.by.get(k)-amount;if(left>0)m.by.set(k,left);else m.by.delete(k);
    const e=m.ev.findLastIndex(x=>x[1]==='p'&&x[3]===src&&x[2]>=amount&&Math.abs(x[0]-c.at)<=90000);if(e>=0){m.ev[e][2]-=amount;if(!(m.ev[e][2]>0))m.ev.splice(e,1);}
    const r=this.recent.findLastIndex(x=>x[1]===m.name&&x[3]==='p'&&x[5]===src&&x[4]===amount&&x[0]===c.at);if(r>=0)this.recent.splice(r,1);
    this.rev++;return true;}
  // 3.0.2: points taken back by a correction come off that source for the stream.
  less(key,source,amount){const m=this.members.get(key),k='p|'+source,have=m?.by.get(k)||0;if(!have)return;const d=Math.min(have,amount);m.points-=d;if(have-d>0)m.by.set(k,have-d);else m.by.delete(k);this.rev++;}
  // One earning. kind: 'p' points or 't' tickets.
  add(key,name,kind,amount,source,at){
    if(!key||!(amount>0)||!source||BUCKET.test(name||''))return;const m=this.member(key,name),k=kind+'|'+source;
    if(kind==='p')m.points+=amount;else m.tickets+=amount;m.by.set(k,(m.by.get(k)||0)+amount);
    const last=m.ev[m.ev.length-1];if(last&&last[1]===kind&&last[3]===source&&at-last[0]<90000){last[2]+=amount;last[0]=at;}else{m.ev.push([at,kind,amount,source]);if(m.ev.length>14)m.ev.shift();}
    if(kind==='p'&&source==='Stream activity'){(m.unl||(m.unl=[])).push({at,amount});if(m.unl.length>8)m.unl.shift();}
    if(source!=='Watch time'){this.recent.push([at,m.name,m.platform,kind,amount,source]);if(this.recent.length>60)this.recent.shift();}
    this.rev++;
  }
  movement(o){
    const at=Number(o.happenedAt)||Number(o.at)||0,label=String(o.actionLabel||''),name=String(o.name||o.user?.name||'');if(!o.key||!Number.isFinite(o.delta)||!at)return;
    if(classify(label).group==='watch'){if(this.lastWatch&&at-this.lastWatch>GAP)this.reset(at-5*MIN);if(!this.start)this.reset(at-5*MIN);this.lastWatch=Math.max(this.lastWatch,at);}
    if(!this.start||at<this.start)return;if(o.delta>=1200&&this.onBig){try{this.onBig(at);}catch{}}this.apply(o.key,name,o.delta,label,at,String(o.reason||''));
  }
  // 3.0.6: what a member GENERATED this stream, which is not always what stayed in their balance. A Tier 2 / Tier 3 sub
  // counts at its full value (the tier price plus the monthly part) even though the tier price goes on to the tier
  // account. It is counted once: either in StreamUP's sub credit (when that carries the tier price) or as the fast
  // track's pass-through (when StreamUP pays only the normal reward), never both. Corrections never reduce it.
  // An unlabelled credit with no alert to go by (after a restart): 250 + 5 per month is a sub, unless it is a round
  // number that could be a cheer.
  apply(key,name,delta,label,at,reason=''){
    // 3.5.3: the labelled fast-track credit, or the fast-track purchase on its own, is the tier price too (tierPass counts one per fast track).
    const ft=fastTrackSign(label,reason,delta);if(ft){if(delta<0)this.undo(key,-delta,at);this.tierPass(key,name,ft,at);return;}
    if(delta<0){if(!label.includes('Correction:')&&this.undo(key,-delta,at)&&TIER_PRICES.includes(-delta))this.tierPass(key,name,-delta,at);return;}
    if(!(delta>0))return;let src=sourceOf(label,delta);if(!src||!this.first(key,label))return;if(src==='Stream activity')src=this.named(name,at)||(delta>250&&delta<=850&&(delta-250)%5===0&&delta%50!==0?'Subscription':src);const tp=tierPart(label,delta);let amount=delta;
    if(tp){const m=this.member(key,name);if(m.pass&&m.pass.price===tp&&Math.abs(at-m.pass.at)<=HOUR){amount=delta-tp;m.pass=null;}else m.sub={at,price:tp};}
    this.add(key,name,'p',amount,src,at);
  }
  // 3.0.7: the ledger sometimes records a sub, gift or cheer payment with no label. Voyager's own support alerts know
  // what happened, so an unlabelled credit beside one (same name, within five minutes) is named after it.
  named(name,at){const n=String(name||'').toLowerCase();if(!n)return '';
    for(const e of this.support()||[]){const src=SUPPORT_SOURCE[e?.sub];if(!src||e.test||this.usedSupport.has(e.id)||String(e.name||'').toLowerCase()!==n||Math.abs((Number(e.at)||0)-at)>5*MIN)continue;this.usedSupport.add(e.id);return src;}
    return '';}
  // The alert can arrive after the payment: move a recent "Stream activity" credit to its real name when it does.
  relabel(){const from='Stream activity';
    for(const e of this.support()||[]){const src=SUPPORT_SOURCE[e?.sub];if(!src||e.test||this.usedSupport.has(e.id))continue;const n=String(e.name||'').toLowerCase(),m=[...this.members.values()].find(x=>x.name.toLowerCase()===n);if(!m)continue;
      const i=(m.unl||[]).findIndex(c=>c.amount>1&&Math.abs(c.at-(Number(e.at)||0))<=5*MIN);if(i<0)continue;const c=m.unl[i],have=m.by.get('p|'+from)||0;if(have<c.amount)continue;m.unl.splice(i,1);this.usedSupport.add(e.id);
      if(have-c.amount>0)m.by.set('p|'+from,have-c.amount);else m.by.delete('p|'+from);m.by.set('p|'+src,(m.by.get('p|'+src)||0)+c.amount);
      for(const x of m.ev)if(x[1]==='p'&&x[3]===from&&x[2]===c.amount&&x[0]===c.at)x[3]=src;for(const x of this.recent)if(x[1]===m.name&&x[3]==='p'&&x[5]===from&&x[4]===c.amount&&x[0]===c.at)x[5]=src;this.rev++;}}
  tierPass(key,name,price,at){const m=this.member(key,name);if(m.lastPass&&m.lastPass.price===price&&Math.abs(at-m.lastPass.at)<=5*MIN)return;m.lastPass={at,price};if(m.sub&&m.sub.price===price&&Math.abs(at-m.sub.at)<=HOUR){m.sub=null;return;}this.add(key,name,'p',price,'Subscription',at);m.pass={at,price};}
  // First reading: the current stream from the ledger. After that: only what has been appended to the newest file.
  async prime(){
    const dir=this.dir();if(!dir)throw new Error('The Points Ledger folder was not found on this PC.');const now=this.now();
    const names=(await readdir(dir)).filter(n=>/^ledger-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort(),file=names[names.length-1]||'';const size=file?(await stat(join(dir,file))).size:0;
    const moves=await readMovements(dir,now-36*HOUR),st=findStreams(moves).pop();this.members=new Map();this.recent=[];this.once=new Set();this.start=0;this.lastWatch=0;
    if(st){this.start=st.start-5*MIN;for(const m of moves){if(m.at<this.start)continue;if(classify(m.label).group==='watch')this.lastWatch=Math.max(this.lastWatch,m.at);this.apply(m.key,m.name,m.delta,String(m.label||''),m.at,m.reason||'');}}
    this.file=file;this.offset=size;this.tail='';this.ready=true;this.rev++;
  }
  async follow(){
    const dir=this.dir(),names=(await readdir(dir)).filter(n=>/^ledger-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort(),newest=names[names.length-1]||'';if(!newest)return 0;
    const files=newest!==this.file?[[this.file,this.offset],[newest,0]]:[[this.file,this.offset]];let n=0;
    for(const [name,from] of files){if(!name)continue;let fh;try{fh=await open(join(dir,name),'r');const size=(await fh.stat()).size;if(size<from){if(name===newest){this.file=name;this.offset=size;}continue;}
        if(size>from){const len=Math.min(size-from,8*1024*1024),buf=Buffer.alloc(len);await fh.read(buf,0,len,from);const text=this.tail+buf.toString('utf8'),lines=text.split('\n');this.tail=lines.pop()||'';
          for(const raw of lines){if(!raw.includes('"movement"'))continue;let o;try{o=JSON.parse(raw.charCodeAt(0)===0xFEFF?raw.slice(1):raw);}catch{continue;}if(o.kind==='movement'){this.movement(o);n++;}}
          if(name===newest){this.file=name;this.offset=from+len;}}
        else if(name===newest){this.file=name;this.offset=size;}
      }catch{}finally{try{await fh?.close();}catch{}}
      if(name!==newest)this.tail='';}
    return n;
  }
  // Game tickets are counted once the giveaway has actually taken them (not while waiting, never if refused).
  noteTickets(){for(const g of this.tickets()||[]){if(!g?.id||this.seenTickets.has(g.id)||g.at<this.start||g.refused||g.pending)continue;this.seenTickets.add(g.id);for(const r of g.rows||[])this.add(r.key||('name:'+String(r.name).toLowerCase()),r.name,'t',Number(r.tickets)||0,GAME_LABEL[g.game]||'Game',g.at);}}
  // Called every few seconds by the host.
  async tick(){if(this.busy)return;this.busy=true;try{if(!this.ready)await this.prime();else await this.follow();if(this.start){this.noteTickets();this.relabel();}this.error='';}catch(e){this.error=clean(e?.message,160);}finally{this.busy=false;}}
  // What is published. Rows are positional to keep the file small.
  build(){
    const now=this.now(),rows=[...this.members.values()].filter(m=>m.points>0||m.tickets>0).sort((a,b)=>b.points-a.points||b.tickets-a.tickets||a.name.localeCompare(b.name));
    const members={};rows.slice(0,1500).forEach((m,i)=>{const k=m.name.toLowerCase();if(members[k])return;
      members[k]=[i+1,Math.round(m.points),Math.round(m.tickets),[...m.by.entries()].map(([s,v])=>[s.slice(2),Math.round(v),s[0]]).sort((a,b)=>(a[2]===b[2]?b[1]-a[1]:a[2]==='p'?-1:1)).slice(0,10),m.ev.slice(-12).reverse().map(e=>[e[0],e[1],Math.round(e[2]),e[3]]),m.platform];});
    return {schema:1,generatedAt:now,stream:{start:this.start?this.start+5*MIN:0,live:!!this.lastWatch&&now-this.lastWatch<GAP},
      total:{points:Math.round(rows.reduce((a,m)=>a+m.points,0)),tickets:Math.round(rows.reduce((a,m)=>a+m.tickets,0)),members:rows.length},
      top:rows.slice(0,25).map(m=>[m.name,m.platform,Math.round(m.points),Math.round(m.tickets)]),recent:this.recent.slice(-40).reverse().map(e=>[e[0],e[1],e[2],e[3],Math.round(e[4]),e[5]]),members};
  }
  view(){return {ready:this.ready,error:this.error,start:this.start,lastWatch:this.lastWatch,members:this.members.size,rev:this.rev,file:this.file};}
}
