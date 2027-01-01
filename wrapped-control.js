/* Voyager Control > Stream awards > Voyager Wrapped (3.23.0). */
(()=>{'use strict';
const $=id=>document.getElementById(id),hosted=location.protocol==='http:'&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname);if(!$('wrapped-card'))return;
const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;},n=v=>Math.round(Number(v||0)).toLocaleString();
let token='',view=null,busy=false;
const note=(text,bad)=>{const p=$('wrapped-note');p.textContent=text;p.style.color=bad?'#ff9a9a':'';};
async function api(path,body){if(!token)token=(await(await fetch('/api/admin')).json()).token;
  const r=await fetch(path,{method:body?'POST':'GET',headers:{'X-Voyager-Token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||'Voyager answered '+r.status);return d;}
function render(){if(!view)return;const d=view.data||{},pill=$('wrapped-pill');pill.textContent=view.playing?(view.practice?'Practice on screen':'On screen'):'Ready · about '+Math.round((view.seconds||0)/60*10)/10+' min';pill.dataset.state=view.playing?'ok':'wait';$('wrapped-stop').hidden=!view.playing;
  const t=$('wrapped-table');t.textContent='';const h=el('tr');for(const [c,cls] of [['Award',''],['Winner',''],['',''],['2nd',''],['3rd','']])h.append(el('th',cls,c));t.append(h);
  for(const a of d.awards||[]){const r=el('tr',a.final?'first':'');r.append(el('td','',a.title+(a.final?' of the year':'')),el('td','',a.rows[0]?.name||''),el('td','',a.rows[0]?.text||''),el('td','',a.rows[1]?a.rows[1].name+' · '+n(a.rows[1].value):''),el('td','',a.rows[2]?a.rows[2].name+' · '+n(a.rows[2].value):''));t.append(r);}
  if(d.squadron){const r=el('tr');const td=el('td','','Squadron of the year');r.append(td);const x=el('td','',d.squadron.line);x.colSpan=4;r.append(x);t.append(r);}
  const hb=$('wrapped-honours'),hn=$('wrapped-honours-note'),hr=view.honours;if(hb){hb.hidden=!!hr;if(hr)hn.textContent='Added to the winners\' cards on '+new Date(hr.at).toLocaleDateString([], {day:'numeric',month:'long',year:'numeric'})+': '+hr.winners.map(w=>w.title+' '+(d.year||'')+' — '+w.name+(w.ok?'':' (not found in the medal records, not added)')).join(' · ')+'.';}
  $('wrapped-numbers').textContent=[...(d.numbers||[]).map(x=>n(x.value)+' '+x.label.toLowerCase()),...(d.games||[]).map(x=>n(x.value)+' '+x.label.toLowerCase())].join(' · ');}
async function load(){if(!hosted)return;try{view=await api('/api/wrapped');render();}catch(e){note(e.message,true);}}
async function play(practice){if(busy)return;busy=true;try{view=await api('/api/wrapped/play',{practice});note(practice?'Practice is playing here and on the OBS source, with invented names.':'Voyager Wrapped is playing on stream.');render();}catch(e){note(e.message,true);}busy=false;}
$('wrapped-play').onclick=()=>play(false);$('wrapped-practice').onclick=()=>play(true);
$('wrapped-stop').onclick=async()=>{try{await api('/api/wrapped/stop',{});note('Stopped.');await load();}catch(e){note(e.message,true);}};
let armed=0;if($('wrapped-honours'))$('wrapped-honours').onclick=async()=>{const b=$('wrapped-honours');if(Date.now()-armed>8000){armed=Date.now();b.textContent='Press again to give the '+(view?.data?.year||'')+' award medals to the winners shown above';setTimeout(()=>{if(Date.now()-armed>=8000)b.textContent='Add the awards to the winners\' membership cards';},8200);return;}
  armed=0;if(busy)return;busy=true;try{view=await api('/api/wrapped/honours',{confirm:'AWARD'});note('The award medals are on the winners\' cards.');render();}catch(e){note(e.message,true);}busy=false;};
$('wrapped-url').textContent=location.origin+'/control/Voyager_Wrapped_Overlay.html';
const fit=()=>{$('wrapped-preview').style.transform='scale('+($('wrapped-frame').clientWidth/1920)+')';};new ResizeObserver(fit).observe($('wrapped-frame'));fit();
load();setInterval(()=>{if(!document.hidden&&!busy)load();},5000);
})();
