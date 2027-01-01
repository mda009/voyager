import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {lostCredits,scanLost,LostCredit,LOST_REASON} from '../local/lost-credit.mjs';

// the two cases from the ledger of 1 January 2027, and the three that were fine
const T=Date.UTC(2027,0,1,0,8,3),mv=(s,seq,before,delta)=>({at:T+s*1000,seq,before,after:before+delta,delta});
const lost3000=[mv(-600,1,13194,1),mv(0,2,13480,-3000),mv(0,3,13195,3000),mv(0,4,13195,285),mv(90,5,10480,1)];           // the tier price vanished, the purchase still took it
const lost265=[mv(-600,1,726,1),mv(0,2,727,265),mv(0,3,727,3000),mv(14,4,3727,-3000),mv(28,5,727,1000),mv(90,6,1727,1)];   // the sub reward vanished
const fine=[mv(-600,1,683,1),mv(0,2,684,1200),mv(2,3,1884,255),mv(2,4,2139,-1200),mv(90,5,939,1)];                         // chained properly
const purchase=[mv(-600,1,2896,1),mv(0,2,2897,-1200),mv(5,3,1697,1)];                                                       // a tier bought with points
const pending=[mv(-600,1,13194,1),mv(0,2,13480,-3000),mv(0,3,13195,3000),mv(0,4,13195,285)];                                // nothing after it yet

test('3.24.3 a credit lost when two payments landed together is found from the ledger sums',()=>{
  assert.deepEqual(lostCredits(lost3000).map(e=>[e.lost,e.price,e.base,e.expected,e.actual]),[[3000,3000,13195,13480,10480]]);
  assert.deepEqual(lostCredits(lost265).map(e=>[e.lost,e.price]),[[265,3000]]);
  for(const ok of [fine,purchase,pending])assert.deepEqual(lostCredits(ok),[]);
  // a member who simply ended higher (a double credit) is not this module's business, and a shortfall that is no credit's size is left alone
  assert.deepEqual(lostCredits([mv(-600,1,99,1),mv(0,2,100,3000),mv(0,3,100,300),mv(60,4,3400,1)]),[]);
  assert.deepEqual(lostCredits([mv(-600,1,99,1),mv(0,2,100,3000),mv(0,3,100,300),mv(60,4,3000,1)]),[]);
  // after the repayment the same ledger owes nothing more by the sums (the record decides, see below)
  assert.deepEqual(lostCredits([...lost3000,mv(600,6,10481,3000),mv(700,7,13481,1)]).map(e=>e.lost),[3000]);
});

test('3.24.3 lost credits are paid back once through the ledger, lifetime follows, a second look pays nothing',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'voyager-lost-')),folder=join(dir,'ledger'),dataDir=join(dir,'data');await (await import('node:fs/promises')).mkdir(folder);
  const line=(key,name,m,label='')=>JSON.stringify({kind:'movement',key,name,beforePoints:m.before,afterPoints:m.after,delta:m.delta,seq:m.seq,at:m.at,actionLabel:label});
  const file=join(folder,'ledger-2027-01-01.jsonl'),rows=[...lost3000.map(m=>line('twitch:1','NebulaKnight',m)),...lost265.map(m=>line('twitch:2','AuroraFox',{...m,seq:m.seq+100})),...fine.map(m=>line('twitch:3','StarlingVex',{...m,seq:m.seq+200})),
    line('twitch:9','mdavoyagergold',mv(0,900,100,3000)),'{"kind":"label","key":"twitch:1"}','not json'];
  await writeFile(file,rows.join('\n')+'\n');await writeFile(join(folder,'ledger-2026-12-01.jsonl'),line('twitch:4','OldCase',lost3000[1])+'\n'); // before the first stream checked
  const now=()=>Date.UTC(2027,0,1,10),scan=await scanLost(folder,{now:now()});assert.deepEqual(Object.keys(scan.members).sort(),['twitch:1','twitch:2']);assert.equal(scan.files,1);
  const calls=[],life=[];let n=0;
  const fix=await new LostCredit({dataDir,folder,now,call:async(op,a)=>{calls.push([op,a.adminUserKey||a.adminPlanId,a.adminDelta||'',a.adminReason||'']);return op==='admin_preview'?{planId:'p'+(++n)}:{ok:true};},lifetime:(k,a)=>life.push([k,a])}).load();
  const plan=await fix.plan();assert.deepEqual(plan.rows.map(r=>[r.name,r.lost,r.owed]),[['NebulaKnight',3000,3000],['AuroraFox',265,265]]);assert.equal(plan.toPay,3265);
  const out=await fix.apply();assert.equal(out.last.paid,3265);assert.equal(out.last.members,2);
  assert.deepEqual(calls.filter(c=>c[0]==='admin_preview').map(c=>c.slice(1)),[['twitch:1','3000',LOST_REASON],['twitch:2','265',LOST_REASON]]);assert.equal(calls.filter(c=>c[0]==='admin_apply').length,2);
  assert.deepEqual(life,[['twitch:1',3000],['twitch:2',265]]);
  const saved=JSON.parse(await readFile(join(dataDir,'lost-credit.json'),'utf8'));assert.deepEqual([saved.done['twitch:1'].paid,saved.done['twitch:1'].lifetime],[3000,3000]);
  const again=await (await new LostCredit({dataDir,folder,now,call:async()=>{throw new Error('should not be called');},lifetime:()=>{throw new Error('no');}}).load()).apply();assert.equal(again.last.paid,0);
  // the record is gone but the ledger shows the repayment: still nothing to pay
  await writeFile(file,[...rows,line('twitch:1','NebulaKnight',mv(600,50,10481,3000),'Voyager control / '+LOST_REASON)].join('\n')+'\n');
  const fresh=await new LostCredit({dataDir:join(dir,'other'),folder,now}).load(),p2=await fresh.plan();assert.deepEqual(p2.rows.map(r=>[r.name,r.owed]).sort(),[['AuroraFox',265],['NebulaKnight',0]]);
  // Streamer.bot not answering: nothing recorded, so it is tried again later
  const down=await new LostCredit({dataDir:join(dir,'down'),folder,now,call:async()=>{throw new Error('Not connected.');}}).load(),r3=await down.apply();assert.equal(r3.last.paid,0);assert.equal(r3.last.failed,1);assert.equal((await down.plan()).toPay,265);
});
