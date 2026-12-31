// Squadron war (3.20.0). The three wings face each other in every game and build three scores:
//   night   resets each stream; the wing on top wins the night
//   season  a league for the calendar month: league points for each night (3 for first, 1 for second by default)
//   all     never resets
// Membership (who flies for which wing) stays with chat engagement (!squadron); this module only keeps score.
// Fair play: in each game only a wing's best `bestCount` scorers count, so the largest wing does not win by head count.
// Nothing here pays Voyager points or tickets: the war is for standing, a wing-leader mark and the Squadron Champion medal.
// Data: squadron-war.json in the data folder.
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';

export const WINGS=['red','gold','blue'];
export const WAR_DEFAULTS=Object.freeze({enabled:true,show:'games',bestCount:10,announce:true,league:[3,1,0],
  race:{points:[25,18,15,12,10,8,6,4,2,1],bonus:50},dread:{per:100,top:50,kill:25},versus:{clash:50,same:10},quiz:{answer:10,round:50},
  battleship:{sink:20,bonus:50},prospect:{gold:30,silver:20,bronze:10,bonus:50},chat:{per:1,cap:20},mission:25});
const clean=(v,n)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
const whole=(v,min,max,d)=>{const n=Math.round(Number(v));return Number.isFinite(n)?Math.max(min,Math.min(max,n)):d;};
const zero=()=>({red:0,gold:0,blue:0});
const seasonOf=t=>{const d=new Date(t);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');};

export function normalizeWar(raw={},base=WAR_DEFAULTS){
  const r=raw&&typeof raw==='object'?raw:{},b=base,grp=(k,fields)=>{const x=r[k]&&typeof r[k]==='object'?r[k]:{},o={};for(const [f,max] of fields)o[f]=whole(x[f],0,max,b[k][f]);return o;};
  const out={enabled:typeof r.enabled==='boolean'?r.enabled:b.enabled!==false,show:['games','always','off'].includes(r.show)?r.show:b.show,bestCount:whole(r.bestCount,1,200,b.bestCount),announce:typeof r.announce==='boolean'?r.announce:b.announce!==false,
    league:Array.isArray(r.league)&&r.league.length===3?r.league.map((v,i)=>whole(v,0,100,b.league[i])):b.league.slice(),
    race:{points:Array.isArray(r.race?.points)&&r.race.points.length?r.race.points.slice(0,20).map(v=>whole(v,0,1000,0)):b.race.points.slice(),bonus:whole(r.race?.bonus,0,10000,b.race.bonus)},
    dread:grp('dread',[['per',100000],['top',10000],['kill',10000]]),versus:grp('versus',[['clash',10000],['same',10000]]),quiz:grp('quiz',[['answer',10000],['round',10000]]),
    battleship:grp('battleship',[['sink',10000],['bonus',10000]]),prospect:grp('prospect',[['gold',10000],['silver',10000],['bronze',10000],['bonus',10000]]),chat:grp('chat',[['per',100],['cap',1000]]),mission:whole(r.mission,0,10000,b.mission)};
  if(out.dread.per<1)out.dread.per=1;return out;
}
const freshNight=(id=0,at=0)=>({id,startedAt:at,scores:zero(),pilots:{},games:[],chat:{},quiz:zero()});

export class SquadronWar{
  // members(): {key:{sq,name,platform,login}} from chat engagement. names(): {red,gold,blue}. say(text): chat. onChampions([{key,name,platform}]): medals.
  constructor({dataDir,members=()=>({}),names=()=>({red:'Red Wing',gold:'Gold Wing',blue:'Blue Wing'}),say=()=>{},onChampions=()=>{},now=()=>Date.now()}={}){
    this.dataDir=dataDir;this.file=dataDir?join(dataDir,'squadron-war.json'):'';this.members=members;this.names=names;this.say=say;this.onChampions=onChampions;this.now=now;this.saving=Promise.resolve();
    this.state={schema:1,settings:normalizeWar(),night:freshNight(),season:{id:'',league:zero(),nights:0,pilots:{}},all:zero(),leaders:{},history:{nights:[],seasons:[]},events:[],seq:0,missions:{},shownUntil:0};
  }
  async load(){if(!this.file)return this;try{const raw=JSON.parse(await readFile(this.file,'utf8'));if(raw?.schema===1){const f=this.state;this.state={...f,...raw,settings:normalizeWar(raw.settings||{}),night:{...freshNight(),...(raw.night||{})},season:{...f.season,...(raw.season||{})},all:{...zero(),...(raw.all||{})},history:{nights:raw.history?.nights||[],seasons:raw.history?.seasons||[]}};}}catch{}return this;}
  persist(){if(!this.file)return;const data=JSON.stringify(this.state);this.saving=this.saving.then(async()=>{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,data);await rename(tmp,this.file);}).catch(()=>{});}
  configure(input){this.state.settings=normalizeWar(input||{},this.state.settings);this.persist();return this.view();}
  get on(){return this.state.settings.enabled;}
  wing(key){const m=this.members()?.[key];return m&&WINGS.includes(m.sq)?m:null;}
  event(e){const ev={id:++this.state.seq,at:this.now(),...e};this.state.events=[...this.state.events.filter(x=>this.now()-x.at<10*60000),ev].slice(-40);return ev;}

  // ---- one game's result. entries: [{key,points,name?,platform?}] per pilot; opts.bonus goes to the wing with the highest counted total;
  // opts.extra: [{sq,points,label}] awards on top (the final blow). Returns the event, or null when no wing scored.
  award(game,title,entries,{bonus=0,bonusLabel='',extra=[],lines=[],test=false}={}){
    if(!this.on&&!test)return null;const s=this.state.settings,by={red:[],gold:[],blue:[]};
    for(const e of entries||[]){const m=test?{sq:e.sq,name:e.name,platform:e.platform}:this.wing(e.key);const p=Math.round(Number(e.points)||0);if(!m||p<=0)continue;by[m.sq].push({key:e.key,name:clean(e.name||m.name,40),platform:m.platform||e.platform||'',points:p});}
    const gains=zero(),counted=[];for(const k of WINGS){by[k].sort((a,b)=>b.points-a.points);for(const e of by[k].slice(0,s.bestCount)){gains[k]+=e.points;counted.push({...e,sq:k});}}
    const out=[...lines];let winner='';const best=Math.max(...WINGS.map(k=>gains[k]));
    if(best>0){const tops=WINGS.filter(k=>gains[k]===best);if(tops.length===1){winner=tops[0];if(bonus>0){gains[winner]+=bonus;out.unshift(this.names()[winner]+' '+(bonusLabel||'takes it')+' · +'+bonus);}}else out.unshift('Level at the top: no bonus');}
    for(const x of extra||[]){if(!WINGS.includes(x.sq)||!(x.points>0))continue;gains[x.sq]+=Math.round(x.points);out.push(clean(x.label,80)+' · +'+Math.round(x.points));}
    if(!WINGS.some(k=>gains[k]>0))return null;
    if(!test){const n=this.state.night;n.lastAt=this.now();for(const k of WINGS)n.scores[k]+=gains[k];for(const e of counted){const p=n.pilots[e.key]||(n.pilots[e.key]={sq:e.sq,name:e.name,platform:e.platform,points:0});p.sq=e.sq;p.name=e.name;p.points+=e.points;}
      n.games=[{at:this.now(),game,title:clean(title,60),gains,winner},...n.games].slice(0,60);this.persist();}
    return this.event({kind:'result',game,title:clean(title,60),gains,winner,lines:out.slice(0,3),scores:test?null:{...this.state.night.scores},test});
  }
  // ---- the games
  race(r){if(!r||r.practice||r.outcome!=='finished')return null;const pts=this.state.settings.race.points;
    return this.award('race','Slipstream race',(r.crewList||[]).filter(m=>m.place>0&&m.place<=pts.length).map(m=>({key:m.key,name:m.name,platform:m.platform,points:pts[m.place-1]})),{bonus:this.state.settings.race.bonus,bonusLabel:'takes the race'});}
  dread(r){if(!r||!Array.isArray(r.pilots))return null;const s=this.state.settings.dread,dmg=zero();for(const p of r.pilots){const m=this.wing(p.key);if(m)dmg[m.sq]+=Math.max(0,Number(p.damage)||0);}
    const killer=r.outcome==='victory'&&r.lastHit?.key?this.wing(r.lastHit.key):null;
    return this.award('dread','Dreadnought',r.pilots.map(p=>({key:p.key,name:p.name,platform:p.platform,points:Math.floor((Number(p.damage)||0)/s.per)})),{bonus:s.top,bonusLabel:'did the most damage',extra:killer?[{sq:killer.sq,points:s.kill,label:'Final blow: '+killer.name+' of '+this.names()[killer.sq]}]:[]});}
  // Versus: players are Twitch logins. A clash is two pilots from different wings.
  versus(event){if(!event||event.demo||event.type!=='finish'||event.cancelled||event.winner===null||event.winner===undefined)return null;const find=p=>{const login=String(p?.login||p?.name||'').toLowerCase();if(!login)return null;for(const [key,m] of Object.entries(this.members()||{}))if(m.platform==='twitch'&&String(m.login||'').toLowerCase()===login)return {key,...m};return null;};
    const w=find(event.players?.[event.winner]),l=find(event.players?.[1-event.winner]);if(!w)return null;const s=this.state.settings.versus,clash=!!l&&l.sq!==w.sq,points=clash?s.clash:s.same;
    return this.award('versus',clash?'Versus clash':'Versus',[{key:w.key,name:w.name,platform:'twitch',points}],{lines:[clash?w.name+' beats '+l.name+' of '+this.names()[l.sq]:w.name+' wins']});}
  quizAnswer(who){if(!this.on||!who?.key)return;const m=this.wing(who.key);if(!m)return;const n=this.state.night,p=this.state.settings.quiz.answer;if(p<=0)return;n.lastAt=this.now();n.quiz[m.sq]+=1;n.scores[m.sq]+=p;
    const pl=n.pilots[who.key]||(n.pilots[who.key]={sq:m.sq,name:clean(who.name||m.name,40),platform:m.platform,points:0});pl.points+=p;const gains=zero();gains[m.sq]=p;this.event({kind:'result',game:'quiz',title:'Bridge Quiz',gains,winner:m.sq,lines:[clean(who.name||m.name,40)+' answers for '+this.names()[m.sq]],scores:{...n.scores},small:true});this.persist();}
  quizRound(){if(!this.on)return null;const n=this.state.night,q=n.quiz,best=Math.max(...WINGS.map(k=>q[k]));n.quiz=zero();if(best<=0)return null;const tops=WINGS.filter(k=>q[k]===best),b=this.state.settings.quiz.round;
    if(tops.length!==1||b<=0){this.persist();return null;}const gains=zero();gains[tops[0]]=b;n.scores[tops[0]]+=b;n.games=[{at:this.now(),game:'quiz',title:'Bridge Quiz round',gains,winner:tops[0]},...n.games].slice(0,60);this.persist();
    return this.event({kind:'result',game:'quiz',title:'Bridge Quiz round',gains,winner:tops[0],lines:[this.names()[tops[0]]+' wins the round · +'+b],scores:{...n.scores}});}
  battleship(r){if(!r||r.practice)return null;const s=this.state.settings.battleship;
    return this.award('battleship','Battleship',(r.crewList||[]).map(m=>({key:m.key,name:m.name,platform:m.platform,points:(Number(m.sinks)||0)*s.sink})),{bonus:r.outcome==='victory'?s.bonus:0,bonusLabel:'sank the most'});}
  prospect(r){if(!r||r.practice)return null;const s=this.state.settings.prospect,each=s[r.grade]||0;if(!each)return null;
    return this.award('prospect','Prospect Run',(r.crewList||[]).map(m=>({key:m.key,name:m.name,platform:m.platform,points:each})),{bonus:s.bonus,bonusLabel:'brought home the richest haul'});}
  // Background scoring: quiet, no card on screen.
  chat(key){if(!this.on)return;const m=this.wing(key);if(!m)return;const s=this.state.settings.chat,n=this.state.night,c=n.chat[key]||0;if(s.per<=0||c>=s.cap)return;n.chat[key]=c+1;n.scores[m.sq]+=s.per;n.lastAt=this.now();this.dirty=true;}
  missions(counts){if(!this.on)return;const seen=this.state.missions,p=this.state.settings.mission;let changed=false;
    for(const [key,n] of Object.entries(counts||{})){const before=seen[key];seen[key]=n;if(before===undefined)continue;const d=n-before,m=d>0?this.wing(key):null;if(m&&p>0){this.state.night.scores[m.sq]+=d*p;changed=true;}}
    if(changed)this.persist();}
  called(title){if(!this.on||this.state.settings.show==='off')return null;const crew=zero();for(const m of Object.values(this.members()||{}))if(WINGS.includes(m.sq))crew[m.sq]++;return this.event({kind:'called',title:clean(title,40),crew});}

  // ---- nights, the league and seasons
  standings(scores){return WINGS.map(k=>({id:k,name:this.names()[k],score:scores[k]||0})).sort((a,b)=>b.score-a.score||WINGS.indexOf(a.id)-WINGS.indexOf(b.id));}
  // Follows the stream chat engagement is in: a new stream settles the night before it.
  // A stream id that changes while the wings are still scoring (the per-stream counters reset by hand) is the same night.
  stream(id){const n=this.state.night;if(!id||n.id===id)return null;if(n.id&&this.now()-(n.lastAt||n.startedAt||0)<2*3600000){n.id=id;this.persist();return null;}let res=null;if(n.id&&WINGS.some(k=>n.scores[k]>0))res=this.settle({card:false});this.state.night=freshNight(id,this.now());this.persist();
    if(res)this.event({kind:'night',last:true,...res});return res;}
  settle({card=true}={}){const st=this.state,n=st.night,order=this.standings(n.scores);if(!order.some(x=>x.score>0))throw new Error('No wing has scored yet tonight.');
    this.rollSeason(n.startedAt||this.now());const lp=st.settings.league,rows=[];let place=0;
    order.forEach((x,i)=>{if(i>0&&x.score<order[i-1].score)place=i;const pts=x.score>0?lp[place]||0:0;st.season.league[x.id]+=pts;st.all[x.id]+=x.score;rows.push({id:x.id,name:x.name,score:x.score,league:pts,total:st.season.league[x.id]});});
    const leaders={};for(const k of WINGS){const top=Object.values(n.pilots).filter(p=>p.sq===k).sort((a,b)=>b.points-a.points)[0];if(top)leaders[k]={name:top.name,platform:top.platform,points:top.points};}
    st.leaders=leaders;for(const [key,p] of Object.entries(n.pilots))if(p.points>0)st.season.pilots[key]={sq:p.sq,name:p.name,platform:p.platform};
    st.season.nights++;const tie=order.length>1&&order[0].score===order[1].score,winner=tie?'':order[0].id;
    const res={at:this.now(),winner,rows,leader:winner?leaders[winner]||null:null,games:n.games.length};st.history.nights=[res,...st.history.nights].slice(0,60);
    st.night=freshNight(n.id,this.now());st.night.settled=true;this.persist();
    if(st.settings.announce)try{this.say('🛡 Squadron war: '+(winner?this.names()[winner]+' wins the night':'the night ends level')+' · '+rows.map(r=>r.name+' '+r.score.toLocaleString('en-US')).join(' · ')+'. League: '+this.standings(st.season.league).map(x=>x.name+' '+x.score).join(' · ')+'.');}catch{}
    if(card)this.event({kind:'night',...res});return res;}
  rollSeason(at){const st=this.state,id=seasonOf(at);if(st.season.id===id)return null;let done=null;
    if(st.season.id&&WINGS.some(k=>st.season.league[k]>0)){const table=this.standings(st.season.league),tie=table[0].score===table[1].score,champion=tie?'':table[0].id;
      done={season:st.season.id,table,champion,nights:st.season.nights,at:this.now()};st.history.seasons=[done,...st.history.seasons].slice(0,36);
      if(champion){const winners=Object.entries(st.season.pilots).filter(([,p])=>p.sq===champion).map(([key,p])=>({key,name:p.name,platform:p.platform}));try{this.onChampions(winners,done);}catch{}
        if(st.settings.announce)try{this.say('🏆 Squadron war: '+this.names()[champion]+' are the season champions with '+table[0].score+' league points. Every pilot who scored for them earns the Squadron Champion medal.');}catch{}}
      this.event({kind:'season',...done});}
    st.season={id,league:zero(),nights:0,pilots:{}};this.persist();return done;}
  tick(){if(this.dirty){this.dirty=false;this.persist();}if(this.on&&this.state.season.id&&seasonOf(this.now())!==this.state.season.id&&!WINGS.some(k=>this.state.night.scores[k]>0))this.rollSeason(this.now());}
  showFor(seconds){this.state.shownUntil=seconds>0?this.now()+seconds*1000:0;return this.state.shownUntil;}
  test(){const pick=()=>WINGS[Math.floor(Math.random()*3)],names=['OrbitOtter','IonWake','NebulaKnight','AuroraFox','LunarScout','CometCass'];
    return this.award('race','Slipstream race (test)',[25,18,15,12,10,8].map((points,i)=>({sq:pick(),name:names[i],platform:'twitch',points})),{bonus:this.state.settings.race.bonus,bonusLabel:'takes the race',test:true});}
  resetNight(){this.state.night=freshNight(this.state.night.id,this.now());this.persist();return this.view();}
  line(){const n=this.state.night;return 'Tonight: '+this.standings(n.scores).map(x=>x.name+' '+x.score.toLocaleString('en-US')).join(' · ')+'. League: '+this.standings(this.state.season.league).map(x=>x.name+' '+x.score).join(' · ')+'.';}

  // ---- what the overlay, the control page and the website read
  overlay({busy=''}={}){const st=this.state,s=st.settings,now=this.now(),events=st.events.filter(e=>now-e.at<90000),recent=events.some(e=>now-e.at<45000);
    const show=s.enabled&&s.show!=='off'&&(s.show==='always'||!!busy||recent||now<st.shownUntil);
    // 3.24.1: with "show" off nothing at all goes to the stream: the score pop-ups and result cards used to slip through
    return {on:s.enabled,show,names:this.names(),scores:{...st.night.scores},league:{...st.season.league},leaders:st.leaders,events:s.enabled&&s.show!=='off'?events:[]};}
  // voyagercommand.com: the three tables, last night's result and each wing's leader (names only)
  share(){const st=this.state,rows=s=>this.standings(s).map(({id,name,score})=>({id,name,score})),last=st.history.nights[0];
    return {season:st.season.id||seasonOf(this.now()),nights:st.season.nights,night:rows(st.night.scores),league:rows(st.season.league),all:rows(st.all),
      last:last?{at:last.at,winner:last.winner,rows:last.rows.map(r=>({id:r.id,name:r.name,score:r.score,league:r.league}))}:null,
      leaders:Object.fromEntries(Object.entries(st.leaders||{}).map(([k,v])=>[k,{name:v.name,platform:v.platform}])),champions:st.history.seasons.slice(0,6).map(x=>({season:x.season,champion:x.champion}))};}
  view(){const st=this.state,crew=zero();for(const m of Object.values(this.members()||{}))if(WINGS.includes(m.sq))crew[m.sq]++;
    return {settings:st.settings,defaults:WAR_DEFAULTS,names:this.names(),crew,night:{id:st.night.id,scores:st.night.scores,games:st.night.games.slice(0,12),table:this.standings(st.night.scores)},season:{id:st.season.id||seasonOf(this.now()),league:st.season.league,nights:st.season.nights,table:this.standings(st.season.league)},
      all:st.all,leaders:st.leaders,history:{nights:st.history.nights.slice(0,8),seasons:st.history.seasons.slice(0,6)}};}
}
