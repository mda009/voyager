import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,readFile,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {BackPay,BACK_PAY_MAX} from '../local/back-pay.mjs';

test('3.26.1 back-pay: a file dropped in the data folder is paid once and never twice',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'vbackpay-'));const calls=[];let fail='';
  await writeFile(join(dir,'back-pay.json'),JSON.stringify({schema:1,grants:[{id:'fw-1',key:'twitch:1',name:'NebulaKnight',amount:160,reason:'first words missed on 16 streams',addedAt:5},{id:'bad',key:'nobody',amount:10,reason:'x'},{id:'big',key:'twitch:2',amount:BACK_PAY_MAX+1,reason:'x'},{id:'neg',key:'twitch:2',amount:-5,reason:'x'}]}));
  const call=async(op,a)=>{calls.push([op,a]);if(fail===op)throw new Error('Could not run the action');return op==='admin_preview'?{planId:'p'+calls.length}:{ok:true};};
  const bp=await new BackPay({dataDir:dir,call,now:()=>1000}).load();
  assert.equal(bp.grants.length,1,'only a well-formed addition is kept');assert.equal(bp.view().waiting,160);
  fail='admin_preview';assert.deepEqual(await bp.pay(),{paid:0,failed:1});assert.equal(bp.view().grants[0].state,'waiting','a failed preview changes nothing and is tried again');
  fail='';assert.deepEqual(await bp.pay(),{paid:160,failed:0});
  const [op,a]=calls.find(c=>c[0]==='admin_preview'&&c[1].adminDelta==='160');assert.equal(op,'admin_preview');assert.equal(a.adminUserKey,'twitch:1');assert.equal(a.adminTask,'points');assert.equal(a.adminReason,'Back-pay: first words missed on 16 streams');
  assert.equal(bp.view().grants[0].state,'paid');const n=calls.length;assert.deepEqual(await bp.pay(),{paid:0,failed:0});assert.equal(calls.length,n,'nothing is sent again');
  const again=await new BackPay({dataDir:dir,call,now:()=>2000}).load();assert.equal(again.view().grants[0].state,'paid');assert.equal(again.pending().length,0);
  // an apply that fails leaves the payment unconfirmed and it is not retried by itself
  await again.add({id:'fw-2',key:'kick:3',name:'StarlingVex',amount:10,reason:'test'});await assert.rejects(()=>again.add({id:'fw-2',key:'kick:3',amount:10,reason:'test'}),/already/);await assert.rejects(()=>again.add({id:'fw-3',key:'kick:3',amount:10,reason:''}),/what the back-pay is for/);
  fail='admin_apply';assert.deepEqual(await again.pay(),{paid:0,failed:1});assert.equal(again.view().grants[1].state,'unconfirmed');fail='';const m=calls.length;await again.pay();assert.equal(calls.length,m);
  assert.equal(JSON.parse(await readFile(join(dir,'back-pay.json'),'utf8')).grants.length,2);
  const server=await readFile(new URL('../local/server.mjs',import.meta.url),'utf8');assert.match(server,/\/api\/points\/back-pay'\)\{if\(input\?\.confirm!=='QUEUE'\)/);assert.match(server,/ticks%50===41\)void backPayAuto\(\)/);
});
