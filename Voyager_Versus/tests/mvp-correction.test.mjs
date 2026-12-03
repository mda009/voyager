import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,appendFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {MvpCorrection,scanLedger,overpaidOf,REASON} from '../local/mvp-correction.mjs';

const mv=(key,name,delta,label,at)=>JSON.stringify({kind:'movement',key,name,platform:'twitch',delta,actionLabel:label,at})+'\n';
const MVP=(dmg)=>'Voyager control / Voyager Dreadnought: The Dreadnought MVP · '+dmg+' damage (Invalid Date)';
async function ledger(){
  const dir=await mkdtemp(join(tmpdir(),'voyager-ledger-'));let a='﻿',b='';
  for(let i=0;i<5;i++)a+=mv('twitch:1','NebulaKnight',25,MVP('900'),1000+i);          // an early 25-point bonus paid 5 times
  for(let i=0;i<40;i++)b+=mv('twitch:1','NebulaKnight',50,MVP('1,770'),2000+i);       // a 50-point bonus paid 40 times
  for(let i=0;i<10;i++)b+=mv('twitch:2','OrbitOtter',50,MVP('3,010'),3000+i);
  b+=mv('twitch:3','AuroraFox',50,MVP('2,200'),4000);                                  // paid once: nothing wrong
  b+=mv('twitch:1','NebulaKnight',100,'Voyager control / Voyager Dreadnought: The Dreadnought defeated (11/22/2026)',4100); // a victory payment is not an MVP bonus
  b+=mv('twitch:2','OrbitOtter',50,'Voyager control / Battleship MVP (Game MVP)',4200);                                    // nor is another game's MVP
  b+='{"kind":"label","key":"twitch:1","label":{"actionLabel":"'+MVP('1,770')+'"}}\nnot json MVP "movement"\n';
  await writeFile(join(dir,'ledger-2026-11-12.jsonl'),a);await writeFile(join(dir,'ledger-2026-12-03.jsonl'),b);
  await writeFile(join(dir,'ledger-2026-10-01.jsonl'),mv('twitch:9','Old',50,MVP('1'),1)+mv('twitch:9','Old',50,MVP('1'),2));     // before the fault existed
  await writeFile(join(dir,'checkpoint.json'),'{}');return dir;
}
test('the ledger scan counts only repeated Dreadnought MVP bonuses, leaving one payment per win',async()=>{
  const s=await scanLedger(await ledger());assert.deepEqual(Object.keys(s.members).sort(),['twitch:1','twitch:2','twitch:3']);assert.equal(s.files,2);
  assert.equal(overpaidOf(s.members['twitch:1']),5*25-25+40*50-50);assert.equal(overpaidOf(s.members['twitch:2']),450);assert.equal(overpaidOf(s.members['twitch:3']),0);
  await assert.rejects(()=>scanLedger(''),/not found/);await assert.rejects(()=>scanLedger('/no/such/folder'),/could not be read/);
});
test('one click takes back exactly the overpaid points, stops at a zero balance, corrects lifetime, and never takes twice',async()=>{
  const folder=await ledger(),sent=[],life=[];let now=5e6;const bal={'twitch:1':{name:'NebulaKnight',balance:9000},'twitch:2':{name:'OrbitOtter',balance:300},'twitch:3':{name:'AuroraFox',balance:50}};
  const make=async dataDir=>new MvpCorrection({dataDir,folder,balances:()=>bal,now:()=>now,lifetime:(k,a)=>life.push([k,a]),call:async(op,a)=>{sent.push([op,a.adminUserKey||a.adminPlanId,a.adminDelta,a.adminReason]);
    if(op==='admin_apply'){const key=a.adminPlanId.slice(5),d=pending[key];bal[key].balance+=d;await appendFile(join(folder,'ledger-2026-12-03.jsonl'),mv(key,bal[key].name,d,'Voyager control / '+REASON+' (x)',now));return {ok:true};}
    pending[a.adminUserKey]=Number(a.adminDelta);return {ok:true,planId:'plan-'+a.adminUserKey};}}).load();
  const pending={},dataDir=await mkdtemp(join(tmpdir(),'voyager-fix-')),c=await make(dataDir);
  let p=await c.plan();assert.deepEqual(p.rows.map(r=>[r.name,r.overpaid,r.take,r.spent,r.after]),[['NebulaKnight',2050,2050,0,6950],['OrbitOtter',450,300,150,0]]);assert.equal(p.total,2500);assert.equal(p.toTake,2350);assert.equal(p.spent,150);
  const r=await c.apply({lifetime:true});assert.equal(r.last.took,2350);assert.equal(r.last.spent,150);assert.equal(r.last.failed,0);
  assert.deepEqual(sent.filter(x=>x[0]==='admin_preview').map(x=>[x[1],x[2]]),[['twitch:1','-2050'],['twitch:2','-300']]);assert.match(sent[0][3],/Correction: repeated Dreadnought MVP bonus \(45 payments for 2 MVP wins\)/);
  assert.deepEqual(life,[['twitch:1',2050],['twitch:2',450]],'lifetime comes down by the full overpaid amount');assert.equal(bal['twitch:1'].balance,6950);assert.equal(bal['twitch:2'].balance,0);
  // Again, later, from a fresh start and with more points earned since: nothing more is taken, nothing is chased.
  bal['twitch:2'].balance=900;sent.length=0;life.length=0;const again=await make(dataDir);p=await again.plan();assert.equal(p.toTake,0);assert.equal(p.lifetimeLeft,0);assert.equal(p.alreadyTaken,2350);
  assert.equal((await again.apply({lifetime:true})).last.took,0);assert.equal(sent.length,0);assert.equal(life.length,0);
  // Even with this app's own record lost, the ledger's entries stop a second removal.
  const lost=await make(await mkdtemp(join(tmpdir(),'voyager-fix2-')));p=await lost.plan();assert.equal(p.rows.find(x=>x.key==='twitch:1').take,0);
});
test('a refused removal is reported and can be run again; a dead connection stops the run',async()=>{
  const folder=await ledger(),bal={'twitch:1':{name:'NebulaKnight',balance:9000},'twitch:2':{name:'OrbitOtter',balance:900}};let mode='refuse';
  const c=await new MvpCorrection({dataDir:await mkdtemp(join(tmpdir(),'voyager-fix3-')),folder,balances:()=>bal,call:async(op)=>{if(mode==='dead')throw new Error('No answer from the Points Ledger in 12 s.');if(op==='admin_apply'&&mode==='refuse')throw new Error('The adjustment would leave a negative or unsupported balance.');return {ok:true,planId:'p'};}}).load();
  let r=await c.apply();assert.equal(r.last.failed,2);assert.equal(r.last.took,0);assert.equal((await c.plan()).toTake,2500,'still to do');
  mode='dead';r=await c.apply();assert.equal(r.results.length,1,'stopped at the first');mode='ok';r=await c.apply();assert.equal(r.last.took,2500);
});

