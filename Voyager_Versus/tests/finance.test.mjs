import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {Finance,priceSupport,financeSettings,FINANCE_DEFAULTS} from '../local/finance.mjs';

test('3.27.0 finance: each kind of support is priced at the owner\'s share',()=>{
  const p=e=>priceSupport(e),near=(a,b)=>assert.ok(Math.abs(a-b)<.006,a+' vs '+b);
  let r=p({source:'TwitchSub',platform:'twitch',stage:2,tier:'tier 1',amount:1});assert.equal(r.kind,'subs');near(r.gross,5.99);near(r.net,3.59);
  r=p({source:'TwitchReSub',platform:'twitch',stage:4,tier:'tier 3'});assert.equal(r.tier,'tier 3');near(r.net,14.99);
  r=p({source:'TwitchReSub',platform:'twitch',stage:4,tier:'prime'});assert.equal(r.tier,'prime');near(r.net,2.25);
  r=p({source:'TwitchSub',platform:'twitch',stage:2,tier:'2000'});near(r.net,5.99);
  r=p({source:'TwitchGiftBomb',platform:'twitch',stage:3,amount:50,tier:'tier 1'});assert.equal(r.kind,'gifted subs');assert.equal(r.qty,50);near(r.gross,299.5);near(r.net,179.7);
  r=p({source:'TwitchGiftSub',platform:'twitch',stage:3,amount:1,tier:'tier 2'});near(r.net,5.99);
  r=p({source:'TwitchCheer',platform:'twitch',stage:5,amount:2500});assert.equal(r.kind,'bits');near(r.net,25);near(r.gross,25);
  assert.equal(p({source:'TwitchFollow',platform:'twitch',stage:1,amount:1}),null);assert.equal(p({source:'TwitchRaid',platform:'twitch',stage:6,amount:40}),null);
  r=p({source:'YouTubeSuperChat',platform:'youtube',stage:5,microAmount:'10000000',currencyCode:'USD',displayAmount:'$10.00'});assert.equal(r.kind,'super chats');near(r.gross,10);near(r.net,7);
  r=p({source:'YouTubeSuperChat',platform:'youtube',stage:5,microAmount:'20000000',currencyCode:'AUD'});near(r.gross,13);near(r.net,9.1);assert.equal(r.tier,'AUD');
  r=p({source:'YouTubeSuperSticker',platform:'youtube',stage:5,microAmount:'5000000',currencyCode:'JPY',displayAmount:'¥500'});assert.equal(r.net,0);assert.match(r.review,/JPY/);
  r=p({source:'YouTubeNewSponsor',platform:'youtube',stage:2});assert.equal(r.kind,'memberships');near(r.net,3.49);
  assert.equal(p({source:'YouTubeNewSponsor',platform:'youtube',stage:2,isUpgrade:true}),null);assert.equal(p({source:'YouTubeGiftMembershipReceived',platform:'youtube',stage:2}),null);assert.equal(p({source:'YouTubeNewSubscriber',platform:'youtube',stage:1}),null);
  r=p({source:'YouTubeMembershipGift',platform:'youtube',stage:3,amount:5});near(r.net,17.47);
  r=p({source:'KickSubscription',platform:'kick',stage:2});near(r.net,4.74);r=p({source:'KickMassGiftSubscription',platform:'kick',stage:3,amount:10});near(r.net,47.41);
  r=p({source:'KickKicksGifted',platform:'kick',stage:5,amount:500});near(r.net,5);assert.equal(p({source:'KickFollow',platform:'kick',stage:1}),null);
  const s=financeSettings({twitch:{split:50,tier1:'x'},fx:{aud:0.7,bad4:9,EUR:-1}});assert.equal(s.twitch.split,50);assert.equal(s.twitch.tier1,5.99);assert.deepEqual(s.fx,{USD:1,AUD:0.7});
  near(priceSupport({source:'TwitchSub',platform:'twitch',stage:2,tier:'tier 1'},s).net,2.995);
});

