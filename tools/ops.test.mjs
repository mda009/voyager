// Voyager Operations: the org operations board (site/ops.mjs, voyager-ops.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {containers,boxCount,buildRun,publicRun,applyAction,liveRuns,publicLedger,weekOf,opsApi,OPS_OPEN_MS,OPS_DONE_MS} from '../site/ops.mjs';

const NOW=Date.UTC(2026,11,10,9,0,0);
const FREIGHT={terminals:[{id:1,name:'Shubin SM0-13',system:'Stanton',body:'MicroTech'},{id:2,name:'Seraphim Station',system:'Stanton',body:'Crusader'},{id:3,name:'Port Tressler',system:'Stanton',body:'MicroTech'}],
  prices:[{t:1,c:'Quartz',buy:2964,sell:0},{t:2,c:'Quartz',buy:0,sell:4700},{t:2,c:'Fluorine',buy:1090,sell:0},{t:3,c:'Fluorine',buy:0,sell:1500}]};
const SHIPS={ships:[{name:'C2 Hercules Starlifter',scu:696,box:32}]};
const BODY={ship:'C2 Hercules Starlifter',cap:696,box:32,mins:49,loaders:2,escorts:1,legs:[{c:'Quartz',q:168,from:1,to:2},{c:'Fluorine',q:696,from:2,to:3}]};
const A={name:'Alpha',dev:'a'.repeat(32),net:'n1'},B={name:'Bravo',dev:'b'.repeat(32),net:'n2'},C={name:'Charlie',dev:'c'.repeat(32),net:'n3'};
const ctx=id=>({freight:FREIGHT,ships:SHIPS,id});
const post=(runs=[],who=A,id='run1',now=NOW)=>applyAction(runs,null,'post',BODY,who,ctx(id),now);

