/* Voyager player tools: Salvage, Route, Loadout, Bounty and Wikelo. Five small planners that share the Freight data
   (UEX prices, terminals, orbit distances, quantum drives) and the member's own Voyager Hangar list.
   Use: VoyagerTools.mount(kind, element, options), kind = 'salvage' | 'route' | 'loadout' | 'bounty' | 'wikelo'.
   Everything a member enters stays in their browser (localStorage). Loadout and Wikelo also read, for members with a card,
   what the org holds (the ops API) so they can show "the org has this"; Loadout can send a parts request.
   Voyager cannot see anyone's game state: holds, bounties and items are what the member enters. */
(function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Math.round(Number(n)||0).toLocaleString('en-US');
const num=(v,lo,hi,d=0)=>{const n=Number(v);return Number.isFinite(n)?Math.max(lo,Math.min(hi,n)):d;};
const store={get(k,d){try{const v=JSON.parse(localStorage.getItem(k)||'null');return v??d;}catch{return d;}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch{}}};
const hangar=()=>{const h=store.get('voyager-hangar',null);return Array.isArray(h?.ships)?h.ships.filter(s=>s&&s.ship):[];};
const hoursAgo=iso=>{const t=Date.parse(iso||'');return Number.isFinite(t)?(Date.now()-t)/3600000:null;};
const ageText=h=>h===null?'':h<1?'under an hour ago':h<36?Math.round(h)+' h ago':Math.round(h/24)+' days ago';
const bars=(rows,unit='',colour='var(--vf-amber)')=>{const top=Math.max(1e-9,...rows.map(r=>r[1]));return rows.map(([label,n,note])=>`<div class="vt-bar"><span>${esc(label)}${note?`<small>${esc(note)}</small>`:''}</span><div class="vf-bar" style="max-width:none"><i style="width:${Math.max(2,n/top*100)}%;background:${colour}"></i></div><b class="vf-num">${fmt(n)}${unit}</b></div>`).join('');};

// ---------- Salvage ----------
const SALVAGE_SHIPS=[['Vulture',12],['Fortune',16],['Salvation',6],['Reclaimer',420]];
const SALVAGE_MATERIALS=['Recycled Material Composite','Construction Materials'];
// The best places to sell a commodity: highest price first, from the Freight price feed.
function buyers(data,commodity,limit=5){
  const term=new Map((data?.terminals||[]).map(t=>[t.id,t]));
  return (data?.prices||[]).filter(p=>p.c===commodity&&p.sell>0&&term.has(p.t)).map(p=>({terminal:term.get(p.t),sell:p.sell,scu:p.scu_sell||0,age:hoursAgo(p.reported_at)})).sort((a,b)=>b.sell-a.sell).slice(0,limit);
}
// What a full hold is worth: share (0 to 1) of it RMC, the rest construction materials, each at its best price.
function salvageLoad(data,hold,share){
  const rmc=buyers(data,SALVAGE_MATERIALS[0],1)[0],cm=buyers(data,SALVAGE_MATERIALS[1],1)[0],a=Math.round(hold*share),b=hold-a;
  return {rmcScu:a,cmScu:b,rmcBest:rmc||null,cmBest:cm||null,value:a*(rmc?.sell||0)+b*(cm?.sell||0)};
}
// ---------- Route ----------
const pairKey=(a,b)=>a<b?a+'|'+b:b+'|'+a;
// One hop between two terminals. Same formula as Freight: quantum seconds = 1.5 x distance / drive speed + 20, plus six
// minutes for take-off and landing, three more through a jump point. est: no measured distance, a fixed estimate instead.
function leg(a,b,gm,speed){
  if(!a||!b||a.id===b.id)return {gm:0,quantum:0,mins:0,est:false};
  if(a.body===b.body)return {gm:0,quantum:0,mins:4,est:false,same:true};
  const d=gm?.[pairKey(a.body,b.body)],jump=a.system!==b.system;
  if(!(d>0)||!(speed>0))return {gm:d>0?d:0,quantum:0,mins:jump?26:12,est:true,jump};
  const q=(1.5*d*1000/speed+20)/60;return {gm:d,quantum:q,mins:q+6+(jump?3:0),est:false,jump};
}
function trip(stops,gm,speed){const legs=[];for(let i=0;i+1<stops.length;i++)legs.push({from:stops[i],to:stops[i+1],...leg(stops[i],stops[i+1],gm,speed)});
  return {legs,gm:legs.reduce((a,l)=>a+l.gm,0),mins:legs.reduce((a,l)=>a+l.mins,0),quantum:legs.reduce((a,l)=>a+l.quantum,0),est:legs.some(l=>l.est),jumps:legs.filter(l=>l.jump).length};}
// ---------- Bounty ----------
const BOUNTY_TIERS=[['VLRT','Very low risk'],['LRT','Low risk'],['MRT','Moderate risk'],['HRT','High risk'],['VHRT','Very high risk'],['ERT','Extreme risk'],['Group','Group bounty'],['Other','Other contract']];
// Your own numbers per tier from your log: how many, average pay, and aUEC per hour of flying.
function bountyStats(log){
  const by={};for(const e of log){const t=by[e.tier]=by[e.tier]||{tier:e.tier,n:0,pay:0,mins:0};t.n++;t.pay+=e.pay;t.mins+=e.mins;}
  const rows=Object.values(by).map(t=>({...t,avg:t.pay/t.n,perHour:t.mins>0?t.pay/t.mins*60:0})).sort((a,b)=>b.perHour-a.perHour);
  const ships={};for(const e of log)if(e.ship){const s=ships[e.ship]=ships[e.ship]||{ship:e.ship,n:0,pay:0,mins:0};s.n++;s.pay+=e.pay;s.mins+=e.mins;}
  return {rows,total:log.reduce((a,e)=>a+e.pay,0),mins:log.reduce((a,e)=>a+e.mins,0),ships:Object.values(ships).map(s=>({...s,perHour:s.mins>0?s.pay/s.mins*60:0})).sort((a,b)=>b.perHour-a.perHour)};
}
// ---------- Wikelo ----------
const progress=items=>{const need=items.reduce((a,i)=>a+i.need,0),have=items.reduce((a,i)=>a+Math.min(i.have,i.need),0);return {need,have,pct:need?Math.round(have/need*100):0,done:items.filter(i=>i.have>=i.need).length};};

function shell(root,cls){if(!root||root.dataset.vtMounted)return null;root.dataset.vtMounted='1';root.classList.add('vf','vt',cls);
  root.innerHTML='<p class="vf-note" data-id="msg" role="status" style="font-size:13px;min-height:18px"></p><div data-id="body" style="display:flex;flex-direction:column;gap:16px"></div>';
  const $=id=>root.querySelector('[data-id="'+id+'"]');return {$,say:t=>{$('msg').textContent=t||'';},body:html=>{$('body').innerHTML=html;}};}
const getJson=url=>fetch(url).then(r=>r.ok?r.json():null).catch(()=>null);
const whenSeen=(root,fn)=>{if(typeof IntersectionObserver!=='undefined'){const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){io.disconnect();fn();}});io.observe(root);}else fn();};
async function orgMe(o){const m=o.who?.();if(!m||!o.opsUrl)return null;try{const r=await fetch(o.opsUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'me',name:m.name,device:m.device})});return r.ok?await r.json():null;}catch{return null;}}

