// Voyager Hangar: the parts that work without a browser.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url),{engine}=require('../voyager-hangar.js'),{parseHangar,bestFor,covered,roleOf,canon,ROLES,KNOWN}=engine;
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');

test('ship names are tidied to the known spelling and each known ship has one use',()=>{
  assert.equal(canon('  hull c '),'Hull C');assert.equal(canon('PERSEUS'),'Perseus');assert.equal(canon('My Custom Ship'),'My Custom Ship');assert.equal(canon(''),'');assert.equal(canon('x'.repeat(80)).length,48);
  assert.equal(canon('zeus mk ii cl',['Zeus Mk II CL']),'Zeus Mk II CL');
  assert.equal(roleOf('Hull C'),'Hauling');assert.equal(roleOf('prospector'),'Mining');assert.equal(roleOf('Vulture'),'Salvage');assert.equal(roleOf('Guardian MX'),'Combat');assert.equal(roleOf('Cutlass Red'),'Medical');assert.equal(roleOf('Starfarer'),'Refuel');assert.equal(roleOf('Something New'),'Other');
  assert.equal(new Set(KNOWN.map(n=>n.toLowerCase())).size,KNOWN.length,'no ship is listed twice');for(const n of KNOWN)assert.ok(ROLES.includes(roleOf(n)));
});
test('a pasted hangar: an export file or a plain list, with counts added up',()=>{
  assert.deepEqual(parseHangar('2x Perseus\nhull c\n- Pitbull x4\n1. Carrack\n\n3) 85X; 2 x vulture'),[{ship:'Perseus',n:2},{ship:'Hull C',n:1},{ship:'Pitbull',n:4},{ship:'Carrack',n:1},{ship:'85X',n:1},{ship:'Vulture',n:2}]);
  assert.deepEqual(parseHangar(JSON.stringify([{name:'perseus',lti:true},{name:'Perseus'},{ship_name:'Vulture',count:2},{model:{name:'Hull C'}},'Carrack',{},null,7])),[{ship:'Perseus',n:2},{ship:'Vulture',n:2},{ship:'Hull C',n:1},{ship:'Carrack',n:1}]);
  assert.deepEqual(parseHangar(JSON.stringify({ships:[{name:'Arrow'}]})),[{ship:'Arrow',n:1}]);assert.deepEqual(parseHangar(''),[]);assert.deepEqual(parseHangar('{"nothing":1}'),[]);
  assert.equal(parseHangar(Array.from({length:400},(_,i)=>'Ship number '+i).join('\n')).length,150);assert.ok(!JSON.stringify(parseHangar('99x <b>Perseus</b>')).includes('100'));
});
test('the best ship for a job comes from what each ship is used for; haulers are ranked by hold',()=>{
  const scu={'Hull C':4608,'Zeus Mk II CL':128},ships=[{ship:'Zeus Mk II CL',n:1},{ship:'Hull C',n:1},{ship:'Prospector',n:1},{ship:'Guardian MX',n:1},{ship:'Arrow',n:2},{ship:'Carrack',n:1,role:'Medical'}],best=bestFor(ships,n=>scu[n]||0),by=Object.fromEntries(best.map(b=>[b.job,b]));
  assert.equal(by.Freight.ship,'Hull C');assert.match(by.Freight.why,/4,608 SCU/);assert.deepEqual(by.Freight.others,['Zeus Mk II CL']);assert.equal(by.Freight.tab,'freight');
  assert.equal(by.Mining.ship,'Prospector');assert.match(by.Mining.why,/only/);assert.equal(by['Bounty and combat'].ship,'Guardian MX');assert.match(by['Bounty and combat'].why,/One of 2/);
  assert.equal(by['Medical and rescue'].ship,'Carrack','a use the member set wins over the usual one');assert.equal(by.Salvage.ship,'');assert.match(by.Salvage.why,/Nothing/);
  const c=covered(ships);assert.deepEqual(c.missing,['Salvage','Refuel','Exploration']);assert.equal(c.have.length,4);assert.equal(covered([]).have.length,0);
});
test('the Hangar tab is wired into the site and never sends a member\'s notes',async()=>{
  const html=await read('site/viewer/index.html'),comp=await read('site/viewer/companion.js'),sw=await read('site/viewer/sw.js'),build=await read('site/build-site.mjs'),src=await read('voyager-hangar.js');
  assert.match(html,/id="hangar-root"/);assert.match(html,/hangar\.js\?v=/);assert.match(html,/VoyagerHangar\?\.mount/);assert.match(comp,/\['hangar','Hangar'/);assert.match(comp,/hangar:'ops'/);assert.match(sw,/'hangar\.js','hangar\.css'/);assert.match(build,/voyager-hangar\.js/);
  assert.match(src,/ships:list\.map\(s=>\(\{ship:s\.ship,n:s\.n\}\)\)/,'only the ship and count go to the org');
});
