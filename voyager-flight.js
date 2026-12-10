/* Voyager Flight: the live Star Citizen flight page. What the streamer's ship is doing now, the flight log, the journey,
   the run ledger, chapters for the video, the org board, and the last flight when nobody is flying.

   One script for every home of the page (the website's Flight page first). Use: VoyagerFlight.mount(element,{dataUrl}).
   The data comes from the site Worker's flight deck (site/flight-deck.mjs): GET dataUrl for everything once, then a
   WebSocket at dataUrl + '/live' that the server sends to about once a second. A browser that cannot hold the socket
   open falls back to asking again every 10 seconds. The page only listens: it never sends anything about the viewer.

   Everything shown is text the recorder sent and the Worker cleaned; it is still only ever put on the page as text. */
(()=>{'use strict';
const fmt=n=>Math.round(Number(n)||0).toLocaleString('en-US');
const STALE_MS=25000,POLL_MS=10000,KEY='voyager-flight-offset';

// ---------- engine (no DOM) ----------
// 3723000 -> "1:02:03"
const clock=ms=>{const s=Math.max(0,Math.floor((Number(ms)||0)/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h+':'+String(m).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};
const span=ms=>{const m=Math.max(0,Math.round((Number(ms)||0)/60000));return m>=60?Math.floor(m/60)+'h '+String(m%60).padStart(2,'0')+'m':m+'m';};
const distance=m=>m>=1e9?(m/1e9).toFixed(m>=1e10?0:1)+' Gm':m>=1e6?(m/1e6).toFixed(m>=1e7?0:1)+' Mm':m>=1000?fmt(m/1000)+' km':fmt(m)+' m';
const ago=ms=>{const m=Math.round(ms/60000);return m<1?'just now':m<60?m+' min ago':m<48*60?Math.round(m/60)+' h ago':Math.round(m/1440)+' days ago';};
const money=d=>(d>0?'+':d<0?'−':'')+fmt(Math.abs(d))+' aUEC';
const netOf=t=>(Number(t?.earned)||0)-(Number(t?.spent)||0);
// What the pilot is doing, in a word. stale: nothing has arrived for a while, so "live" can no longer be trusted.
function statusOf(view,stale=false){
  const n=view?.now;if(!view?.sid||!n)return {key:'none',label:'No flight yet',live:false};
  if(!view.live||stale)return {key:'offline',label:view.ended?'Flight ended':'Offline',live:false};
  const key=n.quantum?'quantum':n.seated?(n.landed?'landed':'flying'):n.loco==='EVA'?'eva':'foot';
  return {key,live:true,label:{quantum:'In quantum',landed:'Landed',flying:'Flying',eva:'On EVA',foot:'On foot'}[key]};
}
const TAGS={session:['Session','calm'],board:['Ship',''],takeoff:['Take-off',''],landing:['Landing','good'],jump:['Quantum',''],kill:['Kill','hot'],shipkill:['Ship kill','hot'],death:['Death','bad'],downed:['Downed','bad'],respawn:['Respawn','calm'],shiplost:['Ship lost','bad'],place:['Place','calm'],zone:['Zone','calm'],contract:['Contract','good'],money:['aUEC','good']};
// Chapter lines for a video description. offsetMin: how long the stream had been running when the game session began.
function chapterLines(view,offsetMin=0){
  const start=Number(view?.startedAt)||0,off=Math.max(0,Number(offsetMin)||0)*60000,lines=['0:00:00 Start'];
  for(const c of view?.chapters||[]){const t=c.at-start+off;if(t>0)lines.push(clock(t)+' '+c.text);}
  return lines;
}
// The schematic system map: where each world sits (orbit radius, angle in degrees), and which world each moon belongs to.
const SYSTEMS={
  Stanton:{worlds:{Hurston:[44,205],Crusader:[70,320],ArcCorp:[96,130],microTech:[122,42]},moons:{Arial:'Hurston',Aberdeen:'Hurston',Magda:'Hurston',Ita:'Hurston',Cellin:'Crusader',Daymar:'Crusader',Yela:'Crusader',Lyria:'ArcCorp',Wala:'ArcCorp',Calliope:'microTech',Clio:'microTech',Euterpe:'microTech'}},
  Pyro:{worlds:{'Pyro I':[32,20],Monox:[50,250],Bloom:[68,140],'Pyro IV':[86,330],'Pyro V':[104,200],Terminus:[122,75]},moons:{Ignis:'Pyro V',Vatra:'Pyro V',Adir:'Pyro V',Fairo:'Pyro V',Fuego:'Pyro V',Vuur:'Pyro V'}}
};
const worldOf=(sys,body)=>sys?.worlds[body]?body:sys?.moons[body]||'';
// {system, worlds:[{name,x,y,visited,now}], path:[[x,y],…]} for the system of the latest stop, or null when it has no map.
function mapOf(route,size=320){
  const last=[...(route||[])].reverse().find(r=>SYSTEMS[r.system]);if(!last)return null;
  const sys=SYSTEMS[last.system],c=size/2,at=([r,deg])=>[Math.round(c+r*Math.cos(deg*Math.PI/180)),Math.round(c-r*Math.sin(deg*Math.PI/180))];
  const stops=[];for(const r of route)if(r.system===last.system){const w=worldOf(sys,r.body);if(w&&stops.at(-1)!==w)stops.push(w);}
  const now=worldOf(sys,last.body);
  return {system:last.system,size,worlds:Object.entries(sys.worlds).map(([name,pos])=>{const [x,y]=at(pos);return {name,x,y,r:pos[0],deg:pos[1],visited:stops.includes(name),now:name===now};}),path:stops.map(w=>at(sys.worlds[w]))};
}
const engine={clock,span,distance,ago,money,netOf,statusOf,chapterLines,mapOf,TAGS};

// ---------- page ----------
const el=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(v===false||v==null)continue;if(k==='class')n.className=v;else if(k==='text')n.textContent=v;else n.setAttribute(k,v===true?'':v);}for(const k of kids)if(k!=null)n.append(k);return n;};
const SVG='http://www.w3.org/2000/svg',svg=(tag,attrs={},text)=>{const n=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!=null)n.textContent=text;return n;};
function cell(label,sub){const b=el('b',{text:'—'}),s=el('small',{text:sub||''}),bar=el('i'),wrap=el('div',{class:'vl-bar',hidden:true},bar),box=el('div',{class:'vl-cell'},el('span',{class:'vl-lab',text:label}),b,wrap,s);
  return {box,set(value,note,fraction){b.textContent=value;if(note!==undefined)s.textContent=note;if(fraction===undefined||fraction===null){wrap.hidden=true;}else{wrap.hidden=false;bar.style.width=Math.round(Math.min(1,Math.max(0,fraction))*100)+'%';wrap.dataset.low=String(fraction<.2);}}};}

// onAvailable(): called once, the first time the site answers with a flight deck (a site without one stays quiet).
function mount(root,{dataUrl='api/flight',freightHref='#freight',onAvailable=()=>{}}={}){
  if(!root)return null;
  const store={get(){try{return Number(localStorage.getItem(KEY))||0;}catch{return 0;}},set(v){try{localStorage.setItem(KEY,String(v));}catch{}}};
  let view=null,lastAt=0,skew=0,ws=null,wsFails=0,pollTimer=null,visible=false,closed=false,available=false;
  // skeleton
  const chip=el('span',{class:'vl-chip','data-tone':'off'},el('span',{class:'vl-dot'})),chipText=el('span',{text:'Loading'});chip.append(chipText);
  const sub=el('span',{class:'vl-note'}),head=el('div',{class:'vl-head',role:'status','aria-live':'polite'},chip,sub);
  const empty=el('p',{class:'vl-card',hidden:true,text:'No flight yet. This page fills in while the streamer is flying in Star Citizen: the ship, where it is, the flight log, the journey and what the run earned.'});
  const shipName=el('h3',{text:'—'}),where=el('p',{class:'vl-where'}),pills=el('div',{class:'vl-pills'});
  const PILLS=[['flying','Flying'],['landed','Landed'],['quantum','Quantum'],['boost','Boost']].map(([k,label])=>{const p=el('span',{class:'vl-pill','data-on':'false',text:label});pills.append(p);return [k,p];});
  const g={speed:cell('Speed','m/s'),alt:cell('Altitude',''),heading:cell('Heading',''),g:cell('G-force',''),hfuel:cell('Hydrogen fuel',''),qfuel:cell('Quantum fuel',''),health:cell('Health','')};
  const gauges=el('div',{class:'vl-grid'},...Object.values(g).map(c=>c.box));
  const nowLab=el('span',{class:'vl-lab',text:'Ship'}),nowCard=el('div',{class:'vl-card'},el('div',{class:'vl-now-top'},el('div',{},nowLab,shipName,where),pills),gauges);
  const s={time:cell('Flight time',''),dist:cell('Distance',''),top:cell('Top speed','m/s'),jumps:cell('Quantum jumps',''),kills:cell('Kills',''),deaths:cell('Deaths',''),lost:cell('Ships lost',''),net:cell('Net aUEC','')};
  const stats=el('div',{class:'vl-grid'},...Object.values(s).map(c=>c.box));
  const log=el('ul',{class:'vl-log'}),logNote=el('p',{class:'vl-note',text:'Times count from the start of the game session.'});
  const map=el('div',{class:'vl-map',hidden:true}),route=el('ol',{class:'vl-route'}),routeNote=el('p',{class:'vl-note'});
  const ledgerTotals=el('div',{class:'vl-grid'}),l={earned:cell('Earned',''),spent:cell('Spent',''),hour:cell('Net per hour','')};ledgerTotals.append(...Object.values(l).map(c=>c.box));
  const ledger=el('ul',{class:'vl-log'}),ledgerNote=el('p',{class:'vl-note'});
  const chapters=el('textarea',{class:'vl-chapters',readonly:true,'aria-label':'Chapters for the video description',rows:'7'});
  const offset=el('input',{class:'vl-fld',type:'number',min:'0',max:'600',step:'1',id:'vl-offset',value:String(store.get())}),copy=el('button',{class:'vl-btn vl-pri',type:'button',text:'Copy chapters'});
  const crewBody=el('tbody'),crewFeed=el('ul',{class:'vl-log'});
  const crewCard=el('div',{class:'vl-card',hidden:true},el('h4',{text:'Org board'}),el('div',{class:'vl-scroll'},el('table',{},el('thead',{},el('tr',{},...['Pilot','Status','Ship','Where','Kills','Deaths'].map(t=>el('th',{scope:'col',text:t})))),crewBody)),el('span',{class:'vl-lab',text:'Org feed'}),crewFeed);
  const body=el('div',{hidden:true,style:'display:flex;flex-direction:column;gap:16px'},nowCard,stats,
    el('div',{class:'vl-cols'},el('div',{class:'vl-card'},el('h4',{text:'Flight log'}),log,logNote),el('div',{class:'vl-card'},el('h4',{text:'Journey'}),map,route,routeNote)),
    el('div',{class:'vl-cols'},el('div',{class:'vl-card'},el('h4',{text:'Run ledger'}),ledgerTotals,ledger,ledgerNote),
      el('div',{class:'vl-card'},el('h4',{text:'Chapters'}),chapters,el('div',{class:'vl-row'},el('label',{for:'vl-offset',class:'vl-note',text:'Minutes the stream ran before the game started'}),offset,copy),el('p',{class:'vl-note',text:'Chapter times count from the start of the game session. Set the minutes so they match the video.'}))),
    crewCard);
  const shell=el('div',{class:'vl'},head,empty,body);root.replaceChildren(shell);

  const since=at=>clock(at-(view?.startedAt||at));
  const row=(time,tagText,tone,textNode)=>el('li',{},el('span',{class:'vl-time',text:time}),el('span',{class:'vl-tag','data-tone':tone||'',text:tagText}),textNode);
  function drawMap(){
    const m=mapOf(view.route);map.hidden=!m;if(!m){map.replaceChildren();return;}
    const c=m.size/2,pic=svg('svg',{viewBox:'0 0 '+m.size+' '+m.size,role:'img','aria-label':'Map of the '+m.system+' system. Visited: '+(m.worlds.filter(w=>w.visited).map(w=>w.name).join(', ')||'nowhere yet')+'.'});
    for(const w of m.worlds)pic.append(svg('circle',{cx:c,cy:c,r:w.r,fill:'none',stroke:'#263147','stroke-width':1}));
    pic.append(svg('circle',{cx:c,cy:c,r:7,fill:'#FFB454'}));
    if(m.path.length>1)pic.append(svg('polyline',{points:m.path.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#6CB6FF','stroke-width':2,'stroke-linejoin':'round'}));
    for(const w of m.worlds){
      if(w.now)pic.append(svg('circle',{cx:w.x,cy:w.y,r:10,fill:'none',stroke:'#6CB6FF','stroke-width':1.5}));
      pic.append(svg('circle',{cx:w.x,cy:w.y,r:5,fill:w.visited?'#6CB6FF':'#8FA0B8'}));
      // The name sits just outside the world, away from the star, with a dark edge so an orbit line never cuts through it.
      const rad=w.deg*Math.PI/180,lx=w.x+15*Math.cos(rad),ly=w.y-15*Math.sin(rad)+4,side=Math.cos(rad);
      pic.append(svg('text',{x:Math.round(lx),y:Math.round(ly),fill:w.visited?'#E8EDF5':'#8FA0B8','font-size':12,'text-anchor':side>.3?'start':side<-.3?'end':'middle','font-family':'inherit',stroke:'#0B0F17','stroke-width':4,'paint-order':'stroke','stroke-linejoin':'round'},w.name));
    }
    map.replaceChildren(pic);
  }
  function drawLists(){
    const events=[...(view.events||[])].reverse();
    log.replaceChildren(...(events.length?events.map(e=>{const [tag,tone]=TAGS[e.type]||['Event',''];return row(since(e.at),tag,tone,el('span',{text:e.text}));}):[el('li',{},el('span',{class:'vl-note',style:'grid-column:1/-1',text:'Nothing logged yet.'}))]));
    const stops=view.route||[];
    route.replaceChildren(...stops.map((r,i)=>el('li',{'data-now':String(i===stops.length-1)},el('span',{class:'vl-time',text:since(r.at)}),el('span',{text:r.name+(r.body&&r.body!==r.name?', '+r.body:'')}),el('span',{class:'vl-note',text:r.system||''}))));
    routeNote.textContent=stops.length?'Stops come from the game log when the pilot arrives somewhere. The map shows worlds, not exact positions.':'No stops yet. They appear when the pilot arrives at a station, city or outpost.';
    drawMap();
    const entries=[...(view.ledger||[])].reverse();
    ledger.replaceChildren(...entries.map(e=>row(since(e.at),e.delta>0?'In':'Out',e.delta>0?'good':'bad',el('span',{class:'vl-money','data-sign':e.delta>0?'plus':'minus',text:e.text}))));
    const any=entries.length||view.totals?.earned||view.totals?.spent;
    ledgerNote.replaceChildren(...(any?[document.createTextNode('Changes to the wallet during this session: sales, purchases, rewards and fees. The balance itself is never sent. '),el('a',{href:freightHref,text:'Plan a run in Freight'})]:[document.createTextNode('No earnings yet. They show when the pilot shares earnings and the game\'s telemetry is on.')]));
    chapters.value=chapterLines(view,offset.value).join('\n');
    const crew=view.crew||[];crewCard.hidden=!crew.length;
    crewBody.replaceChildren(...crew.map(c=>el('tr',{},el('td',{text:c.name}),el('td',{},el('span',{class:'vl-state','data-s':c.status,text:c.status.charAt(0).toUpperCase()+c.status.slice(1)})),el('td',{text:c.ship||'—'}),el('td',{text:c.where||'—'}),el('td',{class:'vl-num',text:String(c.kills)}),el('td',{class:'vl-num',text:String(c.deaths)}))));
    const feed=[...(view.crewFeed||[])].reverse();
    crewFeed.replaceChildren(...feed.map(e=>{const [tag,tone]=TAGS[e.type]||['Event',''];return row(new Date(e.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}),tag,tone,el('span',{},el('span',{class:'vl-who',text:e.name+' '}),document.createTextNode(e.text.charAt(0).toLowerCase()+e.text.slice(1))));}));
  }
  function drawNow(){
    const now=Date.now(),stale=now-lastAt>STALE_MS,st=statusOf(view,stale),n=view?.now,t=view?.totals;
    chip.dataset.tone=st.live?'live':'off';chipText.textContent=st.live?'Live · '+st.label:st.label;
    const has=!!view?.sid&&!!n;empty.hidden=has;body.hidden=!has;if(!has){sub.textContent='';return;}
    const serverNow=now-skew,seenAt=view.seenAt||view.at,sessionMs=(st.live?serverNow:seenAt)-view.startedAt;
    sub.textContent=(view.name?view.name+' · ':'')+'session '+clock(sessionMs)+(st.live?'':' · last seen '+ago(serverNow-seenAt));
    nowLab.textContent=st.live?'Ship':'Last flight';
    shipName.textContent=n.ship||(n.lastShip?n.lastShip+' (not aboard)':'No ship');
    where.textContent=[n.where?n.where.name+(n.where.body&&n.where.body!==n.where.name?', '+n.where.body:'')+(n.where.system?' · '+n.where.system:''):'',n.jurisdiction?n.jurisdiction+' jurisdiction':''].filter(Boolean).join(' · ')||'Location not known yet';
    const on={flying:st.key==='flying',landed:st.key==='landed',quantum:st.key==='quantum',boost:st.live&&n.boost};for(const [k,p] of PILLS)p.dataset.on=String(!!on[k]);
    gauges.hidden=!st.live;pills.hidden=!st.live;
    if(st.live){
      g.speed.set(n.seated?fmt(n.speed):'—');g.alt.set(n.alt==null?'—':n.alt>=10000?fmt(n.alt/1000)+' km':fmt(n.alt)+' m');g.heading.set(n.heading==null?'—':n.heading+'°');
      g.g.set(n.seated?n.g.toFixed(1)+' G':'—',n.gMax?'limit '+n.gMax.toFixed(1)+' G':'',n.seated&&n.gMax?n.g/n.gMax:undefined);
      g.hfuel.set(n.hFuel==null?'—':Math.round(n.hFuel*100)+'%','',n.hFuel);g.qfuel.set(n.qFuel==null?'—':Math.round(n.qFuel*100)+'%','',n.qFuel);g.health.set(n.health==null?'—':n.health+'%','',n.health==null?undefined:n.health/100);
    }
    if(t){
      s.time.set(span(t.flightMs),'in the air');s.dist.set(distance(t.distanceM));s.top.set(fmt(t.topSpeed));s.jumps.set(String(t.jumps));
      s.kills.set(String(t.kills+t.npcKills+t.shipKills),t.kills+' pilots · '+t.npcKills+' hostiles · '+t.shipKills+' ships');s.deaths.set(String(t.deaths));s.lost.set(String(t.shipsLost));
      const net=netOf(t),hours=sessionMs/3600000,steady=sessionMs>=15*60000;s.net.set(t.earned||t.spent?money(net):'—');
      l.earned.set(fmt(t.earned),'aUEC');l.spent.set(fmt(t.spent),'aUEC');l.hour.set(steady&&(t.earned||t.spent)?money(net/hours):'—',steady?'session average':'after 15 minutes');
    }
  }
  function take(next,full){
    if(!next||typeof next!=='object')return;
    lastAt=Date.now();if(Number(next.at))skew=lastAt-next.at;
    view=full?next:{...(view||{}),...next};
    if(full)drawLists();
    drawNow();
  }
  async function load(){
    try{const r=await fetch(dataUrl,{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);const d=await r.json();if(d?.v!==1)throw new Error('Unexpected answer');
      if(!available){available=true;try{onAvailable();}catch{}}take(d,true);if(visible)connect();}
    catch{if(!view){chipText.textContent='Flight is not available right now';chip.dataset.tone='off';empty.hidden=false;}}
  }
  function liveUrl(){const u=new URL(dataUrl.replace(/\/+$/,'')+'/live',location.href);u.protocol=u.protocol==='https:'?'wss:':'ws:';return u.href;}
  function connect(){
    if(closed||!visible||!available||ws||!('WebSocket' in window))return;
    if(wsFails>=3){if(!pollTimer)pollTimer=setInterval(()=>{if(visible)load();},POLL_MS);return;} // this browser cannot hold the socket: ask again instead
    let sock;try{sock=new WebSocket(liveUrl());}catch{wsFails++;return;}
    ws=sock;let got=false;
    sock.onmessage=ev=>{let m=null;try{m=JSON.parse(ev.data);}catch{}if(!m)return;got=true;wsFails=0;if(m.t==='view')take(m.view,true);else if(m.t==='tick'){const crewChanged=JSON.stringify(m.tick.crew)!==JSON.stringify(view?.crew);take(m.tick,false);if(crewChanged&&view)drawLists();}};
    sock.onclose=()=>{if(ws===sock)ws=null;if(!got)wsFails++;if(!closed&&visible)setTimeout(connect,got?3000:6000);};
    sock.onerror=()=>{};
  }
  function setVisible(v){
    visible=v&&document.visibilityState!=='hidden';
    if(visible){if(!view||Date.now()-lastAt>STALE_MS)load();connect();}
    else if(ws){const sock=ws;ws=null;try{sock.close();}catch{}} // nobody is looking: hang up, and come back when they are
  }
  offset.addEventListener('input',()=>{store.set(Math.max(0,Number(offset.value)||0));if(view)chapters.value=chapterLines(view,offset.value).join('\n');});
  copy.addEventListener('click',async()=>{let ok=false;try{await navigator.clipboard.writeText(chapters.value);ok=true;}catch{try{chapters.select();ok=document.execCommand('copy');}catch{}}copy.textContent=ok?'Copied':'Select the text and copy it';setTimeout(()=>{copy.textContent='Copy chapters';},2500);});
  const timer=setInterval(()=>{if(visible&&view)drawNow();},1000);
  let seen=true;
  if('IntersectionObserver' in window){seen=false;new IntersectionObserver(es=>{seen=es.some(e=>e.isIntersecting);setVisible(seen);}).observe(root);}
  document.addEventListener('visibilitychange',()=>setVisible(seen));
  if(seen)setVisible(true);else load(); // asked once even while off screen, so a site with a flight deck can show the page
  return {reload:load,close(){closed=true;clearInterval(timer);if(pollTimer)clearInterval(pollTimer);try{ws?.close();}catch{}}};
}
globalThis.VoyagerFlight={mount,engine};
})();
