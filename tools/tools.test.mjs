// Voyager player tools: the sums that work without a browser, and the site wiring.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url),{engine}=require('../voyager-tools.js'),{buyers,salvageLoad,leg,trip,bountyStats,progress,SALVAGE_SHIPS,BOUNTY_TIERS,WIKELO_SHIPS,WIKELO_ITEMS,WIKELO_ASOF,WIKELO_PATCH,wikeloFind,wikeloTotals,LOANERS,LOANER_ASOF,LOANER_RSI,loanerFor,shipFilter,SHIP_SORTS}=engine;
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const T=[{id:1,name:'Area18',system:'Stanton',body:'ArcCorp'},{id:2,name:'Lorville',system:'Stanton',body:'Hurston'},{id:3,name:'Baijini Point',system:'Stanton',body:'ArcCorp'},{id:4,name:'Checkmate',system:'Pyro',body:'Pyro II'},{id:5,name:'Nowhere',system:'Stanton',body:'Unknown'}];
const DATA={terminals:T,prices:[{t:1,c:'Recycled Material Composite',sell:12000,scu_sell:40,reported_at:new Date().toISOString()},{t:2,c:'Recycled Material Composite',sell:9000},{t:99,c:'Recycled Material Composite',sell:99999},{t:2,c:'Construction Materials',sell:3000},{t:1,c:'Construction Materials',sell:0},{t:1,c:'Gold',sell:7000}]};

test('salvage: the best buyers come first and a hold is priced at them',()=>{
  const b=buyers(DATA,'Recycled Material Composite');assert.deepEqual(b.map(x=>[x.terminal.name,x.sell]),[['Area18',12000],['Lorville',9000]],'a price at an unknown terminal is ignored');assert.ok(b[0].age<1);assert.equal(b[1].age,null);
  assert.equal(buyers(DATA,'Construction Materials').length,1,'a zero price is not a buyer');assert.deepEqual(buyers(DATA,'Nothing'),[]);assert.deepEqual(buyers(null,'Gold'),[]);
  const l=salvageLoad(DATA,12,0.75);assert.deepEqual([l.rmcScu,l.cmScu,l.value],[9,3,9*12000+3*3000]);assert.equal(salvageLoad(DATA,420,1).value,420*12000);assert.equal(salvageLoad({terminals:[],prices:[]},12,1).value,0);
  assert.deepEqual(SALVAGE_SHIPS.find(s=>s[0]==='Vulture'),['Vulture',12]);
});
test('route: legs use the Freight travel sums, with a fixed estimate where no distance is known',()=>{
  const gm={'ArcCorp|Hurston':30,'ArcCorp|Pyro II':60};
  assert.deepEqual(leg(T[0],T[0],gm,200),{gm:0,quantum:0,mins:0,est:false});assert.equal(leg(T[0],T[2],gm,200).mins,4,'same orbit');
  const a=leg(T[0],T[1],gm,200);assert.equal(a.gm,30);assert.ok(Math.abs(a.quantum-(1.5*30*1000/200+20)/60)<1e-9);assert.ok(Math.abs(a.mins-a.quantum-6)<1e-9);assert.equal(a.est,false);
  const j=leg(T[0],T[3],gm,200);assert.equal(j.jump,true);assert.ok(Math.abs(j.mins-j.quantum-9)<1e-9,'three more minutes through a jump point');
  assert.deepEqual([leg(T[0],T[4],gm,200).est,leg(T[0],T[4],gm,200).mins],[true,12]);assert.equal(leg(T[1],T[3],gm,200).mins,26);assert.equal(leg(T[0],T[1],gm,0).est,true,'no drive speed: an estimate');
  assert.ok(leg(T[0],T[1],gm,400).mins<a.mins,'a faster drive is quicker');
  const t=trip([T[0],T[1],T[0],T[3]],gm,200);assert.equal(t.legs.length,3);assert.equal(t.gm,120);assert.equal(t.jumps,1);assert.equal(t.est,false);assert.ok(Math.abs(t.mins-(2*a.mins+j.mins))<1e-9);assert.equal(trip([T[0]],gm,200).legs.length,0);
});
test('bounty: pay per hour by contract and by ship, from the member\'s own log',()=>{
  const s=bountyStats([{tier:'MRT',pay:30000,mins:6,ship:'Arrow'},{tier:'HRT',pay:90000,mins:12,ship:'Guardian MX'},{tier:'MRT',pay:34000,mins:10,ship:'Arrow'},{tier:'VLRT',pay:5000,mins:0,ship:''}]);
  assert.deepEqual(s.rows.map(r=>[r.tier,r.n,Math.round(r.perHour)]),[['HRT',1,450000],['MRT',2,240000],['VLRT',1,0]]);assert.equal(s.rows[1].avg,32000);assert.equal(s.total,159000);assert.equal(s.mins,28);
  assert.deepEqual(s.ships.map(x=>x.ship),['Guardian MX','Arrow']);assert.deepEqual(bountyStats([]),{rows:[],total:0,mins:0,ships:[]});assert.ok(BOUNTY_TIERS.some(t=>t[0]==='ERT'));
});
test('wikelo: progress never counts more than a line needs',()=>{
  assert.deepEqual(progress([{need:6,have:6},{need:12,have:4},{need:3,have:9}]),{need:21,have:13,pct:62,done:2});assert.deepEqual(progress([]),{need:0,have:0,pct:0,done:0});
});
test('the five tools are wired into the site and keep what a member enters in the browser',async()=>{
  const html=await read('site/viewer/index.html'),comp=await read('site/viewer/companion.js'),sw=await read('site/viewer/sw.js'),build=await read('site/build-site.mjs'),src=await read('voyager-tools.js');
  for(const k of ['salvage','route','loadout','bounties','wikelo','ships']){assert.equal(html.split('id="'+k+'"').length,2,'the tab id is used once on the page');assert.match(html,new RegExp('id="'+k+'-root"'));assert.match(comp,new RegExp("\\['"+k+"','"));assert.match(comp,new RegExp(k+":'ops'"));}
  assert.match(html,/tools\.js\?v=/);assert.match(html,/VoyagerTools\?\.mount/);assert.match(sw,/'tools\.js','tools\.css'/);assert.match(build,/voyager-tools\.js/);
  const posts=[...src.matchAll(/action:'([a-z-]+)'/g)].map(m=>m[1]);assert.deepEqual([...new Set(posts)].sort(),['me','part-ask'],'the only things sent are a read of the member\'s own view and a parts request');
});

