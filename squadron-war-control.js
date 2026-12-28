/* Voyager Control > Chat engagement > Squadron war (3.20.0). Scores, buttons and settings for /api/squadron-war. */
(()=>{'use strict';
const $=id=>document.getElementById(id),hosted=location.protocol==='http:'&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;};
const COL={red:'#ff6b7a',gold:'#f2cd73',blue:'#6fb0ff'};let token='',view=null,dirty=false;
const say=(text,bad)=>{const n=$('notice');if(!n)return;n.hidden=!text;n.textContent=text||'';n.dataset.state=bad?'error':'ok';};
async function api(path,body){if(!token)token=(await(await fetch('/api/admin')).json()).token;
  const r=await fetch(path,{method:body?'POST':'GET',headers:{'X-Voyager-Token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||'Voyager answered '+r.status);return d;}
function table(title,rows,unit){const box=el('div');box.style.cssText='border:1px solid rgba(151,223,255,.16);border-radius:12px;padding:10px 12px';box.append(el('div','eyebrow',title));
  for(const r of rows){const line=el('div');line.style.cssText='display:flex;justify-content:space-between;gap:10px;margin-top:6px;font-weight:600';const n=el('span','',r.name);n.style.color=COL[r.id]||'';line.append(n,el('span','',r.score.toLocaleString()+(unit||'')));box.append(line);}return box;}
function fill(){const s=view.settings,f=$('war-form'),set=(n,v)=>{const i=f.elements[n];if(!i)return;if(i.type==='checkbox')i.checked=!!v;else i.value=v;};
  set('enabled',s.enabled);set('show',s.show);set('announce',s.announce);set('bestCount',s.bestCount);set('raceBonus',s.race.bonus);set('dreadPer',s.dread.per);set('dreadTop',s.dread.top);set('dreadKill',s.dread.kill);
  set('versusClash',s.versus.clash);set('versusSame',s.versus.same);set('quizAnswer',s.quiz.answer);set('quizRound',s.quiz.round);set('shipSink',s.battleship.sink);set('shipBonus',s.battleship.bonus);
  set('prosGold',s.prospect.gold);set('prosSilver',s.prospect.silver);set('prosBronze',s.prospect.bronze);set('prosBonus',s.prospect.bonus);set('chatPer',s.chat.per);set('chatCap',s.chat.cap);set('mission',s.mission);set('league',s.league.join(', '));}
function read(){const f=$('war-form'),v=n=>f.elements[n].value,num=n=>Number(v(n)),league=v('league').split(/[,\s/]+/).filter(Boolean).map(Number);
  if(league.length!==3||league.some(x=>!Number.isFinite(x)))throw new Error('League points need three numbers, for example 3, 1, 0.');
  return {enabled:f.elements.enabled.checked,show:v('show'),announce:f.elements.announce.checked,bestCount:num('bestCount'),league,race:{points:view.settings.race.points,bonus:num('raceBonus')},dread:{per:num('dreadPer'),top:num('dreadTop'),kill:num('dreadKill')},
    versus:{clash:num('versusClash'),same:num('versusSame')},quiz:{answer:num('quizAnswer'),round:num('quizRound')},battleship:{sink:num('shipSink'),bonus:num('shipBonus')},prospect:{gold:num('prosGold'),silver:num('prosSilver'),bronze:num('prosBronze'),bonus:num('prosBonus')},chat:{per:num('chatPer'),cap:num('chatCap')},mission:num('mission')};}
function render(){if(!view)return;const t=$('war-tables');t.textContent='';const name=id=>view.names[id]||id;
  t.append(table('Tonight',view.night.table),table('Season '+view.season.id+' · '+view.season.nights+' night'+(view.season.nights===1?'':'s'),view.season.table,' pts'),table('All time',['red','gold','blue'].map(id=>({id,name:name(id),score:view.all[id]||0})).sort((a,b)=>b.score-a.score)),
    table('Pilots enlisted',['red','gold','blue'].map(id=>({id,name:name(id),score:view.crew[id]||0}))));
  const pill=$('war-pill'),lead=view.night.table[0];pill.dataset.state=view.settings.enabled?'ok':'wait';pill.textContent=!view.settings.enabled?'Off':lead&&lead.score>0?lead.name+' leads tonight':'No scores yet tonight';
  const g=$('war-games');g.textContent='';if(view.night.games.length){g.append(el('b','','Tonight\'s games: '));g.append(document.createTextNode(view.night.games.map(x=>x.title+' ('+['red','gold','blue'].filter(k=>x.gains[k]).map(k=>name(k).split(' ')[0]+' +'+x.gains[k]).join(', ')+')').join(' · ')));}
  const last=view.history.nights[0];if(last){g.append(el('br'),document.createTextNode('Last night settled: '+(last.winner?name(last.winner)+' won':'level')+' ('+last.rows.map(r=>r.name+' '+r.score.toLocaleString()).join(', ')+').'));}
  if(!dirty)fill();}
async function load(){if(!hosted){$('war-pill').textContent='Open inside Voyager';return;}try{view=await api('/api/squadron-war');render();}catch(e){$('war-pill').textContent='Not loaded';}}
const act=(id,path,body,done,ask)=>{$(id).onclick=async()=>{if(ask&&!confirm(ask))return;try{view={...view,...await api(path,body||{})};render();say(done);}catch(e){say(e.message,true);}};};
act('war-settle','/api/squadron-war/settle',{},'Night settled: the winner is on stream and in chat.','Settle tonight\'s squadron war now? League points are paid and tonight\'s scores start again from zero.');
act('war-show','/api/squadron-war/show',{seconds:60},'Scoreboard on stream for 60 seconds.');
act('war-test','/api/squadron-war/test',{},'Test result sent to the stream. It does not change any score.');
act('war-reset','/api/squadron-war/reset-night',{},'Tonight\'s scores cleared.','Clear tonight\'s squadron scores? The league and all-time totals are not touched.');
$('war-form').addEventListener('input',()=>{dirty=true;});
$('war-save').onclick=async()=>{try{view={...view,...await api('/api/squadron-war/settings',read())};dirty=false;render();say('Squadron war settings saved.');}catch(e){say(e.message,true);}};
load();setInterval(()=>{if(!dirty&&hosted)load();},10000);
})();
