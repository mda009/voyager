/* Voyager Stream Awards (2.57.0): the end-of-stream show.
   Three kinds of segment, each started by a button on Voyager Control › Stream awards and played by one OBS source
   (Voyager_Awards_Overlay.html):
   - points   "Stream MVP": a leaderboard of the Voyager points each member earned THIS stream, from the Points Ledger's own
              files. Points from taking part count (watch time, missions, muster, quiz, game bonuses, first words); points
              bought with a sub, bits or a gifted sub count only if you tick "count supporter points"; purchases never do.
   - tickets  "Ticket champion": a leaderboard of the giveaway tickets each member won through the games this stream
              (Dreadnought, Battleship, Bounty Hunt, Prospect Run, Bridge Quiz, raffle). Voyager notes every game grant as
              it is made; one the giveaway refused (nothing running, already drawn) is left out.
   - game     the winner of one game this stream: most MVPs (Dreadnought, Battleship, Bounty Hunt, Prospect Run), most
              correct answers (quiz), most battles won (Versus), or the raffle's winning tickets.
   "Play the whole show" runs them one after another. A stream is found the way the points check finds it: the run of
   watch-time points in the ledger. Nothing here pays anything; it only reads and shows. */
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fastTrackSign,readMovements,findStreams,classify,ledgerFolder,onceKey,reversedCredits,tierPart} from './points-audit.mjs';

export const AWARD_GAMES=[
  {key:'dreadnought',label:'The Dreadnought',title:'Fleet MVP',unit:'MVP',prefix:'boss-'},
  {key:'battleship',label:'Battleship',title:'Top Gunner',unit:'MVP',prefix:'battleship-'},
  {key:'race',label:'Slipstream Race',title:'Race Champion',unit:'win',prefix:'race-'},
  {key:'prospect',label:'Prospect Run',title:'Top Prospector',unit:'MVP',prefix:'prospect-'},
  {key:'quiz',label:'Bridge Quiz',title:'Quiz Master',unit:'correct answer',prefix:'quiz-'},
  {key:'versus',label:'Voyager Versus',title:'Arena Champion',unit:'win',prefix:''},
  {key:'raffle',label:'Raffle',title:'Lucky Winners',unit:'',prefix:'raffle-'}];
export const AWARD_DEFAULTS={top:5,support:false,announce:true,boardSeconds:28,gameSeconds:11};
const HOUR=3600000,GAP_MS=1200,KEEP_MS=4*24*HOUR;
const clean=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const int=(v,lo,hi,d)=>{const n=Math.round(Number(v));return Number.isFinite(n)&&n>=lo&&n<=hi?n:d;};
export function normalizeAwardSettings(r={},base=AWARD_DEFAULTS){const b=k=>r[k]===undefined?base[k]:r[k]===true;
  return {top:int(r.top,3,7,base.top),support:b('support'),announce:b('announce'),boardSeconds:int(r.boardSeconds,15,90,base.boardSeconds),gameSeconds:int(r.gameSeconds,6,40,base.gameSeconds)};}
const gameOf=id=>{const s=String(id||'');return AWARD_GAMES.find(g=>g.prefix&&s.startsWith(g.prefix))||null;};
const BUCKET=/^mdavoyager(silver|gold|platinum)$/i;
const SAMPLE=['NebulaKnight','AuroraFox','StarlingVex','QuasarJo','OrbitOtter','CometCass','IonWake','LunarScout','VoidRunner','HalcyonRay'];

// Top `n` of a {name: value} tally, with ties broken by who got there first (the order they were added).
function top(tally,n){return [...tally.values()].sort((a,b)=>b.value-a.value||a.order-b.order).slice(0,n).map((r,i)=>({rank:i+1,name:r.name,platform:r.platform||'',value:Math.round(r.value),note:r.note||''}));}
function add(tally,key,name,platform,value,note){if(!name||!(value>0))return;const k=String(key||name).toLowerCase();let r=tally.get(k);if(!r){r={name,platform:platform||'',value:0,order:tally.size,note:''};tally.set(k,r);}r.value+=value;if(note)r.note=note;}

