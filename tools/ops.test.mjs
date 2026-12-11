// Voyager Operations: the org operations board (site/ops.mjs, voyager-ops.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {containers,boxCount,buildRun,publicRun,applyAction,liveRuns,publicLedger,weekOf,opsApi,OPS_OPEN_MS,OPS_DONE_MS,ACTIVITIES,buildActivity,emptyOrg,applyOrg,publicOrg,payRecord,paySheet,applyPay,payView,isAdminKey,loadOrg,rosterAdd,rosterView,discordLine,discordSend,LOOT_ITEMS,historyEntry,orgRecord,cleanEmail,maskEmail,applyLeads,mailSend,COOKIE,inventoryRow,applyInventory,inventoryView,registerRow,applyRegister,registerView,myRegister,applyEvents,eventsView,eventLine,eventReminders,applyContracts,contractsView,applyParts,partsView} from '../site/ops.mjs';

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
  let r=post();assert.equal(r.id,'run1');let runs=r.runs;assert.deepEqual(runs[0].slots[0],{role:'Pilot',name:'Alpha',dev:A.dev,at:NOW});assert.equal(runs[0].by,'Alpha');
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
  assert.equal((await call('POST',{action:'post',...BODY,name:'Alpha',device:A.dev,pad:'x'.repeat(4100)})).status,413);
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

