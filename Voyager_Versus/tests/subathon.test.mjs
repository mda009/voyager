import test from 'node:test';
import assert from 'node:assert/strict';
import {Subathon,normalizeSubathonSettings,midnightIn,newYearStops} from '../local/subathon.mjs';
import {Raffle,TIMING} from '../local/raffle.mjs';
import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';

const T0=Date.UTC(2026,11,31,9,0,0); // 8 pm Sydney on New Year's Eve
const H=3600000,M=60000;
function make(extra={}){
  const clock={t:T0},said=[],board=[],passports=[],draws=[];
  const s=new Subathon({now:()=>clock.t,say:t=>said.push(t),draw:o=>{draws.push(o);},onBoarding:p=>board.push(p.key),onPassport:p=>passports.push(p),...extra});
  return {s,clock,said,board,passports,draws};
}
const gift=(s,n,id='1',platform='twitch')=>s.support('gift','Nebula',{amount:n,platform,userId:id,login:'nebula'});

test('3.14.0 subathon: city midnights and the New Year route', ()=>{
  assert.equal(midnightIn('Pacific/Auckland',2027),Date.UTC(2026,11,31,11,0,0)); // 10 pm Sydney
  assert.equal(midnightIn('Australia/Sydney',2027),Date.UTC(2026,11,31,13,0,0));
  assert.equal(midnightIn('Asia/Tokyo',2027),Date.UTC(2026,11,31,15,0,0));
  assert.equal(midnightIn('Asia/Dubai',2027),Date.UTC(2026,11,31,20,0,0));
  assert.equal(midnightIn('Europe/London',2027),Date.UTC(2027,0,1,0,0,0));
  const stops=newYearStops(2027);assert.deepEqual(stops.map(x=>x.code),['AKL','SYD','TYO','SIN','BKK','DXB','MOW','PAR','LON']);
  assert.deepEqual(stops.map(x=>x.target),[5,15,35,45,55,85,95,115,125]);assert.equal(stops[0].guaranteed&&stops[1].guaranteed&&!stops[2].guaranteed,true);
});

test('3.14.0 subathon: settings are checked', ()=>{
  const ok=normalizeSubathonSettings({stops:[{name:'A',target:5,qty:2,who:'gold'},{name:'B',target:10}]});
  assert.equal(ok.stops[0].qty,2);assert.equal(ok.stops[0].who,'gold');assert.equal(ok.stops[1].who,'everyone');assert.notEqual(ok.stops[0].id,ok.stops[1].id);
  assert.throws(()=>normalizeSubathonSettings({stops:[{name:'A',target:5},{name:'B',target:5}]}),/higher/);
  assert.throws(()=>normalizeSubathonSettings({stops:[{name:'A',target:5,qty:9}]}),/quantity/);
  assert.throws(()=>normalizeSubathonSettings({stops:[{name:'A',target:5,at:2000},{name:'B',target:9,at:1000}]}),/later/);
  assert.throws(()=>normalizeSubathonSettings({stops:[{name:'',target:5}]}),/name/);
});

test('3.14.0 subathon: gifts, subs and bits add to one total; off or unknown kinds do not', ()=>{
  const {s,board}=make();
  assert.equal(gift(s,3),null,'nothing counts while it is off');
  s.configure({enabled:true,stops:[{name:'First',target:5,prize:'Flight suit'},{name:'Second',target:10}]});
  gift(s,3);s.support('sub','Aurora',{platform:'youtube',userId:'UCabc'});s.support('resub','Quasar',{platform:'kick',userId:'77'});
  assert.equal(s.state.total,5);
  s.support('bits','Orbit',{amount:300,platform:'twitch',userId:'9'});assert.equal(s.state.total,5,'300 bits is not yet 1');
  s.support('bits','Orbit',{amount:700,platform:'twitch',userId:'9'});assert.equal(s.state.total,7,'1,000 bits is 2');
  s.support('follow','X',{platform:'twitch',userId:'5'});s.support('raid','X',{amount:50});s.support('gift','T',{amount:5,test:true});
  assert.equal(s.state.total,7);
  assert.deepEqual(board,['twitch:1','youtube:UCabc','kick:77','twitch:9'],'each supporter boards once');
  s.configure({count:{...s.settings.count,kick:false}});gift(s,4,'8','kick');assert.equal(s.state.total,7,'a platform switched off does not count');
  assert.equal(s.view().stops[0].state,'ready');assert.equal(s.view().stops[1].state,'next');
  assert.equal(s.overlay().top[0].name,'Nebula');
});

