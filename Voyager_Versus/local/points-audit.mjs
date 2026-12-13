/* Voyager: end-of-stream points check (2.49.0).
   After each stream this reads the Points Ledger's own movement files for the stream, and sense-checks what every member
   was given against what the stream could have produced: how long it ran, how many games were played, and what Voyager
   itself says it owed. It only reads and reports. Nothing is taken back or paid from here.

   A stream = a run of watch-time points in the ledger (they are only handed out while live). It has ended when no
   watch-time point has been handed out for `quietMinutes`.

   Checks (fault = points that should not have been paid; review = worth a look):
   - repeat   a Voyager reward paid to the same member more often than it can happen in one stream
   - amount   a Voyager reward paid at a different size from the one Voyager has on file
   - games    more game MVP bonuses paid than games were played
   - watch    more watch-time points than the stream was long
   - first    a "first words" bonus more than once in the stream (review: it is handed out outside Voyager)
   - large    one unexplained movement at or above `large` points (review)
   - total    a member earned more than `maxEarned` in the stream, supporter events and purchases aside (review) */
import {createReadStream} from 'node:fs';
import {readdir,readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {join} from 'node:path';

export const AUDIT_DEFAULTS={enabled:true,quietMinutes:30,large:500,maxEarned:1000};
const MIN=60000,GAP=30*MIN,SHORT=20*MIN;
const int=(v,lo,hi,d)=>{const n=Math.round(Number(v));return Number.isFinite(n)&&n>=lo&&n<=hi?n:d;};
export function normalizeAuditSettings(r={},base=AUDIT_DEFAULTS){return {enabled:r.enabled===undefined?base.enabled:!!r.enabled,quietMinutes:int(r.quietMinutes,15,240,base.quietMinutes),large:int(r.large,50,1000000,base.large),maxEarned:int(r.maxEarned,100,10000000,base.maxEarned)};}
export const ledgerFolder=()=>process.env.VOYAGER_POINTS_LEDGER||(process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,'MDA009','VoyagerPoints'):'');

const GAMES=[['battleship','Battleship'],['bounty','Bounty Hunt'],['race','Slipstream Race'],['prospect','Prospect Run'],['dreadnought','Dreadnought'],['quiz','Bridge Quiz'],['versus','Versus']];
export const GAME_NAMES=Object.fromEntries(GAMES);
// Which group a ledger movement belongs to, from its label.
export function classify(label){
  const l=String(label||'');
  if(/^Watchtime/i.test(l)){const m=/(\d+)\s*points?\s*per\s*(\d+)\s*minutes?/i.exec(l);return {group:'watch',points:m?Number(m[1]):1,minutes:m?Number(m[2]):10};}
  if(l.startsWith('Voyager control / ')){const title=l.slice(18).trim();const g=GAMES.find(([,n])=>title.includes(n));return {group:'voyager',title,game:g?g[0]:''};}
  if(/first\s*words?/i.test(l))return {group:'first'};
  if(/membership|fast track|> (silver|gold|platinum)|logic$/i.test(l))return {group:'membership'};
  if(/^StreamUP \/ |streak/i.test(l))return {group:'events'};
  if(!l||/unclassified/i.test(l))return {group:'unclassified'};
  return {group:'other'};
}
// A reward that can only be earned once: a Dreadnought MVP title carries that fight's damage, so the same title paid
// to the same member again is a repeat of one win (the fault corrected on 4 December 2026), not a new award.
// Returns a key to remember, or '' when the reward may repeat.
export function onceKey(key,label){const c=classify(label);return c.group==='voyager'&&/ MVP · /.test(c.title||'')?key+'|'+c.title:'';}
// Unlabelled credits that were taken straight back (3.0.1). A membership renewal shows in the ledger as an unlabelled
// credit to the member followed within moments by an equal unlabelled debit (the points move on to the tier account).
// The member never kept those points, so "points earned" must not count them. Returns the Set of credit movements
// to leave out. `movements` are in ledger order: {key,delta,label,at}.
export const REVERSAL_MS=60000;
// 3.5.3: the fast track does not always show as an unlabelled credit reversed by a debit. Two more shapes seen on 11 Dec:
// the credit labelled "GOLD FAST TRACK" (reason fast_track_credit), and no credit captured at all, only the tier
// purchase with reason fast_track_purchase. Either one means a Tier 2 / Tier 3 sub generated the tier price.
export function fastTrackSign(label,reason,delta){const d=Math.abs(Number(delta));if(d!==3000&&d!==1200)return 0;
  if(delta>0&&(/FAST TRACK/i.test(label||'')||reason==='fast_track_credit'))return d;if(delta<0&&reason==='fast_track_purchase')return d;return 0;}
