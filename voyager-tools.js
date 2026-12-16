/* Voyager player tools: Salvage, Route, Loadout, Bounty and Wikelo. Five small planners that share the Freight data
   (UEX prices, terminals, orbit distances, quantum drives) and the member's own Voyager Hangar list.
   Use: VoyagerTools.mount(kind, element, options), kind = 'salvage' | 'route' | 'loadout' | 'bounty' | 'wikelo' | 'ships'.
   Everything a member enters stays in their browser (localStorage). Loadout and Wikelo also read, for members with a card,
   what the org holds (the ops API) so they can show "the org has this"; Loadout can send a parts request.
   Voyager cannot see anyone's game state: holds, bounties and items are what the member enters.
   3.9.5: Wikelo also lists the ship trades and where each item comes from (WIKELO_SHIPS, WIKELO_ITEMS). */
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
// ---------- Wikelo: the ship trades and where their items come from ----------
// Recipes: the Star Citizen Wiki's Wikelo page (starcitizen.tools/Wikelo), read on 15 December 2026, with Alpha 4.10.3 live.
// Where to find: that wiki plus public trackers and guides (wikelotracker.com, timesaver.gg, spacegamer.net, scquickguides.com,
// expcarry.com); "check" marks a line the sources disagree on or only one of them gives. Recipes change with patches, so the
// page tells members to confirm in game before collecting. Item names match the org's loot list (site/ops.mjs) where it has them.
const WIKELO_ASOF='15 December 2026',WIKELO_PATCH='Alpha 4.10.3';
const F='Wikelo Favor',DCHS='DCHS-05 Comp-Board',ACE='Ace Interceptor Helmet',CAR='Carinite',PURE='Carinite (Pure)',ASD='ASD Secure Drive',AAA='Irradiated Valakkar Pearl (Grade AAA)',AA='Irradiated Valakkar Pearl (Grade AA)',
  APEX='Irradiated Valakkar Fang (Apex)',TEV='Tevarin War Service Marker (Pristine)',GCA='Government Cartography Agency Medal (Pristine)',UEE='UEE 6th Platoon Medal (Pristine)',FRAG='Large Artifact Fragment (Pristine)',
  VP='Vanduul Plating',VM='Vanduul Metal',YT='Yormandi Tongue',YE='Yormandi Eye',MG='MG Scrip',BIT='Polaris Bit',ATLS='Argo ATLS',NN='NN-13 Cannon',QUANT='Quantainium (SCU)',SAL='Saldynium (Ore)',JAC='Jaclium (Ore)';
