import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Stage,normalizeSettings,STAGE_DEFAULTS,GEOMETRY,geometryFor,LAYOUTS,windowView} from '../local/stage.mjs';

const dir=()=>mkdtemp(join(tmpdir(),'voyager-stage-'));

test('Stage settings: slots, stack, corner and chat options are validated; unknown panels are refused',()=>{
  const s=normalizeSettings({slots:{left:'chat',bottomLeft:'christmas'},stack:['ticker','bucket','ticker'],pip:'bl',scene:' Live ',source:'Game',resultSeconds:30,chat:{kick:false,commands:true}});
  assert.equal(s.slots.left,'chat');assert.equal(s.slots.right,STAGE_DEFAULTS.slots.right);assert.equal(s.slots.bottomLeft,'christmas');
  assert.deepEqual(s.stack,['ticker','bucket']);assert.equal(s.pip,'bl');assert.equal(s.scene,'Live');assert.equal(s.resultSeconds,30);assert.equal(s.chat.kick,false);assert.equal(s.chat.commands,true);assert.equal(s.chat.twitch,true);
  const h=normalizeSettings({hide:'Versus ready timer, SC referral,, Versus ready timer\nCam'});assert.deepEqual(h.hide,['Versus ready timer','SC referral','Cam']);
  assert.equal(normalizeSettings({slots:{bottomLeft:'squadron',right:'dread'},stack:['dread','ticker']}).slots.bottomLeft,'squadron');
  assert.equal(normalizeSettings({slots:{left:'bar'}}).slots.left,'bar','compact goal bar can fill a stage slot');
  assert.throws(()=>normalizeSettings({slots:{left:'nope'}}),/Unknown panel/);
  assert.throws(()=>normalizeSettings({stack:['x']}),/bottom stack/);
  assert.throws(()=>normalizeSettings({pip:'tl'}),/corner/);
  assert.throws(()=>normalizeSettings({resultSeconds:2}),/5 to 60/);
});

test('Stage is up for boarding, battle and the battle report hold, or when forced; layout follows the corner choice',async()=>{
  let now=1000000;const st=await new Stage({dataDir:await dir(),now:()=>now}).load();
  assert.equal(st.active({phase:'idle'}),false);
  assert.equal(st.active({phase:'lobby'}),true);assert.equal(st.active({phase:'battle'}),true);
  assert.equal(st.active({phase:'result',endedAt:now-5000,id:'b1',outcome:'victory',leaders:[{name:'StarNova',platform:'twitch',damage:900}],mvpBonus:25}),true,'report shown for resultSeconds');
  now+=20000;assert.equal(st.active({phase:'idle'}),true,'MVP celebration keeps the stage up after the report, even once the boss is idle');
  let o=st.overlay({phase:'idle'});assert.equal(o.phase,'mvp');assert.equal(o.mvp.name,'StarNova');assert.equal(o.mvp.bonus,25);
  now+=10000;assert.equal(st.active({phase:'idle'}),false,'celebration over');
  st.lastResult=null;assert.equal(st.active({phase:'result',endedAt:now-25000,id:'b2',leaders:[]}),false,'report hold over, nobody dealt damage: no MVP window');
  st.configure({enabled:false});assert.equal(st.active({phase:'battle'}),false,'switched off');
  st.configure({enabled:true});st.force(60);assert.equal(st.active({phase:'idle'}),true,'forced from the control page');now+=61000;assert.equal(st.active({phase:'idle'}),false);
  o=st.overlay({phase:'idle'});assert.equal(o.layout,'wide');assert.deepEqual(o.geometry,geometryFor('wide','br'));
  st.configure({pip:'bl'});o=st.overlay({phase:'idle'});assert.equal(o.geometry.pip.x,8,'your scene moves to the left corner');assert.equal(o.geometry.main.x,1920-8-1440,'and the game window to the right');
  st.configure({layout:'classic'});o=st.overlay({phase:'idle'});assert.equal(o.geometry.pip.x,GEOMETRY.pip.bl.x);assert.equal(o.geometry.bottomLeft.x,GEOMETRY.bottomLeft.bl.x,'classic: the corner panel swaps sides with the game');st.configure({layout:'wide'});
  await st.saving;const again=await new Stage({dataDir:st.dataDir,now:()=>now}).load();assert.equal(again.settings.pip,'bl','settings persist');
});

test('Chat feed keeps the last messages from every platform, filters platforms and !commands, and dedupes by message id',async()=>{
  let now=5000;const st=await new Stage({dataDir:await dir(),now:()=>now}).load();
  st.chat({platform:'twitch',name:'StarNova',text:'hello',color:'#9FD4FF',role:3,sub:true,messageId:'a1'});
  st.chat({platform:'twitch',name:'StarNova',text:'hello',messageId:'a1'});
  st.chat({platform:'kick',name:'PixelDrift',text:'!join'});
  st.chat({platform:'youtube',name:'Quillon',text:'gg'});
  st.chat({platform:'twitch',name:'','text':'no name'});
  assert.equal(st.messages.length,3,'duplicate and nameless lines dropped');
  let feed=st.chatFeed();assert.equal(feed.length,2,'!commands hidden by default');assert.equal(feed[0].color,'#9fd4ff');assert.equal(feed[0].role,3);assert.equal(feed[0].sub,true);
  st.configure({chat:{commands:true,youtube:false}});feed=st.chatFeed();assert.deepEqual(feed.map(m=>m.platform),['twitch','kick']);
  for(let i=0;i<100;i++)st.chat({platform:'twitch',name:'Bot'+i,text:'line '+i});
  assert.equal(st.messages.length,80,'bounded');assert.equal(st.chatFeed().length,40,'overlay shows the last 40');
  assert.equal(st.messages.length,80);st.force(10);assert.equal(st.messages.length,80,'samples only seed an empty feed');
  const empty=await new Stage({dataDir:await dir(),now:()=>now}).load();empty.force(10);assert.ok(empty.messages.length>=5,'a test showing seeds fictional sample lines');
});