test('3.14.0 subathon: New Year route: reached in time, power window, last call, a miss ends the route', ()=>{
  const {s,clock,said}=make();
  s.loadNewYear(2027);s.configure({enabled:true});
  assert.equal(s.overlay().liveUntil,'syd','guaranteed to Sydney');
  gift(s,5);assert.equal(s.view().stops[0].state,'reached','reached before Auckland midnight: drawn after it');
  clock.t=T0+2*H+1000;s.tick();assert.equal(s.view().stops[0].state,'ready');
  assert.ok(s.inPower(),'15 minutes of double after the midnight');
  gift(s,2);assert.equal(s.state.total,9,'2 gifts count 4 in the power window');
  s.support('bits','Orbit',{amount:250,platform:'twitch',userId:'9'});assert.equal(s.state.total,10,'250 bits doubled is 1');
  clock.t=T0+2*H+16*M;assert.ok(!s.inPower());gift(s,1);assert.equal(s.state.total,11);
  // Sydney (15) is missed by 4: last call, then made
  clock.t=T0+4*H+1000;s.tick();assert.equal(s.view().stops[1].state,'lastcall');assert.ok(said.some(t=>/LAST CALL: 4 short/.test(t)));
  clock.t=T0+4*H+5*M;gift(s,2);assert.equal(s.view().stops[1].state,'ready','made in the last call (power window doubles it)');
  // Tokyo (35) is missed by far: the route ends there; later gifts do not reopen it
  clock.t=T0+6*H+1000;s.tick();const v=s.view();
  assert.equal(v.stops[2].state,'missed');assert.equal(v.ended.reason,'missed');assert.equal(v.stops[3].state,'closed');
  assert.equal(gift(s,50),null);assert.equal(s.overlay().liveUntil,'syd');
});

test('3.14.0 subathon: a guaranteed stop that is missed loses its giveaway only', ()=>{
  const {s,clock}=make();s.loadNewYear(2027);s.configure({enabled:true,lastCall:{within:0,minutes:0}});
  clock.t=T0+2*H+1000;s.tick();assert.equal(s.view().stops[0].state,'missed');assert.equal(s.view().ended,null);
  gift(s,4);gift(s,4);assert.equal(s.view().stops[1].state,'reached');
});

