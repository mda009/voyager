/* Voyager Control > Stream awards (2.57.0). */
(()=>{'use strict';
const $=id=>document.getElementById(id),hosted=location.protocol==='http:'&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;};
let token='',view=null,editing=false,busy=false;
const notice=(text,bad)=>{const n=$('notice');n.hidden=!text;n.textContent=text||'';n.dataset.state=bad?'error':'ok';};
async function api(path,body){
  if(!token)token=(await(await fetch('/api/admin')).json()).token;
  const r=await fetch(path,{method:body?'POST':'GET',headers:{'X-Voyager-Token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||'Voyager answered '+r.status);return d;
}
const n=v=>Number(v||0).toLocaleString(),time=t=>new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
function table(id,rows,unit){const t=$(id);t.textContent='';const h=el('tr');for(const [c,cls] of [['#',''],['Member',''],[unit,'n']]){const th=el('th',cls,c);h.append(th);}t.append(h);
  if(!rows.length){const r=el('tr'),td=el('td','','Nothing yet this stream.');td.colSpan=3;r.append(td);t.append(r);return;}
  for(const x of rows){const r=el('tr',x.rank===1?'first':'');r.append(el('td','',String(x.rank)),el('td','',x.name),el('td','n',n(x.value)));t.append(r);}}
async function play(kind,game){if(busy)return;busy=true;try{const d=await api('/api/awards/play',{kind,game:game||'',preview:$('sample').checked});view={...view,...d};notice(kind==='all'?'The show is running.':'Playing.');}catch(e){notice(e.message,true);}busy=false;render();}
function button(cls,title,line,none,on){const b=el('button',cls+(none?' none':''));b.type='button';b.append(el('b','',title),el('small','',line));b.onclick=on;return b;}
function renderHall(){const box=$('hall'),list=view?.hall||[];if(!box)return;box.textContent='';$('hall-pill').textContent=list.length?list.length+' stream'+(list.length===1?'':'s')+' listed':'Nothing yet';$('hall-pill').dataset.state=list.length?'ok':'wait';
  for(const st of list){const row=el('div','aw-hall'),b=el('button','danger','Remove');b.type='button';row.style.cssText='display:flex;gap:12px;align-items:center;justify-content:space-between;padding:8px 0;border-top:1px solid rgba(151,223,255,.12)';
    row.append(el('span','',new Date(st.start).toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'})+' · '+st.awards.map(a=>(a.kind==='game'?a.label:a.title)+': '+(a.rows[0]?.name||'')).join(' · ')),b);
    b.onclick=async()=>{if(!confirm('Remove this stream from the website list?'))return;try{view={...view,...await api('/api/awards/hall/remove',{start:st.start})};notice('Removed. The website follows within a minute.');render();}catch(e){notice(e.message,true);}};box.append(row);}}
function render(){
  if(!view)return;try{renderHall();}catch{}const st=view.standings||{},s=view.settings,show=view.show,sample=$('sample').checked;
  const pill=$('state-pill');pill.textContent=show?(show.preview?'Practice: ':'On screen: ')+show.title+(view.queued?.length?' · '+view.queued.length+' to come':''):'Ready';pill.dataset.state=show?'ok':'wait';$('stop').hidden=!show&&!(view.queued||[]).length;
  const w=st.window;$('window-note').textContent=st.error?st.error:w?(w.from==='ledger'?'This stream: since '+time(w.start+5*60000):'No stream found in the Points Ledger: showing the last 8 hours'):'';
  const box=$('buttons');box.textContent='';const p=st.points?.rows||[],t=st.tickets?.rows||[];
  box.append(button('primary','🏆 Stream MVP · points',p[0]?p[0].name+' leads with '+n(p[0].value)+' points':'Nobody has earned points this stream yet',!p.length&&!sample,()=>play('points')),
    button('primary','👀 Viewer of the Stream · watch time',(st.watch?.rows||[])[0]?st.watch.rows[0].name+' leads with '+st.watch.rows[0].note.replace(' watched',''):'No watch time recorded this stream yet',!(st.watch?.rows||[]).length&&!sample,()=>play('watch')),
    button('primary','🎟 Ticket Champion · game tickets',t[0]?t[0].name+' leads with '+n(t[0].value)+' tickets':'No game tickets won this stream yet',!t.length&&!sample,()=>play('tickets')));
  for(const g of view.games){const r=st.games?.[g.key],x=r?.rows?.[0];box.append(button('',g.label+' · '+g.title,x?(g.key==='raffle'?r.rows.length+' winning ticket'+(r.rows.length===1?'':'s')+': '+r.rows.slice(0,3).map(y=>y.name).join(', ')+(r.rows.length>3?'…':''):x.name+' ('+x.value+')'+(r.rows[1]?' · then '+r.rows[1].name:'')):r?.played?'Played '+r.played+' time'+(r.played===1?'':'s')+', no winner on record':'Not played this stream',!x&&!sample,()=>play('game',g.key)));}
  table('points-table',p,'Points');table('tickets-table',t,'Tickets');
  $('points-pill').textContent=st.points?n(st.points.total)+' to '+n(st.points.players):'—';$('tickets-pill').textContent=st.tickets?n(st.tickets.total)+' to '+n(st.tickets.players):'—';
  $('points-note').textContent=(s.support?'All points earned this stream except membership purchases.':'Points from taking part: watch time, missions, muster, quiz, game bonuses and first words. Points from subs, bits and gifted subs are left out (change this in the settings).')+(w&&w.from!=='ledger'?' The Points Ledger folder could not be read on this PC, so there is no points leaderboard.':'');
  if(!editing){const f=$('settings-form');f.top.value=s.top;f.boardSeconds.value=s.boardSeconds;f.gameSeconds.value=s.gameSeconds;f.support.checked=s.support;f.announce.checked=s.announce;}
}
async function load(){if(!hosted){$('not-hosted').hidden=false;return;}try{view=await api('/api/awards');render();}catch(e){notice(e.message,true);}}
$('all').onclick=()=>play('all');
$('stop').onclick=async()=>{try{view={...view,...await api('/api/awards/stop',{})};notice('Stopped.');render();}catch(e){notice(e.message,true);}};
$('sample').onchange=render;
$('settings-form').oninput=()=>{editing=true;};
$('save').onclick=async()=>{const f=$('settings-form');try{view={...view,...await api('/api/awards/settings',{top:Number(f.top.value),boardSeconds:Number(f.boardSeconds.value),gameSeconds:Number(f.gameSeconds.value),support:f.support.checked,announce:f.announce.checked})};editing=false;notice('Settings saved.');await load();}catch(e){notice(e.message,true);}};
$('overlay-url').textContent=location.origin+'/control/Voyager_Awards_Overlay.html';
for(const b of document.querySelectorAll('[data-copy]'))b.onclick=async()=>{try{await navigator.clipboard.writeText($(b.dataset.copy).textContent);notice('Address copied. Paste it into an OBS Browser source.');}catch{notice('Select the address and copy it.',true);}};
const fit=()=>{$('preview').style.transform='scale('+($('frame').clientWidth/1920)+')';};new ResizeObserver(fit).observe($('frame'));fit();
load();setInterval(()=>{if(!document.hidden&&!busy)load();},3000);
})();