test('Move cue goes to Streamer.bot once when the stage comes up and once when it goes down, only with a scene and source named',async()=>{
  let now=1000;const sent=[];const st=await new Stage({dataDir:await dir(),now:()=>now,run:async a=>{sent.push(a);return {ok:true};},uuid:()=>'r1'}).load();
  assert.equal(await st.tick({phase:'lobby'}),null,'no scene named: nothing sent');assert.equal(sent.length,0);
  st.cue.on=false;st.configure({scene:'Live',source:'Game',hide:['Versus ready timer']});
  assert.equal(await st.tick({phase:'lobby'}),null,'the splash plays first');now+=6000;
  const r=await st.tick({phase:'lobby'});assert.equal(r.phase,'on');assert.equal(r.ok,true);assert.equal(sent.length,1);
  assert.equal(sent[0].stagePhase,'on');assert.equal(sent[0].stageScene,'Live');assert.equal(sent[0].stageSource,'Game');assert.equal(sent[0].stageX,geometryFor('wide',st.settings.pip).pip.x);assert.equal(sent[0].stageY,640);assert.equal(sent[0].stageW,768);assert.equal(sent[0].stageH,432);assert.equal(sent[0].stageFit,'screen');assert.equal(sent[0].stageZoom,1);assert.equal(sent[0].stageShift,0);assert.equal(sent[0].stageMs,1200);assert.deepEqual(JSON.parse(sent[0].stageHide),['Versus ready timer']);
  assert.equal(await st.tick({phase:'battle'}),null,'still up: no second cue');
  now+=30000;const off=await st.tick({phase:'result',endedAt:now-25000});assert.equal(off.phase,'off');assert.equal(sent.length,2);
  assert.equal(st.overlay({phase:'idle'}).cue.phase,'off');
});

test('Voyager Versus takeover (2.20.91): call, battle and result put the stage up, the champion is celebrated and earns the bonus payable; the Dreadnought wins when both are on',async()=>{
  let now=50000;const st=await new Stage({dataDir:await dir(),now:()=>now}).load();st.configure({versus:{winnerBonus:25}}); // bonus is off by default (2.20.92): a win is the 50-point reward
  const idle={phase:'idle'};
  assert.equal(st.mode(idle,{phase:'lobby'}),'','nothing on');
  // 3.11.1: a call on its own no longer puts the stage up; "the full stage straight away" restores that
  assert.equal(st.mode(idle,{phase:'calling',caller:{name:'StarNova'}}),'','the stage waits for a challenger');st.configure({versus:{onCall:'stage'}});
  assert.equal(st.mode(idle,{phase:'calling',caller:{name:'StarNova'}}),'versus');
  let o=st.overlay(idle,{phase:'calling',caller:{name:'StarNova'}});assert.equal(o.mode,'versus');assert.equal(o.splashOn,true);assert.match(o.splash.title,/STARNOVA CALLS/);assert.match(o.main.url,/index\.html\?overlay=1&stage=1/);assert.equal(o.call,null,'no card when the stage itself is up');
  st.configure({versus:{onCall:'card'}});
  o=st.overlay(idle,{phase:'battle',players:[{name:'StarNova'},{name:'Quillon'}]});assert.equal(o.splashOn,false);assert.equal(o.phase,'battle');
  const result={phase:'result',matchId:'m1',players:[{name:'StarNova',login:'starnova',userId:'123'},{name:'Quillon',login:'quillon',userId:'456'}],result:{winner:0,reason:'Hull destroyed',cancelled:false,demo:false,duration:42,rewards:[{role:'winner',amount:50},{role:'runnerUp',amount:0}]}};
  assert.equal(st.mode(idle,result),'versus');assert.equal(st.overlay(idle,result).phase,'result');
  now+=9000;o=st.overlay(idle,{phase:'lobby'});assert.equal(o.mode,'versus','arena back in the lobby, the champion celebration keeps the stage up');assert.equal(o.phase,'winner');
  assert.equal(o.celebrate.name,'StarNova');assert.equal(o.celebrate.points,75,'winner reward 50 + champion bonus 25');assert.match(o.celebrate.line,/DEFEATED QUILLON · 0:42/);
  now+=10000;assert.equal(st.mode(idle,{phase:'lobby'}),'','celebration over');
  const pay=st.bonusPayables();assert.equal(pay.length,1);assert.equal(pay[0].key,'twitch:123');assert.equal(pay[0].reward,25);assert.equal(pay[0].scope,'versus');assert.match(pay[0].title,/beat Quillon/);
  await st.saving;const again=await new Stage({dataDir:st.dataDir,now:()=>now}).load();assert.equal(again.bonusPayables().length,1,'payables persist');
  // a training (demo) win is celebrated but never paid; a cancelled call puts nothing on screen
  st.observeVersus({phase:'result',matchId:'m2',players:[{name:'Bot A',demo:true},{name:'Bot B',demo:true}],result:{winner:1,demo:true,duration:10}});assert.equal(st.bonusPayables().length,1);assert.equal(st.lastVersus.winner.name,'Bot B');
  st.observeVersus({phase:'result',matchId:'m3',players:[{name:'A'},{name:'B'}],result:{winner:null,cancelled:true}});assert.equal(st.lastVersus.winner,null);now+=9000;assert.equal(st.mode(idle,{phase:'lobby'}),'');
  // Dreadnought outranks Versus; Versus can be switched off; forced Versus preview
  assert.equal(st.mode({phase:'battle'},{phase:'battle'}),'dread');
  st.configure({versus:{enabled:false}});assert.equal(st.mode(idle,{phase:'battle'}),'');
  st.force(60,'versus');assert.equal(st.mode(idle,{phase:'lobby'}),'versus');assert.equal(st.overlay(idle,{phase:'lobby'}).splashOn,true);
  // 2.21.9: while Versus is on, the top-left column shows the Versus top pilots by default; the other slots follow the Dreadnought layout unless set
  let vo=st.overlay(idle,{phase:'lobby'});assert.equal(vo.slots.left,'pilots');assert.equal(vo.slots.right,STAGE_DEFAULTS.slots.right);assert.equal(vo.slots.bottomLeft,STAGE_DEFAULTS.slots.bottomLeft);
  st.configure({versus:{slots:{left:'',right:'standings'}}});vo=st.overlay(idle,{phase:'lobby'});assert.equal(vo.slots.left,STAGE_DEFAULTS.slots.left,'blank = same as the Dreadnought stage');assert.equal(vo.slots.right,'standings');
  st.forcedUntil=0;st.configure({enabled:true});assert.equal(st.overlay({phase:'battle'},{phase:'battle'}).slots.left,STAGE_DEFAULTS.slots.left,'the Dreadnought stage keeps its own layout');
  assert.throws(()=>normalizeSettings({versus:{slots:{left:'nope'}}}),/Unknown panel/);assert.equal(normalizeSettings({}).versus.slots.left,'pilots');assert.equal(normalizeSettings({slots:{left:'pilots'}}).slots.left,'pilots','top pilots can also fill a Dreadnought slot');
  st.configure({versus:{enabled:false}});st.force(60,'versus');
  assert.throws(()=>normalizeSettings({versus:{winnerBonus:-1}}),/Versus winner bonus/);
  assert.equal(STAGE_DEFAULTS.versus.winnerBonus,0,'no champion bonus unless the streamer sets one');
  const plain=await new Stage({dataDir:await dir(),now:()=>now}).load();plain.observeVersus(result);now+=9000;const po=plain.overlay(idle,{phase:'lobby'});assert.equal(po.celebrate.points,50,'a Versus win shows the 50-point reward');assert.equal(plain.bonusPayables().length,0);
});

