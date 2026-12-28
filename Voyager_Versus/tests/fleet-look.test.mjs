import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {FleetLook,normalizeLook,LOOK_DEFAULTS} from '../local/fleet-look.mjs';

test('the alert look starts from the defaults and ignores values it does not know',()=>{
  assert.deepEqual(normalizeLook(),{...LOOK_DEFAULTS,big:{...LOOK_DEFAULTS.big},huge:{...LOOK_DEFAULTS.huge}});
  const l=normalizeLook({pos:'sideways',align:'left',size:9,hold:60,exit:'explode',sound:'yes',fold:false,big:{gift:'x',bits:500},huge:{gift:2,bits:100}});
  assert.equal(l.pos,'top');assert.equal(l.align,'left');assert.equal(l.size,2);assert.equal(l.hold,20);assert.equal(normalizeLook({hold:14}).hold,14);assert.equal(l.exit,'retract');
  assert.equal(l.sound,true);assert.equal(l.fold,false);assert.equal(l.fireworks,true);assert.equal(l.style,'glass');assert.equal(normalizeLook({style:'classic'}).style,'classic');assert.equal(normalizeLook({style:'neon'}).style,'glass');assert.equal(normalizeLook({fireworks:false}).fireworks,false);assert.equal(l.big.gift,10);assert.equal(l.big.bits,500);
  assert.equal(l.huge.gift,10,'the largest line never starts below the large one');assert.equal(l.huge.bits,500);
});
test('a saved change keeps the other settings and is written to the data folder',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'vfl-')),a=await new FleetLook({dataDir:dir}).load();
  a.save({pos:'bottom',messages:false});const v=a.save({size:1.3});
  assert.equal(v.look.pos,'bottom');assert.equal(v.look.messages,false);assert.equal(v.look.size,1.3);assert.equal(v.revision,2);
  await a.saving;assert.equal(JSON.parse(await readFile(join(dir,'fleet-look.json'),'utf8')).look.pos,'bottom');
  const b=await new FleetLook({dataDir:dir}).load();assert.equal(b.look.size,1.3);assert.equal(b.look.messages,false);
  assert.equal(b.reset().look.pos,'top');
});
