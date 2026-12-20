// Voyager Freight: the UEX price feed (site/freight-feed.mjs), the Worker's refresh and /api/freight, and the planner engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {buildFreight,freightLooksRight,buildMarketplace,marketplaceLooksRight} from '../site/freight-feed.mjs';
import {freightTick,freightApi,freightMarketTick} from '../site/worker.mjs';

const NOW=Date.UTC(2026,11,9,3,0,0),sec=ms=>Math.floor(ms/1000);
const terminal=(id,name,system,orbit,live=1)=>({id,name:'Admin - '+name,nickname:name,displayname:name,type:'commodity',is_available_live:live,star_system_name:system,planet_name:orbit.split(' ')[0],orbit_name:orbit});
const price=(id_terminal,commodity_name,price_buy,price_sell,ageHours=2,extra={})=>({id_terminal,commodity_name,price_buy,price_sell,scu_buy:price_buy?500:0,scu_sell:price_sell?400:0,date_modified:sec(NOW-ageHours*3600000),...extra});
const TERMINALS=[terminal(1,'Area18 TDD','Stanton','ArcCorp'),terminal(2,'Baijini Point','Stanton','ArcCorp'),terminal(3,'Everus Harbor','Stanton','Hurston'),terminal(4,'Ruin Station','Pyro','Pyro VI'),terminal(5,'Closed Outpost','Stanton','Hurston',0)];
const PRICES=[price(1,'Quartz',1000,0),price(3,'Quartz',0,1400),price(2,'Quartz',0,1200),price(3,'Copper',2000,0),price(1,'Copper',0,2300),
  price(4,'Quartz',0,5000,2),price(1,'Stale Ore',100,0,200),price(3,'Stale Ore',0,900,200),price(5,'Quartz',0,9000),price(1,'Nothing',0,0),price(1,'<b>Odd</b>',10,0)];

