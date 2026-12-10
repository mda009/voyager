// Voyager Flight recorder: the protobuf reader, the telemetry client (against a real local HTTP/2 server), the Game.log
// parser and tail, the session model, the uplink and the settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import http2 from 'node:http2';
import {mkdtemp,writeFile,appendFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {decode,encode,fields,grpcFrame} from '../protobuf.mjs';
import {grpcSplitter,openTelemetry,TELEMETRY_PATH} from '../telemetry-client.mjs';
import {parseLine,lineTime,tailFile,defaultLogPaths} from '../game-log.mjs';
import {place,ship,isNpcName} from '../places.mjs';
import {FlightSession,sessionId,distanceText,QT_ENTER} from '../session.mjs';
import {openUplink,sourceUrl} from '../uplink.mjs';
import {readConfig,demoScript,firstLogTime,newKey,EXAMPLE_CONFIG} from '../recorder.mjs';

const T0=Date.UTC(2026,11,10,4,0,0);
const flying=(speed,landed=false,extra={})=>({vehicle:{state:{name:'DRAK_Cutlass_Black_948031347757',class_name:'DRAK_Cutlass_Black',type:'SPACESHIP',
  flight:{state:{is_landed:landed},instruments:{speed,hydrogen_fuel:.8,quantum_fuel:.5,g_meter:{current:extra.g??1,max:11},altitude:extra.alt??500,heading:extra.heading??90}}}},
  actor:{vitals:{health:{current:extra.hp??100,max:100}},state:{locomotion:'SEATED',crew_role:'PILOT',uec_balance:extra.balance??0}},...(extra.events?{events:{events:extra.events.map(type=>({type}))}}:{})});
const onFoot=(extra={})=>({actor:{vitals:{health:{current:100,max:100}},state:{locomotion:'ON_FOOT',uec_balance:extra.balance??0}},...(extra.events?{events:{events:extra.events.map(type=>({type}))}}:{})});
const stamp=ms=>'<'+new Date(ms).toISOString()+'> ';

// ---------- protobuf ----------
test('protobuf: a frame survives encode and decode, and defaults are left out',()=>{
  const frame=flying(212.5,false,{g:3.25,alt:1500,balance:1234567890123});
  const back=decode(encode(frame));
  assert.equal(back.vehicle.state.class_name,'DRAK_Cutlass_Black');assert.equal(back.vehicle.state.type,'SPACESHIP');
  assert.equal(back.vehicle.state.flight.instruments.speed,212.5);assert.equal(back.vehicle.state.flight.instruments.g_meter.current,3.25);
  assert.equal(back.vehicle.state.flight.state.is_landed,undefined,'false is a default and is not on the wire');
  assert.equal(back.actor.state.locomotion,'SEATED');assert.equal(back.actor.state.uec_balance,1234567890123,'a 64-bit balance keeps every digit');
  assert.deepEqual(decode(encode({events:{events:[{type:'ACTOR_DEAD'},{type:'ACTOR_RESPAWN'}]}})).events.events.map(e=>e.type),['ACTOR_DEAD','ACTOR_RESPAWN']);
  assert.deepEqual(decode(Buffer.alloc(0)),{});
});
test('protobuf: unknown fields are skipped, packed floats and negative numbers are read, damage is refused',()=>{
  // field 99 (varint), field 98 (bytes) and a known field 6 (actor) with field 2.4 uec_balance = -5
  const actor=encode({actor:{state:{uec_balance:-5}}});
  const withUnknown=Buffer.concat([Buffer.from([0x98,0x06,0x2a]),Buffer.from([0x92,0x06,0x03,1,2,3]),actor]);
  assert.equal(decode(withUnknown).actor.state.uec_balance,-5);
  const faces=Buffer.alloc(8);faces.writeFloatLE(.5,0);faces.writeFloatLE(.25,4);
  assert.deepEqual(decode(Buffer.concat([Buffer.from([0x12,8]),faces]),'VehicleShields').faces,[.5,.25]);
  assert.throws(()=>[...fields(Buffer.from([0x0a,0x05,1]))],/Truncated/);
  assert.throws(()=>[...fields(Buffer.from([0x0b]))],/wire type/);
  assert.throws(()=>decode(Buffer.from([0x80,0x80,0x80,0x80,0x80,0x80,0x80,0x80,0x80,0x80,0x80])),/Varint|Truncated/);
});
test('the gRPC splitter joins messages that arrive in pieces',()=>{
  const a=grpcFrame(encode(flying(10))),b=grpcFrame(encode(flying(20))),all=Buffer.concat([a,b]),split=grpcSplitter();
  const got=[];for(let i=0;i<all.length;i+=7)got.push(...split(all.subarray(i,i+7)));
  assert.deepEqual(got.map(m=>decode(m).vehicle.state.flight.instruments.speed),[10,20]);
  const zipped=Buffer.from(a);zipped[0]=1;assert.throws(()=>grpcSplitter()(zipped),/Compressed/);
  const huge=Buffer.alloc(5);huge.writeUInt32BE(50*1024*1024,1);assert.throws(()=>grpcSplitter()(huge),/too large/);
});
test('the telemetry client reads a real HTTP/2 stream, and only ever asks for the read-only stream',async()=>{
  const asked=[];
  const server=http2.createServer();
  server.on('stream',(stream,headers)=>{
    asked.push([headers[':method'],headers[':path'],headers['content-type']]);
    stream.respond({':status':200,'content-type':'application/grpc'},{waitForTrailers:true});
    stream.on('wantTrailers',()=>stream.sendTrailers({'grpc-status':'0'}));
    stream.write(grpcFrame(encode(flying(100))));stream.write(grpcFrame(encode(flying(200))));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const got=[],statuses=[];
  const client=openTelemetry({port:server.address().port,onFrame:f=>got.push(f.vehicle.state.flight.instruments.speed),onStatus:s=>statuses.push(s),retryMs:60000});
  for(let i=0;i<100&&got.length<2;i++)await new Promise(r=>setTimeout(r,20));
  client.close();await new Promise(r=>server.close(r));
  assert.deepEqual(got,[100,200]);assert.equal(statuses[0],'connected');
  assert.deepEqual(asked,[['POST',TELEMETRY_PATH,'application/grpc']]);
});
test('the telemetry client waits quietly when the game is not running',async()=>{
  const statuses=[];const client=openTelemetry({port:1,onFrame:()=>{},onStatus:s=>statuses.push(s),retryMs:60000});
  for(let i=0;i<50&&!statuses.length;i++)await new Promise(r=>setTimeout(r,20));
  client.close();assert.deepEqual(statuses,['waiting']);
});

// ---------- Game.log ----------
test('Game.log lines: who, where, kills in the old and the 4.9+ formats, contracts',()=>{
  const at=T0+5000;
  assert.deepEqual(parseLine(stamp(at)+"[Notice] <Legacy login response> [CIG-net] User Login Success - Handle[Sable_Quay] - Time[1]"),{type:'handle',at,handle:'Sable_Quay'});
  assert.equal(parseLine(stamp(at)+'[Notice] <AccountLoginCharacterStatus_Character> Character: createdAt 1 - updatedAt 2 - geid 3 - accountId 4 - name Sable_Quay - state STATE_CURRENT [Team]').handle,'Sable_Quay');
  assert.deepEqual(parseLine(stamp(at)+'[Notice] <RequestLocationInventory> Player[Sable_Quay] requested inventory for Location[Stanton1_Lorville] [Team_CoreGameplayFeatures][Inventory]'),{type:'place',at,player:'Sable_Quay',code:'Stanton1_Lorville'});
  assert.deepEqual(parseLine(stamp(at)+'[Notice] <SHUDEvent_OnNotification> Added notification "Contract Accepted: Clear the bunker: " [12] to queue.'),{type:'contract',at,outcome:'accepted',title:'Clear the bunker'});
  assert.deepEqual(parseLine(stamp(at)+'[Notice] <SHUDEvent_OnNotification> Added notification "Entered Hurston Dynamics Jurisdiction: " [3] to queue.'),{type:'jurisdiction',at,name:'Hurston Dynamics'});
  assert.equal(parseLine(stamp(at)+'[Notice] <SHUDEvent_OnNotification> Added notification "Incoming call: " [3] to queue.'),null);
  const kill=parseLine(stamp(at)+"[Notice] <Actor Death> CActor::Kill: 'PU_Human-NineTails-Grunt-Male-Grunt_10_123456789012' [123456789012] in zone 'OOC_Stanton_3a_Lyria' killed by 'Sable_Quay' [123456789012] using 'GATS_BallisticGatling_Mounted_S1_123456789012' [Class GATS_BallisticGatling_Mounted_S1] with damage type 'Bullet' from direction x: -0.1, y: -0.1, z: 0.1 [Team_ActorTech][Actor]");
  assert.equal(kill.type,'death');assert.equal(kill.killer,'Sable_Quay');assert.equal(kill.weapon,'GATS_BallisticGatling_Mounted_S1');assert.equal(kill.damage,'Bullet');
  const veh=parseLine(stamp(at)+"[Notice] <Vehicle Destruction> CVehicle::OnAdvanceDestroyLevel: Vehicle 'MRAI_Guardian_QI_123456789012' [123456789012] in zone 'OOC_Stanton_3a_Lyria' [pos x: -2.0, y: 1.0, z: 6.0 vel x: 0.0, y: 0.0, z: 0.0] driven by 'unknown' [0] advanced from destroy level 1 to 2 caused by 'Sable_Quay' [123456789012] with 'Combat' [Team_VehicleFeatures][Vehicle]");
  assert.deepEqual([veh.type,veh.vehicle,veh.driver,veh.from,veh.to,veh.causer,veh.cause],['vehicle','MRAI_Guardian_QI_123456789012','unknown',1,2,'Sable_Quay','Combat']);
  const veh2=parseLine(stamp(at)+"[Notice] <Vehicle Destroyed> Vehicle 'AEGS_Gladius_555555555555' [555555555555] class 'AEGS_Gladius' (owner player [1], driver [0]) destroyed: reason [Combat] level [1] -> [2] at pos, killer 'Sable_Quay' [123456789012]");
  assert.deepEqual([veh2.vehicle,veh2.to,veh2.causer,veh2.cause],['AEGS_Gladius',2,'Sable_Quay','Combat']);
  const dead=parseLine(stamp(at)+"[Notice] <[ActorState] Dead> [ACTOR STATE][CSCActorControlStateDead::PrePhysicsUpdate] Actor 'Sable_Quay' [1] ejected from zone 'DRAK_Corsair_123456789012' [2] to zone 'ab_mine_stanton4_med_013' [3] due to previous zone being in a destroyed vehicle with detached interior. [Team_ActorTech][Actor]");
  assert.deepEqual(dead,{type:'dead',at,actor:'Sable_Quay',fromZone:'DRAK_Corsair_123456789012'});
  assert.deepEqual(parseLine(stamp(at)+'[Notice] <FatalCollision> Fatal Collision occured for vehicle DRAK_Corsair_123456789012 [Part: body, Pos: x: 1, y: 2, z: 3, Zone: ab_mine_stanton4_med_013, PlayerPilot: 1] after hitting entity: UNKNOWN'),{type:'collision',at,vehicle:'DRAK_Corsair_123456789012',zone:'ab_mine_stanton4_med_013',pilot:true});
  assert.equal(parseLine(stamp(at)+'[Notice] <SystemQuit> CSystem::Quit invoked ').type,'quit');
  assert.equal(parseLine(stamp(at)+'Player has selected point Stanton1_Lorville as their destination').code,'Stanton1_Lorville');
  assert.equal(parseLine(stamp(at)+'[Notice] something unrelated'),null);assert.equal(parseLine(''),null);assert.equal(parseLine('x'.repeat(5000)),null);
  assert.equal(parseLine("<Actor Death> CActor::Kill: 'a' [1] in zone 'z' killed by 'b' [2] using 'w' [Class unknown] with damage type 'Crash'").at,null,'a line without a time still parses');
  assert.equal(lineTime(stamp(at)+'anything'),at);assert.equal(lineTime('no time'),0);
  assert.ok(defaultLogPaths({}).some(p=>/Roberts Space Industries\\StarCitizen\\LIVE\\Game\.log$/.test(p)));
  assert.equal(defaultLogPaths({VOYAGER_GAME_LOG:'X:\\Game.log'})[0],'X:\\Game.log');
});
test('the tail reads what is appended and starts again when the game starts a new log',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'vflight-')),file=join(dir,'Game.log'),got=[];let resets=0;
  try{
    await writeFile(file,'one\r\ntwo\r\npart');
    const tail=tailFile(file,(line,replay)=>got.push([line,replay]),{intervalMs:100000,onReset:()=>resets++});
    await tail.poll();assert.deepEqual(got,[['one',true],['two',true]]);
    await appendFile(file,'ial\r\nthree\r\n');await tail.poll();
    assert.deepEqual(got.slice(2),[['partial',false],['three',false]]);
    await writeFile(file,'new\r\n');await tail.poll();
    assert.deepEqual(got.at(-1),['new',true]);assert.equal(resets,1);
    assert.equal(await firstLogTime(file),0);await writeFile(file,'junk\r\n'+stamp(T0)+'Log started\r\n');assert.equal(await firstLogTime(file),T0);
    tail.close();
    const statuses=[];const missing=tailFile(join(dir,'nope.log'),()=>{},{intervalMs:100000,onStatus:s=>statuses.push(s)});await missing.poll();missing.close();assert.deepEqual(statuses,['missing']);
  }finally{await rm(dir,{recursive:true,force:true});}
});