test('2.38.0 Prospect Run and Bounty Hunt take over the stage like the Dreadnought: splash, the game, then the MVP celebration',async()=>{
  let now=90000;const st=await new Stage({dataDir:await dir(),now:()=>now}).load();const idle={phase:'idle'},lobby={phase:'lobby'};
  assert.equal(st.mode(idle,lobby,{}),'');assert.equal(st.mode(idle,lobby),'','older callers with no games still work');
  // Bounty Hunt
  const hunt={id:'h1',phase:'lobby',phaseEndsAt:now+30000,target:{name:'Captain Ilse Varn'},practice:false};
  let o=st.overlay(idle,lobby,{bounty:hunt});assert.equal(o.mode,'bounty');assert.equal(o.active,true);assert.equal(o.splashOn,true);assert.equal(o.splash.title,'CAPTAIN ILSE VARN');assert.deepEqual(o.splash.chips,['!TRACK']);
  assert.equal(o.main.url,'/control/Voyager_Bounty_Overlay.html?stage=1');assert.match(o.main.label,/BOUNTY HUNT/);
  hunt.phase='hunt';o=st.overlay(idle,lobby,{bounty:hunt});assert.equal(o.splashOn,false);assert.equal(o.celebrate,null);
  hunt.phase='result';hunt.phaseEndsAt=now+25000;hunt.result={outcome:'captured',target:'Captain Ilse Varn',hunters:7,mvpTickets:2,practice:false,mvp:{name:'Nova',platform:'twitch',tracks:10}};
  o=st.overlay(idle,lobby,{bounty:hunt});assert.equal(o.phase,'result');assert.equal(o.celebrate,null,'the game shows its own result card first');
  now+=25000;o=st.overlay(idle,lobby,{bounty:null});assert.equal(o.mode,'bounty','the MVP celebration keeps the stage up');assert.equal(o.phase,'mvp');
  assert.equal(o.celebrate.name,'Nova');assert.equal(o.celebrate.points,2);assert.equal(o.celebrate.pointsLabel,'GIVEAWAY TICKETS');assert.match(o.celebrate.line,/10 TRACKS/);assert.match(o.celebrate.sub,/captured · 7 hunters/);
  now+=10000;assert.equal(st.mode(idle,lobby,{bounty:null}),'','celebration over');
  // Prospect Run, called off during its result: the celebration starts at once rather than after a gap
  const run={id:'r1',phase:'contract',phaseEndsAt:now+20000,practice:false};o=st.overlay(idle,lobby,{prospect:run});assert.equal(o.mode,'prospect');assert.equal(o.splashOn,true);assert.deepEqual(o.splash.chips,['!MINE','!FIRE','!SELL']);assert.match(o.main.url,/Voyager_Prospect_Overlay\.html\?stage=1/);
  run.phase='result';run.phaseEndsAt=now+20000;run.result={grade:'gold',title:'Gold haul',crew:5,cargo:210,score:270,mvpTickets:2,practice:false,mvp:{name:'Lyra',platform:'youtube',acts:14}};st.mode(idle,lobby,{prospect:run});
  now+=3000;o=st.overlay(idle,lobby,{prospect:null});assert.equal(o.mode,'prospect');assert.equal(o.celebrate.name,'Lyra');assert.match(o.celebrate.sub,/Gold haul · 5 crew · 210 CU delivered · haul score 270/);
  now+=11000;assert.equal(st.mode(idle,lobby,{}),'');
  // priorities and switches
  assert.equal(st.mode({phase:'battle'},lobby,{bounty:{id:'h2',phase:'hunt'}}),'dread','the Dreadnought comes first');
  assert.equal(st.mode(idle,lobby,{prospect:{id:'r2',phase:'mine'},bounty:{id:'h2',phase:'hunt'}}),'prospect');
  st.configure({games:{prospect:false}});assert.equal(st.mode(idle,lobby,{prospect:{id:'r2',phase:'mine'}}),'');assert.equal(st.mode(idle,lobby,{bounty:{id:'h2',phase:'hunt'}}),'bounty');assert.equal(st.settings.games.bounty,true);
  st.configure({games:{bounty:false}});st.force(60,'bounty');assert.equal(st.mode(idle,lobby,{}),'bounty');assert.equal(st.overlay(idle,lobby,{}).splashOn,true,'a test showing plays the splash');
});

test('2.39.0 during Prospect Run and Bounty Hunt the top-left column is the game leaderboard HUD; other takeovers keep the chosen panel',async()=>{
  const st=await new Stage({dataDir:await dir(),now:()=>1000}).load();st.configure({slots:{left:'leaderboard',right:'chat',bottomLeft:'squadron'}});const idle={phase:'idle'},lobby={phase:'lobby'};
  assert.equal(st.overlay(idle,lobby,{bounty:{id:'h',phase:'hunt'}}).slots.left,'dread');assert.equal(st.overlay(idle,lobby,{prospect:{id:'r',phase:'mine'}}).slots.left,'dread');
  assert.equal(st.overlay(idle,lobby,{bounty:{id:'h',phase:'hunt'}}).slots.right,'chat');assert.equal(st.overlay({phase:'battle'},lobby,{}).slots.left,'leaderboard');
});