test('buildFreight keeps live terminals with a price and maps UEX fields',()=>{
  const f=buildFreight(PRICES,TERMINALS,NOW);
  assert.equal(f.source,'uex');assert.equal(f.updated_at,'2026-12-09T03:00:00Z');
  assert.deepEqual(f.terminals.map(t=>t.id),[1,2,3,4]);
  assert.deepEqual(f.terminals.find(t=>t.id===4),{id:4,name:'Ruin Station',system:'Pyro',body:'Pyro VI',risk:true});
  assert.equal(f.terminals.find(t=>t.id===1).risk,false);
  assert.ok(!f.prices.some(p=>p.t===5),'a terminal that is not in the live game is dropped');
  assert.ok(!f.prices.some(p=>p.c==='Nothing'),'a row with no price is dropped');
  assert.ok(!f.prices.some(p=>/[<>]/.test(p.c)),'angle brackets never reach the page');
  assert.deepEqual(f.prices[0],{t:1,c:'Quartz',buy:1000,sell:0,scu_buy:500,scu_sell:0,reported_at:'2026-12-09T01:00:00Z'});
  assert.deepEqual(buildFreight(null,undefined,NOW).prices,[]);
});
test('freightLooksRight refuses a short or old list',()=>{
  const many=n=>({terminals:Array.from({length:40},(_,i)=>({id:i})),prices:Array.from({length:n},()=>({reported_at:new Date(NOW-3600000).toISOString()}))});
  assert.equal(freightLooksRight(many(500),NOW),true);assert.equal(freightLooksRight(many(499),NOW),false);
  const old=many(500);for(const p of old.prices.slice(0,300))p.reported_at=new Date(NOW-40*86400000).toISOString();assert.equal(freightLooksRight(old,NOW),false);
  assert.equal(freightLooksRight(null,NOW),false);
});
test('the Worker refreshes prices every six hours, keeps the last good copy and serves it',async()=>{
  const kv=new Map(),env={PUSH:{get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}};
  assert.equal((await freightApi(env)).status,404);
  const terminals=Array.from({length:60},(_,i)=>terminal(i+1,'T'+(i+1),'Stanton','Orbit '+(i%6))),prices=[];
  for(let i=0;i<600;i++)prices.push(price(i%60+1,'C'+(i%40),i%2?0:1000+i,i%2?1500+i:0));
  let calls=0;const fetcher=async url=>{calls++;return {ok:true,status:200,json:async()=>({status:'ok',data:String(url).includes('terminals')?terminals:prices})};};
  assert.deepEqual(await freightTick(env,fetcher,NOW),{refreshed:true,rows:600});assert.equal(calls,2);
  assert.deepEqual(await freightTick(env,fetcher,NOW+3600000),{skipped:'fresh'});assert.equal(calls,2);
  const res=await freightApi(env);assert.equal(res.status,200);assert.equal(res.headers.get('access-control-allow-origin'),'*');
  const body=await res.json();assert.equal(body.prices.length,600);assert.equal(body.terminals.length,60);
  const dead=async()=>({ok:false,status:500});
  assert.equal((await freightTick(env,dead,NOW+6*3600000+1)).failed,true);
  assert.equal((await (await freightApi(env)).json()).prices.length,600,'a failed refresh keeps the last good prices');
  assert.deepEqual(await freightTick(env,dead,NOW+6*3600000+60000),{skipped:'fresh'},'a failure is retried after an hour, not every tick');
  const thin=async url=>({ok:true,status:200,json:async()=>({status:'ok',data:String(url).includes('terminals')?terminals:prices.slice(0,50)})});
  assert.equal((await freightTick(env,thin,NOW+8*3600000)).failed,true);assert.equal((await (await freightApi(env)).json()).prices.length,600);
});
test('the planner ranks routes, respects safe mode and never reuses stock in a chain',async()=>{
  const ctx={globalThis:null};ctx.globalThis=ctx;vm.createContext(ctx);
  vm.runInContext(await readFile(new URL('../voyager-freight.js',import.meta.url),'utf8'),ctx);
  const {planRoutes,priceTable,runActual}=ctx.VoyagerFreight.engine,data=buildFreight(PRICES,TERMINALS,NOW);
  const base={start:1,cap:100,budget:1e6,legs:1,load:'auto',sameSystem:true,safe:true};
  const safe=planRoutes(data,base,NOW);
  assert.equal(safe[0].legs[0].c,'Quartz');assert.equal(safe[0].legs[0].to.name,'Everus Harbor');assert.equal(safe[0].profit,100*400);
  assert.ok(!safe.some(r=>r.risk),'safe mode has no lawless stop');assert.ok(!safe.some(r=>r.legs.some(l=>l.c==='Stale Ore')),'safe mode skips prices over 48 h old');
  const open=planRoutes(data,{...base,sameSystem:false,safe:false},NOW);
  assert.ok(open.some(r=>r.risk&&r.legs[0].to.name==='Ruin Station'));assert.ok(open.some(r=>r.legs[0].c==='Stale Ore'));
  assert.equal(planRoutes(data,{...base,budget:2500},NOW)[0].legs[0].q,2,'the budget caps the quantity');
  assert.equal(planRoutes(data,{...base,cap:1000},NOW)[0].legs[0].q,400,'the terminal demand caps the quantity');
  const chain=planRoutes(data,{...base,legs:2},NOW).find(r=>r.legs.length===2);
  assert.ok(chain,'a second trade is offered');assert.equal(chain.profit,chain.legs[0].profit+chain.legs[1].profit);
  for(const r of planRoutes(data,{...base,legs:2,safe:false,sameSystem:false},NOW))if(r.legs.length===2){const [a,b]=r.legs;assert.ok(!(a.c===b.c&&(a.from.id===b.from.id||a.to.id===b.to.id)));}
  assert.equal(planRoutes(data,{...base,start:999},NOW).length,0);
  const quartz=priceTable(data,NOW).find(o=>o.c==='Quartz');assert.equal(quartz.b.buy,1000);assert.equal(quartz.s.sell,5000);assert.equal(quartz.margin,4000);
  assert.equal(runActual({steps:[{k:'buy',q:10,p:100,actual:'',done:true},{k:'sell',q:10,p:150,actual:'170',done:true},{k:'sell',q:5,p:1,actual:'',done:false}]}),700);
});
test('the website and the app both carry the Freight page',async()=>{
  const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
  const viewer=await read('site/viewer/index.html');assert.match(viewer,/id="freight" data-tab="freight"/);assert.match(viewer,/freight\.js/);assert.match(viewer,/freight\.css/);
  assert.match(await read('site/viewer/companion.js'),/\['freight','Freight'/);
  const sw=await read('site/viewer/sw.js');assert.match(sw,/'freight\.js','freight\.css'/);assert.match(sw,/api\/freight/);
  assert.match(await read('site/build-site.mjs'),/voyager-freight\.js/);
  assert.match(await read('voyager-shell.js'),/Voyager_Freight\.html/);
  const page=await read('Voyager_Freight.html');assert.match(page,/voyager-freight\.js/);assert.match(page,/voyager-shell\.js/);
});

// ---------- ships, quantum drives and distances ----------
import {buildShips,buildDrives,addDistances,pairKey,shipsLookRight,buildMatrix,matrixLooksRight} from '../site/freight-feed.mjs';
import {freightShipsTick,freightDistancesTick,freightJobs} from '../site/worker.mjs';
const kvEnv=()=>{const kv=new Map();return {kv,PUSH:{get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}};};
const VEHICLES=[{id:1,name:'C2 Hercules Starlifter',scu:696,container_sizes:'1,2,4,8,16,24,32',pad_type:'L',is_spaceship:1,is_concept:0,is_addon:0,is_quantum_capable:1},
  {id:2,name:'Hull A',scu:64,container_sizes:'1,2,4,8,16',pad_type:'S',is_spaceship:1,is_concept:0,is_addon:0,is_quantum_capable:1},
  {id:3,name:'Concept Hauler',scu:900,container_sizes:'32',is_spaceship:1,is_concept:1,is_addon:0,is_quantum_capable:1},{id:4,name:'Arrow',scu:0,is_spaceship:1,is_concept:0,is_addon:0,is_quantum_capable:1},
  {id:5,name:'Mule',scu:1,container_sizes:'1',is_spaceship:0,is_concept:0,is_addon:0,is_quantum_capable:0}];
const DRIVE_ITEMS=[{id:10,name:'Erebos',size:'3'},{id:11,name:'TS-2',size:'3'},{id:12,name:'Odyssey',size:'2'},{id:13,name:'Mystery',size:'2'},{id:14,name:'Burst',size:'1'}];
const at=(id_item,attribute_name,value)=>({id_item,attribute_name,value});
const DRIVE_ATTRS=[at(10,'Quantum Speed','344.00'),at(10,'Grade','A'),at(10,'Class','Civilian'),at(11,'Quantum Speed','395000'),at(12,'Quantum Speed','201:00'),at(13,'Quantum Speed',''),at(14,'Quantum Speed','198.00')];
const DRIVE_PRICES=[{id_item:10,price_buy:340000,terminal_name:'Far Shop',star_system_name:'Stanton',orbit_name:'MicroTech'},{id_item:10,price_buy:336000,terminal_name:'Near Shop',star_system_name:'Stanton',orbit_name:'ArcCorp'},{id_item:11,price_buy:0,terminal_name:'Nowhere'}];

test('buildShips lists flyable cargo ships with their largest container and cheapest in-game price',()=>{
  const ships=buildShips(VEHICLES,[{id_vehicle:1,price_buy:19000000,terminal_name:'Dear'},{id_vehicle:1,price_buy:18900000,terminal_name:'Astro Armada'},{id_vehicle:2,price_buy:0,terminal_name:'x'}]);
  assert.deepEqual(ships,[{name:'C2 Hercules Starlifter',scu:696,box:32,pad:'L',price:18900000,at:'Astro Armada'},{name:'Hull A',scu:64,box:16,pad:'S',price:0,at:''}]);
});
test('buildDrives puts every speed in Mm/s, drops drives without one and lists the cheapest shops first',()=>{
  const d=buildDrives(DRIVE_ITEMS,DRIVE_ATTRS,DRIVE_PRICES);
  assert.deepEqual(d.map(x=>[x.name,x.size,x.speed]),[['Burst',1,198],['Odyssey',2,201],['TS-2',3,395],['Erebos',3,344]]);
  const erebos=d.find(x=>x.name==='Erebos');assert.equal(erebos.grade,'A');assert.deepEqual(erebos.shops.map(s=>s.at),['Near Shop','Far Shop']);assert.equal(erebos.shops[0].body,'ArcCorp');
  assert.deepEqual(d.find(x=>x.name==='TS-2').shops,[]);
});
test('addDistances keys each pair once, whatever the direction',()=>{
  const gm=addDistances({'A|B':1},[{orbit_origin_name:'Hurston',orbit_destination_name:'Crusader',distance:'32'},{orbit_origin_name:'Crusader',orbit_destination_name:'Hurston',distance:'32'},{orbit_origin_name:'X',orbit_destination_name:'X',distance:'5'},{orbit_origin_name:'Y',orbit_destination_name:'Z',distance:''}]);
  assert.deepEqual(gm,{'A|B':1,'Crusader|Hurston':32});assert.equal(pairKey('b','a'),'a|b');
});
test('the Worker refreshes ships and drives daily, distances one system a run, and does one job a tick',async()=>{
  const env=kvEnv(),many=(n,f)=>Array.from({length:n},(_,i)=>f(i));
  const vehicles=many(50,i=>({...VEHICLES[0],id:i+1,name:'Ship '+String(i).padStart(2,'0')})),items=many(20,i=>({id:i+1,name:'Drive '+i,size:String(i%3+1)})),attrs=items.map(it=>at(it.id,'Quantum Speed',String(150+it.id)));
  const seen=[],fetcher=async url=>{const u=String(url);seen.push(u.split('/2.0/')[1]);
    const data=u.includes('orbits_distances')?[{orbit_origin_name:'Hurston',orbit_destination_name:'Sys'+u.split('=')[1],distance:'10'}]:u.includes('vehicles_purchases')?[]:u.endsWith('/vehicles')?vehicles:u.includes('items_attributes')?attrs:u.includes('items_prices')?[]:u.includes('items?')?items:null;
    return data?{ok:true,status:200,json:async()=>({status:'ok',data})}:{ok:false,status:500};};
  assert.deepEqual(await freightShipsTick(env,fetcher,NOW),{refreshed:true,ships:50,drives:20});assert.equal(seen.length,5);
  assert.deepEqual(await freightShipsTick(env,fetcher,NOW+3600000),{skipped:'fresh'});
  const ships=await (await freightApi(env,'freight-ships')).json();assert.equal(shipsLookRight(ships),true);assert.equal(ships.drives[0].speed>0,true);
  assert.equal((await freightApi(env,'freight-distances')).status,404);
  for(const system of [68,64,55])assert.equal((await freightDistancesTick(env,fetcher,NOW)).system,system);
  assert.deepEqual(await freightDistancesTick(env,fetcher,NOW+3600000),{skipped:'fresh'});
  assert.deepEqual(Object.keys((await (await freightApi(env,'freight-distances')).json()).gm).sort(),['Hurston|Sys55','Hurston|Sys64','Hurston|Sys68']);
  assert.equal((await freightDistancesTick(env,fetcher,NOW+24*3600000+1)).system,68,'a day later the first system is read again');
  // Prices are due first, and a run does one job: the failing price fetch is the only thing this run tries.
  const before=seen.length;assert.equal((await freightJobs(env,fetcher,NOW+48*3600000)).failed,true);assert.equal(seen.length-before,2);
});
test('travel times use the drive and the distance; the advisor and ship comparison rank by profit per hour',async()=>{
  const ctx={globalThis:null};ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(await readFile(new URL('../voyager-freight.js',import.meta.url),'utf8'),ctx);
  const e=ctx.VoyagerFreight.engine,data=buildFreight(PRICES,TERMINALS,NOW),gm={'ArcCorp|Hurston':40};
  const [area18,baijini,everus]=[1,2,3].map(id=>data.terminals.find(t=>t.id===id));
  const slow=e.navigator(gm,100),fast=e.navigator(gm,400);
  assert.equal(slow(area18,area18),0);assert.equal(slow(area18,baijini),4,'same orbit is a short hop');
  assert.equal(Math.round(slow(area18,everus)*100)/100,Math.round(((1.5*40*1000/100+20)/60+6)*100)/100);assert.ok(fast(area18,everus)<slow(area18,everus));
  assert.equal(e.navigator(null,200)(area18,everus),12,'no distances: the fixed estimate');assert.equal(e.navigator({},200)(area18,everus),12,'an unknown pair: the fixed estimate');
  assert.equal(e.loadMinutes(64,'tractor',32),2.8);assert.equal(e.loadMinutes(64,'tractor',1)>e.loadMinutes(64,'tractor',32),true);
  assert.equal(e.driveSizeFor('C2 Hercules Starlifter'),3);assert.equal(e.driveSizeFor('Caterpillar'),2);assert.equal(e.driveSizeFor('Hull A'),1);assert.equal(e.driveSizeFor('Unknown Ship'),0);
  const drives=buildDrives(DRIVE_ITEMS,DRIVE_ATTRS,DRIVE_PRICES);assert.equal(e.assumedSpeed(drives,3),395);assert.equal(e.assumedSpeed(drives,4),0);
  const opt={start:1,cap:100,budget:1e6,legs:1,load:'auto',sameSystem:true,safe:true,box:32,speed:200};
  const c=e.compareDrives(data,opt,drives,3,gm,NOW);
  assert.deepEqual(c.rows.map(r=>r.drive.name),['TS-2','Erebos']);assert.ok(c.rows[0].pph>c.rows[1].pph&&c.rows[1].pph>c.base.pph);
  assert.equal(c.rows[0].payback,null,'no shop price, no payback');assert.equal(Math.round(c.rows[1].payback*1000),Math.round(336000/(c.rows[1].pph-c.base.pph)*1000));
  const ships=e.compareShips(data,opt,buildShips(VEHICLES,[{id_vehicle:1,price_buy:18900000,terminal_name:'Astro Armada'}]),drives,gm,0,NOW);
  assert.deepEqual(ships.map(r=>r.ship.name),['C2 Hercules Starlifter','Hull A']);assert.ok(ships[0].pph>ships[1].pph);assert.ok(ships[0].payback>0);assert.equal(ships[1].payback,null);
});

// ---------- plan links, the crew brief and the OBS panel ----------
test('a plan link carries the planner settings and nothing else; odd codes are refused',async()=>{
  const ctx={globalThis:null,btoa,atob};ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(await readFile(new URL('../voyager-freight.js',import.meta.url),'utf8'),ctx);
  const e=ctx.VoyagerFreight.engine,form={ship:'C2 Hercules Starlifter',cap:696,start:'12',budget:500000,legs:'2',load:'tractor',sameSystem:true,safe:false,dsize:3,drive:'Erebos',extra:'<script>'};
  const code=e.encodeShare(form);assert.match(code,/^[A-Za-z0-9_-]+$/);
  const back=e.decodeShare(code);assert.equal(JSON.stringify(back),JSON.stringify({ship:'C2 Hercules Starlifter',cap:696,start:'12',budget:500000,legs:'2',load:'tractor',sameSystem:true,safe:false,dsize:3,drive:'Erebos',fitted:true}));
  for(const bad of ['','abc','!!!!!!!!!!','x'.repeat(700),ctx.btoa('{"a":1}'),ctx.btoa('[1,2,3]')])assert.equal(e.decodeShare(bad),null);
  const odd=e.decodeShare(e.encodeShare({...form,ship:'<img src=x>',load:'teleport',legs:'9',dsize:7,cap:-5,budget:1e99}));
  assert.equal(odd.ship,'img src=x');assert.equal(odd.load,'auto');assert.equal(odd.legs,'2');assert.equal(odd.dsize,2);assert.equal(odd.cap,1);assert.equal(odd.budget,1e12);
  assert.equal(e.encodeShare({ship:'',cap:1,start:1,budget:1}),'');
  const run={ship:'C2 Hercules Starlifter',planned:400000,mins:39.4,steps:[{k:'buy',c:'Quartz',q:168,p:2964,at:'Shubin SM0-13'},{k:'sell',c:'Quartz',q:168,p:4400,at:'New Babbage'}]};
  assert.equal(e.crewBrief(run,4,'https://example.test/?haul=x#freight'),'Voyager Freight run · C2 Hercules Starlifter\n1. BUY 168 SCU Quartz at Shubin SM0-13 (2,964/SCU)\n2. SELL 168 SCU Quartz at New Babbage (4,400/SCU)\nPlanned profit 400,000 aUEC · about 39 min · 4 crew: 100,000 each\nPlan: https://example.test/?haul=x#freight');
  assert.ok(!e.crewBrief(run,1,'').includes('crew'));
  const opt=e.optionsFor(back,{ships:[{name:'C2 Hercules Starlifter',box:32}],drives:[{name:'Erebos',size:3,speed:344}]},{'A|B':10});assert.equal(opt.box,32);assert.equal(opt.speed,344);assert.equal(typeof opt.travel,'function');
});
test('the Freight panel and the plan link are wired into both pages',async()=>{
  const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
  const panel=await read('Voyager_Freight_Panel.html');assert.match(panel,/voyager-freight\.js/);assert.match(panel,/decodeShare/);assert.ok(!/innerHTML/.test(panel),'the panel writes text, never markup');
  const page=await read('Voyager_Freight.html');assert.match(page,/Voyager_Freight_Panel\.html/);assert.match(page,/shareBase/);
  assert.match(await read('site/viewer/index.html'),/decodeShare\(haul\)/);
});

// ---------- cost and profit per run, filters and sort, the player market ----------
const engine=async()=>{const ctx={globalThis:null,btoa,atob};ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(await readFile(new URL('../voyager-freight.js',import.meta.url),'utf8'),ctx);return ctx.VoyagerFreight.engine;};
test('every route carries its total cost, revenue, profit, capital and return, and they add up',async()=>{
  const e=await engine(),data=buildFreight(PRICES,TERMINALS,NOW),opt={start:1,cap:100,budget:1e6,legs:2,load:'auto',sameSystem:true,safe:true};
  const routes=e.planRoutes(data,opt,NOW);assert.ok(routes.length>0);
  for(const r of routes){
    const spend=r.legs.reduce((a,l)=>a+l.q*l.buy,0),revenue=r.legs.reduce((a,l)=>a+l.q*l.sell,0);
    assert.equal(r.spend,spend);assert.equal(r.revenue,revenue);assert.equal(r.profit,revenue-spend);assert.equal(r.scu,r.legs.reduce((a,l)=>a+l.q,0));
    assert.ok(r.capital<=spend&&r.capital>=r.legs[0].q*r.legs[0].buy,'capital is what the wallet must hold, never more than the total cost');assert.ok(r.capital<=opt.budget);
    assert.equal(Math.round(r.roi*1e6),Math.round(r.profit/r.capital*1e6));
  }
  const two=routes.find(r=>r.legs.length===2);assert.ok(two,'a two-trade chain exists in the fixture');
  const [a,b]=two.legs;assert.equal(two.capital,Math.max(a.q*a.buy,a.q*a.buy+b.q*b.buy-a.q*a.sell),'the first sale pays towards the second buy');
  assert.equal(JSON.stringify(e.money([{q:10,buy:100,sell:150}])),JSON.stringify({spend:1000,revenue:1500,capital:1000,scu:10,roi:0.5}));
});
test('routes can be sorted and filtered',async()=>{
  const e=await engine(),data=buildFreight(PRICES,TERMINALS,NOW),opt={start:1,cap:100,budget:1e6,legs:2,load:'auto',sameSystem:true,safe:true};
  const sorted=(k,f)=>{const v=e.planRoutes(data,{...opt,sort:k},NOW).map(f);assert.ok(v.length>1,k);for(let i=1;i<v.length;i++)assert.ok(v[i-1]>=v[i],k+' is in order');};
  sorted('profit',r=>r.profit);sorted('roi',r=>r.roi);sorted('time',r=>-r.mins);sorted('cost',r=>-r.capital);sorted('fresh',r=>-r.age);
  assert.deepEqual(Object.keys(e.SORTS),['rate','profit','roi','time','near','cost','fresh']);
  assert.equal(JSON.stringify(e.planRoutes(data,{...opt,sort:'nonsense'},NOW)),JSON.stringify(e.planRoutes(data,opt,NOW)),'an unknown sort falls back to profit per hour');
  const copper=e.planRoutes(data,{...opt,commodity:'Copper'},NOW);assert.ok(copper.length>0);assert.ok(copper.every(r=>r.legs[0].c==='Copper'));
  assert.equal(e.planRoutes(data,{...opt,commodity:'No Such Thing'},NOW).length,0);
  const all=e.planRoutes(data,opt,NOW),top=Math.max(...all.map(r=>r.profit)),quick=Math.min(...all.map(r=>r.mins));
  assert.ok(e.planRoutes(data,{...opt,minProfit:top},NOW).every(r=>r.profit>=top));assert.equal(e.planRoutes(data,{...opt,minProfit:top+1},NOW).length,0);
  assert.ok(e.planRoutes(data,{...opt,maxMins:quick},NOW).every(r=>r.mins<=quick));
  const withStale=buildFreight(PRICES,TERMINALS,NOW);assert.ok(e.planRoutes(withStale,{...opt,maxAge:1},NOW).length===0,'nothing in the fixture is under an hour old');
  assert.ok(e.planRoutes(withStale,{...opt,maxAge:12},NOW).every(r=>r.age<=12));
  assert.deepEqual([...e.tradable(data,NOW)],['Copper','Quartz','Stale Ore']);
});
test('the price table sorts and narrows to one system',async()=>{
  const e=await engine(),data=buildFreight(PRICES,TERMINALS,NOW);
  const byName=e.priceTable(data,NOW,{sort:'name'}).map(o=>o.c);assert.equal(byName.join('|'),[...byName].sort((a,b)=>a.localeCompare(b)).join('|'));assert.ok(byName.length>=3);
  const m=e.priceTable(data,NOW,{sort:'margin'}).map(o=>o.margin).filter(v=>v!==null);for(let i=1;i<m.length;i++)assert.ok(m[i-1]>=m[i]);
  const stanton=e.priceTable(data,NOW,{system:'Stanton'}).find(o=>o.c==='Quartz');assert.equal(stanton.s.sell,1400,'the Pyro price is left out');
  assert.equal(e.priceTable(data,NOW).find(o=>o.c==='Quartz').s.sell,5000);
});
const listing=(id,operation,title,price,extra={})=>({id,operation,title,price,slug:'item-'+id,currency:'UEC',unit:'unit',location:'Area18',id_star_system:68,id_category:22,in_stock:3,user_username:'pilot'+id,date_added:sec(NOW-id*3600000),date_expiration:sec(NOW+86400000),is_sold_out:0,total_views:id*10,description:'call me <script>',user_avatar:'https://example.test/a.png',...extra});
const LISTINGS=[listing(1,'sell','Erebos quantum drive',336000),listing(2,'buy','WTB Quantainium',0,{id_star_system:64,id_category:99}),listing(3,'sell','Sold drive',5,{is_sold_out:1}),listing(4,'sell','Old drive',5,{date_expiration:sec(NOW-1000)}),
  listing(5,'sell','Bad link',5,{slug:'../../evil?x=1'}),listing(6,'auction','Odd kind',5),listing(7,'rent','<b>Caterpillar</b> for hire',90000.4,{id_star_system:0}),listing(8,'sell','',5)];
test('buildMarketplace keeps open listings and only the fields the page shows',()=>{
  const m=buildMarketplace(LISTINGS,[{id:22,name:'Quantum Drives'}],NOW);
  assert.deepEqual(m.listings.map(l=>l.id),[1,2,7],'sold out, expired, odd kinds, bad links and untitled listings are dropped; newest first');
  assert.deepEqual(m.listings[0],{id:1,op:'sell',title:'Erebos quantum drive',price:336000,cur:'UEC',unit:'unit',loc:'Area18',sys:'Stanton',cat:'Quantum Drives',stock:3,user:'pilot1',added:NOW-3600000,views:10,src:'',slug:'item-1'});
  assert.equal(m.listings[1].sys,'Pyro');assert.equal(m.listings[1].cat,'');assert.equal(m.listings[1].price,0);
  assert.equal(m.listings[2].price,90000);assert.equal(m.listings[2].sys,'');assert.ok(!/[<>]/.test(JSON.stringify(m)),'angle brackets never reach the page');
  assert.ok(!JSON.stringify(m).includes('call me')&&!JSON.stringify(m).includes('avatar'),'descriptions and pictures are not copied');
  assert.equal(marketplaceLooksRight(m),false);assert.equal(marketplaceLooksRight({listings:Array.from({length:20},()=>({}))}),true);assert.deepEqual(buildMarketplace(null,null,NOW).listings,[]);
});
test('player listings filter by kind, words, category, system and price, and sort',async()=>{
  const e=await engine(),L=buildMarketplace([...LISTINGS,listing(9,'sell','Cheap drive',1000),listing(10,'sell','Dear drive',900000,{total_views:1})],[{id:22,name:'Quantum Drives'}],NOW).listings;
  const ids=o=>e.marketRows(L,o).map(l=>l.id);
  assert.deepEqual(ids({}),[1,2,7,9,10]);assert.deepEqual(ids({op:'buy'}),[2]);assert.deepEqual(ids({q:'DRIVE'}),[1,9,10]);assert.deepEqual(ids({q:'pilot7'}),[7],'the search also reads the player and the place');
  assert.deepEqual(ids({sys:'Pyro'}),[2]);assert.deepEqual(ids({cat:'Quantum Drives',op:'sell',max:'400000'}),[1,9]);
  assert.deepEqual(ids({op:'sell',sort:'low'}),[9,1,10]);assert.deepEqual(ids({op:'sell',sort:'high'}),[10,1,9]);assert.equal(ids({sort:'views'})[0],9);
  assert.equal(ids({sort:'low'}).at(-1),2,'a listing without a price goes last');
});
test('the Worker reads the player market every two hours and serves it',async()=>{
  const kv=new Map(),env={PUSH:{get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}};
  const many=Array.from({length:30},(_,i)=>listing(i+1,'sell','Thing '+i,100+i));let calls=0,fail=false;
  const fetcher=async url=>{calls++;if(fail)return {ok:false,status:503,json:async()=>({})};return {ok:true,status:200,json:async()=>({status:'ok',data:String(url).includes('categories')?[{id:22,name:'Quantum Drives'}]:many})};};
  const r=await freightMarketTick(env,fetcher,NOW);assert.equal(r.refreshed,true);assert.equal(calls,2);
  const saved=JSON.parse(kv.get('freight-market'));assert.equal(saved.listings.length,30);
  assert.deepEqual(await freightMarketTick(env,fetcher,NOW+3600000),{skipped:'fresh'});
  fail=true;const bad=await freightMarketTick(env,fetcher,NOW+3*3600000);assert.equal(bad.failed,true);assert.equal(JSON.parse(kv.get('freight-market')).listings.length,30,'the last good copy is kept');
  const worker=await readFile(new URL('../site/worker.mjs',import.meta.url),'utf8');assert.match(worker,/\/api\/freight\/market/);
});
test('the page shows cost and profit per run, the filters and the player market',async()=>{
  const js=await readFile(new URL('../voyager-freight.js',import.meta.url),'utf8');
  for(const id of ['sort','fCommodity','fAge','fProfit','fMins','pSystem','pSort','mOp','mQ','mCat','mSys','mMax','mSort'])assert.ok(js.includes('data-id="'+id+'"'),id);
  assert.match(js,/data-view="market"/);assert.match(js,/Total cost/);assert.match(js,/uexcorp\.space\/marketplace\/item\/info\//);assert.match(js,/rel="noopener noreferrer"/);
  const sw=await readFile(new URL('../site/viewer/sw.js',import.meta.url),'utf8'),index=await readFile(new URL('../site/viewer/index.html',import.meta.url),'utf8');
  assert.match(sw,/voyager-companion-v79/);assert.match(index,/freight\.js\?v=3\.9\.7/);assert.match(index,/freight\.css\?v=3\.9\.7/);
});

// ---------- visuals and the Voyager Operations tab ----------
test('the system map places bodies by their distances and pulls gateways in to the edge',async()=>{
  const e=await engine(),gm={},set=(a,b,d)=>{gm[e.pairKey(a,b)]=d;};
  // four bodies on a 30-40-50 layout, and a far gateway
  const P={A:[0,0],B:[30,0],C:[0,40],D:[30,40],'Far Gateway (X system)':[400,20]},names=Object.keys(P);
  for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++)set(names[i],names[j],Math.hypot(P[names[i]][0]-P[names[j]][0],P[names[i]][1]-P[names[j]][1]));
  const pos=e.systemMap(gm,names),d=(a,b)=>Math.hypot(pos[a][0]-pos[b][0],pos[a][1]-pos[b][1]);
  assert.ok(Math.abs(d('A','B')/d('A','C')-30/40)<0.08,'ratios between the inner bodies hold');assert.ok(Math.abs(d('A','D')/d('A','C')-50/40)<0.08);
  for(const n of names)assert.ok(Math.hypot(...pos[n])<=1.13,n+' is on the map');
  assert.ok(Math.hypot(...pos['Far Gateway (X system)'])>1.05,'the gateway sits at the edge');
  assert.equal(JSON.stringify(e.systemMap(gm,names)),JSON.stringify(pos),'the same input gives the same map');
  assert.equal(e.systemMap(null,names),null);assert.equal(e.systemMap(gm,['A','B']),null);assert.equal(e.systemMap({},names),null);
});
test('the map, the wagon wheel and the money chart draw a route without letting markup through',async()=>{
  const e=await engine(),data=buildFreight([...PRICES,price(1,'<i>x</i>"',10,0),price(3,'<i>x</i>"',0,900)],TERMINALS,NOW),start=data.terminals.find(t=>t.id===1);
  const routes=e.planRoutes(data,{start:1,cap:100,budget:1e6,legs:2,load:'auto',sameSystem:true,safe:true},NOW,30);assert.ok(routes.length>1);
  const pos={ArcCorp:[-0.5,0.2],Hurston:[0.6,-0.4]};
  const m=e.mapSvg(pos,start,routes[0]);assert.match(m.svg,/^<svg viewBox="0 0 520 350" role="img"/);assert.match(m.svg,/<path d="M/);assert.equal(m.missing.length,0);
  assert.equal(e.mapSvg(null,start,routes[0]).svg,'');assert.deepEqual([...e.mapSvg({ArcCorp:[0,0]},start,routes[0]).missing],['Hurston']);
  const w=e.wheelSvg(pos,start,routes,0);assert.equal((w.match(/data-pick="/g)||[]).length,Math.min(12,routes.length));assert.match(w,/aria-label="Wagon wheel of/);
  assert.match(e.wheelSvg(null,start,routes,0),/Local/,'with no map every spoke is a local one');assert.equal(e.wheelSvg(pos,start,[],0),'');
  const c=e.moneySvg(routes[0]);assert.match(c,/role="img" aria-label="Wallet through the run: minus /);assert.equal((c.match(/<rect /g)||[]).length,routes[0].legs.length*2);
  for(const r of routes)for(const svg of [e.mapSvg(pos,start,r).svg,e.moneySvg(r),e.wheelSvg(pos,start,routes,0)])assert.ok(!/<i>|<script/i.test(svg),'commodity names are escaped');
});
test('containers are the fewest standard boxes the ship can carry',async()=>{
  const e=await engine(),j=v=>JSON.stringify(v);
  assert.equal(j(e.containers(696,32)),'[[32,21],[24,1]]');assert.equal(j(e.containers(168,32)),'[[32,5],[8,1]]');assert.equal(j(e.containers(46,8)),'[[8,5],[4,1],[2,1]]');
  assert.equal(j(e.containers(7,32)),'[[4,1],[2,1],[1,1]]');assert.equal(j(e.containers(0,32)),'[]');assert.equal(j(e.containers(5,1)),'[[1,5]]');
  for(const [q,box] of [[696,32],[123,16],[77,2],[1,32]])assert.equal(e.containers(q,box).reduce((a,[s,n])=>a+s*n,0),q,'every SCU is in a box');
  const lp=e.loadPlan(79,32,100);assert.equal(lp.moves,6);assert.equal(j(lp.skip),j({moves:3,scu:7,cost:700}),'2 × 32 + 8, then 4 + 2 + 1: the three small boxes can be left');
  assert.equal(e.loadPlan(696,32,410).skip,null);assert.equal(e.loadPlan(7,32,10).skip,null,'a load that is only small boxes has nothing to skip');
});
test('Voyager Operations is a tab in the bar and Freight sits under it',async()=>{
  const js=await readFile(new URL('../site/viewer/companion.js',import.meta.url),'utf8'),index=await readFile(new URL('../site/viewer/index.html',import.meta.url),'utf8');
  assert.match(js,/\['ops','Voyager Operations',/);assert.match(js,/BAR=\['home','live','crew','community','ops','more'\]/);assert.match(js,/freight:'ops'/);assert.ok(!/freight:'more'/.test(js));
  assert.match(js,/go\(PARENT\[tab\]\|\|'more'\)/,'the back button returns to the page\'s own parent');
  assert.match(index,/<section id="ops" data-tab="ops"/);assert.match(index,/id="ops-list"/);
  const page=await readFile(new URL('../voyager-freight.js',import.meta.url),'utf8');for(const id of ['board','wheel','map','mapStops','tele'])assert.ok(page.includes('data-id="'+id+'"'),id);
});

// ---------- Voyager Mining ----------
import {reduceWikiPage,finishOres,oresLookRight,oreName,placeGroup,buildMarket,buildGear} from '../site/mining-feed.mjs';
import {miningOresTick,miningMarketTick,miningGearTick} from '../site/worker.mjs';
const wikiLoc=(name,system,type,parent,group,count=6)=>({name,display_name:name,system:system+' System',type,parent_name:parent,entries:[{group_name:group,resource_kind:'mineable',quality_min:245,quality_max:1000,entry_count:count}]});
const wikiOre=(name,refined,extra,locations)=>({name,kind:'mineable',tier:'rare',instability:0,resistance:0,signature:4000,refined_version:refined?{name:refined}:null,locations,...extra});
const WIKI_PAGE_1={meta:{last_page:2},data:[
  wikiOre('Quantainium (Raw)','Quantainium',{tier:'legendary',instability:1000,resistance:0.95,signature:null},[wikiLoc('Aberdeen','Stanton','Moon','Hurston','SpaceShip_Mineables'),wikiLoc('Mining Base #4PI-3YY','Stanton','Asteroid','Stanton','SpaceShip_Mineables',12),wikiLoc('Mining Base #7LI-0OA','Stanton','Asteroid','Stanton','SpaceShip_Mineables',8)]),
  wikiOre('Copper (Ore)','Copper',{tier:'common',instability:50,resistance:-0.7},[wikiLoc('Aberdeen','Stanton','Moon','Hurston','SpaceShip_Mineables',3),wikiLoc('RMB-KELT','Pyro','Asteroid','Pyro','SpaceShip_Mineables',3)]),
  {name:'Ace Interceptor Helmet',kind:'item',locations:[]},{name:'Degnous Root',kind:'harvestable',locations:[{name:'Aberdeen',system:'Stanton System',type:'Moon',entries:[{group_name:'Plants',resource_kind:'harvestable',entry_count:2}]}]}]};
const WIKI_PAGE_2={meta:{last_page:2},data:[
  wikiOre('Hadanite',null,{tier:null,instability:200},[{...wikiLoc('Aberdeen','Stanton','Moon','Hurston','FPS_Mineables',1),entries:[{group_name:'FPS_Mineables',resource_kind:'mineable',quality_min:201,quality_max:1000,entry_count:1}]}]),
  wikiOre('Beradom',null,{tier:null},[wikiLoc('Daymar','Stanton','Moon','Crusader','GroundVehicle_Mineables',1)]),
  wikiOre('Raw Ouratite','Ouratite',{tier:'epic',instability:600,resistance:0.6},[wikiLoc('Yela Belt','Stanton','Asteroid_ValidQT','Crusader','SpaceShip_Mineables')])]};

test('ore names, the Wiki page reducer and the grouped ore file',()=>{
  for(const [raw,name] of [['Quantainium (Raw)','Quantainium'],['Gold (Ore)','Gold'],['Raw Ouratite','Ouratite'],['Hephaestanite (R)','Hephaestanite'],['Hadanite','Hadanite']])assert.equal(oreName(raw),name);
  assert.equal(placeGroup('Mining Base #4PI-3YY'),'Mining Base sites');assert.equal(placeGroup('RMB-KELT'),'RMB sites');assert.equal(placeGroup('Aberdeen'),'Aberdeen');
  const p1=reduceWikiPage(WIKI_PAGE_1);assert.equal(p1.last,2);assert.deepEqual(p1.ores.map(o=>o.name),['Quantainium','Copper'],'only mineables with somewhere to find them');
  assert.deepEqual(p1.ores[0].locs[0],['Aberdeen','Stanton','Moon','Hurston','ship',245,1000,6]);
  const done=finishOres([...p1.ores,...reduceWikiPage(WIKI_PAGE_2).ores],NOW);
  assert.deepEqual(done.ores.map(o=>o.name),['Beradom','Copper','Hadanite','Ouratite','Quantainium']);
  const place=n=>done.places.findIndex(p=>p.n===n),q=done.ores.find(o=>o.name==='Quantainium');
  assert.deepEqual(done.places[place('Mining Base sites')],{n:'Mining Base sites',s:'Stanton',t:'Asteroid',p:'Stanton',sites:2});
  assert.deepEqual(q.ship,[[place('Aberdeen'),245,1000,6,1],[place('Mining Base sites'),245,1000,12,2]],'two sites fold into one place: most entries, sites counted');
  assert.equal(q.signature,0);assert.equal(q.resistance,0.95);
  assert.deepEqual(done.ores.find(o=>o.name==='Hadanite').fps,[[place('Aberdeen'),201,1000,1,1]]);assert.equal(done.ores.find(o=>o.name==='Beradom').roc.length,1);
  assert.equal(done.places[place('Yela Belt')].t,'Asteroid');assert.equal(done.places[place('RMB sites')].s,'Pyro');
  assert.equal(oresLookRight(done),false,'five ores is not a full list');assert.deepEqual(reduceWikiPage(null),{last:1,ores:[]});
});
test('the market file prices ores by name and lists refinery bonuses',()=>{
  const m=buildMarket([{name:'Quantainium',price_sell:146806,is_available_live:1},{name:'Quantainium (Raw)',price_sell:0,is_raw:1,is_available_live:1},{name:'Hadanite',price_sell:535467,is_raw:1,is_available_live:1},{name:'Jaclium (Ore)',price_sell:900,is_available_live:1},{name:'Old Ore',price_sell:5,is_available_live:0}],
    [{commodity_name:'Quantainium (Raw)',price_sell:55000,terminal_name:'MIC-L5'},{commodity_name:'Quantainium (Raw)',price_sell:51000,terminal_name:'ARC-L1'}],
    [{commodity_name:'Quantainium (Raw)',value:3,space_station_name:'ARC-L1 Wide Forest Station',star_system_name:'Stanton',orbit_name:'ArcCorp Lagrange Point 1'},{commodity_name:'Gold (Ore)',value:-4,space_station_name:'ARC-L1 Wide Forest Station',star_system_name:'Stanton'},{commodity_name:'Quantainium (Raw)',value:5,city_name:'Levski',star_system_name:'Nyx',orbit_name:'Delamar'}],
    [{name:'Dinyx Solventation',rating_yield:3,rating_cost:1,rating_speed:1}],NOW);
  assert.deepEqual(m.ores.Quantainium,{refined:146806,raw:{price:55000,at:'MIC-L5'}});assert.deepEqual(m.ores.Hadanite,{refined:535467,raw:null});assert.deepEqual(m.ores.Jaclium,{refined:0,raw:{price:900,at:''}});assert.equal(m.ores['Old Ore'],undefined);
  assert.deepEqual(m.refineries.map(r=>[r.name,r.system,r.bonus]),[['ARC-L1 Wide Forest Station','Stanton',{Quantainium:3,Gold:-4}],['Levski','Nyx',{Quantainium:5}]]);assert.deepEqual(m.methods,[{name:'Dinyx Solventation',yield:3,cost:1,speed:1}]);
});
const A=(id_item,attribute_name,value)=>({id_item,attribute_name,value});
const GEAR_RAW={lasers:{items:[{id:1,name:'Helix I Mining Laser',size:'1'},{id:2,name:'Hofstede-S1 Mining Laser',size:'1'},{id:3,name:'Pitman Mining Laser',size:'1'},{id:4,name:'Helix II Mining Laser',size:'2'},{id:5,name:'No Power Laser',size:'1'}],
    attrs:[A(1,'Mining Laser Power','780-3900'),A(1,'Resistance','-30'),A(1,'Optimal Charge Window Size','-40'),A(1,'Inert Material Level','-30'),A(1,'Module Slots','2'),A(2,'Mining Laser Power','105-2100'),A(2,'Resistance','-30'),A(2,'Laser Instability','+10'),A(2,'Optimal Charge Window Size','+60'),A(2,'Optimal Charge Window Rate','+20'),A(2,'Module Slots','1'),
      A(3,'Mining Laser Power','780-3900'),A(3,'Resistance','+25'),A(3,'Instability','+35'),A(3,'Module Slots','2'),A(4,'Mining Laser Power','1479-4930'),A(4,'Resistance','-30'),A(4,'Module Slots','3'),A(5,'Mining Laser Power','')],
    prices:[{id_item:1,price_buy:55100,terminal_name:'Far',star_system_name:'Stanton',orbit_name:'Hurston'},{id_item:1,price_buy:54000,terminal_name:'Near',star_system_name:'Stanton',orbit_name:'ArcCorp'}]},
  modules:{items:[{id:10,name:'Focus Module'},{id:11,name:'Surge Module'},{id:12,name:'Rieger Module'}],attrs:[A(10,'Item Type','Passive'),A(10,'Optimal Charge Window Size','+30'),A(10,'Mining Laser Power','85'),A(11,'Item Type','Active'),A(11,'Mining Laser Power','150'),A(11,'Resistance','-15'),A(11,'Uses','7'),A(12,'Item Type','Passive'),A(12,'Mining Laser Power','115'),A(12,'Optimal Charge Window Size','-10')],prices:[{id_item:10,price_buy:6000,terminal_name:'Shop'}]},
  gadgets:{items:[{id:20,name:'Sabir'},{id:21,name:'BoreMax'}],attrs:[A(20,'Resistance','-50'),A(20,'Optimal Charge Window Size','+50'),A(21,'Laser Instability','-70'),A(21,'Resistance','+10'),A(21,'Cluster Modifier','+30')],prices:[]}};
test('mining gear: modifiers become numbers, power a range, module power a change',()=>{
  const g=buildGear(GEAR_RAW);
  assert.deepEqual(g.lasers.map(l=>l.name),['Helix I','Helix II','Hofstede-S1','Pitman'],'a laser with no power is left out');
  const helix=g.lasers[0];assert.deepEqual(helix.power,[780,3900]);assert.equal(helix.res,-30);assert.equal(helix.win,-40);assert.equal(helix.inst,null);assert.equal(helix.slots,2);assert.deepEqual(helix.shops.map(s=>s.at),['Near','Far']);
  assert.equal(g.lasers[3].inst,35,'"Instability" is read when "Laser Instability" is not given');
  assert.deepEqual(g.modules.map(m=>[m.name,m.active,m.power,m.win]),[['Focus',false,-15,30],['Rieger',false,15,-10],['Surge',true,50,null]]);assert.equal(g.modules[2].uses,7);
  assert.deepEqual(g.gadgets.map(x=>[x.name,x.res,x.inst,x.cluster]),[['BoreMax',10,-70,30],['Sabir',-50,null,null]]);
});
test('the Worker builds the ore file a page a run and the market and gear files in one run each',async()=>{
  const env=kvEnv(),seen=[];
  const pad=p=>({...p,data:[...p.data,...Array.from({length:10},(_,i)=>wikiOre('Filler '+p.meta.last_page+i+(p===WIKI_PAGE_2?'b':'a'),null,{},Array.from({length:12},(_,k)=>wikiLoc('Place '+(p===WIKI_PAGE_2?'b':'a')+i+'-'+k,'Stanton','Moon','Hurston','SpaceShip_Mineables'))))]});
  const fetcher=async url=>{const u=String(url);seen.push(u);const page=Number(decodeURIComponent(u).split('page[number]=')[1]);return page?{ok:true,status:200,json:async()=>pad(page===1?WIKI_PAGE_1:WIKI_PAGE_2)}:{ok:false,status:500};};
  assert.deepEqual(await miningOresTick(env,fetcher,NOW),{page:1,of:2});assert.equal((await freightApi(env,'mining-ores')).status,404,'nothing is published until the last page is in');
  const r=await miningOresTick(env,fetcher,NOW+600000);assert.equal(r.refreshed,'mining-ores');assert.equal(r.ores,25);
  const file=await (await freightApi(env,'mining-ores')).json();assert.ok(file.ores.some(o=>o.name==='Quantainium'));assert.equal(oresLookRight(file),true);
  assert.deepEqual(await miningOresTick(env,fetcher,NOW+3600000),{skipped:'fresh'});assert.equal(seen.length,2);
  assert.deepEqual(await miningOresTick(env,fetcher,NOW+25*3600000),{page:1,of:2},'a day later it starts again from page 1');
  const dead=async()=>({ok:false,status:503});assert.equal((await miningOresTick(env,dead,NOW+25*3600000+600000)).failed,true);
  assert.deepEqual(await miningOresTick(env,dead,NOW+25*3600000+1200000),{skipped:'fresh'},'a failed page waits an hour');
  assert.ok((await (await freightApi(env,'mining-ores')).json()).ores.length===25,'the published file is untouched by the failure');
  // market and gear: one run each from UEX
  const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)),commodities=many(20,i=>({name:'Ore '+i,price_sell:1000+i,is_available_live:1})),yields=many(6,i=>({commodity_name:'Ore 1 (Raw)',value:i,space_station_name:'Refinery '+i,star_system_name:'Stanton'}));
  const lasers=many(8,i=>({id:i+1,name:'Laser '+i,size:'1'})),modules=many(10,i=>({id:100+i,name:'Module '+i}));
  const uex=async url=>{const u=String(url).split('/2.0/')[1];const data=u==='commodities'?commodities:u==='refineries_yields'?yields:u.startsWith('items?id_category=29')?lasers:u.startsWith('items_attributes?id_category=29')?lasers.map(l=>A(l.id,'Mining Laser Power','100-2000')):u.startsWith('items?id_category=30')?modules:[];return {ok:true,status:200,json:async()=>({status:'ok',data})};};
  assert.deepEqual(await miningMarketTick(env,uex,NOW),{refreshed:'mining-market'});assert.equal(Object.keys((await (await freightApi(env,'mining-market')).json()).ores).length,20);
  assert.deepEqual(await miningGearTick(env,uex,NOW),{refreshed:'mining-gear'});assert.equal((await (await freightApi(env,'mining-gear')).json()).lasers.length,8);
  assert.deepEqual(await miningGearTick(env,uex,NOW+3600000),{skipped:'fresh'});
});
test('the mining planner: ores for a ship, where to find them, the fit-out and where to refine',async()=>{
  const ctx={globalThis:null};ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(await readFile(new URL('../voyager-mining.js',import.meta.url),'utf8'),ctx);
  const e=ctx.VoyagerMining.engine,data=finishOres([...reduceWikiPage(WIKI_PAGE_1).ores,...reduceWikiPage(WIKI_PAGE_2).ores],NOW),gear=buildGear(GEAR_RAW);
  const market={ores:{Quantainium:{refined:146806,raw:{price:55000,at:'MIC-L5'}},Copper:{refined:3700,raw:null},Ouratite:{refined:45451,raw:null},Hadanite:{refined:535467,raw:null}},refineries:[{name:'ARC-L1',system:'Stanton',body:'ArcCorp L1',bonus:{Quantainium:3}},{name:'Levski',system:'Nyx',body:'Delamar',bonus:{Quantainium:5,Copper:1}}],methods:[{name:'Dinyx Solventation',yield:3,cost:1,speed:1}]};
  const prospector=e.shipById('prospector'),mole=e.shipById('mole'),golem=e.shipById('golem'),roc=e.shipById('roc');
  assert.deepEqual(e.oreRows(data,market,'ship').map(r=>r.ore.name),['Quantainium','Ouratite','Copper'],'ship ores, most valuable first');
  assert.deepEqual(e.oreRows(data,market,'fps').map(r=>r.ore.name),['Hadanite']);assert.deepEqual(e.oreRows(data,market,'roc').map(r=>r.ore.name),['Beradom']);
  assert.deepEqual(e.oreRows(data,market,'ship','Pyro').map(r=>r.ore.name),['Copper']);
  const q=data.ores.find(o=>o.name==='Quantainium'),copper=data.ores.find(o=>o.name==='Copper');
  assert.deepEqual(e.placesFor(data,q,'ship').map(r=>[r.place.n,r.sites,r.entries]),[['Mining Base sites',2,12],['Aberdeen',1,6]]);
  assert.deepEqual(e.oresAt(data,market,data.places.findIndex(p=>p.n==='Aberdeen'),'ship').map(x=>x.ore.name),['Quantainium','Copper']);
  const best=e.bestPlaces(data,market,'ship');assert.equal(best[0].place.n,'Mining Base sites');assert.equal(best[0].rich,146806);assert.ok(best.find(b=>b.place.n==='Aberdeen').rich<146806);
  assert.equal(e.difficulty(q).label,'Very hard');assert.equal(e.difficulty(copper).label,'Easy');
  const hard=e.fitFor(prospector,q,gear);assert.deepEqual(hard.lasers.map(r=>r.laser.name),['Helix I','Hofstede-S1'],"size 1 lasers only, and never another ship's fixed laser");assert.equal(hard.best.name,'Helix I');
  assert.equal(hard.slots,2);assert.deepEqual(hard.modules.map(m=>m.name),['Focus'],'a module that does not help this ore is left out, even with a slot free');assert.equal(hard.active[0].gear.name,'Surge');assert.equal(hard.gadgets[0].gear.name,'Sabir');assert.equal(hard.cost,54000+6000);
  assert.equal(e.fitFor(prospector,copper,gear).best.name,'Hofstede-S1','an easy ore favours the wide charge window');
  assert.deepEqual(e.fitFor(mole,q,gear).lasers.map(r=>r.laser.name),['Helix II']);
  const fixed=e.fitFor(golem,q,gear);assert.equal(fixed.fixed,true);assert.deepEqual(fixed.lasers.map(r=>r.laser.name),['Pitman']);assert.equal(e.fitFor(roc,q,gear),null);
  const prices={terminals:[{id:1,name:'Orison',system:'Stanton',body:'Crusader'},{id:2,name:'Area 18',system:'Stanton',body:'ArcCorp'}],prices:[{t:1,c:'Quantainium',buy:0,sell:170000},{t:2,c:'Quantainium',buy:0,sell:160000},{t:2,c:'Copper',buy:0,sell:3800}]};
  const r=e.refineFor(market,prices,'Quantainium');assert.deepEqual(r.refineries.map(x=>[x.name,x.value]),[['Levski',5],['ARC-L1',3]]);assert.deepEqual(r.sells.map(x=>[x.terminal.name,x.price]),[['Orison',170000],['Area 18',160000]]);assert.equal(r.ore.refined,146806);
  assert.equal(e.refineFor(market,null,'Hadanite').refineries.length,0);
});
test('the website and the app both carry the Mining page',async()=>{
  const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
  const viewer=await read('site/viewer/index.html');assert.match(viewer,/id="mining" data-tab="mining"/);assert.match(viewer,/mining\.js/);assert.match(viewer,/mining\.css/);
  assert.match(await read('site/viewer/companion.js'),/\['mining','Mining'/);const sw=await read('site/viewer/sw.js');assert.match(sw,/'mining\.js','mining\.css'/);assert.match(sw,/api\/mining/);
  assert.match(await read('site/build-site.mjs'),/voyager-mining\.js/);assert.match(await read('voyager-shell.js'),/Voyager_Mining\.html/);
  const page=await read('Voyager_Mining.html');assert.match(page,/voyager-mining\.js/);assert.match(page,/voyager-freight\.css/);assert.match(page,/voyager-shell\.js/);
});

test('3.9.7 the starting terminal counts and shows: each trade carries its flight from where you are',async()=>{
  const e=await engine(),data=buildFreight(PRICES,TERMINALS,NOW),base={cap:100,budget:1e6,legs:2,load:'auto',sameSystem:true,safe:true};
  const from=start=>e.planRoutes(data,{...base,start},NOW,30),quartz=rs=>rs.find(r=>r.legs.length===1&&r.legs[0].c==='Quartz'&&r.legs[0].to.id===3);
  const atBuy=quartz(from(1)),sameOrbit=quartz(from(2)),other=quartz(from(3));
  assert.equal(atBuy.legs[0].approach,0,'starting at the buying terminal: no flight to it');assert.equal(sameOrbit.legs[0].approach,5,'same orbit');assert.equal(other.legs[0].approach,12,'another planet in the system');
  assert.equal(atBuy.legs[0].haul,12);assert.equal(other.mins-atBuy.mins,12,'the route takes longer from further away');assert.ok(other.profit/other.mins<atBuy.profit/atBuy.mins,'and earns less per hour');
  for(const start of [1,2,3])for(const r of from(start)){
    assert.equal(r.legs[0].start.id,start,'the first trade starts where you are');if(r.legs[1])assert.equal(r.legs[1].start.id,r.legs[0].to.id,'the second where you just sold');
    for(const l of r.legs){assert.ok(Math.abs(l.approach+l.haul+l.load-l.mins)<1e-9,'approach + haul + loading = the trade\'s minutes');assert.ok(l.approach>=0&&l.haul>0&&l.load>0);}}
  assert.notDeepEqual(from(1).map(r=>Math.round(r.mins)),from(3).map(r=>Math.round(r.mins)),'a different start gives different times');
  const near=e.planRoutes(data,{...base,start:3,sort:'near'},NOW,30);for(let i=1;i<near.length;i++)assert.ok(near[i-1].legs[0].approach<=near[i].legs[0].approach,'nearest first stop first');
  assert.equal(e.SORTS.near[0],'Nearest first stop');
  const src=await readFile(new URL('../voyager-freight.js',import.meta.url),'utf8');assert.match(src,/<span class="vf-tag vf-fly">FLY<\/span>/);assert.match(src,/getting to the cargo/);assert.match(src,/Where you start sets the flight to the first buying terminal/);
  assert.match(src,/\$\('form'\)\.addEventListener\('change',e=>\{const id=e\.target\?\.dataset\?\.id;if\(\['start','cap','budget','legs','load','sameSystem','safe'\]\.includes\(id\)\)plan\(\);\}\);/,'a new start re-plans without pressing the button');
});

test('3.10.0 the ship matrix lists every ship and ground vehicle, flyable or concept, with roles, crew, size and price',()=>{
  const raw=[{id:1,name:'Cutlass Black',company_name:'Drake Interplanetary',scu:46,crew:'3',container_sizes:'1,2,4,8,16',pad_type:'M',length:37.5,width:26.5,height:11.5,mass:242177,is_spaceship:1,is_concept:0,is_addon:0,is_military:1,is_starter:1,game_version:'4.1.1',url_store:'https://robertsspaceindustries.com/pledge/ships/drake-cutlass/cutlass-black'},
    {id:2,name:'Kraken',company_name:'Drake Interplanetary',scu:3792,crew:'10,24',is_spaceship:1,is_concept:1,is_addon:0,is_carrier:1,url_store:'javascript:alert(1)'},{id:3,name:'Cyclone',company_name:'Tumbril',crew:'1,2',scu:1,is_spaceship:0,is_ground_vehicle:1,is_concept:0,is_addon:0},
    {id:4,name:'Turret pack',company_name:'x',is_addon:1,is_spaceship:1},{id:5,name:'',company_name:'x',is_spaceship:1},{id:6,name:'Arrow <b>',company_name:'Anvil',crew:'1,1',is_spaceship:1,is_science:1,is_research:1}];
  const m=buildMatrix(raw,[{id_vehicle:1,price_buy:2200000,terminal_name:'Far'},{id_vehicle:1,price_buy:2116800,terminal_name:'New Deal'},{id_vehicle:2,price_buy:0,terminal_name:'x'}]);
  assert.deepEqual(m.map(s=>s.n),['Arrow b','Cutlass Black','Kraken','Cyclone'],'by maker then name; add-ons and nameless rows left out; markup stripped');
  const [arrow,cut,kraken,cyc]=m;
  assert.deepEqual(cut,{n:'Cutlass Black',m:'Drake Interplanetary',k:'ship',st:'ready',r:['Starter','Combat'],crew:'3',scu:46,box:16,l:37.5,w:26.5,h:11.5,mass:242177,pad:'M',price:2116800,at:'New Deal',v:'4.1.1',store:'https://robertsspaceindustries.com/pledge/ships/drake-cutlass/cutlass-black'});
  assert.equal(kraken.st,'concept');assert.equal(kraken.crew,'10-24');assert.equal(kraken.price,0);assert.equal(kraken.store,'','only RSI links are kept');assert.deepEqual(kraken.r,['Carrier']);
  assert.equal(cyc.k,'ground');assert.equal(cyc.crew,'1-2');assert.equal(arrow.crew,'1');assert.deepEqual(arrow.r,['Science'],'two flags, one role');
  assert.equal(matrixLooksRight({ships:m}),false);assert.equal(matrixLooksRight({ships:Array.from({length:200},(_,i)=>({st:i<150?'ready':'concept'}))}),true);
});
test('3.10.0 the daily ship read also stores the matrix, served at /api/ships, and a list saved before 3.10.0 is read again once',async()=>{
  const worker=(await import('../site/worker.mjs')).default,env=kvEnv(),many=(n,f)=>Array.from({length:n},(_,i)=>f(i));
  const vehicles=many(180,i=>({...VEHICLES[0],id:i+1,name:'Ship '+String(i).padStart(3,'0'),company_name:'Maker '+(i%5),is_concept:i<20?1:0})),items=many(20,i=>({id:i+1,name:'Drive '+i,size:String(i%3+1)})),attrs=items.map(it=>at(it.id,'Quantum Speed',String(150+it.id)));
  let calls=0;const fetcher=async url=>{const u=String(url);calls++;const data=u.includes('vehicles_purchases')?[]:u.endsWith('/vehicles')?vehicles:u.includes('items_attributes')?attrs:u.includes('items_prices')?[]:u.includes('items?')?items:null;return data?{ok:true,status:200,json:async()=>({status:'ok',data})}:{ok:false,status:500};};
  await env.PUSH.put('freight-ships-meta',JSON.stringify({at:NOW-3600000,tried:NOW-3600000,ok:true,ships:50,drives:20}));
  const r=await freightShipsTick(env,fetcher,NOW);assert.equal(r.refreshed,true,'no matrix yet: read again although the list is an hour old');
  const stored=JSON.parse(await env.PUSH.get('ship-matrix'));assert.equal(stored.ships.length,180);assert.equal(stored.source,'uex');assert.equal(stored.ships.filter(s=>s.st==='concept').length,20);
  assert.equal(JSON.parse(await env.PUSH.get('freight-ships-meta')).matrix,180);const before=calls;assert.deepEqual(await freightShipsTick(env,fetcher,NOW+3600000),{skipped:'fresh'});assert.equal(calls,before);
  const res=await worker.fetch(new Request('https://voyagercommand.com/api/ships'),env);assert.equal(res.status,200);assert.equal((await res.json()).ships.length,180);
  const empty=await worker.fetch(new Request('https://voyagercommand.com/api/ships'),kvEnv());assert.equal(empty.status,404);
});