// ---------- names ----------
test('places and ships read as names a viewer knows',()=>{
  assert.deepEqual(place('Stanton1_Lorville'),{code:'Stanton1_Lorville',name:'Lorville',body:'Hurston',system:'Stanton'});
  assert.deepEqual([place('RR_HUR_LEO').name,place('rr_cru_l1').name,place('rr_cru_l1').body],['Everus Harbor','CRU-L1','Crusader']);
  assert.deepEqual(place('stanton1a_asd_delve_facility_004'),{code:'stanton1a_asd_delve_facility_004',name:'Delve Facility',body:'Arial',system:'Stanton'});
  assert.deepEqual([place('pyro2_outpost_col_m_trdp_indy_001').body,place('pyro5c_x').body,place('pyro6').name],['Monox','Adir','Terminus']);
  assert.equal(place('some_unknown_place_12').name,'Some Unknown Place');assert.equal(place('INVALID'),null);assert.equal(place(''),null);
  assert.deepEqual(ship('DRAK_Cutlass_Black_948031347757'),{cls:'DRAK_Cutlass_Black',name:'Drake Cutlass Black'});
  assert.equal(ship('ANVL_Valkyrie_PU_AI_NT_QIG_1234567890123').name,'Anvil Valkyrie');assert.equal(ship('Mystery_Hull').name,'Mystery Hull');assert.equal(ship(''),null);
  assert.ok(isNpcName('PU_Human-NineTails-Grunt-Male-Grunt_10_123456789012'));assert.ok(isNpcName('unknown'));assert.ok(!isNpcName('Sable_Quay'));
  assert.deepEqual([distanceText(840),distanceText(52000),distanceText(3.2e6),distanceText(4.5e10)],['840 m','52 km','3.2 Mm','45 Gm']);
});

