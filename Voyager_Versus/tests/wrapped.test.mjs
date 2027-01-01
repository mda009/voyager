import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {buildWrapped,sampleNames,wrappedYear,wrappedLength,Wrapped,WRAPPED_MS} from '../local/wrapped.mjs';

const v=(name,c,m={},platform='twitch')=>({name,login:name.toLowerCase(),platform,first:1,c,m});
const SRC={
  medals:{days:{'2026-11-01':5,'2026-11-02':7,'2026-11-03':4},viewers:{
    'twitch:1':v('NebulaKnight',{watch:7200,days:3,msgs:40,damage:900,bssinks:2,gifts:5,bits:300,missions:4,mtypes:['a','b']},{a:1,b:1}),
    'twitch:2':v('AuroraFox',{watch:3600,days:2,msgs:90,damage:400,bssinks:6,gifts:20,missions:1},{a:1}),
    'kick:3':v('StarlingVex',{watch:1800,days:1,msgs:10},{},'kick'),
    'twitch:8':v('StreamElements',{watch:99999,days:3,msgs:5000}),'twitch:9':v('MDA009',{watch:99999,days:3,msgs:800,gifts:50})}},
  community:{members:{'twitch:1':{name:'NebulaKnight',login:'nebulaknight',platform:'twitch',value:9000},'twitch:2':{name:'AuroraFox',login:'aurorafox',platform:'twitch',value:6000},'kick:3':{name:'StarlingVex',login:'starlingvex',platform:'kick',value:500},
    'twitch:7':{name:'mdavoyagergold',login:'mdavoyagergold',platform:'twitch',value:50000},'twitch:9':{name:'MDA009',login:'mda009',platform:'twitch',value:70000}}},
  mvpFix:{done:{'twitch:1':{lifetime:4000}}},tierFix:{done:{'twitch:1':{lifetime:3000},'twitch:2':{lifetime:1200}}},
  rankings:[{login:'aurorafox',name:'AuroraFox',wins:8,losses:2,draws:0,battles:10},{login:'nebulaknight',name:'NebulaKnight',wins:2,losses:8,draws:0,battles:10}],
  engage:{settings:{squadrons:{names:{red:'Red Wing',gold:'Gold Wing',blue:'Blue Wing'}}},quiz:{asked:['a','b','c'],scores:{'kick:3':{name:'StarlingVex',platform:'kick',correct:3}}},
    squadrons:{history:[{week:1,scores:{gold:30,red:20,blue:5},winner:'gold'},{week:2,scores:{gold:10,red:40,blue:5},winner:'red'},{week:3,scores:{gold:50,red:1,blue:5},winner:'gold'}]}},
  battleship:{stats:{battles:4,won:3}},race:{stats:{races:6,racers:40}},raffle:{stats:{raffles:2,winners:9}},prospect:{stats:{runs:1,delivered:120}}};
const NOW=Date.UTC(2026,11,31,2);

test('3.23.0 Voyager Wrapped: points are counted after the corrections, bots, the owner and the tier accounts are left out',()=>{
  const d=buildWrapped(SRC,{now:NOW}),aw=k=>d.awards.find(a=>a.key===k),numOf=l=>d.numbers.find(n=>n.label===l)?.value;
  assert.equal(d.year,2026);assert.equal(d.streams,3);
  // raw 9,000 would have won; 7,000 was taken back, so the 4,800 of the second member wins
  assert.deepEqual(aw('mvp').rows.map(r=>[r.name,r.value]),[['AuroraFox',4800],['NebulaKnight',2000],['StarlingVex',500]]);assert.equal(aw('mvp').rows[0].text,'4,800 points');assert.equal(aw('mvp').final,true);
  assert.equal(numOf('Voyager points earned'),7300);assert.equal(numOf('Viewers through the doors'),3);assert.equal(numOf('Hours watched'),4);assert.equal(numOf('Chat messages'),140);assert.equal(numOf('Gifted subs'),25);assert.equal(numOf('Medals awarded'),3);
  assert.equal(aw('voice').rows[0].name,'AuroraFox');assert.equal(aw('present').rows[0].text,'3 of 3 streams');assert.equal(aw('fleet').rows[0].name,'NebulaKnight');assert.equal(aw('gunner').rows[0].text,'6 ships sunk');
  assert.equal(aw('quiz').rows[0].platform,'kick');assert.equal(aw('arena').rows[0].text,'8 wins, 2 losses');assert.equal(aw('decorated').rows[0].value,2);assert.equal(d.awards.at(-1).key,'mvp');assert.deepEqual(aw('viewer').rows.map(r=>[r.name,r.text]),[['NebulaKnight','2 hours watched'],['AuroraFox','1 hours watched'],['StarlingVex','1 hours watched']]);assert.equal(d.awards.at(-2).key,'viewer');
  assert.equal(JSON.stringify(d).includes('StreamElements'),false);assert.equal(JSON.stringify(d).includes('MDA009'),false);assert.equal(JSON.stringify(d).includes('mdavoyagergold'),false);
  assert.equal(d.games.find(g=>g.label==='Arena battles').value,10);assert.equal(d.games.find(g=>g.label==='Battleship battles').note,'3 won, 8 ships sunk');
  assert.deepEqual(d.squadron.wings.map(w=>[w.name,w.won,w.value]),[['Gold Wing',2,90],['Red Wing',1,61],['Blue Wing',0,15]]);assert.equal(d.squadron.line,'Gold Wing · 2 weeks won out of 3');
});

