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
  return {score,label:score<0.2?'Easy':score<0.45?'Moderate':score<0.7?'Hard':'Very hard',colour:score<0.2?'var(--vf-green)':score<0.45?'var(--vf-accent)':score<0.7?'var(--vf-warn)':'var(--vf-red)'};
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
// ---------- visuals: the value chart, the ore map and the bar charts ----------
// A flat map of one system from UEX's orbit-to-orbit distances; the same working as Voyager Freight's (voyager-freight.js).
const pairKey=(a,b)=>a<b?a+'|'+b:b+'|'+a;
function systemMap(gm,bodies){
  const n=bodies.length;if(!gm||n<3)return null;
  const D=bodies.map(a=>bodies.map(b=>a===b?0:Number(gm[pairKey(a,b)])||0));let sum=0,cnt=0;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(D[i][j]>0){sum+=D[i][j];cnt++;}
  if(cnt<n)return null;const avg=sum/cnt;for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(i!==j&&!(D[i][j]>0))D[i][j]=avg;
  const sq=D.map(r=>r.map(v=>v*v)),rm=sq.map(r=>r.reduce((a,v)=>a+v,0)/n),tm=rm.reduce((a,v)=>a+v,0)/n,B=sq.map((r,i)=>r.map((v,j)=>-0.5*(v-rm[i]-rm[j]+tm)));
  const eig=M=>{let v=bodies.map((_,i)=>Math.sin(i*1.7+1)+1.3),l=0;for(let k=0;k<300;k++){const w=M.map(r=>r.reduce((a,x,j)=>a+x*v[j],0));l=Math.hypot(...w);if(!l)break;v=w.map(x=>x/l);}return [l,v];};
  const [l1,v1]=eig(B),[l2,v2]=eig(B.map((r,i)=>r.map((x,j)=>x-l1*v1[i]*v1[j])));
  let xs=v1.map(x=>x*Math.sqrt(l1)),ys=v2.map(x=>x*Math.sqrt(l2));
  const inner=bodies.map((b,i)=>i).filter(i=>!/Gateway/.test(bodies[i])),core=inner.length>=3?inner:bodies.map((b,i)=>i),cx=core.reduce((a,i)=>a+xs[i],0)/core.length,cy=core.reduce((a,i)=>a+ys[i],0)/core.length;
  xs=xs.map(x=>x-cx);ys=ys.map(y=>y-cy);const m=Math.max(...core.map(i=>Math.hypot(xs[i],ys[i])))||1;
  return Object.fromEntries(bodies.map((b,i)=>{let x=xs[i]/m,y=ys[i]/m;const r=Math.hypot(x,y);if(r>1.12){x*=1.12/r;y*=1.12/r;}return [b,[x,y]];}));
}
// Which orbit a mining place belongs to, for the map: its own name or its parent's when the map has it, a moon's planet,
// or the star for belts and bases that circle it. known = the map's body names. null when it cannot be placed.
const MOONS={euterpe:'microtech',calliope:'microtech',clio:'microtech',cellin:'crusader',daymar:'crusader',yela:'crusader',aberdeen:'hurston',arial:'hurston',ita:'hurston',magda:'hurston',lyria:'arccorp',wala:'arccorp'};
function orbitOf(place,data,known){
  const find=n=>known.get(String(n||'').toLowerCase())||known.get(MOONS[String(n||'').toLowerCase()]||'')||null;let p=place;
  for(let hop=0;p&&hop<4;hop++){
    const hit=find(p.n)||find(p.p);if(hit)return hit;
    if(p.n===place.s||p.p===place.s)return known.get((place.s+' (star)').toLowerCase())||null;if(!p.p)return null;
    p=(data?.places||[]).find(x=>x.n===p.p&&x.s===place.s)||{n:p.p,p:''};
  }
  return null;
}
// Where an ore is found, gathered by orbit: [{body, places:[name], weight}] with the heaviest first. weight = sites × deposit
// entries added up; `off` lists places the map cannot show.
function oreSpots(data,ore,method,system,known){
  const by=new Map(),off=[];
  for(const r of placesFor(data,ore,method,system)){const body=orbitOf(r.place,data,known);if(!body){off.push(r.place.n);continue;}
    const spot=by.get(body)||{body,places:[],weight:0};spot.places.push(r.place.n);spot.weight+=r.sites*r.entries;by.set(body,spot);}
  return {spots:[...by.values()].sort((a,b)=>b.weight-a.weight||b.places.length-a.places.length||a.body.localeCompare(b.body)),off};
}
const MX=p=>260+p[0]*200,MY=p=>172+p[1]*128,shortBody=b=>String(b).replace(/ \(.*\)$/,'').replace(' Lagrange Point ',' L');
function oreMapSvg(pos,spots,system){
  if(!pos)return '';let out='';const top=Math.max(1,...spots.map(s=>s.weight));
  for(const [b,p] of Object.entries(pos)){const star=/\(Star\)$/.test(b),planet=!star&&!/Lagrange|Gateway/.test(b),gate=/Gateway/.test(b);
    out+=`<circle cx="${MX(p).toFixed(1)}" cy="${MY(p).toFixed(1)}" r="${star?8:planet?6:gate?4:2.5}" style="fill:${star?'var(--vf-text)':gate?'none':'var(--vf-line2)'};stroke:var(--vf-line2)"/>`;
    if(star||planet||gate)out+=`<text x="${MX(p).toFixed(1)}" y="${(MY(p)+(gate?17:23)).toFixed(1)}" text-anchor="middle" style="fill:var(--vf-mute);font-size:${gate?10:12}px">${esc(shortBody(b))}</text>`;}
  spots.forEach((s,i)=>{const p=pos[s.body];if(!p)return;const r=10+14*Math.sqrt(s.weight/top);
    out+=`<circle cx="${MX(p).toFixed(1)}" cy="${MY(p).toFixed(1)}" r="${r.toFixed(1)}" style="fill:var(--vf-amber);opacity:.28"/><circle cx="${MX(p).toFixed(1)}" cy="${MY(p).toFixed(1)}" r="11" style="fill:var(--vf-amber)"/><text x="${MX(p).toFixed(1)}" y="${(MY(p)+4).toFixed(1)}" text-anchor="middle" style="fill:var(--vf-ink);font-weight:700;font-size:12px">${i+1}</text>`;});
  return `<svg viewBox="0 0 520 350" role="img" aria-label="Map of ${esc(system)} with ${spots.length} numbered area${spots.length===1?'':'s'} where the ore is found">${out}</svg>`;
}
// Value against difficulty: one dot per ore. Across = how hard the rock is to crack (0 to 1), up = aUEC per SCU on a
// log scale, because the dearest ores are worth hundreds of times the cheapest.
function scatterSvg(rows,selected=''){
  const pts=rows.filter(r=>r.value>0);if(pts.length<2)return '';
  const lo=Math.log10(Math.min(...pts.map(r=>r.value))),hi=Math.log10(Math.max(...pts.map(r=>r.value))),X=v=>56+v*470,Y=v=>250-(hi>lo?(Math.log10(v)-lo)/(hi-lo):.5)*222;
  let out=`<line x1="56" y1="250" x2="526" y2="250" style="stroke:var(--vf-line2)"/><line x1="56" y1="20" x2="56" y2="250" style="stroke:var(--vf-line2)"/>`;
  for(const [v,t] of [[0,'Easy'],[.2,'Moderate'],[.45,'Hard'],[.7,'Very hard']])out+=`<line x1="${X(v)}" y1="20" x2="${X(v)}" y2="250" style="stroke:var(--vf-line);stroke-dasharray:3 5"/><text x="${X(v)+4}" y="266" style="fill:var(--vf-mute);font-size:10px">${t}</text>`;
  for(let e=Math.ceil(lo);e<=Math.floor(hi);e++)out+=`<text x="50" y="${(Y(10**e)+3).toFixed(1)}" text-anchor="end" style="fill:var(--vf-mute);font-size:10px">${e>=6?10**(e-6)+'M':e>=3?10**(e-3)+'k':10**e}</text><line x1="56" y1="${Y(10**e).toFixed(1)}" x2="526" y2="${Y(10**e).toFixed(1)}" style="stroke:var(--vf-line)"/>`;
  const named=new Set([...pts].sort((a,b)=>b.value-a.value).slice(0,4).map(r=>r.ore.name));named.add(selected);
  const dot=r=>{const on=r.ore.name===selected,x=X(Math.min(1,r.difficulty.score)),y=Y(r.value);
    return `<g data-ore="${esc(r.ore.name)}" style="cursor:pointer"><title>${esc(r.ore.name)}: ${fmt(r.value)} aUEC per SCU, ${r.difficulty.label.toLowerCase()}</title><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14" style="fill:transparent"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${on?8:6}" style="fill:${r.difficulty.colour};stroke:${on?'var(--vf-text)':'var(--vf-bg)'};stroke-width:${on?2.5:1.5}"/>${named.has(r.ore.name)?`<text x="${(x+(x>360?-11:11)).toFixed(1)}" y="${(y+4).toFixed(1)}" text-anchor="${x>360?'end':'start'}" style="fill:var(--vf-text);font-size:11px;font-weight:${on?700:400}">${esc(r.ore.name)}</text>`:''}</g>`;};
  out+=pts.filter(r=>r.ore.name!==selected).map(dot).join('')+pts.filter(r=>r.ore.name===selected).map(dot).join('');
  return `<svg viewBox="0 0 540 274" role="img" aria-label="Chart of ${pts.length} ores: value per SCU against how hard they are to mine">${out}</svg>`;
}
// What the recommended kit changes, each modifier added up across the laser, its modules and the gadget (percent).
function kitEffect(f){
  const parts=[f.best,...f.modules,f.gadgets[0]?.gear].filter(Boolean),sum=k=>parts.reduce((a,g)=>a+(Number(g[k])||0),0);
  return [['Resistance','res',true],['Instability','inst',true],['Charge window','win',false],['Charge rate','rate',false],['Inert material','inert',true]].map(([label,k,low])=>({label,value:sum(k),good:low?sum(k)<0:sum(k)>0})).filter(x=>x.value!==0);
}
const engine={systemMap,orbitOf,oreSpots,oreMapSvg,scatterSvg,kitEffect,SHIPS,METHOD_LABEL,shipById,oreValue,difficulty,placesFor,oreRows,oresAt,bestPlaces,gearScore,fitFor,refineFor};

