import test from 'node:test';
import assert from 'node:assert/strict';
import {SquadronWar,normalizeWar,WAR_DEFAULTS} from '../local/squadron-war.mjs';

const crew={};const add=(key,sq,name,login)=>{crew[key]={sq,name,platform:'twitch',login:login||name.toLowerCase()};};
add('r1','red','IonWake');add('r2','red','CometCass');add('g1','gold','NebulaKnight');add('g2','gold','AuroraFox');add('b1','blue','OrbitOtter');
const make=(extra={})=>{const said=[];let t=Date.UTC(2026,11,10,10);const w=new SquadronWar({members:()=>crew,say:x=>said.push(x),now:()=>t,...extra});w.said=said;w.at=v=>{t=v;};w.state.night.id=1;w.state.night.startedAt=t;return w;};

test('a race scores the top ten for their wings and the best wing takes the bonus',()=>{
  const w=make(),e=w.race({outcome:'finished',crewList:[{key:'b1',name:'OrbitOtter',place:1},{key:'g1',name:'NebulaKnight',place:2},{key:'r1',name:'IonWake',place:3},{key:'g2',name:'AuroraFox',place:4},{key:'x',name:'NoWing',place:5},{key:'r2',name:'CometCass',place:0}]});
  assert.deepEqual(e.gains,{red:15,gold:18+12+50,blue:25});assert.equal(e.winner,'gold');assert.deepEqual(w.state.night.scores,{red:15,gold:80,blue:25});
  assert.equal(w.race({outcome:'finished',practice:true,crewList:[{key:'b1',place:1}]}),null,'practice races do not score');
});
test('only a wing\'s best scorers count, and a level top pays no bonus',()=>{
  const w=make();w.configure({bestCount:1});
  const e=w.award('race','Race',[{key:'r1',points:10},{key:'r2',points:9},{key:'g1',points:10}],{bonus:50});
  assert.deepEqual(e.gains,{red:10,gold:10,blue:0});assert.equal(e.winner,'');
});
test('the Dreadnought scores damage, the top wing and the final blow',()=>{
  const w=make(),e=w.dread({outcome:'victory',lastHit:{key:'b1'},pilots:[{key:'r1',name:'IonWake',damage:1250},{key:'g1',name:'NebulaKnight',damage:900},{key:'b1',name:'OrbitOtter',damage:400}]});
  assert.deepEqual(e.gains,{red:12+50,gold:9,blue:4+25});
});
test('a Versus win counts as a clash only against another wing',()=>{
  const w=make();
  assert.equal(w.versus({type:'finish',winner:0,players:[{login:'ionwake'},{login:'orbitotter'}]}).gains.red,50);
  assert.equal(w.versus({type:'finish',winner:1,players:[{login:'ionwake'},{login:'cometcass'}]}).gains.red,10);
  assert.equal(w.versus({type:'finish',winner:0,players:[{login:'stranger'},{login:'ionwake'}]}),null);
});
test('quiz answers, chat and missions add up; chat stops at its cap',()=>{
  const w=make();w.quizAnswer({key:'g1',name:'NebulaKnight'});w.quizAnswer({key:'g1',name:'NebulaKnight'});w.quizAnswer({key:'b1',name:'OrbitOtter'});
  assert.equal(w.quizRound().gains.gold,50);assert.equal(w.state.night.scores.gold,70);
  for(let i=0;i<30;i++)w.chat('r1');assert.equal(w.state.night.scores.red,20);
  w.missions({r1:2});w.missions({r1:3});assert.equal(w.state.night.scores.red,45);
});
test('settling a night pays league points, names the wing leaders and starts a fresh night',()=>{
  const w=make();w.award('race','Race',[{key:'g1',points:25},{key:'r1',points:18}],{bonus:50});
  const r=w.settle();assert.equal(r.winner,'gold');assert.deepEqual(r.rows.map(x=>[x.id,x.league]),[['gold',3],['red',1],['blue',0]]);
  assert.equal(w.state.leaders.gold.name,'NebulaKnight');assert.deepEqual(w.state.night.scores,{red:0,gold:0,blue:0});assert.equal(w.state.all.gold,75);
  assert.match(w.said[0],/Gold Wing wins the night/);assert.throws(()=>w.settle(),/No wing has scored/);
});
test('a new stream settles the last one, and a new month crowns the champions',()=>{
  let champs=null;const w=make({onChampions:list=>{champs=list;}});w.award('race','Race',[{key:'b1',points:25}],{});
  assert.equal(w.stream(2),null,'a stream id that changes mid-night keeps the night going');w.at(Date.UTC(2026,11,10,16));
  const res=w.stream(3);assert.equal(res.winner,'blue');assert.equal(w.state.night.id,3);assert.equal(w.state.season.league.blue,3);
  w.at(Date.UTC(2027,0,3,10));w.award('race','Race',[{key:'r1',points:25}],{});w.state.night.startedAt=Date.UTC(2027,0,3,10);w.settle();
  assert.deepEqual(champs.map(c=>c.key),['b1']);assert.equal(w.state.history.seasons[0].champion,'blue');assert.equal(w.state.season.league.red,3);assert.equal(w.state.season.league.blue,0);
});
test('the scoreboard shows around games unless set to always or off',()=>{
  const w=make();assert.equal(w.overlay().show,false);assert.equal(w.overlay({busy:'Slipstream Race'}).show,true);
  w.award('race','Race',[{key:'b1',points:25}],{});assert.equal(w.overlay().show,true);
  w.configure({show:'off'});assert.equal(w.overlay({busy:'x'}).show,false);
  assert.equal(normalizeWar({show:'sometimes',bestCount:0,dread:{per:0}}).show,WAR_DEFAULTS.show);assert.equal(normalizeWar({dread:{per:0}}).dread.per,1);
});
