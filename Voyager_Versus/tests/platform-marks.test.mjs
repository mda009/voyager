import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const root=new URL('../../',import.meta.url),read=p=>readFile(new URL(p,root),'utf8');
// A very small stand-in for the page, enough for voyager-platform.js to build its marks.
function page(){const node=tag=>({tag,className:'',_t:'',get textContent(){return this._t;},set textContent(v){this._t=String(v);this.children=[];},style:{},children:[],id:'',append(...x){this.children.push(...x);},prepend(...x){this.children.unshift(...x);}});
  const head=node('head'),document={head,documentElement:head,createElement:node,createTextNode:t=>({text:t}),getElementById:id=>head.children.find(c=>c.id===id)||null};return {window:{},document};}

test('3.10.2 the platform mark: TW / YT / KI, the name in full on request, nothing for an unknown platform',async()=>{
  const ctx=page();ctx.window.document=ctx.document;vm.runInNewContext(await read('voyager-platform.js'),{window:ctx.window,document:ctx.document});const VP=ctx.window.VoyagerPlatform;
  assert.deepEqual(['twitch','youtube','kick'].map(p=>VP.mark(p).textContent),['TW','YT','KI']);assert.deepEqual(['twitch','youtube','kick'].map(p=>VP.mark(p,{full:true}).textContent),['TWITCH','YOUTUBE','KICK']);
  assert.equal(VP.mark('YouTube').className,'vplat youtube');assert.equal(VP.mark('kick',{full:true,solo:true}).className,'vplat kick full solo');assert.equal(VP.mark('twitch',{size:30}).style.fontSize,'30px');
  for(const p of ['','discord',null,undefined,'<b>'])assert.equal(VP.mark(p),null);assert.equal(VP.label('youtube'),'YouTube');assert.equal(VP.short('nope'),'');
  const el=ctx.document.createElement('b');VP.name(el,'NebulaKnight','kick');assert.equal(el.children.length,2);assert.equal(el.children[0].textContent,'KI');assert.equal(el.children[1].text,'NebulaKnight');
  VP.name(el,'AuroraFox','');assert.equal(el.children.length,1,'no platform: the name alone');assert.equal(ctx.document.head.children.filter(c=>c.id==='vplat-css').length,1,'the styles are added once');
});
test('3.10.2 every game screen, the raffle, the quiz and the end of stream show load the mark and use it',async()=>{
  const uses={'Voyager_Battleship_Overlay.html':[/VP\?\.mark\(p\.platform,\{solo:true\}\)/,/feed\(e\.name\+' joined the gun crew','join',e\.platform\)/,/VP\.name\(\$\('mvpname'\),r\.mvp\.name,r\.mvp\.platform/],
    'Voyager_Prospect_Overlay.html':[/VoyagerPlatform\?\.mark\(m\.platform,\{solo:true\}\)/,/VoyagerPlatform\?\.mark\(e\.platform\)/,/VoyagerPlatform\.name\(mn,x\.mvp\.name,x\.mvp\.platform/],
    'Voyager_Raffle_Overlay.html':[/VP\.name\(el\('b'\),e\.name,e\.platform\)/,/VP\?\.mark\(dr\.platform,\{full:true/,/VP\.name\(el\('b'\),w\.name,w\.platform\)/],
    'Voyager_Raffle_Panel.html':[/VoyagerPlatform\.name\(el\('span','who'\),e\.name,e\.platform\)/],'Voyager_Quiz_Leaderboard_Panel.html':[/VoyagerPlatform\.name\(el\('span','who'\),r\.name,r\.platform\)/],
    'Voyager_Awards_Overlay.html':[/big\(\$\('cwho'\),s\.rows\[0\]\.name,s\.rows\[0\]\.platform\)/,/VP\.name\(nm,r\.name,r\.platform\)/,/big\(\$\('gname'\)/,/row\.querySelector\('\.vl span'\)/],
    'stage.html':[]};
  for(const [f,res] of Object.entries(uses)){const s=await read(f);assert.match(s,/<script src="voyager-platform\.js\?v=[0-9.]+"><\/script>/,f);for(const re of res)assert.match(s,re,f+' '+re);}
  for(const f of ['Voyager_Versus/dist/dreadnought.html','Voyager_Versus/dist/index.html','Voyager_Versus/dist/engage.html'])assert.match(await read(f),/<script src="\/control\/voyager-platform\.js\?v=[0-9.]+"><\/script>/,f);
  assert.match(await read('Voyager_Versus/dist/dreadnought.mjs'),/VoyagerPlatform\?\.mark\(p\.platform,\{solo:true\}\)/);assert.match(await read('stage.js'),/VoyagerPlatform\?\.mark\(m\.platform,\{full:true\}\)/);
  assert.match(await read('Voyager_Versus/dist/app.mjs'),/<span class="vplat twitch">TW<\/span>/);assert.match(await read('Voyager_Versus/dist/engage.html'),/VoyagerPlatform\?\.mark\(quiz\.winner\.platform\)/);
});
test('3.10.2 the hosts say which platform: Battleship events, the Prospect Run feed and the stage MVP card',async()=>{
  const {Battleship}=await import('../local/battleship.mjs'),{mkdtemp}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
  const b=await new Battleship({dataDir:await mkdtemp(join(tmpdir(),'voyager-plat-'))}).load();b.configure({cooldownSeconds:0});b.start({});
  b.chat({text:'!fire A1',platform:'youtube',userId:'y1',login:'aurorafox',name:'AuroraFox'});b.chat({text:'!fire B2',platform:'kick',userId:'k1',login:'starlingvex',name:'StarlingVex'});
  const ev=b.overlay().battle.events;assert.ok(ev.length>=2);for(const e of ev)assert.equal(e.platform,e.name==='AuroraFox'?'youtube':'kick',e.kind+' by '+e.name);
  const pr=await read('Voyager_Versus/local/prospect.mjs');assert.match(pr,/r\.feed\.push\(\{name:m\.name,platform:m\.platform,cmd:/);assert.match(pr,/feed:r\.feed\.slice\(-8\)\.map\(f=>\(\{name:f\.name,platform:f\.platform\|\|'',cmd:f\.cmd\}\)\)/);
  const st=await read('Voyager_Versus/local/stage.mjs');assert.equal((st.match(/name:r\.mvp\.name,platform:r\.mvp\.platform\|\|'',/g)||[]).length,4);assert.match(st,/name:r\.winner\.name,platform:'twitch',/);
});

test('3.10.4 the Live deck can start and stop a Bridge Quiz round from Start a game',async()=>{
  const deck=await read('stream-deck.js'),pages=await read('stream-pages.js'),srv=await read('Voyager_Versus/local/server.mjs'),html=await read('Voyager_Command_Center.html');
  assert.match(deck,/\{key:'quiz',name:'🧠 Bridge Quiz',get:'\/api\/engage',start:'\/api\/engage\/quiz\/round',stop:'\/api\/engage\/quiz\/cancel'/);
  assert.match(deck,/GAMES\.map\(g=>get\(g\.get\|\|'\/api\/'\+g\.key\)\)/);assert.match(deck,/api\(g\.start\|\|'\/api\/'\+g\.key\+'\/start',\{\}\)/);assert.match(deck,/on=!!v&&\(g\.running\?g\.running\(v\):!!v\.running\)/);
  assert.match(pages,/stream-deck\.js\?v=3\.1[01]\.\d+/);assert.match(html,/<a href="Voyager_Engage\.html">Bridge Quiz<\/a>/);
  for(const route of ['/api/engage/quiz/round','/api/engage/quiz/cancel'])assert.ok(srv.includes("url.pathname==='"+route+"'"),route);
});
