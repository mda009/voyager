/* Voyager Control > Flight (3.4.0): the flight key, the flight itself, and the end-of-show flight summary. */
(()=>{'use strict';
const $=id=>document.getElementById(id),hosted=location.protocol==='http:'&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
let token='',view=null,editing=false,busy=false;
const notice=(text,bad)=>{const n=$('notice');n.hidden=!text;n.textContent=text||'';n.dataset.state=bad?'error':'ok';};
async function api(path,body){
  if(!token)token=(await(await fetch('/api/admin')).json()).token;
  const r=await fetch(path,{method:body?'POST':'GET',headers:{'X-Voyager-Token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||'Voyager answered '+r.status);return d;
}
const ago=t=>{const s=Math.round((Date.now()-t)/1000);return s<5?'just now':s<90?s+' s ago':Math.round(s/60)+' min ago';};
function render(){
  if(!view)return;const show=view.show,st=view.status||{};
  const pill=$('state-pill');pill.textContent=show?(show.preview?'Practice: ':'On screen: ')+'flight summary':'Ready';pill.dataset.state=show?'ok':'wait';$('stop').hidden=!show;
  const kp=$('key-pill');kp.textContent=!view.hasKey?'No key yet':st.lastError?'Not connected':st.lastOkAt?'Connected':'Checking';kp.dataset.state=view.hasKey&&!st.lastError&&st.lastOkAt?'ok':'wait';
  $('clear-key').hidden=!view.hasKey;$('key').placeholder=view.hasKey?'A key is saved. Paste a new one to replace it':'Paste the flight key';
  $('read-note').textContent=!view.hasKey?'':st.lastError?st.lastError:st.lastOkAt?'Reading '+view.site.replace(/^https:\/\//,'')+' · last read '+ago(st.lastOkAt)+'.':'';
  if(!editing)$('scene-seconds').value=view.settings.sceneSeconds;
}
// The flight page asks here; what it gets is the flight, or a reason to show instead.
async function flightView(){
  if(!hosted)throw new Error('Open this page from the Voyager app.');
  view=await api('/api/flight');render();
  if(!view.hasKey)throw new Error('Paste your flight key above to see your flight here.');
  if(view.status.lastError&&!view.flight)throw new Error(view.status.lastError);
  return view.flight;
}
async function act(path,body,done){if(busy)return;busy=true;try{view={...view,...await api(path,body)};if(done)notice(done);}catch(e){notice(e.message,true);}busy=false;render();}
$('play').onclick=()=>act('/api/flight/play',{preview:$('practice').checked},$('practice').checked?'Practice run playing.':'The flight summary is playing.');
$('stop').onclick=()=>act('/api/flight/stop',{},'Stopped.');
$('save-key').onclick=async()=>{const k=$('key').value.trim();if(!k){notice('Paste the key first.',true);return;}await act('/api/flight/settings',{key:k},'Key saved on this PC.');$('key').value='';page?.reload();};
$('clear-key').onclick=async()=>{if(!confirm('Remove the flight key from this PC? The Flight page and the summary stop working until you paste it again.'))return;await act('/api/flight/settings',{clearKey:true},'Key removed.');page?.reload();};
$('scene-seconds').oninput=()=>{editing=true;};
$('save-settings').onclick=async()=>{await act('/api/flight/settings',{settings:{sceneSeconds:Number($('scene-seconds').value)}},'Saved.');editing=false;render();};
$('overlay-url').textContent=location.origin+'/control/Voyager_Flight_Overlay.html';
$('copy-url').onclick=async()=>{try{await navigator.clipboard.writeText($('overlay-url').textContent);notice('Address copied. Paste it into an OBS Browser source.');}catch{notice('Select the address and copy it.',true);}};
const fit=()=>{$('preview').style.transform='scale('+($('frame').clientWidth/1920)+')';};new ResizeObserver(fit).observe($('frame'));fit();
if(!hosted)$('not-hosted').hidden=false;
// The key and summary cards are kept up to date even when the flight itself is scrolled out of view.
const refresh=()=>{if(hosted&&!document.hidden&&!busy)api('/api/flight').then(v=>{view=v;render();}).catch(e=>notice(e.message,true));};refresh();setInterval(refresh,3000);
const page=VoyagerFlight.mount($('flight-root'),{load:flightView,pollMs:2000,freightHref:'Voyager_Freight.html'});
})();