test('3.23.0 Voyager Wrapped: empty data, the year in January, practice names and the play window',async()=>{
  const empty=buildWrapped({},{now:NOW});assert.deepEqual([empty.numbers.length,empty.games.length,empty.awards.length,empty.squadron],[0,0,0,null]);
  assert.equal(wrappedYear(new Date(2027,0,1,3).getTime()),2026);assert.equal(wrappedYear(new Date(2027,1,1).getTime()),2027);
  const d=buildWrapped(SRC,{now:NOW}),p=sampleNames(d);assert.equal(p.practice,true);const map=new Map();d.awards.forEach((a,i)=>a.rows.forEach((r,j)=>{const q=p.awards[i].rows[j];assert.equal(q.platform,'');if(map.has(r.name))assert.equal(map.get(r.name),q.name);map.set(r.name,q.name);}));assert.equal(new Set(map.values()).size,map.size);
  assert.equal(p.awards[0].rows[0].value,d.awards[0].rows[0].value);assert.equal(d.awards[0].rows[0].name,'NebulaKnight'); // the real data is untouched
  assert.equal(wrappedLength(d),WRAPPED_MS.intro+WRAPPED_MS.numbers+WRAPPED_MS.games+9*WRAPPED_MS.award+WRAPPED_MS.final+WRAPPED_MS.squadron+WRAPPED_MS.outro);
  const dataDir=await mkdtemp(join(tmpdir(),'voyager-wrapped-'));let t=NOW;const w=new Wrapped({dataDir,now:()=>t});await assert.rejects(w.play(),/nothing to show/);assert.equal(w.overlay().show,null);
  for(const [f,k] of [['medals.json','medals'],['community.json','community'],['mvp-correction.json','mvpFix'],['tier-sub-correction.json','tierFix'],['rankings.json','rankings'],['engage.json','engage']])await writeFile(join(dataDir,f),JSON.stringify(SRC[k]));
  const view=await w.play({practice:true});assert.equal(view.playing,true);assert.equal(view.practice,true);assert.equal(view.data.awards.at(-1).rows[0].name,'AuroraFox'); // the control page always sees the real names
  const o=w.overlay();assert.equal(o.show.practice,true);assert.equal(o.show.data.practice,true);assert.equal(o.show.data.awards.at(-1).rows[0].platform,'');assert.equal(o.show.at,NOW+1500);
  await w.play();assert.equal(w.overlay().show.data.awards.at(-1).rows[0].name,'AuroraFox');t+=wrappedLength(d)+6000;assert.equal(w.overlay().show,null);
  await w.play();assert.equal(w.stop().playing,false);assert.equal(w.overlay().show,null);
});

test('3.24.2 Lucky Star: prize giveaways won plus raffle wins; the raffle tally grows as draws rotate out of the Raffle history',async()=>{
  const none=buildWrapped(SRC,{now:NOW});assert.equal(none.awards.find(a=>a.key==='lucky'),undefined);
  const src={...SRC,medals:{...SRC.medals,viewers:{...SRC.medals.viewers,'twitch:2':{...SRC.medals.viewers['twitch:2'],c:{...SRC.medals.viewers['twitch:2'].c,lucky:1}}}},
    wins:{wins:{'twitch:aurorafox':{name:'AuroraFox',platform:'twitch',n:2},'kick:starlingvex':{name:'StarlingVex',platform:'kick',n:2},'twitch:streamelements':{name:'StreamElements',platform:'twitch',n:9}}}};
  const d=buildWrapped(src,{now:NOW}),a=d.awards.find(x=>x.key==='lucky');assert.deepEqual(a.rows.map(r=>[r.name,r.value,r.text]),[['AuroraFox',3,'3 giveaways won'],['StarlingVex',2,'2 giveaways won']]);
  assert.deepEqual(d.awards.slice(-3).map(x=>x.key),['lucky','viewer','mvp']);
  const dataDir=await mkdtemp(join(tmpdir(),'voyager-wrapped-wins-'));const w=new Wrapped({dataDir,now:()=>NOW});const rf=h=>writeFile(join(dataDir,'raffle.json'),JSON.stringify({history:h}));
  await rf([{id:'a',at:1,winners:[{name:'AuroraFox',platform:'twitch'},{name:'IonWake',platform:'kick'}]},{id:'b',at:2,winners:[{name:'aurorafox',platform:'twitch'}]}]);
  let t=await w.syncWins();assert.equal(t.wins['twitch:aurorafox'].n,2);assert.equal(t.wins['kick:ionwake'].n,1);
  await rf([{id:'c',at:3,winners:[{name:'IonWake',platform:'kick'}]},{id:'b',at:2,winners:[{name:'aurorafox',platform:'twitch'}]}]); // a rotated out, c is new, b is not counted twice
  t=await w.syncWins();t=await w.syncWins();assert.deepEqual([t.wins['twitch:aurorafox'].n,t.wins['kick:ionwake'].n,Object.keys(t.seen).length],[2,2,3]);
});