test('3.14.0 subathon: the giveaway runs through the raffle and the winners come back', ()=>{
  const clock={t:T0},said=[];let sub;
  const raffle=new Raffle({dataDir:mkdtempSync(join(tmpdir(),'voyager-subathon-')),now:()=>clock.t,say:t=>said.push(t),pick:()=>0,onResult:r=>{if(r.cancelled)sub.cancelled(r.tag);else sub.drawn(r.tag,r.winners);}});
  raffle.settings.enabled=false; // the raffle page switched off does not stop a subathon draw
  sub=new Subathon({now:()=>clock.t,say:()=>{},draw:o=>raffle.start(o),drawing:()=>!!raffle.raffle,tierOf:key=>key==='twitch:2'?'Gold':''});
  sub.configure({enabled:true,stops:[{id:'a',name:'Alpha',target:5,prize:'Flight suit',qty:2,who:'gold'},{id:'b',name:'Beta',target:9}]});
  /* 3.22.6: a stop can be run before its target is reached (covered by the 3.22.6 test) */
  gift(sub,5);sub.run('a');assert.equal(sub.view().stops[0].state,'drawing');assert.throws(()=>sub.run('a'),/already running/);
  assert.ok(said[0].startsWith('🎟 ALPHA GIVEAWAY: FLIGHT SUIT!'));assert.equal(raffle.raffle.prize,0);assert.equal(raffle.raffle.want,2);
  assert.equal(raffle.chat({platform:'twitch',userId:'1',name:'Blue',text:'!join'}).barred,true,'Gold tier and above only');
  assert.equal(raffle.chat({platform:'twitch',userId:'2',name:'Goldie',text:'!join'}).ok,true);
  clock.t+=TIMING.intro+2*M+10;raffle.tick();clock.t+=TIMING.reveal*2;raffle.tick();
  const st=sub.view().stops[0];assert.equal(st.state,'drawn');assert.deepEqual(st.winners,[{name:'Goldie',platform:'twitch'}]);
  assert.throws(()=>sub.run('a'),/already been drawn/);
  assert.throws(()=>sub.configure({stops:[{id:'a',name:'Alpha',target:6},{id:'b',name:'Beta',target:9}]}),/stays at 5/);
  sub.configure({stops:[{id:'a',name:'Alpha',target:5,prize:'Suit'},{id:'b',name:'Beta',target:12,qty:3}]});assert.equal(sub.settings.stops[1].target,12);
  // a draw with no entries leaves the stop ready to run again
  gift(sub,7);clock.t+=TIMING.result+10;raffle.tick();sub.run('b');clock.t+=TIMING.intro+2*M+10;raffle.tick();assert.equal(sub.view().stops[1].state,'ready');
});

test('3.14.0 subathon: passport stamps are free and the passport is given once', ()=>{
  const {s,clock,passports}=make();s.loadNewYear(2027);s.configure({enabled:true,passport:{windowMinutes:5,stamps:2,tickets:10}});
  const say=()=>s.chat({name:'Vega',login:'vega'},'twitch:5');
  assert.equal(say(),null,'not near a midnight');
  clock.t=T0+2*H-3*M;assert.deepEqual(say(),{stop:'akl',stamps:1});assert.equal(say(),null,'one stamp a stop');
  clock.t=T0+4*H+4*M;assert.deepEqual(say(),{stop:'syd',stamps:2});assert.equal(passports.length,1);assert.equal(passports[0].tickets,10);
  clock.t=T0+6*H;say();assert.equal(passports.length,1);
  assert.equal(s.share().stamps,1);
});

test('3.14.0 subathon: manual changes, start over, and what the overlay shows', ()=>{
  const {s}=make();s.configure({enabled:true,stops:[{name:'First',target:5},{name:'Second',target:10}]});
  s.adjust(6);assert.equal(s.state.total,6);s.adjust(-2);assert.equal(s.state.total,4);assert.equal(s.view().stops[0].state,'ready','a reached stop stays reached');
  const o=s.overlay();assert.equal(o.on,true);assert.equal(o.next,o.stops[1].id);assert.equal(JSON.stringify(o).includes('twitch:'),false,'no account keys on screen');
  s.reset();assert.equal(s.state.total,0);assert.equal(s.view().stops[0].state,'next');
  s.configure({enabled:false});assert.equal(s.overlay().on,false);assert.equal(s.share(),null);
});

test('3.14.2 subathon: alerts for every kind of support, a midnight alert, and test alerts that count for nothing', ()=>{
  const {s,clock}=make();s.loadNewYear(2027);assert.equal(s.settings.banner,"New Year's Eve Subathon 2027");s.configure({enabled:true});
  gift(s,5);s.support('follow','Orbit',{platform:'twitch',userId:'5'});s.support('raid','Comet',{amount:42,platform:'twitch',userId:'6'});s.support('resub','Vex',{months:14,platform:'kick',userId:'7'});
  let a=s.overlay().alerts;assert.deepEqual(a.map(x=>x.kind),['gift','follow','raid','resub']);assert.deepEqual(a.map(x=>x.units),[5,0,0,1]);assert.equal(a[3].months,14);assert.equal(s.state.total,6);
  assert.equal(new Set(a.map(x=>x.id)).size,4);assert.equal(JSON.stringify(a).includes('userId'),false);
  s.testAlert('bits');assert.equal(s.state.total,6);assert.equal(s.overlay().alerts.at(-1).test,true);assert.throws(()=>s.testAlert('nope'),/Unknown/);
  clock.t=T0+2*H+500;s.tick();a=s.overlay().alerts;assert.equal(a.length,1,'alerts older than two minutes are no longer sent');assert.deepEqual([a[0].kind,a[0].name],['midnight','Auckland']);
  assert.equal(s.share().alerts,undefined,'the website feed carries no alerts');
  s.configure({alerts:false});s.support('follow','Orbit',{platform:'twitch',userId:'5'});assert.equal(s.overlay().alerts.length,1);assert.throws(()=>s.testAlert('gift'),/switched off/);
});