function mountSalvage(root,o){
  const ui=shell(root,'vt-salvage');if(!ui)return;const {$,say,body}=ui;let data=null,st={ship:'Vulture',hold:12,share:100,mins:60,...store.get('voyager-salvage',{})};
  const mine=hangar().map(s=>s.ship).filter(n=>SALVAGE_SHIPS.some(([x])=>x===n));if(mine.length&&!store.get('voyager-salvage',null)){st.ship=mine[0];st.hold=SALVAGE_SHIPS.find(([x])=>x===mine[0])[1];}
  function draw(){
    if(!data){body('<div class="vf-card" style="color:var(--vf-body)">Loading salvage prices…</div>');return;}
    const hold=num(st.hold,1,5000,12),share=num(st.share,0,100,100)/100,mins=num(st.mins,5,600,60),load=salvageLoad(data,hold,share),perHour=load.value/mins*60;
    const tbl=(name)=>{const rows=buyers(data,name,5);return `<section class="vf-card vf-tw" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>${esc(name)}</h4><span class="vf-note" style="font-size:13px">best buyers</span></div>${rows.length?`<table><thead><tr><th>Sell at</th><th>System</th><th>Per SCU</th><th>Reported</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td style="font-weight:600;white-space:normal">${esc(r.terminal.name)}</td><td>${esc(r.terminal.system)}</td><td class="vf-num" style="font-weight:700;color:${i?'var(--vf-text)':'var(--vf-amber)'}">${fmt(r.sell)}</td><td style="color:var(--vf-body)">${esc(ageText(r.age))}</td></tr>`).join('')}</tbody></table>`:'<p class="vf-note" style="font-size:13px">No buyer is reporting a price for this right now.</p>'}</section>`;};
    body(`<div class="vf-tiles"><div class="vf-tile"><span class="vf-lab">A full hold is worth</span><b class="vf-num" style="color:var(--vf-amber)">${fmt(load.value)}</b><span class="vf-note">aUEC at today's best prices</span></div>
<div class="vf-tile"><span class="vf-lab">At your pace</span><b class="vf-num">${fmt(perHour)}</b><span class="vf-note">aUEC an hour, ${fmt(mins)} min a load</span></div>
<div class="vf-tile"><span class="vf-lab">Sell RMC at</span><b class="vf-num" style="font-size:20px">${esc(load.rmcBest?.terminal.name||'No price')}</b><span class="vf-note">${load.rmcBest?fmt(load.rmcBest.sell)+' a SCU':''}</span></div>
<div class="vf-tile"><span class="vf-lab">Sell construction materials at</span><b class="vf-num" style="font-size:20px">${esc(load.cmBest?.terminal.name||'No price')}</b><span class="vf-note">${load.cmBest?fmt(load.cmBest.sell)+' a SCU':''}</span></div></div>
<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Your salvage run</h4><span class="vf-note" style="font-size:13px">${mine.length?'From your hangar: '+esc(mine.join(', ')):'Add your ships in Hangar to start from them'}</span></div>
<div class="vf-tools" style="border:0;padding:0;background:none"><label><span class="vf-lab">Ship</span><select class="vf-fld" data-id="ship">${SALVAGE_SHIPS.map(([n,h])=>`<option value="${n}"${n===st.ship?' selected':''}>${n} · ${h} SCU</option>`).join('')}<option value=""${SALVAGE_SHIPS.some(([n])=>n===st.ship)?'':' selected'}>Another ship</option></select></label>
<label><span class="vf-lab">Hold (SCU)</span><input class="vf-fld" data-id="hold" type="number" min="1" max="5000" value="${hold}" inputmode="numeric"></label>
<label><span class="vf-lab">Share that is RMC (%)</span><input class="vf-fld" data-id="share" type="number" min="0" max="100" step="5" value="${Math.round(share*100)}" inputmode="numeric"></label>
<label><span class="vf-lab">Minutes to fill and sell</span><input class="vf-fld" data-id="mins" type="number" min="5" max="600" step="5" value="${mins}" inputmode="numeric"></label></div>
<p class="vf-note" style="font-size:13px">This load: ${fmt(load.rmcScu)} SCU of RMC and ${fmt(load.cmScu)} SCU of construction materials. The time is yours to set: Voyager has no way to know how fast you scrape.</p></section>
<div class="vt-two">${tbl(SALVAGE_MATERIALS[0])}${tbl(SALVAGE_MATERIALS[1])}</div>
<section class="vf-card" style="display:flex;flex-direction:column;gap:8px"><h4>Order of work</h4><ol class="vt-steps"><li>Scrape the hull for RMC until the panels are clear.</li><li>Pull coolers, shields, power plants and quantum drives before you break the wreck: they are worth more whole, and the org keeps an inventory of them.</li><li>Fracture the frame and tractor the pieces in for construction materials.</li><li>Sell each material where it pays best, from the tables here.</li></ol>
<p class="vf-note">Prices from UEX${data.updated_at?', updated '+esc(ageText(hoursAgo(data.updated_at))):''}. Per-SCU prices move with stock, so a very large load may sell for less than this.</p></section>`);
  }
  root.addEventListener('change',e=>{const id=e.target.dataset?.id;if(!['ship','hold','share','mins'].includes(id))return;if(id==='ship'){st.ship=e.target.value;const h=SALVAGE_SHIPS.find(([n])=>n===st.ship);if(h)st.hold=h[1];}else st[id]=Number(e.target.value)||0;store.set('voyager-salvage',st);draw();});
  draw();whenSeen(root,async()=>{data=await getJson(o.pricesUrl||'api/freight');if(!data){say('Salvage prices are unavailable right now. Try again shortly.');data={terminals:[],prices:[]};}draw();});
}

function mountRoute(root,o){
  const ui=shell(root,'vt-route');if(!ui)return;const {$,say,body}=ui;let terms=[],gm=null,drives=[],st={stops:[],size:2,drive:'',...store.get('voyager-route',{})};
  const byId=id=>terms.find(t=>t.id===Number(id)),opts=sel=>{const sys={};for(const t of terms)(sys[t.system]=sys[t.system]||[]).push(t);return Object.keys(sys).sort().map(s=>`<optgroup label="${esc(s)}">${sys[s].sort((a,b)=>a.name.localeCompare(b.name)).map(t=>`<option value="${t.id}"${t.id===Number(sel)?' selected':''}>${esc(t.name)}</option>`).join('')}</optgroup>`).join('');};
  function draw(){
    if(!terms.length){body('<div class="vf-card" style="color:var(--vf-body)">Loading places and distances…</div>');return;}
    if(st.stops.length<2||!st.stops.every(byId))st.stops=[terms[0].id,terms[Math.min(terms.length-1,1)].id];
    const sizeDrives=drives.filter(d=>d.size===Number(st.size)).sort((a,b)=>b.speed-a.speed),drive=sizeDrives.find(d=>d.name===st.drive)||null,speeds=sizeDrives.map(d=>d.speed).sort((a,b)=>a-b),speed=drive?.speed||speeds[Math.floor(speeds.length/2)]||0;
    const stops=st.stops.map(byId),t=trip(stops,gm,speed);
    body(`<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Your route</h4><span class="vf-note" style="font-size:13px">${stops.length} stops</span></div>
${stops.map((s,i)=>`<div class="vt-stop"><span class="vf-lab">${i===0?'From':i===stops.length-1?'To':'Via'}</span><select class="vf-fld" data-act="stop" data-i="${i}" aria-label="Stop ${i+1}">${opts(s.id)}</select>${stops.length>2?`<button class="vf-btn" type="button" data-act="drop" data-i="${i}" aria-label="Remove stop ${i+1}">Remove</button>`:''}</div>`).join('')}
<div class="vf-tools" style="border:0;padding:0;background:none"><button class="vf-btn" type="button" data-act="add"${stops.length>=8?' disabled':''}>Add a stop</button><button class="vf-btn" type="button" data-act="flip">Reverse the route</button>
<label><span class="vf-lab">Drive size</span><select class="vf-fld" data-id="size">${[1,2,3,4].filter(z=>drives.some(d=>d.size===z)).map(z=>`<option value="${z}"${z===Number(st.size)?' selected':''}>Size ${z}</option>`).join('')}</select></label>
<label style="flex:1 1 200px"><span class="vf-lab">Quantum drive</span><select class="vf-fld" data-id="drive"><option value="">A typical size ${esc(st.size)} drive</option>${sizeDrives.map(d=>`<option value="${esc(d.name)}"${d.name===st.drive?' selected':''}>${esc(d.name)} · grade ${esc(d.grade)} · ${esc(d.cls)}</option>`).join('')}</select></label></div></section>
<div class="vf-tiles"><div class="vf-tile"><span class="vf-lab">Whole trip</span><b class="vf-num" style="color:var(--vf-amber)">${fmt(t.mins)} min</b><span class="vf-note">${t.est?'includes an estimated leg':'quantum, take-off and landing'}</span></div>
<div class="vf-tile"><span class="vf-lab">In quantum</span><b class="vf-num">${fmt(t.quantum)} min</b><span class="vf-note">${drive?esc(drive.name):'typical drive'}</span></div>
<div class="vf-tile"><span class="vf-lab">Distance</span><b class="vf-num">${t.gm.toFixed(1)} Gm</b><span class="vf-note">${t.legs.length} leg${t.legs.length===1?'':'s'}</span></div>
<div class="vf-tile"><span class="vf-lab">Jump points</span><b class="vf-num">${t.jumps}</b><span class="vf-note">${t.jumps?'fly the tunnel by hand':'stays in one system'}</span></div></div>
<section class="vf-card vf-tw" style="display:flex;flex-direction:column;gap:10px"><h4>Leg by leg</h4><table><thead><tr><th>Leg</th><th>Distance</th><th>In quantum</th><th>Door to door</th><th></th></tr></thead><tbody>${t.legs.map(l=>`<tr><td style="font-weight:600;white-space:normal">${esc(l.from.name)} → ${esc(l.to.name)}</td><td class="vf-num">${l.gm?l.gm.toFixed(1)+' Gm':l.same?'same orbit':l.from.id===l.to.id?'same place':'not measured'}</td><td class="vf-num">${l.quantum?fmt(l.quantum)+' min':'–'}</td><td class="vf-num" style="font-weight:700">${fmt(l.mins)} min</td><td style="color:var(--vf-body)">${l.jump?'Through a jump point':''}${l.est?(l.jump?' · ':'')+'Estimate':''}</td></tr>`).join('')}</tbody></table></section>
${sizeDrives.length?`<section class="vf-card" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>Would another drive help?</h4><span class="vf-note" style="font-size:13px">whole trip, size ${esc(st.size)} drives</span></div><div class="vt-bars">${bars(sizeDrives.slice(0,10).map(d=>[d.name,trip(stops,gm,d.speed).mins,'grade '+d.grade+' · '+d.cls]),' min','var(--vf-accent)')}</div></section>`:''}
<p class="vf-note">Distances between orbits are from UEX. Times use the same sums as Freight: a jump averages about two thirds of a drive's top speed, plus six minutes a leg for take-off and landing. Fuel is not shown: Voyager has no fuel data it can trust.</p>`);
  }
  root.addEventListener('change',e=>{const t=e.target;if(t.dataset.act==='stop'){st.stops[Number(t.dataset.i)]=Number(t.value);}else if(t.dataset.id==='size'){st.size=Number(t.value);st.drive='';}else if(t.dataset.id==='drive')st.drive=t.value;else return;store.set('voyager-route',st);draw();});
  root.addEventListener('click',e=>{const b=e.target.closest('button[data-act]');if(!b)return;const a=b.dataset.act;if(a==='add'&&st.stops.length<8)st.stops.splice(st.stops.length-1,0,st.stops[st.stops.length-1]);else if(a==='drop'&&st.stops.length>2)st.stops.splice(Number(b.dataset.i),1);else if(a==='flip')st.stops.reverse();else return;store.set('voyager-route',st);draw();});
  draw();whenSeen(root,async()=>{const [p,d,s]=await Promise.all([getJson(o.pricesUrl||'api/freight'),getJson(o.distancesUrl||'api/freight/distances'),getJson(o.shipsUrl||'api/freight/ships')]);
    terms=Array.isArray(p?.terminals)?p.terminals:[];gm=d?.gm||null;drives=Array.isArray(s?.drives)?s.drives:[];if(!terms.length){say('Places are unavailable right now. Try again shortly.');body('');return;}draw();});
}

