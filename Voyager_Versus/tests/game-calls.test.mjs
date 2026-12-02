import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {GameCalls,webKey} from '../local/game-calls.mjs';
import {Requests} from '../local/requests.mjs';
import {requestApi} from '../../site/worker.mjs';

const tick=()=>new Promise(r=>setTimeout(r,5));
async function make(over={}){
  let now=1.8e12,running='',live=true;const started=[],said=[],on={battleship:true,bounty:true,prospect:true};
  const starters={};for(const k of ['battleship','bounty','prospect','dreadnought'])starters[k]={on:()=>on[k]!==false,start:by=>{if(over.fail===k)throw new Error('Cooling down: 30 seconds.');started.push([k,by]);running=k;}};
  const c=await new GameCalls({dataDir:await mkdtemp(join(tmpdir(),'voyager-calls-')),starters,busy:()=>running,onAir:()=>live,known:n=>/^aurorafox$/i.test(n)?'AuroraFox':null,say:t=>said.push(t),now:()=>now}).load();
  return {c,started,said,on,set:v=>{now=v;},add:ms=>{now+=ms;},end:()=>{running='';},live:v=>{live=v;},now:()=>now};
}
test('a viewer calls a game from chat; one call for everyone every 45 minutes; never while a game runs',async()=>{
  const t=await make(),{c}=t;
  assert.equal(c.chat({text:'hello',name:'NebulaKnight'}),null);assert.equal(c.chat({text:'!fire A1',name:'NebulaKnight'}),null);
  assert.equal(c.chat({text:'!battleship',name:'NebulaKnight'}).ok,true);assert.deepEqual(t.started,[['battleship','NebulaKnight']]);await tick();assert.match(t.said[0],/NebulaKnight called Battleship.*!fire.*45 minutes/);
  let r=c.chat({text:'!bounty',name:'OrbitOtter'});assert.equal(r.reason,'busy');await tick();assert.match(t.said[1],/@OrbitOtter battleship is running/i);
  t.end();t.add(5000);r=c.chat({text:'!prospect',name:'OrbitOtter'});assert.equal(r.reason,'cooldown');await tick();assert.equal(t.said.length,2,'refusals are not repeated within 20 seconds');
  t.add(44*60000);r=c.chat({text:'!boss',name:'OrbitOtter'});assert.equal(r.reason,'cooldown');await tick();assert.match(t.said[2],/next game can be called in 1 minute \(Battleship was called by NebulaKnight\)/);
  t.add(60000);assert.equal(c.chat({text:'!bountyhunt',name:'OrbitOtter'}).ok,true);assert.deepEqual(t.started[1],['bounty','OrbitOtter']);
  assert.equal(c.view().left,45*60000);assert.equal(c.reset().left,0);
});
test('switches: off, a game off, the game itself off, chat off, not live, a start that fails keeps the call available',async()=>{
  const t=await make({fail:'prospect'}),{c}=t;
  c.configure({games:{bounty:false}});assert.equal(c.chat({text:'!bounty',name:'A'}).reason,'off');assert.equal(c.settings.games.battleship,true);
  t.on.battleship=false;assert.equal(c.chat({text:'!battleship',name:'A'}).reason,'off');assert.deepEqual(c.share().options.map(o=>o.key),['callprospect','calldreadnought']);
  assert.equal(c.chat({text:'!prospect',name:'A'}).reason,'start');assert.equal(c.cooldownLeft(),0);
  t.live(false);assert.equal(c.chat({text:'!boss',name:'A'}).reason,'closed');assert.equal(c.share().open,false);t.live(true);
  c.configure({chat:false});assert.equal(c.chat({text:'!boss',name:'A'}),null);assert.equal(c.share().options[0].command,'');
  c.configure({enabled:false});assert.deepEqual(c.share().options,[]);
  assert.throws(()=>c.configure({cooldownMinutes:0}),/1 to 720/);
  await c.persist();const again=await new GameCalls({dataDir:c.dataDir}).load();assert.equal(again.settings.enabled,false);assert.equal(again.settings.games.bounty,false);
});
test('a website call travels Worker → request poll → game start, for known crew names only, once',async()=>{
  const t=await make(),{c}=t;c.configure({cooldownMinutes:45});
  const store=new Map(),env={FEED_URL:'https://x.test/feed.json',PUSH:{get:async(k,type)=>store.has(k)?(type==='json'?JSON.parse(store.get(k)):store.get(k)):null,put:async(k,v)=>{store.set(k,v);}}};
  const feed=()=>({schema:1,generatedAt:t.now(),requests:{open:true,round:4,options:[{key:'quiz',label:'Bridge Quiz'}]},calls:c.share()});
  const fetcher=async()=>({ok:true,json:async()=>feed()});
  const post=(body)=>requestApi(new Request('https://x.test/api/request',{method:'POST',body:JSON.stringify(body)}),env,new URL('https://x.test/api/request'),fetcher,t.now());
  const dev=ch=>ch.repeat(32);
  assert.equal((await post({name:'AuroraFox',key:'callmarbles',device:dev('a')})).status,400,'not a listed game');
  assert.equal((await post({name:'AuroraFox',key:webKey('battleship'),device:dev('a')})).status,200);
  assert.equal((await post({name:'AuroraFox',key:webKey('bounty'),device:dev('a')})).status,409,'one call per person every 2 minutes');
  assert.equal((await post({name:'Stranger',key:webKey('bounty'),device:dev('b')})).status,200);
  const list=async()=>(await (await requestApi(new Request('https://x.test/api/requests'),env,new URL('https://x.test/api/requests?after=0'),fetcher,t.now())).json());
  const rq=await new Requests({dataDir:c.dataDir,calls:c,siteUrl:()=>'https://x.test/',known:()=>'AuroraFox',round:()=>4,onAir:()=>true,now:t.now,fetchJson:async()=>list()}).load();
  // Stranger's entry is newer but is not on the crew list; AuroraFox's starts Battleship.
  const res=await rq.poll();assert.equal(res.taken,0,'game calls are not requests');assert.deepEqual(t.started,[['battleship','AuroraFox']]);await tick();assert.match(t.said[0],/AuroraFox called Battleship from the website/);
  assert.equal(rq.items.length,0);await rq.poll();assert.equal(t.started.length,1,'read once');
  // The feed now carries the cooldown, so the Worker turns the next call away without bothering the app.
  t.end();t.add(3*60000);const r=await post({name:'AuroraFox',key:webKey('prospect'),device:dev('a')});assert.equal(r.status,409);assert.match((await r.json()).message,/next game can be called in 42 min/);
  // A call that sat in the list while the app was closed is not acted on later.
  assert.equal(c.web({id:'late',key:'callbounty',name:'AuroraFox',at:t.now()-10*60000}).reason,'old');
});