test('2.40.0 Battleship takes over the stage like the other games: splash, the board, the leaderboard HUD top-left, then the MVP',async()=>{
  let now=50000;const st=await new Stage({dataDir:await dir(),now:()=>now}).load();const idle={phase:'idle'},lobby={phase:'lobby'};
  const b={id:'b1',phase:'lobby',phaseEndsAt:now+30000,practice:false};let o=st.overlay(idle,lobby,{battleship:b});
  assert.equal(o.mode,'battleship');assert.equal(o.splashOn,true);assert.equal(o.splash.title,'BATTLESHIP');assert.deepEqual(o.splash.chips,['!FIRE B5']);assert.equal(o.main.url,'/control/Voyager_Battleship_Overlay.html?stage=1');assert.equal(o.slots.left,'dread');
  b.phase='battle';assert.equal(st.overlay(idle,lobby,{battleship:b}).splashOn,false);
  b.phase='result';b.phaseEndsAt=now+25000;b.result={outcome:'victory',players:6,sunk:4,ships:4,accuracy:41,mvpTickets:2,practice:false,mvp:{name:'Nova',platform:'twitch',hits:5,sinks:2}};st.mode(idle,lobby,{battleship:b});
  now+=25000;o=st.overlay(idle,lobby,{battleship:null});assert.equal(o.mode,'battleship');assert.equal(o.phase,'mvp');assert.equal(o.celebrate.name,'Nova');assert.equal(o.celebrate.points,2);
  assert.match(o.celebrate.line,/5 HITS · 2 SHIPS SUNK/);assert.match(o.celebrate.sub,/Enemy fleet sunk · 6 players · 41% accuracy/);
  now+=10000;assert.equal(st.mode(idle,lobby,{}),'');
  st.configure({games:{battleship:false}});assert.equal(st.mode(idle,lobby,{battleship:{id:'b2',phase:'battle'}}),'');assert.equal(st.settings.games.prospect,true);st.force(30,'battleship');assert.equal(st.mode(idle,lobby,{}),'battleship');
});

test('3.9.0 big game window: the game fills most of the screen, your scene is larger, nothing else overlaps',()=>{
  assert.deepEqual(Object.keys(LAYOUTS),['balanced','wide','classic']);assert.equal(STAGE_DEFAULTS.layout,'wide');assert.equal(normalizeSettings({slots:{left:'chat'}}).layout,'wide','settings saved before 3.9.0 get the new layout');
  assert.throws(()=>normalizeSettings({layout:'huge'}),/layout/);assert.equal(normalizeSettings({layout:'classic'}).layout,'classic');
  const hit=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y,area=r=>r.w*r.h,old=geometryFor('classic','br');
  for(const corner of ['br','bl']){const g=geometryFor('wide',corner),all=Object.entries(g);
    assert.ok(area(g.main)>1920*1080*.55,'game window over 55% of the screen');assert.ok(area(g.main)>area(old.main)*1.5);assert.ok(area(g.pip)>area(old.pip)*1.4,'your scene at least 40% larger');
    assert.equal(Math.round(g.main.w/g.main.h*1000),1778);assert.equal(Math.round(g.pip.w/g.pip.h*1000),1778);
    for(const [k,r] of all){assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=1920&&r.y+r.h<=1080,k+' on the screen');
      for(const [k2,r2] of all)if(k<k2&&!(k==='main'&&k2==='pip'))assert.ok(!hit(r,r2),k+' and '+k2+' do not overlap ('+corner+')');}
    const ox=Math.min(g.main.x+g.main.w,g.pip.x+g.pip.w)-Math.max(g.main.x,g.pip.x),oy=g.main.y+g.main.h-g.pip.y;assert.ok(ox*oy<area(g.main)*.05,'your scene covers under 5% of the game window');
    assert.ok(area(g.left)+area(g.right)+area(g.bottomLeft)+area(g.stack)<(area(old.left)+area(old.right)+area(old.bottomLeft)+area(old.stack))*.7,'the panels take much less room than before');}
});