test('ranks and the promotions list follow the corrected lifetime points; a rank-only run needs no ledger call',async()=>{
  const folder=await ledger(),calls=[],settled=[];const bal={'twitch:1':{name:'NebulaKnight',balance:9000},'twitch:2':{name:'OrbitOtter',balance:300}};
  const ranks={preview:adjust=>{calls.push(adjust);return [{key:'twitch:1',name:'NebulaKnight',from:5,to:4,fromName:'Commander',toName:'Lieutenant Commander'},{key:'twitch:7',name:'CometCass',from:8,to:9,fromName:'Rear Admiral',toName:'Vice Admiral'}];},
    settle:(keys,o)=>{settled.push([keys.slice().sort(),o]);return {changes:[{key:'twitch:1',name:'NebulaKnight',from:5,to:4,fromName:'Commander',toName:'Lieutenant Commander'}],removedPromotions:2};}};
  const c=await new MvpCorrection({dataDir:await mkdtemp(join(tmpdir(),'voyager-fix3-')),folder,balances:()=>bal,ranks,lifetime:()=>{},call:async(op,a)=>op==='admin_preview'?{ok:true,planId:'p'}:{ok:true}}).load();
  let p=await c.plan();assert.deepEqual(calls[0],{'twitch:1':2050,'twitch:2':450});assert.deepEqual(p.rows.map(r=>[r.name,r.rankFrom,r.rankTo]),[['NebulaKnight','Commander','Lieutenant Commander'],['OrbitOtter','','']]);
  assert.deepEqual(p.rankOthers.map(x=>x.name),['CometCass'],'someone whose place moves is listed separately');assert.equal(p.toSettle,0,'nothing to tidy before any correction');
  const r=await c.apply({lifetime:true});assert.deepEqual(r.ranks.changes.map(c=>c.name),['NebulaKnight']);assert.equal(r.last.ranksChanged,1);assert.equal(r.last.promotionsRemoved,2);
  const last=settled.at(-1);assert.deepEqual(last[0],['twitch:1','twitch:2']);assert.ok(!last[1].dry);assert.ok(last[1].since>0,'promotions from before the fault are left alone');
  p=await c.plan();assert.equal(p.toSettle,3,'the dry run reports what is still to tidy');
});