test('wikelo (3.9.5): every ship trade is listed with a recipe, and every item says where it comes from',async()=>{
  assert.equal(WIKELO_SHIPS.length,42);assert.equal(WIKELO_SHIPS.filter(s=>s.kind==='Ship').length,34);assert.equal(new Set(WIKELO_SHIPS.map(s=>s.ship)).size,42,'no ship twice');
  assert.match(WIKELO_ASOF,/2026$/);assert.match(WIKELO_PATCH,/^Alpha \d/);
  for(const s of WIKELO_SHIPS){assert.ok(s.recipe.length>=1&&s.recipe.length<=24,s.ship+' fits a tracker list');assert.ok(s.ship.length<=60&&s.contract);assert.equal(new Set(s.recipe.map(r=>r[0])).size,s.recipe.length,s.ship+': no item twice');
    for(const [item,n] of s.recipe){assert.ok(Number.isInteger(n)&&n>0,s.ship+' '+item);const w=WIKELO_ITEMS[item];assert.ok(w&&w.sys&&w.place&&w.how,item+' has a place');assert.ok(item.length<=60);}}
  const by=n=>Object.fromEntries(WIKELO_SHIPS.find(s=>s.ship.includes(n)).recipe);
  assert.deepEqual(by('Fortune'),{'Wikelo Favor':3,'Carinite (Pure)':1});assert.equal(by('Idris')['Polaris Bit'],50);assert.equal(by('Idris')['RCMBNT-XTL-3'],5);assert.equal(by('Apollo')['Savrilium (SCU)'],48);assert.equal(by('RAFT')['Irradiated Kopion Horn'],5);
  assert.match(WIKELO_SHIPS.find(s=>s.ship.includes('Idris')).note,/Very Best Customer/);assert.match(WIKELO_ITEMS['Wikelo Favor'].how,/50 MG Scrip, 50 Council Scrip, 50 Carinite, or 12 Irradiated Valakkar Pearl/);
  assert.equal(WIKELO_ITEMS['Irradiated Valakkar Fang (Apex)'].sys,'Pyro');assert.equal(WIKELO_ITEMS['Vanduul Metal'].sys,'Nyx');assert.equal(WIKELO_ITEMS['ASD Secure Drive'].sys,'Stanton');
  assert.equal(wikeloFind('guardian').length,3);assert.equal(wikeloFind('','ATLS').length,5);assert.equal(wikeloFind('pure carinite','Ship').every(s=>s.recipe.some(r=>r[0]==='Carinite (Pure)')),true);assert.equal(wikeloFind('zzz').length,0);
  const t=wikeloTotals(wikeloFind('guardian'));assert.deepEqual(t[0],{item:'Wikelo Favor',need:70,ships:3});
  const {LOOT_ITEMS}=await import('../site/ops.mjs');for(const n of ['DCHS-05 Comp-Board','Ace Interceptor Helmet','Large Artifact Fragment (Pristine)','Irradiated Valakkar Pearl (Grade AAA)'])assert.ok(LOOT_ITEMS.includes(n)&&WIKELO_ITEMS[n],n+' is spelled as the org\'s loot list spells it');
  const src=await read('voyager-tools.js'),html=await read('site/viewer/index.html');assert.match(src,/data-act="track"/);assert.match(src,/read the contract in the Emporium before you collect/);assert.match(html,/Every ship Wikelo builds/);
});

