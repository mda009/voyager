/* Voyager Wrapped (3.23.0): the end-of-year show. Reads only: nothing is paid, granted or changed.
   One OBS source (Voyager_Wrapped_Overlay.html) plays intro → the year in numbers → what we played → the awards →
   squadron of the year → outro. The figures are worked out when Play is pressed, from the files Voyager already keeps:
     medals.json      viewers[key].c  running totals per viewer (watch seconds, days, msgs, damage, bssinks, gifts, bits, …)
                      viewers[key].m  medals;  days  one entry per stream day
     community.json   members[key].value  points captured in (raw)
     mvp-correction.json, tier-sub-correction.json   done[key].lifetime  points later taken back
     rankings.json (Versus), engage.json (quiz scores, squadron weeks), and the stats of each game's own file.
   POINTS RULE (owner, 31 Dec 2026): points earned = raw captured-in points minus the points taken back by the two
   corrections. Points from subs, gifts and bits count. The raw figure alone is wrong: it still holds removed points. */
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const BOT=/bot\b|bot$|bot_|streamelements|tangia|streamlabs|soundalerts|pokemoncommunity|commanderroot|own3d|botrix|sery_|lumia/i;
const BUCKETS=new Set(['mdavoyagersilver','mdavoyagergold','mdavoyagerplatinum']);
const SAMPLE=['NebulaKnight','AuroraFox','StarlingVex','QuasarJo','OrbitOtter','CometCass','IonWake','LunarScout','HelixHart','VantaRay','PulsarPip','DriftMarlow','EchoTarn','ZenithZed','NovaQuill','RiftRunner','SolarisKit','TalonGrey','UmbraJay','WarpWren','XenoPike','YarrowSky','AstraLune','BoltHaven','CinderFay','DeltaRook','EmberNox','FluxMarin'];
const num=v=>Number.isFinite(Number(v))?Number(v):0,fmt=n=>Math.round(num(n)).toLocaleString('en-US');
const WINGS={gold:'#f2cd73',red:'#ff6b6b',blue:'#5b8cff'};

// January still belongs to the year that just ended (the show is played on New Year's Eve, often past midnight).
export function wrappedYear(now=Date.now()){const d=new Date(now);return d.getMonth()===0?d.getFullYear()-1:d.getFullYear();}