test('3.22.0 prize wheel: locked slices open at their crew total, one winner, a spin picks an open slice, ships leave when won, the cap locks ships, missed stops still spin',async()=>{
  const {Subathon,newYearWheel,normalizeWheel}=await import('../local/subathon.mjs');
  let now=Date.UTC(2026,11,31,9,0,0);const said=[],draws=[];
  const s=new Subathon({now:()=>now,say:t=>said.push(t),draw:o=>draws.push(o)});
  const plan=newYearWheel(2027);assert.equal(plan.stops.length,8);assert.equal(plan.wheel.slices.length,24);assert.ok(plan.stops.every(x=>x.guaranteed&&x.qty===1));
  for(let i=1;i<plan.stops.length;i++)assert.ok(plan.stops[i].at-plan.stops[i-1].at<=2*3600000&&plan.stops[i].at>plan.stops[i-1].at,'two hours apart at most');
  s.loadNewYearWheel(2027);s.configure({enabled:true});
  let v=s.view();assert.equal(v.wheel.on,true);assert.equal(v.wheel.slices.filter(x=>x.state==='open').length,15,'small prizes only at the start');assert.equal(v.wheel.slices.filter(x=>x.state==='locked').length,9);
  /* 3.22.6: running before the target is allowed */
  s.adjust(30);v=s.view();assert.equal(v.wheel.slices.find(x=>x.label==='Cutter').state,'open');assert.equal(v.wheel.slices.find(x=>x.label==='Avenger Titan').state,'locked');assert.ok(said.some(t=>/Cutter is now unlocked on the prize wheel/.test(t)));
  s.run('akl');assert.equal(draws[0].winners,1);assert.match(draws[0].label,/a spin of the prize wheel/);
  s.drawn('subathon:akl',[{name:'NebulaKnight',platform:'twitch'},{name:'Second',platform:'kick'}]);
  v=s.view();assert.equal(v.wheel.spins.length,1);assert.equal(v.wheel.spins[0].winner.name,'NebulaKnight');const o=s.overlay();assert.ok(o.spin&&o.spin.slices[o.spin.index].state==='open'&&o.spin.label===v.wheel.spins[0].label);
  assert.equal(v.stops[0].won,v.wheel.spins[0].label);assert.equal(s.share().spin,undefined);assert.equal(s.share().wheel,undefined);
  // a missed guaranteed stop still has its giveaway with the wheel on
  now=plan.stops[2].at+1;s.tick();now+=11*60000;s.tick();v=s.view();assert.equal(v.stops[2].state,'ready','Tokyo missed its target but the wheel still spins');assert.equal(v.ended,null);
  s.run('tyo');s.drawn('subathon:tyo',[{name:'AuroraFox',platform:'youtube'}]);assert.equal(s.view().wheel.spins.length,2);
  // a won ship leaves the wheel; the cap locks every slice that has an unlock number
  s.state.wheel.won[s.settings.wheel.slices.find(x=>x.label==='Cutter').id]=true;assert.equal(s.view().wheel.slices.find(x=>x.label==='Cutter').state,'won');
  s.adjust(400);s.state.wheel.spend=1000;v=s.view();assert.equal(v.wheel.capped,true);assert.ok(v.wheel.slices.filter(x=>x.unlock>0&&x.state!=='won').every(x=>x.state==='locked'));assert.equal(v.wheel.slices.filter(x=>x.state==='open').length,15);
  // a test spin records nothing
  const before=s.view().wheel.spins.length;s.testSpin();assert.equal(s.view().wheel.spins.length,before);assert.equal(s.overlay().spin.test,true);
  assert.throws(()=>normalizeWheel({slices:[{label:''}]}),/needs a name/);assert.equal(normalizeWheel({slices:[{label:'A',cost:'5.555',unlock:''}]}).slices[0].cost,5.56);
  // wheel off: the old rules are untouched
  const t=new Subathon({now:()=>now,draw:o=>draws.push(o)});t.configure({stops:[{name:'One',target:5,prize:'Thing',qty:2,guaranteed:true,at:now+1000}],enabled:true});now+=20*60000;t.tick();assert.equal(t.view().stops[0].state,'missed');
});

