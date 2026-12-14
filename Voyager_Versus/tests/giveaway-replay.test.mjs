// 3.8.1: a replay must not leave an unconfirmed winner unconfirmable, and the giveaway buttons must offer to switch.
// The engine's behaviour itself is exercised by the compiled check (tools/csharp-check/Test.cs) in CI; these pin the wiring.
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const root=new URL('../../',import.meta.url),read=f=>readFileSync(new URL(f,root),'utf8');
test('the engine restarts the claim window when an unconfirmed winner is replayed',()=>{
  const cs=read('Voyager_Giveaway_Engine.cs'),replay=cs.slice(cs.indexOf('if (op == "replay")'),cs.indexOf('if (op != "draw" && op != "reroll")'));
  assert.match(cs.split('\n')[0],/v10\.2/);
  assert.match(replay,/status"\] == "selected" && \(long\)current\["claimDeadline"\] > 0/);
  assert.match(replay,/current\["claimDeadline"\] = starts \+ replaySeconds \* 1000L/);
  assert.match(replay,/UpdateAudit\(state, current\)/);
  assert.ok(replay.indexOf('current["claimDeadline"] =')<replay.indexOf('MakeReveal('),'the reveal is built after the new window is set');
  assert.equal((cs.match(/\["engineVersion"\] = 10/g)||[]).length,2);
});
test('the control page times reveals as the engine does and lets a replayed winner be confirmed',()=>{
  const js=read('giveaway-control.js');
  assert.ok(!js.includes('reveal.at+20000'),'no 20-second reveal left in the control page');
  assert.match(js,/const revealMs=r=>Number\(r\?\.revealDelayMs\)\|\|\(r\?\.sequenceVersion===2\?50000:20000\)/);
  assert.match(js,/\$\('confirm'\)\.disabled=!ready\|\|expired\|\|\(!!c&&now<c\.at\+revealMs\(c\)\)/);
});
test('giveaway buttons offer to switch while a giveaway is loaded',()=>{
  const js=read('giveaway-control.js'),html=read('Giveaway_Control.html');
  assert.match(js,/b\.onclick=\(\)=>\{if\(state\?\.session\)\{askSwitch\(p\);return;\}applyPreset\(p\);\}/);
  assert.match(js,/b\.disabled=busy\|\|\(locked&&b\.dataset\.preset==='custom'\)/);
  assert.match(js,/await run\('new'\);if\(p&&!state\?\.session\)\{applyPreset\(p\)/);
  assert.match(html,/id="new-dialog-title"/);assert.match(html,/id="new-dialog-note"/);
  assert.match(html,/giveaway-control\.js\?v=3\.8\.1/);
});
test('the demo engine follows the same replay rule',()=>{
  assert.match(read('giveaway-demo.js'),/current\.status==='selected'&&current\.claimDeadline\)\{current\.claimStartsAt=now\+30000;current\.claimDeadline=now\+30000\+\(session\.claimSeconds\|\|60\)\*1000;\}/);
});
