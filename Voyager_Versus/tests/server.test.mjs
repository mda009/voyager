import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,mkdir,copyFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
test('Local host serves assets, rejects unauthorized controls and shares authoritative state',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'voyager-test-')),port=18743,base=`http://127.0.0.1:${port}`;
  const child=spawn(process.execPath,[fileURLToPath(new URL('../local/server.mjs',import.meta.url))],{env:{...process.env,VOYAGER_DATA_DIR:dir,VOYAGER_PORT:String(port)},stdio:['ignore','pipe','pipe']});
  try{
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Host startup timeout')),5000);child.stdout.on('data',d=>{if(d.toString().includes('Control panel:')){clearTimeout(timer);resolve();}});child.once('exit',code=>reject(new Error('Server exited '+code)));});
    assert.equal((await fetch(base+'/')).status,200);
    const material=await fetch(base+'/materials/hull-basecolor-4096.webp');
    assert.equal(material.status,200);assert.equal(material.headers.get('content-type'),'image/webp');
    assert.ok((await material.arrayBuffer()).byteLength>100000);
    const ships=await fetch(base+'/voyager-ships.mjs');
    assert.equal(ships.status,200);assert.match(ships.headers.get('content-type'),/javascript/);
    const source=await ships.text();assert.match(source,/export function rawShip/);assert.doesNotMatch(source,/ctm/i);
    assert.equal((await fetch(base+'/ships/paladin.ctm')).status,404,'third-party meshes are gone');
    assert.equal((await fetch(base+'/local/data/rankings.json')).status,404);
    assert.equal((await fetch(base+'/api/admin',{headers:{Origin:'https://evil.example'}})).status,403);
    assert.equal((await fetch(base+'/api/control',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"type":"demo"}'})).status,403);
    const {token}=await(await fetch(base+'/api/admin')).json();
    const post=async data=>(await fetch(base+'/api/control',{method:'POST',headers:{'Content-Type':'application/json','X-Voyager-Token':token},body:JSON.stringify(data)})).json();
    assert.equal((await fetch(base+'/api/live-overlay/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,403);
    assert.equal((await fetch(base+'/api/live-overlay',{headers:{Origin:'https://evil.example'}})).status,403);
    const livePost=async(path,data)=>fetch(base+'/api/live-overlay/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Voyager-Token':token},body:JSON.stringify(data)});
    assert.equal((await livePost('feed',{schema:1,demo:true,platforms:{}})).status,400);
    assert.equal((await livePost('feed',{schema:1,connected:true,platforms:{twitch:{metrics:{viewers:{value:123,at:Date.now()}}}}})).status,200);
    await livePost('settings',{visible:false,opacity:20});
    const overlay=await (await fetch(base+'/api/live-overlay')).json();assert.equal(overlay.config.visible,false);assert.equal(overlay.feed.platforms.twitch.metrics.viewers.value,123);
    const offlineRepair=await post({type:'rewards_preview'});assert.equal(offlineRepair.ok,false);assert.match(offlineRepair.message,/connection/);
    const badPlan=await post({type:'rewards_apply',value:{planId:'invalid'}});assert.equal(badPlan.ok,false);assert.match(badPlan.message,/Preview/);
    assert.equal((await post({type:'demo'})).ok,false);
    assert.equal((await post({type:'command',value:{login:'pilot_one',name:'Pilot One',text:'!versus'}})).ok,false);
    const a=await(await fetch(base+'/api/state')).json(),b=await(await fetch(base+'/api/state')).json();
    assert.equal(a.game.phase,'lobby');assert.equal(a.game.caller,null);assert.deepEqual(a.game.caller,b.game.caller);assert.equal(a.game.round,0);
    const abort=new AbortController();const response=await fetch(base+'/api/events',{signal:abort.signal});
    assert.match(response.headers.get('content-type'),/event-stream/);
    const {value}=await response.body.getReader().read();assert.match(new TextDecoder().decode(value),/"phase":"lobby"/);abort.abort();
    assert.equal((await post({type:'command',value:{login:'pilot_two',name:'Pilot Two',text:'!versus'}})).ok,false);
    const matched=(await(await fetch(base+'/api/state')).json()).game;assert.equal(matched.phase,'lobby');assert.equal(matched.players.length,0);assert.equal(matched.round,0);
    assert.equal((await post({type:'connect',value:{url:'file:///etc/passwd'}})).ok,undefined);
    assert.equal((await post({type:'ready_alert_test'})).ok,true);
    const ready=(await(await fetch(base+'/api/state')).json());
    assert.equal(ready.announcements.readyAlert.test,true);assert.equal(ready.announcements.readyAlert.durationMs,12000);
    assert.equal(ready.game.phase,'lobby');assert.equal(ready.game.round,0);
    assert.equal((await fetch(base+'/versuscall.html')).status,200);
    const audio=await fetch(base+'/Versus_AreYouReady.wav',{headers:{Range:'bytes=0-43'}});
    assert.equal(audio.status,206);assert.equal((await audio.arrayBuffer()).byteLength,44);
    // Streamer.bot actions page (2.20.41): token-guarded; the Goal FX overlay poll is open to OBS pages (even file:// ones).
    assert.equal((await fetch(base+'/api/streamerbot')).status,403);
    assert.equal((await fetch(base+'/api/goalfx/control',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"kind":"rearm"}'})).status,403);
    const sb=await(await fetch(base+'/api/streamerbot',{headers:{'X-Voyager-Token':token}})).json();
    assert.equal(sb.connected,false);assert.deepEqual(sb.actions,[]);assert.ok(sb.presets.length>5);assert.ok(sb.presets.every(p=>p.state==='offline'));
    const sbPost=async(path,data)=>(await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','X-Voyager-Token':token},body:JSON.stringify(data)})).json();
    const offline=await sbPost('/api/streamerbot/run',{key:'goals.read'});assert.equal(offline.ok,false);assert.match(offline.message,/not connected/);
    const play=await sbPost('/api/goalfx/control',{kind:'play',tier:'platinum'});assert.equal(play.ok,true);assert.equal(play.command.id,1);
    const poll=await fetch(base+'/api/goalfx/overlay?since=0',{headers:{Origin:'null'}});assert.equal(poll.status,200);assert.equal(poll.headers.get('access-control-allow-origin'),'*');
    const polled=await poll.json();assert.equal(polled.commands.length,1);assert.equal(polled.commands[0].tier,'platinum');assert.equal((await(await fetch(base+'/api/goalfx/overlay?since=1')).json()).commands.length,0);
    assert.equal((await fetch(base+'/api/streamerbot',{headers:{'X-Voyager-Token':token,Origin:'null'}})).status,403);
    const fleet=await fetch(base+'/api/fleet/overlay',{headers:{Origin:'null'}});assert.equal(fleet.status,200);assert.equal(fleet.headers.get('access-control-allow-origin'),'*');assert.equal((await fleet.json()).state,null,'no fleet state until Streamer.bot broadcasts one');
    await post({type:'pause'});const before=(await(await fetch(base+'/api/state')).json()).game.time;
    await new Promise(r=>setTimeout(r,250));assert.equal((await(await fetch(base+'/api/state')).json()).game.time,before);
  }finally{if(child.exitCode===null){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}await rm(dir,{recursive:true,force:true});}
});

test('Bundled Voyager Control and the game share one host without exposing game runtime files',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'voyager-control-test-')),bundle=join(dir,'Voyager_Versus'),port=18744,base=`http://127.0.0.1:${port}`;
  await mkdir(join(bundle,'local'),{recursive:true});await mkdir(join(bundle,'dist'),{recursive:true});
  for(const file of ['server.mjs','rewards.mjs','availability.mjs','streamerbot.mjs','stream-entries.mjs','live-overlay.mjs','match-chat.mjs','pilot-leaderboard.mjs','public-site.mjs','connection-config.mjs','community.mjs','boss.mjs','medals.mjs','cards.mjs','engage.mjs','actions.mjs','fleet-camera.mjs','moments.mjs','stage.mjs','sources.mjs','rotation.mjs','payer.mjs','intel.mjs','intel-sources.mjs','requests.mjs','doorframe.mjs','prospect.mjs','bounty.mjs','race.mjs','battleship.mjs','youtube-subs.mjs','game-calls.mjs','mvp-correction.mjs','points-audit.mjs','awards.mjs','flight.mjs','live-feed.mjs','tier-sub-correction.mjs','tier-credit.mjs','raffle.mjs','subathon.mjs','pledge-store.mjs','wrapped.mjs','lost-credit.mjs','back-pay.mjs','finance.mjs','fleet-look.mjs','sctc-log.mjs','squadron-war.mjs','tickets.mjs'])await copyFile(fileURLToPath(new URL('../local/'+file,import.meta.url)),join(bundle,'local',file));
  await copyFile(fileURLToPath(new URL('../dist/engine.mjs',import.meta.url)),join(bundle,'dist/engine.mjs'));
  await writeFile(join(bundle,'dist/index.html'),'<h1>Game</h1>');
  await writeFile(join(dir,'Voyager_Command_Center.html'),'<a href="Voyager_Versus.html">Voyager Versus</a>');await writeFile(join(dir,'Voyager_Stream_Deck.html'),'<a href="Voyager_Versus.html">Voyager Versus</a> Live');
  await writeFile(join(dir,'Voyager_Versus.html'),'<iframe src="/?embedded=1"></iframe>');
  await writeFile(join(dir,'versus-control.js'),'const host="shared";');
  await writeFile(join(bundle,'local/private.txt'),'must not be served');
  const child=spawn(process.execPath,[join(bundle,'local/server.mjs')],{env:{...process.env,VOYAGER_DATA_DIR:join(dir,'data'),VOYAGER_PORT:String(port)},stdio:['ignore','pipe','pipe']});
  try{
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Host startup timeout')),5000);child.stdout.on('data',d=>{if(d.toString().includes('Control panel:')){clearTimeout(timer);resolve();}});child.once('exit',code=>reject(new Error('Server exited '+code)));});
    assert.equal((await(await fetch(base+'/api/health')).json()).voyagerControl,true);
    assert.match(await(await fetch(base+'/control/')).text(),/Voyager Versus/);
    assert.match(await(await fetch(base+'/control/Voyager_Versus.html')).text(),/embedded=1/);
    assert.match((await fetch(base+'/control/versus-control.js')).headers.get('content-type'),/javascript/);
    assert.equal((await fetch(base+'/?embedded=1')).status,200);
    for(const path of ['/control/Voyager_Versus/local/private.txt','/control//Voyager_Versus/local/private.txt','/control/Voyager_Versus/local/data/economy.json'])assert.equal((await fetch(base+path)).status,404,path);
    assert.equal((await fetch(base+'/api/admin',{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
  }finally{if(child.exitCode===null){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}await rm(dir,{recursive:true,force:true});}
});

test('2.38.1 the game overlays carry a build number that the release bump keeps in step, and the host hides a game from its own source while the stage shows it',async()=>{
  const {readFile}=await import('node:fs/promises');const root=new URL('../../',import.meta.url),version=JSON.parse(await readFile(new URL('package.json',root),'utf8')).version;
  for(const f of ['Voyager_Bounty_Overlay.html','Voyager_Prospect_Overlay.html','Voyager_Battleship_Overlay.html']){const s=await readFile(new URL(f,root),'utf8');assert.ok(s.includes("const BUILD='"+version+"'"),f+' BUILD must be '+version);assert.match(s,/d\.version!==BUILD/);}
  const srv=await readFile(new URL('Voyager_Versus/local/server.mjs',root),'utf8');assert.match(srv,/up&&!fromStage\(req\)\?\{serverAt:o\.serverAt,hunt:null,stage:true/);assert.match(srv,/up&&!fromStage\(req\)\?\{serverAt:o\.serverAt,run:null,stage:true/);
  assert.ok(/[?&]stage=1(&|$)/.test('http://127.0.0.1:8740/control/Voyager_Bounty_Overlay.html?stage=1&quality=balanced'));assert.ok(!/[?&]stage=1(&|$)/.test('http://127.0.0.1:8740/control/Voyager_Bounty_Overlay.html'));
});