function mountLoadout(root,o){
  const ui=shell(root,'vt-loadout');if(!ui)return;const {$,say,body}=ui;let drives=[],inv=null,st={ship:'',builds:{},...store.get('voyager-loadout',{})},busy=false;
  const TYPES=['Power plant','Shield generator','Cooler','Quantum drive'];
  const orgRows=(type,size)=>(inv?.rows||[]).filter(r=>(!type||r.type===type)&&(!size||r.size===Number(size)));
  const held=name=>(inv?.rows||[]).filter(r=>r.item.toLowerCase()===String(name).toLowerCase()).reduce((a,r)=>a+r.qty,0);
  const known=()=>[...new Set([...(inv?.rows||[]).map(r=>r.item),...drives.map(d=>d.name)])].sort((a,b)=>a.localeCompare(b));
  function draw(){
    const ships=hangar().map(s=>s.ship),all=[...new Set([...ships,...Object.keys(st.builds)])];if(!st.ship||!all.includes(st.ship))st.ship=all[0]||'';
    const build=st.builds[st.ship]||[],browseType=st.type||'Shield generator',browseSize=st.size||'',rows=orgRows(browseType,browseSize),qd=browseType==='Quantum drive'?drives.filter(d=>!browseSize||d.size===Number(browseSize)).sort((a,b)=>b.speed-a.speed):[];
    body(`<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Your build</h4><span class="vf-note" style="font-size:13px">Kept in this browser</span></div>
<div class="vf-tools" style="border:0;padding:0;background:none"><label style="flex:1 1 220px"><span class="vf-lab">Ship</span>${all.length?`<select class="vf-fld" data-id="ship">${all.map(n=>`<option${n===st.ship?' selected':''}>${esc(n)}</option>`).join('')}</select>`:'<input class="vf-fld" disabled value="No ships yet">'}</label>
<label style="flex:1 1 200px"><span class="vf-lab">Or another ship</span><input class="vf-fld" data-id="newShip" maxlength="48" placeholder="Ship name"></label><button class="vf-btn" type="button" data-act="ship-add">Start a build for it</button></div>
${st.ship?`${build.length?`<div class="vf-tw"><table><thead><tr><th>Slot</th><th>Fitted</th><th>Org stock</th><th></th></tr></thead><tbody>${build.map((p,i)=>{const h=held(p.item),d=drives.find(x=>x.name.toLowerCase()===p.item.toLowerCase());return `<tr><td>${esc(p.type)}</td><td style="font-weight:600;white-space:normal">${esc(p.item)}${d?` <span class="vf-note">size ${d.size} · ${fmt(d.speed)} km/s</span>`:''}</td><td>${inv?(h?`<span class="vt-tag ok">Org holds ${h}</span>`:'<span class="vt-tag">Not in org stock</span>'):'<span class="vf-note">find your card to see</span>'}</td><td><button class="vf-btn" type="button" data-act="part-drop" data-i="${i}" style="min-height:36px" aria-label="Remove ${esc(p.item)}">Remove</button></td></tr>`;}).join('')}</tbody></table></div>`:'<p class="vf-note" style="font-size:13px">Nothing fitted yet. Add the components on this ship, or the ones you want.</p>'}
<div class="vf-tools" style="border:0;padding:0;background:none"><label><span class="vf-lab">Slot</span><select class="vf-fld" data-id="pType">${TYPES.map(t=>`<option>${t}</option>`).join('')}</select></label><label style="flex:1 1 220px"><span class="vf-lab">Component</span><input class="vf-fld" data-id="pItem" list="vt-parts" maxlength="40" placeholder="Start typing a name" autocomplete="off"></label><datalist id="vt-parts">${known().map(n=>`<option value="${esc(n)}">`).join('')}</datalist><button class="vf-btn vf-pri" type="button" data-act="part-add">Add to the build</button></div>`:'<p class="vf-note" style="font-size:13px">Add your ships in Hangar, or name one here, to start a build.</p>'}</section>
<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>What is there to fit</h4><span class="vf-note" style="font-size:13px">${inv?'The org inventory'+(browseType==='Quantum drive'?', and every drive UEX lists':''):'Find your card to see what the org holds'}</span></div>
<div class="vf-tools" style="border:0;padding:0;background:none"><label><span class="vf-lab">Type</span><select class="vf-fld" data-id="type">${TYPES.map(t=>`<option${t===browseType?' selected':''}>${t}</option>`).join('')}</select></label><label><span class="vf-lab">Size</span><select class="vf-fld" data-id="size"><option value="">Any size</option>${[1,2,3,4].map(z=>`<option value="${z}"${String(z)===String(browseSize)?' selected':''}>Size ${z}</option>`).join('')}</select></label></div>
${rows.length?`<div class="vf-tw"><table><thead><tr><th>Component</th><th>Size</th><th>Grade</th><th>Class</th><th>Org holds</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr${r.qty?'':' style="opacity:.55"'}><td style="font-weight:600">${esc(r.item)}</td><td class="vf-num">${r.size||''}</td><td>${esc(r.grade)}</td><td>${esc(r.cls)}</td><td class="vf-num" style="font-weight:700;color:${r.qty?'var(--vf-amber)':'var(--vf-mute)'}">${r.qty}</td><td>${r.qty?`<button class="vf-btn" type="button" data-act="ask" data-inv="${esc(r.id)}" style="min-height:36px" aria-label="Ask the org for ${esc(r.item)}">Ask the org for it</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:inv?`<p class="vf-note" style="font-size:13px">The org holds no ${esc(browseType.toLowerCase())}${browseSize?' of size '+esc(browseSize):''} right now.</p>`:''}
${qd.length?`<div class="vf-rhead"><b style="font-weight:600">Quantum drives by speed</b><span class="vf-note" style="font-size:13px">km/s, from UEX</span></div><div class="vt-bars">${bars(qd.slice(0,12).map(d=>[d.name,d.speed,'size '+d.size+' · grade '+d.grade+' · '+d.cls+(held(d.name)?' · org holds '+held(d.name):'')]),'','var(--vf-accent)')}</div>`:''}
<p class="vf-note">${o.who?.()?'Asking sends a parts request to leadership for the ship selected above. ':''}Voyager has speed data for quantum drives only; for power, shield and cooling numbers check a fitting tool such as erkul.games.</p></section>`);
  }
  root.addEventListener('change',e=>{const id=e.target.dataset?.id;if(id==='ship')st.ship=e.target.value;else if(id==='type')st.type=e.target.value;else if(id==='size')st.size=e.target.value;else return;store.set('voyager-loadout',st);draw();});
  root.addEventListener('click',async e=>{const b=e.target.closest('button[data-act]');if(!b)return;const a=b.dataset.act;
    if(a==='ship-add'){const n=($('newShip').value||'').trim().slice(0,48);if(!n){say('Type a ship name first.');return;}st.builds[n]=st.builds[n]||[];st.ship=n;}
    else if(a==='part-add'){const item=($('pItem').value||'').trim().slice(0,40);if(!item){say('Type a component name first.');return;}const list=st.builds[st.ship]=st.builds[st.ship]||[];if(list.length>=24){say('That build is full.');return;}list.push({type:$('pType').value,item:known().find(n=>n.toLowerCase()===item.toLowerCase())||item});say('');}
    else if(a==='part-drop'){(st.builds[st.ship]||[]).splice(Number(b.dataset.i),1);}
    else if(a==='ask'){const m=o.who?.();if(!m){say('Find your card first.');o.onNeedCard?.();return;}if(busy)return;busy=true;try{const r=await fetch(o.opsUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'part-ask',name:m.name,device:m.device,inv:b.dataset.inv,ship:st.ship,why:'From Voyager Loadout'})}),d=await r.json().catch(()=>({}));say(r.ok?'Request sent to leadership. Track it under Parts requests on the Org record page.':d.message||'That did not go through.');if(r.ok&&d.me?.inventory)inv=d.me.inventory;}catch{say('That did not go through. Check your connection and try again.');}busy=false;}
    else return;store.set('voyager-loadout',st);draw();});
  draw();whenSeen(root,async()=>{const [s,d]=await Promise.all([getJson(o.shipsUrl||'api/freight/ships'),orgMe(o)]);drives=Array.isArray(s?.drives)?s.drives:[];inv=d?.me?.inventory||null;draw();});
}