// ---------- the session ----------
test('a flight: boarding, take-off, distance, a quantum jump, landing, with the G spike ignored',()=>{
  const s=new FlightSession({handle:'Sable_Quay'});s.begin(T0);
  s.log({type:'place',at:T0+1000,player:'Sable_Quay',code:'stanton3_area18'});
  s.log({type:'place',at:T0+1500,player:'Someone_Else',code:'stanton1_lorville'});
  s.frame(flying(0,true),T0+2000);
  for(let i=1;i<=10;i++)s.frame(flying(200,false,{g:i===5?76:2.5}),T0+2000+i*1000); // ten seconds at 200 m/s
  s.log({type:'destination',at:T0+13000,code:'stanton1_lorville'});
  for(let i=0;i<=20;i++)s.frame(flying(i<20?QT_ENTER*1000:200,false),T0+14000+i*1000);
  s.log({type:'place',at:T0+40000,player:'Sable_Quay',code:'stanton1_lorville'});
  s.frame(flying(0,true),T0+41000);
  const st=s.state(T0+41000),types=s.events.map(e=>e.type);
  assert.deepEqual(types,['place','board','takeoff','jump','place','landing']);
  assert.equal(s.events[2].text,'Took off from Area18, ArcCorp');assert.match(s.events[3].text,/^Quantum jump to Lorville · 20s · /);assert.equal(s.events[5].text,'Landed at Lorville, Hurston');
  assert.deepEqual([st.totals.takeoffs,st.totals.landings,st.totals.jumps],[1,1,1]);
  assert.equal(st.totals.topSpeed,200,'quantum speed is not a top speed');assert.equal(st.totals.maxG,11,'a one-frame spike is cut to the ship limit');
  assert.ok(st.totals.distanceM>2000&&st.totals.distanceM<QT_ENTER*1000*22);
  assert.equal(st.now.where.name,'Lorville');assert.equal(st.now.ship,'Drake Cutlass Black');assert.equal(st.now.landed,true);assert.equal(st.sid,sessionId(T0));
  // standing up and sitting down again in the same ship is not a new boarding
  s.frame(onFoot(),T0+42000);assert.equal(s.state().now.ship,'');assert.equal(s.state().now.lastShip,'Drake Cutlass Black');
  s.frame(flying(0,true),T0+50000);assert.equal(s.events.filter(e=>e.type==='board').length,1);
  // a frame gap (the game hitching) never adds more than a second of travel
  const before=s.totals.distanceM;s.frame(flying(100,false),T0+51000);s.frame(flying(100,false),T0+351000);assert.ok(s.totals.distanceM-before<=200);
});
test('money: only changes are shared, settled into one entry, and never the balance',()=>{
  const s=new FlightSession({handle:'p'});
  s.frame(onFoot({balance:431117}),T0);s.frame(onFoot({balance:443117}),T0+1000);s.frame(onFoot({balance:451117}),T0+2000);
  assert.equal(s.events.length,0,'still settling');
  s.frame(onFoot({balance:451117}),T0+6000);s.frame(onFoot({balance:0}),T0+7000);s.frame(onFoot({balance:450117}),T0+8000);s.frame(onFoot({balance:450117}),T0+12000);
  assert.deepEqual(s.events.map(e=>[e.type,e.text,e.delta]),[['money','+20,000 aUEC',20000],['money','−1,000 aUEC',-1000]]);
  assert.deepEqual([s.totals.earned,s.totals.spent],[20000,1000]);
  assert.ok(!JSON.stringify(s.state()).includes('451117')&&!JSON.stringify(s.save()).includes('balance'),'the balance is not in what is sent or saved');
  const quiet=new FlightSession({handle:'p',share:{earnings:false}});
  quiet.frame(onFoot({balance:100}),T0);quiet.frame(onFoot({balance:900}),T0+1000);quiet.frame(onFoot({balance:900}),T0+5000);
  assert.equal(quiet.events.length,0);assert.deepEqual([quiet.state().totals.earned,quiet.state().totals.spent],[0,0]);
});
test('kills, deaths and ship losses: counted once, other pilots unnamed unless names are shared',()=>{
  const s=new FlightSession({handle:'Sable_Quay'});s.begin(T0);
  const death=(victim,killer,at,damage='Bullet')=>({type:'death',at,victim,killer,zone:'z',weapon:'w',damage});
  s.log(death('PU_Human-NineTails-Grunt_10_123456789012','Sable_Quay',T0+1000));
  s.log(death('Other_Pilot','Sable_Quay',T0+2000));
  s.log(death('Third_Pilot','Fourth_Pilot',T0+3000)); // nothing to do with us
  s.log({type:'vehicle',at:T0+4000,vehicle:'AEGS_Gladius_555555555555',zone:'',driver:'unknown',from:1,to:2,causer:'Sable_Quay',cause:'Combat'});
  s.log({type:'vehicle',at:T0+4100,vehicle:'AEGS_Gladius_555555555555',zone:'',driver:'unknown',from:1,to:2,causer:'Sable_Quay',cause:'Combat'}); // the same line twice
  s.log({type:'vehicle',at:T0+4200,vehicle:'AEGS_Sabre_666666666666',zone:'',driver:'x',from:0,to:1,causer:'Sable_Quay',cause:'Combat'}); // only disabled
  assert.deepEqual(s.events.map(e=>e.text),['Took down a hostile','Killed another pilot','Destroyed an Aegis Gladius']);
  assert.deepEqual([s.totals.npcKills,s.totals.kills,s.totals.shipKills],[1,1,1]);
  // our own death: telemetry says it first, the log explains it a moment later; one death
  s.frame(flying(300,false),T0+9000);
  s.frame(onFoot({events:['ACTOR_DEAD']}),T0+10000);
  s.log({type:'dead',at:T0+10500,actor:'Sable_Quay',fromZone:'DRAK_Cutlass_Black_948031347757'});
  s.log(death('Sable_Quay','Other_Pilot',T0+11000));
  assert.equal(s.totals.deaths,1);assert.equal(s.totals.shipsLost,1);
  assert.equal(s.events.find(e=>e.type==='death').text,'Died: ship destroyed');assert.equal(s.events.find(e=>e.type==='shiplost').text,'Lost the Drake Cutlass Black (destroyed)');
  assert.ok(!JSON.stringify(s.events).includes('Other_Pilot'),'no other pilot is named');
  s.frame(onFoot({events:['ACTOR_RESPAWN','ACTOR_DOWNED']}),T0+60000);assert.deepEqual(s.events.slice(-2).map(e=>e.type),['respawn','downed']);
  s.log(death('Sable_Quay','Sable_Quay',T0+90000,'Suicide'));assert.equal(s.events.at(-1).text,'Died: backspaced');assert.equal(s.totals.deaths,2);
  s.log({type:'collision',at:T0+120000,vehicle:'DRAK_Corsair_1234567',zone:'z',pilot:true});s.log({type:'collision',at:T0+121000,vehicle:'DRAK_Corsair_1234567',zone:'z',pilot:true});
  assert.equal(s.totals.shipsLost,2);assert.equal(s.events.at(-1).text,'Lost the Drake Corsair (collision)');
  const named=new FlightSession({handle:'Sable_Quay',share:{names:true}});named.log(death('Other_Pilot','Sable_Quay',T0));named.log(death('Sable_Quay','Other_Pilot',T0+60000));
  assert.deepEqual(named.events.map(e=>e.text),['Killed Other_Pilot','Died: killed by Other_Pilot']);
  const nobody=new FlightSession({});nobody.log(death('A','B',T0));assert.equal(nobody.events.length,0,'without a handle nothing can be attributed');
});
test('contracts, jurisdictions, quitting, and events going out once',()=>{
  const s=new FlightSession({handle:'p'});s.begin(T0);
  s.log({type:'jurisdiction',at:T0+1,name:'UEE'});s.log({type:'jurisdiction',at:T0+2,name:'UEE'});
  s.log({type:'contract',at:T0+3,outcome:'accepted',title:'Clear the bunker'});s.log({type:'contract',at:T0+4,outcome:'complete',title:'Clear the bunker'});s.log({type:'contract',at:T0+5,outcome:'failed',title:'Escort'});
  assert.deepEqual(s.drainEvents().map(e=>e.text),['Entered UEE jurisdiction','Contract accepted: Clear the bunker','Contract complete: Clear the bunker','Contract failed: Escort']);
  assert.deepEqual(s.drainEvents(),[]);assert.deepEqual([s.totals.contractsDone,s.totals.contractsFailed],[1,1]);
  s.log({type:'quit',at:T0+9000});s.log({type:'quit',at:T0+9001});
  assert.equal(s.state().ended,true);assert.deepEqual(s.drainEvents().map(e=>e.text),['Left the game']);
  s.frame(onFoot(),T0+20000);assert.equal(s.state().ended,false,'telemetry again means the player is back');
  const ids=new FlightSession({handle:'p'});ids.add('kill',T0,'a');ids.add('kill',T0,'b');assert.equal(new Set(ids.events.map(e=>e.id)).size,2);
  for(let i=0;i<450;i++)ids.add('kill',T0+1+i,'x');assert.equal(ids.events.length,400);
});
test('a restarted recorder carries on: saved totals stay, replayed log lines are not counted twice',()=>{
  const lines=[{type:'handle',at:T0+100,handle:'p'},{type:'place',at:T0+1000,player:'p',code:'stanton3_area18'},{type:'death',at:T0+2000,victim:'Other',killer:'p',zone:'',weapon:'',damage:'Bullet'}];
  const first=new FlightSession({});first.begin(T0);for(const l of lines)first.log(l);first.frame(flying(100,false),T0+3000);first.frame(flying(100,false),T0+4000);
  const saved=JSON.parse(JSON.stringify(first.save()));
  const again=new FlightSession({saved});for(const l of lines)again.log(l); // the whole log is read again
  assert.equal(again.id,first.id);assert.equal(again.handle,'p');assert.equal(again.totals.kills,1);assert.equal(again.events.length,first.events.length);
  assert.equal(again.state().now.where.name,'Area18');assert.equal(again.drainEvents().length,first.events.length,'everything is offered to the site again');
  again.log({type:'death',at:T0+9000,victim:'Other',killer:'p',zone:'',weapon:'',damage:'Bullet'});assert.equal(again.totals.kills,2);
  assert.equal(new FlightSession({saved:{v:2}}).startedAt,0);
  first.log({type:'quit',at:T0+20000});const ended=new FlightSession({saved:JSON.parse(JSON.stringify(first.save()))});
  assert.equal(ended.state().ended,true,'a finished session is still finished after a restart');assert.equal(ended.state().idle,false);
});