const RCMBNT=['PWL','RGL','XTL'].flatMap(k=>[1,2,3].map(n=>'RCMBNT-'+k+'-'+n));
// [reward, contract name in the Emporium, kind, recipe, note]
const WIKELO_SHIPS=[
 ['MISC Fortune Wikelo Special','Fortune ship for you','Ship',[[F,3],[PURE,1]]],
 ['Crusader Intrepid Wikelo Work Special','Upgrade Intrepid','Ship',[[F,3],[GCA,1]]],
 ['Aegis Sabre Peregrine Wikelo Speedy Special','Peregrine Wikelo Mod','Ship',[[F,4],[DCHS,1]]],
 ['Drake Golem Wikelo Work Special','Golem Rocks','Ship',[[F,2],[ASD,15]]],
 ['MISC Prospector Wikelo Work Special','Prospects Look Good','Ship',[[F,6],[CAR,20],[SAL,30],[JAC,40],[PURE,1]]],
 ['Crusader C1 Spirit Wikelo Special','Spirit Cargo mod','Ship',[[F,8],[TEV,1]]],
 ['Argo RAFT Wikelo Work Special','Ready for Raft?','Ship',[[F,8],['Irradiated Valakkar Fang (Adult)',10],['Irradiated Valakkar Fang (Juvenile)',20],['Irradiated Kopion Horn',5],[AAA,1]]],
 ['RSI Zeus Mk II ES Wikelo Work Special','Zeus Special','Ship',[[F,10],[UEE,1]]],
 ['RSI Zeus Mk II CL','Zeus Cargo Special','Ship',[[F,20],[CAR,15],[ACE,10],[PURE,2]]],
 ['Crusader Ares Star Fighter Ion Wikelo Sneak Special','Sneaky Starfighter Ion','Ship',[[F,10],[YE,10],[ACE,5],[TEV,1]]],
 ['Crusader Ares Star Fighter Inferno Wikelo War Special','Starfighter Inferno Special','Ship',[[F,10],[YT,5],[ACE,5],[UEE,1]]],
 ['RSI Meteor Wikelo Sneak Special','RSI Meteor Mod','Ship',[[F,10],[VP,10],[VM,10],[ACE,5],[FRAG,1]]],
 ['Kruger L-21 Wolf Wikelo Sneak Special','Where Wolf? Here Wolf','Ship',[[F,10],[VP,10],[VM,10],[FRAG,1]]],
 ['Kruger L-21 Wolf Wikelo War Special','Most Special Wolf','Ship',[[F,5]],'Needs the Very Good Customer rank. Also gives the Antium "Midnight Sun" armour set and a Fresnel "Deepwater" energy LMG.'],
 ['Kruger L-22 Alpha Wolf Wikelo War Special','Extra Special Wolf','Ship',[['Metamaterial Test #146',1]],'A crafted hand-in: the contract gives the blueprint.'],
 ['Drake Clipper Wikelo War Special','Clipper Fight Now','Ship',[['Metamaterial Test #152',1]],'A crafted hand-in: the contract gives the blueprint.'],
 ['RSI Scorpius Wikelo Sneak Special','Build a Mod Scorpius','Ship',[[F,15],[DCHS,4],[TEV,1]]],
 ['Aegis Sabre Firebird Wikelo War Special','Firebird Mod','Ship',[[F,15],[DCHS,4],[ACE,3],[GCA,1]]],
 ['Anvil Terrapin Medic Wikelo Savior Special','What is Terrapin?','Ship',[[F,15],[ASD,10],[TEV,1]]],
 ['Anvil F7 Hornet Mk Wikelo (F7C-M Super Hornet Mk II)','Wikelo Navy F7','Ship',[[F,16],[DCHS,3],[ACE,5],[GCA,1]]],
 ['Mirai Guardian Wikelo War Special','Guardian Fight Mod','Ship',[[F,20],[AA,15],[ACE,10],[TEV,1]]],
 ['Mirai Guardian QI Wikelo Special','Guardian take down ship','Ship',[[F,25],[AA,15],[DCHS,15],[UEE,2]]],
 ['Mirai Guardian MX Wikelo War Special','Guardian Wik-X','Ship',[[F,25],[VP,30],[VM,30],[ACE,15],[FRAG,2]]],
 ['MISC Starlancer MAX Wikelo Work Special','More than a Max','Ship',[[F,30],[ACE,10],[PURE,3],[AAA,3]]],
 ['RSI Constellation Mk IV Taurus Wikelo War Special','Want Taurus ship','Ship',[[F,30],[PURE,3],[AAA,3],[GCA,3]]],
 ['RSI Apollo Triage Wikelo Sneak Special','Red Fight Apollo','Ship',[[F,30],['Savrilium (SCU)',48]]],
 ['Anvil F8C Lightning Wikelo War Special','F8 War Mod','Ship',[[F,40],[PURE,4],[AAA,4],[TEV,4]]],
 ['Anvil F8C Lightning Wikelo Sneak Special','Sneaky Stabber','Ship',[[F,40],[DCHS,15],[PURE,3],[AAA,3]]],
 ['Esperia Prowler Utility Wikelo Work Special','Prowler More Utility','Ship',[[F,40],[YT,10],[YE,20],[AAA,3],[PURE,3]]],
 ['MISC Starlancer TAC Wikelo War Special','New Move big Starlancer Ship','Ship',[[F,50],[ACE,15],[ASD,30],[AAA,3],[TEV,3],[DCHS,3],[PURE,3]]],
 ['Anvil Asgard Wikelo War Special','Asgard Fight Mod','Ship',[[F,50],...RCMBNT.map(r=>[r,5]),[ASD,3]]],
 ['Crusader A2 Hercules Starlifter Wikelo War Special','Starlifter A2 War Mod','Ship',[[F,50],[BIT,20],[MG,20],[ASD,6],[AAA,6],[TEV,6],[DCHS,6],[PURE,6]]],
 ['RSI Polaris Wikelo Special','Now make Polaris. Short Time Deal.','Ship',[[F,50],[BIT,15],[DCHS,10],[CAR,20],[APEX,20],[MG,20],[ACE,15],[AAA,15],[UEE,15],[PURE,15],[ASD,15],...RCMBNT.map(r=>[r,1])],'Named a short-time deal in game: it may leave.'],
 ['Aegis Idris-P Wikelo War Special','Special Idris For Killing','Ship',[[F,50],[BIT,50],[DCHS,50],[CAR,50],[APEX,50],[MG,50],[ACE,50],[AAA,30],[UEE,30],[PURE,30],[ASD,30],...RCMBNT.map(r=>[r,5])],'Needs the Very Best Customer rank.'],
 ['RSI Ursa Medivac Wikelo Special','Make a Ursa Mod','Vehicle',[[F,4],[SAL,20],[JAC,20]]],
 ['Mirai Pulse Wikelo Special','Pulse Plus','Vehicle',[[F,4]]],
 ['Aopoa Nox Wikelo Special','Noxy Mod','Vehicle',[[F,4]],'Check in game: two guides list it, the wiki list read for this page does not.'],
 ['Argo ATLS IKTI','Make ATLS shoot','ATLS',[[F,2],[APEX,5],[ATLS,1],[NN,2]]],
 ['Argo ATLS GEO IKTI','Make jumpy ATLS shoot','ATLS',[[F,1],[ATLS,1],[NN,2],[APEX,5],[QUANT,36]]],
 ['ATLS Cool Metal Color','ATLS Cool Metal Color','ATLS',[[F,1],[PURE,1],[ATLS,1]]],
 ['ATLS Snowland Color','ATLS Snowland Color','ATLS',[[F,1],[AAA,1],[ATLS,1]]],
 ['ATLS Orange Line','ATLS Orange Line','ATLS',[[F,1],[QUANT,36],[ATLS,1],['Copper (SCU)',8],['Tungsten (SCU)',8],['Corundum (SCU)',8]]],
].map(([ship,contract,kind,recipe,note])=>({ship,contract,kind,recipe,note:note||''}));
// item -> where it comes from: sys = the star system (or "Wikelo" for a trade at the Emporium), place, how, check = sources disagree or are thin
const W=(sys,place,how,check)=>({sys,place,how,check:!!check});
const STORM='Pyro I, Lazarus Complex (the Storm Breaker activity)',ONYX='ASD Onyx Facilities, on Hurston and microTech',ACES='Ace pilots in Foxwell and Headhunters patrol contracts, about one in four reported; also blue loot crates at Hathor laser sites and Storm Breaker, derelict outposts on Hurston and microTech, and QV warehouses in Nyx.';
const WIKELO_ITEMS={
 [F]:W('Wikelo','Any Wikelo Emporium','One Favor for each of: 50 MG Scrip, 50 Council Scrip, 50 Carinite, or 12 Irradiated Valakkar Pearl (Grade AA). It cannot be bought or looted.'),
 [BIT]:W('Wikelo','Any Wikelo Emporium','Trade 24 SCU of Quantainium on the "Want Polaris?" contract for one Bit.'),
 [MG]:W('Stanton','Mercenary Guild contracts','Foxwell Enforcement patrol and ambush contracts and Gilly\'s Flight School missions; about 15 a contract reported.'),
 'Council Scrip':W('Stanton','Council contracts on the Stanton planets','Headhunter and ambush contracts, about 15 each reported.',true),
 [CAR]:W('Stanton','Aberdeen (Hurston) and Daymar (Crusader)','Mined in the caves and craters at Hathor orbital laser sites (Align & Mine). One tracker also lists Lyria and the Aaron Halo belt.'),
 [PURE]:W('Stanton','Aberdeen (Hurston) and Daymar (Crusader)','A rare vein at the same Hathor laser sites as Carinite.'),
 [SAL]:W('Stanton','Hathor laser sites: Aberdeen and Daymar','Hand or ROC mined at Align & Mine sites.',true),
 [JAC]:W('Stanton','Hathor laser sites; also Daymar, Yela and the Aaron Halo belt','Surface mining with a ROC or Prospector, or by hand in the laser craters.'),
 [QUANT]:W('Stanton','Aaron Halo belt; also Lyria and Aberdeen','Ship mining. Refine or deliver it quickly: it becomes unstable.'),
 [ASD]:W('Stanton',ONYX,'Reward of the Jorrit dossier investigation contracts; delivered to your home location.'),
 ...Object.fromEntries(RCMBNT.map(r=>[r,W('Stanton',ONYX+': Site B, the Hyperion wing','From "Jorrit Dossier: Project Hyperion". RGL comes from the gravity labs and XTL from the bio processors; pick the mission variant for the part you need.',r.includes('PWL'))])),
 [YT]:W('Stanton',ONYX+': Site B research wing','Taken from the Yormandi boss after the fight.',true),
 [YE]:W('Stanton',ONYX+': Site B research wing','Taken from the Yormandi boss after the fight.',true),
 [ACE]:W('Stanton','Foxwell and Headhunters patrol contracts','Loot the body of an Ace pilot; also armour crates at Hathor laser sites and Storm Breaker.'),
 [TEV]:W('Stanton',"Ace pilots' bodies; loot crates",ACES),
 [GCA]:W('Stanton',"Ace pilots' bodies; loot crates",ACES),
 [UEE]:W('Stanton',"Ace pilots' bodies; loot crates",ACES),
 [FRAG]:W('Stanton and Nyx','Derelict outposts on Hurston and microTech; QV Station warehouses in Nyx','Blue loot boxes, about one in five warehouses reported; also salvage missions.',true),
 [AA]:W('Pyro',STORM,'Harvested from the juvenile and adult irradiated valakkar that arrive with the Apex.'),
 'Irradiated Valakkar Fang (Juvenile)':W('Pyro',STORM,'From juvenile irradiated valakkar.'),
 'Irradiated Valakkar Fang (Adult)':W('Pyro',STORM,'From adult irradiated valakkar.'),
 'Irradiated Kopion Horn':W('Pyro',STORM,'From the irradiated kopion that join the fight.'),
 [AAA]:W('Pyro',STORM,'From the Irradiated Apex Valakkar. Print the Specimen Cache Access card at Farro Data Center (Pyro IV), go in from the Lazarus Transport Hub in a Stirling Exploration Suit, and carry the egg to the Calling Tower to summon it.'),
 [APEX]:W('Pyro',STORM,'Pulled from the mouth of the dead Irradiated Apex Valakkar with a tractor beam, six a kill reported. They are not the Adult fangs.'),
 [DCHS]:W('Pyro','Ruin Station contested zone: the Ghost Arena treasure vault','Behind a door that needs a printed Crypt Keycard. Also reported at Checkmate and Orbituary, and in the executive hangar. Full name: DCHS-05 Orbital Positioning Comp-Board.'),
 [NN]:W('Pyro and Stanton','Orbituary Hangar 30; ASD Onyx Facilities','Loot; also reported from contested zones.',true),
 [VP]:W('Nyx','Vanduul-tech smuggler contracts','On Vanduul pilot bodies and as loot in the contracts; one tracker also lists salvaging Vanduul wrecks in Pyro.'),
 [VM]:W('Nyx','Vanduul-tech smuggler contracts','On Vanduul pilot bodies and as loot in the contracts; one tracker also lists salvaging Vanduul wrecks in Pyro.'),
 'Savrilium (SCU)':W('Nyx','Glaciem Ring and Keeger Belt','Asteroid mining.',true),
 [ATLS]:W('Any','Your own','Bring an ATLS you already own; it is handed in.'),
 'Copper (SCU)':W('Any','Common commodity','Mine it or buy it at a trade terminal.'),
 'Tungsten (SCU)':W('Any','Common commodity','Mine it or buy it at a trade terminal.'),
 'Corundum (SCU)':W('Any','Common commodity','Mine it or buy it at a trade terminal.'),
 'Metamaterial Test #146':W('Crafted','A fabricator','Made from the blueprint the contract gives. Read the materials in game.',true),
 'Metamaterial Test #152':W('Crafted','A fabricator','Made from the blueprint the contract gives. Read the materials in game; one guide names Stileron (Pyro) and Ouratite (Stanton).',true)};