test('3.22.1 prize list: a row switched off stays in the list but never on the wheel; 40 on at most; the ship catalogue is one per family',async()=>{
  const {Subathon,normalizeWheel}=await import('../local/subathon.mjs');const {oneOfEach,familyOf,Intel}=await import('../local/intel.mjs');
  const s=new Subathon({now:()=>1e12});s.configure({stops:[{name:'One',target:5,guaranteed:true}],wheel:{enabled:true,slices:[{label:'A'},{label:'Liberator',cost:600,unlock:240,once:true,on:false}]},enabled:true});
  assert.equal(s.settings.wheel.slices.length,2);assert.deepEqual(s.view().wheel.slices.map(x=>x.label),['A']);assert.deepEqual(s.overlay().wheel.slices.map(x=>x.label),['A']);
  for(let i=0;i<30;i++)assert.equal(s.spin({id:'one',name:'One'},{name:'x'},true).slice.label,'A');
  assert.throws(()=>normalizeWheel({slices:Array.from({length:41},(_,i)=>({label:'S'+i}))}),/40 slices at most/);
  assert.equal(normalizeWheel({slices:Array.from({length:120},(_,i)=>({label:'S'+i,on:i<40}))}).slices.length,120);
  const s2=new Subathon({now:()=>1e12});s2.configure({wheel:{enabled:true,slices:[{label:'Off',on:false}]}});assert.equal(s2.wheelOn(),false,'nothing switched on means no wheel');
  assert.deepEqual(['F7C-M Super Hornet Mk II','C2 Hercules','A1 Spirit','C8R Pisces','ROC-DS','Hull C','125a','Constellation Mk IV Aquila','Cutlass Steel'].map(familyOf),['Hornet','Hercules','Spirit','Pisces','ROC','Hull C','100 series','Constellation','Cutlass']);
  const one=oneOfEach([{name:'Cutlass Steel',price:235},{name:'Cutlass Black',price:110},{name:'Hull A',price:100},{name:'Hull B',price:260},{name:'ROC-DS',price:75},{name:'ROC',price:55}]);
  assert.deepEqual(one.map(x=>x.name),['ROC','Hull A','Cutlass Black','Hull B']);
  // every page is read until a short one
  const pages={1:{items:Array.from({length:100},(_,i)=>({name:'Ship'+i+' Base',pledgePrice:50+i}))},2:{items:[{name:'Zeus Mk II CL',pledgePrice:150},{name:'Zeus Mk II ES',pledgePrice:160},{name:'Free thing',pledgePrice:0}]}},asked=[];
  const intel=new Intel({dataDir:'/tmp/voyager-test-intel-'+process.pid,fetchJson:async url=>{const p=Number(/page=(\d+)/.exec(url)[1]);asked.push(p);return pages[p]||{items:[]};}});const c=await intel.catalogue();
  assert.deepEqual(asked,[1,2]);assert.equal(c.total,102);assert.equal(c.ships.length,101);assert.ok(c.ships.some(x=>x.name==='Zeus Mk II CL'));
});