// ---------- uplink and settings ----------
test('the uplink says hello with the key, sends only once accepted, and reconnects',async()=>{
  assert.equal(sourceUrl('https://voyagercommand.com/'),'wss://voyagercommand.com/api/flight/source');assert.equal(sourceUrl('http://127.0.0.1:8787'),'ws://127.0.0.1:8787/api/flight/source');
  assert.throws(()=>sourceUrl('http://example.com'),/https/);assert.throws(()=>sourceUrl('nonsense'));
  const made=[];class FakeSocket{constructor(url){this.url=url;this.sent=[];made.push(this);}send(d){this.sent.push(JSON.parse(d));}close(){this.onclose?.();}}
  const statuses=[];let readies=0;
  const up=openUplink({site:'https://voyagercommand.com',key:'k'.repeat(20),role:'crew',name:'Tarn',onStatus:s=>statuses.push(s),onReady:()=>readies++,retryMs:10,WebSocketImpl:FakeSocket});
  assert.equal(up.sendState({}),false,'nothing goes out before the site has accepted the hello');
  made[0].onopen();assert.deepEqual(made[0].sent[0],{t:'hello',v:1,key:'k'.repeat(20),role:'crew',name:'Tarn'});
  made[0].onmessage({data:JSON.stringify({t:'ok',role:'crew'})});assert.equal(up.ready,true);assert.equal(readies,1);
  assert.equal(up.sendState({sid:'s1'}),true);assert.equal(up.sendEvents('s1',Array.from({length:90},(_,i)=>({id:'kill:'+i}))),true);
  assert.deepEqual(made[0].sent.slice(1).map(m=>m.t+(m.events?':'+m.events.length:'')),['state','events:40','events:40','events:10']);
  made[0].onclose();assert.equal(up.ready,false);await new Promise(r=>setTimeout(r,40));assert.equal(made.length,2,'it connects again');
  made[1].onopen();made[1].onmessage({data:JSON.stringify({t:'denied',reason:'bad key'})});made[1].onclose();
  assert.deepEqual(statuses,['connecting','connected','offline','connecting','denied: bad key']);
  up.close();assert.throws(()=>openUplink({site:'https://x.example',key:'k',WebSocketImpl:null}),/WebSocket/);
});
test('settings: the key and site are checked, telemetry is only ever read from this computer',()=>{
  assert.deepEqual(readConfig({...EXAMPLE_CONFIG,key:'a'.repeat(32)}).problems,[]);
  assert.match(readConfig(EXAMPLE_CONFIG).problems.join('|'),/"key"/);
  assert.match(readConfig({key:'a'.repeat(32),role:'crew'}).problems.join('|'),/"name"/);
  assert.match(readConfig({key:'a'.repeat(32),site:'http://evil.example'}).problems.join('|'),/"site"/);
  const far=readConfig({key:'a'.repeat(32),telemetry:{host:'10.0.0.9',port:2942}});assert.match(far.problems.join('|'),/127\.0\.0\.1/);assert.equal(far.cfg.telemetry.host,'127.0.0.1');
  assert.deepEqual(readConfig({key:'a'.repeat(32)}).cfg.share,{earnings:true,names:false,vitals:true});
  assert.match(newKey(),/^[A-Za-z0-9_-]{43}$/);assert.notEqual(newKey(),newKey());assert.deepEqual(readConfig({key:newKey()}).problems,[]);
});
test('the demo flight plays through the session model',()=>{
  const s=new FlightSession({handle:'demo'});s.begin(T0);
  for(const [t,kind,data] of demoScript()){if(kind==='frame')s.frame(data,T0+t*1000);else s.log({...data,at:T0+t*1000});}
  assert.deepEqual(s.events.map(e=>e.type),['place','zone','board','contract','takeoff','jump','zone','place','landing','contract','money','session']);
  assert.equal(s.totals.earned,48500);assert.equal(s.state().ended,true);
});