test('3.9.0 the stage page cuts the covered corner out of the game window and tells the game which corner it is',async()=>{
  const {readFile}=await import('node:fs/promises'),root=new URL('../../',import.meta.url),read=f=>readFile(new URL(f,root),'utf8');
  const js=await read('stage.js');assert.match(js,/\$\('main'\)\.style\.clipPath=clip/);assert.match(js,/'&notch='\+notchOf\(d\)/);assert.match(js,/Math\.min\(rect\.w\/388,rect\.h\/520\)/);
  assert.match(await read('voyager-game-hud.css'),/html\[data-notch=br\] \.gh-legend/);assert.match(await read('Voyager_Versus/dist/brand.css'),/html\[data-notch=br\] \.arena-footer/);
  assert.match(await read('Voyager_Versus/dist/dreadnought.html'),/html\[data-notch=br\] #legend/);assert.match(await read('race-overlay.js'),/notch=q\.get\('notch'\)/);
  for(const f of ['Voyager_Battleship_Overlay.html','Voyager_Prospect_Overlay.html'])assert.match(await read(f),/dataset\.notch=/);
  assert.match(await read('Voyager_Dreadnought.html'),/<select name="layout">/);
});

test('3.9.1 your scene fills its window: same view as on stream by default, bars trimmed off',async()=>{
  const {readFile}=await import('node:fs/promises'),cs=await readFile(new URL('../../Voyager_Dreadnought_Stage.cs',import.meta.url),'utf8');
  assert.equal(STAGE_DEFAULTS.fit,'screen');const old=normalizeSettings({pip:'br'});assert.equal(old.fit,'screen');assert.equal(old.trimTop,0);assert.equal(old.trimBottom,0);
  assert.equal(normalizeSettings({fit:'source',trimTop:13}).trimTop,13);assert.throws(()=>normalizeSettings({trimTop:41}),/Trim/);assert.throws(()=>normalizeSettings({trimBottom:-1}),/Trim/);assert.throws(()=>normalizeSettings({fit:'x'}),/fit/);
  assert.deepEqual(windowView({}),{stageZoom:1,stageShift:0});
  assert.match(cs.split('\n')[0],/v1\.8/);assert.match(cs,/\["backendVersion"\]="1\.8"/);assert.match(cs,/Read\("stageFit"\)=="screen"/);assert.match(cs,/stretch\?"OBS_BOUNDS_STRETCH":"OBS_BOUNDS_SCALE_INNER"/);assert.match(cs,/canvas\[1\]\*\(\.5\+shift\)/);
  // The same sum the action does, with the owner's layout: a group larger than the canvas, placed partly off screen.
  const canvas=[3840,2160],home=[-1239,-1034,6498,4382],pip=[1144*2,640*2,768*2,432*2],fit=({stageZoom:z,stageShift:sh})=>{const kx=pip[2]/canvas[0]*z,ky=pip[3]/canvas[1]*z;return {r:[pip[0]+pip[2]/2+(home[0]-canvas[0]/2)*kx,pip[1]+pip[3]/2+(home[1]-canvas[1]*(.5+sh))*ky,home[2]*kx,home[3]*ky],row:y=>pip[1]+pip[3]/2+(y-canvas[1]*(.5+sh))*ky};};
  let v=fit(windowView({})),r=v.r;assert.ok(r[0]<pip[0]&&r[1]<pip[1]&&r[0]+r[2]>pip[0]+pip[2]&&r[1]+r[3]>pip[1]+pip[3],'the source covers the whole window');
  assert.ok(Math.abs(v.row(0)-pip[1])<1e-6&&Math.abs(v.row(2160)-pip[1]-pip[3])<1e-6,'untrimmed: the top and bottom of the screen are the top and bottom of the window');
  // a picture that sits from 280 px to 2034 px down a 2160-high screen: trim 13% and 5.8%
  v=fit(windowView({trimTop:13,trimBottom:5.8}));assert.ok(Math.abs(v.row(280)-pip[1])<3,'the picture starts at the top of the window');assert.ok(Math.abs(v.row(2034)-pip[1]-pip[3])<3,'and ends at the bottom');
});
test('3.9.2 a named camera source is sent to the camera window, and kept there during the games',async()=>{
  const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');
  let now=1e6;const sent=[],st=new Stage({dataDir:await fs.mkdtemp(path.join(os.tmpdir(),'vstage-')),now:()=>now,run:async a=>{sent.push(a);return {ok:true};},uuid:()=>'id'});
  st.configure({scene:'Live',source:'Game',camera:'  BRIO CAM ',slots:{left:'camera',right:'chat',bottomLeft:'none'},stack:['ticker'],splashSeconds:0});assert.equal(st.settings.camera,'BRIO CAM');
  let L=st.layout('dread');assert.deepEqual(L.camera,{slot:'left',...geometryFor('wide','br').left});
  L=st.layout('race');assert.equal(L.slots.left,'camera','the camera keeps its slot during a game');assert.deepEqual(L.stack,['dread','ticker'],'and the scoreboard moves to the strip');
  await st.tick({phase:'lobby'});assert.equal(sent[0].stageCam,'BRIO CAM');assert.equal(sent[0].stageCamX,1460);assert.equal(sent[0].stageCamW,452);assert.equal(sent[0].stageCamH,606);
  st.configure({camera:''});assert.equal(st.layout('dread').camera,null,'no source named: just the frame');
  st.configure({camera:'BRIO CAM',slots:{left:'leaderboard'}});assert.equal(st.layout('dread').camera,null,'no camera window chosen: nothing is moved');
  const root=new URL('../../',import.meta.url),read=f=>fs.readFile(new URL(f,root),'utf8'),cs=await read('Voyager_Dreadnought_Stage.cs');
  assert.match(cs,/string Cam\(string scene,JObject saved,double fx,double fy,string n\)/);assert.match(cs,/string CamBack\(JObject saved,string n\)/);assert.match(cs,/if\(\(bool\?\)c\["enabled"\]!=true\)SetEnabled\(scene,id,false\)/);
  assert.match(await read('stage.css'),/var\(--cx,0px\) var\(--cy,0px\)\/var\(--cw,0px\) var\(--ch,0px\)/);assert.match(await read('stage.js'),/\['--cw',cam\?cam\.w:0\]/);
});
test('3.9.3 a second camera window beside the first, the same size',async()=>{
  const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');
  let now=1e6;const sent=[],st=new Stage({dataDir:await fs.mkdtemp(path.join(os.tmpdir(),'vstage-')),now:()=>now,run:async a=>{sent.push(a);return {ok:true};},uuid:()=>'id'});
  const g=geometryFor('wide','br');assert.equal(g.right.w,g.bottomLeft.w);assert.equal(g.bottomLeft.w,g.stack.w);assert.equal(g.bottomLeft.h,g.stack.h);assert.equal(g.stack.x-g.bottomLeft.x-g.bottomLeft.w,8,'side by side');assert.ok(g.stack.x+g.stack.w<=g.pip.x-8);
  st.configure({scene:'Live',source:'Game',camera:'BRIO CAM',camera2:'Overhead',slots:{left:'dread',right:'chat',bottomLeft:'camera'},stack:['dread','camera2'],splashSeconds:0});
  const L=st.layout('race');assert.deepEqual(L.stack,['camera2'],'the second camera takes the whole place');assert.deepEqual(L.camera2,{slot:'stack',...g.stack});assert.equal(L.camera.w,L.camera2.w);assert.equal(L.camera.h,L.camera2.h);
  await st.tick({phase:'lobby'});assert.equal(sent[0].stageCam,'BRIO CAM');assert.equal(sent[0].stageCam2,'Overhead');assert.equal(sent[0].stageCam2X,760);assert.equal(sent[0].stageCam2W,368);assert.equal(sent[0].stageCam2H,226);
  st.configure({camera2:''});assert.equal(st.layout('race').camera2,null);st.configure({camera2:'Overhead',stack:['ticker']});assert.equal(st.layout('race').camera2,null);
  const cs=await fs.readFile(new URL('../../Voyager_Dreadnought_Stage.cs',import.meta.url),'utf8');assert.match(cs,/Read\("stageCam"\+n\)/);assert.match(cs,/saved\["cam"\+n\]=new JObject/);assert.match(cs,/foreach\(string n in new\[\]\{"","2"\}\)\{try\{hid\+=Cam\(scene,saved,fx,fy,n\)/);
});

test('3.10.3 Reset Versus: the stage lets go of the last Versus result and tells its page to reload',async()=>{
  const {Stage}=await import('../local/stage.mjs'),{mkdtemp,readFile}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
  let now=1000000;const st=new Stage({dataDir:await mkdtemp(join(tmpdir(),'voyager-stage-reset-')),now:()=>now});
  st.observeVersus({phase:'result',matchId:'m1',result:{winner:0,name:'NebulaKnight',at:now,duration:40},players:[{name:'NebulaKnight',login:'nebulaknight',userId:'1'},{name:'AuroraFox',login:'aurorafox',userId:'2'}]});
  assert.ok(st.lastVersus,'holding the result');assert.equal(st.versusWindow(),'result');st.force(60,'versus');const before=st.overlay(null,null,{}).resetId;
  st.release();assert.equal(st.lastVersus,null);assert.equal(st.versusWindow(),null);assert.equal(st.forcedUntil,0);assert.equal(st.overlay(null,null,{}).resetId,before+1);assert.equal(st.overlay(null,null,{}).active,false);
  const srv=await readFile(new URL('../local/server.mjs',import.meta.url),'utf8');assert.match(srv,/type==='reset'\)\{result=game\.control\('reset'\);try\{stage\.release\(\);const cue=await stage\.resend\(\.\.\.stageState\(\)\);/);
  const app=await readFile(new URL('../dist/app.mjs',import.meta.url),'utf8'),sj=await readFile(new URL('../../stage.js',import.meta.url),'utf8'),html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8'),cc=await readFile(new URL('../../Voyager_Command_Center.html',import.meta.url),'utf8');
  assert.match(app,/\(overlay\|\|stagePage\)&&s&&s\.resetId!==undefined/);assert.match(app,/send\('reset'\)/);assert.match(sj,/data\.resetId!==resetSeen\)\{location\.reload\(\)/);assert.match(html,/id="reset-versus"/);assert.match(cc,/id="vs-reset"/);
});

test('3.10.5 the chat box leaves out commands for a running game but keeps real chat; the commands setting still rules other ! lines',async()=>{
  const {Stage}=await import('../local/stage.mjs'),{mkdtemp,readFile}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
  let now=1000000;const st=new Stage({dataDir:await mkdtemp(join(tmpdir(),'voyager-stage-chat-')),now:()=>++now});
  const say=(name,text,game=false,platform='twitch')=>st.chat({platform,userId:name,login:name.toLowerCase(),name,text,game});
  say('NebulaKnight','o7 everyone');say('AuroraFox','!fire B4',true,'youtube');say('StarlingVex','B4',true,'kick');say('QuasarJo','!discord');say('OrbitOtter','that was close');say('CometCass','!boost',true);
  const shown=()=>st.chatFeed().map(m=>m.text);
  assert.deepEqual(shown(),['o7 everyone','that was close'],'defaults: no game commands, no other ! lines');assert.ok(st.chatFeed().every(m=>!('game' in m)),'the flag is not sent to the page');
  st.configure({chat:{commands:true}});assert.deepEqual(shown(),['o7 everyone','!discord','that was close'],'Show !commands brings back ordinary commands, not the game ones');
  st.configure({chat:{game:true}});assert.deepEqual(shown(),['o7 everyone','!fire B4','B4','!discord','that was close','!boost']);
  st.configure({chat:{commands:false}});assert.deepEqual(shown(),['o7 everyone','!fire B4','B4','that was close','!boost'],'game commands on their own switch');
  assert.equal(st.messages.length,6,'every line is still kept and counted');
  const srv=await readFile(new URL('../local/server.mjs',import.meta.url),'utf8');
  for(const g of ['doorframe','prospect','bounty','battleship','raffle']){assert.match(srv,new RegExp("if\\("+g+"\\.chat\\(chat\\)\\)gameLine=true;"),g+' other platforms');assert.match(srv,new RegExp("if\\("+g+"\\.chat\\(\\{\\.\\.\\.chat,platform:chat\\.platform\\|\\|'twitch'\\}\\)\\)gameLine=true;"),g+' twitch');}
  assert.equal((srv.match(/raced=race\.chat\([^;]*\);if\(raced\)gameLine=true;/g)||[]).length,2);assert.match(srv,/stage\.chat\(\{\.\.\.chat,game:gameLine\}\)/);assert.match(srv,/stage\.chat\(\{\.\.\.chat,platform:'twitch',game:gameLine\}\)/);
  assert.match(srv,/boss\.active\(\)&&BOSS_WORDS\.has\(word\)/);assert.match(srv,/twitch&&game\.phase!=='lobby'&&VERSUS_WORDS\.has\(word\)/);
  assert.match(await readFile(new URL('../../Voyager_Dreadnought.html',import.meta.url),'utf8'),/name="chat\.game"> Show game commands during a game/);
});

test('3.11.1 a Versus call shows a small card and the stage waits until both pilots are in',async()=>{
  const {Stage}=await import('../local/stage.mjs'),{mkdtemp,readFile}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
  let now=1000000;const cues=[],st=new Stage({dataDir:await mkdtemp(join(tmpdir(),'voyager-stage-call-')),now:()=>now,run:async a=>{cues.push(a.stagePhase);return {ok:true,message:'sent'};}});st.configure({scene:'Scene',source:'GAME'});
  const idle={phase:'idle'},call={phase:'calling',caller:{name:'NebulaKnight',login:'nebulaknight'}},pilots=[{name:'NebulaKnight'},{name:'AuroraFox'}];
  let o=st.overlay(idle,call,{});assert.equal(o.active,false,'stage stays down during the call');assert.deepEqual(o.call,{name:'NebulaKnight',platform:'twitch',demo:false,corner:'top'});
  assert.equal(await st.tick(idle,call,{}),null);now+=60000;assert.equal(await st.tick(idle,call,{}),null);assert.deepEqual(cues,[],'OBS is not touched while waiting, however long');
  // challenger accepts: countdown
  const cd={phase:'countdown',players:pilots};o=st.overlay(idle,cd,{});assert.equal(o.active,true);assert.equal(o.mode,'versus');assert.equal(o.call,null,'the card leaves as the stage arrives');
  assert.equal(o.splashOn,true);assert.equal(o.splashMs,4000,'a short splash so the countdown is still running when the stage is built');assert.match(o.splash.title,/NEBULAKNIGHT VS AURORAFOX/);
  assert.equal(await st.tick(idle,cd,{}),null,'the scene moves after the splash');now+=4001;assert.equal((await st.tick(idle,cd,{})).phase,'on');assert.deepEqual(cues,['on']);
  // a call that is cancelled never raised the stage
  const st2=new Stage({dataDir:await mkdtemp(join(tmpdir(),'voyager-stage-call2-')),now:()=>now,run:async a=>{cues.push('x');return {ok:true};}});st2.configure({scene:'Scene',source:'GAME'});
  st2.overlay(idle,call,{});assert.equal(st2.overlay(idle,{phase:'lobby'},{}).call,null);assert.equal(st2.overlay(idle,{phase:'lobby'},{}).active,false);
  // settings
  st2.configure({versus:{onCall:'none'}});assert.equal(st2.overlay(idle,call,{}).call,null);assert.equal(st2.overlay(idle,call,{}).active,false);
  st2.configure({versus:{onCall:'card',callCorner:'br'}});assert.equal(st2.overlay(idle,call,{}).call.corner,'br');
  st2.configure({versus:{enabled:false}});assert.equal(st2.overlay(idle,call,{}).call,null,'Versus takeover off: no card either');
  assert.throws(()=>st2.configure({versus:{onCall:'big'}}),/Unknown choice/);assert.throws(()=>st2.configure({versus:{callCorner:'middle'}}),/Unknown place/);
  const html=await readFile(new URL('../../stage.html',import.meta.url),'utf8'),js=await readFile(new URL('../../stage.js',import.meta.url),'utf8'),set=await readFile(new URL('../../Voyager_Dreadnought.html',import.meta.url),'utf8');
  assert.match(html,/id="callcard" hidden/);assert.match(js,/callCard\(fresh&&!want&&q\.get\('nocall'\)!=='1'\?d\.call\|\|null:null\)/);assert.match(set,/name="versus\.onCall"/);assert.match(set,/name="versus\.callCorner"/);
});

test('3.12.0 balanced layout: the game is largest, your scene next, two equal camera windows, and the scene covers no more of the game than before',async()=>{
  const {Stage,geometryFor,normalizeSettings}=await import('../local/stage.mjs'),{mkdtemp}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
  const hit=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y,area=r=>r.w*r.h,wide=geometryFor('wide','br');
  assert.equal(normalizeSettings({layout:'balanced'}).layout,'balanced');
  for(const corner of ['br','bl']){const g=geometryFor('balanced',corner),all=Object.entries(g);
    const sizes=all.map(([k,r])=>[k,area(r)]).sort((a,b)=>b[1]-a[1]);assert.deepEqual(sizes.slice(0,2).map(x=>x[0]),['main','pip'],'game first, scene second');
    assert.ok(area(g.pip)>area(wide.pip)*1.7,'your scene is over 1.7 times its size in the big-game layout');assert.ok(area(g.pip)>area(g.main)*.75,'and close to the game in size');
    assert.equal(Math.round(g.main.w/g.main.h*100),178);assert.equal(Math.round(g.pip.w/g.pip.h*100),178);
    assert.ok(g.pip.w/1920*844>=440,'on a phone held sideways (844 px) the scene is at least 440 px wide');
    assert.deepEqual([g.bottomLeft.w,g.bottomLeft.h],[g.stack.w,g.stack.h],'the two camera windows are the same size');assert.equal(g.bottomLeft.y,g.stack.y,'side by side');assert.equal(Math.round(g.stack.w/g.stack.h*100),178,'16:9');
    for(const [k,r] of all){assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=1920&&r.y+r.h<=1080,k+' on the screen');for(const [k2,r2] of all)if(k<k2&&!(k==='main'&&k2==='pip'))assert.ok(!hit(r,r2),k+' and '+k2+' do not overlap ('+corner+')');}
    assert.ok(g.left.y+g.left.h<=g.pip.y-30,'room for the label of the scene window under the scoreboard');
    // the corner cut out of the game window, in the game's own 1920 x 1080: no bigger than the big-game layout's, so each game's clearance still fits
    const cut=q=>{const cx=corner==='br'?q.pip.x-12-q.main.x:q.main.w-(q.pip.x+q.pip.w+12-q.main.x),cy=q.pip.y-30-q.main.y,k=1920/q.main.w;return [(q.main.w-cx)*k,(q.main.h-cy)*k];},now=cut(g),was=cut(geometryFor('wide',corner));
    assert.ok(now[0]<=was[0]+1&&now[1]<=was[1]+1,'cut '+now.map(Math.round)+' fits inside '+was.map(Math.round));}
  // the owner's set-up: scoreboard, chat, Brio camera, dog camera
  let now=1000000;const cues=[],st=new Stage({dataDir:await mkdtemp(join(tmpdir(),'voyager-stage-bal-')),now:()=>now,run:async a=>{cues.push(a);return {ok:true};}});
  st.configure({layout:'balanced',scene:'MDA Solo',source:'GAME',camera:'BRIO CAM',camera2:'DOG CAM',slots:{left:'dread',right:'chat',bottomLeft:'camera'},stack:['dread','camera2'],hide:['MDA CAM Link']});
  const boss={phase:'battle',battleId:7,startedAt:now},o=st.overlay(boss,null,{});assert.equal(o.layout,'balanced');assert.deepEqual(o.camera,{slot:'bottomLeft',x:8,y:666,w:438,h:246});assert.deepEqual(o.camera2,{slot:'stack',x:454,y:666,w:438,h:246});assert.deepEqual(o.stack,['camera2']);
  await st.tick(boss,null,{});now+=7000;await st.tick(boss,null,{});const c=cues.find(a=>a.stagePhase==='on');assert.ok(c,'cue sent');
  assert.deepEqual([c.stageX,c.stageY,c.stageW,c.stageH],[908,507,1004,565]);assert.equal(c.stageCam,'BRIO CAM');assert.deepEqual([c.stageCamX,c.stageCamY,c.stageCamW,c.stageCamH],[8,666,438,246]);assert.equal(c.stageCam2,'DOG CAM');assert.deepEqual([c.stageCam2X,c.stageCam2Y,c.stageCam2W,c.stageCam2H],[454,666,438,246]);
  assert.match(String(c.stageHide),/MDA CAM Link/,'the camera inside the scene is hidden, so the scene window shows the game only');
});

test('3.21.8: a stage answer that shows OBS did not respond is flagged as the Streamer.bot to OBS link being down', async()=>{
  const {Stage}=await import('../local/stage.mjs');const s=new Stage({dataDir:'/tmp/none-'+Date.now(),version:'t'});
  assert.equal(s.obsLink().down,false);
  s.result({ok:false,phase:'on',message:"'GAME' is not directly in the scene 'MDA Solo'. Items in that scene: (scene 'MDA Solo' not found in OBS: check the scene name)."});assert.equal(s.obsLink().down,true);
  s.result({ok:false,phase:'show',message:" Not found in '': SC Ref."});assert.equal(s.obsLink().down,true);
  s.result({ok:false,phase:'show',message:" Not found in 'MDA Solo': SC Ref."});assert.equal(s.obsLink().down,false,'a missing source in a scene OBS did report is not a link fault');
  s.result({ok:true,phase:'on',message:"'GAME' moved."});assert.equal(s.obsLink().down,false);
});

test('3.25.0 the stage needs no folder: the game capture is found by itself and measured in every sizing mode',async()=>{
  const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');
  const sent=[],st=new Stage({dataDir:await fs.mkdtemp(path.join(os.tmpdir(),'vstage-')),now:()=>1e6,run:async a=>{sent.push(a);return {ok:true};},uuid:()=>'id'});
  st.configure({scene:'MDA Solo',source:'',splashSeconds:0});await st.tick({phase:'lobby'});
  assert.equal(sent.length,1,'a scene alone is enough to send the cue');assert.equal(sent[0].stageSource,'auto');assert.equal(sent[0].stagePhase,'on');
  st.configure({source:'Elgato 4K Verya'});await st.tick(null);assert.equal(sent[1].stageSource,'Elgato 4K Verya','a named source is still sent as named');
  const root=new URL('../../',import.meta.url),read=f=>fs.readFile(new URL(f,root),'utf8'),cs=await read('Voyager_Dreadnought_Stage.cs');
  assert.match(cs,/bool auto=source\.Length==0\|\|String\.Equals\(source,"auto"/);assert.match(cs,/JObject Pick\(string scene\)/);assert.match(cs,/scene=\(string\)saved\["scene"\];long id=\(long\)saved\["id"\]/,'the item that was moved is the one put back');
  assert.match(cs,/if\(D\(t\["scaleX"\]\)!=0\)restore\["scaleX"\]/,'a zero scale (OBS writes one for a bounds item) is never sent back');assert.doesNotMatch(cs,/Put your game and camera in one nested scene or group/);
  // The same sums as Rect() in the action.
  const rect=t=>{const a=t.alignment??5,bt=t.boundsType||'OBS_BOUNDS_NONE',px=t.positionX,py=t.positionY;
    if(bt==='OBS_BOUNDS_NONE'){const w=Math.abs(t.width),h=Math.abs(t.height);return [px-(a&1?0:a&2?w:w/2),py-(a&4?0:a&8?h:h/2),w,h];}
    const bw=t.boundsWidth,bh=t.boundsHeight,bl=px-(a&1?0:a&2?bw:bw/2),btop=py-(a&4?0:a&8?bh:bh/2),sw=t.sourceWidth-(t.cropLeft||0)-(t.cropRight||0),sh=t.sourceHeight-(t.cropTop||0)-(t.cropBottom||0);
    if(bt==='OBS_BOUNDS_STRETCH'||sw<=0||sh<=0)return [bl,btop,bw,bh];
    const kx=bw/sw,ky=bh/sh,k=bt==='OBS_BOUNDS_SCALE_OUTER'?Math.max(kx,ky):bt==='OBS_BOUNDS_SCALE_TO_WIDTH'?kx:bt==='OBS_BOUNDS_SCALE_TO_HEIGHT'?ky:bt==='OBS_BOUNDS_MAX_ONLY'?Math.min(1,kx,ky):Math.min(kx,ky),dw=sw*k,dh=sh*k,ba=t.boundsAlignment||0;
    return [bl+(ba&1?0:ba&2?bw-dw:(bw-dw)/2),btop+(ba&4?0:ba&8?bh-dh:(bh-dh)/2),dw,dh];};
  // A 3840 x 2160 capture dropped straight into a 3840 x 2160 scene: it covers the canvas.
  assert.deepEqual(rect({positionX:0,positionY:0,alignment:5,boundsType:'OBS_BOUNDS_NONE',width:3840,height:2160}),[0,0,3840,2160]);
  // The same capture "scaled to inner bounds" in a taller box: OBS reports width 0 (scale 0) for it, the picture is 16:9 in the middle of the box.
  const inner=rect({positionX:732,positionY:165,alignment:5,boundsType:'OBS_BOUNDS_SCALE_INNER',boundsAlignment:0,boundsWidth:6673,boundsHeight:4382,sourceWidth:3840,sourceHeight:2160,width:0,height:0});
  assert.ok(Math.abs(inner[2]-6673)<.01&&Math.abs(inner[3]-6673*2160/3840)<.01,'drawn at the box width, 16:9');assert.equal(inner[0],732);assert.ok(Math.abs(inner[1]-(165+(4382-inner[3])/2))<.01,'centred in the box');
  assert.deepEqual(rect({positionX:16,positionY:1332,alignment:5,boundsType:'OBS_BOUNDS_STRETCH',boundsWidth:876,boundsHeight:492,sourceWidth:1920,sourceHeight:1080}),[16,1332,876,492]);
  assert.deepEqual(rect({positionX:100,positionY:100,alignment:0,boundsType:'OBS_BOUNDS_SCALE_INNER',boundsAlignment:5,boundsWidth:400,boundsHeight:400,sourceWidth:200,sourceHeight:100,cropLeft:50,cropRight:50}),[-100,-100,400,400],'crop is taken off before fitting; centre alignment');
  const page=await read('Voyager_Dreadnought.html');assert.match(page,/leave empty: found automatically/);assert.doesNotMatch(page,/nested scene or group\)/);assert.match(await read('dreadnought.js'),/Number\(st\.obs\.version\)<1\.8/);
});