test('3.22.2 pledge store snapshot: every item once with a price, kind and wheel group; the list holds it all switched off',async()=>{
  const {Subathon,WHEEL_GROUPS,WHEEL_STORE}=await import('../local/subathon.mjs');const {pledgeStore,PLEDGE_KINDS}=await import('../local/pledge-store.mjs');
  const d=pledgeStore();assert.match(d.date,/^\d{4}-\d\d-\d\d$/);assert.equal(d.items.length,656);assert.deepEqual(d.counts,{armour:73,weapons:23,addons:14,packs:7,ships:92,paints:447});
  assert.equal(new Set(d.items.map(x=>x.name.toLowerCase())).size,d.items.length);
  for(const x of d.items){assert.ok(x.name.length>0&&x.name.length<=60,x.name);assert.ok(x.price>=3&&x.price<=1000,x.name);assert.ok(PLEDGE_KINDS[x.kind],x.name);assert.ok(WHEEL_GROUPS.includes(x.group),x.name);}
  const by=n=>d.items.find(x=>x.name===n);assert.deepEqual([by('Mining Career Kit').price,by('Mining Career Kit').kind],[10,'armour']);assert.equal(by('2955 Racing Weapons Pack').kind,'weapons');
  assert.equal(by('Hyūn').price,220);assert.equal(by('Liberator').group,'ship');assert.equal(by('Carrack - Polar Paint').price,19);
  const s=new Subathon({now:()=>1e12});const rows=[{label:'Always',on:true},...d.items.map(x=>({label:x.name,group:x.group,cost:x.price,on:false}))];assert.ok(rows.length<=WHEEL_STORE);
  s.configure({wheel:{enabled:true,slices:rows},enabled:true});assert.equal(s.settings.wheel.slices.length,657);assert.deepEqual(s.view().wheel.slices.map(x=>x.label),['Always']);
  assert.equal(s.settings.wheel.slices.find(x=>x.label==='Constellation Mk IV - UEE Distinguished Service Paint').cost,11);
  assert.ok(JSON.stringify({wheel:{enabled:true,cap:1000,slices:s.settings.wheel.slices}}).length<786432);
});

test('3.22.4 reset prizes won: won marks, spend and spins are cleared; the prize list, route and total stay',async()=>{
  const {Subathon}=await import('../local/subathon.mjs');const s=new Subathon({now:()=>1e12});
  s.configure({stops:[{name:'One',target:5,guaranteed:true}],wheel:{enabled:true,slices:[{label:'Only',cost:20,once:true}]},enabled:true});s.adjust(7);
  s.spin({id:'x',name:'One'},'NebulaKnight');let v=s.view();assert.equal(v.wheel.spins.length,1);assert.equal(v.wheel.spend,20);assert.equal(v.wheel.slices[0].state,'won');
  v=s.resetWheel();assert.equal(v.wheel.spins.length,0);assert.equal(v.wheel.spend,0);assert.equal(v.wheel.slices[0].state,'open');assert.equal(v.total,7);assert.equal(s.settings.wheel.slices.length,1);assert.equal(s.overlay().spin,null);
});

test('3.22.6 run a giveaway at any time: a stop before its target, and bonus giveaways that belong to no stop',async()=>{
  const {Subathon}=await import('../local/subathon.mjs');const draws=[];let running=false;
  const s=new Subathon({now:()=>1e12,draw:o=>{draws.push(o);running=true;},drawing:()=>running});
  assert.throws(()=>s.runBonus(),/Turn the subathon on/);
  s.configure({stops:[{name:'One',target:50},{name:'Two',target:90}],wheel:{enabled:true,slices:[{label:'Kit',cost:10},{label:'Ship',cost:100,unlock:60,once:true}]},enabled:true});
  const [one,two]=s.settings.stops;assert.equal(s.view().total,0);
  s.run(two.id);assert.equal(draws.length,1);assert.equal(draws[0].tag,'subathon:'+two.id);assert.equal(draws[0].winners,1);assert.equal(s.view().stops[1].state,'drawing');
  assert.throws(()=>s.run(one.id),/already running/);assert.throws(()=>s.runBonus(),/already running/);
  running=false;assert.equal(s.drawn(draws[0].tag,[{name:'NebulaKnight',platform:'twitch'}]),true);assert.equal(s.view().stops[1].state,'drawn');assert.equal(s.view().wheel.spins[0].label,'Kit');
  assert.throws(()=>s.run(two.id),/already been drawn/);
  s.runBonus();assert.equal(draws[1].tag,'subathon:bonus');assert.equal(draws[1].allow({},'k'),true);running=false;s.drawn('subathon:bonus',[{name:'AuroraFox',platform:'kick'}]);
  s.runBonus();running=false;s.drawn('subathon:bonus',[]);s.cancelled('subathon:bonus');
  const v=s.view();assert.equal(v.wheel.spins.length,2);assert.equal(v.wheel.spins[0].winner?.name||v.wheel.spins[0].name,'AuroraFox');assert.equal(v.stops[0].state,'next');
});