export function reversedCredits(movements){const out=new Set(),open=new Map();
  for(const m of movements){if(!m.delta||(m.delta>0&&m.label))continue;const list=open.get(m.key)||[];   // 3.0.4: the debit may carry a label ("Gold Membership Purchase")
    if(m.delta>0){list.push(m);open.set(m.key,list);}
    else{const i=list.findLastIndex(c=>c.delta===-m.delta&&m.at-c.at<=REVERSAL_MS&&m.at>=c.at);if(i>=0){out.add(list[i]);list.splice(i,1);}}}
  return out;}
// The part of a sub credit that is the tier price (3.0.5). A Tier 3 sub's 3,000 (Tier 2: 1,200) exists only to buy the
// Gold / Silver tier and is never the member's to keep, so "points earned" boards count only what is above it (the
// 5 per month). Applies to StreamUP's labelled sub and resub credits and to unlabelled credits of the same shape.
export function tierPart(label,delta){const l=String(label||'');if(!(delta>0)||(l&&!/Twitch(Re)?Sub$/i.test(l)))return 0;
  if(!l&&delta%5!==0)return 0;if(l?delta>=3000&&delta<=3600:delta>3000&&delta<=3400)return 3000;if(l?delta>=1200&&delta<=1800:delta>1200&&delta<=1500)return 1200;return 0;}
export const GROUP_NAMES={watch:'Watch time',voyager:'Voyager rewards',first:'First words',events:'Subs, bits, raids and other stream events',membership:'Membership',unclassified:'Unexplained',other:'Other'};

// Reads the movement entries of the ledger files that can hold anything from `from` on (a day early, for time zones).
export async function readMovements(folder,from){
  if(!folder)throw new Error('The Points Ledger folder was not found on this PC.');
  const day=new Date(from-36*3600000).toISOString().slice(0,10);let names;
  try{names=(await readdir(folder)).filter(n=>/^ledger-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)&&n.slice(7,17)>=day).sort();}catch{throw new Error('The Points Ledger folder could not be read: '+folder);}
  const out=[];
  for(const name of names){
    const rl=createInterface({input:createReadStream(join(folder,name),{encoding:'utf8'}),crlfDelay:Infinity});
    for await(const raw of rl){
      if(!raw.includes('"movement"'))continue;let o;try{o=JSON.parse(raw.charCodeAt(0)===0xFEFF?raw.slice(1):raw);}catch{continue;}
      if(o.kind!=='movement'||!o.key||!Number.isFinite(o.delta)||!o.delta)continue;const at=Number(o.happenedAt)||Number(o.at)||0;if(at<from)continue;
      out.push({key:o.key,name:String(o.name||o.user?.name||o.key).slice(0,60),delta:o.delta,label:String(o.actionLabel||''),reason:String(o.reason||''),at});
    }
  }
  return out.sort((a,b)=>a.at-b.at);
}
// Streams found in the movements: runs of watch-time points with no gap over 30 minutes, at least 20 minutes long.
export function findStreams(movements){
  const out=[];let cur=null;
  for(const m of movements){if(classify(m.label).group!=='watch')continue;if(cur&&m.at-cur.end<=GAP)cur.end=m.at;else{if(cur)out.push(cur);cur={start:m.at,end:m.at};}}
  if(cur)out.push(cur);return out.filter(s=>s.end-s.start>=SHORT);
}