test('3.26.0 the year\'s award winners get their award on their membership card, once',async()=>{
  const {Medals,MEDALS,MEDAL_ICONS,honourId,medalById,WRAPPED_HONOURS}=await import('../local/medals.mjs');const {readFile}=await import('node:fs/promises');
  assert.equal(honourId(2026,'mvp'),'y26mvp');assert.equal(medalById('y26mvp').name,'Voyager MVP 2026');assert.equal(medalById('y26present').cat,'honour');assert.equal(medalById('y26quiz').kind,'secret','hidden from everyone who did not win it');
  assert.equal(MEDALS.filter(m=>m.wrapped===2026).length,Object.keys(WRAPPED_HONOURS).length);assert.ok(MEDALS.filter(m=>m.wrapped).every(m=>MEDAL_ICONS[m.id]),'every honour has an icon');
  const dir=await mkdtemp(join(tmpdir(),'vhonour-'));const now=Date.UTC(2027,0,1,10);
  for(const [f,k] of [['medals.json','medals'],['community.json','community'],['mvp-correction.json','mvpFix'],['tier-sub-correction.json','tierFix'],['rankings.json','rankings'],['engage.json','engage']])await writeFile(join(dir,f),JSON.stringify(k==='medals'?{schema:1,...SRC.medals}:SRC[k]));
  const medals=await new Medals({dataDir:dir,now:()=>now,say:()=>{}}).load(),w=new Wrapped({dataDir:dir,now:()=>now});medals.state.backfilled=true;
  assert.equal(medals.keyByName('twitch','aurorafox'),'twitch:2');assert.equal(medals.keyByName('kick','StarlingVex'),'kick:3');assert.equal(medals.keyByName('twitch','Nobody'),'');
  assert.equal(medals.flag('twitch:2',{},'y26nope'),false,'only real honours can be flagged');
  assert.equal((await w.view()).honours,null);
  const r=await w.awardHonours(medals,{honourId,medalById});assert.equal(r.year,2026);assert.equal(r.already,false);
  const by=Object.fromEntries(r.winners.map(x=>[x.award,x]));assert.equal(by.mvp.name,'AuroraFox');assert.equal(by.mvp.medal,'y26mvp');assert.equal(by.mvp.ok,true);assert.equal(by.quiz.name,'StarlingVex');assert.equal(by.fleet.name,'NebulaKnight');
  medals.evaluate();
  assert.ok(medals.state.viewers['twitch:2'].m.y26mvp,'the MVP medal is on the winner\'s record');assert.ok(medals.state.viewers['kick:3'].m.y26quiz);assert.ok(medals.state.viewers['twitch:1'].m.y26fleet);
  assert.equal(medals.state.viewers['twitch:1'].m.y26mvp,undefined,'second place gets no winner\'s medal');assert.equal(medals.state.viewers['twitch:9'].m.y26patron,undefined,'the owner is never a winner');
  // pressed again, or after the totals moved: the record of the day stands and nobody else is added
  medals.state.viewers['twitch:1'].c.msgs=99999;await writeFile(join(dir,'medals.json'),JSON.stringify(medals.state));
  const again=await w.awardHonours(medals,{honourId,medalById});assert.equal(again.already,true);assert.equal(again.winners.find(x=>x.award==='voice').name,'AuroraFox');medals.evaluate();assert.equal(medals.state.viewers['twitch:1'].m.y26voice,undefined);
  assert.equal((await w.view()).honours.winners.length,r.winners.length);assert.equal(JSON.parse(await readFile(join(dir,'wrapped-honours.json'),'utf8')).years[2026].winners.length,r.winners.length);
  const root=new URL('../../',import.meta.url);assert.match(await readFile(new URL('Voyager_Awards.html',root),'utf8'),/id="wrapped-honours"/);assert.match(await readFile(new URL('Voyager_Versus/local/server.mjs',root),'utf8'),/\/api\/wrapped\/honours'\)\{if\(input\?\.confirm!=='AWARD'\)/);
});
