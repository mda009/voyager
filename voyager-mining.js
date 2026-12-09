/* Voyager Mining: a mining planner for Star Citizen. What to mine with your ship, where to find it, the laser, modules
   and gadgets to fit for it, and where to refine and sell it.

   One script for both homes, like Voyager Freight (it uses that page's styles, voyager-freight.css, plus
   voyager-mining.css): the website's Mining page and the Mining page in the Voyager app.
   Use: VoyagerMining.mount(element,{dataUrl}). Data comes from the site Worker (see site/mining-feed.mjs):
     dataUrl+'/ores'    ores and where they are found (Star Citizen Wiki API, api.star-citizen.wiki)
     dataUrl+'/market'  what each ore sells for, refineries and their yield bonuses (UEX, uexcorp.space)
     dataUrl+'/gear'    mining lasers, modules and gadgets with their modifiers and shop prices (UEX)
     pricesUrl          the Freight price file, for where a refined ore sells (optional)

   Nothing here talks to the game. The ship, system and ore last chosen are kept in this browser (localStorage). The
   fit-out ranking is a rule of thumb worked out from the gear's listed modifiers, not a simulation of the mining laser. */
(()=>{'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Math.round(n).toLocaleString('en-US');

// ---------- engine (no DOM) ----------
// How each ship mines. method picks the deposits it can work (ship, roc = ground vehicle, fps = by hand); laser = the size
// of mining head it takes and heads = how many; fixed = a laser that cannot be swapped; scu = ore it carries.
// These few facts are built in (no data source lists them together); check your own ship on erkul.games.
const SHIPS=[
  {id:'prospector',name:'Prospector',method:'ship',laser:1,heads:1,scu:32,crew:'Solo'},
  {id:'golem',name:'Golem',method:'ship',laser:1,heads:1,scu:32,fixed:'Pitman',crew:'Solo'},
  {id:'mole',name:'MOLE',method:'ship',laser:2,heads:3,scu:96,crew:'2 to 4'},
  {id:'roc',name:'ROC',method:'roc',scu:1.2,crew:'Solo, needs a carrier ship'},
  {id:'rocds',name:'ROC-DS',method:'roc',scu:3.4,crew:'2, needs a carrier ship'},
  {id:'hand',name:'Hand mining (multi-tool)',method:'fps',scu:0,crew:'On foot'}];
const METHOD_LABEL={ship:'Ship mining',roc:'Ground vehicle (ROC)',fps:'Hand mining'};
const shipById=id=>SHIPS.find(s=>s.id===id)||SHIPS[0];
// What an ore is worth per SCU: its refined price when it has one, otherwise what it sells for as mined.
const oreValue=(market,name)=>{const m=market?.ores?.[name];return m?(m.refined||m.raw?.price||0):0;};
// How hard a rock of this ore is to crack: resistance (-1 to 1; above 0 the rock fights the laser) and instability (0 to 1000).
function difficulty(ore){
  const r=Math.max(0,Number(ore.resistance)||0),i=Math.min(1,Math.max(0,(Number(ore.instability)||0)/1000)),score=r*0.6+i*0.4;
  return {score,label:score<0.2?'Easy':score<0.45?'Moderate':score<0.7?'Hard':'Very hard',colour:score<0.2?'var(--vf-green)':score<0.45?'var(--vf-accent)':score<0.7?'var(--vf-amber)':'var(--vf-red)'};
}
// The places an ore is found with this method, the most sites and deposit entries first. system '' = every system.
function placesFor(data,ore,method,system=''){
  return (ore?.[method]||[]).map(([i,qmin,qmax,entries,sites])=>({place:data.places[i],index:i,qmin,qmax,entries,sites})).filter(r=>r.place&&(!system||r.place.s===system)).sort((a,b)=>b.sites*b.entries-a.sites*a.entries||a.place.n.localeCompare(b.place.n));
}
// Every ore this method can mine, the most valuable first.
function oreRows(data,market,method,system=''){
  return (data?.ores||[]).map(ore=>{const places=placesFor(data,ore,method,system);return {ore,places,value:oreValue(market,ore.name),raw:market?.ores?.[ore.name]?.raw||null,refined:market?.ores?.[ore.name]?.refined||0,difficulty:difficulty(ore)};})
    .filter(r=>r.places.length).sort((a,b)=>b.value-a.value||a.ore.name.localeCompare(b.ore.name));
}
// The ores found at one place with this method, the most valuable first.
function oresAt(data,market,index,method){
  return (data?.ores||[]).map(ore=>{const row=(ore[method]||[]).find(r=>r[0]===index);return row?{ore,value:oreValue(market,ore.name),entries:row[3],sites:row[4]}:null;}).filter(Boolean).sort((a,b)=>b.value-a.value);
}
// Places ranked for a method: `rich` is the value per SCU of the ores there, weighted by how many deposit entries each has.
// It says which places lean towards valuable ore; it is not a chance of finding it.
function bestPlaces(data,market,method,system='',limit=12){
  return (data?.places||[]).map((place,index)=>{const ores=oresAt(data,market,index,method);if(!ores.length||(system&&place.s!==system))return null;
    const weight=ores.reduce((a,o)=>a+o.entries,0);return {place,index,ores,rich:weight?ores.reduce((a,o)=>a+o.value*o.entries,0)/weight:0,top:ores[0]};}).filter(Boolean).sort((a,b)=>b.rich-a.rich).slice(0,limit);
}
// Fit-out. A piece of gear is scored against the ore: lowering resistance counts for as much as the ore resists, steadying
// the laser for as much as the ore is unstable; a wider charge window, a faster charge, less inert material and more power
// always help a little. All modifiers are in percent.
function gearScore(g,ore,extra=0){
  const need={res:Math.max(0,Number(ore?.resistance)||0),inst:Math.min(1,Math.max(0,(Number(ore?.instability)||0)/1000))};
  return need.res*-(g.res||0)*1.2+need.inst*-(g.inst||0)+0.35*(g.win||0)+0.15*(g.rate||0)+0.1*-(g.inert||0)+extra;
}
const cheapest=g=>g?.shops?.[0]?.price||0;
function fitFor(ship,ore,gear){
  if(!ship||ship.method!=='ship'||!gear)return null;
  const sized=(gear.lasers||[]).filter(l=>l.size===ship.laser),median=(()=>{const p=sized.map(l=>l.power[1]).sort((a,b)=>a-b);return p.length?p[Math.floor(p.length/2)]:1;})();
  const bespoke=SHIPS.map(x=>x.fixed).filter(Boolean),pool=ship.fixed?(gear.lasers||[]).filter(l=>l.name===ship.fixed):sized.filter(l=>!bespoke.includes(l.name)); // a ship's own fixed laser is not for sale to others
  // Laser power matters more the harder the rock resists: a weak laser cannot crack a big resistant rock at all.
  const powerWeight=30+40*Math.max(0,Number(ore?.resistance)||0);
  const lasers=pool.map(l=>({laser:l,score:gearScore(l,ore,(l.power[1]-median)/median*powerWeight)})).sort((a,b)=>b.score-a.score);
  const best=lasers[0]?.laser||null,slots=best?best.slots:0;
  const rank=(list,extra)=>list.map(g=>({gear:g,score:gearScore(g,ore,extra(g))})).filter(r=>r.score>0).sort((a,b)=>b.score-a.score);
  const passive=rank((gear.modules||[]).filter(m=>!m.active&&(m.res!==null||m.inst!==null||m.win!==null||m.rate!==null||m.inert!==null||m.power!==null)),m=>0.2*(m.power||0)+0.05*(m.extract||0));
  const active=rank((gear.modules||[]).filter(m=>m.active),m=>0.2*(m.power||0));
  const gadgets=rank(gear.gadgets||[],g=>0.1*(g.cluster||0));
  const modules=passive.slice(0,slots).map(r=>r.gear);
  const cost=(best?cheapest(best)*ship.heads:0)+modules.reduce((a,m)=>a+cheapest(m),0)*ship.heads+(gadgets[0]?cheapest(gadgets[0].gear):0);
  return {lasers,best,slots,modules,passive,active,gadgets,cost,fixed:!!ship.fixed};
}
// Where to refine an ore (the biggest yield bonus first) and where it sells once refined (from the Freight price file).
function refineFor(market,prices,name){
  const refineries=(market?.refineries||[]).filter(r=>r.bonus&&r.bonus[name]!==undefined).map(r=>({...r,value:r.bonus[name]})).sort((a,b)=>b.value-a.value);
  const term=new Map((prices?.terminals||[]).map(t=>[t.id,t]));
  const sells=(prices?.prices||[]).filter(p=>p.c===name&&p.sell>0&&term.has(p.t)).map(p=>({terminal:term.get(p.t),price:p.sell,reported_at:p.reported_at})).sort((a,b)=>b.price-a.price).slice(0,6);
  return {refineries,sells,ore:market?.ores?.[name]||null,methods:market?.methods||[]};
}
const engine={SHIPS,METHOD_LABEL,shipById,oreValue,difficulty,placesFor,oreRows,oresAt,bestPlaces,gearScore,fitFor,refineFor};

// ---------- page ----------
// suffix: added to the three data addresses, for a copy of the page that reads plain files (dataUrl+'/ores.json').
function mount(root,{dataUrl='api/mining',pricesUrl='api/freight',storageKey='voyager-mining',suffix=''}={}){
  if(!root||root.dataset.vmMounted)return;root.dataset.vmMounted='1';root.classList.add('vf','vm');
  const store={get(k,d){try{const v=localStorage.getItem(storageKey+'-'+k);return v?JSON.parse(v):d;}catch{return d;}},set(k,v){try{localStorage.setItem(storageKey+'-'+k,JSON.stringify(v));}catch{}}};
  let data=null,market=null,gear=null,prices=null,view='ores';const saved=store.get('form',null)||{};
  root.innerHTML=`
<div class="vf-head">
 <div class="vf-views" role="tablist" aria-label="Mining">
  <button type="button" role="tab" data-view="ores">What to mine</button><button type="button" role="tab" data-view="places">Where to find it</button><button type="button" role="tab" data-view="fit">Fit-out</button><button type="button" role="tab" data-view="refine">Refine &amp; sell</button>
 </div>
 <span class="vf-chip" data-id="chip" role="status"><span class="vf-dot" style="background:var(--vf-mute)"></span>Loading mining data…</span>
</div>
<p class="vf-warn" data-id="problem" hidden></p>
<form class="vf-card vm-bar" data-id="form" autocomplete="off">
 <label><span class="vf-lab">Ship</span><select class="vf-fld" data-id="ship">${SHIPS.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
 <label><span class="vf-lab">System</span><select class="vf-fld" data-id="system"><option value="">All systems</option></select></label>
 <label><span class="vf-lab">Target ore</span><select class="vf-fld" data-id="ore"></select></label>
 <span class="vf-note" data-id="shipNote" style="grid-column:1/-1"></span>
</form>

<div data-pane="ores" style="display:flex;flex-direction:column;gap:12px">
 <div class="vf-rhead"><h3 data-id="oresTitle">What to mine</h3><span class="vf-note" style="font-size:13px">Most valuable first. Value is what a refined SCU sells for; gems are sold as mined.</span></div>
 <div class="vm-grid" data-id="oreCards"></div>
</div>

<div data-pane="places" hidden style="display:flex;flex-direction:column;gap:12px">
 <div class="vf-card vf-tw"><div class="vf-rhead" style="margin-bottom:8px"><h3 data-id="placesTitle"></h3><span class="vf-note" data-id="placesNote" style="font-size:13px"></span></div>
  <table><thead><tr><th>Place</th><th>Type</th><th>Around</th><th>System</th><th class="vf-r">Sites</th><th class="vf-r">Deposit entries</th><th class="vf-r">Quality</th><th></th></tr></thead><tbody data-id="placeRows"></tbody></table></div>
 <div class="vf-card vf-tw"><div class="vf-rhead" style="margin-bottom:8px"><h3 data-id="richTitle"></h3><span class="vf-note" style="font-size:13px">Places that lean towards valuable ore for your ship</span></div>
  <table><thead><tr><th>Place</th><th>Around</th><th>System</th><th>Best ore there</th><th>Also</th><th class="vf-r">Leaning value / SCU</th></tr></thead><tbody data-id="richRows"></tbody></table></div>
 <p class="vf-note">Where each ore can appear comes from the game's own deposit tables by way of the Star Citizen Wiki API (api.star-citizen.wiki). "Deposit entries" counts how many deposit types at a place carry the ore: more entries means more kinds of rock there can hold it, not a percentage chance. The asteroid mining sites are folded into "Mining Base sites" (Stanton) and "RMB sites" (Pyro).</p>
</div>

<div data-pane="fit" hidden style="display:flex;flex-direction:column;gap:12px">
 <div class="vf-card" data-id="fitNone" hidden style="color:var(--vf-body)"></div>
 <div class="vf-card" data-id="kit" style="display:flex;flex-direction:column;gap:10px"></div>
 <div class="vf-card vf-tw" data-id="laserCard"><div class="vf-rhead" style="margin-bottom:8px"><h3 data-id="laserTitle"></h3><span class="vf-note" style="font-size:13px">Best match for this ore first</span></div>
  <table><thead><tr><th>Laser</th><th class="vf-r">Power</th><th class="vf-r">Resistance</th><th class="vf-r">Instability</th><th class="vf-r">Charge window</th><th class="vf-r">Charge rate</th><th class="vf-r">Inert</th><th class="vf-r">Module slots</th><th class="vf-r">Price</th><th>Cheapest at</th></tr></thead><tbody data-id="laserRows"></tbody></table></div>
 <div class="vf-card vf-tw" data-id="moduleCard"><div class="vf-rhead" style="margin-bottom:8px"><h3>Modules and gadgets</h3><span class="vf-note" style="font-size:13px">The ones that help with this ore</span></div>
  <table><thead><tr><th>Item</th><th>Kind</th><th>What it changes</th><th class="vf-r">Price</th><th>Cheapest at</th></tr></thead><tbody data-id="moduleRows"></tbody></table></div>
 <p class="vf-note">The ranking is a rule of thumb from each item's listed modifiers: lowering resistance counts for as much as the ore resists, steadying the laser for as much as the ore is unstable, and a wider charge window, faster charge, less inert material and more power always help a little. It does not simulate rock mass or your crew. Build and check the full ship on <a href="https://www.erkul.games/" target="_blank" rel="noopener">Erkul ↗</a>.</p>
</div>

<div data-pane="refine" hidden style="display:flex;flex-direction:column;gap:12px">
 <div class="vf-tiles" data-id="refineTiles"></div>
 <div class="vf-card vf-tw"><div class="vf-rhead" style="margin-bottom:8px"><h3 data-id="refineTitle"></h3><span class="vf-note" style="font-size:13px">Biggest yield bonus first</span></div>
  <table><thead><tr><th>Refinery</th><th>Where</th><th>System</th><th class="vf-r">Yield bonus</th></tr></thead><tbody data-id="refineRows"></tbody></table></div>
 <div class="vf-card vf-tw"><div class="vf-rhead" style="margin-bottom:8px"><h3 data-id="sellTitle"></h3><span class="vf-note" style="font-size:13px">Best price first</span></div>
  <table><thead><tr><th>Terminal</th><th>Where</th><th>System</th><th class="vf-r">Sells for / SCU</th></tr></thead><tbody data-id="sellRows"></tbody></table></div>
 <div class="vf-card vf-tw"><div class="vf-rhead" style="margin-bottom:8px"><h3>Refining methods</h3><span class="vf-note" style="font-size:13px">Rated 1 (low) to 3 (high)</span></div>
  <table><thead><tr><th>Method</th><th class="vf-r">Yield</th><th class="vf-r">Cost</th><th class="vf-r">Speed</th></tr></thead><tbody data-id="methodRows"></tbody></table></div>
 <p class="vf-note">Prices, refinery bonuses and methods are reported by players to UEX (uexcorp.space). Refining loses some mass and takes time and a fee, so a refined SCU price is not what a hold of raw ore pays out. Voyager is not affiliated with Cloud Imperium Games.</p>
</div>`;
  const $=id=>root.querySelector('[data-id="'+id+'"]');
  const ship=()=>shipById($('ship').value),system=()=>$('system').value,ore=()=>(data?.ores||[]).find(o=>o.name===$('ore').value)||null;
  const pct=v=>v===null||v===undefined?'<span style="color:var(--vf-mute)">—</span>':(v>0?'+':'')+v+'%';
  // A modifier in the colour of whether it helps: lower is better for resistance, instability and inert material.
  const good=(v,lowerIsBetter)=>v===null||v===undefined||v===0?pct(v):`<span style="color:${(lowerIsBetter?v<0:v>0)?'var(--vf-green)':'var(--vf-red)'}">${pct(v)}</span>`;
  const shop=g=>g.shops?.[0]?`${esc(g.shops[0].at)} <span style="color:var(--vf-mute)">${esc(g.shops[0].body)}</span>`:'<span style="color:var(--vf-mute)">No shop reported</span>';
  const price=g=>g.shops?.[0]?fmt(g.shops[0].price):'—';
  const changes=g=>[['Resistance',g.res,true],['Instability',g.inst,true],['Charge window',g.win,false],['Charge rate',g.rate,false],['Inert material',g.inert,true],['Laser power',g.power,false],['Extraction',g.extract,false],['Cluster',g.cluster,false]].filter(x=>typeof x[1]==='number'&&x[1]!==0).map(([l,v,low])=>l+' '+good(v,low)).join(' · ')||'<span style="color:var(--vf-mute)">No modifiers listed</span>';

  function show(v){view=v;for(const p of root.querySelectorAll('[data-pane]'))p.hidden=p.dataset.pane!==v;for(const b of root.querySelectorAll('[data-view]'))b.setAttribute('aria-selected',String(b.dataset.view===v));draw();}
  root.querySelector('.vf-views').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(b)show(b.dataset.view);});

  function fillOres(){
    const s=ship(),rows=oreRows(data,market,s.method,system()),was=$('ore').value||saved.ore||'';
    $('ore').innerHTML=rows.map(r=>`<option value="${esc(r.ore.name)}">${esc(r.ore.name)}${r.value?' · '+fmt(r.value)+' / SCU':''}</option>`).join('')||'<option value="">No ore for this ship here</option>';
    if(rows.some(r=>r.ore.name===was))$('ore').value=was;
    $('shipNote').textContent=METHOD_LABEL[s.method]+' · '+(s.scu?'carries '+s.scu+' SCU of ore':'carried in your backpack')+' · '+s.crew+(s.method==='ship'?' · '+s.heads+' × size '+s.laser+' mining laser'+(s.fixed?' (fixed '+s.fixed+')':''):'');
    return rows;
  }
  function draw(){
    if(!data)return;const s=ship(),rows=fillOres(),o=ore();
    store.set('form',{ship:s.id,system:system(),ore:o?.name||'',view});
    if(view==='ores'){
      $('oresTitle').textContent='What to mine with a '+s.name+(system()?' in '+system():'');
      $('oreCards').innerHTML=rows.map(r=>{const m=r.ore,top=r.places.slice(0,3).map(p=>esc(p.place.n)).join(', ');
        return `<article class="vf-card vm-ore${o&&o.name===m.name?' vf-best':''}">
<div class="vf-rhead"><h4>${esc(m.name)}${m.tier?` <span class="vf-chip vm-tier" data-tier="${esc(m.tier)}">${esc(m.tier)}</span>`:''}</h4><span><b class="vf-num" style="font-size:20px;color:var(--vf-amber)">${r.value?fmt(r.value):'—'}</b> <span style="color:var(--vf-mute)">aUEC / SCU</span></span></div>
<div class="vf-stats"><span class="vf-chip"><span class="vf-dot" style="background:${r.difficulty.colour}"></span>${r.difficulty.label}</span><span>Resistance <b>${Math.round(m.resistance*100)}%</b></span><span>Instability <b>${fmt(m.instability)}</b></span>${m.signature?`<span>Scan signature <b>${fmt(m.signature)}</b></span>`:''}</div>
<div style="color:var(--vf-body);font-size:13px">${r.refined&&r.raw?'Unrefined it sells for '+fmt(r.raw.price)+(r.raw.at?' at '+esc(r.raw.at):'')+'. ':''}Found at <b style="color:var(--vf-text)">${r.places.length}</b> place${r.places.length===1?'':'s'}: ${top}${r.places.length>3?' and more':''}</div>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn" type="button" data-go="places" data-ore="${esc(m.name)}">Where to find it</button><button class="vf-btn" type="button" data-go="fit" data-ore="${esc(m.name)}">Fit-out</button><button class="vf-btn" type="button" data-go="refine" data-ore="${esc(m.name)}">Refine &amp; sell</button></div></article>`;}).join('')||'<div class="vf-card" style="color:var(--vf-body)">Nothing is listed for this ship in this system. Try all systems.</div>';
    }
    if(view==='places'){
      const list=o?placesFor(data,o,s.method,system()):[];
      $('placesTitle').textContent=o?'Where to find '+o.name:'Pick an ore';$('placesNote').textContent=o?list.length+' place'+(list.length===1?'':'s')+' for a '+s.name+(system()?' in '+system():''):'';
      $('placeRows').innerHTML=list.map(r=>`<tr><td style="font-weight:600;white-space:normal">${esc(r.place.n)}</td><td>${esc(r.place.t)}</td><td>${esc(r.place.p)}</td><td>${esc(r.place.s)}</td><td class="vf-r">${r.place.sites>1?r.sites+' of '+r.place.sites:'1'}</td><td class="vf-r">${r.entries}</td><td class="vf-r">${r.qmin}–${r.qmax}</td><td class="vf-r"><button class="vf-btn" type="button" data-place="${r.index}" style="min-height:36px;padding:0 10px">What else is here</button></td></tr>`).join('')||'<tr><td colspan="8" style="color:var(--vf-body)">Not found with this ship in this system.</td></tr>';
      $('richTitle').textContent='Richest places for a '+s.name;
      $('richRows').innerHTML=bestPlaces(data,market,s.method,system()).map(b=>`<tr><td style="font-weight:600;white-space:normal">${esc(b.place.n)}</td><td>${esc(b.place.p)}</td><td>${esc(b.place.s)}</td><td>${esc(b.top.ore.name)} <span style="color:var(--vf-mute)">${b.top.value?fmt(b.top.value):''}</span></td><td style="white-space:normal;color:var(--vf-body)">${b.ores.slice(1,5).map(x=>esc(x.ore.name)).join(', ')||'—'}</td><td class="vf-r" style="color:var(--vf-amber);font-weight:600">${fmt(b.rich)}</td></tr>`).join('')||'<tr><td colspan="6" style="color:var(--vf-body)">Nothing listed.</td></tr>';
    }
    if(view==='fit'){
      const f=o&&gear?fitFor(s,o,gear):null,none=$('fitNone');
      for(const id of ['kit','laserCard','moduleCard'])$(id).hidden=!f;none.hidden=!!f;
      if(!f){none.textContent=!gear?'Mining gear has not loaded yet. It is refreshed once a day.':!o?'Pick an ore to fit out for.':s.method==='roc'?'The '+s.name+' mines with its own built-in arm, so there is no laser to choose. Bring it in a ship with room for it and for the gems.':'Hand mining uses the multi-tool with its mining attachment; there is no ship fit-out to choose.';}
      else{
        const d=difficulty(o),b=f.best;
        $('kit').innerHTML=`<div class="vf-rhead"><h3>Recommended fit: ${esc(s.name)} for ${esc(o.name)}</h3><span class="vf-chip"><span class="vf-dot" style="background:${d.colour}"></span>${d.label} · resistance ${Math.round(o.resistance*100)}% · instability ${fmt(o.instability)}</span></div>
<div class="vm-kit">
 <div><span class="vf-lab">Mining laser${s.heads>1?' × '+s.heads:''}</span><b>${b?esc(b.name):'—'}</b><span class="vf-note">${f.fixed?'Fixed to this ship':b?'Power '+fmt(b.power[0])+' to '+fmt(b.power[1])+' · '+b.slots+' module slot'+(b.slots===1?'':'s'):''}</span></div>
 <div><span class="vf-lab">Modules${s.heads>1?' (each laser)':''}</span><b>${f.modules.map(m=>esc(m.name)).join(' + ')||(f.slots?'None needed':'No slots')}</b><span class="vf-note">${f.active[0]?'Active option: '+esc(f.active[0].gear.name):''}</span></div>
 <div><span class="vf-lab">Gadget</span><b>${f.gadgets[0]?esc(f.gadgets[0].gear.name):'—'}</b><span class="vf-note">Placed on the rock by hand</span></div>
 <div><span class="vf-lab">Kit cost</span><b class="vf-num" style="color:var(--vf-amber)">${f.cost?fmt(f.cost)+' aUEC':'—'}</b><span class="vf-note">Cheapest reported shops</span></div>
</div>`;
        $('laserTitle').textContent=f.fixed?'The '+s.name+'\'s laser':'Size '+s.laser+' mining lasers';
        $('laserRows').innerHTML=f.lasers.map((r,i)=>{const l=r.laser;return `<tr><td style="font-weight:600;white-space:normal">${esc(l.name)}${i===0&&!f.fixed?' <span class="vf-chip" style="border-color:var(--vf-accent);color:var(--vf-accent)">Best match</span>':''}</td><td class="vf-r">${fmt(l.power[0])}–${fmt(l.power[1])}</td><td class="vf-r">${good(l.res,true)}</td><td class="vf-r">${good(l.inst,true)}</td><td class="vf-r">${good(l.win,false)}</td><td class="vf-r">${good(l.rate,false)}</td><td class="vf-r">${good(l.inert,true)}</td><td class="vf-r">${l.slots}</td><td class="vf-r">${price(l)}</td><td style="white-space:normal">${shop(l)}</td></tr>`;}).join('');
        const mods=[...f.passive.slice(0,5).map(r=>[r.gear,'Module']),...f.active.slice(0,3).map(r=>[r.gear,'Active module'+(r.gear.uses?' · '+r.gear.uses+' uses':'')]),...f.gadgets.slice(0,3).map(r=>[r.gear,'Gadget'])];
        $('moduleRows').innerHTML=mods.map(([g,kind])=>`<tr><td style="font-weight:600">${esc(g.name)}${f.modules.includes(g)||f.gadgets[0]?.gear===g?' <span class="vf-chip" style="border-color:var(--vf-green);color:var(--vf-green)">In the fit</span>':''}</td><td>${esc(kind)}</td><td style="white-space:normal">${changes(g)}</td><td class="vf-r">${price(g)}</td><td style="white-space:normal">${shop(g)}</td></tr>`).join('')||'<tr><td colspan="5" style="color:var(--vf-body)">Nothing in the lists helps with this ore; the laser alone will do.</td></tr>';
      }
    }
    if(view==='refine'){
      const r=o?refineFor(market,prices,o.name):null,m=r?.ore;
      $('refineTiles').innerHTML=o?`<div class="vf-card"><span class="vf-lab">Refined ${esc(o.name)}</span><b class="vf-num" style="color:var(--vf-amber)">${m?.refined?fmt(m.refined):'—'}</b><span class="vf-note">aUEC / SCU, UEX average</span></div>
<div class="vf-card"><span class="vf-lab">Sold unrefined</span><b class="vf-num">${m?.raw?fmt(m.raw.price):'—'}</b><span class="vf-note">${m?.raw?.at?'best at '+esc(m.raw.at):'aUEC / SCU'}</span></div>
<div class="vf-card"><span class="vf-lab">Best yield bonus</span><b class="vf-num" style="color:${r.refineries[0]?.value>0?'var(--vf-green)':'var(--vf-text)'}">${r.refineries[0]?(r.refineries[0].value>0?'+':'')+r.refineries[0].value+'%':'—'}</b><span class="vf-note">${r.refineries[0]?esc(r.refineries[0].name):'No refinery reported'}</span></div>`:'';
      $('refineTitle').textContent=o?'Where to refine '+o.name:'Pick an ore';$('sellTitle').textContent=o?'Where refined '+o.name+' sells':'';
      $('refineRows').innerHTML=(r?.refineries||[]).filter(x=>!system()||x.system===system()).slice(0,10).map(x=>`<tr><td style="font-weight:600;white-space:normal">${esc(x.name)}</td><td>${esc(x.body)}</td><td>${esc(x.system)}</td><td class="vf-r" style="font-weight:600;color:${x.value>0?'var(--vf-green)':x.value<0?'var(--vf-red)':'var(--vf-text)'}">${x.value>0?'+':''}${x.value}%</td></tr>`).join('')||'<tr><td colspan="4" style="color:var(--vf-body)">No refinery bonus is reported for this ore'+(system()?' in '+esc(system()):'')+'. Gems are not refined: sell them as mined.</td></tr>';
      $('sellRows').innerHTML=(r?.sells||[]).map(x=>`<tr><td style="font-weight:600;white-space:normal">${esc(x.terminal.name)}</td><td>${esc(x.terminal.body)}</td><td>${esc(x.terminal.system)}${x.terminal.risk?' <span class="vf-chip" style="border-color:#5A2231;color:var(--vf-red)">Lawless</span>':''}</td><td class="vf-r" style="color:var(--vf-amber);font-weight:600">${fmt(x.price)}</td></tr>`).join('')||'<tr><td colspan="4" style="color:var(--vf-body)">'+(prices?'No terminal is reported buying it right now.':'Sell prices have not loaded.')+'</td></tr>';
      $('methodRows').innerHTML=(r?.methods||[]).map(x=>`<tr><td style="font-weight:600">${esc(x.name)}</td><td class="vf-r">${x.yield||'—'}</td><td class="vf-r">${x.cost||'—'}</td><td class="vf-r">${x.speed||'—'}</td></tr>`).join('');
    }
  }
  $('form').addEventListener('change',draw);$('form').addEventListener('submit',e=>e.preventDefault());
  root.addEventListener('click',e=>{
    const go=e.target.closest('[data-go]');if(go){$('ore').value=go.dataset.ore;show(go.dataset.go);root.scrollIntoView({block:'start'});return;}
    const pl=e.target.closest('[data-place]');if(pl&&data){const i=Number(pl.dataset.place),list=oresAt(data,market,i,ship().method),row=pl.closest('tr');
      const next=row.nextElementSibling;if(next?.dataset.more){next.remove();return;}
      const tr=document.createElement('tr');tr.dataset.more='1';const td=document.createElement('td');td.colSpan=8;td.style.cssText='white-space:normal;color:var(--vf-body);background:#0E1420';
      td.innerHTML='Also at '+esc(data.places[i].n)+': '+list.map(x=>'<b style="color:var(--vf-text);font-weight:600">'+esc(x.ore.name)+'</b>'+(x.value?' '+fmt(x.value):'')).join(' · ');tr.append(td);row.after(tr);}
  });

  // ----- data -----
  const get=async url=>{const r=await fetch(url,{cache:'no-cache'});if(!r.ok)throw Object.assign(new Error('HTTP '+r.status),{status:r.status});return r.json();};
  function problem(t){$('chip').innerHTML='<span class="vf-dot" style="background:var(--vf-red)"></span>No mining data';const p=$('problem');p.textContent=t;p.hidden=false;}
  let loading=false;
  async function load(){
    if(loading||data)return;loading=true;
    try{
      const d=await get(dataUrl+'/ores'+suffix);if(!Array.isArray(d?.ores)||!Array.isArray(d?.places)||!d.ores.length)throw new Error('Unexpected ore file');
      [market,gear,prices]=await Promise.all([get(dataUrl+'/market'+suffix).catch(()=>null),get(dataUrl+'/gear'+suffix).catch(()=>null),pricesUrl?get(pricesUrl).catch(()=>null):null]);
      data=d;const systems=[...new Set(d.places.map(p=>p.s))].sort((a,b)=>(a!=='Stanton')-(b!=='Stanton')||a.localeCompare(b));
      $('system').innerHTML='<option value="">All systems</option>'+systems.map(s=>`<option>${esc(s)}</option>`).join('');
      if(SHIPS.some(s=>s.id===saved.ship))$('ship').value=saved.ship;if(systems.includes(saved.system))$('system').value=saved.system;
      const h=(Date.now()-Date.parse(d.updated_at))/36e5,missing=[!market&&'prices',!gear&&'gear'].filter(Boolean);
      $('chip').innerHTML=`<span class="vf-dot" style="background:${missing.length||h>60?'var(--vf-amber)':'var(--vf-green)'}"></span>${d.ores.length} ores · ${d.places.length} places · updated ${h<1?'under an hour ago':h<48?Math.round(h)+' h ago':Math.round(h/24)+' days ago'}${missing.length?' · '+missing.join(' and ')+' not loaded yet':''}`;
      show(['ores','places','fit','refine'].includes(saved.view)?saved.view:'ores');
    }catch(e){try{console.error('Voyager Mining:',e);}catch{}problem(e?.status===404?'Mining data has not been loaded yet. The website builds it once a day, a piece every ten minutes; try again in an hour or two.':'Mining data could not be loaded. Check your connection and open this page again.');}
    finally{loading=false;}
  }
  show('ores');
  if('IntersectionObserver' in window){const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){io.disconnect();load();}});io.observe(root);}else load();
  return {reload:()=>{data=null;return load();}};
}
globalThis.VoyagerMining={mount,engine};
})();