// Who won each game in the window. sources: the games' own histories as the host holds them.
export function gameWinners(sources={},start=0,end=Infinity){
  const out={},inWin=t=>t>=start&&t<=end,list=k=>Array.isArray(sources[k])?sources[k]:[];
  const mvpGame=(key,at,ok,stat)=>{const t=new Map();let played=0,best=new Map();
    for(const h of list(key)){if(h.practice||!inWin(Number(at(h))||0)||!ok(h))continue;played++;const m=h.mvp;if(!m?.name)continue;add(t,m.key||m.name,clean(m.name,40),m.platform,1);const k=String(m.key||m.name).toLowerCase(),s=stat(h,m);if(s.n>(best.get(k)?.n||0))best.set(k,s);}
    const rows=top(t,3);for(const r of rows){const s=best.get([...t.keys()].find(k=>t.get(k).name===r.name));r.note=s?s.text:'';}
    out[key]={played,rows};};
  mvpGame('dreadnought',h=>h.endedAt,h=>h.outcome==='victory',(h,m)=>({n:Number(m.damage)||0,text:(Number(m.damage)||0).toLocaleString('en-US')+' damage in one fight'}));
  mvpGame('battleship',h=>h.at,h=>h.outcome==='victory',(h,m)=>({n:Number(m.hits)||0,text:(m.hits||0)+' hit'+(m.hits===1?'':'s')+(m.sinks?' · '+m.sinks+' sunk':'')+' in one battle'}));
  mvpGame('bounty',h=>h.at,h=>h.outcome==='captured',(h,m)=>({n:Number(m.tracks)||0,text:(m.tracks||0)+' tracks in one hunt'}));
  mvpGame('race',h=>h.at,h=>h.outcome==='finished',(h,m)=>({n:Number(h.racers)||0,text:'beat '+Math.max(0,(h.racers||1)-1)+' other racer'+(h.racers===2?'':'s')+' in one race'}));
  mvpGame('prospect',h=>h.at,h=>h.grade&&h.grade!=='fail',(h,m)=>({n:Number(m.acts)||0,text:(m.acts||0)+' actions on a '+clean(h.title||h.grade,30).toLowerCase()}));
  {const t=new Map();let played=0;for(const h of list('quiz')){if(!inWin(Number(h.at)||0))continue;played++;const w=h.winner;if(w?.name)add(t,w.key||w.name,clean(w.name,40),w.platform,1);}out.quiz={played,rows:top(t,3)};}
  {const t=new Map();let played=0;for(const r of list('versus')){if(r.role!=='winner'||!inWin(Number(r.createdAt)||0))continue;played++;add(t,r.userId||r.login||r.name,clean(r.name||r.login,40),'twitch',1);}out.versus={played,rows:top(t,3)};}
  {const rows=[];let played=0;for(const h of list('raffle')){if(!inWin(Number(h.at)||0))continue;played++;for(const w of h.winners||[])if(w?.name&&rows.length<10)rows.push({rank:rows.length+1,name:clean(w.name,40),platform:w.platform||'',value:Number(h.prize)||0,note:w.ticket?'ticket #'+w.ticket:''});}out.raffle={played,rows};}
  return out;
}
// 3.24.0 Viewer of the Stream: who watched longest this stream. The ledger holds a watch-time payment per member for
// every interval they were present ("Watchtime / 1 point per 10 minutes"), so time watched = points x minutes per point,
// read from the payment's own label. Without that wording, the usual gap between two payments is used. Payments are
// sometimes missed, so the figure can read a little under the real time; it is the same for everyone. Ties go to
// whoever was here first. Bots, the tier accounts and the streamer are left out.
const WATCH_BOT=/bot\b|bot$|bot_|streamelements|tangia|streamlabs|soundalerts|pokemoncommunity|commanderroot|own3d|botrix|sery_|lumia/i;
const perPoint=label=>{const m=/(\d+)\s*points?\s*per\s*(\d+)\s*min/i.exec(String(label||''));return m&&Number(m[1])>0?Number(m[2])/Number(m[1]):0;};
export function watchBoard(movements,start,{n=5,owner='mda009'}={}){
  const seen=new Map(),gaps=[];
  for(const m of movements){if(m.at<start||!(m.delta>0)||classify(m.label).group!=='watch')continue;const name=clean(m.name,40);if(!name||BUCKET.test(name)||WATCH_BOT.test(name)||name.toLowerCase()===String(owner).toLowerCase())continue;
    let r=seen.get(m.key);if(!r){r={key:m.key,name,mins:0,loose:0,last:0};seen.set(m.key,r);}if(r.last&&m.at-r.last>45000&&m.at-r.last<3*HOUR)gaps.push(m.at-r.last);
    const rate=perPoint(m.label);if(rate)r.mins+=m.delta*rate;else r.loose+=1;r.last=m.at;}
  gaps.sort((a,b)=>a-b);const step=gaps.length?Math.max(1,Math.min(60,Math.round(gaps[Math.floor(gaps.length/2)]/60000))):10,t=new Map();let total=0;
  for(const r of seen.values()){const mins=Math.round(r.mins+r.loose*step);add(t,r.key,r.name,String(r.key).split(':')[0],mins,hm(mins)+' watched');total+=mins;}
  return {rows:top(t,n),players:t.size,total,step};
}
export const hm=mins=>{const h=Math.floor(mins/60),m=Math.round(mins%60);return h?h+' h'+(m?' '+m+' min':''):m+' min';};
// Points each member earned in the stream, from the ledger's movements.
export function pointsBoard(movements,start,{support=false,n=5,extras=[]}={}){
  // 3.0.6: a Tier 2 / Tier 3 sub counts at its full value for the member who subscribed (they generated those points,
  // even though the tier price goes on to the tier account), and it is counted once: in StreamUP's sub credit when that
  // carries the tier price, otherwise as the fast track's pass-through. Like all supporter points, only with `support`.
  const t=new Map();let total=0;const once=new Set(),back=reversedCredits(movements),tier=new Map(),HOUR=3600000;
  const st=k=>tier.get(k)||tier.set(k,{}).get(k),put=(m,d)=>{if(!(d>0))return;add(t,m.key,clean(m.name,40),String(m.key).split(':')[0],d);total+=d;};
  // 3.5.3: one tier price per fast track, whichever way the ledger recorded it (see fastTrackSign).
  const pass=(m,price)=>{const s=st(m.key);if(s.last&&s.last.price===price&&Math.abs(m.at-s.last.at)<=5*60000)return;s.last={at:m.at,price};if(!support)return;if(s.sub&&s.sub.price===price&&Math.abs(m.at-s.sub.at)<=HOUR){s.sub=null;return;}s.pass={at:m.at,price};put(m,price);};
  for(const m of movements){if(m.at<start||BUCKET.test(m.name||''))continue;const ft=fastTrackSign(m.label,m.reason,m.delta);if(ft){pass(m,ft);continue;}if(!(m.delta>0))continue;
    if(back.has(m)){if(m.delta!==3000&&m.delta!==1200)continue;pass(m,m.delta);continue;}
    const g=classify(m.label).group;if(g==='membership'||(g==='events'&&!support)||(g==='unclassified'&&!support))continue;const ok=onceKey(m.key,m.label);if(ok){if(once.has(ok))continue;once.add(ok);}
    const tp=tierPart(m.label,m.delta);let d=m.delta;if(tp){const s=st(m.key);if(s.pass&&s.pass.price===tp&&Math.abs(m.at-s.pass.at)<=HOUR){d-=tp;s.pass=null;}else s.sub={at:m.at,price:tp};}
    put(m,d);}
  // 3.5.2: a Tier 2 / Tier 3 sub by a member already in a higher tier has no fast track; its tier price is counted from tier-credit.mjs.
  if(support)for(const x of extras||[])if(x&&x.at>=start&&x.price>0)put({key:x.key,name:x.name},x.price);
  return {rows:top(t,n),players:t.size,total:Math.round(total)};
}

