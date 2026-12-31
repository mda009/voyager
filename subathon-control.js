/* Voyager Control > Subathon (3.14.0). */
(()=>{'use strict';
const $=id=>document.getElementById(id),hosted=location.protocol==='http:'&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;};
let earlyArmed={id:'',at:0},token='',view=null,routeDirty=false,rulesDirty=false,draft=null,resetArmed=0,wheelDirty=false,wdraft=null;
const notice=(text,bad)=>{const n=$('notice');n.hidden=!text;n.textContent=text||'';n.dataset.state=bad?'error':'ok';};
async function api(path,body){
  if(!token)token=(await(await fetch('/api/admin')).json()).token;
  const r=await fetch(path,{method:body?'POST':'GET',headers:{'X-Voyager-Token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||'Voyager answered '+r.status);return d;
}
const ago=t=>{const s=Math.round((Date.now()-t)/1000);return s<60?'just now':s<3600?Math.round(s/60)+' min ago':s<86400?Math.round(s/3600)+' h ago':new Date(t).toLocaleDateString([],{day:'numeric',month:'short'});};
const hms=ms=>{const t=Math.max(0,Math.floor(ms/1000)),h=Math.floor(t/3600),m=Math.floor(t%3600/60);return h?h+' h '+m+' min':m+' min';};
const units=n=>Number.isInteger(n)?String(n):Number(n).toFixed(1);
const toLocal=ms=>{if(!ms)return '';const d=new Date(ms-new Date(ms).getTimezoneOffset()*60000);return d.toISOString().slice(0,16);};
const fromLocal=v=>v?new Date(v).getTime():0;
const when=ms=>new Date(ms).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'});
const PLATFORM={twitch:'Twitch',youtube:'YouTube',kick:'Kick'};
const STATE={drawn:['Drawn','ok'],drawing:['Drawing now','ok'],ready:['Ready to draw','ok'],reached:['Reached · draw at its time','ok'],lastcall:['Last call','wait'],missed:['Missed','error'],closed:['Route ended','error'],next:['Next','wait'],locked:['Locked','wait']};
function field(cls,text,input){const l=el('label',cls);l.append(document.createTextNode(text),input);return l;}
function input(type,value,attrs={}){const i=el('input');i.type=type;if(type==='checkbox')i.checked=!!value;else i.value=value??'';for(const [k,v] of Object.entries(attrs))i.setAttribute(k,v);return i;}
// The route editor is built from a draft copy, so typing is never overwritten by the two-second refresh.
function buildStops(){
  const box=$('stops');box.textContent='';const live=new Map((view.stops||[]).map(s=>[s.id,s]));
  if(!draft.length)box.append(el('p','st-hint','No stops yet. Add one, or load the New Year\'s Eve route.'));
  draft.forEach((s,i)=>{
    const L=live.get(s.id)||{},drawn=L.state==='drawn',row=el('div','sb-stop'),a=el('div'),b=el('div');
    const set=(k,f)=>e=>{s[k]=f(e.target);routeDirty=true;$('route-note').textContent='Not saved yet.';};
    const target=input('number',s.target,{min:1,max:1000000});if(drawn)target.disabled=true;target.oninput=set('target',t=>Number(t.value));
    const name=input('text',s.name,{maxlength:40});name.oninput=set('name',t=>t.value);
    const code=input('text',s.code,{maxlength:4});code.oninput=set('code',t=>t.value);
    const at=input('datetime-local',toLocal(s.at));at.oninput=set('at',t=>fromLocal(t.value));
    const prize=input('text',s.prize,{maxlength:60});prize.oninput=set('prize',t=>t.value);
    const qty=input('number',s.qty,{min:1,max:5});qty.oninput=set('qty',t=>Number(t.value));
    const who=el('select');for(const [k,v] of Object.entries(view.who)){const o=el('option','',v);o.value=k;if(k===s.who)o.selected=true;who.append(o);}who.onchange=set('who',t=>t.value);
    const g=input('checkbox',s.guaranteed);g.onchange=set('guaranteed',t=>t.checked);const gl=el('label','check');gl.append(g,document.createTextNode('Guaranteed'));
    a.append(field('w-target','Target',target),field('w-name','Stop',name),field('w-code','Code',code),field('w-at','Reach it by (your time)',at),field('w-qty','Quantity',qty));
    const [text,state]=STATE[L.state]||['New · not saved','wait'],pill=el('span','st-pill',text+(L.state==='next'?' · '+units(Math.max(0,s.target-view.total))+' to go':''));pill.dataset.state=state;
    b.append(field('w-prize','Prize',prize),field('w-who','Who can enter',who),gl,el('span','grow'),pill);
    if(L.winners&&L.winners.length)b.append(el('span','won','Won by '+L.winners.map(w=>w.name).join(', ')+(L.won?' · '+L.won:'')));
    // 3.22.6: every saved stop that has not been drawn has the button; before its target is reached it asks for a second press
    if(L.state&&L.state!=='drawn'&&L.state!=='drawing'){const due=L.state==='ready'||L.state==='reached',run=el('button',due?'primary':'',due?'Run giveaway':'Run giveaway now');run.type='button';run.disabled=view.drawing;
      run.onclick=()=>{if(!due&&!(earlyArmed.id===s.id&&Date.now()-earlyArmed.at<5000)){earlyArmed={id:s.id,at:Date.now()};notice(s.name+' has not reached its target yet. Press Run giveaway now again within 5 seconds to run it anyway. Each stop can be drawn once.',true);return;}earlyArmed={id:'',at:0};act('/api/subathon/run',{stop:s.id},'The '+s.name+' giveaway is open. Chat has been told to type !join.');};b.append(run);}
    if(!drawn){const rm=el('button','','Remove');rm.type='button';rm.onclick=()=>{draft.splice(i,1);routeDirty=true;$('route-note').textContent='Not saved yet.';buildStops();};b.append(rm);}
    row.append(a,b);box.append(row);
  });
}
// 3.22.0 prize wheel: the slice list is edited as a draft, like the route
const GROUPS={sub:'Subscriber store',gear:'Weapons and gear',paint:'Paint',bundle:'Bundle',merch:'Merch',ship:'Ship',other:'Other'};
const ROWS_SHOWN=150; // 3.22.2: the list can hold the whole pledge store, so only the first 150 matching rows are drawn
function buildSlices(){
  const box=$('slices');box.textContent='';const live=new Map((view.wheel?.slices||[]).map(x=>[x.id,x]));
  if(!wdraft.length)box.append(el('p','st-hint','No slices yet. Add one, or load the New Year\'s Eve wheel plan.'));
  const q=($('slice-filter')?.value||'').trim().toLowerCase(),onCount=wdraft.filter(x=>x.on!==false).length;$('slice-count').textContent=onCount+' of '+wdraft.length+' on the wheel (40 at most)';$('slice-count').style.color=onCount>40?'#ff9a8a':'';
  let shown=0,hidden=0;
  wdraft.forEach((x,i)=>{if(q==='on'||q==='off'){if((x.on!==false)!==(q==='on'))return;}else if(q&&!(x.label||'').toLowerCase().includes(q)&&!(GROUPS[x.group]||'').toLowerCase().includes(q))return;
    if(shown>=ROWS_SHOWN){hidden++;return;}shown++;const row=el('div','sb-slice'),touch=()=>{wheelDirty=true;$('wheel-note').textContent='Not saved yet.';},set=(k,f)=>e=>{x[k]=f(e.target);touch();};
    const label=input('text',x.label,{maxlength:60});label.title=x.label;label.oninput=set('label',t=>t.value);
    const group=el('select');for(const [k,v] of Object.entries(GROUPS)){const o=el('option','',v);o.value=k;if(k===x.group)o.selected=true;group.append(o);}group.onchange=set('group',t=>t.value);
    const cost=input('number',x.cost,{min:0,max:100000,step:'0.5'});cost.oninput=set('cost',t=>Number(t.value)||0);
    const unlock=input('number',x.unlock||'',{min:0,max:1000000,placeholder:'always'});unlock.oninput=set('unlock',t=>Math.max(0,Math.round(Number(t.value)||0)));
    const once=input('checkbox',x.once);once.onchange=set('once',t=>t.checked);const ol=el('label','check');ol.append(once,document.createTextNode('Once'));
    const use=input('checkbox',x.on!==false);use.onchange=e=>{x.on=e.target.checked;touch();buildSlices();};const ul=el('label','check');ul.append(use,document.createTextNode('On the wheel'));if(x.on===false)row.style.opacity='.62';
    const L=live.get(x.id),pill=el('span','st-pill',x.on===false?'Off':!L?'New':L.state==='won'?'Won':L.state==='locked'?'Locked':'Open');pill.dataset.state=x.on===false||!L?'wait':L.state==='open'?'ok':L.state==='won'?'error':'wait';
    const rm=el('button','','Remove');rm.type='button';rm.onclick=()=>{wdraft.splice(i,1);touch();buildSlices();};
    row.append(ul,field('w-label','Prize',label),field('w-group','Kind',group),field('w-cost','Cost ($)',cost),field('w-unlock','Unlock at',unlock),ol,pill,rm);box.append(row);});
  renderFill();
  if(hidden)box.append(el('p','st-hint',hidden+' more rows match and are not drawn. Type in the filter box (a name, a kind such as paint, or on / off) to narrow the list.'));
}
function renderWheel(){const w=view.wheel||{slices:[],spins:[],spend:0},s=view.settings.wheel||{enabled:false,cap:0,slices:[]},open=w.slices.filter(x=>x.state==='open').length,locked=w.slices.filter(x=>x.state==='locked').length;
  const p=$('wheel-pill');p.dataset.state=!s.enabled?'wait':open?'ok':'error';p.textContent=!s.enabled?'Off':open+' open · '+locked+' locked'+(w.capped?' · cap reached':'');
  if(!wheelDirty){wdraft=s.slices.map(x=>({...x}));$('wheel-on').checked=s.enabled;$('wheel-cap').value=s.cap;$('wheel-note').textContent='';buildSlices();}
  const L=$('spins');L.textContent='';if(!w.spins.length)L.append(el('li','muted','No spins yet. Each winner and the prize they won is listed here, so you know what to send.'));
  for(const x of w.spins){const li=el('li');li.append(el('span','',(x.winner.name?x.winner.name+(x.winner.platform?' · '+(PLATFORM[x.winner.platform]||x.winner.platform):'')+' won ':'Wheel landed on ')+x.label+(x.stopName?' · '+x.stopName:'')+(x.cost?' · $'+x.cost:'')),el('small','',ago(x.at)));L.append(li);}
  if(w.spins.length){const li=el('li','muted','Prizes won so far: $'+w.spend.toLocaleString(undefined,{maximumFractionDigits:2})+(s.cap?' of a $'+s.cap.toLocaleString()+' cap':''));L.append(li);}
}
function fillRules(){const f=$('rules'),s=view.settings;f.elements.name.value=s.name;f.banner.value=s.banner;f.alerts.checked=s.alerts;for(const k of ['gift','sub','bits','twitch','youtube','kick'])f.elements[k].checked=s.count[k];f.bitsPer.value=s.count.bitsPer;f.tier2.value=s.count.tier2;f.tier3.value=s.count.tier3;
  f.powerMinutes.value=s.power.minutes;f.powerMultiplier.value=s.power.multiplier;f.lastWithin.value=s.lastCall.within;f.lastMinutes.value=s.lastCall.minutes;f.entryMinutes.value=s.entryMinutes;
  f.passWindow.value=s.passport.windowMinutes;f.passStamps.value=s.passport.stamps;f.passTickets.value=s.passport.tickets;f.announce.checked=s.announce;
  const h=f.hardStop;h.textContent='';const none=el('option','','The last one on the list');none.value='';h.append(none);for(const x of s.stops){const o=el('option','',x.name);o.value=x.id;if(x.id===s.hardStop)o.selected=true;h.append(o);}}
function render(){
  const s=view.settings,on=s.enabled,pw=$('power');pw.setAttribute('aria-pressed',String(on));pw.lastChild.textContent=on?'Subathon on':'Subathon off';
  const stops=view.stops,next=stops.find(x=>x.state==='next'||x.state==='lastcall'),clock=stops.find(x=>x.at&&x.at>view.serverAt),ready=stops.filter(x=>x.state==='ready').length,drawn=stops.filter(x=>x.state==='drawn').length;
  const st=$('stats');st.textContent='';
  const tiles=[['Crew total',units(view.total),view.counts.gift+' gifted · '+view.counts.sub+' subs · '+view.counts.bits.toLocaleString()+' bits'+(view.counts.manual?' · '+view.counts.manual+' by hand':'')],
    ['Next target',next?String(next.target):'—',next?next.name+' · '+units(Math.max(0,next.target-view.total))+' to go':view.ended?'The route has ended':'Every target reached'],
    ['Next stop time',clock?hms(clock.at-view.serverAt):'—',clock?clock.name+' · '+when(clock.at):'No timed stop ahead'],
    ['Giveaways',drawn+' drawn',ready?ready+' ready to draw':'None waiting'],
    ['Passports',view.passports+' full',view.stamps+' viewers with stamps · '+view.people+' supporters']];
  for(const [k,v,sub] of tiles){const d=el('div','sb-st');d.append(el('small','',k),el('b','',v),el('span','',sub));st.append(d);}
  const rp=$('route-pill');rp.dataset.state=!on?'error':view.ended?'error':'ok';rp.textContent=!on?'Off':view.ended?(view.ended.reason==='complete'?'Route complete':'Route ended'):view.powerUntil>view.serverAt?'Power window':'Running';
  if(!routeDirty){draft=s.stops.map(x=>({...x}));$('route-note').textContent='';buildStops();}
  else{const pills=document.querySelectorAll('#stops .sb-stop');void pills;}
  if(!rulesDirty)fillRules();renderWheel();
  const L=$('log');L.textContent='';$('log-pill').textContent=String(view.log.length);$('log-pill').dataset.state=view.log.length?'ok':'wait';
  if(!view.log.length)L.append(el('li','muted',on?'Nothing yet. Gifted subs, subs and bits appear here as they arrive.':'Turn the subathon on to start counting.'));
  for(const e of view.log){const li=el('li');li.append(el('span','',e.kind==='manual'?(e.amount>0?'Added by hand: +':'Taken off by hand: ')+e.amount:e.name+' · '+(e.kind==='gift'?'gifted '+e.amount:e.kind==='sub'?'subscribed':e.amount.toLocaleString()+' bits')+' · +'+units(e.units)+(e.power?' (power window)':'')+(e.platform?' · '+(PLATFORM[e.platform]||e.platform):'')),el('small','',ago(e.at)));L.append(li);}
  const T=$('top');T.textContent='';if(!view.top.length)T.append(el('li','muted','Nobody yet.'));
  for(const p of view.top){const li=el('li');li.append(el('span','',p.name+(p.platform?' · '+(PLATFORM[p.platform]||p.platform):'')),el('small','',units(p.units)));T.append(li);}
}
async function act(path,body,ok){try{const d=await api(path,body);view={...view,...d};if(!['/api/subathon/adjust','/api/subathon/run','/api/subathon/run-bonus','/api/subathon/wheel-spin','/api/subathon/test','/api/subathon/wheel-test','/api/subathon/wheel-reset'].includes(path)){routeDirty=false;rulesDirty=false;wheelDirty=false;}render();notice(ok);}catch(e){notice(e.message,true);}}
async function load(){if(!hosted){$('not-hosted').hidden=false;return;}try{view=await api('/api/subathon');render();}catch(e){notice(e.message,true);}}
function scale(){const f=$('frame');for(const id of ['preview','line-preview']){const p=$(id);if(p)p.style.transform='scale('+f.clientWidth/1920+')';}}
$('power').onclick=()=>{const on=!view.settings.enabled;if(on&&!view.settings.stops.length){notice('Add a stop first, or load the New Year\'s Eve route.',true);return;}act('/api/subathon/settings',{enabled:on},on?'The subathon is on. Support counts from now and the overlay is showing.':'The subathon is off. Nothing is counted and the overlay is hidden.');};
$('add-stop').onclick=()=>{const last=draft[draft.length-1];draft.push({id:'',name:'Stop '+(draft.length+1),code:'',at:0,target:(last?last.target:0)+10,prize:'',qty:1,who:'everyone',guaranteed:false});routeDirty=true;$('route-note').textContent='Not saved yet.';buildStops();};
$('save-route').onclick=()=>act('/api/subathon/settings',{stops:draft},'Route saved.');
$('new-year').onclick=()=>{if(routeDirty||view.settings.stops.length){if($('new-year').dataset.armed!=='1'){$('new-year').dataset.armed='1';$('new-year').textContent='Replace the route? Press again';setTimeout(()=>{$('new-year').dataset.armed='';$('new-year').textContent='Load the New Year\'s Eve route';},5000);return;}}
  $('new-year').dataset.armed='';$('new-year').textContent='Load the New Year\'s Eve route';act('/api/subathon/new-year',{},'New Year\'s Eve route loaded: nine city midnights from Auckland to London, shown in your own time. Change any target, prize or time and save.');};
const wheelTouch=()=>{wheelDirty=true;$('wheel-note').textContent='Not saved yet.';};
$('wheel-on').onchange=wheelTouch;$('wheel-cap').oninput=wheelTouch;
$('add-slice').onclick=()=>{wdraft.push({id:'',label:'New prize',group:'other',cost:0,unlock:0,once:false,on:true});wheelTouch();buildSlices();};
$('slice-filter').oninput=()=>buildSlices();
// 3.22.1: one ship or ground vehicle of every family on sale in the pledge store, added switched off so the wheel is not flooded.
// Suggested "unlock at" = cost / $2.50 rounded up to the next 5 (a 60% sub split with 30% kept); change it freely.
$('add-ships').onclick=async()=>{const b=$('add-ships');b.disabled=true;notice('Reading the pledge store list…');
  try{const d=await api('/api/subathon/ship-catalogue'),have=new Set(wdraft.map(x=>(x.label||'').trim().toLowerCase()));let added=0;
    for(const ship of d.ships){if(have.has(ship.name.toLowerCase()))continue;if(wdraft.length>=1500)break;wdraft.push({id:'',label:ship.name.slice(0,60),group:'ship',cost:ship.price,unlock:Math.ceil(ship.price/2.5/5)*5,once:true,on:false});added++;}
    if(added){wheelTouch();buildSlices();}
    notice(added?added+' ships and vehicles added from the pledge store ('+d.total+' on sale, one per family, cheapest variant). They are switched off: tick "On the wheel" for the ones you want, then Save the wheel.':'Every family on sale ('+d.ships.length+') is already in the list.');}
  catch(e){notice(e.message,true);}finally{b.disabled=false;}};
// 3.22.2: everything in the pledge-store snapshot, by kind. Rows arrive switched off. Small prizes (under $25) are always
// open and can be won again; dearer ones get a suggested unlock number and leave the wheel once won.
const KIND_NOTE={armour:'armour, suit and gear pack rows',weapons:'weapon rows',paints:'paint rows',addons:'module, bodykit and extra rows',packs:'pack rows',ships:'ship and vehicle rows',all:'rows'};
$('add-store').onclick=async()=>{const b=$('add-store'),kind=$('store-kind').value;b.disabled=true;
  try{const d=await api('/api/subathon/pledge-store'),have=new Set(wdraft.map(x=>(x.label||'').trim().toLowerCase()));let added=0,full=false;
    for(const it of d.items){if(kind!=='all'&&it.kind!==kind)continue;const label=it.name.slice(0,60);if(have.has(label.toLowerCase()))continue;if(wdraft.length>=1500){full=true;break;}
      const big=it.price>=25;have.add(label.toLowerCase());wdraft.push({id:'',label,group:it.group,cost:it.price,unlock:big?Math.ceil(it.price/2.5/5)*5:0,once:big,on:false});added++;}
    if(added){wheelTouch();$('slice-filter').value=kind==='all'?'off':GROUPS[kind==='ships'?'ship':kind==='paints'?'paint':kind==='packs'?'bundle':kind==='addons'?'other':'gear'].toLowerCase();buildSlices();}
    notice(added?added+' '+KIND_NOTE[kind]+' added from the pledge store as it was on '+d.date+', switched off. Tick "On the wheel" for the ones you want, then Save the wheel.'+(full?' The list is full (1,500 rows).':''):'Everything of that kind is already in the list.');}
  catch(e){notice(e.message,true);}finally{b.disabled=false;}};
// 3.22.4 fill the wheel at random from the kinds ticked. The pool is every row in the list plus everything in the saved
// pledge-store list; picks are spread evenly across the ticked kinds, random within each.
const FILL={sub:'Subscriber store',armour:'Armour and gear packs',weapons:'Weapons',paints:'Paints',packs:'Bundles and ship packs',ships:'Ships and vehicles',merch:'Merch',extras:'Modules and other'},WEAPON=/(Rifle|SMG|LMG|Shotgun|Pistol)$|Weapons Pack|Combat Pack|Weapons Kit/;
const fillKind=(label,group)=>group==='ship'?'ships':group==='paint'?'paints':group==='bundle'?'packs':group==='sub'?'sub':group==='merch'?'merch':WEAPON.test(label||'')?'weapons':group==='gear'?'armour':'extras';
let storeItems=[],fillTicked=new Set(['sub','armour','weapons','merch']);
function fillPool(){const rows=wdraft||[],have=new Set(rows.map(x=>(x.label||'').trim().toLowerCase())),pool={};for(const k of Object.keys(FILL))pool[k]=[];
  for(const x of rows)pool[fillKind(x.label,x.group)].push({row:x,cost:Number(x.cost)||0});
  for(const it of storeItems){const label=it.name.slice(0,60);if(!have.has(label.toLowerCase()))pool[fillKind(label,it.group)].push({item:it,label,cost:it.price});}return pool;}
let storeAsked=false;
function renderFill(){const box=$('fill-groups');if(!box)return;if(!storeAsked){storeAsked=true;api('/api/subathon/pledge-store').then(d=>{storeItems=d.items||[];renderFill();}).catch(()=>{storeAsked=false;});}const pool=fillPool();box.textContent='';
  for(const [k,name] of Object.entries(FILL)){const l=el('label'),c=input('checkbox',fillTicked.has(k));c.onchange=()=>{c.checked?fillTicked.add(k):fillTicked.delete(k);};c.disabled=!pool[k].length;if(c.disabled)c.checked=false;l.append(c,document.createTextNode(name),el('em','',String(pool[k].length)));box.append(l);}}
const rnd=n=>{const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]%n;},shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
$('fill-wheel').onclick=()=>{const pool=fillPool(),kinds=Object.keys(FILL).filter(k=>fillTicked.has(k)&&pool[k].length);if(!kinds.length){notice('Tick at least one kind of prize first.',true);return;}
  const n=Math.max(1,Math.min(40,Math.round(Number($('fill-n').value)||20))),cap=$('fill-max').value===''?Infinity:Math.max(0,Number($('fill-max').value)||0),keep=$('fill-keep').checked;
  const kept=keep?wdraft.filter(x=>x.on!==false):[],slots=n-kept.length;if(slots<=0){notice('The wheel already has '+kept.length+' slices on. Raise the number of slices, or untick "Keep what is already on the wheel".',true);return;}
  const lists=kinds.map(k=>shuffle(pool[k].filter(c=>c.cost<=cap&&!(keep&&c.row&&c.row.on!==false)))),picks=[],tally={};
  for(let more=true;more&&picks.length<slots;){more=false;for(let i=0;i<kinds.length&&picks.length<slots;i++){const c=lists[i].pop();if(!c)continue;more=true;picks.push(c);tally[kinds[i]]=(tally[kinds[i]]||0)+1;}}
  if(!picks.length){notice('Nothing in those kinds costs $'+cap+' or less.',true);return;}
  if(!keep)for(const x of wdraft)x.on=false;let spend=0;
  for(const c of picks){spend+=c.cost;if(c.row){c.row.on=true;continue;}if(wdraft.length>=1500)continue;const big=c.cost>=25;wdraft.push({id:'',label:c.label,group:c.item.group,cost:c.cost,unlock:big?Math.ceil(c.cost/2.5/5)*5:0,once:big,on:true});}
  wheelTouch();$('slice-filter').value='on';buildSlices();const on=wdraft.filter(x=>x.on!==false).length;
  notice(on+' prizes on the wheel: '+kinds.filter(k=>tally[k]).map(k=>tally[k]+' '+FILL[k].toLowerCase()).join(', ')+'. The new picks cost $'+Math.round(spend).toLocaleString()+' in all'+(picks.length<slots?' (only '+picks.length+' matched)':'')+'. Press Fill again for a different mix, then Save the wheel.');};
$('clear-wheel').onclick=()=>{if(!wdraft.some(x=>x.on!==false)){notice('Nothing is on the wheel.');return;}for(const x of wdraft)x.on=false;wheelTouch();$('slice-filter').value='';buildSlices();notice('Everything is off the wheel. The rows are still in the list. Save the wheel to keep it that way.');};
$('prune-wheel').onclick=()=>{const before=wdraft.length;wdraft=wdraft.filter(x=>x.on!==false);if(wdraft.length===before){notice('No rows are switched off.');return;}wheelTouch();$('slice-filter').value='';buildSlices();notice((before-wdraft.length)+' switched-off rows removed from the list. Save the wheel to keep it that way.');};
let wheelResetArmed=0;$('reset-wheel').onclick=()=>{if(Date.now()-wheelResetArmed>5000){wheelResetArmed=Date.now();notice('Press Reset prizes won again within 5 seconds. It forgets which prizes were won, the spend tally and the Prizes won list. The prize list and the crew total stay.',true);return;}wheelResetArmed=0;act('/api/subathon/wheel-reset',{},'Prizes won cleared. Every prize is back in play.');};
$('spin-prize').onclick=()=>act('/api/subathon/wheel-spin',{},'The wheel is spinning on stream. It stops in about a minute and chat is told the prize. It is listed under Prizes won.');
$('save-wheel').onclick=()=>act('/api/subathon/settings',{wheel:{enabled:$('wheel-on').checked,cap:Number($('wheel-cap').value)||0,slices:wdraft}},'Wheel saved.');
$('wheel-test').onclick=()=>{if(wheelDirty){notice('Save the wheel first, then test it.',true);return;}act('/api/subathon/wheel-test',{},'Test spin sent to the subathon overlay. It starts in a few seconds and counts for nothing.');};
$('new-year-wheel').onclick=()=>{const b=$('new-year-wheel');if(b.dataset.armed!=='1'){b.dataset.armed='1';b.textContent='Replace the route and the wheel? Press again';setTimeout(()=>{b.dataset.armed='';b.textContent='Load the New Year\'s Eve wheel plan';},5000);return;}
  b.dataset.armed='';b.textContent='Load the New Year\'s Eve wheel plan';act('/api/subathon/new-year-wheel',{},'New Year\'s Eve wheel plan loaded: eight stops two hours apart from Auckland to London, 24 slices, a ship unlocked at each target. Change anything and save.');};
$('rules').addEventListener('input',()=>{rulesDirty=true;});
$('save-rules').onclick=()=>{const f=$('rules'),n=k=>Number(f.elements[k].value);
  act('/api/subathon/settings',{name:f.elements.name.value,banner:f.banner.value,alerts:f.alerts.checked,announce:f.announce.checked,count:{gift:f.gift.checked,sub:f.sub.checked,bits:f.bits.checked,bitsPer:n('bitsPer'),tier2:n('tier2'),tier3:n('tier3'),twitch:f.twitch.checked,youtube:f.youtube.checked,kick:f.kick.checked},
    power:{minutes:n('powerMinutes'),multiplier:n('powerMultiplier')},lastCall:{within:n('lastWithin'),minutes:n('lastMinutes')},entryMinutes:n('entryMinutes'),passport:{windowMinutes:n('passWindow'),stamps:n('passStamps'),tickets:n('passTickets')},hardStop:f.hardStop.value,...(routeDirty?{}:{})},'Rules saved.');};
$('adjust-add').onclick=()=>act('/api/subathon/adjust',{amount:Math.abs(Math.round(Number($('adjust-n').value)||0))},'Added to the crew total.');
$('adjust-take').onclick=()=>act('/api/subathon/adjust',{amount:-Math.abs(Math.round(Number($('adjust-n').value)||0))},'Taken off the crew total.');
$('reset').onclick=()=>{if(Date.now()-resetArmed>5000){resetArmed=Date.now();notice('Press Start over again within 5 seconds to clear the total, winners and stamps.',true);return;}resetArmed=0;act('/api/subathon/reset',{},'Started over. The route and rules are kept.');};
// 3.21.6: support tests play on the usual alert line (here in the preview, and on the OBS source); midnight stays on the subathon overlay
const LINE_TEST={follow:[1,'OrbitOtter',1,1],sub:[2,'NebulaKnight',1,1],gift:[3,'AuroraFox',5,1],resub:[4,'StarlingVex',1,14],bits:[5,'QuasarJo',1000,1],raid:[6,'CometCass',42,1]};
for(const b of document.querySelectorAll('[data-test]'))b.onclick=()=>{const t=LINE_TEST[b.dataset.test];
  if(t)$('line-preview')?.contentWindow?.postMessage({type:'voyager.fleet.preview',stage:t[0],name:t[1],amount:t[2],months:t[3],platform:'twitch',extra:'fireworks'},'*');
  act('/api/subathon/test',{kind:b.dataset.test},t?'Test alert sent to the alert line. It shows on the Voyager Fleet Alerts source in OBS within a few seconds.':'Test alert sent to the overlay.');};
for(const b of document.querySelectorAll('[data-copy]'))b.onclick=async()=>{try{await navigator.clipboard.writeText($(b.dataset.copy).textContent);notice('Address copied. Paste it into an OBS Browser source.');}catch{notice('Select the address and copy it.',true);}};
$('overlay-url').textContent=location.origin+'/control/Voyager_Subathon_Overlay.html';
addEventListener('resize',scale);scale();
load();setInterval(()=>{if(!document.hidden)load();},2000);
})();
