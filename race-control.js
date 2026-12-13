/* Voyager Control > Slipstream Race (3.7.0). */
(()=>{'use strict';
const $=id=>document.getElementById(id),hosted=location.protocol==='http:'&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;};
let token='',view=null,editing=false;
const notice=(text,bad)=>{const n=$('notice');n.hidden=!text;n.textContent=text||'';n.dataset.state=bad?'error':'ok';};
async function api(path,body){
  if(!token)token=(await(await fetch('/api/admin')).json()).token;
  const r=await fetch(path,{method:body?'POST':'GET',headers:{'X-Voyager-Token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||'Voyager answered '+r.status);return d;
}
const ago=t=>{const s=Math.round((Date.now()-t)/1000);return s<60?'just now':s<3600?Math.round(s/60)+' min ago':s<86400?Math.round(s/3600)+' h ago':new Date(t).toLocaleDateString([],{day:'numeric',month:'short'});};
const mmss=ms=>{const t=Math.max(0,Math.ceil(ms/1000));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};
const NUMS=['tickets','bitsTickets','giftTickets','winnerTickets','winnerPoints','lobbySeconds','raceSeconds','cooldownSeconds'];
function fill(){const f=$('settings-form'),s=view.settings;f.announce.checked=s.announce;for(const k of NUMS)f[k].value=s[k];}
function render(){
  const r=view.race,s=view.settings,left=Math.ceil((view.cooldownLeft||0)/1000),pill=$('state-pill');
  pill.dataset.state=r?'ok':s.enabled?'wait':'error';pill.textContent=r?(r.practice?'Practice · ':'')+({lobby:'Grid forming',race:'Racing',result:'Result'}[r.phase]):!s.enabled?'Off':left?'Cooling down '+left+'s':'Ready';
  const pw=$('power');pw.setAttribute('aria-pressed',String(s.enabled));pw.lastChild.textContent=s.enabled?'Game on':'Game off';
  $('start').hidden=$('practice').hidden=!!r;$('stop').hidden=!r;$('start').disabled=$('practice').disabled=!s.enabled||left>0;
  for(const id of ['st-free','st-bits','st-gift'])$(id).dataset.on=String(!!r&&r.phase==='race');
  const now=$('now');now.textContent='';
  if(!r)now.append(document.createTextNode(s.enabled?(left?'Cooling down: '+left+' seconds until the next race.':'Press Start a race. The grid forms and chat has '+s.lobbySeconds+' seconds to line up with !race.'):'Slipstream Race is switched off. !race does nothing and the overlay stays hidden. Press Game off in the header to turn it back on.'));
  else if(r.phase==='lobby')now.append(el('b','',r.racers+' on the grid'),document.createTextNode(' · the race starts in '+Math.max(0,Math.ceil((r.phaseEndsAt-view.serverAt)/1000))+' s.'));
  else if(r.phase==='race'){const L=r.lanes[0];now.append(el('b','',L?'Leading: '+L.name+' ('+Math.floor(L.p*100)+'%)':'Racing'),document.createTextNode(' · '+r.racers+' racer'+(r.racers===1?'':'s')+' · '+mmss(view.serverAt-r.phaseAt)+' on the clock'+(r.finished?' · '+r.finished+' finished':'')));}
  else if(r.result){const x=r.result;now.append(el('b','',x.winner?'Winner: '+x.winner.name:'Nobody lined up'),document.createTextNode(x.winner?' · '+x.racers+' racer'+(x.racers===1?'':'s')+' · '+(x.practice?'practice race, no tickets':x.tickets+' ticket'+(x.tickets===1?'':'s')+' each'+(x.winnerTotal?', winner '+x.winnerTotal:'')+(x.cheered?', '+x.cheered+' cheered (+'+x.bitsTickets+')':'')+(x.gifted?', '+x.gifted+' gifted (+'+x.giftTickets+')':'')):''));}
  const st=$('stats'),x=view.stats;st.textContent='';for(const [k,v] of [['Races',x.races],['Racers in all',x.racers],['Boosts used',x.boosts],['Hazards',x.hazards]]){const d=el('div','pr-st');d.append(el('small','',k),el('b','',String(v)));st.append(d);}
  const H=$('history');H.textContent='';if(!view.history.length)H.append(el('li','muted','No races yet. A practice race is a good first try.'));
  for(const g of view.history){const li=el('li');li.append(el('span','',(g.winner?g.winner.name+' won':'No racers')+' · '+g.racers+' racer'+(g.racers===1?'':'s')+' · '+mmss((g.seconds||0)*1000)+' · '+(g.hazards||0)+' hazard'+(g.hazards===1?'':'s')+(g.tickets?' · '+g.tickets+' ticket'+(g.tickets===1?'':'s')+' each':'')),el('small','',ago(g.at)));H.append(li);}
  const tg=view.ticketGrants||{},ta=view.ticketAction||{},tp=$('tix-pill'),okAction=ta.state==='found';
  tp.dataset.state=!view.connected?'error':okAction?'ok':'error';tp.textContent=!view.connected?'Streamer.bot is not connected':okAction?'Ready to hand out tickets':'Ticket Giveaway action: '+(ta.state||'not found');
  const gl=$('grants');gl.textContent='';const rows=[...(tg.waiting||[]).map(j=>({...j,status:'waiting'})),...(tg.history||[])].filter(j=>String(j.id).startsWith('race-')).slice(0,5);
  if(!rows.length)gl.append(el('li','muted','No tickets handed out by Slipstream Race yet.'));
  for(const j of rows){const li=el('li');li.append(el('span','',(j.status==='waiting'?'Waiting to grant ':j.status+': ')+(j.tickets||0)+' tickets across '+(j.accounts||0)+' racer'+(j.accounts===1?'':'s')+(j.message?' · '+j.message:'')),el('small','',ago(j.at)));gl.append(li);}
  $('overlay-url').textContent='http://127.0.0.1:'+location.port+'/control/Voyager_Race_Overlay.html';
  if(!editing)fill();
}
async function load(){if(!hosted){$('not-hosted').hidden=false;return;}try{view=await api('/api/race');render();}catch(e){notice(e.message,true);}}
async function act(path,body,done){try{view={...view,...await api(path,body)};if(done){const off=/\/start$/.test(path)&&view.connected===false;notice(done+(off?' Streamer.bot is NOT connected: chat commands will not be heard and no tickets can be given. Start Streamer.bot, then call this off and start again.':''),off);}render();}catch(e){notice(e.message,true);}}
$('start').onclick=()=>act('/api/race/start',{},'Race started. The grid is forming on screen.');
$('practice').onclick=()=>act('/api/race/start',{practice:true},'Practice race started: nothing is paid or counted.');
$('power').onclick=()=>{const on=!view.settings.enabled;act('/api/race/settings',{enabled:on},on?'Slipstream Race is on.':'Slipstream Race is off'+(view.race?' and the race was called off':'')+'.');};
$('stop').onclick=()=>act('/api/race/stop',{},'Race called off. Nothing was paid.');
$('settings-form').addEventListener('input',()=>{editing=true;});
$('save').onclick=async()=>{const f=$('settings-form'),b={announce:f.announce.checked};for(const k of NUMS)b[k]=Number(f[k].value);try{view={...view,...await api('/api/race/settings',b)};editing=false;notice('Settings saved.');render();}catch(e){notice(e.message,true);}};
$('copy-url').onclick=async()=>{try{await navigator.clipboard.writeText($('overlay-url').textContent);notice('Address copied. Paste it into an OBS Browser source, 1920 × 1080.');}catch{notice('Select the address and copy it.',true);}};
const fit=()=>{const f=$('frame');$('preview').style.transform='scale('+(f.clientWidth/1920)+')';};new ResizeObserver(fit).observe($('frame'));fit();
load();setInterval(()=>{if(!document.hidden)load();},1500);
})();