test('3.22.7 spin the wheel for the prize only: no winner, recorded, once-slices leave, not while it is still spinning',async()=>{
  const {Subathon,SPIN_LEAD_MS,SPIN_MS}=await import('../local/subathon.mjs');let t=1e12;const said=[];const s=new Subathon({now:()=>t,say:m=>said.push(m)});
  assert.throws(()=>s.spinPrize(),/Turn the subathon on/);
  s.configure({stops:[{name:'One',target:50}],wheel:{enabled:true,slices:[{label:'Kit',cost:10,once:true},{label:'Ship',cost:100,unlock:60,once:true}]},enabled:true});
  let v=s.spinPrize();const o=s.overlay().spin;assert.equal(o.prize,true);assert.equal(o.winner.name,'');assert.equal(o.label,'Kit');assert.equal(o.at,t+SPIN_LEAD_MS);
  assert.equal(v.wheel.spins.length,1);assert.equal(v.wheel.spins[0].winner.name,'');assert.equal(v.wheel.spend,10);assert.equal(v.stops[0].state,'next');
  assert.throws(()=>s.spinPrize(),/still spinning/);t+=SPIN_LEAD_MS+SPIN_MS+1;assert.throws(()=>s.spinPrize(),/locked or won/);
});

test('3.23.2 Tier 2 and Tier 3 Twitch subs and gifted subs count for more; other platforms and odd labels count 1',async()=>{
  const {Subathon,tierUnits}=await import('../local/subathon.mjs');const s=new Subathon({now:()=>1e12});
  s.configure({stops:[{name:'One',target:500}],enabled:true});assert.deepEqual([s.settings.count.tier2,s.settings.count.tier3],[2,4]);
  assert.deepEqual(['tier 1','Tier 2','tier 3','2000','3000','3','prime','','Tier 2 Member',undefined].map(t=>tierUnits(t,s.settings.count)),[1,2,4,2,4,4,1,1,1,1]);
  s.support('gift','AuroraFox',{amount:5,tier:'tier 1',platform:'twitch',userId:'11'});assert.equal(s.view().total,5);
  s.support('gift','AuroraFox',{amount:5,tier:'tier 3',platform:'twitch',userId:'11'});assert.equal(s.view().total,25);
  s.support('gift','NebulaKnight',{amount:1,tier:'tier 2',platform:'twitch',userId:'12'});assert.equal(s.view().total,27);
  s.support('resub','StarlingVex',{months:9,tier:'tier 3',platform:'twitch',userId:'13'});assert.equal(s.view().total,31);
  s.support('sub','QuasarJo',{tier:'tier 3',platform:'youtube',userId:'UCabc'});assert.equal(s.view().total,32);
  s.support('bits','OrbitOtter',{amount:500,tier:'tier 3',platform:'twitch',userId:'14'});assert.equal(s.view().total,33);
  assert.equal(s.state.counts.gift,11);assert.equal(s.state.counts.sub,2); // the plain counts stay the number of subs
  s.configure({count:{tier2:3,tier3:6}});s.support('gift','CometCass',{amount:2,tier:'tier 2',platform:'twitch',userId:'15'});assert.equal(s.view().total,39);
  assert.throws(()=>s.configure({count:{tier3:0}}),/Tier 3 counts as/);
});