// The check itself. movements: everything from the stream's start to now. games: [{game,at,mvpPoints}] played in that time.
// expected: [{key,reason,reward}] = what Voyager has on file as owed or paid. Pure: no clock, no files.
export function audit({start,end,movements=[],games=[],expected=[],skip=()=>false,settings=AUDIT_DEFAULTS}={}){
  const s=normalizeAuditSettings(settings),minutes=Math.max(1,Math.round((end-start)/MIN)),members=new Map(),flags=[],groups={},played={};
  for(const g of games)played[g.game]=(played[g.game]||0)+1;
  const owed=new Map(),rowsOwed=new Map();for(const e of expected){const k=e.key+'|'+e.reason;owed.set(k,Number(e.reward)||0);rowsOwed.set(k,(rowsOwed.get(k)||0)+1);} // rowsOwed: how many separate rewards Voyager has on file under that exact title
  const who=m=>{let x=members.get(m.key);if(!x){x={key:m.key,name:m.name,earned:0,spent:0,groups:{},labels:new Map(),watch:0,watchRate:null,counted:0};members.set(m.key,x);}x.name=m.name||x.name;return x;};
  for(const m of movements){
    if(m.at<start||skip(m))continue;const c=classify(m.label),x=who(m);
    if(m.delta<0){x.spent+=-m.delta;continue;}
    x.earned+=m.delta;x.groups[c.group]=(x.groups[c.group]||0)+m.delta;groups[c.group]=(groups[c.group]||0)+m.delta;
    if(!['events','membership'].includes(c.group))x.counted+=m.delta;
    if(c.group==='watch'){x.watch+=m.delta;x.watchRate=c;}
    if(c.group==='voyager'||c.group==='first'){const k=c.group+'|'+m.label,l=x.labels.get(k)||{c,label:m.label,deltas:[]};l.deltas.push(m.delta);x.labels.set(k,l);}
    if((c.group==='unclassified'||c.group==='other')&&m.delta>=s.large)flags.push({level:'review',kind:'large',key:m.key,name:x.name,points:m.delta,excess:0,text:'One '+(c.group==='other'?'"'+m.label.slice(0,60)+'"':'unexplained')+' movement of '+m.delta.toLocaleString('en-US')+' points.'});
  }
  const gameMvp={};
  for(const x of members.values()){
    // watch time: the stream's length decides the most anyone can have (one extra payment allowed for timing)
    if(x.watchRate){const cap=(Math.ceil(minutes/x.watchRate.minutes)+1)*x.watchRate.points;if(x.watch>cap)flags.push({level:'fault',kind:'watch',key:x.key,name:x.name,points:x.watch,excess:x.watch-cap,text:'Watch time: '+x.watch+' points in a '+minutes+'-minute stream (at most '+cap+').'});}
    for(const l of x.labels.values()){
      const total=l.deltas.reduce((a,b)=>a+b,0);
      if(l.c.group==='first'){if(l.deltas.length>1)flags.push({level:'review',kind:'first',key:x.key,name:x.name,points:total,excess:0,text:'"'+l.label+'" paid '+l.deltas.length+' times in one stream.'});continue;}
      // A Voyager reward happens once per stream, except a game's own rewards: once per game of that kind played.
      const title=l.c.title,allowed=Math.max(rowsOwed.get(x.key+'|'+title)||0,/ MVP · /.test(title)?1:Math.max(1,l.c.game?played[l.c.game]||0:1)); // a Dreadnought MVP title carries that fight's damage: once only
      if(l.deltas.length>allowed){const keep=l.deltas.slice(0,allowed).reduce((a,b)=>a+b,0);flags.push({level:'fault',kind:'repeat',key:x.key,name:x.name,points:total,excess:total-keep,text:'"'+title.slice(0,80)+'" paid '+l.deltas.length+' times ('+total.toLocaleString('en-US')+' points); '+(allowed===1?'it should be paid once.':rowsOwed.get(x.key+'|'+title)>=allowed?'Voyager has '+allowed+' on file.':'only '+allowed+' '+GAME_NAMES[l.c.game]+' games were played.')});}
      const due=owed.get(x.key+'|'+title);
      if(due>0){const bad=l.deltas.filter(d=>d!==due);if(bad.length)flags.push({level:'fault',kind:'amount',key:x.key,name:x.name,points:total,excess:Math.max(0,bad.reduce((a,b)=>a+(b-due),0)),text:'"'+title.slice(0,80)+'" was paid as '+bad[0].toLocaleString('en-US')+' points; Voyager has it as '+due.toLocaleString('en-US')+'.'});}
      if(/\(Game MVP\)$/.test(title)&&l.c.game){const g=gameMvp[l.c.game]||(gameMvp[l.c.game]={count:0,points:0});const n=Math.min(l.deltas.length,allowed);g.count+=n;g.points+=l.deltas.slice(0,n).reduce((a,b)=>a+b,0);} // repeats are already counted above
    }
    if(x.counted>s.maxEarned)flags.push({level:'review',kind:'total',key:x.key,name:x.name,points:x.counted,excess:0,text:'Earned '+Math.round(x.counted).toLocaleString('en-US')+' points this stream, above the '+s.maxEarned.toLocaleString('en-US')+' you set as unusual (subs, bits, raids and purchases not counted).'});
  }
  // games: across everyone, no more MVP bonuses than games of that kind were played
  for(const [game,g] of Object.entries(gameMvp)){const n=played[game]||0,per=Math.max(0,...games.filter(x=>x.game===game).map(x=>Number(x.mvpPoints)||0));
    if(g.count>n)flags.push({level:n?'fault':'review',kind:'games',key:'',name:'',points:g.points,excess:n&&per?Math.max(0,g.points-n*per):0,text:GAME_NAMES[game]+': MVP bonuses for '+g.count+' game'+(g.count===1?'':'s')+' paid ('+g.points.toLocaleString('en-US')+' points) but '+(n?'only '+n+' game'+(n===1?' was':'s were')+' played.':'no game is on record for this stream (it may be a late payment for an earlier one).')});}
  flags.sort((a,b)=>(a.level==='fault'?0:1)-(b.level==='fault'?0:1)||b.excess-a.excess||b.points-a.points);
  const rows=[...members.values()].filter(x=>x.earned>0).sort((a,b)=>b.earned-a.earned).map(x=>({key:x.key,name:x.name,earned:Math.round(x.earned),spent:Math.round(x.spent),groups:x.groups,flags:flags.filter(f=>f.key===x.key).length}));
  const faults=flags.filter(f=>f.level==='fault'),total=rows.reduce((a,r)=>a+r.earned,0);
  return {start,end,minutes,verdict:faults.length?'fault':flags.length?'review':'ok',excess:Math.round(faults.reduce((a,f)=>a+f.excess,0)),total,earners:rows.length,
    games:GAMES.map(([game,name])=>({game,name,played:played[game]||0})).filter(g=>g.played),gamesPlayed:games.length,
    groups:Object.entries(groups).map(([group,points])=>({group,name:GROUP_NAMES[group],points:Math.round(points)})).sort((a,b)=>b.points-a.points),
    flags:flags.slice(0,200),flagCount:flags.length,faults:faults.length,members:rows.slice(0,60)};
}