// src: the parsed files (any may be missing). Returns everything the overlay shows.
export function buildWrapped(src={},{now=Date.now(),owner='mda009',top=3}={}){
  const skip=x=>{const n=String(x?.name||x?.login||'');return !n||BOT.test(n)||n.toLowerCase()===String(owner).toLowerCase()||BUCKETS.has(String(x?.login||'').toLowerCase());};
  const viewers=Object.entries(src.medals?.viewers||{}).filter(([,v])=>v&&v.c&&!skip(v));
  const c=(v,k)=>num(typeof v.c[k]==='number'?v.c[k]:0),sum=k=>viewers.reduce((t,[,v])=>t+c(v,k),0),people=k=>viewers.filter(([,v])=>c(v,k)>0).length;
  const board=(rows,unit)=>rows.filter(r=>r.value>0).sort((a,b)=>b.value-a.value).slice(0,top).map(r=>({name:r.name,platform:r.platform||'',value:r.value,text:(r.text||fmt(r.value))+(unit?' '+unit:'')}));
  const byCounter=(k,unit)=>board(viewers.map(([,v])=>({name:v.name,platform:v.platform,value:c(v,k)})),unit);
  // points: raw minus what the corrections took back
  const back=key=>num(src.mvpFix?.done?.[key]?.lifetime)+num(src.tierFix?.done?.[key]?.lifetime)+num(src.lostFix?.done?.[key]?.lifetime); // 3.24.3: a repaid lost credit was counted twice in the raw figure
  const members=Object.entries(src.community?.members||{}).filter(([,m])=>m&&!skip(m)).map(([key,m])=>({name:m.name,platform:m.platform,value:Math.max(0,num(m.value)-back(key))}));
  const points=members.reduce((t,m)=>t+m.value,0),streams=Object.keys(src.medals?.days||{}).length;
  const medalsTotal=viewers.reduce((t,[,v])=>t+Object.keys(v.m||{}).length,0);
  const versus=(Array.isArray(src.rankings)?src.rankings:[]).filter(r=>r&&!skip(r));
  const quiz=Object.values(src.engage?.quiz?.scores||{}).filter(s=>s&&!skip(s));
  const bs=src.battleship?.stats||{},race=src.race?.stats||{},raffle=src.raffle?.stats||{},pro=src.prospect?.stats||{};
  const lucky=()=>{const t=new Map(),put=(name,platform,n)=>{if(!name||!(n>0)||skip({name}))return;const k=String(platform||'twitch').toLowerCase()+':'+String(name).toLowerCase(),r=t.get(k)||{name,platform:platform||'',value:0};r.value+=n;t.set(k,r);};
    for(const [,v] of viewers)put(v.name,v.platform,c(v,'lucky'));for(const w of Object.values(src.wins?.wins||{}))put(w.name,w.platform,num(w.n));return [...t.values()];};
  const numbers=[[streams,'Streams'],[viewers.length,'Viewers through the doors'],[sum('watch')/3600,'Hours watched'],[points,'Voyager points earned',1],[sum('msgs'),'Chat messages'],[sum('gifts'),'Gifted subs',1],[sum('bits'),'Bits cheered'],[medalsTotal,'Medals awarded',1]]
    .filter(n=>n[0]>0).map(([value,label,gold])=>({value:Math.round(value),label,gold:!!gold}));
  const games=[[sum('damage'),'Dreadnought damage','dealt by '+fmt(people('damage'))+' pilots'],[num(bs.battles),'Battleship battles',fmt(bs.won)+' won, '+fmt(sum('bssinks'))+' ships sunk'],
    [Math.round(versus.reduce((t,r)=>t+num(r.battles),0)/2),'Arena battles',fmt(versus.length)+' pilots in Versus'],[num(race.races),'Slipstream races',fmt(race.racers)+' racers on the grid'],
    [(src.engage?.quiz?.asked||[]).length,'Bridge Quiz questions',fmt(quiz.reduce((t,s)=>t+num(s.correct),0))+' correct answers'],[num(raffle.raffles),'Giveaways drawn',fmt(raffle.winners)+' winners'],
    [num(pro.runs),'Prospect runs',fmt(pro.delivered)+' units of ore delivered'],[sum('missions'),'Missions completed','by '+fmt(people('missions'))+' crew']]
    .filter(g=>g[0]>0).map(([value,label,note])=>({value,label,note}));
  const awards=[
    {key:'present',title:'Ever-Present',why:'Most streams attended',rows:byCounter('days').map(r=>({...r,text:r.value+(streams?' of '+streams:'')+' streams'}))},
    {key:'voice',title:'Voice of the Fleet',why:'Most messages in chat',rows:byCounter('msgs','messages')},
    {key:'decorated',title:'Most Decorated',why:'Most medals earned',rows:board(viewers.map(([,v])=>({name:v.name,platform:v.platform,value:Object.keys(v.m||{}).length})),'medals')},
    {key:'patron',title:'Crew Patron',why:'Most subs gifted to the crew',rows:byCounter('gifts','gifted subs')},
    {key:'gunner',title:'Top Gunner',why:'Most ships sunk in Battleship',rows:byCounter('bssinks','ships sunk')},
    {key:'fleet',title:'Fleet MVP',why:'Most damage dealt to Dreadnoughts',rows:byCounter('damage','damage')},
    {key:'quiz',title:'Quiz Master',why:'Most correct Bridge Quiz answers',rows:board(quiz.map(s=>({name:s.name,platform:s.platform,value:num(s.correct)})),'correct answers')},
    {key:'arena',title:'Arena Champion',why:'Most Versus battles won',rows:board(versus.map(r=>({name:r.name,platform:r.platform||'twitch',value:num(r.wins),text:fmt(r.wins)+' wins, '+fmt(r.losses)+' losses'})))},
    // 3.24.2 Lucky Star: most giveaways won = prize giveaways won and confirmed (the medal counter "lucky") plus raffle
    // wins on record (src.wins: Voyager's own tally, see Wrapped.syncWins; the Raffle itself only keeps its last 20 draws).
    {key:'lucky',title:'Lucky Star',why:'Most giveaways won',rows:board(lucky(),'giveaways won').map(r=>({...r,text:r.value+(r.value===1?' giveaway won':' giveaways won')}))},
    // 3.24.0: the year's counterpart of the end-of-stream Viewer of the Stream. Dozens of accounts sit in every minute of every
    // stream, so only viewers who also chat count (two messages per stream on average), and equal hours go to the chattier one.
    {key:'viewer',title:'Viewer of the Year',why:'Most hours watched live',rows:board(viewers.filter(([,v])=>c(v,'msgs')>=Math.max(1,streams*2)).sort((x,y)=>c(y[1],'msgs')-c(x[1],'msgs')).map(([,v])=>({name:v.name,platform:v.platform,value:Math.round(c(v,'watch')/3600)})),'hours watched')},
    {key:'mvp',title:'Voyager MVP',why:'Most Voyager points earned all year',final:true,rows:board(members,'points')}
  ].filter(a=>a.rows.length);
  // squadron of the year: weeks won, with each wing's points across those weeks
  const weeks=(src.engage?.squadrons?.history||[]).filter(w=>w&&w.scores),names=src.engage?.settings?.squadrons?.names||{};
  const wings=Object.keys(WINGS).map(k=>({key:k,name:names[k]||k[0].toUpperCase()+k.slice(1)+' Wing',color:WINGS[k],value:weeks.reduce((t,w)=>t+num(w.scores[k]),0),won:weeks.filter(w=>w.winner===k).length})).filter(w=>w.value>0).sort((a,b)=>b.won-a.won||b.value-a.value);
  const squadron=wings.length>1&&weeks.length?{wings,weeks:weeks.length,line:wings[0].name+' · '+wings[0].won+' weeks won out of '+weeks.length}:null;
  return {year:wrappedYear(now),streams,numbers,games,awards,squadron,builtAt:now};
}