test('a run is built from the price file, never from what the page claims',()=>{
  const {run}=buildRun({...BODY,legs:[{c:'Quartz',q:168,from:1,to:2,buy:1,sell:999999,name:'<b>x</b>'}]},FREIGHT,SHIPS,NOW);
  assert.deepEqual(run.legs[0],{c:'Quartz',q:168,buy:2964,sell:4700,from:{id:1,name:'Shubin SM0-13',body:'MicroTech'},to:{id:2,name:'Seraphim Station',body:'Crusader'}});
  assert.equal(run.planned,168*(4700-2964));assert.equal(run.spend,168*2964);
  const full=buildRun(BODY,FREIGHT,SHIPS,NOW).run;assert.deepEqual(full.slots.map(s=>s.role),['Pilot','Loader','Loader','Escort']);assert.equal(full.steps.length,4);assert.equal(full.planned,577008);
  for(const bad of [{...BODY,legs:[]},{...BODY,legs:[BODY.legs[0],BODY.legs[0],BODY.legs[0]]},{...BODY,legs:[{c:'Quartz',q:1,from:1,to:1}]},{...BODY,legs:[{c:'Gold',q:1,from:1,to:2}]},{...BODY,legs:[{c:'Quartz',q:1,from:2,to:1}]},
    {...BODY,ship:''},{...BODY,ship:'<script>alert(1)</script>'},{...BODY,start:NOW+8*86400000},{...BODY,start:NOW-3600000}])assert.ok(buildRun(bad,FREIGHT,SHIPS,NOW).error,JSON.stringify(bad).slice(0,60));
  assert.ok(buildRun(BODY,null,SHIPS,NOW).error,'no price file, no run');
  const odd=buildRun({...BODY,ship:"Bob's Hauler",cap:1e9,box:7,loaders:99,escorts:-4,legs:[{c:'Quartz',q:1e9,from:1,to:2}]},FREIGHT,SHIPS,NOW).run;
  assert.equal(odd.cap,20000);assert.equal(odd.box,16);assert.equal(odd.legs[0].q,20000);assert.equal(odd.slots.length,5);assert.equal(odd.ship,"Bob's Hauler");
});
test('containers match the Freight page and count the boxes of a trade',async()=>{
  assert.deepEqual(containers(696,32),[[32,21],[24,1]]);assert.deepEqual(containers(168,32),[[32,5],[8,1]]);assert.equal(boxCount(168,32),6);assert.equal(boxCount(0,32),0);
  const load=async f=>{const c={globalThis:null,btoa,atob};c.globalThis=c;vm.createContext(c);vm.runInContext(await readFile(new URL('../'+f,import.meta.url),'utf8'),c);return c;};
  const fr=(await load('voyager-freight.js')).VoyagerFreight.engine,ops=(await load('voyager-ops.js')).VoyagerOps.engine;
  for(const [q,box] of [[696,32],[168,32],[77,2],[46,8],[5,1]]){assert.equal(JSON.stringify(fr.containers(q,box)),JSON.stringify(containers(q,box)));assert.equal(JSON.stringify(ops.containers(q,box)),JSON.stringify(containers(q,box)));}
  assert.equal(JSON.stringify(ops.boxList(168,32)),'[32,32,32,32,32,8]');
});
test('post, join, leave: one slot each, the poster is the pilot, limits hold',()=>{
  let r=post();assert.equal(r.id,'run1');let runs=r.runs;assert.deepEqual(runs[0].slots[0],{role:'Pilot',name:'Alpha',dev:A.dev});assert.equal(runs[0].by,'Alpha');
  r=applyAction(runs,null,'join',{id:'run1',slot:1},B,{},NOW);runs=r.runs;assert.equal(runs[0].slots[1].name,'Bravo');
  assert.equal(applyAction(runs,null,'join',{id:'run1',slot:1},C,{},NOW).status,409,'a taken slot');
  assert.equal(applyAction(runs,null,'join',{id:'run1',slot:2},B,{},NOW).status,409,'already on the run');
  assert.equal(applyAction(runs,null,'join',{id:'run1',slot:2},{...C,name:'bravo'},{},NOW).status,409,'the same name from another browser');
  assert.equal(applyAction(runs,null,'join',{id:'nope',slot:2},C,{},NOW).status,404);
  assert.equal(applyAction(runs,null,'leave',{id:'run1'},A,{},NOW).status,409,'the poster cancels instead');assert.equal(applyAction(runs,null,'leave',{id:'run1'},C,{},NOW).status,409);
  r=applyAction(runs,null,'leave',{id:'run1'},B,{},NOW);assert.equal(r.runs[0].slots[1].name,'');assert.equal(runs[0].slots[1].name,'Bravo','the old list is not changed in place');
  const two=post(post().runs,A,'run2').runs;assert.equal(applyAction(two,null,'post',BODY,A,ctx('run3'),NOW).status,409,'two open runs per browser');
  let many=[];for(let i=0;i<10;i++)many=applyAction(many,null,'post',BODY,{...A,dev:String(i).repeat(32)},ctx('r'+i),NOW).runs;
  assert.equal(applyAction(many,null,'post',BODY,{...A,dev:'f'.repeat(32)},ctx('r10'),NOW).status,429,'ten posts a day per network');
  assert.equal(applyAction(runs,null,'cancel',{id:'run1'},B,{},NOW).status,403);assert.equal(applyAction(runs,null,'cancel',{id:'run1'},A,{},NOW).runs.length,0);
});
test('the shared load plan and steps are for the crew; finishing writes the ledger',()=>{
  let runs=post().runs;runs=applyAction(runs,null,'join',{id:'run1',slot:1},B,{},NOW).runs;
  assert.equal(applyAction(runs,null,'place',{id:'run1',leg:0,box:0,on:true},C,{},NOW).status,403,'not on the run');
  runs=applyAction(runs,null,'place',{id:'run1',leg:0,box:0,on:true},B,{},NOW).runs;assert.deepEqual(runs[0].placed[0],{0:'Bravo'});
  assert.equal(applyAction(runs,null,'place',{id:'run1',leg:0,box:0,on:true},A,{},NOW).status,409,'placed by someone else');
  runs=applyAction(runs,null,'place',{id:'run1',leg:0,box:99,on:true},A,{},NOW).runs;assert.deepEqual(Object.keys(runs[0].placed[0]),['0','5'],'a box number past the end is the last box');
  assert.equal(applyAction(runs,null,'place',{id:'run1',leg:0,box:5,on:false},B,{},NOW).status,403,'only who placed it or the pilot unticks');
  runs=applyAction(runs,null,'place',{id:'run1',leg:0,box:0,on:false},A,{},NOW).runs;assert.deepEqual(Object.keys(runs[0].placed[0]),['5'],'the pilot can untick anyone\'s');
  runs=applyAction(runs,null,'step',{id:'run1',step:0,on:true},B,{},NOW).runs;assert.deepEqual(runs[0].steps,[true,false,false,false]);
  assert.equal(applyAction(runs,null,'finish',{id:'run1'},B,{},NOW).status,403);
  const done=applyAction(runs,{week:'2020-01-06',rows:{old:{name:'Old',runs:9,share:9}}},'finish',{id:'run1',actual:500001},A,{},NOW);
  assert.equal(done.runs[0].state,'done');assert.equal(done.runs[0].actual,500001);assert.ok(done.runs[0].steps.every(Boolean));
  assert.deepEqual(done.ledger,{week:weekOf(NOW),rows:{alpha:{name:'Alpha',runs:1,share:250001},bravo:{name:'Bravo',runs:1,share:250001}}},'an old week is dropped; the profit is split evenly');
  assert.equal(applyAction(done.runs,done.ledger,'join',{id:'run1',slot:2},C,{},NOW).status,409,'a finished run takes no changes');
  const planned=applyAction(runs,null,'finish',{id:'run1'},A,{},NOW);assert.equal(planned.runs[0].actual,577008,'no figure given: the planned profit');
  assert.equal(weekOf(Date.UTC(2026,11,13,23,0)),'2026-12-07');assert.equal(weekOf(Date.UTC(2026,11,14,0,0)),'2026-12-14');
  assert.deepEqual(publicLedger(done.ledger,NOW).rows.map(r=>r.name),['Alpha','Bravo']);assert.deepEqual(publicLedger(done.ledger,NOW+8*86400000).rows,[]);
});
test('nothing private is shown, and old runs leave the board',()=>{
  const run=post().runs[0],pub=JSON.stringify(publicRun(run));assert.ok(!pub.includes(A.dev)&&!pub.includes('"net"')&&!pub.includes('"dev"'));
  assert.equal(liveRuns([run],NOW+OPS_OPEN_MS-1).length,1);assert.equal(liveRuns([run],NOW+OPS_OPEN_MS+1).length,0);
  const done={...run,state:'done',doneAt:NOW};assert.equal(liveRuns([done],NOW+OPS_DONE_MS-1).length,1);assert.equal(liveRuns([done],NOW+OPS_DONE_MS+1).length,0);assert.deepEqual(liveRuns(null),[]);
});
test('/api/ops: read the board, post and join over HTTP',async()=>{
  const kv=new Map([['freight',JSON.stringify(FREIGHT)],['freight-ships',JSON.stringify(SHIPS)]]),env={PUSH:{get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}};
  const call=(method,body,ip='1.1.1.1')=>opsApi(new Request('https://x.test/api/ops',{method,headers:{'content-type':'application/json','cf-connecting-ip':ip},body:body?JSON.stringify(body):undefined}),env,NOW);
  let r=await call('GET');assert.equal(r.status,200);assert.deepEqual((await r.json()).runs,[]);assert.equal(r.headers.get('cache-control'),'no-store');
  assert.equal((await call('POST',{action:'post',...BODY,name:'',device:A.dev})).status,400);assert.equal((await call('POST',{action:'post',...BODY,name:'Alpha',device:'short'})).status,400);
  assert.equal((await call('POST',{action:'post',...BODY,name:'Alpha',device:A.dev,pad:'x'.repeat(2100)})).status,413);
  r=await call('POST',{action:'post',...BODY,name:' Alpha\u0007<b> ',device:A.dev});assert.equal(r.status,200);const d=await r.json();assert.equal(d.runs.length,1);assert.equal(d.runs[0].by,'Alpha b');assert.match(d.id,/^[a-f0-9]{16}$/);
  r=await call('POST',{action:'join',id:d.id,slot:1,name:'Bravo',device:B.dev},'2.2.2.2');assert.equal(r.status,200);assert.equal((await r.json()).runs[0].slots[1].name,'Bravo');
  const stored=JSON.parse(kv.get('ops'));assert.equal(stored[0].dev,A.dev);assert.match(stored[0].net,/^[a-f0-9]{16}$/);assert.ok(!kv.get('ops').includes('1.1.1.1'),'the address is stored only as a daily hash');
  assert.equal((await opsApi(new Request('https://x.test/api/ops'),{},NOW)).status,503);
});
test('the board is wired into the site and Freight can post to it',async()=>{
  const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
  const index=await read('site/viewer/index.html');assert.match(index,/id="ops-root"/);assert.match(index,/ops\.js\?v=/);assert.match(index,/ops\.css\?v=/);assert.match(index,/onPost:/);
  assert.match(await read('site/worker.mjs'),/'\/api\/ops'/);assert.match(await read('site/build-site.mjs'),/voyager-ops\.js/);assert.match(await read('site/viewer/sw.js'),/'ops\.js','ops\.css'/);
  assert.match(await read('site/viewer/companion.js'),/window\.voyagerWho=/);assert.match(await read('voyager-freight.js'),/data-post=/);
  const page=await read('voyager-ops.js');assert.match(page,/globalThis\.VoyagerOps=/);
});