export class PointsAudit{
  constructor({dataDir,folder=ledgerFolder,games=()=>[],expected=()=>[],skip=()=>false,now=Date.now,log=()=>{},onReport=()=>{},onFault=()=>{}}={}){
    this.onFault=onFault;this.seen={start:0,excess:0}; // 2.50.0: a Voyager reward paid too often is reported the moment it is found, and again only if it grows
    this.dataDir=dataDir;this.file=join(dataDir,'points-audit.json');this.folder=folder;this.games=games;this.expected=expected;this.skip=skip;this.now=now;this.log=log;this.onReport=onReport;
    this.settings={...AUDIT_DEFAULTS};this.reports=[];this.busy=false;this.error='';this.checkedAt=0;}
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));this.settings=normalizeAuditSettings(raw.settings||{});if(Array.isArray(raw.reports))this.reports=raw.reports.slice(0,20);}catch{}return this;}
  async persist(){try{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,JSON.stringify({schema:1,settings:this.settings,reports:this.reports},null,1));await rename(tmp,this.file);}catch{}}
  configure(input={}){this.settings=normalizeAuditSettings(input,this.settings);void this.persist();return this.view();}
  dir(){return typeof this.folder==='function'?this.folder():this.folder;}
  // Check the latest stream in the ledger. auto=true: only once it has ended and only if it has not been checked yet.
  async run({auto=false}={}){
    if(this.busy)return null;this.busy=true;
    try{
      const now=this.now(),moves=await readMovements(this.dir(),now-36*3600000),streams=findStreams(moves),st=streams[streams.length-1];this.checkedAt=now;this.error='';
      if(!st){if(!auto)throw new Error('No stream was found in the Points Ledger for the last day and a half.');return null;}
      const ended=now-st.end>=this.settings.quietMinutes*MIN,prev=this.reports.find(r=>Math.abs(r.start-st.start)<GAP);
      if(auto&&prev&&prev.final)return null; // 2.50.0: while the stream is live the check runs too (quietly), so a fault is caught within minutes
      const from=st.start-5*MIN,games=(this.games()||[]).filter(g=>g.at>=from&&g.at<=now&&!g.practice);
      const report={...audit({start:st.start,end:st.end,movements:moves.filter(m=>m.at>=from),games,expected:this.expected()||[],skip:this.skip,settings:this.settings}),at:now,final:ended,auto};
      this.reports=[report,...this.reports.filter(r=>r!==prev)].slice(0,20);await this.persist();
      if(ended||!auto||report.faults)this.log((ended?'stream':'stream so far')+' checked: '+report.verdict+', '+report.total+' points to '+report.earners+' members, '+report.faults+' fault(s), '+report.excess+' points too many');
      if(ended)try{this.onReport(report);}catch{}
      const mine=report.flags.filter(f=>f.level==='fault'&&['repeat','amount','games'].includes(f.kind)),over=mine.reduce((a,f)=>a+f.excess,0);
      if(mine.length){const same=Math.abs(this.seen.start-st.start)<GAP;if(!same||over>this.seen.excess){this.seen={start:st.start,excess:over};try{this.onFault(report,mine,over);}catch{}}}
      return report;
    }catch(e){this.error=String(e?.message||'failed').slice(0,200);if(!auto)throw e;return null;}
    finally{this.busy=false;}
  }
  async tick(){if(!this.settings.enabled)return null;return this.run({auto:true});}
  view(){return {settings:this.settings,defaults:AUDIT_DEFAULTS,latest:this.reports[0]||null,history:this.reports.map(r=>({start:r.start,end:r.end,minutes:r.minutes,verdict:r.verdict,total:r.total,earners:r.earners,faults:r.faults,flagCount:r.flagCount,excess:r.excess,gamesPlayed:r.gamesPlayed,final:r.final,at:r.at})),busy:this.busy,error:this.error,checkedAt:this.checkedAt};}
}