export class StreamAwards{
  constructor({dataDir,folder=ledgerFolder,sources=()=>({}),grantStatus=()=>'',tierCredits=()=>[],now=Date.now,say=()=>{},log=()=>{}}={}){this.tierCredits=tierCredits;
    this.dataDir=dataDir;this.file=join(dataDir,'stream-awards.json');this.folder=folder;this.sources=sources;this.grantStatus=grantStatus;this.now=now;this.say=say;this.log=log;
    this.settings={...AWARD_DEFAULTS};this.grants=[];this.hall=[];this.show=null;this.queue=[];this.busy=false;this.last=null;this.error='';
  }
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));this.settings=normalizeAwardSettings(raw.settings||{});if(Array.isArray(raw.grants))this.grants=raw.grants.slice(-800);if(Array.isArray(raw.hall))this.hall=raw.hall.filter(e=>e&&Number(e.start)>0&&Array.isArray(e.awards)).slice(0,60);this.last=raw.last||null;}catch{}return this;}
  async persist(){try{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,JSON.stringify({schema:1,settings:this.settings,grants:this.grants,hall:this.hall,last:this.last}));await rename(tmp,this.file);}catch{}}
  configure(raw={}){this.settings=normalizeAwardSettings(raw,this.settings);void this.persist();return this.view();}
  // Every game ticket grant passes through here as it is queued (the host wraps the ticket granter).
  noteTickets(g){try{const game=gameOf(g?.id);if(!game)return;const now=this.now(),rows=(g.grants||[]).filter(r=>r&&Number(r.tickets)>0&&r.name).slice(0,300).map(r=>({key:clean(r.key,120),name:clean(r.name,40),tickets:Math.round(Number(r.tickets))}));
    if(!rows.length||this.grants.some(x=>x.id===g.id))return;this.grants.push({id:clean(g.id,80),game:game.key,at:now,rows});this.grants=this.grants.filter(x=>now-x.at<KEEP_MS).slice(-800);void this.persist();}catch{}}
  // 3.2.0: the roll of honour. Every award that is actually shown on stream (never a practice run) is kept, grouped by
  // stream, so the website can list each stream's MVPs and winners. Showing an award again replaces that stream's entry
  // for it. Sixty streams are kept.
  record(start,kind,g,data){const now=this.now(),key=kind==='game'?g.key:kind,many=g?.key==='raffle';
    let e=this.hall.find(x=>Math.abs(x.start-start)<3*HOUR);if(!e){e={start,at:now,awards:[]};this.hall.unshift(e);}
    const row={key,kind,title:kind==='points'?'Stream MVP':kind==='tickets'?'Ticket Champion':kind==='watch'?'Viewer of the Stream':g.title,label:g?g.label:'',unit:kind==='points'?'points':kind==='tickets'?'tickets':kind==='watch'?'minutes':g.unit,at:now,
      rows:data.rows.slice(0,many?5:3).map(r=>({name:clean(r.name,40),platform:clean(r.platform,12),value:Math.round(Number(r.value)||0),note:clean(r.note,40)}))};
    e.awards=e.awards.filter(a=>a.key!==key).concat(row);e.at=now;this.hall.sort((a,b)=>b.start-a.start);this.hall=this.hall.slice(0,60);}
  // For the public website: the latest streams first, each with its awards in show order.
  share(n=12){const order=['points','tickets','watch',...AWARD_GAMES.map(g=>g.key)];return this.hall.slice(0,n).map(e=>({start:e.start,at:e.at,awards:[...e.awards].sort((a,b)=>order.indexOf(a.key)-order.indexOf(b.key))}));}
  removeStream(start){this.hall=this.hall.filter(e=>e.start!==Number(start));void this.persist();return this.view();}
  dir(){return typeof this.folder==='function'?this.folder():this.folder;}
  // The stream to report on: the latest run of watch-time points in the ledger. Without a ledger, the last 8 hours.
  async window(){const now=this.now();let moves=[];try{moves=await readMovements(this.dir(),now-36*HOUR);const st=findStreams(moves).pop();if(st)return {start:st.start-5*60000,end:now,from:'ledger',moves};}catch(e){this.error=clean(e?.message,160);}
    return {start:now-8*HOUR,end:now,from:'clock',moves};}
  ticketsBoard(start,n=this.settings.top){const t=new Map();let total=0;const by={};
    for(const g of this.grants){if(g.at<start)continue;const st=this.grantStatus(g.id);if(st==='skipped'||st==='failed')continue;for(const r of g.rows){add(t,r.key||r.name,r.name,String(r.key).split(':')[0],r.tickets);total+=r.tickets;}by[g.game]=(by[g.game]||0)+g.rows.reduce((a,r)=>a+r.tickets,0);}
    return {rows:top(t,n),players:t.size,total,byGame:by};}
  // Everything the page needs to show what a segment would say right now.
  async standings(){
    const w=await this.window(),s=this.settings;
    return {window:{start:w.start,end:w.end,from:w.from},points:w.from==='ledger'?pointsBoard(w.moves,w.start,{support:s.support,n:s.top,extras:this.tierCredits()}):{rows:[],players:0,total:0},tickets:this.ticketsBoard(w.start),watch:w.from==='ledger'?watchBoard(w.moves,w.start,{n:s.top}):{rows:[],players:0,total:0},games:gameWinners(this.sources()||{},w.start,w.end)};
  }
  sample(kind,game){const v=[4120,3380,2740,1990,1520,1180,960,710,540,380],rows=n=>SAMPLE.slice(0,n).map((name,i)=>({rank:i+1,name,platform:['twitch','youtube','kick'][i%3],value:kind==='tickets'?Math.round(v[i]/60):v[i],note:''}));
    if(kind==='game'){const g=AWARD_GAMES.find(x=>x.key===game)||AWARD_GAMES[0];return {played:3,rows:g.key==='raffle'?rows(5).map((r,i)=>({...r,value:10,note:'ticket #'+(4821+i*733)})):rows(3).map((r,i)=>({...r,value:3-i,note:''}))};}
    if(kind==='watch'){const m=[412,405,390,371,344,318,290,262,231,198];return {rows:rows(this.settings.top).map((r,i)=>({...r,value:m[i],note:hm(m[i])+' watched'})),players:42,total:9840};}
    return {rows:rows(this.settings.top),players:42,total:kind==='tickets'?386:18420};}
  // Start one segment now. kind: points | tickets | game (+ game key). preview: invented names, nothing said in chat.
  async play(kind,{game='',preview=false,queued=false}={}){
    if(!['points','tickets','watch','game'].includes(kind))throw new Error('Unknown award.');const g=kind==='game'?AWARD_GAMES.find(x=>x.key===game):null;if(kind==='game'&&!g)throw new Error('Unknown game.');
    if(!queued)this.queue=[];
    const s=this.settings,now0=this.now();let data,streamStart=0;
    if(preview)data=this.sample(kind,game);else{const st=await this.standings();streamStart=st.window.start;data=kind==='points'?st.points:kind==='tickets'?st.tickets:kind==='watch'?st.watch:st.games[g.key];
      if(!data.rows.length){const why=kind==='points'?(st.window.from==='ledger'?'Nobody has earned points this stream yet.':'The Points Ledger could not be read, so there is no points leaderboard.'):kind==='tickets'?'No game tickets have been won this stream yet.':kind==='watch'?(st.window.from==='ledger'?'No watch time has been recorded this stream yet.':'The Points Ledger could not be read, so there is no watch-time leaderboard.'):'No '+g.label+' winner this stream.';if(queued)return null;throw new Error(why);}}
    const now=this.now(),seconds=kind==='game'?s.gameSeconds+(g.key==='raffle'?Math.min(6,data.rows.length):0):s.boardSeconds;
    this.show={id:randomUUID().slice(0,8),kind,game:g?g.key:'',label:g?g.label:'',title:kind==='points'?'Stream MVP':kind==='tickets'?'Ticket Champion':kind==='watch'?'Viewer of the Stream':g.title,unit:kind==='points'?'points':kind==='tickets'?'tickets':kind==='watch'?'minutes':g.unit,
      rows:data.rows,players:data.players||0,total:data.total||0,played:data.played||0,startedAt:now,endsAt:now+seconds*1000,seconds,preview:!!preview};
    if(!preview){this.last={at:now,kind,game:this.show.game,winner:data.rows[0]?.name||''};try{this.record(streamStart,kind,g,data);}catch{}void this.persist();this.log(kind+(g?' '+g.key:'')+' → '+(data.rows[0]?.name||''));
      if(s.announce){const w=data.rows[0],line=kind==='points'?'🏆 Stream MVP: '+w.name+' with '+w.value.toLocaleString('en-US')+' Voyager points earned this stream!'+(data.rows[1]?' Runners-up: '+data.rows.slice(1,3).map(r=>r.name).join(', ')+'.':'')
        :kind==='watch'?'👀 Viewer of the Stream: '+w.name+' watched for '+hm(w.value)+' this stream!'+(data.rows[1]?' Runners-up: '+data.rows.slice(1,3).map(r=>r.name).join(', ')+'.':'')
        :kind==='tickets'?'🎟 Ticket Champion: '+w.name+' won '+w.value.toLocaleString('en-US')+' giveaway tickets in the games this stream!'
        :g.key==='raffle'?'🎟 Raffle winners this stream: '+data.rows.map(r=>r.name).join(', ')+'.'
        :'🎖 '+g.label+' · '+g.title+': '+w.name+' ('+w.value+' '+g.unit+(w.value===1?'':'s')+' this stream).';
        Promise.resolve().then(()=>this.say(line)).catch(()=>{});}}
    void now0;return this.show;
  }
  // The whole show: points, tickets, then every game that has a winner this stream.
  async playAll({preview=false}={}){
    const st=preview?null:await this.standings(),q=[];
    if(preview||st.points.rows.length)q.push({kind:'points'});if(preview||st.tickets.rows.length)q.push({kind:'tickets'});if(preview||st.watch.rows.length)q.push({kind:'watch'});
    for(const g of AWARD_GAMES)if(preview||st.games[g.key]?.rows.length)q.push({kind:'game',game:g.key});
    if(!q.length)throw new Error('There is nothing to show yet: no points, tickets or game winners this stream.');
    this.queue=q.map(x=>({...x,preview}));this.show=null;await this.advance();return this.view();
  }
  async advance(){if(this.busy)return;this.busy=true;try{while(this.queue.length){const n=this.queue.shift();const r=await this.play(n.kind,{game:n.game||'',preview:n.preview,queued:true}).catch(()=>null);if(r)break;}}finally{this.busy=false;}}
  stop(){this.queue=[];this.show=null;return this.view();}
  // Called about once a second: clears a finished segment and starts the next one in a show.
  tick(){const now=this.now();if(this.show&&now>=this.show.endsAt+GAP_MS){this.show=null;}if(!this.show&&this.queue.length)void this.advance();}
  overlay(){const now=this.now(),s=this.show;return {serverAt:now,show:s&&now<s.endsAt+GAP_MS?s:null,queued:this.queue.length};}
  view(){return {settings:this.settings,defaults:AWARD_DEFAULTS,games:AWARD_GAMES.map(g=>({key:g.key,label:g.label,title:g.title})),show:this.overlay().show,queued:this.queue.map(q=>q.kind==='game'?q.game:q.kind),last:this.last,hall:this.share(20),error:this.error};}
}
