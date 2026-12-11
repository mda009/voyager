/* Voyager Hangar: a player's own fleet in one place. What each ship is for, which one to take for the job in front of you,
   and (if they choose) their entry on the org fleet register kept up to date.
   Use: VoyagerHangar.mount(element,{shipsUrl,opsUrl,who,onNeedCard,onOpen}). The list lives in this browser (localStorage);
   nothing is sent anywhere unless the member turns on sharing with the org, which posts 'reg-mine' to the ops API.
   Voyager cannot see anyone's RSI hangar: ships are added by hand or pasted from a hangar export file. */
(function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Math.round(n).toLocaleString('en-US');
const ROLES=['Hauling','Mining','Salvage','Combat','Exploration','Medical','Refuel','Ground','Support','Touring','Other'];
// What each ship is mainly for. A starting point: the member can change any of them.
const CATALOGUE={
 Hauling:['Hull A','Hull B','Hull C','Hull D','Hull E','Caterpillar','C2 Hercules Starlifter','M2 Hercules Starlifter','Freelancer','Freelancer MAX','Constellation Taurus','Zeus Mk II CL','Starlancer MAX','Raft','Hermes','Ironclad','Ironclad Assault','Merchantman','Railen','Cutter','Nomad','MPUV Cargo','MPUV Tractor','Liberator','Kraken','Kraken Privateer','Avenger Titan','Cutlass Black','Mule','Hull-C'],
 Mining:['Prospector','MOLE','Golem','Golem OX','Arrastra','Orion','ROC','ROC-DS'],
 Salvage:['Vulture','Fortune','Reclaimer','Salvation','SRV'],
 Combat:['Arrow','Gladius','Gladius Valiant','Gladius Dunlevy','Hawk','Buccaneer','Blade','Glaive','Scythe','Talon','Talon Shrike','Khartu-Al','Stinger','Shiv','Meteor','Sabre','Sabre Comet','Sabre Firebird','Sabre Raven','Sabre Raven EX','Sabre Peregrine','Eclipse','Gladiator','Retaliator','Harbinger','Vanguard Warden','Vanguard Sentinel','Vanguard Hoplite','Vanguard Harbinger','Hurricane','Scorpius','Scorpius Antares','Ares Ion','Ares Inferno','F7A Hornet Mk II','F7C Hornet Wildfire','F7C-M Super Hornet','F7C-M Super Hornet Mk II','F7C-S Hornet Ghost Mk II','F7C Hornet Mk II','F8C Lightning','F8C Lightning Executive','Guardian','Guardian MX','Guardian QI','L-21 Wolf','L-22 Alpha Wolf','Fury','Fury MX','Fury LX','Mantis','Defender','Prowler','Corsair','Paladin','Asgard','Valkyrie','Redeemer','Hammerhead','Perseus','Polaris','Idris-M','Idris-P','Javelin','Nautilus','Tiburon','Constellation Andromeda','Starlancer TAC','A2 Hercules Starlifter','Avenger Stalker','Avenger Warlock','Cutlass Blue','Legionnaire','Spirit A1','Zeus Mk II MR','Hyūn','Tyilui','Clipper','Aurora Mk II','Aurora MR','Aurora Mk I SE','Odin','Pegasus','Bengal'],
 Exploration:['Carrack','Odyssey','Constellation Aquila','Zeus Mk II ES','315p','400i','600i Explorer','Terrapin','Freelancer DUR','Endeavor','Galaxy','Pioneer','Crucible','Vulcan','Herald','Prowler Utility','Reliant Sen'],
 Medical:['Cutlass Red','Apollo Medivac','Apollo Triage','Terrapin Medic','Ursa Medivac','C8R Pisces'],
 Refuel:['Starfarer','Starfarer Gemini'],
 Ground:['Ursa','Ursa Rover','Cyclone','Cyclone AA','Cyclone RC','Cyclone RN','Cyclone TR','Cyclone MT','Nova','Storm','Storm AA','Ballista','Centurion','Spartan','Atlas','Lynx','STV','PTV','UTV','MTC','MDC','Mule','Pulse','Pulse LX','Dragonfly Black','Dragonfly Star Kitten','Nox','X1','X1 Force','X1 Velocity','Pitbull','Basher','ATLS','ATLS GEO','ATLS IKTI','HoverQuad'],
 Support:['C8 Pisces','C8X Pisces Expedition','85X','MPUV Personnel','Reliant Kore','Reliant Mako','Moth','Starlite','M80','Cutlass Steel','Constellation Mk V Centaurus'],
 Touring:['890 Jump','600i Touring','600i Executive Edition','Constellation Phoenix','Genesis Starliner','300i','325a','350r','M50','100i','125a','135c','E1 Spirit','Razor']};
const ROLE_OF={};for(const [role,names] of Object.entries(CATALOGUE))for(const n of names)if(!ROLE_OF[n.toLowerCase()])ROLE_OF[n.toLowerCase()]=role;
const KNOWN=[...new Set(Object.values(CATALOGUE).flat())].sort((a,b)=>a.localeCompare(b));
const canon=(name,extra=[])=>{const t=String(name||'').replace(/\s+/g,' ').trim().slice(0,48);if(!t)return '';const k=t.toLowerCase();return KNOWN.find(n=>n.toLowerCase()===k)||extra.find(n=>n.toLowerCase()===k)||t;};
const roleOf=name=>ROLE_OF[String(name).toLowerCase()]||'Other';
// A pasted hangar: a JSON export (a list of ships, each with a name) or plain lines such as "2x Perseus" or "Perseus x2".
function parseHangar(text,extra=[]){
  const out=[],add=(name,n=1)=>{const ship=canon(name,extra);if(!ship||ship.length<2)return;const row=out.find(r=>r.ship===ship);if(row)row.n=Math.min(99,row.n+n);else out.push({ship,n:Math.max(1,Math.min(99,n))});};
  const t=String(text||'').trim();if(!t)return out;
  let json=null;try{json=JSON.parse(t);}catch{}
  if(json&&typeof json==='object'){const list=Array.isArray(json)?json:Array.isArray(json.ships)?json.ships:Array.isArray(json.vehicles)?json.vehicles:Array.isArray(json.hangar)?json.hangar:[];
    for(const it of list.slice(0,600)){if(typeof it==='string'){add(it);continue;}if(!it||typeof it!=='object')continue;const model=it.model&&typeof it.model==='object'?it.model.name:it.model;add(it.name||it.ship_name||it.shipName||it.ship||model||it.title,Number(it.n||it.count||it.quantity)||1);}
    return out.slice(0,150);}
  for(const line of t.split(/[\n;]+/).slice(0,600)){const l=line.replace(/^\s*(?:[-*•]+|\d+[.)])\s*/,'').trim();if(!l)continue;
    let m=l.match(/^(\d{1,2})\s*[x×]\s*(.+)$/i);if(m){add(m[2],Number(m[1]));continue;}m=l.match(/^(.+?)\s*[x×]\s*(\d{1,2})$/i);if(m){add(m[1],Number(m[2]));continue;}add(l);}
  return out.slice(0,150);
}
// Which of your ships to take for a job. Hauling is ranked by hold size where the Freight ship list knows it.
const JOBS=[['Freight','Hauling','freight'],['Mining','Mining','mining'],['Salvage','Salvage',''],['Bounty and combat','Combat',''],['Medical and rescue','Medical',''],['Refuelling','Refuel',''],['Ground work','Ground','']];
function bestFor(ships,scuOf){
  return JOBS.map(([job,role,tab])=>{const mine=ships.filter(s=>(s.role||roleOf(s.ship))===role);
    if(!mine.length)return {job,role,tab,ship:'',why:'Nothing in your hangar for this yet'};
    if(role==='Hauling'){const ranked=mine.map(s=>({s,scu:scuOf(s.ship)})).sort((a,b)=>(b.scu||0)-(a.scu||0));const top=ranked[0];return {job,role,tab,ship:top.s.ship,why:top.scu?'Largest hold you own: '+fmt(top.scu)+' SCU':'Your hauler; hold size not known',others:ranked.slice(1,3).map(r=>r.s.ship)};}
    return {job,role,tab,ship:mine[0].ship,why:mine.length>1?'One of '+mine.length+' you own for this':'Your only ship for this',others:mine.slice(1,3).map(s=>s.ship)};});
}
const covered=ships=>{const need=['Hauling','Mining','Salvage','Combat','Medical','Refuel','Exploration'],have=new Set(ships.map(s=>s.role||roleOf(s.ship)));return {need,have:need.filter(r=>have.has(r)),missing:need.filter(r=>!have.has(r))};};

