/* Voyager: Tier 2 / Tier 3 sub points credited twice (3.0.2).
   Owner's rule (5 December 2026): a Tier 3 sub is worth 3,000 points and a Tier 2 sub 1,200, but those points exist only
   to buy the Gold / Silver tier. They are never meant to stay in the member's balance.
   Two Streamer.bot rules run on such a sub: the SILVER / GOLD FAST TRACK (credit, buy the tier, move the points on:
   net zero) and StreamUP's own sub reward, which pays the same tier price again plus 5 per month. So the tier price was
   left in the balance whenever both ran, and whenever the fast track was skipped (member already in a higher tier).

   This reads the Points Ledger's own files and works out, per sub, what stayed in the balance that should not have:
     kept = tier price x (1 StreamUP credit + fast-track credits - tier purchases), never less than 0 or more than the price
   so a sub where StreamUP's credit was the one that paid for the tier (one credit, one purchase) owes nothing.
   The monthly part of the reward (5 per month) is always left with the member.
   An unlabelled credit of the same size counts only when a fast-track movement of the tier price sits beside it; one
   with nothing beside it is listed as "unsure" and never taken.
   Taking back uses the same engine as the MVP correction (mvp-correction.mjs): through the Points Ledger, never below
   zero, recorded so nothing is taken twice, lifetime points and ranks follow. */
import {createReadStream} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {join} from 'node:path';

export const TIER_REASON='Correction: tier sub points credited twice';
export const PRICES=[3000,1200],WINDOW=60*60000;
const SUB=/Twitch(Re)?Sub$/i,BIG=/"delta":-?\d{4,}/,BUCKET=/^mdavoyager(silver|gold|platinum)$/i;
const priceOf=d=>d>=3000&&d<=3600?3000:d>=1200&&d<=1800?1200:0;

// Works out one day's subs for one member. moves = that member's movements of 1,000 or more, in time order.
export function keptFromSubs(moves){
  const out=[];
  for(const c of moves){
    if(!(c.delta>0))continue;const P=priceOf(c.delta),labelled=SUB.test(c.label);if(!P||c.delta===P&&!labelled)continue;
    if(!labelled&&(c.label||c.delta%5!==0))continue;
    const near=moves.filter(x=>x!==c&&Math.abs(x.at-c.at)<=WINDOW),credits=near.filter(x=>x.delta===P&&!SUB.test(x.label)).length,buys=near.filter(x=>x.delta===-P).length;
    if(!labelled&&!credits&&!buys){out.push({at:c.at,price:P,paid:c.delta,kept:0,unsure:true});continue;}
    out.push({at:c.at,price:P,paid:c.delta,kept:P*Math.max(0,Math.min(1,1+credits-buys)),unsure:false});
  }
  return out;
}

// Reads every daily ledger file. Returns {members:{key:{name,paid,payments,titles,takenBack,events,unsure}},files,through}
// in the shape mvp-correction's engine expects (paid - sum(titles) = what to take back).
export async function scanTierSubs(folder){
  if(!folder)throw new Error('The Points Ledger folder was not found on this PC.');
  let names;try{names=(await readdir(folder)).filter(n=>/^ledger-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort();}catch{throw new Error('The Points Ledger folder could not be read: '+folder);}
  const members={};let through=0;const M=(key,name)=>members[key]||(members[key]={name:name||key,paid:0,payments:0,titles:{},takenBack:0,events:[],unsure:[]});
  for(const file of names){
    const day=new Map(),rl=createInterface({input:createReadStream(join(folder,file),{encoding:'utf8'}),crlfDelay:Infinity});
    for await(const raw of rl){
      if(!raw.includes('"movement"')||!(BIG.test(raw)||raw.includes(TIER_REASON)))continue;
      let o;try{o=JSON.parse(raw.charCodeAt(0)===0xFEFF?raw.slice(1):raw);}catch{continue;}
      if(o.kind!=='movement'||!o.key||!Number.isFinite(o.delta)||o.accountType==='bucket'||BUCKET.test(o.name||''))continue;
      const label=String(o.actionLabel||''),at=Number(o.happenedAt)||Number(o.at)||0;if(at>through)through=at;
      if(label.includes(TIER_REASON)){if(o.delta<0)M(o.key,o.name).takenBack+=-o.delta;continue;}
      if(Math.abs(o.delta)<1000)continue;
      if(!day.has(o.key))day.set(o.key,{name:o.name,moves:[]});day.get(o.key).moves.push({at,delta:o.delta,label});
    }
    for(const [key,d] of day)for(const e of keptFromSubs(d.moves.sort((a,b)=>a.at-b.at))){
      if(e.unsure){M(key,d.name).unsure.push({at:e.at,paid:e.paid,price:e.price});continue;}
      if(!e.kept)continue;const m=M(key,d.name);m.name=d.name||m.name;m.paid+=e.kept;m.payments++;m.events.push({at:e.at,paid:e.paid,kept:e.kept,price:e.price});
    }
  }
  for(const k of Object.keys(members))if(!members[k].payments&&!members[k].takenBack&&!members[k].unsure.length)delete members[k];
  return {members,files:names.length,through};
}