test('3.27.0 finance: income and expenses are recorded once, summed by platform and kept',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'vfinance-'));let now=new Date(2027,0,2,20,0,0).getTime();
  const f=await new Finance({dataDir:dir,now:()=>now}).load();assert.equal(f.view().periods.all.income,0);assert.equal(f.state.startedAt,now);
  assert.ok(f.record({id:'a1',at:now,source:'TwitchGiftBomb',platform:'twitch',stage:3,amount:10,tier:'tier 1',name:'NebulaKnight'}));
  assert.equal(f.record({id:'a1',at:now,source:'TwitchGiftBomb',platform:'twitch',stage:3,amount:10,name:'NebulaKnight'}),null,'the same alert is not counted twice');
  assert.equal(f.record({id:'a2',test:true,source:'TwitchCheer',platform:'twitch',stage:5,amount:100}),null);assert.equal(f.record({id:'a3',source:'TwitchFollow',platform:'twitch',stage:1}),null);
  f.record({id:'a4',source:'TwitchCheer',platform:'twitch',stage:5,amount:1000,name:'AuroraFox'});f.record({id:'a5',source:'YouTubeSuperChat',platform:'youtube',stage:5,microAmount:'5000000',currencyCode:'USD',name:'StarlingVex'});
  f.record({id:'a6',source:'KickSubscription',platform:'kick',stage:2,name:'QuasarJo'});f.record({id:'a7',source:'YouTubeSuperChat',platform:'youtube',stage:5,microAmount:'900000000',currencyCode:'KRW',displayAmount:'₩900',name:'OrbitOtter'});
  f.addIncome({platform:'other',kind:'sponsor',net:100,note:'January'});await assert.rejects(async()=>f.addIncome({net:0}),/above zero/);
  f.addExpense({category:'Giveaway prize',label:'Cutlass Black',amount:110,auto:true,ref:'wheel:1:w1'});assert.equal(f.addExpense({category:'Giveaway prize',label:'Cutlass Black',amount:110,auto:true,ref:'wheel:1:w1'}),null,'a wheel prize is booked once');
  f.addExpense({category:'nonsense',label:'Cable',amount:12.5});assert.throws(()=>f.addExpense({label:'',amount:5}),/what it was/);assert.throws(()=>f.addExpense({label:'x',amount:0}),/above zero/);
  let v=f.view(),A=v.periods.all;
  assert.equal(A.platforms.twitch.net,45.94);assert.equal(A.platforms.twitch.kinds['gifted subs'].qty,10);assert.equal(A.platforms.twitch.kinds.bits.net,10);
  assert.equal(A.platforms.youtube.net,3.5);assert.equal(A.platforms.kick.net,4.74);assert.equal(A.platforms.other.net,100);assert.equal(A.income,154.18);assert.equal(A.expenses,122.5);assert.equal(A.net,31.68);assert.equal(A.review,1);
  assert.deepEqual(A.categories,{'Giveaway prize':110,'Other':12.5});assert.equal(v.periods.stream.income,154.18);assert.equal(v.periods.stream.live,true);assert.equal(v.periods.today.income,154.18);assert.equal(v.income[0].source,'manual');
  const flagged=v.income.find(x=>x.review);f.amend(flagged.id,{net:0.45});assert.equal(f.view().periods.all.review,0);assert.equal(f.view().periods.all.platforms.youtube.net,3.95);
  // next evening: a new run of activity is a new "stream"; yesterday stays in the month and all-time figures
  now+=24*3600000;f.record({id:'b1',source:'TwitchSub',platform:'twitch',stage:2,tier:'tier 1',name:'CometCass'});v=f.view();
  assert.equal(v.periods.stream.income,3.59);assert.equal(v.periods.today.income,3.59);assert.equal(v.periods.month.income,158.22);assert.equal(v.periods.all.expenses,122.5);
  now+=7*3600000;assert.equal(f.view().periods.stream.live,false);assert.equal(f.view().periods.stream.income,3.59,'after the stream it still shows the last stream');
  const gone=f.view().expenses.find(x=>x.label==='Cable');f.remove(gone.id);assert.equal(f.view().periods.all.expenses,110);assert.throws(()=>f.remove('nope'),/no longer/);
  assert.match(f.csv(),/^type,date,/);assert.match(f.csv(),/"expense","[^"]+","Giveaway prize","Cutlass Black"/);
  await f.persist();const again=await new Finance({dataDir:dir,now:()=>now}).load();assert.equal(again.view().periods.all.income,f.view().periods.all.income);assert.equal(again.state.startedAt,f.state.startedAt);
  assert.equal(again.record({id:'b1',source:'TwitchSub',platform:'twitch',stage:2,tier:'tier 1'}),null,'still counted once after a restart');
});

test('3.27.0 finance is wired in: raw alerts, wheel prizes, owner-only routes, a page in the sidebar',async()=>{
  const root=new URL('../../',import.meta.url),read=f=>readFile(new URL(f,root),'utf8'),server=await read('Voyager_Versus/local/server.mjs');
  assert.match(server,/moments\.onFleet=e=>\{finance\.record\(e\);\};/);assert.match(server,/subathon\.onPrize=p=>\{if\(p\.cost>0\)finance\.addExpense\(/);
  assert.match(server,/url\.pathname\.startsWith\('\/api\/finance'\)\|\|url\.pathname==='\/api\/points\/back-pay'\)\{/);
  const block=server.slice(server.indexOf("url.pathname.startsWith('/api/finance')||"),server.indexOf("url.pathname==='/api/finance'&&req.method==='GET'"));assert.match(block,/if\(!validToken\(req\)\)/,'the finance routes sit behind the control token');
  assert.match(await read('Voyager_Versus/local/moments.mjs'),/this\.onFleet\?\.\(e,kind\)/);assert.match(await read('Voyager_Versus/local/subathon.mjs'),/this\.onPrize\?\.\(\{at:now,label:slice\.label,cost:slice\.cost/);
  assert.match(await read('voyager-shell.js'),/id:'finance',label:'Finance'/);const page=await read('Voyager_Finance.html');assert.match(page,/finance-control\.js\?v=3\.27\.0/);assert.match(page,/not payout figures/);
  for(const f of ['public-site.mjs','live-overlay.mjs','live-feed.mjs'])assert.doesNotMatch(await read('Voyager_Versus/local/'+f),/finance/i,f+' never carries finance figures');
  assert.equal(FINANCE_DEFAULTS.twitch.split,60);
});
