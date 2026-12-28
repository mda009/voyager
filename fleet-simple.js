/* Voyager support alerts: the simple card (3.16.0). 3.16.1 draws the box in and types the words out. Replaces the ship scenes as the default look of Voyager_Fleet_Overlay.html.
   Same Fleet Alerts queue, same connection, same Lumia and camera cues: only what is drawn changes. One compact card in the
   game overlays' style: the kind of support, who, and one line of detail, with a thin line that runs down while it shows.
   The queue still gives each alert its slot (14 to 28 s); the card shows for the first 8 s of it (12 s for a raid).
   Address options: ?pos=top|middle|bottom (top), ?align=left|center|right (center), ?size=0.6..2 (1), ?mute=1, ?ships=1 for
   the earlier ship scenes. ?demo=1&stage=1..6 and ?preview=1 work as before (Fleet controls use them). */
(()=>{'use strict';
const $=id=>document.getElementById(id),q=new URLSearchParams(location.search),preview=q.get('preview')==='1',demo=q.get('demo')==='1',health=window.VoyagerFleetHealth;
const stageByType={follow:1,sub:2,gift:3,resub:4,bits:5,raid:6},durations={1:16,2:16,3:18,4:20,5:14,6:28},KIND={1:'follow',2:'sub',3:'gift',4:'resub',5:'bits',6:'raid'};
const frozen=(demo||preview)&&q.has('time')?Math.max(0,Number(q.get('time'))||0):null;
let client=null,state=null,offset=0,localEvent=null,activeId='',finished=new Set(),hideTimer=0,endTimer=0,muted=preview||demo||q.get('mute')==='1',volume=.32,audio=null;
const cueAttempts=new Set();
{const k=Number(q.get('size'));document.documentElement.style.setProperty('--k',String(q.has('size')&&Number.isFinite(k)?Math.max(.6,Math.min(2,k)):1));
 const pos=q.get('pos'),al=q.get('align');document.body.dataset.pos=['top','middle','bottom'].includes(pos)?pos:'top';document.body.dataset.align=['left','center','right'].includes(al)?al:'center';}
function fit(){$('simple').style.transform='scale('+Math.min(innerWidth/1920,innerHeight/1080)+')';}addEventListener('resize',fit);fit();
const fmt=n=>Number(n||0).toLocaleString();
// What the card says. No ship wording: the kind of support, the name, one plain line.
function copy(e){
  const c=window.VoyagerFleetEvents.caption(e),d=window.VoyagerFleetEvents.definition(e),stage=d.stage,yt=d.platform==='youtube',amount=Number(e.amount||1),months=Number(e.months||1);
  let top=c.label,line=c.detail;
  if(stage===1){top=yt?'New subscriber':'New follower';line='Welcome aboard';}
  if(stage===2){top=d.source==='YouTubeGiftMembershipReceived'?'Gifted membership':e.isUpgrade?'Membership upgrade':yt?'New member':'New subscriber';line=c.detail&&!/^(Subscriber|Channel member)$/.test(c.detail)?c.detail:'Thank you';}
  if(stage===3){top=yt?'Gifted memberships':'Gifted subs';line=fmt(amount)+' gifted'+(e.recipient&&amount===1?' · to '+e.recipient:'');}
  if(stage===4){top=yt?'Member milestone':'Resubscribed';line=fmt(months)+' '+(months===1?'month':'months');}
  if(stage===5)top=d.source==='TwitchCheer'?'Cheer':d.label;
  if(stage===6){top='Raid';line=fmt(amount)+' '+(amount===1?'raider':'raiders');}
  if(d.source==='YouTubeGiftMembershipReceived')line=e.gifter?'From '+e.gifter:'Welcome aboard';
  if(String(line||'').toLowerCase()===String(top).toLowerCase())line='Thank you';
  return {top,line,platform:d.platform,stage};
}
function chime(stage){if(muted)return;try{audio=audio||new AudioContext();audio.resume().catch(()=>{});const t=audio.currentTime,notes={1:[659,988],2:[523,784,1047],3:[523,659,784,1047],4:[587,880,1175],5:[784,988],6:[392,523,659,784]}[stage]||[659,988];
  notes.forEach((f,i)=>{const o=audio.createOscillator(),g=audio.createGain(),at=t+i*.11;o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(Math.max(.001,volume*.5),at+.02);g.gain.exponentialRampToValueAtTime(.0001,at+.9);o.connect(g).connect(audio.destination);o.start(at);o.stop(at+1);});}catch{}}
// Playback cues (Lumia lights and the camera spotlight), exactly as the ship overlay sent them.
function cueStart(e){if(preview||demo||!client?.transportReady||cueAttempts.has(e.id))return;const wantLumia=!!state?.lumia?.enabled&&!!state.lumia.commands?.[e.stage],wantCamera=!!state?.camera?.enabled;if(!wantLumia&&!wantCamera)return;
  cueAttempts.add(e.id);if(cueAttempts.size>500)cueAttempts.delete(cueAttempts.values().next().value);if(Date.now()+offset-e.startAt>5000)return;
  if(wantCamera)health?.update({camera:'Start cue sent for '+(e.name||'alert')+'…'});
  client.call('playback',{fleetEventId:e.id,fleetExpiresAt:Date.now()+offset+15000}).catch(error=>health?.update({lumia:'Cue not confirmed: '+error.message,camera:wantCamera?'Start cue not confirmed: '+error.message:'Off'}));}
function cueEnd(e){if(preview||demo||!client?.transportReady||!state?.camera?.enabled)return;const hold=Math.max(0,Math.min(30,Number(state.camera.hold)||0))*1000;
  setTimeout(()=>{health?.update({camera:'End cue sent…'});client?.call('playback',{fleetEventId:e.id,fleetPhase:'end',fleetExpiresAt:Date.now()+offset+15000}).catch(error=>health?.update({camera:'End cue not confirmed: '+error.message}));},hold);}
function current(){const now=Date.now()+offset;if(localEvent)return localEvent.endAt>now?localEvent:(localEvent=null);if(!state?.enabled)return null;return (state.queue||[]).find(e=>e.startAt<=now&&e.endAt>now&&!finished.has(e.id))||null;}
// 3.16.1: the card is drawn in. The outline is traced, the panel fills behind it, then the label, the name and the detail
// are typed out a letter at a time (the name with a signal-lock style decoding glyph in front). The words are laid out
// in full but hidden first, so the box is its final size before a letter appears.
const GLYPHS='▚▞▙▟▛▜#%&/\\<>01',still=matchMedia('(prefers-reduced-motion: reduce)').matches;let typeTimer=0,typeRun=0;
function typed(el,text,keep){const on=document.createElement('span'),off=document.createElement('span');off.className='off';off.textContent=text;if(!keep)el.textContent='';el.append(on,off);
  return {n:Array.from(text).length,set(k,lead){const ch=Array.from(text);on.textContent='';if(k<=0){off.textContent=text;return;}if(lead&&k<ch.length&&k>0){on.append(document.createTextNode(ch.slice(0,k-1).join('')));const g=document.createElement('span');g.className='lead';g.textContent=ch[k-1]===' '?' ':GLYPHS[Math.floor(Math.random()*GLYPHS.length)];on.append(g);}else on.textContent=ch.slice(0,k).join('');
    if(k<ch.length&&k>=0){const c=document.createElement('span');c.className='caret';on.append(c);}off.textContent=ch.slice(k).join('');}};}
function outline(){const card=$('alert'),w=card.offsetWidth,h=card.offsetHeight;$('alert-box').setAttribute('viewBox','0 0 '+w+' '+h);$('alert-path').setAttribute('d','M1 1H'+(w-1)+'V'+(h-16.5)+'L'+(w-16.5)+' '+(h-1)+'H1Z');}
function drawIn(parts,mark,instant,done){
  const card=$('alert'),run=++typeRun;clearTimeout(typeTimer);card.classList.remove('in','now');outline();void card.offsetWidth;
  if(instant||still){card.classList.add('now','in');mark?.classList.add('on');for(const p of parts)p.t.set(p.t.n);done();return;}
  for(const p of parts)p.t.set(-1);card.classList.add('in');
  let i=0,k=0;const step=()=>{if(run!==typeRun)return;const p=parts[i];if(!p){done();return;}
    if(k===0&&p.mark)mark?.classList.add('on');k++;p.t.set(k,p.lead);
    if(k>=p.t.n){p.t.set(p.t.n);i++;k=0;typeTimer=setTimeout(step,p.gap);}else typeTimer=setTimeout(step,p.ms);};
  typeTimer=setTimeout(step,480);}
function hide(){clearTimeout(hideTimer);hideTimer=0;typeRun++;clearTimeout(typeTimer);$('alert').classList.remove('show');}
function show(e){
  const c=copy(e),card=$('alert'),elapsed=Math.max(0,Date.now()+offset-e.startAt),slot=Math.max(4000,(Number(e.duration)||durations[c.stage]||16)*1000),hold=Math.min(slot-1200,c.stage===6?12000:8000),left=frozen!==null?1e9:hold-elapsed;
  activeId=e.id;clearTimeout(endTimer);endTimer=setTimeout(()=>{if(activeId===e.id){finished.add(e.id);if(finished.size>500)finished.delete(finished.values().next().value);activeId='';cueEnd(e);if(localEvent&&localEvent.id===e.id){localEvent=null;if(demo&&q.get('loop')==='1')setTimeout(()=>sample(e.stage),1500);}}},Math.max(0,slot-elapsed));
  health?.update({lastAlert:(e.name||'A new Voyager')+' / stage '+e.stage});
  if(left<=600)return; // joined too late in the slot to be worth showing
  card.dataset.kind=KIND[c.stage]||'follow';
  const name=$('alert-name');name.textContent='';const mark=window.VoyagerPlatform?.mark(c.platform);if(mark)name.append(mark);
  const parts=[{t:typed($('alert-top'),c.top),ms:28,gap:90},{t:typed(name,e.name||'A new Voyager',true),ms:42,gap:140,lead:true,mark:true}];
  $('alert-line').textContent='';if(c.line)parts.push({t:typed($('alert-line'),c.line),ms:24,gap:0});
  $('alert-test').hidden=!(preview||demo||e.test);
  const run=$('alert-run');run.style.transition='none';run.style.transform='scaleX(0)';
  card.classList.add('show');
  drawIn(parts,mark,frozen!==null||elapsed>=1500,()=>{const rest=frozen!==null?hold:Math.max(0,hold-(Date.now()+offset-e.startAt));run.style.transition='none';run.style.transform='scaleX('+Math.max(0,Math.min(1,rest/hold))+')';void run.offsetWidth;
    if(frozen===null){run.style.transition='transform '+rest+'ms linear';run.style.transform='scaleX(0)';}});
  if(elapsed<1500){chime(c.stage);cueStart(e);}
  clearTimeout(hideTimer);if(frozen===null)hideTimer=setTimeout(hide,left);
}
function tick(){const e=current();if(!e){if(activeId&&!localEvent&&!(state?.queue||[]).some(x=>x.id===activeId)){hide();activeId='';}return;}if(e.id!==activeId)show(e);}
function sample(stage=1,values={}){if(!demo&&!preview)return;stage=Math.max(1,Math.min(6,Number(stage)||1));offset=0;hide();activeId='';
  localEvent={platform:values.platform||q.get('platform')||'twitch',source:values.source||q.get('source')||'',id:window.VoyagerFleetCrypto.uuid(),stage,name:values.name||q.get('name')||'MDA009',amount:Number(values.amount||q.get('amount'))||(stage===3?5:stage===5?1000:stage===6?42:1),months:Number(values.months||q.get('months'))||12,tier:values.tier||'',startAt:Date.now(),duration:durations[stage],test:true};
  localEvent.endAt=localEvent.startAt+localEvent.duration*1000;tick();}
function stop(){localEvent=null;hide();clearTimeout(endTimer);activeId='';}
addEventListener('message',e=>{if(!preview||e.source!==parent)return;if(e.data?.type==='voyager.fleet.preview')sample(e.data.stage,e.data);if(e.data?.type==='voyager.fleet.stop')stop();});
if(!preview&&!demo){try{
  client=new window.VoyagerFleetConnection({...window.VOYAGER_CONFIG,readOnly:true});
  client.addEventListener('status',e=>health?.update({connection:e.detail.message,connectionError:e.detail.state==='error'?e.detail.message:''}));
  client.addEventListener('notice',e=>health?.update({connectionError:String(e.detail)}));
  client.addEventListener('fleet',e=>{state=e.detail.state;offset=e.detail.offset;volume=Math.min(1,Math.max(0,state.volume??.32));
    health?.update({enabled:!!state.enabled,queue:(state.queue||[]).length,lastSync:Date.now(),lumia:!state.lumia?.enabled?'Off':state.lumiaLast?state.lumiaLast.command+' · '+state.lumiaLast.message:'Cues enabled; waiting for playback',camera:!state.camera?.enabled?'Off (Support alerts › Camera spotlight)':state.cameraLast?(state.cameraLast.error?'Error: '+state.cameraLast.error:(state.cameraLast.visible?'Shown':'Hidden')+' · '+(state.cameraLast.source||'')):'On · waiting for the first alert'});
    if(!state.enabled)stop();else tick();});
  client.connect();
}catch(e){health?.update({connection:'Error',connectionError:e.message});}}
document.body.dataset.ready='true';health?.update({graphics:'Ready (simple cards)'});
if(preview)parent.postMessage({type:'voyager.fleet.ready'},'*');else if(demo)sample(stageByType[q.get('stage')]||Number(q.get('stage'))||1);
setInterval(tick,250);addEventListener('pagehide',()=>{client?.stop();audio?.close();});
window.VoyagerFleetPreview={sample,stop,scene:()=>null,diagnostic:()=>({...health?.snapshot(),look:'simple'})};
})();