function mountBounty(root,o){
  const ui=shell(root,'vt-bounty');if(!ui)return;const {$,say,body}=ui;let st={log:[],...store.get('voyager-bounty',{})};st.log=Array.isArray(st.log)?st.log.slice(0,400):[];
  function draw(){
    const stats=bountyStats(st.log),week=st.log.filter(e=>Date.now()-e.at<7*86400000),combat=hangar().filter(s=>(s.role||'')==='Combat'||(!s.role&&window.VoyagerHangar?.engine.roleOf(s.ship)==='Combat')).map(s=>s.ship),best=stats.rows[0];
    body(`<div class="vf-tiles"><div class="vf-tile"><span class="vf-lab">Bounties logged</span><b class="vf-num">${fmt(st.log.length)}</b><span class="vf-note">${week.length} in the last 7 days</span></div>
<div class="vf-tile"><span class="vf-lab">Earned</span><b class="vf-num" style="color:var(--vf-amber)">${fmt(stats.total)}</b><span class="vf-note">aUEC, all logged</span></div>
<div class="vf-tile"><span class="vf-lab">Your pace</span><b class="vf-num">${fmt(stats.mins?stats.total/stats.mins*60:0)}</b><span class="vf-note">aUEC an hour over ${fmt(stats.mins)} min</span></div>
<div class="vf-tile"><span class="vf-lab">Pays you best</span><b class="vf-num" style="font-size:22px">${esc(best?best.tier:'Log a few')}</b><span class="vf-note">${best?fmt(best.perHour)+' aUEC an hour':'to see your best tier'}</span></div></div>
<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Log a bounty</h4><span class="vf-note" style="font-size:13px">Kept in this browser</span></div>
<div class="vf-tools" style="border:0;padding:0;background:none"><label><span class="vf-lab">Contract</span><select class="vf-fld" data-id="tier">${BOUNTY_TIERS.map(([k,n])=>`<option value="${k}"${k===(st.last?.tier||'MRT')?' selected':''}>${k} · ${n}</option>`).join('')}</select></label>
<label><span class="vf-lab">Paid (aUEC)</span><input class="vf-fld" data-id="pay" type="number" min="1" inputmode="numeric" placeholder="38000"></label>
<label><span class="vf-lab">Minutes it took</span><input class="vf-fld" data-id="mins" type="number" min="1" max="600" inputmode="numeric" placeholder="8"></label>
<label style="flex:1 1 180px"><span class="vf-lab">Ship</span><input class="vf-fld" data-id="ship" list="vt-combat" maxlength="48" value="${esc(st.last?.ship||combat[0]||'')}" placeholder="What you flew"></label><datalist id="vt-combat">${[...new Set([...combat,...hangar().map(s=>s.ship)])].map(n=>`<option value="${esc(n)}">`).join('')}</datalist>
<button class="vf-btn vf-pri" type="button" data-act="log">Log it</button></div></section>
${stats.rows.length?`<div class="vt-two"><section class="vf-card" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>What pays you best</h4><span class="vf-note" style="font-size:13px">aUEC an hour, from your log</span></div><div class="vt-bars">${bars(stats.rows.map(r=>[r.tier,r.perHour,r.n+' done · average '+fmt(r.avg)+' aUEC']))}</div></section>
<section class="vf-card" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>Which ship earns most</h4><span class="vf-note" style="font-size:13px">aUEC an hour</span></div>${stats.ships.length?`<div class="vt-bars">${bars(stats.ships.slice(0,8).map(r=>[r.ship,r.perHour,r.n+' bounties']),'','var(--vf-accent)')}</div>`:'<p class="vf-note" style="font-size:13px">Name the ship when you log a bounty to compare them.</p>'}</section></div>
<section class="vf-card vf-tw" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>Your log</h4><button class="vf-btn" type="button" data-act="clear" style="min-height:36px">Clear the log</button></div><table><thead><tr><th>When</th><th>Contract</th><th>Ship</th><th>Paid</th><th>Minutes</th><th></th></tr></thead><tbody>${st.log.slice(0,30).map((e,i)=>`<tr><td>${esc(new Date(e.at).toLocaleDateString([], {day:'numeric',month:'short'}))}</td><td style="font-weight:600">${esc(e.tier)}</td><td>${esc(e.ship)}</td><td class="vf-num">${fmt(e.pay)}</td><td class="vf-num">${fmt(e.mins)}</td><td><button class="vf-btn" type="button" data-act="drop" data-i="${i}" style="min-height:36px" aria-label="Remove this entry">Remove</button></td></tr>`).join('')}</tbody></table></section>`:''}
<p class="vf-note">${combat.length?'Combat ships in your hangar: '+esc(combat.join(', '))+'. ':''}Payouts and reputation ranks change with every patch and Voyager cannot read them from the game, so this works from what you log rather than from a pay table.</p>`);
  }
  root.addEventListener('click',e=>{const b=e.target.closest('button[data-act]');if(!b)return;const a=b.dataset.act;
    if(a==='log'){const pay=num($('pay').value,0,99999999),mins=num($('mins').value,0,600);if(!(pay>0)||!(mins>0)){say('Enter what it paid and how long it took.');return;}const e2={at:Date.now(),tier:$('tier').value,pay,mins,ship:($('ship').value||'').trim().slice(0,48)};st.log.unshift(e2);st.log=st.log.slice(0,400);st.last={tier:e2.tier,ship:e2.ship};say('Logged.');}
    else if(a==='drop'){st.log.splice(Number(b.dataset.i),1);}
    else if(a==='clear'){if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Press again to clear everything';return;}st.log=[];say('Log cleared.');}
    else return;store.set('voyager-bounty',st);draw();});
  draw();
}

function mountWikelo(root,o){
  const ui=shell(root,'vt-wikelo');if(!ui)return;const {$,say,body}=ui;let st={lists:[],open:0,...store.get('voyager-wikelo',{})},board=null,orgLoot=null;st.lists=Array.isArray(st.lists)?st.lists.slice(0,12):[];
  function draw(){
    const list=st.lists[st.open]||st.lists[0]||null,goals=board?.org?.goals||[],names=board?.lootItems||[];if(list&&!st.lists[st.open])st.open=0;
    const p=list?progress(list.items):null;
    body(`<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>What you are working towards</h4><span class="vf-note" style="font-size:13px">Kept in this browser</span></div>
${st.lists.length?`<div class="vf-views" role="tablist" aria-label="Your lists" style="align-self:flex-start;flex-wrap:wrap">${st.lists.map((l,i)=>`<button type="button" role="tab" data-act="open" data-i="${i}" aria-selected="${i===st.open}">${esc(l.name)}</button>`).join('')}</div>`:'<p class="vf-note" style="font-size:13px">Start a list for the reward you want from Wikelo, then add each item it asks for.</p>'}
<div class="vf-tools" style="border:0;padding:0;background:none"><label style="flex:1 1 220px"><span class="vf-lab">New list</span><input class="vf-fld" data-id="newName" maxlength="48" placeholder="The reward you want"></label><button class="vf-btn vf-pri" type="button" data-act="new">Start the list</button>
${goals.length?`<label style="flex:1 1 220px"><span class="vf-lab">Or copy an org goal</span><select class="vf-fld" data-id="goal">${goals.map((g,i)=>`<option value="${i}">${esc(g.name)}</option>`).join('')}</select></label><button class="vf-btn" type="button" data-act="copy">Copy it</button>`:''}</div></section>
${list?`<div class="vf-tiles"><div class="vf-tile"><span class="vf-lab">Overall</span><b class="vf-num" style="color:var(--vf-amber)">${p.pct}%</b><span class="vf-note">${fmt(p.have)} of ${fmt(p.need)} items</span></div><div class="vf-tile"><span class="vf-lab">Lines complete</span><b class="vf-num">${p.done} of ${list.items.length}</b><span class="vf-note">${list.items.length&&p.done===list.items.length?'ready to turn in':'still collecting'}</span></div></div>
<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>${esc(list.name)}</h4><button class="vf-btn" type="button" data-act="del" style="min-height:36px">Delete this list</button></div>
${list.items.map((it,i)=>{const done=it.have>=it.need,org=orgLoot?.[it.item];return `<div class="vt-need${done?' done':''}"><div class="vf-rhead"><b style="font-weight:600;overflow-wrap:anywhere">${esc(it.item)}</b><b class="vf-num" style="font-size:20px;color:${done?'var(--vf-green,#7fe3b0)':'var(--vf-text)'}">${fmt(it.have)} of ${fmt(it.need)}</b></div><div class="vf-bar" style="max-width:none"><i style="width:${Math.max(2,Math.min(100,it.have/it.need*100))}%;background:${done?'var(--vf-green,#7fe3b0)':'var(--vf-amber)'}"></i></div>
<div class="vf-rhead"><span class="vf-note">${org?'The org has brought back '+fmt(org)+' of these':''}</span><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="vf-btn" type="button" data-act="less" data-i="${i}" style="min-height:36px;min-width:44px" aria-label="One fewer ${esc(it.item)}"${it.have>0?'':' disabled'}>−</button><button class="vf-btn" type="button" data-act="more" data-i="${i}" style="min-height:36px;min-width:44px" aria-label="One more ${esc(it.item)}">+</button><button class="vf-btn" type="button" data-act="full" data-i="${i}" style="min-height:36px"${done?' disabled':''}>Got them all</button><button class="vf-btn" type="button" data-act="item-drop" data-i="${i}" style="min-height:36px" aria-label="Remove ${esc(it.item)}">Remove</button></div></div></div>`;}).join('')}
<div class="vf-tools" style="border:0;padding:0;background:none"><label style="flex:2 1 240px"><span class="vf-lab">Item it asks for</span><input class="vf-fld" data-id="item" list="vt-loot" maxlength="60" placeholder="Start typing an item" autocomplete="off"></label><datalist id="vt-loot">${names.map(n=>`<option value="${esc(n)}">`).join('')}</datalist><label><span class="vf-lab">How many</span><input class="vf-fld" data-id="need" type="number" min="1" max="9999" value="1" inputmode="numeric"></label><button class="vf-btn" type="button" data-act="item-add">Add the item</button></div></section>`:''}
<p class="vf-note">Wikelo's recipes change with patches and Voyager does not have a list of them it can trust, so you enter what the reward asks for in game. Counts are what you enter.</p>`);
  }
  root.addEventListener('click',e=>{const b=e.target.closest('button[data-act]');if(!b)return;const a=b.dataset.act,list=st.lists[st.open],i=Number(b.dataset.i);
    if(a==='new'){const n=($('newName').value||'').trim().slice(0,48);if(!n){say('Name the reward first.');return;}if(st.lists.length>=12){say('Delete a list first; twelve is the most.');return;}st.lists.push({name:n,items:[]});st.open=st.lists.length-1;say('');}
    else if(a==='copy'){const g=(board?.org?.goals||[])[Number($('goal').value)];if(!g||st.lists.length>=12)return;st.lists.push({name:g.name,items:g.recipe.map(([item,need])=>({item,need,have:0}))});st.open=st.lists.length-1;say('Copied from the org goal.');}
    else if(a==='open'){st.open=i;}
    else if(!list)return;
    else if(a==='del'){if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Press again to delete';return;}st.lists.splice(st.open,1);st.open=0;}
    else if(a==='item-add'){const item=($('item').value||'').trim().slice(0,60),need=num($('need').value,1,9999,1);if(!item){say('Type the item first.');return;}if(list.items.length>=24){say('That list is full.');return;}const ex=list.items.find(x=>x.item.toLowerCase()===item.toLowerCase());if(ex)ex.need=need;else list.items.push({item,need,have:0});say('');}
    else if(a==='more'||a==='less'){const it=list.items[i];if(!it)return;it.have=Math.max(0,Math.min(9999,it.have+(a==='more'?1:-1)));}
    else if(a==='full'){const it=list.items[i];if(it)it.have=it.need;}
    else if(a==='item-drop'){list.items.splice(i,1);}
    else return;store.set('voyager-wikelo',st);draw();});
  draw();whenSeen(root,async()=>{board=o.opsUrl?await getJson(o.opsUrl):null;draw();const d=await orgMe(o);orgLoot=d?.me?.record?.loot||null;if(orgLoot)draw();});
}

const MOUNTS={salvage:mountSalvage,route:mountRoute,loadout:mountLoadout,bounty:mountBounty,wikelo:mountWikelo};
const api={mount:(kind,root,options={})=>MOUNTS[kind]?.(root,options),engine:{buyers,salvageLoad,leg,trip,pairKey,bountyStats,progress,SALVAGE_SHIPS,SALVAGE_MATERIALS,BOUNTY_TIERS}};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window!=='undefined')window.VoyagerTools=api;
})();
