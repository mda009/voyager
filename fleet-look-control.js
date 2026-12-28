/* Voyager Control > Support alerts > How the alert sits on stream (3.17.0).
   Loads and saves the look of the slim alert line (/api/fleet/look) and shows unsaved changes in the preview straight away. */
(()=>{'use strict';
const $=id=>document.getElementById(id),hosted=/^https?:$/.test(location.protocol),state=$('look-state');let token='',dirty=false;
const BOOL=['sound','tick','fold','messages','points','subathon','fireworks'],TIER=['gift','bits','raid'];
function read(){const n=id=>Number($(id).value);const look={style:$('look-style').value,pos:$('look-pos').value,align:$('look-align').value,size:n('look-size'),hold:n('look-hold'),exit:$('look-exit').value,big:{},huge:{}};
  for(const k of BOOL)look[k]=$('look-'+k).checked;for(const k of TIER){look.big[k]=n('look-big-'+k);look.huge[k]=n('look-huge-'+k);}return look;}
function fill(look){$('look-style').value=look.style||'glass';$('look-pos').value=look.pos;$('look-align').value=look.align;$('look-size').value=look.size;$('look-hold').value=look.hold;$('look-exit').value=look.exit;
  for(const k of BOOL)$('look-'+k).checked=look[k]!==false;for(const k of TIER){$('look-big-'+k).value=look.big[k];$('look-huge-'+k).value=look.huge[k];}outs();}
function outs(){$('look-size-out').textContent=Number($('look-size').value).toFixed(1)+'×';$('look-hold-out').textContent=$('look-hold').value+' s';}
function show(){$('visual')?.contentWindow?.postMessage({type:'voyager.fleet.look',look:read()},'*');}
async function api(body){if(!token)token=(await(await fetch('/api/admin')).json()).token;
  const r=await fetch('/api/fleet/look',{method:body?'POST':'GET',headers:{'X-Voyager-Token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||'Voyager answered '+r.status);return d;}
async function load(){if(!hosted){state.textContent='Open this page inside Voyager to change the look.';return;}
  try{const d=await api();fill(d.look);dirty=false;state.textContent='Saved look loaded.';show();}catch(e){state.textContent='Could not load the saved look: '+e.message;}}
$('look-form').addEventListener('input',()=>{dirty=true;outs();show();state.textContent='Not saved yet.';});
$('look-form').addEventListener('submit',async e=>{e.preventDefault();try{const d=await api({look:read()});fill(d.look);dirty=false;show();state.textContent='Saved. OBS picks it up within a few seconds.';}catch(x){state.textContent='Not saved: '+x.message;}});
$('look-reset').addEventListener('click',async()=>{try{const d=await api({reset:true});fill(d.look);dirty=false;show();state.textContent='Back to the defaults.';}catch(x){state.textContent='Not reset: '+x.message;}});
addEventListener('message',e=>{if(e.source===$('visual')?.contentWindow&&e.data?.type==='voyager.fleet.ready'&&dirty)show();});
load();
})();
