/* Voyager support alerts: the slim alert line (3.17.0), with the glass style on top (3.19.0, voyager-glass-overlay.css). The default look of Voyager_Fleet_Overlay.html.
   One thin row in the goals strip's family: the kind of support, the platform mark and name, one detail, drawn in and typed out.
   Same Fleet Alerts queue, same connection, same Lumia and camera cues as the ship scenes (?ships=1 brings those back).
   3.17.0 adds: larger lines for larger support (with a count-up and a light sweep), the viewer's message on a second row,
   a chime per kind and a typing tick, an exit that un-types and retracts, a crew surge marker, points and subathon progress,
   bursts of follows folded into one line, and settings saved by the Support alerts page (read from /api/fleet/look).
   Address options still win over the saved settings: ?pos=top|middle|bottom, ?align=left|center|right, ?size=0.6..2, ?mute=1.
   ?demo=1&stage=1..6 (&extra=message|burst|surge|subathon|fireworks) and ?preview=1 work as before (the Support alerts page uses them). */
(()=>{'use strict';
const $=id=>document.getElementById(id),q=new URLSearchParams(location.search),preview=q.get('preview')==='1',demo=q.get('demo')==='1',health=window.VoyagerFleetHealth,slot=$('slot');
const stageByType={follow:1,sub:2,gift:3,resub:4,bits:5,raid:6},durations={1:9,2:9,3:9,4:9,5:9,6:13},KIND={1:'follow',2:'sub',3:'gift',4:'resub',5:'bits',6:'raid'};
const frozen=(demo||preview)&&q.has('time')?Math.max(0,Number(q.get('time'))||0):null,still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULTS={style:'glass',pos:'top',align:'center',size:1,hold:8,sound:true,tick:true,exit:'retract',fold:true,messages:true,points:true,subathon:true,fireworks:true,big:{gift:10,bits:1000,raid:1},huge:{gift:50,bits:10000,raid:100}};
let look={...DEFAULTS},tie={surge:null,rates:null,subathon:null,party:false},client=null,state=null,offset=0,localEvent=null,activeId='',finished=new Set(),volume=.32,audio=null,gen=0,timers=new Set();
const cueAttempts=new Set(),fmt=n=>Number(n||0).toLocaleString();
// timers that belong to the alert on screen; stop() clears them all
const later=(ms,fn)=>{const g=gen,t=setTimeout(()=>{timers.delete(t);if(g===gen)fn();},ms);timers.add(t);return t;};
function applyLook(){const pos=q.get('pos'),al=q.get('align'),k=Number(q.get('size')),fs=q.get('style');
  document.documentElement.dataset.style=fs==='glass'||fs==='classic'?fs:look.style==='classic'?'classic':'glass'; // 3.19.0: the glass style (voyager-glass-overlay.css)
  document.body.dataset.pos=['top','middle','bottom'].includes(pos)?pos:look.pos;document.body.dataset.align=['left','center','right'].includes(al)?al:look.align;
  slot.style.setProperty('--k',String(q.has('size')&&Number.isFinite(k)?Math.max(.6,Math.min(2,k)):look.size));}
function setLook(l){if(!l||typeof l!=='object')return;look={...DEFAULTS,...l,big:{...DEFAULTS.big,...(l.big||{})},huge:{...DEFAULTS.huge,...(l.huge||{})}};applyLook();}
async function pollLook(){if(!/^https?:$/.test(location.protocol))return;try{const r=await fetch('/api/fleet/look',{cache:'no-store'});if(!r.ok)return;const j=await r.json();if(!preview||!pollLook.held)setLook(j.look);tie={surge:j.surge||null,rates:j.rates||null,subathon:j.subathon||null,party:j.party===true};liveTest(j.test,j.serverAt);}catch{}}
// 3.21.6: a test alert sent from the Subathon tab plays here, on the live source, with the subathon fireworks. It is not in the Streamer.bot queue and counts for nothing.
function liveTest(t,serverAt){if(preview||demo||!t||liveTest.seen===t.id)return;liveTest.seen=t.id;if((Number(serverAt)||Date.now())-t.at>10000||activeId||localEvent)return;
  const stage=Math.max(1,Math.min(6,Number(t.stage)||1)),startAt=Date.now()+offset,duration=Math.max(durations[stage],Math.ceil(look.hold*(stage===6?1.5:1))+1);
  localEvent={platform:t.platform||'twitch',source:'',id:'tab-test-'+t.id,stage,name:String(t.name||'MDA009'),amount:Number(t.amount)||1,months:Number(t.months)||1,tier:'',startAt,endAt:startAt+duration*1000,duration,test:true,local:true,_party:true};poll();}
function fit(){$('simple').style.transform='scale('+Math.min(innerWidth/1920,innerHeight/1080)+')';}addEventListener('resize',fit);fit();applyLook();
// ---- what the line says
function tidy(text,source){let t=String(text||'').replace(/https?:\/\/\S+|www\.\S+/gi,'').replace(/\s+/g,' ').trim();if(source==='TwitchCheer')t=t.replace(/\b[A-Za-z]{3,24}\d{1,7}\b/g,'').replace(/\s+/g,' ').trim();
  const ch=Array.from(t);return ch.length>140?ch.slice(0,139).join('').trimEnd()+'…':t;}
function copy(e){
  const c=window.VoyagerFleetEvents.caption(e),d=window.VoyagerFleetEvents.definition(e),stage=d.stage,yt=d.platform==='youtube',amount=Number(e.amount||1),months=Number(e.months||1),T=e._tie||tie;
  const o={kind:KIND[stage]||'follow',stage,platform:d.platform,name:e.name||'A new Voyager',top:c.label,line:c.detail,chips:[]};
  if(stage===1){o.top=yt?'New subscriber':'New follower';o.line='Welcome aboard';}
  if(stage===2){o.top=d.source==='YouTubeGiftMembershipReceived'?'Gifted membership':e.isUpgrade?'Membership upgrade':yt?'New member':'New subscriber';o.line=c.detail&&!/^(Subscriber|Channel member)$/.test(c.detail)?c.detail:'Thank you';}
  if(stage===3){o.top=yt?'Gifted memberships':'Gifted subs';o.line=fmt(amount)+' gifted'+(e.recipient&&amount===1?' · to '+e.recipient:'');o.num={to:amount,suffix:' gifted',key:'gift'};}
  if(stage===4){o.top=yt?'Member milestone':'Resubscribed';o.line=fmt(months)+' '+(months===1?'month':'months');}
  if(stage===5){o.top=d.source==='TwitchCheer'?'Cheer':d.label;if(d.source==='TwitchCheer')o.num={to:amount,suffix:' bits',key:'bits'};}
  if(stage===6){o.top='Raid';o.line=fmt(amount)+' '+(amount===1?'raider':'raiders');o.num={to:amount,suffix:amount===1?' raider':' raiders',key:'raid'};}
  if(d.source==='YouTubeGiftMembershipReceived')o.line=e.gifter?'From '+e.gifter:'Welcome aboard';
  if(String(o.line||'').toLowerCase()===String(o.top).toLowerCase())o.line='Thank you';
  // larger support, larger line
  if(o.num){const n=o.num.to,k=o.num.key;o.tier=n>=look.huge[k]?'huge':n>=look.big[k]?'big':'';if(!o.tier||(e.recipient&&amount===1))o.num=null;}
  // the viewer's own words
  if(look.messages&&e.message){const m=tidy(e.message,d.source);if(m)o.msg=m;}
  // crew surge, points and the subathon: only where Voyager knows the figures (gifted subs and bits)
  const paid=stage===3||d.source==='TwitchCheer',surge=paid&&T.surge&&T.surge.active&&Number(T.surge.multiplier)>1?Number(T.surge.multiplier):0;
  if(surge)o.chips.push(['Surge ×'+surge,'surge']);
  if(look.points&&paid&&T.rates){const rate=stage===3?Number(T.rates.gift):Number(T.rates.bit),pts=Math.round(amount*rate*(surge||1));if(pts>0)o.chips.push(['+'+fmt(pts)+' points','']);}
  if(look.subathon&&T.subathon&&Number(T.subathon.target)>0){const s=T.subathon,counts=s.counts||{};if((stage===3&&counts.gift)||(stage===2&&counts.sub)||(stage===4&&counts.sub)||(d.source==='TwitchCheer'&&counts.bits))o.goal={label:'Subathon · next giveaway',have:Math.max(0,Math.floor(Number(s.total)||0)),need:Number(s.target)};}
  if(preview||demo||e.test)o.chips.push(['Test','test']);
  return o;
}
// ---- 3.18.0 fireworks: while a subathon is on, every alert sends rockets up behind the line (the subathon overlay then leaves
// follows, subs, gifts, bits and raids to this line). The routine is the subathon overlay's, without its sound.
const fx=$('fx'),g=fx.getContext('2d'),rockets=[],sparks=[];let fxOn=false,fxLast=0;
const PALETTES={gold:['#f2cd73','#fff3cf','#ffd27a'],cyan:['#72d8ff','#c9efff','#3fb2ff'],orange:['#ff9a4a','#ffd27a','#ff6a3a'],green:['#7ff0b5','#d6ffe9','#3fd69a'],party:['#f2cd73','#72d8ff','#ff9a4a','#7ff0b5','#ff7ad1','#b79cff']};
function launch(n,palette='gold'){if(still||!n)return;const cols=PALETTES[palette]||PALETTES.gold;
  for(let i=0;i<n;i++){const x=960+(Math.random()-.5)*1500;rockets.push({x,y:1090,vx:(Math.random()-.5)*60,vy:-(760+Math.random()*320),ty:150+Math.random()*380,wait:i*(.12+Math.random()*.16),col:cols[i%cols.length],size:.8+Math.random()*.7});}
  if(!fxOn){fxOn=true;fxLast=performance.now();requestAnimationFrame(frame);}}
function burst(r){const n=Math.round(96*r.size),ring=Math.random()<.3;
  for(let i=0;i<n;i++){const a=Math.PI*2*i/n+Math.random()*.2,sp=(ring?260:120+Math.random()*240)*r.size;sparks.push({x:r.x,y:r.y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:1,fade:.42+Math.random()*.34,col:Math.random()<.18?'#ffffff':r.col,w:3+Math.random()*2.5});}}
function frame(t){const dt=Math.min(.05,(t-fxLast)/1000);fxLast=t;g.clearRect(0,0,1920,1080);g.globalCompositeOperation='lighter';
  for(let i=rockets.length-1;i>=0;i--){const r=rockets[i];if(r.wait>0){r.wait-=dt;continue;}r.x+=r.vx*dt;r.y+=r.vy*dt;r.vy+=260*dt;
    g.globalAlpha=.95;g.fillStyle=r.col;g.beginPath();g.arc(r.x,r.y,4,0,7);g.fill();g.globalAlpha=.4;g.fillRect(r.x-1.5,r.y,3,44);
    if(r.y<=r.ty||r.vy>=-40){burst(r);rockets.splice(i,1);}}
  for(let i=sparks.length-1;i>=0;i--){const p=sparks[i];p.life-=p.fade*dt;if(p.life<=0){sparks.splice(i,1);continue;}p.vx*=1-1.6*dt;p.vy=p.vy*(1-1.6*dt)+190*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
    const al=Math.min(1,p.life*1.5)*(p.life<.35&&Math.random()<.4?.3:1),tx=p.x-p.vx*.045,ty=p.y-p.vy*.045;g.strokeStyle=p.col;g.lineCap='round';
    g.globalAlpha=al*.28;g.lineWidth=p.w*3.2;g.beginPath();g.moveTo(tx,ty);g.lineTo(p.x,p.y);g.stroke();
    g.globalAlpha=al;g.lineWidth=p.w*Math.max(.45,p.life);g.beginPath();g.moveTo(tx,ty);g.lineTo(p.x,p.y);g.stroke();}
  g.globalAlpha=1;g.globalCompositeOperation='source-over';
  if(rockets.length||sparks.length)requestAnimationFrame(frame);else{fxOn=false;g.clearRect(0,0,1920,1080);}}
function celebrate(e,o,folded){if(!look.fireworks||!(e._party||tie.party))return;const amount=Number(e.amount||1);
  const n={1:2+Math.min(4,folded),2:3,3:Math.min(14,3+Math.ceil(amount/2)),4:3,5:Math.min(10,2+Math.floor(Math.log10(Math.max(1,amount))*1.6)),6:8}[o.stage]||2;
  launch(o.tier==='huge'?Math.max(n,12):n,o.tier==='huge'?'party':{follow:'cyan',bits:'orange',raid:'green'}[o.kind]||'gold');}
// ---- sound: a chime per kind and a soft tick under the typing
function ctx(){if(preview||demo||q.get('mute')==='1'||!look.sound)return null;try{audio=audio||new (window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{});return audio;}catch{return null;}}
function tone(f,at,dur,type,g){const a=ctx();if(!a)return;try{const o=a.createOscillator(),v=a.createGain(),t=a.currentTime+at;o.type=type||'sine';o.frequency.value=f;v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(Math.max(.0002,g*volume),t+.015);v.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(v).connect(a.destination);o.start(t);o.stop(t+dur+.05);}catch{}}
const CHIMES={follow:[[659,0],[988,.11]],sub:[[523,0],[659,.1],[784,.2]],gift:[[523,0],[659,.09],[784,.18],[1047,.27]],resub:[[587,0],[880,.12],[1175,.24]],bits:[[1319,0,'triangle'],[1760,.07,'triangle']],raid:[[196,0,'sawtooth',.4],[392,.05],[523,.2],[659,.35],[784,.5]]};
function chime(kind){for(const [f,at,type,g] of CHIMES[kind]||CHIMES.follow)tone(f,at,kind==='raid'?1.1:.8,type,g||1);}
let tk=0;function tick(){if(look.tick&&++tk%2)tone(1500+Math.random()*500,0,.035,'square',.12);}
// ---- playback cues (Lumia lights and the camera spotlight), as the ship overlay sent them
function cueStart(e){if(e.local||preview||demo||!client?.transportReady||cueAttempts.has(e.id))return;const wantLumia=!!state?.lumia?.enabled&&!!state.lumia.commands?.[e.stage],wantCamera=!!state?.camera?.enabled;if(!wantLumia&&!wantCamera)return;
  cueAttempts.add(e.id);if(cueAttempts.size>500)cueAttempts.delete(cueAttempts.values().next().value);if(Date.now()+offset-e.startAt>5000)return;
  if(wantCamera)health?.update({camera:'Start cue sent for '+(e.name||'alert')+'…'});
  client.call('playback',{fleetEventId:e.id,fleetExpiresAt:Date.now()+offset+15000}).catch(error=>health?.update({lumia:'Cue not confirmed: '+error.message,camera:wantCamera?'Start cue not confirmed: '+error.message:'Off'}));}
// 3.17.0: the spotlight ends when the line has left (plus the saved hold), not at the end of the queue slot
function cueEnd(e){if(e.local||preview||demo||!client?.transportReady||!state?.camera?.enabled||cueEnd.sent===e.id)return;cueEnd.sent=e.id;const hold=Math.max(0,Math.min(30,Number(state.camera.hold)||0))*1000;
  setTimeout(()=>{health?.update({camera:'End cue sent…'});client?.call('playback',{fleetEventId:e.id,fleetPhase:'end',fleetExpiresAt:Date.now()+offset+15000}).catch(error=>health?.update({camera:'End cue not confirmed: '+error.message}));},hold);}
// ---- the line itself
// 3.19.0 glass style: a round badge with a symbol for the kind of support and a ring that runs down while the alert shows.
const SYM={follow:['f','M12 1.5 13.8 8.800 21.500 17.200 14.400 15.600 13.500 21.500h-3L9.600 15.600 2.500 17.200 10.200 8.800Z'],sub:['s','M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z'],gift:['s','M4 10h16v11H4z M3 7h18v3H3z M12 7v14 M12 7c-2-4-6-3-5 0 M12 7c2-4 6-3 5 0'],giftbomb:['s','M12 2c3 3 4 7 4 11l-4 4-4-4c0-4 1-8 4-11z M8 13l-3 3v3l3-2 M16 13l3 3v3l-3-2'],resub:['s','M13 2L4 14h7l-1 8 9-12h-7z'],
  bits:['s','M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M12 7v10 M9 9.5c0-1.2 1.3-2 3-2s3 .8 3 2-1.3 1.8-3 2.2-3 1-3 2.3 1.3 2 3 2 3-.8 3-2'],
  raid:['f','M9.2 11.2C6.6 7.6 3.4 6.2.3 5.8c.8 2.3 2.2 3.9 4.2 5-1.3-.1-2.5.1-3.6.6 1.5 1.6 3.4 2.4 5.5 2.3-.9.5-1.7 1.1-2.3 1.9 2.1.7 4.1 0 5.3-1.6Z M14.8 11.2c2.6-3.6 5.8-5 8.9-5.4-.8 2.3-2.2 3.9-4.2 5 1.3-.1 2.5.1 3.6.6-1.5 1.6-3.4 2.4-5.5 2.3.9.5 1.7 1.1 2.3 1.9-2.1.7-4.1 0-5.3-1.6Z M12 9.4a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2Z']};
function badge(o){const NS='http://www.w3.org/2000/svg',orb=el('span','orb'),[mode,d]=SYM[o.kind==='gift'&&o.tier?'giftbomb':o.kind]||SYM.sub,sym=document.createElementNS(NS,'svg'),p=document.createElementNS(NS,'path'),rs=document.createElementNS(NS,'svg'),ring=document.createElementNS(NS,'circle');
  sym.setAttribute('class','sym');sym.setAttribute('viewBox','0 0 24 24');if(mode==='f')sym.setAttribute('fill','#fff');else{sym.setAttribute('fill','none');sym.setAttribute('stroke','#fff');sym.setAttribute('stroke-width','1.9');sym.setAttribute('stroke-linecap','round');sym.setAttribute('stroke-linejoin','round');}p.setAttribute('d',d);sym.append(p);
  rs.setAttribute('class','ring');rs.setAttribute('viewBox','0 0 100 100');ring.setAttribute('cx','50');ring.setAttribute('cy','50');ring.setAttribute('r','46');ring.setAttribute('pathLength','1');rs.append(ring);orb.append(sym,rs);return {orb,ring};}
const isGlass=()=>document.documentElement.dataset.style==='glass';
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
const GLYPHS='▚▞▙▟▛▜#%&/<>01';
function typed(host,text){const on=el('span'),off=el('span','off',text);host.append(on,off);const ch=Array.from(text);
  return {n:ch.length,set(k,lead){on.textContent='';if(k<=0){off.textContent=text;return;}
    if(lead&&k<ch.length){on.append(ch.slice(0,k-1).join(''));on.append(el('span','lead',ch[k-1]===' '?' ':GLYPHS[Math.floor(Math.random()*GLYPHS.length)]));}else on.textContent=ch.slice(0,k).join('');
    if(k<ch.length)on.append(el('span','caret'));off.textContent=ch.slice(k).join('');}};}
function outline(c){const w=c.offsetWidth,h=c.offsetHeight,cut=parseFloat(getComputedStyle(c).fontSize)*.7,svg=c.querySelector('.box');svg.setAttribute('viewBox','0 0 '+w+' '+h);svg.firstChild.setAttribute('d','M1 1H'+(w-1)+'V'+(h-cut-.5)+'L'+(w-cut-.5)+' '+(h-1)+'H1Z');}
function build(o){
  const c=el('div','card'+(o.tier?' '+o.tier:''));c.dataset.kind=o.kind;
  const NS='http://www.w3.org/2000/svg',svg=document.createElementNS(NS,'svg'),path=document.createElementNS(NS,'path');svg.setAttribute('class','box');path.setAttribute('pathLength','1');svg.append(path);
  const body=el('div','body'),row=el('div','row'),top=el('span','top'),name=el('span','name'),line=el('span','line'),chips=el('span','chips'),msg=el('div','msg'),goal=el('div','goal'),run=el('i','run');
  const bd=badge(o);row.append(top,name,line,chips);body.append(row,msg,goal,run);c.append(el('i','bg'),svg,el('i','bar'),bd.orb,body,el('i','sweep'));
  const mark=window.VoyagerPlatform?.mark(o.platform)||null;if(mark)name.append(mark);
  const parts=[{t:typed(top,o.top),ms:28,gap:90},{t:typed(name,o.name),ms:42,gap:140,lead:true,mark:true}];
  let counter=null;if(o.num){line.textContent=fmt(o.num.to)+o.num.suffix;counter=line;}else if(o.line)parts.push({t:typed(line,o.line),ms:24,gap:60});
  if(o.msg)parts.push({t:typed(msg,'“'+o.msg+'”'),ms:16,gap:0});
  const chipEls=o.chips.map(([t,cls])=>{const x=el('span','chip'+(cls?' '+cls:''),t);chips.append(x);return x;});
  let fill=null;if(o.goal){goal.append(el('span','',o.goal.label));const tr=el('span','track');fill=el('i','fill');tr.append(fill);goal.append(tr,el('b','',fmt(o.goal.have)+' / '+fmt(o.goal.need)));}
  return {c,parts,mark,counter,chipEls,goal,fill,run,line,orb:bd.orb,ring:bd.ring,body,rise:[top,name,line,msg]};
}
function settle(b,o){b.chipEls.forEach((x,j)=>later(j*140,()=>x.classList.add('on')));
  if(b.counter){const N=o.num.to,steps=28;for(let s=1;s<=steps;s++)later(s*32,()=>{const e=1-Math.pow(1-s/steps,3);b.counter.textContent=fmt(Math.round(N*e))+o.num.suffix;if(s%3===0)tick();});}
  if(o.tier)later(200,()=>b.c.classList.add('swept'));
  if(o.goal){b.goal.classList.add('on');later(250,()=>{b.fill.style.width=Math.min(100,o.goal.have/o.goal.need*100)+'%';});}}
function complete(b,o){b.mark?.classList.add('on');for(const p of b.parts)p.t.set(p.t.n);b.chipEls.forEach(x=>x.classList.add('on'));if(o.goal){b.goal.classList.add('on');b.fill.style.width=Math.min(100,o.goal.have/o.goal.need*100)+'%';}}
function leave(b,o,done){const c=b.c,end=()=>{c.remove();done&&done();};
  if(b.w){b.rise.forEach(x=>x.classList.remove('rise'));b.chipEls.forEach(x=>x.classList.remove('on'));b.goal.classList.remove('on');later(280,()=>{c.style.width=b.ow+'px';later(640,()=>{c.classList.remove('show');later(320,end);});});return;} // glass: fold back into the badge
  if(isGlass()){c.classList.remove('show');later(380,end);return;} // glass, joined part-way: no badge fold to undo, so fade
  if(look.exit!=='retract'||still){c.classList.remove('show');later(380,end);return;}
  c.classList.add('out');b.chipEls.forEach(x=>x.classList.remove('on'));b.mark?.classList.remove('on');b.goal.classList.remove('on');if(b.counter)b.counter.textContent='\u200b';
  const parts=b.parts,total=parts.reduce((a,p)=>a+p.t.n,0),per=Math.max(1,Math.ceil(total/26));let i=parts.length-1,k=parts[i].t.n;
  const back=()=>{if(i<0){c.classList.remove('in');later(520,()=>{c.classList.remove('show');later(300,end);});return;}k-=per;parts[i].t.set(Math.max(0,k));if(k<=0){i--;if(i>=0)k=parts[i].t.n;}later(16,back);};back();}
function current(){const now=Date.now()+offset;if(localEvent)return localEvent.endAt>now?localEvent:(localEvent=null);if(!state?.enabled)return null;return (state.queue||[]).find(e=>e.startAt<=now&&e.endAt>now&&!finished.has(e.id))||null;}
function stop(){gen++;for(const t of timers)clearTimeout(t);timers.clear();slot.textContent='';activeId='';}
function mark(id){finished.add(id);if(finished.size>500)finished.delete(finished.values().next().value);}
function show(e){
  stop();activeId=e.id;
  // a burst of follows that is already waiting in the queue is folded into this line
  let folded=e._folded||[];if(look.fold&&e.stage===1&&!localEvent&&state?.queue){const more=state.queue.filter(x=>x.stage===1&&x.id!==e.id&&x.startAt>e.startAt&&!finished.has(x.id));for(const x of more)mark(x.id);folded=more.map(x=>x.name||'A new Voyager');}
  const o=copy(e);if(folded.length){const all=window.VoyagerFleetEvents.definition(e).platform==='youtube';o.top=(folded.length+1)+(all?' new subscribers':' new followers');o.line='+ '+folded.slice(0,2).join(', ')+(folded.length>2?' and '+(folded.length-2)+' more':'');}
  const b=build(o),c=b.c,elapsed=Math.max(0,Date.now()+offset-e.startAt),slotMs=Math.max(4000,(Number(e.duration)||durations[o.stage]||9)*1000),hold=Math.min(slotMs-1000,look.hold*1000*(o.stage===6?1.5:1)),left=frozen!==null?1e9:hold-elapsed;
  // the queue slot: once it is over the alert is done whatever happened on screen
  later(Math.max(0,slotMs-elapsed),()=>{mark(e.id);cueEnd(e);if(localEvent&&localEvent.id===e.id){localEvent=null;if(demo&&q.get('loop')==='1')setTimeout(()=>sample(e.stage),1500);}if(activeId===e.id)activeId='';});
  health?.update({lastAlert:(e.name||'A new Voyager')+' / stage '+e.stage});
  if(left<=900)return; // joined too late in the slot to be worth showing
  slot.append(c);if(b.counter){b.counter.style.minWidth=b.counter.offsetWidth+'px';b.counter.textContent='\u200b';}
  const glass=isGlass();if(glass){for(const p of b.parts)p.t.set(p.t.n);}else{outline(c);for(const p of b.parts)p.t.set(0);}void c.offsetWidth;
  const startRun=()=>{const rest=frozen!==null?hold:Math.max(600,hold-(Date.now()+offset-e.startAt));const f=Math.max(0,Math.min(1,rest/hold));b.run.style.transition='none';b.run.style.transform='scaleX('+f+')';b.ring.style.transition='none';b.ring.style.strokeDashoffset=String(1-f);void b.run.offsetWidth;void b.ring.getBoundingClientRect();
    if(frozen===null){b.run.style.transition='transform '+rest+'ms linear';b.run.style.transform='scaleX(0)';b.ring.style.transition='stroke-dashoffset '+rest+'ms linear';b.ring.style.strokeDashoffset='1';later(rest,()=>leave(b,o,()=>{cueEnd(e);}));}};
  if(frozen!==null||elapsed>=1500||still){c.classList.add('now','show','in');complete(b,o);if(b.counter)b.counter.textContent=fmt(o.num.to)+o.num.suffix;startRun();return;}
  if(glass){ // the capsule opens out from the badge and the words drift into focus
    const fs=parseFloat(getComputedStyle(c).fontSize);b.w=c.offsetWidth;b.ow=Math.round(b.orb.offsetWidth+fs+2);b.body.style.minWidth=b.body.offsetWidth+'px';c.style.width=b.ow+'px';void c.offsetWidth;
    c.classList.add('show');chime(o.kind);cueStart(e);celebrate(e,o,folded.length);later(240,()=>{c.style.width=b.w+'px';c.classList.add('in');});
    b.rise.forEach((x,j)=>later(560+j*130,()=>x.classList.add('rise')));later(560+b.rise.length*130+160,()=>{c.classList.add('swept');b.mark?.classList.add('on');settle(b,o);startRun();});return;}
  c.classList.add('show','in');chime(o.kind);cueStart(e);celebrate(e,o,folded.length);
  let i=0,k=0;const step=()=>{const p=b.parts[i];if(!p){settle(b,o);startRun();return;}if(k===0&&p.mark)b.mark?.classList.add('on');k++;p.t.set(k,p.lead);tick();
    if(k>=p.t.n){p.t.set(p.t.n);i++;k=0;later(p.gap,step);}else later(p.ms,step);};
  later(480,step);
}
function poll(){const e=current();if(!e){if(activeId&&!localEvent&&!(state?.queue||[]).some(x=>x.id===activeId))stop();return;}if(e.id!==activeId&&!finished.has(e.id))show(e);}
// ---- previews (the Support alerts page and ?demo=1)
const EXTRA={message:e=>{e.message='Fourteen months already. Best crew on the platform, see you all at the subathon.';},burst:e=>{e.stage=1;e._folded=['IonWake','LunarScout'];},
  fireworks:e=>{e._party=true;},surge:e=>{e._tie={surge:{active:true,multiplier:1.5},rates:{gift:100,bit:1},subathon:null};},subathon:e=>{e._tie={surge:null,rates:tie.rates,subathon:{total:18,target:25,counts:{gift:true,sub:true,bits:true}}};}};
function sample(stage=1,values={}){if(!demo&&!preview)return;stage=Math.max(1,Math.min(6,Number(stage)||1));offset=0;stop();
  const e={platform:values.platform||q.get('platform')||'twitch',source:values.source||q.get('source')||'',id:window.VoyagerFleetCrypto.uuid(),stage,name:values.name||q.get('name')||'MDA009',amount:Number(values.amount||q.get('amount'))||(stage===3?5:stage===5?1000:stage===6?42:1),months:Number(values.months||q.get('months'))||12,tier:values.tier||'',startAt:Date.now(),test:true};
  const extra=values.extra||q.get('extra');if(EXTRA[extra])EXTRA[extra](e);e.duration=Math.max(durations[e.stage],Math.ceil(look.hold*(e.stage===6?1.5:1))+1);e.endAt=e.startAt+e.duration*1000;localEvent=e;poll();}
function halt(){localEvent=null;stop();}
addEventListener('message',e=>{if(!preview||e.source!==parent)return;const d=e.data||{};if(d.type==='voyager.fleet.preview')sample(d.stage,d);if(d.type==='voyager.fleet.stop')halt();if(d.type==='voyager.fleet.look'){pollLook.held=true;setLook(d.look);}});
if(!preview&&!demo){try{
  client=new window.VoyagerFleetConnection({...window.VOYAGER_CONFIG,readOnly:true});
  client.addEventListener('status',e=>health?.update({connection:e.detail.message,connectionError:e.detail.state==='error'?e.detail.message:''}));
  client.addEventListener('notice',e=>health?.update({connectionError:String(e.detail)}));
  client.addEventListener('fleet',e=>{state=e.detail.state;offset=e.detail.offset;volume=Math.min(1,Math.max(0,state.volume??.32));const bv=Number(state.backendVersion||0),old=bv<1.9;
    health?.update({enabled:!!state.enabled,queue:(state.queue||[]).length,lastSync:Date.now(),lumia:!state.lumia?.enabled?'Off':state.lumiaLast?state.lumiaLast.command+' · '+state.lumiaLast.message:'Cues enabled; waiting for playback',camera:!state.camera?.enabled?'Off (Support alerts › Camera spotlight)':state.cameraLast?(state.cameraLast.error?'Error: '+state.cameraLast.error:(state.cameraLast.visible?'Shown':'Hidden')+' · '+(state.cameraLast.source||'')):'On · waiting for the first alert',
      error:old?'Paste Fleet Alerts v2.1 into Streamer.bot for the short gaps between alerts and viewer messages.':look.hold>8&&bv<2.1?'Paste Fleet Alerts v2.1 into Streamer.bot to keep alerts on screen longer than 8 seconds.':''});
    if(!state.enabled)halt();else poll();});
  client.connect();
}catch(e){health?.update({connection:'Error',connectionError:e.message});}}
document.body.dataset.ready='true';health?.update({graphics:'Ready (slim alert line)'});
pollLook().then(()=>{if(preview)parent.postMessage({type:'voyager.fleet.ready'},'*');else if(demo)sample(stageByType[q.get('stage')]||Number(q.get('stage'))||1);});setInterval(pollLook,4000);
setInterval(poll,250);addEventListener('pagehide',()=>{client?.stop();audio?.close();});
window.VoyagerFleetPreview={sample,stop:halt,scene:()=>null,look:()=>({...look}),diagnostic:()=>({...health?.snapshot(),look:'slim'})};
})();