// Practice: the same show with invented names, so it can be rehearsed or shown to anyone.
export function sampleNames(data){const map=new Map(),pick=n=>{if(!map.has(n))map.set(n,SAMPLE[map.size%SAMPLE.length]+(map.size>=SAMPLE.length?String(1+Math.floor(map.size/SAMPLE.length)):''));return map.get(n);};
  return {...data,practice:true,awards:data.awards.map(a=>({...a,rows:a.rows.map(r=>({...r,name:pick(r.name),platform:''}))}))};}

// how long the overlay needs for the whole show (kept in step with Voyager_Wrapped_Overlay.html)
export const WRAPPED_MS={intro:7500,numbers:14000,games:13000,award:12600,final:16500,squadron:11500,outro:11000}; // 3.23.1: slower, and each award is a podium (3rd, 2nd, 1st)
export const wrappedLength=d=>WRAPPED_MS.intro+(d.numbers.length?WRAPPED_MS.numbers:0)+(d.games.length?WRAPPED_MS.games:0)+d.awards.reduce((t,a)=>t+(a.final?WRAPPED_MS.final:WRAPPED_MS.award),0)+(d.squadron?WRAPPED_MS.squadron:0)+WRAPPED_MS.outro;

export class Wrapped{
  constructor({dataDir,now=Date.now,owner=()=>'mda009',log=()=>{}}={}){this.dataDir=dataDir;this.now=now;this.owner=owner;this.log=log;this.show=null;this.seq=0;this.last=null;}
  async read(name){try{return JSON.parse(await readFile(join(this.dataDir,name),'utf8'));}catch{return null;}}
  // 3.24.2: the Raffle keeps only its last 20 draws, so Wrapped keeps its own running tally of who won them
  // (wrapped-wins.json: every raffle id seen once). Called by the host every few minutes and before each build.
  async syncWins(){const raffle=await this.read('raffle.json'),tally=(await this.read('wrapped-wins.json'))||{};tally.seen=tally.seen||{};tally.wins=tally.wins||{};let changed=false;
    for(const r of Array.isArray(raffle?.history)?raffle.history:[]){const id=String(r?.id||'');if(!id||tally.seen[id])continue;tally.seen[id]=Number(r.at)||this.now();changed=true;
      for(const w of Array.isArray(r.winners)?r.winners:[]){const name=String(w?.name||'').slice(0,40);if(!name)continue;const platform=String(w.platform||'twitch').toLowerCase(),k=platform+':'+name.toLowerCase(),x=tally.wins[k]||(tally.wins[k]={name,platform,n:0});x.n++;}}
    if(changed){try{await writeFile(join(this.dataDir,'wrapped-wins.json'),JSON.stringify(tally));}catch(e){this.log('could not save the giveaway tally: '+e.message);}}return tally;}
  async data(){const wins=await this.syncWins();const [lostFix,medals,community,mvpFix,tierFix,rankings,engage,battleship,race,raffle,prospect]=await Promise.all(['lost-credit.json','medals.json','community.json','mvp-correction.json','tier-sub-correction.json','rankings.json','engage.json','battleship.json','race.json','raffle.json','prospect.json'].map(f=>this.read(f)));
    return buildWrapped({lostFix,medals,community,mvpFix,tierFix,rankings,engage,battleship,race,raffle,prospect,wins},{now:this.now(),owner:this.owner()});}
  async play({practice=false}={}){const real=await this.data();if(!real.awards.length&&!real.numbers.length)throw new Error('There is nothing to show yet.');const data=practice?sampleNames(real):real;
    this.show={id:this.now()*10+(++this.seq%10),at:this.now()+1500,until:this.now()+1500+wrappedLength(data)+4000,practice:!!practice,data};this.last={at:this.now(),practice:!!practice};this.log('playing'+(practice?' (practice)':''));return this.view(real);}
  stop(){this.show=null;return {playing:false};}
  playing(){if(this.show&&this.now()>this.show.until)this.show=null;return this.show;}
  // 3.26.0: the year's winners get their award on their membership card as a permanent medal. Done once per year and kept in
  // wrapped-honours.json, so the record stays as it was on the day even though the running totals move on.
  async honours(){const rec=(await this.read('wrapped-honours.json'))||{};return rec.years&&typeof rec.years==='object'?rec:{years:{}};}
  async awardHonours(medals,{honourId,medalById}){const data=await this.data(),year=data.year,rec=await this.honours();
    if(rec.years[year])return {...rec.years[year],year,already:true};
    const winners=[];for(const a of data.awards){const id=honourId(year,a.key),w=a.rows?.[0];if(!w||!medalById(id))continue;
      const key=medals.keyByName(w.platform,w.name);if(key)medals.flag(key,{name:w.name,platform:w.platform},id);
      winners.push({award:a.key,medal:id,title:a.title,name:w.name,platform:w.platform,text:w.text,ok:!!key});}
    if(!winners.length)throw new Error('There are no '+year+' award medals to give, or no winners yet.');
    rec.years[year]={at:this.now(),winners};await writeFile(join(this.dataDir,'wrapped-honours.json'),JSON.stringify(rec));
    try{medals.evaluate();}catch(e){this.log('medals recount after the honours: '+e.message);}
    this.log('honours for '+year+': '+winners.filter(w=>w.ok).length+' of '+winners.length+' added to cards');return {...rec.years[year],year,already:false};}
  overlay(){const s=this.playing();return {serverNow:this.now(),show:s?{id:s.id,at:s.at,practice:s.practice,data:s.data}:null};}
  async view(real){const s=this.playing(),data=real||await this.data(),honours=(await this.honours()).years[data.year]||null;return {honours,playing:!!s,practice:!!s?.practice,endsAt:s?.until||0,last:this.last,data,seconds:Math.round(wrappedLength(data)/1000)};}
}