// ---------- activities, the org goal, admins and pay ----------
const ADMIN={...A,admin:true,keyAdmin:true},OFFICER={...B,admin:true,keyAdmin:false};
test('an activity is one of the listed kinds with its own crew; it has no load plan',()=>{
  assert.ok(buildActivity({type:'nope'},NOW).error);assert.ok(buildActivity({type:'apex',start:NOW+9*86400000},NOW).error);
  let r=applyAction([],null,'activity',{type:'apex',start:NOW+3600000},A,{id:'act1'},NOW);const run=r.runs[0];
  assert.equal(run.kind,'activity');assert.equal(run.by,'Alpha');assert.deepEqual(run.slots.map(s=>s.role),ACTIVITIES.apex.roles);assert.equal(run.slots[0].name,'Alpha');assert.equal(run.legs.length,0);
  assert.equal(applyAction([],null,'activity',{type:'<script>'},A,{id:'x'},NOW).status,400);
  let runs=applyAction(r.runs,null,'join',{id:'act1',slot:3},B,{},NOW+600000).runs;assert.equal(runs[0].slots[3].at,NOW+600000);
  assert.equal(applyAction(runs,null,'place',{id:'act1',leg:0,box:0,on:true},B,{},NOW).status,400);assert.equal(applyAction(runs,null,'step',{id:'act1',step:0,on:true},B,{},NOW).status,400);
  assert.equal(publicRun(runs[0]).type,'apex');assert.equal(applyAction(runs,null,'cancel',{id:'act1'},C,{},NOW).status,403);assert.equal(applyAction(runs,null,'cancel',{id:'act1'},{...C,admin:true},{},NOW).runs.length,0,'an admin can remove any run');
  const done=applyAction(runs,null,'finish',{id:'act1',actual:0},A,{},NOW+3600000+90*60000);
  assert.equal(JSON.stringify(done.record.crew.map(c=>[c.name,c.role,c.mins])),JSON.stringify([['Alpha','Lead',90],['Bravo','Ground team',90]]),'time counts from the start, not from joining early');assert.equal(done.record.title,'Apex valakkar hunt');assert.equal(done.record.mins,90);
});
test('time on an operation runs from when a member joined',()=>{
  let runs=post().runs;runs=applyAction(runs,null,'join',{id:'run1',slot:1},B,{},NOW+30*60000).runs;
  const rec=applyAction(runs,null,'finish',{id:'run1'},A,{},NOW+60*60000).record;assert.deepEqual(rec.crew.map(c=>c.mins),[60,30]);assert.equal(rec.suggested,577008);assert.equal(rec.sheet,null);
});
test('the goal and what members hold: only admins set it, members log only goal items',()=>{
  const org=emptyOrg();assert.equal(applyOrg(org,'goal',{title:'RAFT',recipe:[['Wikelo Favor',8]]},A,NOW).status,403);
  let o=applyOrg(org,'goal',{title:' RAFT <b> ',recipe:[['Wikelo Favor',8],['Wikelo Favor',99],['Fang <i>',10],['',5],['Zero',0]]},OFFICER,NOW).org;
  assert.equal(o.goals.length,1);const {id:gid,...g0}=o.goals[0];assert.deepEqual(g0,{name:'RAFT b',recipe:[['Wikelo Favor',8],['Fang i',10],['Zero',1]],by:'Bravo',at:NOW});assert.ok(applyOrg(org,'goal',{title:'',recipe:[['x',1]]},ADMIN,NOW).error);assert.ok(applyOrg(org,'goal',{title:'x',recipe:[]},ADMIN,NOW).error);
  assert.equal(applyOrg(o,'hold',{item:'Gold',n:5},A,NOW).status,400);
  o=applyOrg(o,'hold',{item:'Wikelo Favor',n:5},A,NOW).org;o=applyOrg(o,'hold',{item:'Wikelo Favor',n:2},B,NOW).org;o=applyOrg(o,'hold',{item:'Wikelo Favor',n:7},A,NOW).org;
  assert.deepEqual(publicOrg(o).stock['Wikelo Favor'].map(r=>[r.name,r.n]).sort(),[['Alpha',7],['Bravo',2]]);assert.ok(!JSON.stringify(publicOrg(o)).includes(A.dev));
  o=applyOrg(o,'hold',{item:'Wikelo Favor',n:0},B,NOW).org;assert.equal(publicOrg(o).stock['Wikelo Favor'].length,1);
  const changed=applyOrg(o,'goal',{id:gid,title:'Other',recipe:[['Carinite',3]]},ADMIN,NOW).org;assert.equal(changed.goals.length,1);assert.deepEqual(Object.keys(changed.stock),[],'stock of items no longer in any goal is dropped');
  const two=applyOrg(o,'goal',{title:'Second',recipe:[['Carinite',3]]},ADMIN,NOW+1).org;assert.equal(two.goals.length,2);assert.ok(two.stock['Wikelo Favor'],'adding a goal keeps the stock');assert.equal(applyOrg(two,'hold',{item:'Carinite',n:1},A,NOW).org.stock.Carinite.length,1);
  let full=o;for(let i=0;i<5;i++)full=applyOrg(full,'goal',{title:'G'+i,recipe:[['x',1]]},ADMIN,NOW+10+i).org;assert.equal(applyOrg(full,'goal',{title:'Seventh',recipe:[['x',1]]},ADMIN,NOW+99).status,409);
  assert.equal(applyOrg(o,'goal-clear',{id:gid},ADMIN,NOW).org.goals.length,0);assert.deepEqual(loadOrg({goal:{name:'Old',recipe:[['a',1]],by:'x',at:1}}).goals.map(g=>g.name),['Old'],'an org saved with one goal keeps it');assert.equal(loadOrg({goal:{name:'Old',recipe:[]}}).goal,undefined);
});
test('pay: costs first, then the treasury cut, then shares by rule; whole aUEC and nothing lost',()=>{
  const rec={id:'r1',title:'Hunt',crew:[{name:'Alpha',dev:A.dev,role:'Lead',mins:90},{name:'Bravo',dev:B.dev,role:'Ground team',mins:90},{name:'Charlie',dev:C.dev,role:'Ground team',mins:45}],sheet:null};
  const scale={Lead:1.5},sum=s=>s.lines.reduce((a,l)=>a+l.amount,0)+s.treasury;
  const even=paySheet(rec,{proceeds:1000000,cut:10,rule:'even',costs:{Bravo:100000}},scale).sheet;
  assert.equal(even.pool,810000);assert.deepEqual(even.lines.map(l=>l.amount),[270000,370000,270000]);assert.equal(even.treasury,90000);assert.equal(sum(even),1000000);
  const role=paySheet(rec,{proceeds:700000,cut:0,rule:'role'},scale).sheet;assert.deepEqual(role.lines.map(l=>l.amount),[300000,200000,200000]);
  const both=paySheet(rec,{proceeds:1000001,cut:20,rule:'both'},scale).sheet;assert.deepEqual(both.lines.map(l=>l.weight),[1.5,1,1]);
  assert.ok(both.lines[1].amount===2*both.lines[2].amount||both.lines[1].amount===2*both.lines[2].amount+1,'half the time, half the pay');assert.equal(sum(both),1000001,'rounding stays in the treasury');
  assert.equal(paySheet(rec,{proceeds:1000,cut:10,rule:'nonsense',weights:{Lead:99,'Ground team':2}},scale).sheet.rule,'both');assert.equal(paySheet(rec,{proceeds:1000,weights:{Lead:99,'Ground team':2}},scale).sheet.lines[0].weight,1.5,'a weight outside 0.5 to 3 is ignored');
  assert.ok(paySheet(rec,{proceeds:100,costs:{Alpha:500}},scale).error);assert.equal(paySheet(rec,{proceeds:-5,cut:99},scale).sheet.cut,50);
});
test('pay: admins set and mark, members confirm their own line and see only that',()=>{
  const rec={id:'r1',title:'Hunt',kind:'activity',doneAt:NOW,mins:90,suggested:0,crew:[{name:'Alpha',dev:A.dev,role:'Lead',mins:90},{name:'Bravo',dev:B.dev,role:'Medic',mins:90}],sheet:null},org=emptyOrg();
  assert.equal(applyPay([rec],org,'pay-open',{rec:'r1',proceeds:1000},B,NOW).status,403);assert.equal(applyPay([rec],org,'pay-sent',{rec:'r1',target:'Bravo',on:true},ADMIN,NOW).status,409,'no sheet yet');assert.equal(applyPay([rec],org,'pay-open',{rec:'zz'},ADMIN,NOW).status,404);
  let recs=applyPay([rec],org,'pay-open',{rec:'r1',proceeds:250000,cut:0,rule:'even'},ADMIN,NOW).records;assert.deepEqual(recs[0].sheet.lines.map(l=>[l.name,l.amount,l.sent]),[['Alpha',125000,false],['Bravo',125000,false]]);
  assert.equal(applyPay(recs,org,'pay-confirm',{rec:'r1',state:'ok'},B,NOW).status,409,'not sent yet');assert.equal(applyPay(recs,org,'pay-sent',{rec:'r1',target:'Bravo',on:true},B,NOW).status,403);
  recs=applyPay(recs,org,'pay-sent',{rec:'r1',target:'bravo',on:true},ADMIN,NOW).records;assert.equal(recs[0].sheet.lines[1].sent,true);
  assert.equal(applyPay(recs,org,'pay-confirm',{rec:'r1',state:'ok'},C,NOW).status,403,'not on the operation');
  recs=applyPay(recs,org,'pay-confirm',{rec:'r1',state:'flag'},B,NOW).records;assert.equal(recs[0].sheet.lines[1].state,'flag');recs=applyPay(recs,org,'pay-confirm',{rec:'r1',state:'ok'},B,NOW).records;assert.equal(recs[0].sheet.lines[1].state,'ok');
  const again=applyPay(recs,org,'pay-open',{rec:'r1',proceeds:250000,cut:0,rule:'even'},ADMIN,NOW).records;assert.equal(again[0].sheet.lines[1].state,'ok','the same amount keeps its sent mark');
  assert.equal(applyPay(recs,org,'pay-open',{rec:'r1',proceeds:300000,cut:0,rule:'even'},ADMIN,NOW).records[0].sheet.lines[1].sent,false,'a changed amount has to be sent again');
  const mine=payView(recs,B);assert.equal(mine.length,1);assert.deepEqual(mine[0].sheet.lines.map(l=>l.name),['Bravo']);assert.ok(!JSON.stringify(mine).includes('proceeds')&&!JSON.stringify(mine).includes(A.dev));
  assert.equal(payView(recs,C).length,0);assert.equal(payView(recs,{...C,admin:true})[0].sheet.lines.length,2);assert.ok(!JSON.stringify(payView(recs,{...C,admin:true})).includes(A.dev));
});
test('/api/ops: the admin key, an officer, a goal and a pay sheet over HTTP',async()=>{
  const KEY='k'.repeat(24),kv=new Map([['freight',JSON.stringify(FREIGHT)],['freight-ships',JSON.stringify(SHIPS)]]),env={OPS_ADMIN_KEY:KEY,FLIGHT_KEY:'f'.repeat(24),OPS_ADMIN_EMAIL:'boss@org.test',RESEND_API_KEY:'re_'+'x'.repeat(20),PUSH:{get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}};
  const mail=[],jar={},fetcher=async(url,init)=>{mail.push(JSON.parse(init.body));return {ok:true};};
  const call=async(body,now=NOW)=>{const r=await opsApi(new Request('https://x.test/api/ops',{method:'POST',headers:{'content-type':'application/json',...(jar[body.device]?{cookie:jar[body.device]}:{})},body:JSON.stringify(body)}),env,now,fetcher);const set=r.headers.get('set-cookie');if(set)jar[body.device]=set.split(';')[0];return {status:r.status,d:await r.json()};};
  const a={name:'Alpha',device:A.dev},b={name:'Bravo',device:B.dev};
  assert.equal(await isAdminKey(KEY,env),true);assert.equal(await isAdminKey('f'.repeat(24),env),false,'with an ops key set, the flight key is not an admin key');assert.equal(await isAdminKey('f'.repeat(24),{FLIGHT_KEY:'f'.repeat(24)}),true);assert.equal(await isAdminKey('short',env),false);assert.equal(await isAdminKey(KEY,{}),false);
  assert.equal((await call({action:'me',...a,key:'wrong'.repeat(5)})).status,403);
  let r=await call({action:'me',...a,key:KEY});assert.equal(r.d.me.keyAdmin,true);assert.deepEqual(r.d.me.leads,[]);
  assert.equal((await call({action:'goal',...b,title:'RAFT',recipe:[['Wikelo Favor',8]]})).status,403);
  assert.equal((await call({action:'officer-request',...b})).status,410,'leadership by device is retired');assert.equal((await call({action:'lead-add',...b,target:'Bravo',email:'bravo@org.test'})).status,403);
  r=await call({action:'lead-add',...a,key:KEY,target:'Bravo',email:' Bravo@Org.test '});assert.deepEqual(r.d.org.officers,['Bravo']);assert.deepEqual(r.d.me.leads,[{name:'Bravo',email:'bravo@org.test'}]);
  r=await call({action:'signin-start',...b,email:'bravo@org.test'});assert.equal(r.status,200);assert.equal(mail.length,1);assert.deepEqual(mail[0].to,['bravo@org.test']);const code=mail[0].text.match(/\b(\d{6})\b/)[1];
  r=await call({action:'signin-check',...b,email:'bravo@org.test',code});assert.equal(r.status,200);assert.equal(r.d.me.signedIn,'lead');assert.equal(r.d.me.email,'b…@org.test');assert.equal(r.d.me.keyAdmin,false);assert.equal(r.d.me.leads,undefined);
  r=await call({action:'goal',...b,title:'RAFT',recipe:[['Wikelo Favor',8]]});assert.equal(r.status,200);assert.equal(r.d.org.goals[0].name,'RAFT');assert.equal(r.d.org.goals[0].by,'Bravo','the goal is signed with the member\'s own name');assert.equal(r.d.me.admin,true);
  r=await call({action:'hold',...a,item:'Wikelo Favor',n:3});assert.deepEqual(r.d.org.stock['Wikelo Favor'],[{name:'Alpha',n:3}]);
  r=await call({action:'activity',...a,type:'favor',start:NOW});const id=r.d.id;assert.equal(r.d.runs[0].kind,'activity');assert.ok(r.d.activities.favor);
  await call({action:'join',...b,id,slot:1},NOW+60000);r=await call({action:'finish',...a,id,actual:0},NOW+30*60000);assert.equal(r.d.me.pay.length,1);assert.equal(r.d.me.pay[0].sheet,null);
  r=await call({action:'pay-open',...b,rec:id,proceeds:90000,cut:10,rule:'role',weights:{Lead:2}});assert.equal(r.status,200);const lines=r.d.me.pay[0].sheet.lines;assert.deepEqual(lines.map(l=>[l.name,l.amount]),[['Alpha',54000],['Bravo',27000]]);assert.equal(r.d.org.scale.Lead,2,'the weights become the org scale');
  assert.equal((await call({action:'pay-sent',...b,rec:id,target:'Alpha',on:true})).status,200);r=await call({action:'pay-confirm',...a,rec:id,state:'ok'});assert.equal(r.d.me.pay[0].sheet.lines.length,1);assert.equal(r.d.me.pay[0].sheet.lines[0].state,'ok');
  const get=await (await opsApi(new Request('https://x.test/api/ops'),env,NOW)).json();assert.equal(get.me,undefined);assert.ok(!JSON.stringify(get).includes('54000'),'pay is never in the public board');
  for(const k of ['ops','ops-org','ops-pay'])assert.ok(!kv.get(k).includes(KEY),'the key is never stored');
});
test('the page has the goal, activity, pay and admin panels, and the workflow can set the admin key',async()=>{
  const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),page=await read('voyager-ops.js');
  for(const t of ['function goalCard','function activityCard','function payCard','function adminCard','adminEntry=false'])assert.ok(page.includes(t),t);
  assert.match(page,/JSON\.stringify\(\{\.\.\.extra,action,name:m\.name,device:m\.device/,'nothing an action adds can replace who the member is');assert.match(await read('site/viewer/index.html'),/adminEntry:new URLSearchParams\(location\.search\)\.has\('admin'\)/);
  const c={globalThis:null};c.globalThis=c;vm.createContext(c);vm.runInContext(page,c);const e=c.VoyagerOps.engine;
  const org={goals:[{id:'g1',name:'RAFT',recipe:[['Wikelo Favor',8],['Irradiated Valakkar Pearl (Grade AAA)',1]]}],stock:{'Wikelo Favor':[{name:'A',n:3},{name:'B',n:9}]}};
  const g=e.goalRows(org);assert.equal(g.pct,89);assert.equal(JSON.stringify(g.rows.map(r=>[r.have,r.short])),'[[12,0],[0,1]]');
  assert.equal(JSON.stringify(e.gapActivities(org,ACTIVITIES).map(x=>x.type)),'["apex"]');assert.equal(e.titleOf({kind:'activity',type:'apex'},ACTIVITIES),'Apex valakkar hunt');
  assert.match(await read('.github/workflows/public-site.yml'),/OPS_ADMIN_KEY: \$\{\{ secrets\.VOYAGER_OPS_KEY \}\}/);
});

// ---------- loot, the bank log, the fleet, the roster and Discord ----------
test('loot: the crew logs listed items, leadership any item; others cannot',()=>{
  const rec={id:'r1',title:'Hunt',kind:'activity',doneAt:NOW,mins:60,suggested:0,crew:[{name:'Alpha',dev:A.dev,role:'Lead',mins:60}],loot:{},sheet:null},org=emptyOrg();
  assert.equal(applyPay([rec],org,'loot',{rec:'r1',items:[['Wikelo Favor',2]]},B,NOW).status,403);
  let recs=applyPay([rec],org,'loot',{rec:'r1',items:[['Irradiated Valakkar Fang (Apex)',6],['Wikelo Favor',0],['',5]],known:[]},A,NOW).records;assert.deepEqual(recs[0].loot,{'Irradiated Valakkar Fang (Apex)':6});assert.equal(recs[0].lootBy,'Alpha');
  assert.equal(applyPay(recs,org,'loot',{rec:'r1',items:[['Made Up Thing',1]],known:[]},A,NOW).status,400);assert.deepEqual(applyPay(recs,org,'loot',{rec:'r1',items:[['Goal Thing',1]],known:['Goal Thing']},A,NOW).records[0].loot,{'Goal Thing':1},'a goal item is allowed');
  assert.deepEqual(applyPay(recs,org,'loot',{rec:'r1',items:[[' New <b>Loot ',3]],known:[]},{...B,admin:true},NOW).records[0].loot,{'New b Loot':3});
  assert.ok(LOOT_ITEMS.includes('Irradiated Valakkar Pearl (Grade AAA)'));assert.deepEqual(payView(recs,A)[0].loot,{'Irradiated Valakkar Fang (Apex)':6});assert.ok(ACTIVITIES.olp&&ACTIVITIES.recomb);
});
test('the bank log keeps a running balance and is for leadership',()=>{
  const org=emptyOrg();assert.equal(applyOrg(org,'bank',{kind:'Deposit',amount:500},A,NOW).status,403);assert.ok(applyOrg(org,'bank',{kind:'Gift',amount:500},ADMIN,NOW).error);assert.ok(applyOrg(org,'bank',{kind:'Deposit',amount:0},ADMIN,NOW).error);
  let o=applyOrg(org,'bank',{kind:'Deposit',amount:500000},ADMIN,NOW).org;o=applyOrg(o,'bank',{kind:'Purchase',amount:120000},ADMIN,NOW+1).org;o=applyOrg(o,'bank',{kind:'Correction',amount:-30000},ADMIN,NOW+2).org;o=applyOrg(o,'bank',{kind:'Withdrawal',amount:-50000},ADMIN,NOW+3).org;
  assert.deepEqual(o.bank.map(b=>[b.kind,b.amount,b.balance]),[['Deposit',500000,500000],['Purchase',-120000,380000],['Correction',-30000,350000],['Withdrawal',-50000,300000]]);assert.ok(!JSON.stringify(publicOrg(o)).includes('balance'),'the bank is never in the public board');
});
test('the fleet register: ships from the list, a dozen each, removed by their owner',()=>{
  const known=['C2 Hercules Starlifter','Prospector'];let o=applyOrg(emptyOrg(),'fleet-add',{ship:'C2 Hercules Starlifter',known},A,NOW).org;
  assert.equal(applyOrg(o,'fleet-add',{ship:'Made Up',known},A,NOW).status,400);assert.equal(applyOrg(o,'fleet-add',{ship:'C2 Hercules Starlifter',known},A,NOW).status,409);
  o=applyOrg(o,'fleet-add',{ship:'C2 Hercules Starlifter',known},B,NOW).org;o=applyOrg(o,'fleet-add',{ship:'Prospector',known},B,NOW).org;assert.deepEqual(publicOrg(o).fleet,{'C2 Hercules Starlifter':['Alpha','Bravo'],Prospector:['Bravo']});
  assert.deepEqual(publicOrg(applyOrg(o,'fleet-remove',{ship:'C2 Hercules Starlifter'},A,NOW).org).fleet['C2 Hercules Starlifter'],['Bravo']);
  let many=emptyOrg();const names=Array.from({length:13},(_,i)=>'Ship '+i);for(const n of names.slice(0,12))many=applyOrg(many,'fleet-add',{ship:n,known:names},A,NOW).org;assert.equal(applyOrg(many,'fleet-add',{ship:'Ship 12',known:names},A,NOW).status,409);
});
test('the roster counts finished operations by role; a member sees only their own row',()=>{
  const rec=(id,crew)=>({id,doneAt:NOW,crew});let r=rosterAdd(null,rec('1',[{name:'Alpha',dev:A.dev,role:'Lead',mins:60},{name:'Bravo',dev:B.dev,role:'Medic',mins:30}]));r=rosterAdd(r,rec('2',[{name:'Bravo',dev:B.dev,role:'Medic',mins:45},{name:'Bravo2',dev:C.dev,role:'Ground team',mins:45}]));
  assert.equal(JSON.stringify(rosterView(r,{...A,admin:true}).map(x=>[x.name,x.ops,x.mins])),JSON.stringify([['Bravo',2,75],['Alpha',1,60],['Bravo2',1,45]]));
  const mine=rosterView(r,B);assert.equal(mine.length,1);assert.deepEqual(mine[0].roles,{Medic:2});assert.deepEqual(mine[0].spec,{Medic:2});assert.ok(!JSON.stringify(rosterView(r,{...A,admin:true})).includes(B.dev));assert.deepEqual(rosterView(r,C)[0].spec,{Infantry:1});assert.equal(rosterView(null,A).length,0);
});
test('Discord: one plain line per event, sent only to a real webhook address and never pinging anyone',async()=>{
  const run={id:'x',kind:'activity',type:'apex',legs:[],slots:Array(7).fill({})};
  assert.equal(discordLine('activity',{id:'x',runs:[run]},{},{name:'@everyone *Alpha*'},'https://site.test'),'**New operation:** Apex valakkar hunt, led by everyone Alpha · 6 crew slots open. https://site.test/#ops');
  assert.match(discordLine('finish',{record:{title:'Hunt',crew:[1,2],mins:90}},{},A,''),/^\*\*Finished:\*\* Hunt · 2 on it for 90 min\.$/);assert.match(discordLine('goal',{org:{}},{title:'RAFT'},A,''),/Org goal set:\*\* RAFT/);assert.equal(discordLine('join',{id:'x',runs:[run]},{},A,''),'');
  const sent=[],fetcher=async(url,init)=>{sent.push([url,JSON.parse(init.body)]);return {ok:true};};
  assert.equal(await discordSend({},'hi',fetcher),false);assert.equal(await discordSend({DISCORD_WEBHOOK:'https://evil.test/api/webhooks/1/abc'},'hi',fetcher),false);assert.equal(await discordSend({DISCORD_WEBHOOK:'https://discord.com/api/webhooks/123/abc-DEF_1'},'',fetcher),false);
  assert.equal(await discordSend({DISCORD_WEBHOOK:'https://discord.com/api/webhooks/123/abc-DEF_1'},'hello',fetcher),true);assert.deepEqual(sent,[['https://discord.com/api/webhooks/123/abc-DEF_1',{content:'hello',allowed_mentions:{parse:[]}}]]);
  assert.equal(await discordSend({DISCORD_WEBHOOK:'https://discord.com/api/webhooks/123/abc'},'x',async()=>{throw new Error('down');}),false,'a failed post never breaks the board');
});
test('/api/ops: loot, the treasury cut in the bank, the roster, the fleet and a Discord post over HTTP',async()=>{
  const KEY='k'.repeat(24),HOOK='https://discord.com/api/webhooks/1/tok',kv=new Map([['freight',JSON.stringify(FREIGHT)],['freight-ships',JSON.stringify(SHIPS)]]),env={OPS_ADMIN_KEY:KEY,DISCORD_WEBHOOK:HOOK,PUSH:{get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}};
  const posts=[],fetcher=async(url,init)=>{posts.push(JSON.parse(init.body).content);return {ok:true};};
  const call=async(body,now=NOW)=>{const r=await opsApi(new Request('https://voyager.test/api/ops',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),env,now,fetcher);return {status:r.status,d:await r.json()};};
  const a={name:'Alpha',device:A.dev,key:KEY},b={name:'Bravo',device:B.dev};
  let r=await call({action:'activity',...a,type:'apex',start:NOW});const id=r.d.id;await call({action:'join',...b,id,slot:5});r=await call({action:'finish',...a,id,actual:0},NOW+3600000);
  assert.equal(posts.length,2);assert.match(posts[0],/New operation:\*\* Apex valakkar hunt, led by Alpha.*https:\/\/voyager\.test\/#ops/);assert.match(posts[1],/Finished/);
  assert.deepEqual(r.d.me.roster.map(x=>[x.name,x.ops]),[['Alpha',1],['Bravo',1]]);
  r=await call({action:'loot',...b,rec:id,items:[['Irradiated Valakkar Fang (Apex)',6],['Irradiated Valakkar Pearl (Grade AAA)',5]]});assert.equal(r.status,200);assert.deepEqual(r.d.me.pay[0].loot,{'Irradiated Valakkar Fang (Apex)':6,'Irradiated Valakkar Pearl (Grade AAA)':5});assert.equal(r.d.me.roster.length,1,'a member sees their own row');assert.equal(r.d.me.bank,undefined);
  assert.equal((await call({action:'loot',...b,rec:id,items:[['Anything',1]],known:['Anything']})).status,400,'the page cannot widen the loot list');
  r=await call({action:'pay-open',...a,rec:id,proceeds:1000000,cut:10,rule:'even'});assert.deepEqual(r.d.me.bank.map(x=>[x.kind,x.amount,x.balance]),[['Treasury cut · Apex valakkar hunt',100000,100000]]);
  r=await call({action:'pay-open',...a,rec:id,proceeds:1000000,cut:20,rule:'even'});assert.equal(r.d.me.bank[0].balance,200000,'changing the sums records only the difference');
  r=await call({action:'fleet-add',...b,ship:'C2 Hercules Starlifter',known:['Fake']});assert.deepEqual(r.d.org.fleet,{'C2 Hercules Starlifter':['Bravo']});assert.deepEqual(r.d.me.myShips,['C2 Hercules Starlifter']);assert.equal((await call({action:'fleet-add',...b,ship:'Fake',known:['Fake']})).status,400);
  assert.equal(posts.length,2,'only new runs, operations, finishes and goals are posted');assert.ok(!kv.get('ops-org').includes('tok')&&!JSON.stringify(r.d).includes('webhooks'));
});
test('the org record: older operations are tidied on the way in and added up; names are for leadership only',async()=>{
  const e=await historyEntry({date:'2026-05-24',type:'apex',crew:['Alpha','alpha',' Bravo ','<b>x</b>'],loot:{'Irradiated Valakkar Fang (Apex)':6,Junk:0,Pearl:'19'},note:'n',src:'Discord ledger'},NOW);
  assert.equal(e.title,'Apex valakkar hunt');assert.equal(e.crew.length,3);assert.deepEqual(e.loot,{'Irradiated Valakkar Fang (Apex)':6,Pearl:19});assert.equal(e.src,'Discord ledger');assert.ok(!JSON.stringify(e).includes('<'));
  assert.equal((await historyEntry({date:'2026-05-24',type:'apex',crew:['Alpha','alpha',' Bravo ','<b>x</b>'],loot:{'Irradiated Valakkar Fang (Apex)':6,Pearl:19}},NOW)).id,e.id,'the same entry always gets the same id');
  assert.equal(await historyEntry({date:'nonsense',type:'apex'},NOW),null);assert.equal(await historyEntry({at:NOW+5*86400000,type:'apex'},NOW),null,'nothing from the future');assert.equal((await historyEntry({at:NOW-1000,type:'made-up',title:'Card run'},NOW)).title,'Card run');
  const old=await historyEntry({date:'2026-03-02',type:'hangar',crew:['Bravo'],loot:{Pearl:1}},NOW),board=[{id:'r1',doneAt:NOW-5000,title:'Apex valakkar hunt',crew:[{name:'Bravo',dev:B.dev}],loot:{Pearl:2}}];
  const lead=orgRecord([e,old],board,null,{...A,admin:true}),mine=orgRecord([e,old],board,null,B);
  assert.equal(lead.ops,3);assert.equal(lead.people,3);assert.equal(lead.loot.Pearl,22);assert.equal(lead.byType['Apex valakkar hunt'],2);assert.deepEqual(lead.byMonth.map(m=>m[0]).slice(0,2),['2026-03','2026-05']);assert.equal(lead.first,old.at);
  assert.equal(lead.entries[0].src,'board');assert.deepEqual(lead.turnout[0],{name:'Bravo',ops:3});
  assert.equal(mine.mine,3);assert.equal(mine.entries,undefined);assert.equal(mine.turnout,undefined);assert.ok(!JSON.stringify(mine).includes('Alpha'),'a member sees totals, not who was there');assert.ok(!JSON.stringify(lead).includes(B.dev));
});
test('/api/ops: only the org admin brings older operations in; repeats are skipped; the open board never shows them',async()=>{
  const KEY='k'.repeat(24),kv=new Map([['freight',JSON.stringify(FREIGHT)],['freight-ships',JSON.stringify(SHIPS)]]),env={OPS_ADMIN_KEY:KEY,PUSH:{get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}};
  const call=async body=>{const r=await opsApi(new Request('https://voyager.test/api/ops',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),env,NOW,async()=>({ok:true}));return {status:r.status,d:await r.json()};};
  const a={name:'Alpha',device:A.dev,key:KEY},b={name:'Bravo',device:B.dev},entries=[{date:'2026-05-24T03:41:00Z',type:'apex',crew:['Bravo','Charlie'],loot:{Fang:6}},{date:'2026-07-06',type:'apex',crew:['Charlie'],loot:{Fang:6,Pearl:21}},{date:'bad'}];
  assert.equal((await call({action:'history-import',...b,entries})).status,403);assert.equal(kv.has('ops-history'),false);
  let r=await call({action:'history-import',...a,entries});assert.equal(r.status,200);assert.equal(r.d.imported,2);assert.equal(r.d.me.record.ops,2);assert.equal(r.d.me.record.loot.Fang,12);assert.equal(r.d.me.record.entries.length,2);
  assert.equal((await call({action:'history-import',...a,entries})).status,400,'the same file twice adds nothing');assert.equal(JSON.parse(kv.get('ops-history')).length,2);
  r=await call({action:'me',...b});assert.equal(r.d.me.record.ops,2);assert.equal(r.d.me.record.mine,1);assert.equal(r.d.me.record.entries,undefined);assert.ok(!JSON.stringify(r.d).includes('Charlie'));
  const open=await (await opsApi(new Request('https://voyager.test/api/ops'),env,NOW)).json();assert.ok(!JSON.stringify(open).includes('Charlie')&&open.record===undefined);
  const id=JSON.parse(kv.get('ops-history'))[0].id;assert.equal((await call({action:'history-delete',...b,id})).status,403);r=await call({action:'history-delete',...a,id});assert.equal(r.d.me.record.ops,1);
});
test('leadership sign-in by email: codes, tries, sessions and who is let in',async()=>{
  assert.equal(cleanEmail(' Boss@Org.Test '),'boss@org.test');for(const bad of ['','nope','a@b','a b@c.de','<x>@y.zz','a@b.c'+'d'.repeat(120)])assert.equal(cleanEmail(bad),'');assert.equal(maskEmail('boss@org.test'),'b…@org.test');
  assert.ok(applyLeads(emptyOrg(),'lead-add',{email:'x@y.zz'},NOW).error);assert.ok(applyLeads(emptyOrg(),'lead-add',{target:'X',email:'bad'},NOW).error);let lo=applyLeads(emptyOrg(),'lead-add',{target:'X',email:'x@y.zz'},NOW).org;assert.equal(applyLeads(lo,'lead-add',{target:'X2',email:'X@y.zz'},NOW).status,409);assert.equal(applyLeads(lo,'lead-remove',{email:'x@y.zz'},NOW).org.leads.length,0);assert.ok(!JSON.stringify(publicOrg(lo)).includes('x@y.zz'),'addresses are never on the open board');
  assert.equal(await mailSend({},'a@b.cc','s','t',async()=>({ok:true})),false);assert.equal(await mailSend({RESEND_API_KEY:'re_x'},'a@b.cc','s','t',async()=>{throw new Error('down');}),false);
  const kv=new Map([['freight',JSON.stringify(FREIGHT)],['freight-ships',JSON.stringify(SHIPS)]]),ttl={},PUSH={get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v,o)=>{kv.set(k,v);ttl[k]=o?.expirationTtl;},delete:async k=>{kv.delete(k);}};
  const env={OPS_ADMIN_EMAIL:'Boss@org.test',RESEND_API_KEY:'re_'+'x'.repeat(20),PUSH},mail=[],jar={};let mailOk=true;const fetcher=async(url,init)=>{mail.push({url,auth:init.headers.authorization,...JSON.parse(init.body)});return {ok:mailOk};};
  const call=async(body,now=NOW,e=env)=>{const r=await opsApi(new Request('https://x.test/api/ops',{method:'POST',headers:{'content-type':'application/json',...(jar[body.device]?{cookie:'other=1; '+jar[body.device]}:{})},body:JSON.stringify(body)}),e,now,fetcher);const set=r.headers.get('set-cookie');if(set)jar[body.device]=set.split(';')[0];return {status:r.status,d:await r.json(),set};};
  const a={name:'Alpha',device:A.dev},b={name:'Bravo',device:B.dev},codeOf=()=>mail[mail.length-1].text.match(/\b(\d{6})\b/)[1];
  assert.equal((await call({action:'signin-start',...a,email:'boss@org.test'},NOW,{PUSH})).status,503,'off until the address and the mail key are set');
  let r=await call({action:'me',...a});assert.equal(r.d.me.mail,true);assert.equal(r.d.me.signedIn,'');assert.equal(r.d.me.admin,false);
  assert.equal((await call({action:'signin-start',...a,email:'nope'})).status,400);
  const stranger=await call({action:'signin-start',...a,email:'stranger@else.test'});assert.equal(stranger.status,200);assert.equal(mail.length,0,'no mail to an address that is not on the list');
  r=await call({action:'signin-start',...a,email:'BOSS@org.test'});assert.equal(r.status,200);assert.equal(r.d.message,stranger.d.message,'the answer does not give the list away');assert.equal(mail.length,1);
  assert.equal(mail[0].url,'https://api.resend.com/emails');assert.equal(mail[0].auth,'Bearer '+env.RESEND_API_KEY);assert.deepEqual(mail[0].to,['boss@org.test']);assert.match(mail[0].from,/signin@voyagercommand\.com/);
  const code=codeOf(),stored=[...kv.entries()].filter(([k])=>k.startsWith('ops-signin:'));assert.equal(stored.length,1);assert.ok(!stored[0][0].includes('boss')&&!stored[0][1].includes(code),'the code and the address are stored hashed');
  assert.equal((await call({action:'signin-start',...a,email:'boss@org.test'},NOW+5000)).status,429,'one code a minute');
  const wrong=code==='000000'?'111111':'000000';assert.equal((await call({action:'signin-check',...a,email:'boss@org.test',code:wrong})).status,403);assert.equal((await call({action:'signin-check',...a,email:'stranger@else.test',code})).status,403);
  assert.equal((await call({action:'signin-check',...a,email:'boss@org.test',code},NOW+11*60000)).status,403,'a code runs out after ten minutes');
  r=await call({action:'signin-check',...a,email:'boss@org.test',code},NOW+60000);assert.equal(r.status,200);assert.equal(r.d.me.signedIn,'admin');assert.equal(r.d.me.keyAdmin,true);assert.equal(r.d.me.email,'b…@org.test');
  assert.match(r.set,new RegExp('^'+COOKIE+'=[a-f0-9]{64}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict$'));assert.ok(!JSON.stringify(r.d).includes(jar[A.dev].split('=')[1]),'the session is only in the cookie');assert.ok(![...kv.keys()].some(k=>k.includes(jar[A.dev].split('=')[1])),'sessions are stored hashed');
  assert.equal((await call({action:'signin-check',...b,email:'boss@org.test',code},NOW+70000)).status,403,'a code works once');
  r=await call({action:'me',...a},NOW+86400000);assert.equal(r.d.me.keyAdmin,true,'the cookie keeps the admin signed in');assert.equal((await call({action:'me',...a},NOW+31*86400000)).d.me.admin,false,'for 30 days');
  r=await call({action:'lead-add',...a,target:'Bravo',email:'bravo@org.test'});assert.equal(r.status,200);assert.equal((await call({action:'history-import',...a,entries:[{date:'2026-05-24',type:'apex',crew:['Zed']}]})).d.imported,1);
  // five wrong tries throw the code away
  await call({action:'signin-start',...b,email:'bravo@org.test'},NOW+2*60000);const bc=codeOf(),bw=bc==='000000'?'111111':'000000';for(let i=0;i<5;i++)assert.equal((await call({action:'signin-check',...b,email:'bravo@org.test',code:bw},NOW+2*60000)).status,403);
  assert.equal((await call({action:'signin-check',...b,email:'bravo@org.test',code:bc},NOW+2*60000)).status,403);
  await call({action:'signin-start',...b,email:'bravo@org.test'},NOW+4*60000);r=await call({action:'signin-check',...b,email:'bravo@org.test',code:codeOf()},NOW+4*60000);assert.equal(r.d.me.signedIn,'lead');assert.equal(r.d.me.admin,true);assert.ok(r.d.me.record.entries,'leadership sees who was there');assert.equal(r.d.me.leads,undefined);
  assert.equal((await call({action:'lead-add',...b,target:'C',email:'c@org.test'})).status,403,'leadership cannot add leadership');
  await call({action:'lead-remove',...a,email:'bravo@org.test'});r=await call({action:'me',...b});assert.equal(r.d.me.admin,false,'taken off the list, the session stops counting');assert.equal(r.d.me.record.entries,undefined);
  r=await call({action:'signout',...a});assert.match(r.set,/Max-Age=0/);assert.equal(r.d.me.admin,false);jar[A.dev]=COOKIE+'='+'0'.repeat(64);assert.equal((await call({action:'me',...a})).d.me.admin,false,'a made-up cookie is nobody');
  mailOk=false;assert.equal((await call({action:'signin-start',...a,email:'boss@org.test'},NOW+3600000*3)).status,502);
  const open=await (await opsApi(new Request('https://x.test/api/ops'),env,NOW)).json();assert.ok(!JSON.stringify(open).includes('@'),'no address on the open board');
  let last=0;for(let i=0;i<14;i++)last=(await call({action:'signin-start',name:'Mallory',device:'e'.repeat(32),email:'m'+i+'@else.test'},NOW+7*3600000)).status;assert.equal(last,429,'a network gets a dozen tries a day');
});
test('the component inventory: the admin brings it in, leadership keeps the counts, members see what is held but not who holds it',async()=>{
  const r=inventoryRow({item:' FR-66 <b>',qty:'2',size:1,grade:'a',class:'Military',type:'shield generator',custodian:'MDA',location:'Levski',note:'Orphy x2'});
  assert.deepEqual([r.item,r.qty,r.size,r.grade,r.cls,r.type,r.custodian,r.location,r.note],['FR-66 b',2,1,'A','Military','Shield generator','MDA','Levski','Orphy x2']);assert.equal(inventoryRow({qty:3}),null);assert.equal(inventoryRow({item:'X',type:'made up',grade:'Z',qty:-4}).type,'Other');assert.equal(inventoryRow({item:'X',grade:'Z',qty:-4}).qty,0);
  const rows=[{item:'Bolide',qty:1,size:2,grade:'B',type:'Power plant',custodian:'MDA',location:'Levski'},{item:'Bolide',qty:5,size:2,grade:'B',type:'Power plant',custodian:'MDA',location:'Orb'},{item:'Bolide',qty:2,size:2,grade:'B',type:'Power plant',custodian:'MDA',location:'Orb'},{item:'Arctic',qty:4,size:2,grade:'C',type:'Cooler',note:'Atch x1'},{}];
  assert.equal(applyInventory(null,'inv-import',{rows},OFFICER,NOW).status,403);assert.ok(applyInventory(null,'inv-import',{rows:[{}]},ADMIN,NOW).error);
  let inv=applyInventory(null,'inv-import',{rows},ADMIN,NOW).inv;assert.deepEqual(inv.rows.map(x=>[x.item,x.location,x.qty]),[['Arctic','',4],['Bolide','Levski',1],['Bolide','Orb',7]],'the same line twice is added together');
  const id=inv.rows[2].id;assert.equal(applyInventory(inv,'inv-set',{id,qty:6},B,NOW).status,403);assert.equal(applyInventory(inv,'inv-set',{id:'nope',qty:6},OFFICER,NOW).status,404);
  inv=applyInventory(inv,'inv-set',{id,qty:6},OFFICER,NOW+1).inv;assert.equal(inv.rows[2].qty,6);assert.equal(inv.at,NOW+1);inv=applyInventory(inv,'inv-remove',{id:inv.rows[1].id},OFFICER,NOW).inv;assert.equal(inv.rows.length,2);
  assert.equal(applyInventory(inv,'inv-add',{item:'Glacier',qty:2},B,NOW).status,403);assert.ok(applyInventory(inv,'inv-add',{item:' ',qty:2},OFFICER,NOW).error);
  inv=applyInventory(inv,'inv-add',{item:'Glacier',qty:2,size:1,grade:'A',class:'Military',type:'Cooler',custodian:'Bravo',location:'Levski'},OFFICER,NOW).inv;assert.deepEqual(inv.rows.map(x=>x.item),['Arctic','Bolide','Glacier'],'a new line is filed in order');
  inv=applyInventory(inv,'inv-add',{item:'glacier',qty:3,size:1,grade:'A',class:'Military',type:'Cooler',custodian:'bravo',location:'levski',note:'second haul'},OFFICER,NOW).inv;assert.equal(inv.rows.length,3);assert.deepEqual([inv.rows[2].qty,inv.rows[2].note],[5,'second haul'],'adding the same component in the same place tops the line up');
  const gid=inv.rows[2].id;assert.equal(applyInventory(inv,'inv-edit',{id:gid,item:'Glacier',qty:1},B,NOW).status,403);assert.equal(applyInventory(inv,'inv-edit',{id:'nope',item:'Glacier'},OFFICER,NOW).status,404);assert.ok(applyInventory(inv,'inv-edit',{id:gid,item:''},OFFICER,NOW).error);
  assert.equal(applyInventory(inv,'inv-edit',{...inv.rows[0],class:inv.rows[0].cls,id:gid},OFFICER,NOW).status,409,'a change cannot land on another line');
  inv=applyInventory(inv,'inv-edit',{id:gid,item:'Glacier',qty:4,size:2,grade:'B',class:'Stealth',type:'Cooler',custodian:'Bravo',location:'Orb',note:'moved'},OFFICER,NOW).inv;const gl=inv.rows.find(x=>x.item==='Glacier');assert.deepEqual([gl.qty,gl.size,gl.grade,gl.cls,gl.location,gl.note],[4,2,'B','Stealth','Orb','moved']);assert.notEqual(gl.id,gid);
  inv=applyInventory(inv,'inv-remove',{id:gl.id},OFFICER,NOW).inv;
  const member=inventoryView(inv,B);assert.deepEqual(Object.keys(member.rows[0]),['id','item','qty','size','grade','cls','type']);assert.ok(!JSON.stringify(member.rows.map(({id,...x})=>x)).includes('Atch'));assert.equal(inventoryView(inv,OFFICER).rows[0].note,'Atch x1');assert.deepEqual(inventoryView(null,B),{at:0,rows:[]});
  const KEY='k'.repeat(24),kv=new Map([['freight',JSON.stringify(FREIGHT)],['freight-ships',JSON.stringify(SHIPS)]]),env={OPS_ADMIN_KEY:KEY,PUSH:{get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}};
  const call=async body=>{const x=await opsApi(new Request('https://voyager.test/api/ops',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),env,NOW);return {status:x.status,d:await x.json()};};
  const big=Array.from({length:120},(_,i)=>({item:'Part '+i,qty:1,size:1,grade:'C',type:'Cooler',custodian:'MDA',location:'Levski',note:'held for someone'}));
  assert.equal((await call({action:'inv-import',name:'Bravo',device:B.dev,rows:big})).status,403);let h=await call({action:'inv-import',name:'Alpha',device:A.dev,key:KEY,rows:big});assert.equal(h.status,200,'a whole sheet fits in one request');assert.equal(h.d.imported,120);assert.equal(h.d.me.inventory.rows[0].custodian,'MDA');
  h=await call({action:'me',name:'Bravo',device:B.dev});assert.equal(h.d.me.inventory.rows.length,120);assert.equal(h.d.me.inventory.rows[0].custodian,undefined);assert.ok(!JSON.stringify(h.d.me.inventory).includes('held for someone'));
  assert.equal((await call({action:'inv-add',name:'Bravo',device:B.dev,item:'Mine',qty:1})).status,403);h=await call({action:'inv-add',name:'Alpha',device:A.dev,key:KEY,item:'Aaa New',qty:2,type:'Ordnance'});assert.equal(h.d.me.inventory.rows.length,121);assert.equal(h.d.me.inventory.rows[0].item,'Aaa New');
  h=await call({action:'inv-edit',name:'Alpha',device:A.dev,key:KEY,id:h.d.me.inventory.rows[0].id,item:'Aaa New',qty:9,type:'Ordnance',location:'Ruin'});assert.deepEqual([h.d.me.inventory.rows[0].qty,h.d.me.inventory.rows[0].location],[9,'Ruin']);
  const open=await (await opsApi(new Request('https://voyager.test/api/ops'),env,NOW)).json();assert.ok(!JSON.stringify(open).includes('Part 1'),'the inventory is not on the open board');
});
test('the fleet register: leadership records who owns what; members see ships and counts, never owners',async()=>{
  assert.deepEqual(registerRow({owner:' Bravo <b>',ship:'Perseus',n:'2',seen:'25 Nov 2026',note:'by shape'}),{id:'bravo b|perseus',owner:'Bravo b',ship:'Perseus',n:2,seen:'25 Nov 2026',note:'by shape'});assert.equal(registerRow({owner:'X'}),null);assert.equal(registerRow({ship:'X'}),null);assert.equal(registerRow({owner:'X',ship:'Y'}).n,1);
  const rows=[{owner:'Alpha',ship:'Perseus'},{owner:'Bravo',ship:'Perseus',n:2},{owner:'Bravo',ship:'Pitbull',n:3},{owner:'Bravo',ship:'Pitbull'},{ship:'nobody'}];
  assert.equal(applyRegister(null,'reg-import',{rows},OFFICER,NOW).status,403);assert.ok(applyRegister(null,'reg-import',{rows:[{}]},ADMIN,NOW).error);
  let reg=applyRegister(null,'reg-import',{rows},ADMIN,NOW).reg;assert.deepEqual(reg.rows.map(r=>[r.ship,r.owner,r.n]),[['Perseus','Alpha',1],['Perseus','Bravo',2],['Pitbull','Bravo',4]]);
  reg=applyRegister(reg,'reg-import',{keep:true,rows:[{owner:'bravo',ship:'Galaxy'},{owner:'Charlie',ship:'Polaris'}]},ADMIN,NOW).reg;assert.deepEqual(reg.rows.map(r=>[r.ship,r.owner]),[['Galaxy','bravo'],['Perseus','Alpha'],['Polaris','Charlie']],'an update replaces only the owners in the file');
  assert.equal(applyRegister(reg,'reg-add',{owner:'Alpha',ship:'Hermes'},B,NOW).status,403);assert.ok(applyRegister(reg,'reg-add',{owner:'Alpha'},OFFICER,NOW).error);
  reg=applyRegister(reg,'reg-add',{owner:'Alpha',ship:'Hermes',n:2},OFFICER,NOW).reg;reg=applyRegister(reg,'reg-add',{owner:'alpha',ship:'hermes'},OFFICER,NOW).reg;const h=reg.rows.find(r=>r.ship==='Hermes');assert.equal(h.n,3,'the same ship for the same owner is added up');
  reg=applyRegister(reg,'reg-set',{id:h.id,n:1},OFFICER,NOW).reg;assert.equal(reg.rows.find(r=>r.ship==='Hermes').n,1);assert.equal(applyRegister(reg,'reg-set',{id:'nope',n:1},OFFICER,NOW).status,404);assert.equal(applyRegister(reg,'reg-remove',{id:h.id},B,NOW).status,403);
  reg=applyRegister(reg,'reg-remove',{id:h.id},OFFICER,NOW).reg;assert.equal(reg.rows.length,3);
  // a member keeps their own entry (from Voyager Hangar): only their rows change, and an empty list takes them off
  let mineReg=applyRegister(reg,'reg-mine',{ships:[{ship:'Vulture',n:2},{ship:'vulture'},{ship:''},{ship:'Hull C'}]},B,NOW).reg;assert.deepEqual(mineReg.rows.filter(r=>r.owner==='Bravo').map(r=>[r.ship,r.n,r.note]),[['Hull C',1,'Listed by the member'],['Vulture',3,'Listed by the member']]);
  assert.equal(mineReg.rows.filter(r=>r.owner!=='Bravo').length,2,'the old bravo rows are replaced, everyone else is untouched');assert.match(mineReg.rows.find(r=>r.owner==='Bravo').seen,/^\d{1,2} \w{3} \d{4}$/);
  assert.deepEqual(myRegister(mineReg,B),[{ship:'Hull C',n:1},{ship:'Vulture',n:3}]);assert.deepEqual(myRegister(mineReg,{name:'Nobody'}),[]);
  assert.equal(applyRegister(mineReg,'reg-mine',{ships:[]},B,NOW).reg.rows.some(r=>r.owner==='Bravo'),false);assert.equal(applyRegister(mineReg,'reg-mine',{ships:Array.from({length:400},(_,i)=>({ship:'S'+i}))},B,NOW).reg.rows.filter(r=>r.owner==='Bravo').length,150,'150 ships a member at most');
  const member=registerView(reg,B),lead=registerView(reg,OFFICER);assert.equal(member.rows,undefined);assert.equal(member.owners,3);assert.deepEqual(member.ships.map(x=>[x.ship,x.n,x.owners]),[['Galaxy',1,1],['Perseus',1,1],['Polaris',1,1]]);assert.ok(!JSON.stringify(member).includes('Charlie'));assert.equal(lead.rows.length,3);assert.deepEqual(registerView(null,B),{at:0,ships:[],owners:0});
  const KEY='k'.repeat(24),kv=new Map([['freight',JSON.stringify(FREIGHT)],['freight-ships',JSON.stringify(SHIPS)]]),env={OPS_ADMIN_KEY:KEY,PUSH:{get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}};
  const call=async body=>{const x=await opsApi(new Request('https://voyager.test/api/ops',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),env,NOW);return {status:x.status,d:await x.json()};};
  const big=Array.from({length:400},(_,i)=>({owner:'Member '+(i%17),ship:'Ship '+i,n:1,seen:'25 Nov 2026'}));
  assert.equal((await call({action:'reg-import',name:'Bravo',device:B.dev,rows:big})).status,403);let r=await call({action:'reg-import',name:'Alpha',device:A.dev,key:KEY,rows:big});assert.equal(r.status,200,'a whole fleet list fits in one request');assert.equal(r.d.imported,400);assert.equal(r.d.me.register.rows.length,400);
  r=await call({action:'me',name:'Bravo',device:B.dev});assert.equal(r.d.me.register.ships.length,400);assert.equal(r.d.me.register.rows,undefined);assert.ok(!JSON.stringify(r.d.me.register).includes('Member 3'));
  r=await call({action:'reg-mine',name:'Bravo',device:B.dev,ships:[{ship:'Perseus',n:1},{ship:'Pitbull',n:4}]});assert.equal(r.status,200);assert.deepEqual(r.d.me.myRegister,[{ship:'Perseus',n:1},{ship:'Pitbull',n:4}]);assert.equal(r.d.me.register.rows,undefined);
  r=await call({action:'me',name:'Alpha',device:A.dev,key:KEY});assert.equal(r.d.me.register.rows.filter(x=>x.owner==='Bravo').length,2,'leadership sees the member\'s own entry');assert.deepEqual(r.d.me.myRegister,[]);
  const open=await (await opsApi(new Request('https://voyager.test/api/ops'),env,NOW)).json();assert.ok(!JSON.stringify(open).includes('Ship 12'),'the register is not on the open board');
});
test('the org calendar: leadership schedules, members take one role each, Discord hears once and is reminded once',async()=>{
  const at=NOW+2*86400000;assert.equal(applyEvents([],'event-add',{title:'Worm',at},B,NOW).status,403);assert.ok(applyEvents([],'event-add',{at},OFFICER,NOW).error);assert.ok(applyEvents([],'event-add',{title:'x',at:'never'},OFFICER,NOW).error);assert.ok(applyEvents([],'event-add',{title:'x',at:NOW+200*86400000},OFFICER,NOW).error);
  let r=applyEvents([],'event-add',{type:'apex',at:new Date(at).toISOString(),roles:['Lead',' Gunner <b>','Gunner',''],note:'Bring armour'},OFFICER,NOW),ev=r.event;assert.equal(ev.title,'Apex valakkar hunt');assert.deepEqual(ev.slots.map(sl=>sl.role),['Lead','Gunner b','Gunner']);assert.equal(ev.at,at);
  assert.equal(applyEvents([],'event-add',{title:'Open night',at},OFFICER,NOW).event.slots.length,8,'no roles given: eight crew places');
  let evs=r.events;evs=applyEvents(evs,'event-join',{id:ev.id,slot:1},B,NOW).events;assert.equal(evs[0].slots[1].name,'Bravo');assert.equal(applyEvents(evs,'event-join',{id:ev.id,slot:1},A,NOW).status,409);assert.equal(applyEvents(evs,'event-join',{id:ev.id,slot:9},A,NOW).status,404);
  evs=applyEvents(evs,'event-join',{id:ev.id,slot:2},B,NOW).events;assert.deepEqual(evs[0].slots.map(sl=>sl.name),['','','Bravo'],'taking another role gives up the first');
  const view=eventsView(evs,NOW);assert.deepEqual(Object.keys(view[0].slots[2]),['role','name']);assert.ok(!JSON.stringify(view).includes(B.dev));
  assert.match(eventLine(evs[0],'https://x.test'),/^\*\*Operation scheduled:\*\* Apex valakkar hunt, <t:\d+:F>\. 1 of 3 signed up, 2 roles open\. Sign up: https:\/\/x\.test\/#ops$/);
  evs=applyEvents(evs,'event-leave',{id:ev.id},B,NOW).events;assert.ok(evs[0].slots.every(sl=>!sl.name));assert.equal(applyEvents(evs,'event-cancel',{id:ev.id},B,NOW).status,403);assert.equal(applyEvents(evs,'event-cancel',{id:ev.id},OFFICER,NOW).events.length,0);
  assert.equal(eventsView(evs,at+7*3600000).length,0,'an operation drops off the calendar six hours after it starts');assert.equal(applyEvents(evs,'event-join',{id:ev.id,slot:0},A,at+2*3600000).status,409);
  const kv=new Map([['ops-events',JSON.stringify(evs)]]),sent=[],env={DISCORD_WEBHOOK:'https://discord.com/api/webhooks/1/x',PUSH:{get:async(k,t)=>{const v=kv.get(k);return v===undefined?null:t==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}},f=async(u,i)=>{sent.push(JSON.parse(i.body).content);return {ok:true};};
  assert.equal(await eventReminders(env,NOW,f),0,'not yet');assert.equal(await eventReminders(env,at-30*60000,f),1);assert.match(sent[0],/starting soon/);assert.equal(await eventReminders(env,at-20*60000,f),0,'reminded once');assert.equal(await eventReminders({PUSH:env.PUSH},at-30*60000,f),0);
});
test('the contract board: post, take, finish, pay and confirm, each step by the right member',()=>{
  assert.ok(applyContracts([],'con-post',{title:'',pay:5},A,NOW).error);assert.ok(applyContracts([],'con-post',{title:'Escort',pay:0},A,NOW).error);
  let r=applyContracts([],'con-post',{kind:'escort',title:'Cover a Hull C <b>',pay:'180000',when:'tonight'},A,NOW),c=r.contract,list=r.contracts;assert.deepEqual([c.kind,c.title,c.pay,c.state],['Escort','Cover a Hull C b',180000,'open']);
  assert.equal(applyContracts(list,'con-take',{id:c.id},A,NOW).status,409,'not your own');list=applyContracts(list,'con-take',{id:c.id},B,NOW).contracts;assert.equal(applyContracts(list,'con-take',{id:c.id},OFFICER,NOW).status,409);
  assert.equal(applyContracts(list,'con-done',{id:c.id},A,NOW).status,403);assert.equal(applyContracts(list,'con-sent',{id:c.id},A,NOW).status,403,'not before it is done');
  assert.equal(applyContracts(applyContracts(list,'con-drop',{id:c.id},B,NOW).contracts,'con-take',{id:c.id},{name:'Charlie',dev:'c'.repeat(32)},NOW).contracts[0].taker.name,'Charlie','handed back, another member can take it');
  list=applyContracts(list,'con-done',{id:c.id},B,NOW).contracts;assert.equal(applyContracts(list,'con-cancel',{id:c.id},A,NOW).status,409,'a finished job is settled, not cancelled');assert.equal(applyContracts(list,'con-confirm',{id:c.id},B,NOW).status,403);
  list=applyContracts(list,'con-sent',{id:c.id},A,NOW).contracts;assert.equal(applyContracts(list,'con-confirm',{id:c.id},A,NOW).status,403);list=applyContracts(list,'con-confirm',{id:c.id},B,NOW+5).contracts;assert.equal(list[0].state,'paid');
  const va=contractsView(list,A,NOW+10),vb=contractsView(list,B,NOW+10),vo=contractsView(list,{name:'Charlie',dev:'c'.repeat(32)},NOW+10);assert.equal(va[0].mine,'poster');assert.equal(vb[0].mine,'taker');assert.equal(vo[0].mine,'');assert.ok(!JSON.stringify(vo).includes(A.dev));assert.equal(contractsView(list,A,NOW+8*86400000).length,0,'a settled job drops off after a week');
  let many=[];for(let i=0;i<3;i++)many=applyContracts(many,'con-post',{title:'Job '+i,pay:1},A,NOW+i).contracts;assert.equal(applyContracts(many,'con-post',{title:'One more',pay:1},A,NOW+9).status,409,'three running at most');
  assert.equal(applyContracts(many,'con-cancel',{id:many[0].id},B,NOW).status,403);assert.equal(applyContracts(many,'con-cancel',{id:many[0].id},OFFICER,NOW).contracts[0].state,'cancelled','leadership can cancel');assert.equal(applyContracts(many,'con-take',{id:'nope'},B,NOW).status,404);
});
test('parts requests: a member asks, leadership decides, and handing over takes one off the inventory',()=>{
  const inv=applyInventory(null,'inv-import',{rows:[{item:'FR-76',qty:1,size:2,grade:'A',class:'Military',type:'Shield generator',custodian:'MDA',location:'Levski'},{item:'Polar',qty:8,size:1,grade:'B',type:'Cooler'},{item:'JS-500',qty:0,size:3,grade:'A',type:'Power plant'}]},ADMIN,NOW).inv,id=n=>inv.rows.find(r=>r.item===n).id;
  assert.equal(applyParts([],inv,'part-ask',{inv:'nope'},B,NOW).status,404);assert.equal(applyParts([],inv,'part-ask',{inv:id('JS-500')},B,NOW).status,409,'none held');
  let r=applyParts([],inv,'part-ask',{inv:id('FR-76'),ship:'Paladin <i>',why:'Strike group'},B,NOW),parts=r.parts,p=parts[0];assert.deepEqual([p.item,p.spec,p.ship,p.state],['FR-76','Shield generator · size 2 · grade A','Paladin i','new']);
  assert.equal(applyParts(parts,inv,'part-ask',{inv:id('FR-76')},B,NOW).status,409,'not the same one twice');parts=applyParts(parts,inv,'part-ask',{inv:id('Polar')},B,NOW+1).parts;assert.equal(applyParts(parts,inv,'part-ask',{inv:id('Polar')},B,NOW+2).status,409,'two open at most');
  assert.equal(applyParts(parts,inv,'part-approve',{id:p.id},B,NOW).status,403);assert.equal(applyParts(parts,inv,'part-handed',{id:p.id},OFFICER,NOW).status,409,'approve first');
  parts=applyParts(parts,inv,'part-approve',{id:p.id},OFFICER,NOW).parts;assert.equal(applyParts(parts,inv,'part-ask',{inv:id('FR-76')},A,NOW).status,409,'the only one is spoken for');assert.equal(applyParts(parts,inv,'part-approve',{id:p.id},OFFICER,NOW).status,409);
  r=applyParts(parts,inv,'part-handed',{id:p.id},OFFICER,NOW+9);assert.equal(r.inv.rows.find(x=>x.item==='FR-76').qty,0);assert.equal(r.parts.find(x=>x.id===p.id).state,'handed');assert.equal(inv.rows.find(x=>x.item==='FR-76').qty,1,'the old inventory is not changed in place');
  const polar=parts.find(x=>x.item==='Polar');assert.equal(applyParts(r.parts,r.inv,'part-cancel',{id:polar.id},A,NOW).status,403);assert.equal(applyParts(r.parts,r.inv,'part-cancel',{id:polar.id},B,NOW).parts.length,1);assert.equal(applyParts(r.parts,r.inv,'part-decline',{id:polar.id},OFFICER,NOW).parts.find(x=>x.id===polar.id).state,'declined');
  const lead=partsView(r.parts,OFFICER),mine=partsView(r.parts,B),other=partsView(r.parts,A);assert.equal(lead.open.length,1);assert.equal(lead.done.length,1);assert.equal(lead.done[0].by,'Bravo');assert.equal(mine.open.length,1);assert.equal(mine.open[0].mine,true);assert.deepEqual([other.open.length,other.done.length,other.waiting],[0,0,1],'another member sees only how many are waiting');assert.ok(!JSON.stringify(lead).includes(B.dev));
});
test('/api/ops carries the calendar, contracts and parts requests to the right people',async()=>{
  const KEY='k'.repeat(24),kv=new Map([['freight',JSON.stringify(FREIGHT)],['freight-ships',JSON.stringify(SHIPS)]]),said=[],env={OPS_ADMIN_KEY:KEY,DISCORD_WEBHOOK:'https://discord.com/api/webhooks/1/x',PUSH:{get:async(k,type)=>{const v=kv.get(k);return v===undefined?null:type==='json'?JSON.parse(v):v;},put:async(k,v)=>{kv.set(k,v);}}};
  const call=async body=>{const x=await opsApi(new Request('https://voyager.test/api/ops',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),env,NOW,async(u,i)=>{said.push(JSON.parse(i.body).content);return {ok:true};});return {status:x.status,d:await x.json()};};
  const a={name:'Alpha',device:A.dev,key:KEY},b={name:'Bravo',device:B.dev};
  assert.equal((await call({action:'event-add',...b,title:'Worm',at:NOW+86400000})).status,403);let r=await call({action:'event-add',...a,title:'Worm night',at:NOW+86400000,roles:['Lead','Gunner']});assert.equal(r.status,200);assert.equal(r.d.events.length,1);assert.match(said[0],/Operation scheduled:\*\* Worm night/);
  r=await call({action:'event-join',...b,id:r.d.events[0].id,slot:1});assert.equal(r.d.events[0].slots[1].name,'Bravo');const open=await (await opsApi(new Request('https://voyager.test/api/ops'),env,NOW)).json();assert.equal(open.events[0].slots[1].name,'Bravo');assert.ok(open.contractKinds.includes('Escort'));assert.equal(open.contracts,undefined);
  r=await call({action:'con-post',...b,kind:'Hauling',title:'Move 96 SCU',pay:120000});assert.equal(r.d.me.contracts[0].mine,'poster');assert.match(said[1],/Contract posted:\*\* Hauling, Move 96 SCU\. Pays 120,000 aUEC/);r=await call({action:'con-take',...a,id:r.d.me.contracts[0].id});assert.equal(r.d.me.contracts[0].mine,'taker');
  await call({action:'inv-import',...a,rows:[{item:'Polar',qty:2,size:1,grade:'B',type:'Cooler'}]});r=await call({action:'me',...b});const inv=r.d.me.inventory.rows[0].id;r=await call({action:'part-ask',...b,inv,ship:'Arrow'});assert.equal(r.d.me.parts.open.length,1);
  r=await call({action:'me',...a});const pid=r.d.me.parts.open[0].id;assert.equal(r.d.me.parts.open[0].by,'Bravo');await call({action:'part-approve',...a,id:pid});r=await call({action:'part-handed',...a,id:pid});assert.equal(r.d.me.inventory.rows[0].qty,1);assert.equal(r.d.me.parts.done[0].state,'handed');
});
