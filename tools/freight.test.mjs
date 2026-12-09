// Voyager Freight: the UEX price feed (site/freight-feed.mjs), the Worker's refresh and /api/freight, and the planner engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {buildFreight,freightLooksRight} from '../site/freight-feed.mjs';
import {freightTick,freightApi} from '../site/worker.mjs';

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
