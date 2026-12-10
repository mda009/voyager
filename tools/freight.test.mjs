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
import {buildShips,buildDrives,addDistances,pairKey,shipsLookRight} from '../site/freight-feed.mjs';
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
  assert.deepEqual(Object.keys(e.SORTS),['rate','profit','roi','time','cost','fresh']);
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
  assert.match(sw,/voyager-companion-v58/);assert.match(index,/freight\.js\?v=3\.4\.3/);assert.match(index,/freight\.css\?v=3\.4\.3/);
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
