// Voyager Mining visuals: the system map, where an ore sits on it, the value chart and the kit's combined effect.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const load=async f=>{const c={globalThis:null,btoa,atob};c.globalThis=c;vm.createContext(c);vm.runInContext(await readFile(new URL('../'+f,import.meta.url),'utf8'),c);return c;};
const mining=async()=>(await load('voyager-mining.js')).VoyagerMining.engine;

test('Mining draws the same system map as Freight',async()=>{
  const m=await mining(),f=(await load('voyager-freight.js')).VoyagerFreight.engine,gm={},names=['Stanton (Star)','Hurston','Crusader','ArcCorp','MicroTech','Pyro Gateway (Stanton system)'];
  names.forEach((a,i)=>names.forEach((b,j)=>{if(i<j)gm[f.pairKey(a,b)]=10+((i*7+j*13)%40);}));
  assert.equal(JSON.stringify(m.systemMap(gm,names)),JSON.stringify(f.systemMap(gm,names)));assert.equal(m.systemMap(null,names),null);
});
test('a mining place is put on its orbit: itself, its planet, or the star',async()=>{
  const m=await mining(),known=new Map(['Stanton (Star)','Hurston','Crusader','MicroTech','ArcCorp'].map(b=>[b.toLowerCase(),b]));
  const data={places:[{n:'Aberdeen',s:'Stanton',t:'Moon',p:'Hurston'},{n:'Hurston',s:'Stanton',t:'Planet',p:'Stanton'},{n:"Adair's Retreat",s:'Stanton',t:'Outpost',p:'Euterpe'},{n:'microTech',s:'Stanton',t:'Planet',p:'Stanton'},
    {n:'Mining Base sites',s:'Stanton',t:'Asteroid',p:'Stanton'},{n:'Stanton',s:'Stanton',t:'Star',p:''},{n:'Outpost X',s:'Stanton',t:'Outpost',p:'Aberdeen'},{n:'Nowhere',s:'Stanton',t:'Outpost',p:'Unknown Rock'},{n:'Adir',s:'Pyro',t:'Moon',p:'Pyro V'}],
    ores:[{name:'Gold',ship:[[0,1,1000,4,1],[1,1,1000,2,1],[4,1,1000,3,2],[7,1,1000,1,1],[8,1,1000,9,1]],roc:[],fps:[]}]};
  const at=i=>m.orbitOf(data.places[i],data,known);
  assert.equal(at(0),'Hurston');assert.equal(at(1),'Hurston');assert.equal(at(2),'MicroTech','an outpost on a moon that is not listed: the moon\'s planet');assert.equal(at(3),'MicroTech','names match whatever their capitals');
  assert.equal(at(4),'Stanton (Star)');assert.equal(at(5),'Stanton (Star)');assert.equal(at(6),'Hurston','outpost, then moon, then planet');assert.equal(at(7),null);assert.equal(at(8),null,'another system\'s bodies are not on this map');
  const sp=m.oreSpots(data,data.ores[0],'ship','Stanton',known);
  assert.equal(JSON.stringify(sp.spots),JSON.stringify([{body:'Hurston',places:['Aberdeen','Hurston'],weight:6},{body:'Stanton (Star)',places:['Mining Base sites'],weight:6}]));assert.equal(JSON.stringify(sp.off),'["Nowhere"]');
  const svg=m.oreMapSvg({'Stanton (Star)':[0,0],Hurston:[.5,.2],Crusader:[-.4,.3]},sp.spots,'Stanton');assert.match(svg,/^<svg viewBox="0 0 520 350" role="img" aria-label="Map of Stanton with 2 numbered areas/);assert.equal(m.oreMapSvg(null,sp.spots,'Stanton'),'');
});
test('the value chart has a dot per priced ore and escapes names; the kit effect adds modifiers up',async()=>{
  const m=await mining(),row=(name,value,resistance,instability)=>{const ore={name,resistance,instability};return {ore,value,difficulty:m.difficulty(ore)};};
  const rows=[row('Quantainium',146806,.95,1000),row('Gold',6000,.2,100),row('<b>x</b>"',900,0,0),row('Unpriced',0,0,0)];
  const svg=m.scatterSvg(rows,'Gold');assert.equal((svg.match(/<g data-ore=/g)||[]).length,3,'an ore with no price has no dot');assert.ok(!/<b>/.test(svg));assert.match(svg,/data-ore="Gold"[\s\S]*font-weight:700/);
  assert.equal(m.scatterSvg(rows.slice(3)),'');assert.equal(m.scatterSvg([rows[0]]),'','one dot is not a chart');
  const fit={best:{res:-30,win:-40,inst:null},modules:[{res:-15,win:30},{rate:20}],gadgets:[{gear:{inst:-70,res:10}}]};
  assert.equal(JSON.stringify(m.kitEffect(fit)),JSON.stringify([{label:'Resistance',value:-35,good:true},{label:'Instability',value:-70,good:true},{label:'Charge window',value:-10,good:false},{label:'Charge rate',value:20,good:true}]));
  assert.equal(m.kitEffect({best:null,modules:[],gadgets:[]}).length,0);
});
test('the Mining page carries the charts and reads the distances',async()=>{
  const js=await readFile(new URL('../voyager-mining.js',import.meta.url),'utf8');for(const id of ['scatter','oreMap','mapList','fitCharts','refineCharts'])assert.ok(js.includes('data-id="'+id+'"'),id);
  assert.match(js,/distancesUrl=pricesUrl\?pricesUrl\+'\/distances'/);
});