function mount(root,{shipsUrl='api/freight/ships',opsUrl='api/ops',who=()=>null,onNeedCard=null,onOpen=null,storageKey='voyager-hangar'}={}){
  if(!root||root.dataset.vhMounted)return;root.dataset.vhMounted='1';root.classList.add('vf','vh');
  let state={ships:[],share:false},ref=[],org=null,busy=false,pasteOpen=false;
  try{const s=JSON.parse(localStorage.getItem(storageKey)||'null');if(s&&Array.isArray(s.ships))state={ships:s.ships.filter(x=>x&&x.ship).slice(0,150).map(x=>({ship:String(x.ship).slice(0,48),n:Math.max(1,Math.min(99,Number(x.n)||1)),role:ROLES.includes(x.role)?x.role:'',note:String(x.note||'').slice(0,80)})),share:!!s.share};}catch{}
  root.innerHTML='<p class="vf-note" data-id="msg" role="status" style="font-size:13px;min-height:18px"></p><div data-id="body" style="display:flex;flex-direction:column;gap:16px"></div>';
  const $=id=>root.querySelector('[data-id="'+id+'"]'),say=t=>{$('msg').textContent=t||'';};
  const scuOf=name=>{const k=name.toLowerCase(),hit=ref.find(s=>s.name.toLowerCase()===k)||ref.find(s=>s.name.toLowerCase().startsWith(k)||k.startsWith(s.name.toLowerCase()));return hit?.scu||0;};
  const names=()=>[...new Set([...KNOWN,...ref.map(s=>s.name)])].sort((a,b)=>a.localeCompare(b));
  const save=()=>{try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{}};
  let pushTimer=0;
  async function post(action,extra={}){const m=who();if(!m)return null;try{const r=await fetch(opsUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...extra,action,name:m.name,device:m.device})}),d=await r.json().catch(()=>({}));return r.ok?d:{error:d.message||'That did not go through.'};}catch{return {error:'That did not go through. Check your connection and try again.'};}}
  async function pushOrg(list){if(busy)return;busy=true;const d=await post('reg-mine',{ships:list.map(s=>({ship:s.ship,n:s.n}))});busy=false;if(!d){return;}if(d.error){say(d.error);return;}org=d.me?.myRegister||[];draw();}
  const changed=()=>{save();draw();if(state.share&&who()){clearTimeout(pushTimer);pushTimer=setTimeout(()=>pushOrg(state.ships),900);}};
  async function loadOrg(){const d=await post('me');if(d&&!d.error){org=d.me?.myRegister||[];draw();}}
  function shipCard(s,i){const role=s.role||roleOf(s.ship),scu=role==='Hauling'?scuOf(s.ship):0;
    return `<div class="vh-ship"><div class="vh-top"><span class="vf-lab">${esc(role)}</span><button class="vf-btn" type="button" data-act="remove" data-i="${i}" style="min-height:36px" aria-label="Remove ${esc(s.ship)}">Remove</button></div>
<b class="vh-name">${esc(s.ship)}${s.n>1?' × '+s.n:''}</b>${scu?`<span class="vf-note">${fmt(scu)} SCU hold</span>`:''}
<div class="vh-row"><label><span class="vf-lab">Used for</span><select class="vf-fld" data-act="role" data-i="${i}" aria-label="What ${esc(s.ship)} is used for">${ROLES.map(r=>`<option${r===role?' selected':''}>${r}</option>`).join('')}</select></label>
<div class="vh-count"><button class="vf-btn" type="button" data-act="less" data-i="${i}" aria-label="One fewer ${esc(s.ship)}"${s.n>1?'':' disabled'}>−</button><button class="vf-btn" type="button" data-act="more" data-i="${i}" aria-label="One more ${esc(s.ship)}">+</button></div></div>
<label><span class="vf-lab">Note</span><input class="vf-fld" data-act="note" data-i="${i}" maxlength="80" value="${esc(s.note)}" placeholder="Insurance, loaner, fit-out…"></label></div>`;}
  function draw(){
    const ships=state.ships,total=ships.reduce((a,s)=>a+s.n,0),cov=covered(ships),best=bestFor(ships,scuOf),hauler=best[0],m=who(),onOrg=org&&org.length>0;
    $('body').innerHTML=`<div class="vf-tiles"><div class="vf-tile"><span class="vf-lab">Ships in your hangar</span><b class="vf-num">${fmt(total)}</b><span class="vf-note">${ships.length} kind${ships.length===1?'':'s'}</span></div>
<div class="vf-tile"><span class="vf-lab">Jobs covered</span><b class="vf-num"${cov.missing.length&&ships.length?' style="color:var(--vf-warn)"':''}>${cov.have.length} of ${cov.need.length}</b><span class="vf-note">${!ships.length?'add your ships to see':cov.missing.length?'none for '+cov.missing.join(', ').toLowerCase():'every job has a ship'}</span></div>
<div class="vf-tile"><span class="vf-lab">Biggest hauler</span><b class="vf-num" style="font-size:22px;color:var(--vf-amber)">${esc(hauler.ship||'None yet')}</b><span class="vf-note">${hauler.ship?esc(hauler.why):'add a hauling ship'}</span></div>
<div class="vf-tile"><span class="vf-lab">On the org register</span><b class="vf-num" style="font-size:22px">${!m?'No card':org===null?'…':onOrg?fmt(org.reduce((a,r)=>a+r.n,0))+' ships':'Not listed'}</b><span class="vf-note">${!m?'find your card to share':state.share?'kept up to date from here':'sharing is off'}</span></div></div>
<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Your ships</h4><span class="vf-note" style="font-size:13px">Kept in this browser</span></div>
<div class="vf-tools" style="border:0;padding:0;background:none"><label style="flex:1 1 240px"><span class="vf-lab">Add a ship</span><input class="vf-fld" data-id="newShip" list="vh-ships" maxlength="48" placeholder="Start typing a ship name" autocomplete="off"></label><datalist id="vh-ships">${names().map(n=>`<option value="${esc(n)}">`).join('')}</datalist>
<button class="vf-btn vf-pri" type="button" data-act="add">Add to my hangar</button><button class="vf-btn" type="button" data-act="paste-toggle" aria-expanded="${pasteOpen}">Paste a hangar export</button>${onOrg&&!ships.length?'<button class="vf-btn" type="button" data-act="from-org">Start from my org register entry</button>':''}</div>
${pasteOpen?`<div class="vf-card" style="box-shadow:none;display:flex;flex-direction:column;gap:10px"><p class="vf-note" style="font-size:13px">Paste the export file from a hangar tool, or just a list with one ship per line ("2x Perseus" works). Ships already in your hangar are added to.</p>
<textarea class="vf-fld" data-id="pasteText" rows="6" style="height:auto;min-height:120px;padding:10px;font-family:ui-monospace,Consolas,monospace;font-size:12px" aria-label="Hangar export or list of ships"></textarea>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="paste-add">Add these ships</button><button class="vf-btn" type="button" data-act="paste-toggle">Cancel</button></div></div>`:''}
${ships.length?`<div class="vh-grid">${ships.map(shipCard).join('')}</div>`:'<p class="vf-note" style="font-size:13px">No ships yet. Add the ones you own, pledged or bought in game.</p>'}</section>
${ships.length?`<section class="vf-card vf-tw" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>Best ship for the job</h4></div><table><thead><tr><th>Job</th><th>Fly this</th><th>Why</th><th></th></tr></thead><tbody>${best.map(b=>`<tr${b.ship?'':' style="opacity:.6"'}><td style="font-weight:600">${esc(b.job)}</td><td style="font-weight:700;color:${b.ship?'var(--vf-amber)':'var(--vf-mute)'}">${esc(b.ship||'No ship')}</td><td style="white-space:normal;color:var(--vf-body)">${esc(b.why)}${b.others?.length?' · also '+b.others.map(esc).join(', '):''}</td><td>${b.ship&&b.tab&&onOpen?`<button class="vf-btn" type="button" data-act="open" data-tab="${b.tab}" data-ship="${esc(b.ship)}" style="min-height:36px">Open ${esc(b.job)}</button>`:''}</td></tr>`).join('')}</tbody></table><p class="vf-note">Based on what each ship is used for. Change a ship's use above if this is wrong for how you fly it.</p></section>`:''}
<section class="vf-card" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>Share with the org</h4></div>
<p class="vf-note" style="font-size:13px">Turn this on and your ships appear on the org fleet register under your card name, updated whenever you change them here. Leadership sees whose ships they are; other members see only what the org has. Your notes stay here.</p>
${m?`<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn${state.share?' vf-pri':''}" type="button" data-act="share-on" aria-pressed="${state.share}">Keep my org entry up to date</button><button class="vf-btn${state.share?'':' vf-pri'}" type="button" data-act="share-off" aria-pressed="${!state.share}">Keep it private</button>${onOrg&&!state.share?'<button class="vf-btn" type="button" data-act="org-clear">Take my ships off the org register</button>':''}</div>`
  :`<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><span class="vf-note" style="font-size:13px">Find your Voyager card to share with the org.</span>${onNeedCard?'<button class="vf-btn" type="button" data-act="card">Find my card</button>':''}</div>`}
<p class="vf-note">Voyager cannot see your RSI hangar. This list is what you enter.</p></section>`;
  }
  const addShips=list=>{let added=0;for(const r of list){if(state.ships.length>=150)break;const row=state.ships.find(s=>s.ship.toLowerCase()===r.ship.toLowerCase());if(row)row.n=Math.min(99,row.n+r.n);else state.ships.push({ship:r.ship,n:r.n,role:'',note:''});added+=r.n;}state.ships.sort((a,b)=>ROLES.indexOf(a.role||roleOf(a.ship))-ROLES.indexOf(b.role||roleOf(b.ship))||a.ship.localeCompare(b.ship));return added;};
  root.addEventListener('click',async e=>{const b=e.target.closest('button[data-act]');if(!b)return;const act=b.dataset.act,i=Number(b.dataset.i);
    if(act==='add'){const ship=canon($('newShip').value,ref.map(s=>s.name));if(!ship){say('Type a ship name first.');return;}addShips([{ship,n:1}]);say(ship+' added.');changed();$('newShip')?.focus();return;}
    if(act==='remove'){const s=state.ships[i];if(!s)return;state.ships.splice(i,1);say(s.ship+' removed.');changed();return;}
    if(act==='more'||act==='less'){const s=state.ships[i];if(!s)return;s.n=Math.max(1,Math.min(99,s.n+(act==='more'?1:-1)));changed();return;}
    if(act==='paste-toggle'){pasteOpen=!pasteOpen;say('');draw();if(pasteOpen)$('pasteText')?.focus();return;}
    if(act==='paste-add'){const list=parseHangar($('pasteText').value,ref.map(s=>s.name));if(!list.length){say('No ships found in that. Paste the export file, or one ship per line.');return;}const n=addShips(list);pasteOpen=false;say(n+' ship'+(n===1?'':'s')+' added.');changed();return;}
    if(act==='from-org'){addShips(org||[]);say('Started from your org register entry.');changed();return;}
    if(act==='open'){onOpen?.(b.dataset.tab,b.dataset.ship);return;}
    if(act==='card'){onNeedCard?.();return;}
    if(act==='share-on'){if(!who()){onNeedCard?.();return;}state.share=true;save();say('Sharing is on. Your org entry now follows this list.');draw();await pushOrg(state.ships);return;}
    if(act==='share-off'){state.share=false;save();say('Sharing is off. Your org entry stays as it is until you take it off.');draw();return;}
    if(act==='org-clear'){await pushOrg([]);say('Your ships are off the org register.');return;}
  });
  root.addEventListener('change',e=>{const t=e.target,i=Number(t.dataset?.i),s=state.ships[i];if(!s)return;
    if(t.dataset.act==='role'){s.role=t.value===roleOf(s.ship)?'':t.value;changed();}
    else if(t.dataset.act==='note'){s.note=t.value.slice(0,80);save();}});
  root.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.dataset?.id==='newShip'){e.preventDefault();root.querySelector('[data-act="add"]')?.click();}});
  draw();
  fetch(shipsUrl).then(r=>r.ok?r.json():null).then(d=>{if(Array.isArray(d?.ships)){ref=d.ships.filter(s=>s&&s.name);draw();}}).catch(()=>{});
  if(who())loadOrg();else{let tries=0;const t=setInterval(()=>{if(who()){clearInterval(t);loadOrg();}else if(++tries>20)clearInterval(t);},1500);}
  return {refresh:loadOrg};
}
const api={mount,engine:{parseHangar,bestFor,covered,roleOf,canon,ROLES,KNOWN}};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window!=='undefined')window.VoyagerHangar=api;
})();