test('ship matrix (3.10.0): RSI\'s loaner matrix is whole and finds the right ships by name',async()=>{
  assert.equal(LOANERS.length,52,'RSI\'s table had 52 rows when read');assert.match(LOANER_ASOF,/2026$/);assert.match(LOANER_RSI,/12 November 2026/);assert.equal(new Set(LOANERS.map(r=>r.ship)).size,52);
  for(const r of LOANERS){assert.ok(r.ship&&r.loaners.length>=1&&r.loaners.length<=3,r.ship);assert.ok(r.loaners.every(l=>l&&l.length<=30));}
  const L=n=>loanerFor(n)?.loaners.join(' + ')||'';
  assert.equal(L('600i Explorer'),'Cyclone');assert.equal(L('600i Executive Edition'),'Cyclone');assert.equal(L('600i Touring'),'');assert.equal(L('890 Jump'),'85X');
  assert.equal(L('Carrack Expedition'),'C8 Pisces + Ursa Rover');assert.equal(L('Constellation Mk IV Andromeda'),'P-52 Merlin');assert.equal(L('Constellation Mk IV Phoenix Emerald'),'P-72 Archimedes + Lynx Rover');assert.equal(L('Constellation Mk IV Taurus'),'');
  assert.equal(L('Kraken'),'Polaris + Ironclad Assault + Buccaneer');assert.equal(L('Kraken Privateer'),'Polaris + Ironclad + Buccaneer');assert.equal(L('Hull D'),'Hull C + C2 Hercules');assert.equal(L('Hull C'),'');
  assert.equal(L('Idris-P'),'F7C-M Super Hornet + MPUV Passenger');assert.equal(L('Lynx'),'Mustang Alpha');assert.equal(L('G12-A'),'Lynx');assert.equal(L('MPUV Tractor'),'Mustang Alpha');assert.equal(L('MPUV Cargo'),'');
  assert.equal(L('Zeus Mk II MR'),'Zeus Mk II ES');assert.equal(L('Zeus Mk II ES'),'');assert.equal(L('Mantis'),'Guardian QI');assert.equal(L('Cyclone AA'),'Mustang Alpha');assert.equal(L('Nova Tank'),'Mustang Alpha');assert.equal(L('SRV'),'Mustang Alpha');
  for(const n of ['Cutlass Black','Polaris','Redeemer','400i','Vulture','Prospector','Starlancer MAX','A1 Spirit','Mustang Alpha'])assert.equal(L(n),'',n+' has no loaner');
  const S=(n,m,o={})=>({n,m,k:'ship',st:'ready',r:[],crew:'1',scu:0,l:10,price:0,...o}),ships=[S('Cutlass Black','Drake',{scu:46,r:['Starter','Combat'],crew:'3',price:2116800,l:37.5}),S('Kraken','Drake',{st:'concept',scu:3792,crew:'10-24',l:270,r:['Carrier']}),S('Prospector','MISC',{scu:32,r:['Mining'],price:2061000,l:24}),S('Cyclone','Tumbril',{k:'ground',scu:1,crew:'1-2',l:6})];
  assert.deepEqual(shipFilter(ships,{}).map(s=>s.n),['Cutlass Black','Kraken','Prospector','Cyclone'],'by maker, then name');assert.deepEqual(shipFilter(ships,{status:'concept'}).map(s=>s.n),['Kraken']);assert.deepEqual(shipFilter(ships,{kind:'ground'}).map(s=>s.n),['Cyclone']);
  assert.deepEqual(shipFilter(ships,{role:'Mining'}).map(s=>s.n),['Prospector']);assert.deepEqual(shipFilter(ships,{maker:'Drake',sort:'scu'}).map(s=>s.n),['Kraken','Cutlass Black']);assert.deepEqual(shipFilter(ships,{loaner:true}).map(s=>s.n).sort(),['Cyclone','Kraken']);
  assert.deepEqual(shipFilter(ships,{q:'polaris'}).map(s=>s.n),['Kraken'],'a search also finds ships by the loaner they come with');assert.deepEqual(shipFilter(ships,{sort:'crew'}).map(s=>s.n)[0],'Kraken');assert.deepEqual(shipFilter(ships,{sort:'price'}).map(s=>s.n).slice(0,2),['Prospector','Cutlass Black']);
  assert.deepEqual(Object.keys(SHIP_SORTS),['name','maker','scu','crew','len','price']);
  const html=await read('site/viewer/index.html'),src=await read('voyager-tools.js'),worker=await read('site/worker.mjs');assert.match(html,/matrixUrl:'api\/ships'/);assert.match(src,/support\.robertsspaceindustries\.com\/hc\/en-us\/articles\/360003093114-Loaner-Ship-Matrix/);assert.match(worker,/'\/api\/ships':'ship-matrix'/);
});