const favorsOf=s=>(s.recipe.find(r=>r[0]===F)||[0,0])[1];
// The ships a search matches: words in the ship, the contract or any item it asks for.
function wikeloFind(q,kind){const words=String(q||'').toLowerCase().split(/\s+/).filter(Boolean);
  return WIKELO_SHIPS.filter(s=>(!kind||kind==='All'||s.kind===kind)&&words.every(w=>(s.ship+' '+s.contract+' '+s.recipe.map(r=>r[0]).join(' ')).toLowerCase().includes(w)));}
// Everything a set of ships asks for, added up: [{item, need, ships}] most wanted first.
function wikeloTotals(ships){const m=new Map();for(const s of ships)for(const [item,n] of s.recipe){const e=m.get(item)||{item,need:0,ships:0};e.need+=n;e.ships++;m.set(item,e);}return [...m.values()].sort((a,b)=>b.ships-a.ships||b.need-a.need);}

// ---------- Wikelo: the tracker ----------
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

const whereLine=item=>{const w=WIKELO_ITEMS[item];return w?`<span class="vt-tag${w.sys==='Wikelo'?' ok':''}">${esc(w.sys)}</span> ${esc(w.place)}`:'';};
function mountWikelo(root,o){
  const ui=shell(root,'vt-wikelo');if(!ui)return;const {$,say,body}=ui;let st={lists:[],open:0,...store.get('voyager-wikelo',{})},board=null,orgLoot=null,kind='All',q='';st.lists=Array.isArray(st.lists)?st.lists.slice(0,12):[];
  const KINDS=['All','Ship','Vehicle','ATLS'],SYSTEMS=[['Wikelo','Traded at the Emporium'],['Stanton','Stanton'],['Pyro','Pyro'],['Nyx','Nyx'],['Stanton and Nyx','Stanton and Nyx'],['Pyro and Stanton','Pyro and Stanton'],['Crafted','Crafted'],['Any','Anywhere']];
  body(`<section class="vf-card vt-col"><div class="vf-rhead"><h4>Before you start</h4><span class="vf-note" style="font-size:13px">Star Citizen ${esc(WIKELO_PATCH)} · list read ${esc(WIKELO_ASOF)}</span></div>
<ul class="vt-steps" style="list-style:disc"><li><b>Find him:</b> Wikelo's Emporium has three stations in Stanton: <b>Dasi</b> near Hurston, <b>Selo</b> near Yela (Crusader) and <b>Kinga</b> near microTech. All three offer the same trades.</li>
<li><b>First visit:</b> accept "Wikelo Arrive to System" in your mobiGlas contracts and bring 1 Vestal Water and 3 Tundra Kopion Horn (tundra kopion live in microTech's frozen biomes).</li>
<li><b>Each trade:</b> accept the contract in person inside the Emporium, send every item up the station's freight elevator, and the ship is yours. Most trades need no rank; two need Very Good or Very Best Customer, earned by completing trades.</li></ul></section>
<section class="vf-card vt-col"><div class="vf-rhead"><h4>Ships Wikelo builds</h4><span class="vf-note" data-id="count" style="font-size:13px"></span></div>
<div class="vt-find"><label><span class="vf-lab">Find a ship or an item</span><input class="vf-fld" data-id="q" type="search" maxlength="40" placeholder="Guardian, Carinite, Polaris…" autocomplete="off"></label>
<div class="vf-views" role="tablist" aria-label="Kind of reward" data-id="kinds"></div></div>
<div data-id="cat" class="vt-col" style="gap:8px"></div></section>
<div data-id="track" class="vt-col"></div>
<section class="vf-card vt-col"><div class="vf-rhead"><h4>Where to find the items</h4><span class="vf-note" style="font-size:13px">System, then planet, moon or site</span></div><div data-id="where" class="vt-col" style="gap:14px"></div></section>
<p class="vf-note">Recipes are from the Star Citizen Wiki as read on ${esc(WIKELO_ASOF)}; where to find things is from the wiki and public trackers and guides. Wikelo's trades change with patches, and a line marked <span class="vt-tag">check</span> is one the sources disagree on or only one of them gives, so read the contract in the Emporium before you collect. Voyager cannot see your game: counts are what you enter. Star Citizen is a trademark of Cloud Imperium; Voyager is a fan project.</p>`);
  function drawCat(){const found=wikeloFind(q,kind);$('count').textContent=found.length+' of '+WIKELO_SHIPS.length+' trades';
    $('kinds').innerHTML=KINDS.map(k=>`<button type="button" role="tab" data-act="kind" data-k="${k}" aria-selected="${k===kind}">${k==='All'?'All':k==='ATLS'?'ATLS suits':k+'s'}</button>`).join('');
    $('cat').innerHTML=found.length?found.map(s=>{const i=WIKELO_SHIPS.indexOf(s),fav=favorsOf(s),rest=s.recipe.filter(r=>r[0]!==F);
      return `<details class="vt-ship"><summary><span><b>${esc(s.ship)}</b><small>${esc(s.contract)}</small></span><span class="vt-cost"><b class="vf-num">${fav?fmt(fav)+' Favor'+(fav===1?'':'s'):'No Favors'}</b><small>${rest.length?'+ '+rest.length+' other item'+(rest.length===1?'':'s'):'nothing else'}</small></span></summary>
<div class="vt-col" style="gap:8px;padding-top:10px">${s.note?`<p class="vf-note" style="font-size:13px;color:var(--vf-warn)">${esc(s.note)}</p>`:''}
${s.recipe.map(([item,n])=>{const w=WIKELO_ITEMS[item];return `<div class="vt-item"><b class="vf-num">${fmt(n)}</b><span><b>${esc(item)}</b><small>${whereLine(item)}${w?.check?' <span class="vt-tag">check</span>':''}</small></span></div>`;}).join('')}
<div><button class="vf-btn vf-pri" type="button" data-act="track" data-i="${i}">Track this ${s.kind==='Ship'?'ship':'reward'}</button></div></div></details>`;}).join(''):'<p class="vf-note" style="font-size:14px">Nothing matches. Try part of a ship name or an item, such as "Carinite".</p>';}
  function drawWhere(){$('where').innerHTML=SYSTEMS.map(([sys,label])=>{let rows=Object.entries(WIKELO_ITEMS).filter(([,w])=>w.sys===sys);if(!rows.length)return '';
      // the nine RCMBNT parts come from one place: one line for them
      const rc=rows.filter(([i])=>i.startsWith('RCMBNT-'));if(rc.length>1){const at=rows.indexOf(rc[0]);rows=rows.filter(([i])=>!i.startsWith('RCMBNT-'));rows.splice(at,0,['RCMBNT-PWL, RGL and XTL (parts 1 to 3 of each)',{...rc[0][1],check:true,how:rc[0][1].how+' The sources name no room for PWL.'}]);}
      return `<div class="vt-col" style="gap:8px"><span class="vf-lab">${esc(label)}</span>${rows.map(([item,w])=>`<div class="vt-src"><b>${esc(item)}</b><span>${esc(w.place)}${w.check?' <span class="vt-tag">check</span>':''}<small>${esc(w.how)}</small></span></div>`).join('')}</div>`;}).join('');}
  function draw(){
    const list=st.lists[st.open]||st.lists[0]||null,goals=board?.org?.goals||[],names=[...new Set([...(board?.lootItems||[]),...Object.keys(WIKELO_ITEMS)])].sort();if(list&&!st.lists[st.open])st.open=0;
    const p=list?progress(list.items):null;
    $('track').innerHTML=`<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>What you are working towards</h4><span class="vf-note" style="font-size:13px">Kept in this browser</span></div>
${st.lists.length?`<div class="vf-views" role="tablist" aria-label="Your lists" style="align-self:flex-start;flex-wrap:wrap">${st.lists.map((l,i)=>`<button type="button" role="tab" data-act="open" data-i="${i}" aria-selected="${i===st.open}">${esc(l.name)}</button>`).join('')}</div>`:'<p class="vf-note" style="font-size:13px">Press "Track this ship" on a ship above, or start a list of your own and add each item it asks for.</p>'}
<div class="vf-tools" style="border:0;padding:0;background:none"><label style="flex:1 1 220px"><span class="vf-lab">New list</span><input class="vf-fld" data-id="newName" maxlength="48" placeholder="The reward you want"></label><button class="vf-btn" type="button" data-act="new">Start the list</button>
${goals.length?`<label style="flex:1 1 220px"><span class="vf-lab">Or copy an org goal</span><select class="vf-fld" data-id="goal">${goals.map((g,i)=>`<option value="${i}">${esc(g.name)}</option>`).join('')}</select></label><button class="vf-btn" type="button" data-act="copy">Copy it</button>`:''}</div></section>
${list?`<div class="vf-tiles"><div class="vf-tile"><span class="vf-lab">Overall</span><b class="vf-num" style="color:var(--vf-amber)">${p.pct}%</b><span class="vf-note">${fmt(p.have)} of ${fmt(p.need)} items</span></div><div class="vf-tile"><span class="vf-lab">Lines complete</span><b class="vf-num">${p.done} of ${list.items.length}</b><span class="vf-note">${list.items.length&&p.done===list.items.length?'ready to turn in':'still collecting'}</span></div></div>
<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>${esc(list.name)}</h4><button class="vf-btn" type="button" data-act="del" style="min-height:36px">Delete this list</button></div>
${list.items.map((it,i)=>{const done=it.have>=it.need,org=orgLoot?.[it.item],wl=whereLine(it.item);return `<div class="vt-need${done?' done':''}"><div class="vf-rhead"><span style="min-width:0"><b style="font-weight:600;overflow-wrap:anywhere">${esc(it.item)}</b>${wl?`<small class="vt-where">${wl}</small>`:''}</span><b class="vf-num" style="font-size:20px;color:${done?'var(--vf-green,#7fe3b0)':'var(--vf-text)'}">${fmt(it.have)} of ${fmt(it.need)}</b></div><div class="vf-bar" style="max-width:none"><i style="width:${Math.max(2,Math.min(100,it.have/it.need*100))}%;background:${done?'var(--vf-green,#7fe3b0)':'var(--vf-amber)'}"></i></div>
<div class="vf-rhead"><span class="vf-note">${org?'The org has brought back '+fmt(org)+' of these':''}</span><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="vf-btn" type="button" data-act="less" data-i="${i}" style="min-height:36px;min-width:44px" aria-label="One fewer ${esc(it.item)}"${it.have>0?'':' disabled'}>−</button><button class="vf-btn" type="button" data-act="more" data-i="${i}" style="min-height:36px;min-width:44px" aria-label="One more ${esc(it.item)}">+</button><button class="vf-btn" type="button" data-act="full" data-i="${i}" style="min-height:36px"${done?' disabled':''}>Got them all</button><button class="vf-btn" type="button" data-act="item-drop" data-i="${i}" style="min-height:36px" aria-label="Remove ${esc(it.item)}">Remove</button></div></div></div>`;}).join('')}
<div class="vf-tools" style="border:0;padding:0;background:none"><label style="flex:2 1 240px"><span class="vf-lab">Item it asks for</span><input class="vf-fld" data-id="item" list="vt-loot" maxlength="60" placeholder="Start typing an item" autocomplete="off"></label><datalist id="vt-loot">${names.map(n=>`<option value="${esc(n)}">`).join('')}</datalist><label><span class="vf-lab">How many</span><input class="vf-fld" data-id="need" type="number" min="1" max="9999" value="1" inputmode="numeric"></label><button class="vf-btn" type="button" data-act="item-add">Add the item</button></div></section>`:''}`;
  }
  root.addEventListener('input',e=>{if(e.target.dataset?.id==='q'){q=e.target.value;drawCat();}});
  root.addEventListener('click',e=>{const b=e.target.closest('button[data-act]');if(!b)return;const a=b.dataset.act,list=st.lists[st.open],i=Number(b.dataset.i);
    if(a==='kind'){kind=b.dataset.k;drawCat();return;}
    if(a==='track'){const s=WIKELO_SHIPS[i];if(!s)return;const name=s.ship.slice(0,48),at=st.lists.findIndex(l=>l.name===name);
      if(at>=0)st.open=at;else{if(st.lists.length>=12){say('Delete a list first; twelve is the most.');return;}st.lists.push({name,items:s.recipe.map(([item,need])=>({item,need,have:0}))});st.open=st.lists.length-1;}
      say('');store.set('voyager-wikelo',st);draw();$('track').scrollIntoView?.({behavior:'smooth',block:'start'});return;}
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
  drawCat();drawWhere();draw();whenSeen(root,async()=>{board=o.opsUrl?await getJson(o.opsUrl):null;draw();const d=await orgMe(o);orgLoot=d?.me?.record?.loot||null;if(orgLoot)draw();});
}

// ---------- Ship matrix and RSI's loaner matrix (3.10.0) ----------
// The ship list is read live from /api/ships (UEX's vehicle list, refreshed daily by the site's Worker). The loaner matrix is
// RSI's own table, copied by hand from support.robertsspaceindustries.com "Loaner Ship Matrix" as it stood when read: there is no
// feed for it. [what you pledged, the loaners you are given, a pattern that finds those ships in the matrix by name].
const LOANER_ASOF='16 December 2026',LOANER_RSI='12 November 2026, Alpha 4.10.3',LOANER_URL='https://support.robertsspaceindustries.com/hc/en-us/articles/360003093114-Loaner-Ship-Matrix';
const LOANERS=[
 ['600i Explorer and Executive',['Cyclone'],'^600i (explorer|executive)'],['890 Jump',['85X'],'^890 jump'],['Arrastra',['MOLE','Arrow'],'^arrastra'],
 ['Carrack / Carrack Expedition',['C8 Pisces','Ursa Rover'],'^carrack'],['Carrack with C8X / Carrack Expedition with C8X',['C8X Pisces Expedition','Ursa Rover'],''],
 ['Centurion',['Mustang Alpha'],'centurion'],['Constellation Andromeda',['P-52 Merlin'],'andromeda'],['Constellation Aquila',['P-52 Merlin','Ursa Rover'],'aquila'],
 ['Constellation Phoenix',['P-72 Archimedes','Lynx Rover'],'phoenix(?! emerald)'],['Constellation Phoenix Emerald',['P-72 Archimedes','Lynx Rover'],'phoenix emerald'],
 ['Crucible',['Constellation Andromeda'],'^crucible'],['CSV-SM',['Mustang Alpha'],'^csv-sm'],['Cyclone (all variants)',['Mustang Alpha'],'^cyclone'],['Dragonfly',['Mustang Alpha'],'^dragonfly'],
 ['E1 Spirit',['A1 Spirit'],'^e1 spirit'],['Endeavor',['Starfarer','Cutlass Red'],'^endeavor'],['Expanse',['Prospector','Reliant Kore'],'^expanse'],['Fury (all variants)',['Mustang Alpha'],'^fury'],
 ['G12 (all variants)',['Lynx'],'^g12'],['Genesis Starliner',['C2 Hercules'],'^genesis'],['Hull D and Hull E',['Hull C','C2 Hercules'],'^hull [de]$'],['Idris-M and Idris-P',['F7C-M Super Hornet','MPUV Passenger'],'^idris-[mp]'],
 ['Javelin',['Idris-P','MPUV Cargo'],'^javelin'],['Kraken',['Polaris','Ironclad Assault','Buccaneer'],'^kraken$'],['Kraken Privateer',['Polaris','Ironclad','Buccaneer'],'^kraken privateer'],
 ['Legionnaire',['Vanguard Hoplite'],'^legionnaire'],['Lynx',['Mustang Alpha'],'^lynx$'],['Mantis',['Guardian QI'],'^mantis'],['Merchantman',['Hull C','Defender','C2 Hercules'],'merchantman'],
 ['MPUV Tractor',['Mustang Alpha'],'^mpuv.tractor'],['MXC',['Mustang Alpha'],'^mxc'],['Mule',['Mustang Alpha'],'^mule'],['Nautilus',['Polaris','Avenger Titan'],'^nautilus'],['Nova',['Mustang Alpha'],'^nova'],
 ['Nox',['Mustang Alpha'],'^nox'],['Odin',['Idris-P'],'^odin'],['Odyssey',['Carrack','Reliant Kore'],'^odyssey'],['Orion',['MOLE'],'^orion'],['Pioneer',['Caterpillar','Nomad'],'^pioneer'],['Pitbull',['Mustang Alpha'],'^pitbull'],
 ['Pulse and Pulse LX',['Mustang Alpha'],'^pulse'],['Ranger CV',['Cyclone'],'^ranger cv'],['Ranger RC',['Cyclone RC'],'^ranger rc'],['Ranger TR',['Cyclone TR'],'^ranger tr'],['SRV',['Mustang Alpha'],'^srv$'],
 ['S-65 Stingray',['Starfarer'],'stingray'],['Storm (all variants)',['Mustang Alpha'],'^storm'],['STV',['Mustang Alpha'],'^stv'],['UTV',['Mustang Alpha'],'^utv'],['Vulcan',['Starfarer'],'^vulcan'],
 ['X1, X1 Velocity and X1 Force',['Mustang Alpha'],'^x1'],['Zeus Mk II MR',['Zeus Mk II ES'],'^zeus mk ii mr'],
].map(([ship,loaners,pat])=>({ship,loaners,re:pat?new RegExp(pat,'i'):null}));
const LOANER_NOTES={'Mantis':'Temporary: given while the Mantis\'s quantum interdiction device has a known problem.','Carrack with C8X / Carrack Expedition with C8X':'For Carrack pledges that include the C8X.'};
// The loaners RSI gives for a ship in the matrix, by its name; null when it has none.
const loanerFor=name=>LOANERS.find(r=>r.re&&r.re.test(String(name||'')))||null;
const SHIP_SORTS={name:['Name',(a,b)=>a.n.localeCompare(b.n)],maker:['Maker',(a,b)=>a.m.localeCompare(b.m)||a.n.localeCompare(b.n)],scu:['Most cargo',(a,b)=>b.scu-a.scu||a.n.localeCompare(b.n)],crew:['Largest crew',(a,b)=>maxCrew(b)-maxCrew(a)||a.n.localeCompare(b.n)],
  len:['Longest',(a,b)=>b.l-a.l||a.n.localeCompare(b.n)],price:['Cheapest in game',(a,b)=>(a.price||Infinity)-(b.price||Infinity)||a.n.localeCompare(b.n)]};
const maxCrew=s=>Number(String(s.crew||'').split('-').pop())||0;
// The matrix rows a set of filters leaves: f = {q, maker, role, status, kind, sort, loaner}
function shipFilter(ships,f={}){const words=String(f.q||'').toLowerCase().split(/\s+/).filter(Boolean);
  const out=(ships||[]).filter(s=>(!f.maker||s.m===f.maker)&&(!f.role||(s.r||[]).includes(f.role))&&(!f.status||s.st===f.status)&&(!f.kind||s.k===f.kind)&&(!f.loaner||!!loanerFor(s.n))
    &&words.every(w=>(s.n+' '+s.m+' '+(s.r||[]).join(' ')+' '+(loanerFor(s.n)?.loaners.join(' ')||'')).toLowerCase().includes(w)));
  return out.sort((SHIP_SORTS[f.sort]||SHIP_SORTS.maker)[1]);}
function mountShips(root,o){
  const ui=shell(root,'vt-ships');if(!ui)return;const {$,say,body}=ui;let data=null,f={q:'',maker:'',role:'',status:'',kind:'',sort:'maker',loaner:false,...store.get('voyager-ships',{}),q:''};
  const opt=(v,label,cur)=>`<option value="${esc(v)}"${v===cur?' selected':''}>${esc(label)}</option>`;
  body(`<section class="vf-card vt-col"><div class="vf-rhead"><h4>Ship matrix</h4><span class="vf-note" data-id="count" style="font-size:13px">Loading the ship list…</span></div>
<div class="vt-find"><label style="flex:2 1 240px"><span class="vf-lab">Find a ship, maker or role</span><input class="vf-fld" data-id="q" type="search" maxlength="40" placeholder="Cutlass, Drake, mining…" autocomplete="off"></label>
<label><span class="vf-lab">Maker</span><select class="vf-fld" data-id="maker"><option value="">All makers</option></select></label>
<label><span class="vf-lab">Role</span><select class="vf-fld" data-id="role"><option value="">All roles</option></select></label>
<label><span class="vf-lab">Status</span><select class="vf-fld" data-id="status">${opt('','Flyable and concept',f.status)}${opt('ready','Flight ready',f.status)}${opt('concept','Concept: not flyable yet',f.status)}</select></label>
<label><span class="vf-lab">Kind</span><select class="vf-fld" data-id="kind">${opt('','Ships and ground vehicles',f.kind)}${opt('ship','Ships',f.kind)}${opt('ground','Ground vehicles',f.kind)}</select></label>
<label><span class="vf-lab">Order</span><select class="vf-fld" data-id="sort">${Object.entries(SHIP_SORTS).map(([k,[label]])=>opt(k,label,f.sort)).join('')}</select></label>
<label class="vf-chk" style="align-self:end;min-height:44px"><input data-id="loaner" type="checkbox"${f.loaner?' checked':''}><span>Only ships that come with a loaner</span></label></div>
<div class="vf-tw" data-id="table" tabindex="0" role="region" aria-label="Ship matrix table"></div>
<p class="vf-note" data-id="src" style="font-size:13px"></p></section>
<section class="vf-card vt-col"><div class="vf-rhead"><h4>Loaner matrix</h4><span class="vf-note" style="font-size:13px">RSI's table, last changed by RSI ${esc(LOANER_RSI)}</span></div>
<p class="vf-note" style="font-size:14px;color:var(--vf-text)">If you pledged a ship that is not flyable yet, or one waiting on a feature, RSI lends you these until it is ready. The search box above filters this list too.</p>
<div class="vf-tw" data-id="loaners" tabindex="0" role="region" aria-label="Loaner matrix table"></div>
<ul class="vt-steps" style="list-style:disc;font-size:14px"><li>You need a game package on the account to be given loaners.</li><li>Loaners do not stack: two pledges that give the same loaner give one copy.</li><li>A loaner is taken back once your ship is flight ready, and RSI changes the list when a better stand-in becomes flyable. They are not meant to be an equal swap.</li><li>RSI support does not swap loaners on request, and loaners are not guaranteed on test servers.</li></ul>
<p class="vf-note" style="font-size:13px">Copied from <a href="${LOANER_URL}" target="_blank" rel="noopener">RSI's Loaner Ship Matrix</a> on ${esc(LOANER_ASOF)}. RSI's page is the authority: check it if a loaner here does not match your hangar. Star Citizen is a trademark of Cloud Imperium; Voyager is a fan project.</p></section>`);
  function drawLoaners(){const words=f.q.toLowerCase().split(/\s+/).filter(Boolean),rows=LOANERS.filter(r=>words.every(w=>(r.ship+' '+r.loaners.join(' ')).toLowerCase().includes(w)));
    $('loaners').innerHTML=rows.length?`<table class="vf-money vt-matrix"><thead><tr><th style="text-align:left">You pledged</th><th style="text-align:left">You are lent</th></tr></thead><tbody>${rows.map(r=>`<tr><td style="text-align:left"><b style="font-weight:600">${esc(r.ship)}</b>${LOANER_NOTES[r.ship]?`<small>${esc(LOANER_NOTES[r.ship])}</small>`:''}</td><td style="text-align:left">${r.loaners.map(esc).join(' <span style="color:var(--vf-mute)">+</span> ')}</td></tr>`).join('')}</tbody></table>`:'<p class="vf-note" style="font-size:14px">No loaner row matches that search.</p>';}
  function draw(){drawLoaners();if(!data)return;const rows=shipFilter(data.ships,f),all=data.ships.length;
    $('count').textContent=rows.length+' of '+all+' ships and vehicles';
    $('table').innerHTML=rows.length?`<table class="vf-money vt-matrix"><thead><tr><th style="text-align:left">Ship</th><th style="text-align:left">Status</th><th>Crew</th><th>Cargo</th><th>Length × beam × height</th><th>Pad</th><th>In-game price</th><th style="text-align:left">Loaner from RSI</th></tr></thead><tbody>${rows.map(s=>{const ln=loanerFor(s.n);
      return `<tr><td style="text-align:left"><b style="font-weight:600">${s.store?`<a href="${esc(s.store)}" target="_blank" rel="noopener">${esc(s.n)}</a>`:esc(s.n)}</b><small>${esc(s.m)}${s.k==='ground'?' · ground vehicle':''}${s.r.length?' · '+s.r.map(esc).join(', '):''}</small></td>
<td style="text-align:left"><span class="vt-tag${s.st==='ready'?' ok':''}">${s.st==='ready'?'Flight ready':'Concept'}</span></td><td class="vf-num">${esc(s.crew||'–')}</td><td class="vf-num">${s.scu?fmt(s.scu)+' SCU'+(s.box?`<small>up to ${s.box} SCU boxes</small>`:''):'–'}</td>
<td class="vf-num">${s.l?`${s.l} × ${s.w||'?'} × ${s.h||'?'} m`:'–'}</td><td>${esc(s.pad||'–')}</td><td class="vf-num">${s.price?fmt(s.price)+' aUEC'+`<small>${esc(s.at)}</small>`:'<span style="color:var(--vf-mute)">Not sold in game</span>'}</td>
<td style="text-align:left">${ln?ln.loaners.map(esc).join(' + '):'<span style="color:var(--vf-mute)">–</span>'}</td></tr>`;}).join('')}</tbody></table>`:'<p class="vf-note" style="font-size:14px">No ship matches those filters.</p>';}
  function fill(){const makers=[...new Set(data.ships.map(s=>s.m).filter(Boolean))].sort(),roles=[...new Set(data.ships.flatMap(s=>s.r))].sort();
    if(!makers.includes(f.maker))f.maker='';if(!roles.includes(f.role))f.role='';
    $('maker').innerHTML='<option value="">All makers</option>'+makers.map(m=>opt(m,m,f.maker)).join('');$('role').innerHTML='<option value="">All roles</option>'+roles.map(r=>opt(r,r,f.role)).join('');
    const when=new Date(data.updated_at);$('src').textContent='Ship details and in-game prices are from UEX (uexcorp.space)'+(isNaN(when)?'':', read '+when.toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'}))+'. Ship names link to RSI\'s page for the ship. "Concept" ships cannot be flown yet; their figures are RSI\'s plans and change.';}
  root.addEventListener('input',e=>{if(e.target.dataset?.id==='q'){f.q=e.target.value;draw();}});
  root.addEventListener('change',e=>{const id=e.target.dataset?.id;if(!['maker','role','status','kind','sort','loaner'].includes(id))return;f[id]=id==='loaner'?e.target.checked:e.target.value;const {q,...keep}=f;store.set('voyager-ships',keep);draw();});
  draw();whenSeen(root,async()=>{const d=o.matrixUrl?await getJson(o.matrixUrl):null;if(!d||!Array.isArray(d.ships)||!d.ships.length){$('count').textContent='';$('table').innerHTML='<p class="vf-note" style="font-size:14px">The ship list is not available right now. The loaner matrix below does not need it.</p>';return;}
    data={updated_at:d.updated_at,ships:d.ships.map(s=>({n:String(s.n||''),m:String(s.m||''),k:s.k==='ground'?'ground':'ship',st:s.st==='concept'?'concept':'ready',r:Array.isArray(s.r)?s.r.map(String):[],crew:String(s.crew||''),scu:Number(s.scu)||0,box:Number(s.box)||0,l:Number(s.l)||0,w:Number(s.w)||0,h:Number(s.h)||0,pad:String(s.pad||''),price:Number(s.price)||0,at:String(s.at||''),store:/^https:\/\/robertsspaceindustries\.com\//.test(s.store||'')?s.store:''})).filter(s=>s.n)};fill();draw();});
}

const MOUNTS={salvage:mountSalvage,route:mountRoute,loadout:mountLoadout,bounty:mountBounty,wikelo:mountWikelo,ships:mountShips};
const api={mount:(kind,root,options={})=>MOUNTS[kind]?.(root,options),engine:{buyers,salvageLoad,leg,trip,pairKey,bountyStats,progress,SALVAGE_SHIPS,SALVAGE_MATERIALS,BOUNTY_TIERS,WIKELO_SHIPS,WIKELO_ITEMS,WIKELO_ASOF,WIKELO_PATCH,wikeloFind,wikeloTotals,LOANERS,LOANER_ASOF,LOANER_RSI,loanerFor,shipFilter,SHIP_SORTS}};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window!=='undefined')window.VoyagerTools=api;
})();
