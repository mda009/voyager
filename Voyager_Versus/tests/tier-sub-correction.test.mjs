import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {keptFromSubs,scanTierSubs,TIER_REASON} from '../local/tier-sub-correction.mjs';
import {MvpCorrection} from '../local/mvp-correction.mjs';

const T=Date.parse('2026-12-05T09:00:00Z'),min=60000,RS='StreamUP / TwitchReSub';
test('what stayed in the balance from a tier sub',()=>{
  // fast track in and out, then StreamUP pays the price again: the price was kept
  assert.deepEqual(keptFromSubs([{at:T,delta:3000,label:''},{at:T+1000,delta:-3000,label:''},{at:T+2*min,delta:3055,label:RS}]).map(e=>e.kept),[3000]);
  // StreamUP's credit paid for the tier: nothing kept
  assert.deepEqual(keptFromSubs([{at:T,delta:3050,label:RS},{at:T+min,delta:-3000,label:'Gold Membership Purchase'}]).map(e=>e.kept),[0]);
  // fast track skipped (already Platinum): the price was kept
  assert.deepEqual(keptFromSubs([{at:T,delta:3070,label:RS}]).map(e=>e.kept),[3000]);
  // Tier 2, unlabelled but beside the Silver fast track
  assert.deepEqual(keptFromSubs([{at:T,delta:1205,label:''},{at:T+1000,delta:1200,label:''},{at:T+2000,delta:-1200,label:''}]).map(e=>e.kept),[1200]);
  // unlabelled with nothing beside it: unsure, never taken; a cheer or a Tier 1 resub is ignored
  const u=keptFromSubs([{at:T,delta:3040,label:''},{at:T+min,delta:1000,label:'StreamUP / TwitchCheer'}]);assert.equal(u.length,1);assert.equal(u[0].unsure,true);assert.equal(u[0].kept,0);
});
test('scan and take back once, leaving the monthly part',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'tier-')),L=o=>JSON.stringify({kind:'movement',key:'twitch:1',name:'NebulaKnight',accountType:'member',...o});
  await writeFile(join(dir,'ledger-2026-12-05.jsonl'),[L({delta:3000,actionLabel:'GOLD FAST TRACK',happenedAt:T}),L({delta:-3000,actionLabel:'',happenedAt:T+1000}),L({delta:3055,actionLabel:RS,happenedAt:T+2*min}),L({delta:5,actionLabel:'x',happenedAt:T+3*min})].join('\n')+'\n');
  const calls=[],fix=new MvpCorrection({dataDir:dir,file:'tier-sub-correction.json',reason:TIER_REASON,scan:scanTierSubs,folder:dir,balances:()=>({'twitch:1':{name:'NebulaKnight',balance:2000}}),
    call:async(op,a)=>{calls.push([op,a]);return op==='admin_preview'?{planId:'p1'}:{ok:true};}});
  const plan=await fix.plan();assert.equal(plan.total,3000);assert.equal(plan.rows[0].take,2000);assert.equal(plan.rows[0].spent,1000);
  const r=await fix.apply({lifetime:false});assert.equal(r.last.took,2000);assert.equal(calls[0][1].adminDelta,'-2000');assert.match(calls[0][1].adminReason,/tier sub points/);
  assert.equal((await fix.plan()).toTake,0);
});