// ---------- page ----------
// suffix: added to the three data addresses, for a copy of the page that reads plain files (dataUrl+'/ores.json').
function mount(root,{dataUrl='api/mining',pricesUrl='api/freight',distancesUrl=pricesUrl?pricesUrl+'/distances':'',storageKey='voyager-mining',suffix=''}={}){
  if(!root||root.dataset.vmMounted)return;root.dataset.vmMounted='1';root.classList.add('vf','vm');
  const store={get(k,d){try{const v=localStorage.getItem(storageKey+'-'+k);return v?JSON.parse(v):d;}catch{return d;}},set(k,v){try{localStorage.setItem(storageKey+'-'+k,JSON.stringify(v));}catch{}}};
  let data=null,market=null,gear=null,prices=null,gm=null,view='ores';const maps=new Map();const saved=store.get('form',null)||{};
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
 <figure class="vf-card vm-chart" data-id="scatterCard" hidden><figcaption class="vf-rhead"><h4>Value against difficulty</h4><span class="vf-note" style="font-size:13px">Up is worth more per SCU, right is harder to crack. Select a dot to make it your target ore.</span></figcaption><div data-id="scatter"></div></figure>
 <div class="vm-grid" data-id="oreCards"></div>
</div>

<div data-pane="places" hidden style="display:flex;flex-direction:column;gap:12px">
 <div class="vf-card vf-board" data-id="mapCard" hidden><div class="vf-rhead"><h3 data-id="mapTitle"></h3><span class="vf-note" style="font-size:13px">Drawn from UEX orbit distances. Which way is up is arbitrary.</span></div>
  <div class="vf-boardgrid"><figure style="flex:3 1 320px"><div data-id="oreMap"></div></figure><figure style="flex:2 1 240px;max-width:none"><ol class="vf-stops" data-id="mapList"></ol><p class="vf-note" data-id="mapOff" style="font-size:13px" hidden></p><p class="vf-note" style="font-size:13px">A bigger halo means more sites and deposit types carry the ore around that orbit. It is not a chance of finding it.</p></figure></div></div>
 <div class="vf-card vf-tw"><div class="vf-rhead" style="margin-bottom:8px"><h3 data-id="placesTitle"></h3><span class="vf-note" data-id="placesNote" style="font-size:13px"></span></div>
  <table><thead><tr><th>Place</th><th>Type</th><th>Around</th><th>System</th><th class="vf-r">Sites</th><th class="vf-r">Deposit entries</th><th class="vf-r">Quality</th><th></th></tr></thead><tbody data-id="placeRows"></tbody></table></div>
 <div class="vf-card vf-tw"><div class="vf-rhead" style="margin-bottom:8px"><h3 data-id="richTitle"></h3><span class="vf-note" style="font-size:13px">Places that lean towards valuable ore for your ship</span></div>
  <table><thead><tr><th>Place</th><th>Around</th><th>System</th><th>Best ore there</th><th>Also</th><th class="vf-r">Leaning value / SCU</th></tr></thead><tbody data-id="richRows"></tbody></table></div>
 <p class="vf-note">Where each ore can appear comes from the game's own deposit tables by way of the Star Citizen Wiki API (api.star-citizen.wiki). "Deposit entries" counts how many deposit types at a place carry the ore: more entries means more kinds of rock there can hold it, not a percentage chance. The asteroid mining sites are folded into "Mining Base sites" (Stanton) and "RMB sites" (Pyro).</p>
</div>

<div data-pane="fit" hidden style="display:flex;flex-direction:column;gap:12px">
 <div class="vf-card" data-id="fitNone" hidden style="color:var(--vf-body)"></div>
 <div class="vf-card" data-id="kit" style="display:flex;flex-direction:column;gap:10px"></div>
 <div class="vf-card vm-chart" data-id="fitCharts" style="display:flex;flex-direction:column;gap:14px"></div>
 <div class="vf-card vf-tw" data-id="laserCard"><div class="vf-rhead" style="margin-bottom:8px"><h3 data-id="laserTitle"></h3><span class="vf-note" style="font-size:13px">Best match for this ore first</span></div>
  <table><thead><tr><th>Laser</th><th class="vf-r">Power</th><th class="vf-r">Resistance</th><th class="vf-r">Instability</th><th class="vf-r">Charge window</th><th class="vf-r">Charge rate</th><th class="vf-r">Inert</th><th class="vf-r">Module slots</th><th class="vf-r">Price</th><th>Cheapest at</th></tr></thead><tbody data-id="laserRows"></tbody></table></div>
 <div class="vf-card vf-tw" data-id="moduleCard"><div class="vf-rhead" style="margin-bottom:8px"><h3>Modules and gadgets</h3><span class="vf-note" style="font-size:13px">The ones that help with this ore</span></div>
  <table><thead><tr><th>Item</th><th>Kind</th><th>What it changes</th><th class="vf-r">Price</th><th>Cheapest at</th></tr></thead><tbody data-id="moduleRows"></tbody></table></div>
 <p class="vf-note">The ranking is a rule of thumb from each item's listed modifiers: lowering resistance counts for as much as the ore resists, steadying the laser for as much as the ore is unstable, and a wider charge window, faster charge, less inert material and more power always help a little. It does not simulate rock mass or your crew. Build and check the full ship on <a href="https://www.erkul.games/" target="_blank" rel="noopener">Erkul ↗</a>.</p>
</div>

<div data-pane="refine" hidden style="display:flex;flex-direction:column;gap:12px">
 <div class="vf-tiles" data-id="refineTiles"></div>
 <div class="vf-card vm-chart" data-id="refineCharts" style="display:flex;flex-direction:column;gap:14px"></div>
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

  // Bars. hbar: a value against the biggest in its list. dbar: a change either side of zero.
  const hbar=(label,value,max,text,colour='var(--vf-amber)',note='')=>`<div class="vm-row"><span class="vm-rl">${label}${note?` <span style="color:var(--vf-mute)">${note}</span>`:''}</span><div class="vf-bar"><i style="width:${max>0?Math.max(1.5,value/max*100):0}%;background:${colour}"></i></div><b class="vf-num">${text}</b></div>`;
  const dbar=(label,value,max,goodSide,text,note='')=>`<div class="vm-row"><span class="vm-rl">${label}${note?` <span style="color:var(--vf-mute)">${note}</span>`:''}</span><div class="vm-dbar"><i style="${value<0?'right:50%':'left:50%'};width:${max>0?Math.min(50,Math.abs(value)/max*50):0}%;background:${goodSide?'var(--vf-green)':'var(--vf-red)'}"></i></div><b class="vf-num" style="color:${goodSide?'var(--vf-green)':'var(--vf-red)'}">${text}</b></div>`;
  function posFor(sys){
    if(!gm||!sys)return null;if(!maps.has(sys)){const bodies=[...new Set([sys+' (Star)',...(prices?.terminals||[]).filter(t=>t.system===sys).map(t=>t.body)])];maps.set(sys,systemMap(gm,bodies));}return maps.get(sys);
  }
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
      const chart=scatterSvg(rows,o?.name||''),best=Math.max(1,...rows.map(r=>r.value));$('scatterCard').hidden=!chart;$('scatter').innerHTML=chart;
      $('oreCards').innerHTML=rows.map(r=>{const m=r.ore,top=r.places.slice(0,3).map(p=>esc(p.place.n)).join(', ');
        return `<article class="vf-card vm-ore${o&&o.name===m.name?' vf-best':''}">
<div class="vf-rhead"><h4>${esc(m.name)}${m.tier?` <span class="vf-chip vm-tier" data-tier="${esc(m.tier)}">${esc(m.tier)}</span>`:''}</h4><span><b class="vf-num" style="font-size:20px;color:var(--vf-amber)">${r.value?fmt(r.value):'—'}</b> <span style="color:var(--vf-mute)">aUEC / SCU</span></span></div>
<div class="vf-stats"><span class="vf-chip"><span class="vf-dot" style="background:${r.difficulty.colour}"></span>${r.difficulty.label}</span><span>Resistance <b>${Math.round(m.resistance*100)}%</b></span><span>Instability <b>${fmt(m.instability)}</b></span>${m.signature?`<span>Scan signature <b>${fmt(m.signature)}</b></span>`:''}</div>
<div class="vm-meters">${hbar('Value',r.value,best,r.value?Math.round(r.value/best*100)+'%':'—','var(--vf-amber)')}${hbar('Resistance',Math.max(0,m.resistance),1,Math.round(m.resistance*100)+'%',r.difficulty.colour)}${hbar('Instability',Math.min(1000,m.instability),1000,fmt(m.instability),r.difficulty.colour)}</div>
<div style="color:var(--vf-body);font-size:13px">${r.refined&&r.raw?'Unrefined it sells for '+fmt(r.raw.price)+(r.raw.at?' at '+esc(r.raw.at):'')+'. ':''}Found at <b style="color:var(--vf-text)">${r.places.length}</b> place${r.places.length===1?'':'s'}: ${top}${r.places.length>3?' and more':''}</div>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn" type="button" data-go="places" data-ore="${esc(m.name)}">Where to find it</button><button class="vf-btn" type="button" data-go="fit" data-ore="${esc(m.name)}">Fit-out</button><button class="vf-btn" type="button" data-go="refine" data-ore="${esc(m.name)}">Refine &amp; sell</button></div></article>`;}).join('')||'<div class="vf-card" style="color:var(--vf-body)">Nothing is listed for this ship in this system. Try all systems.</div>';
    }
    if(view==='places'){
      const list=o?placesFor(data,o,s.method,system()):[];
      // The map shows one system: the chosen one, or the system where this ore has the most places.
      const count={};for(const r of list)count[r.place.s]=(count[r.place.s]||0)+1;const sys=system()||Object.keys(count).sort((a,b)=>count[b]-count[a]||(a!=='Stanton')-(b!=='Stanton'))[0]||'',pos=o?posFor(sys):null;
      if(pos){const known=new Map(Object.keys(pos).map(b=>[b.toLowerCase(),b])),sp=oreSpots(data,o,s.method,sys,known);
        $('mapCard').hidden=!sp.spots.length;$('mapTitle').textContent=o.name+' in '+sys;$('oreMap').innerHTML=oreMapSvg(pos,sp.spots,sys);
        $('mapList').innerHTML=sp.spots.map(x=>`<li><b>${esc(shortBody(x.body))}</b> <span style="color:var(--vf-mute)">${x.places.length} place${x.places.length===1?'':'s'}</span><br>${x.places.slice(0,6).map(esc).join(', ')}${x.places.length>6?' and '+(x.places.length-6)+' more':''}</li>`).join('');
        const others=Object.keys(count).filter(k=>k!==sys);$('mapOff').hidden=!sp.off.length&&!others.length;$('mapOff').textContent=[sp.off.length?'Not placed on the map: '+sp.off.join(', ')+'.':'',others.length?'Also found in '+others.join(' and ')+': choose that system above to see its map.':''].filter(Boolean).join(' ');
      }else $('mapCard').hidden=true;
      $('placesTitle').textContent=o?'Where to find '+o.name:'Pick an ore';$('placesNote').textContent=o?list.length+' place'+(list.length===1?'':'s')+' for a '+s.name+(system()?' in '+system():''):'';
      $('placeRows').innerHTML=list.map(r=>`<tr><td style="font-weight:600;white-space:normal">${esc(r.place.n)}</td><td>${esc(r.place.t)}</td><td>${esc(r.place.p)}</td><td>${esc(r.place.s)}</td><td class="vf-r">${r.place.sites>1?r.sites+' of '+r.place.sites:'1'}</td><td class="vf-r">${r.entries}</td><td class="vf-r"><span class="vm-q" role="img" aria-label="Quality ${r.qmin} to ${r.qmax} of 1000"><i style="left:${r.qmin/10}%;width:${Math.max(2,(r.qmax-r.qmin)/10)}%"></i></span> ${r.qmin}–${r.qmax}</td><td class="vf-r"><button class="vf-btn" type="button" data-place="${r.index}" style="min-height:36px;padding:0 10px">What else is here</button></td></tr>`).join('')||'<tr><td colspan="8" style="color:var(--vf-body)">Not found with this ship in this system.</td></tr>';
      $('richTitle').textContent='Richest places for a '+s.name;
      $('richRows').innerHTML=bestPlaces(data,market,s.method,system()).map(b=>`<tr><td style="font-weight:600;white-space:normal">${esc(b.place.n)}</td><td>${esc(b.place.p)}</td><td>${esc(b.place.s)}</td><td>${esc(b.top.ore.name)} <span style="color:var(--vf-mute)">${b.top.value?fmt(b.top.value):''}</span></td><td style="white-space:normal;color:var(--vf-body)">${b.ores.slice(1,5).map(x=>esc(x.ore.name)).join(', ')||'—'}</td><td class="vf-r" style="color:var(--vf-amber);font-weight:600">${fmt(b.rich)}</td></tr>`).join('')||'<tr><td colspan="6" style="color:var(--vf-body)">Nothing listed.</td></tr>';
    }
    if(view==='fit'){
      const f=o&&gear?fitFor(s,o,gear):null,none=$('fitNone');
      for(const id of ['kit','fitCharts','laserCard','moduleCard'])$(id).hidden=!f;none.hidden=!!f;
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
        const eff=kitEffect(f),emax=Math.max(1,...eff.map(x=>Math.abs(x.value))),smax=Math.max(1,...f.lasers.map(r=>r.score)),pmax=Math.max(1,...f.lasers.map(r=>r.laser.power[1]));
        $('fitCharts').innerHTML=`<div class="vf-rhead"><h4>What this fit changes</h4><span class="vf-note" style="font-size:13px">Listed modifiers of the laser, modules and gadget added together. Green helps with this ore.</span></div>
${eff.map(x=>dbar(x.label,x.value,emax,x.good,(x.value>0?'+':'')+x.value+'%')).join('')||'<p class="vf-note" style="font-size:13px">This kit lists no modifiers.</p>'}
<div class="vf-rhead"><h4>Lasers compared</h4><span class="vf-note" style="font-size:13px">Bar = how well it matches this ore; the figure is its top power.</span></div>
${f.lasers.slice(0,8).map((r,i)=>hbar(esc(r.laser.name),Math.max(0,r.score),smax,fmt(r.laser.power[1]),i?'var(--vf-accent)':'var(--vf-amber)',r.laser.power[1]===pmax?'most power':'')).join('')}`;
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
      const rf=(r?.refineries||[]).filter(x=>!system()||x.system===system()).slice(0,8),rmax=Math.max(1,...rf.map(x=>Math.abs(x.value))),smax=Math.max(1,...(r?.sells||[]).map(x=>x.price),m?.refined||0,m?.raw?.price||0);
      $('refineCharts').hidden=!o;$('refineCharts').innerHTML=o?`<div class="vf-rhead"><h4>Raw against refined</h4><span class="vf-note" style="font-size:13px">aUEC per SCU</span></div>
${m?.raw?hbar('Sold as mined',m.raw.price,smax,fmt(m.raw.price),'var(--vf-accent)'):''}${m?.refined?hbar('Refined, UEX average',m.refined,smax,fmt(m.refined)):''}${(r.sells||[]).slice(0,4).map(x=>hbar(esc(x.terminal.name),x.price,smax,fmt(x.price),'var(--vf-amber)',esc(x.terminal.body))).join('')}
${rf.length?`<div class="vf-rhead"><h4>Refinery yield bonus</h4><span class="vf-note" style="font-size:13px">Right of the line gives more refined ore, left gives less</span></div>${rf.map(x=>dbar(esc(x.name),x.value,rmax,x.value>0,(x.value>0?'+':'')+x.value+'%',esc(x.body))).join('')}`:''}`:'';
      $('refineTitle').textContent=o?'Where to refine '+o.name:'Pick an ore';$('sellTitle').textContent=o?'Where refined '+o.name+' sells':'';
      $('refineRows').innerHTML=(r?.refineries||[]).filter(x=>!system()||x.system===system()).slice(0,10).map(x=>`<tr><td style="font-weight:600;white-space:normal">${esc(x.name)}</td><td>${esc(x.body)}</td><td>${esc(x.system)}</td><td class="vf-r" style="font-weight:600;color:${x.value>0?'var(--vf-green)':x.value<0?'var(--vf-red)':'var(--vf-text)'}">${x.value>0?'+':''}${x.value}%</td></tr>`).join('')||'<tr><td colspan="4" style="color:var(--vf-body)">No refinery bonus is reported for this ore'+(system()?' in '+esc(system()):'')+'. Gems are not refined: sell them as mined.</td></tr>';
      $('sellRows').innerHTML=(r?.sells||[]).map(x=>`<tr><td style="font-weight:600;white-space:normal">${esc(x.terminal.name)}</td><td>${esc(x.terminal.body)}</td><td>${esc(x.terminal.system)}${x.terminal.risk?' <span class="vf-chip" style="border-color:#5A2231;color:var(--vf-red)">Lawless</span>':''}</td><td class="vf-r" style="color:var(--vf-amber);font-weight:600">${fmt(x.price)}</td></tr>`).join('')||'<tr><td colspan="4" style="color:var(--vf-body)">'+(prices?'No terminal is reported buying it right now.':'Sell prices have not loaded.')+'</td></tr>';
      $('methodRows').innerHTML=(r?.methods||[]).map(x=>`<tr><td style="font-weight:600">${esc(x.name)}</td><td class="vf-r">${x.yield||'—'}</td><td class="vf-r">${x.cost||'—'}</td><td class="vf-r">${x.speed||'—'}</td></tr>`).join('');
    }
  }
  $('form').addEventListener('change',draw);$('form').addEventListener('submit',e=>e.preventDefault());
  root.addEventListener('click',e=>{
    const dotEl=e.target.closest('[data-ore]:not([data-go])');if(dotEl&&dotEl.closest('[data-id="scatter"]')){$('ore').value=dotEl.dataset.ore;draw();return;}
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
      let dist=null;[market,gear,prices,dist]=await Promise.all([get(dataUrl+'/market'+suffix).catch(()=>null),get(dataUrl+'/gear'+suffix).catch(()=>null),pricesUrl?get(pricesUrl).catch(()=>null):null,distancesUrl?get(distancesUrl).catch(()=>null):null]);
      if(dist?.gm&&typeof dist.gm==='object'&&Object.keys(dist.gm).length>=50)gm=dist.gm;
      data=d;const systems=[...new Set(d.places.map(p=>p.s))].sort((a,b)=>(a!=='Stanton')-(b!=='Stanton')||a.localeCompare(b));
      $('system').innerHTML='<option value="">All systems</option>'+systems.map(s=>`<option>${esc(s)}</option>`).join('');
      if(SHIPS.some(s=>s.id===saved.ship))$('ship').value=saved.ship;if(systems.includes(saved.system))$('system').value=saved.system;
      const h=(Date.now()-Date.parse(d.updated_at))/36e5,missing=[!market&&'prices',!gear&&'gear'].filter(Boolean);
      $('chip').innerHTML=`<span class="vf-dot" style="background:${missing.length||h>60?'var(--vf-warn)':'var(--vf-green)'}"></span>${d.ores.length} ores · ${d.places.length} places · updated ${h<1?'under an hour ago':h<48?Math.round(h)+' h ago':Math.round(h/24)+' days ago'}${missing.length?' · '+missing.join(' and ')+' not loaded yet':''}`;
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
