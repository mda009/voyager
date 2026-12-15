/* Voyager Freight: a hauling planner for Star Citizen. Route planner (ranked by profit per hour, marked down for stale
   prices), a run checklist, a trade log (planned against actual) and a price table.

   One script for both homes: the website's Freight page (site/viewer) and the Freight page in the Voyager app
   (Voyager_Freight.html). Use: VoyagerFreight.mount(element,{dataUrl}). Prices come from the site Worker's /api/freight,
   which reads UEX (uexcorp.space) every six hours; see site/freight-feed.mjs for the file's shape.

   Ships, quantum drives and distances (optional, from /api/freight/ships and /api/freight/distances) turn the rough
   travel times into ones for the player's own ship and drive, and feed the drive advisor and the ship comparison. Without
   them the planner still works, on fixed travel estimates.

   Nothing here talks to the game. The form, the run in progress and the trade log are kept in this browser only
   (localStorage keys voyager-freight-*). Travel and loading times are estimates, not measured distances. */
(()=>{'use strict';
const navigator_=globalThis.navigator; // the browser's navigator; `navigator` below is the travel-time maker
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Math.round(n).toLocaleString('en-US');
const SHIPS=[['C2 Hercules',696],['Caterpillar',576],['M2 Hercules',522],['Starlancer MAX',224],['RAFT',192],['Constellation Taurus',174],['Zeus Mk II CL',128],['Freelancer MAX',120],['C1 Spirit',64],['Hull A',64],['Cutlass Black',46],['Nomad',24],['Avenger Titan',8],['Other (enter capacity)',100]];
const SAFE_MAX_AGE_H=48;

// ---------- engine (no DOM) ----------
const ageH=(row,now)=>Math.max(0,(now-Date.parse(row.reported_at))/36e5);
// [label, colour, ranking weight]: a route built on old prices is marked down in the ranking, never hidden.
const fresh=h=>h<=12?['Fresh','var(--vf-green)',1]:h<=48?['Ageing','var(--vf-warn)',.9]:['Stale','var(--vf-red)',.7];
const ageText=h=>h<1?'under 1 h old':h<48?Math.round(h)+' h old':Math.round(h/24)+' days old';
// Minutes between two terminals: same place 0, same orbit 5, same system 12, another system 26.
function travel(a,b){if(!a||!b||a.id===b.id)return 0;if(a.system!==b.system)return 26;return a.body===b.body?5:12;}
// Minutes to load or unload q SCU. auto: a freight elevator / paid loading; tractor: the ship's largest containers
// (box SCU each, about 25 seconds a container); hand: 1 SCU boxes.
const loadMinutes=(q,mode,box=16)=>mode==='auto'?4:mode==='tractor'?2+Math.ceil(q/Math.max(1,box))*0.4:2+q/4;
// Travel between two terminals with a known quantum drive and UEX's orbit distances (gigametres).
//   quantum seconds = 1.5 x distance / drive speed + 20   (1.5: a jump averages about two thirds of the drive's top speed,
//   matched against the travel tables on the Star Citizen Wiki; 20 s: spooling and calibration)
//   plus 6 minutes a hop for take-off, leaving the atmosphere or hangar, and landing. Same orbit (a planet and its own
//   moons and stations): 4 minutes. Another star system adds 3 minutes for the jump tunnel.
// Any pair without a distance falls back to the fixed estimate above.
const pairKey=(a,b)=>a<b?a+'|'+b:b+'|'+a;
function navigator(gm,speed){
  if(!gm||!(speed>0))return travel;
  const memo=new Map();
  return (a,b)=>{if(!a||!b||a.id===b.id)return 0;const k=a.id*100003+b.id;let m=memo.get(k);if(m!==undefined)return m;
    if(a.body===b.body)m=4;else{const d=gm[pairKey(a.body,b.body)];m=d>0?(1.5*d*1000/speed+20)/60+6+(a.system!==b.system?3:0):travel(a,b);}
    memo.set(k,m);return m;};
}
// The drive size a ship usually takes, for ships we are sure of; anything else is asked for. Players should confirm their
// own ship's fit on erkul.games.
const DRIVE_SIZE=[[/^(C2|M2|A2) Hercules|^Carrack|^Reclaimer|^Starfarer|^890 Jump|^Hull C|^Ironclad/,3],[/^Caterpillar|^Freelancer|^Cutlass|^Constellation|^Starlancer|^RAFT|^Zeus|^Corsair|^Mercury|^400i/,2],[/^Avenger|^Nomad|^Hull A|^Aurora|^Mustang|^Cutter|^Reliant|^Intrepid|^100i|^300i|^315p|^325a|^350r|^Titan/,1]];
const driveSizeFor=name=>{for(const [rx,size] of DRIVE_SIZE)if(rx.test(String(name)))return size;return 0;};
// With no drive chosen the planner assumes a middling drive of that size (the median speed).
function assumedSpeed(drives,size){const list=(drives||[]).filter(d=>d.size===size).map(d=>d.speed).sort((a,b)=>a-b);return list.length?list[Math.floor(list.length/2)]:0;}
// Every (buy here, sell there) pair that makes money, worked out once for a price file: the planner asks for routes many
// times over (each drive, each ship), and only the quantity and the travel time change between those.
const indexed=new WeakMap();
function index(data,now=Date.now()){
  const had=indexed.get(data);if(had&&Math.abs(had.now-now)<600000)return had;
  const term=Object.fromEntries((data.terminals||[]).map(t=>[t.id,t])),buys=[],sells={},pairs=[];
  for(const p of data.prices||[]){if(p.buy>0)buys.push(p);if(p.sell>0)(sells[p.c]||(sells[p.c]=[])).push(p);}
  for(const b of buys){const tb=term[b.t];if(!tb)continue;const ab=ageH(b,now);
    for(const s of sells[b.c]||[]){if(!(s.sell>b.buy)||s.t===b.t)continue;const ts=term[s.t];if(!ts)continue;const as=ageH(s,now);
      pairs.push({b,s,tb,ts,age:Math.max(ab,as),risk:!!(tb.risk||ts.risk),old:ab>SAFE_MAX_AGE_H||as>SAFE_MAX_AGE_H});}}
  const ix={term,buys,sells,pairs,now,filtered:{}};indexed.set(data,ix);return ix;
}
// The best trades reachable from `from` with this budget and hold: the top `keep` by `rank`. Only those are built as
// objects; the planner runs this thousands of times when it compares drives and ships.
function bestLegs(ix,from,budget,cap,opt,keep,rank,skip){
  const go=opt.travel||travel,pairs=opt.pairs||ix.pairs,found=[];let best=-1,bestValue=-Infinity,bestQ=0,bestMins=0;
  for(let i=0;i<pairs.length;i++){const p=pairs[i];if(skip&&skip(p))continue;const b=p.b,s=p.s;
    const q=Math.floor(Math.min(cap,budget/b.buy,b.scu_buy||cap,s.scu_sell||cap));if(q<1)continue;
    const mins=go(from,p.tb)+go(p.tb,p.ts)+loadMinutes(q,opt.load,opt.box)*2,value=rank(q*(s.sell-b.buy),mins,p.age,q*b.buy);
    if(keep===1){if(value>bestValue){bestValue=value;best=i;bestQ=q;bestMins=mins;}}else found.push([value,i,q,mins]);}
  // 3.9.7: a trade also says how its minutes are made up: `approach` = the flight from where you are (`start`: your starting
  // terminal, or the last sale) to the buying terminal, `haul` = buying terminal to selling terminal, `load` = loading and unloading.
  const make=(i,q,mins)=>{const {b,s,tb,ts,age,risk}=pairs[i],approach=go(from,tb),haul=go(tb,ts);return {c:b.c,q,buy:b.buy,sell:s.sell,from:tb,to:ts,profit:q*(s.sell-b.buy),cost:q*b.buy,mins,approach,haul,load:Math.max(0,mins-approach-haul),start:from,age,risk};};
  if(keep===1)return best<0?[]:[make(best,bestQ,bestMins)];
  return found.sort((a,b)=>b[0]-a[0]).slice(0,keep).map(([,i,q,mins])=>make(i,q,mins));
}
const perHour=r=>r.profit/r.mins*60;
const score=r=>perHour(r)*fresh(r.age)[2];
const rankScore=(profit,mins,age)=>profit/mins*fresh(age)[2],rankRate=(profit,mins)=>profit/mins;
// The ways to order routes: [label, the value a bigger number of which comes first]. rate is the default.
const SORTS={rate:['Profit per hour',r=>score(r)],profit:['Total profit',r=>r.profit],roi:['Return on capital',r=>r.roi],time:['Shortest run',r=>-r.mins],near:['Nearest first stop',r=>-(r.legs[0].approach||0)],cost:['Lowest capital',r=>-r.capital],fresh:['Freshest prices',r=>-r.age]};
// How the first trade of each route is picked for a sort. Shortest, cheapest and freshest still start from the trades that
// earn most per hour, or the list would fill with one-box trades.
const LEG_RANK={rate:rankScore,profit:p=>p,roi:(p,m,a,cost)=>p/cost};
// A route's money: spend = everything bought, revenue = everything sold, profit = the difference. capital = the most aUEC
// the run needs in the wallet at one time (a second trade is partly paid for by the first one's sale). roi = profit / capital.
function money(legs){
  const cost=l=>l.cost??l.q*l.buy,spend=legs.reduce((a,l)=>a+cost(l),0),revenue=legs.reduce((a,l)=>a+l.q*l.sell,0),c1=cost(legs[0]),capital=legs.length>1?Math.max(c1,c1+cost(legs[1])-legs[0].q*legs[0].sell):c1;
  return {spend,revenue,capital,scu:legs.reduce((a,l)=>a+l.q,0),roi:capital?(revenue-spend)/capital:0};
}
// opt: {start (terminal id), cap, budget, legs (1|2), load, sameSystem, safe, travel? (a,b)=>minutes, box? (largest
// container, SCU), quick? (try fewer chains; for the ship comparison), and the list's filters and order: sort? (a key of
// SORTS), commodity? (routes whose first trade is this commodity), maxAge? (hours; older prices are left out), minProfit?,
// maxMins?}. Returns up to `limit` routes, best first.
function planRoutes(data,opt,now=Date.now(),limit=6){
  const ix=index(data,now),from=ix.term[opt.start];if(!from)return [];
  const cap=Math.max(1,Math.floor(Number(opt.cap)||1)),budget=Math.max(0,Number(opt.budget)||0);
  const system=opt.sameSystem?from.system:null,safe=!!opt.safe,fkey=(safe?'s':'a')+'|'+(system||'');
  // Safe mode drops lawless stops and prices over 48 h old; "stay in my system" drops everything outside it.
  const maxAge=Number(opt.maxAge)>0?Number(opt.maxAge):0,key=fkey+'|'+maxAge;
  const pairs=ix.filtered[key]||(ix.filtered[key]=ix.pairs.filter(p=>!(safe&&(p.risk||p.old))&&!(system&&(p.tb.system!==system||p.ts.system!==system))&&!(maxAge&&p.age>maxAge)));
  const o={load:opt.load||'auto',travel:opt.travel,box:opt.box,pairs},sort=SORTS[opt.sort]?opt.sort:'rate';
  const mk=legs=>{const m=money(legs);return {legs,profit:m.revenue-m.spend,mins:legs.reduce((a,l)=>a+l.mins,0),cost:m.capital,...m,age:Math.max(...legs.map(l=>l.age)),risk:legs.some(l=>l.risk)};};
  const firstPairs=opt.commodity?pairs.filter(p=>p.b.c===opt.commodity):pairs;
  const first=bestLegs(ix,from,budget,cap,{...o,pairs:firstPairs},40,LEG_RANK[sort]||rankScore).map(l=>mk([l])),all=first.slice();
  // A second trade starts where the first one ended, with the first trade's profit added to the budget. It may not reuse the
  // first trade's stock or demand (same commodity at the same buy or sell terminal).
  if(Number(opt.legs)===2)for(const r of first.slice(0,opt.quick?8:25)){const l=r.legs[0];
    const next=bestLegs(ix,l.to,budget+l.profit,cap,o,1,rankRate,p=>p.b.c===l.c&&(p.tb.id===l.from.id||p.ts.id===l.to.id))[0];
    if(next)all.push(mk([l,next]));}
  const seen=new Set();
  const minProfit=Number(opt.minProfit)>0?Number(opt.minProfit):0,maxMins=Number(opt.maxMins)>0?Number(opt.maxMins):0,by=SORTS[sort][1];
  return all.filter(r=>r.profit>=minProfit&&!(maxMins&&r.mins>maxMins)).sort((a,b)=>by(b)-by(a)||score(b)-score(a)).filter(r=>{const k=r.legs.map(l=>l.c+':'+l.from.id+'>'+l.to.id).join('|');if(seen.has(k))return false;seen.add(k);return true;}).slice(0,limit);
}
// Commodities with at least one trade that makes money, for the planner's commodity filter.
const tradable=(data,now=Date.now())=>[...new Set(index(data,now).pairs.map(p=>p.b.c))].sort((a,b)=>a.localeCompare(b));
// Best place to buy and to sell each commodity. system '' = everywhere. sort: margin (default), name, buy (cheapest first),
// sell (dearest first) or fresh (newest report first).
function priceTable(data,now=Date.now(),{system='',sort='margin'}={}){
  const by={},term=Object.fromEntries((data.terminals||[]).map(t=>[t.id,t]));
  for(const p of data.prices||[]){if(system&&term[p.t]?.system!==system)continue;const o=by[p.c]||(by[p.c]={c:p.c,b:null,s:null});if(p.buy>0&&(!o.b||p.buy<o.b.buy))o.b=p;if(p.sell>0&&(!o.s||p.sell>o.s.sell))o.s=p;}
  const margin=o=>o.b&&o.s?o.s.sell-o.b.buy:null,rows=Object.values(by).map(o=>({...o,margin:margin(o),age:Math.max(o.b?ageH(o.b,now):0,o.s?ageH(o.s,now):0)}));
  const order={margin:(a,b)=>(b.margin??-1e12)-(a.margin??-1e12),name:(a,b)=>a.c.localeCompare(b.c),buy:(a,b)=>(a.b?a.b.buy:1e15)-(b.b?b.b.buy:1e15),sell:(a,b)=>(b.s?b.s.sell:-1)-(a.s?a.s.sell:-1),fresh:(a,b)=>a.age-b.age};
  return rows.sort(order[sort]||order.margin);
}
// The player market: listings players have posted on UEX (see buildMarketplace in site/freight-feed.mjs).
// f: {op ('', sell, buy, rent, trade), q (words in the title), cat, sys, max (highest price), sort (new|low|high|views)}
function marketRows(listings,f={}){
  const q=String(f.q||'').trim().toLowerCase().split(/\s+/).filter(Boolean),max=Number(f.max)>0?Number(f.max):0;
  const rows=(listings||[]).filter(l=>(!f.op||l.op===f.op)&&(!f.cat||l.cat===f.cat)&&(!f.sys||l.sys===f.sys)&&!(max&&l.price>max)&&q.every(w=>(l.title+' '+(l.user||'')+' '+(l.loc||'')).toLowerCase().includes(w)));
  const order={new:(a,b)=>b.added-a.added,low:(a,b)=>(a.price||1e15)-(b.price||1e15),high:(a,b)=>b.price-a.price,views:(a,b)=>b.views-a.views};
  return rows.sort(order[f.sort]||order.new);
}
const stepPrice=s=>s.actual!==''&&Number(s.actual)>0?Number(s.actual):s.p;
const runActual=run=>run.steps.filter(s=>s.done).reduce((a,s)=>a+(s.k==='sell'?1:-1)*s.q*stepPrice(s),0);
// The drive advisor: the best route's profit per hour with each drive of this size, fastest earner first. base = the same
// plan with the drive in use now. payback = hours of hauling until the drive has paid for itself (null: no gain, or no
// known shop price).
function rateWith(data,opt,gm,speed,now,quick){const r=planRoutes(data,{...opt,quick,travel:typeof speed==='function'?speed:navigator(gm,speed)},now,1)[0];return r?{pph:perHour(r),mins:r.mins,profit:r.profit}:{pph:0,mins:0,profit:0};}
function driveRow(data,opt,drive,gm,basePph,now=Date.now()){const r=rateWith(data,opt,gm,drive.speed,now,false),price=drive.shops?.[0]?.price||0,gain=r.pph-basePph;return {drive,pph:r.pph,mins:r.mins,gain,price,payback:price&&gain>1?price/gain:null};}
const sortDrives=rows=>rows.sort((a,b)=>b.pph-a.pph||a.price-b.price);
function compareDrives(data,opt,drives,size,gm,now=Date.now()){
  const base=rateWith(data,opt,gm,opt.speed||assumedSpeed(drives,size),now,false);
  return {base,rows:sortDrives((drives||[]).filter(d=>d.size===size).map(d=>driveRow(data,opt,d,gm,base.pph,now)))};
}
// The ship comparison: each cargo ship's best route under the same settings, with a middling drive of its usual size
// (size 2 when unknown). payback = hours of hauling until the ship has paid for itself over the current one.
function shipRow(data,opt,ship,nav,basePph,now=Date.now()){const size=driveSizeFor(ship.name)||2,r=rateWith(data,{...opt,cap:ship.scu,box:ship.box},null,nav(size),now,true),gain=r.pph-basePph;return {ship,pph:r.pph,profit:r.profit,mins:r.mins,payback:ship.price&&gain>1?ship.price/gain:null};}
const shipNavs=(drives,gm)=>{const navs={};return size=>navs[size]||(navs[size]=navigator(gm,assumedSpeed(drives,size)));};
function compareShips(data,opt,ships,drives,gm,basePph,now=Date.now()){const nav=shipNavs(drives,gm);return (ships||[]).map(s=>shipRow(data,opt,s,nav,basePph,now)).sort((a,b)=>b.pph-a.pph);}
// A plan as a short code for a link (?haul=...): the planner settings only, never prices or anything personal. Decoding
// accepts nothing but the known fields, each checked, so a hand-made link cannot put text or odd values on the page.
const SHARE_LOADS=['auto','tractor','hand'];
function cleanForm(f){
  if(!f||typeof f!=='object')return null;const n=(v,min,max)=>{const x=Number(v);return Number.isFinite(x)?Math.min(max,Math.max(min,x)):null;},t=v=>String(v??'').replace(/[\u0000-\u001f<>]/g,'').slice(0,60);
  const cap=n(f.cap,1,100000),start=n(f.start,1,1e9),budget=n(f.budget,0,1e12);if(cap===null||start===null||budget===null||!t(f.ship))return null;
  return {ship:t(f.ship),cap:Math.floor(cap),start:String(Math.floor(start)),budget:Math.floor(budget),legs:String(f.legs)==='1'?'1':'2',load:SHARE_LOADS.includes(f.load)?f.load:'auto',sameSystem:f.sameSystem!==false,safe:f.safe!==false,dsize:[1,2,3,4].includes(Number(f.dsize))?Number(f.dsize):2,drive:t(f.drive),fitted:true};
}
function encodeShare(form){const f=cleanForm(form);if(!f)return '';const a=[f.ship,f.cap,f.start,f.budget,f.legs,f.load,f.sameSystem?1:0,f.safe?1:0,f.dsize,f.drive];
  return btoa(unescape(encodeURIComponent(JSON.stringify(a)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function decodeShare(code){
  try{const c=String(code||'');if(!/^[A-Za-z0-9_-]{8,600}$/.test(c))return null;const a=JSON.parse(decodeURIComponent(escape(atob(c.replace(/-/g,'+').replace(/_/g,'/')))));if(!Array.isArray(a)||a.length<10)return null;
    return cleanForm({ship:a[0],cap:a[1],start:a[2],budget:a[3],legs:a[4],load:a[5],sameSystem:!!a[6],safe:!!a[7],dsize:a[8],drive:a[9]});}catch{return null;}
}
// Planner options for a saved form: the ship's largest container and, with distances, travel times for its drive.
function optionsFor(form,ref,gm){
  const ship=(ref?.ships||[]).find(s=>s.name===form.ship),drive=(ref?.drives||[]).find(d=>d.name===form.drive&&d.size===Number(form.dsize)),size=Number(form.dsize)||2,speed=drive?.speed||assumedSpeed(ref?.drives,size);
  return {...form,box:ship?.box||16,speed,travel:navigator(gm,speed)};
}
// The run as plain text for Discord or chat, with the profit split evenly between the crew.
function crewBrief(run,crew,link){
  const n=Math.max(1,Math.floor(Number(crew)||1)),lines=['Voyager Freight run · '+run.ship];
  run.steps.forEach((s,i)=>lines.push((i+1)+'. '+s.k.toUpperCase()+' '+fmt(s.q)+' SCU '+s.c+' at '+s.at+' ('+fmt(s.p)+'/SCU)'));
  lines.push('Planned profit '+fmt(run.planned)+' aUEC'+(run.mins?' · about '+Math.round(run.mins)+' min':'')+(n>1?' · '+n+' crew: '+fmt(run.planned/n)+' each':''));
  if(link)lines.push('Plan: '+link);return lines.join('\n');
}
// ---------- visuals: the system map, the wagon wheel, containers and the money flow ----------
// A flat map of one system worked out from UEX's orbit-to-orbit distances (classical multidimensional scaling): bodies far
// apart in the game are far apart on the map. Which way is "up" is arbitrary. Returns {body:[x,y]} within -1..1, or null.
function systemMap(gm,bodies){
  const n=bodies.length;if(!gm||n<3)return null;
  const D=bodies.map(a=>bodies.map(b=>a===b?0:Number(gm[pairKey(a,b)])||0));let sum=0,cnt=0;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(D[i][j]>0){sum+=D[i][j];cnt++;}
  if(cnt<n)return null;const avg=sum/cnt;for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(i!==j&&!(D[i][j]>0))D[i][j]=avg;
  const sq=D.map(r=>r.map(v=>v*v)),rm=sq.map(r=>r.reduce((a,v)=>a+v,0)/n),tm=rm.reduce((a,v)=>a+v,0)/n,B=sq.map((r,i)=>r.map((v,j)=>-0.5*(v-rm[i]-rm[j]+tm)));
  const eig=M=>{let v=bodies.map((_,i)=>Math.sin(i*1.7+1)+1.3),l=0;for(let k=0;k<300;k++){const w=M.map(r=>r.reduce((a,x,j)=>a+x*v[j],0));l=Math.hypot(...w);if(!l)break;v=w.map(x=>x/l);}return [l,v];};
  const [l1,v1]=eig(B),[l2,v2]=eig(B.map((r,i)=>r.map((x,j)=>x-l1*v1[i]*v1[j])));
  let xs=v1.map(x=>x*Math.sqrt(l1)),ys=v2.map(x=>x*Math.sqrt(l2));
  // Jump gateways sit far outside the planets: the map is centred and scaled on everything else, and gateways are pulled in to its edge.
  const inner=bodies.map((b,i)=>i).filter(i=>!/Gateway/.test(bodies[i])),core=inner.length>=3?inner:bodies.map((b,i)=>i),cx=core.reduce((a,i)=>a+xs[i],0)/core.length,cy=core.reduce((a,i)=>a+ys[i],0)/core.length;
  xs=xs.map(x=>x-cx);ys=ys.map(y=>y-cy);const m=Math.max(...core.map(i=>Math.hypot(xs[i],ys[i])))||1;
  return Object.fromEntries(bodies.map((b,i)=>{let x=xs[i]/m,y=ys[i]/m;const r=Math.hypot(x,y);if(r>1.12){x*=1.12/r;y*=1.12/r;}return [b,[x,y]];}));
}
const LEG_COLORS=['var(--vf-amber)','var(--vf-accent)'],MAPX=p=>260+p[0]*200,MAPY=p=>172+p[1]*128;
const shortBody=b=>String(b).replace(/ \(.*\)$/,'').replace(' Lagrange Point ',' L');
// The route drawn on the map. Stops are numbered in order (1 = first buy); a dashed line is a flight with an empty hold.
function mapSvg(pos,start,r){
  if(!pos||!pos[start.body])return {svg:'',missing:[]};
  const stops=[start,...r.legs.flatMap(l=>[l.from,l.to])],missing=[...new Set(stops.filter(t=>!pos[t.body]).map(t=>t.body))];let out='';
  for(const [b,p] of Object.entries(pos)){const planet=!/Lagrange|Gateway/.test(b),gate=/Gateway/.test(b);
    out+=`<circle cx="${MAPX(p).toFixed(1)}" cy="${MAPY(p).toFixed(1)}" r="${planet?6:gate?4:2.5}" style="fill:${gate?'none':'var(--vf-line2)'};stroke:var(--vf-line2)"/>`;
    if(planet||gate)out+=`<text x="${MAPX(p).toFixed(1)}" y="${(MAPY(p)+(planet?22:17)).toFixed(1)}" text-anchor="middle" style="fill:var(--vf-mute);font-size:${planet?12:10}px">${esc(shortBody(b))}</text>`;}
  for(let k=0;k+1<stops.length;k++){const a=pos[stops[k].body],b=pos[stops[k+1].body];if(!a||!b||stops[k].body===stops[k+1].body)continue;
    const ax=MAPX(a),ay=MAPY(a),bx=MAPX(b),by=MAPY(b),bend=(k%2?1:-1)*0.16,mx=(ax+bx)/2-(by-ay)*bend,my=(ay+by)/2+(bx-ax)*bend,loaded=k%2===1;
    out+=`<path d="M${ax.toFixed(1)} ${ay.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}" style="fill:none;stroke:${loaded?LEG_COLORS[((k-1)/2)%2]:'var(--vf-mute)'};stroke-width:${loaded?3:1.5}${loaded?'':';stroke-dasharray:5 6'}"/>`;}
  const at={};stops.forEach((t,i)=>{if(i&&pos[t.body])(at[t.body]||(at[t.body]=[])).push(i);});
  const s=pos[start.body];out+=`<circle cx="${MAPX(s).toFixed(1)}" cy="${MAPY(s).toFixed(1)}" r="${at[start.body]?17:9}" style="fill:${at[start.body]?'none':'var(--vf-bg)'};stroke:var(--vf-text);stroke-width:2"/>`;
  for(const [b,nums] of Object.entries(at)){const p=pos[b],label=nums.join('·');
    out+=`<circle cx="${MAPX(p).toFixed(1)}" cy="${MAPY(p).toFixed(1)}" r="12" style="fill:var(--vf-amber)"/><text x="${MAPX(p).toFixed(1)}" y="${(MAPY(p)+4).toFixed(1)}" text-anchor="middle" style="fill:var(--vf-ink);font-weight:700;font-size:${label.length>3?8:label.length>1?10:12}px">${label}</text>`;}
  return {svg:`<svg viewBox="0 0 520 350" role="img" aria-label="Map of ${esc(start.system)} with the route's stops numbered in order">${out}</svg>`,missing};
}
const shortNum=n=>n>=1e6?(Math.round(n/1e5)/10)+'M':n>=1e3?Math.round(n/1e3)+'k':String(Math.round(n));
// The wagon wheel: one spoke per route from the starting terminal, pointing at the farthest stop of the route on the map.
// Length = profit per hour; routes that never leave the starting orbit point straight up.
function wheelSvg(pos,start,all,picked=0){
  const routes=all.slice(0,WHEEL_MAX);if(!routes.length)return '';if(picked>=routes.length)picked=-1;
  const C=200,CY=140,R=112,max=Math.max(...routes.map(perHour)),pw=10**Math.floor(Math.log10(Math.max(1,max))),top=Math.ceil(max/pw)*pw,s=pos&&pos[start.body],used={},rim={};
  const spokes=routes.map((r,i)=>{let ang=null,dest='',far=0;
    if(s)for(const l of r.legs)for(const t of [l.from,l.to]){const p=pos[t.body];if(!p)continue;const dx=(p[0]-s[0])*200,dy=(p[1]-s[1])*128,d=Math.hypot(dx,dy);if(d>far+1e-6){far=d;ang=Math.atan2(dy,dx);dest=t.body;}}
    if(ang===null){ang=-Math.PI/2;dest='';}
    if(!(dest in rim))rim[dest]=ang;const n=used[dest]=(used[dest]||0)+1;ang+=Math.ceil((n-1)/2)*(n%2?-1:1)*0.14;
    const len=Math.max(16,perHour(r)/top*R);return {i,r,x:C+Math.cos(ang)*len,y:CY+Math.sin(ang)*len};});
  let out='';for(const k of [1,2,3]){const rr=R*k/3;out+=`<circle cx="${C}" cy="${CY}" r="${rr.toFixed(1)}" style="fill:none;stroke:var(--vf-line2)"/><text x="${C}" y="${(CY+rr+11).toFixed(1)}" text-anchor="middle" style="fill:var(--vf-mute);font-size:10px">${shortNum(top*k/3)} / h</text>`;}
  for(const [dest,ang] of Object.entries(rim)){const x=C+Math.cos(ang)*(R+12),y=CY+Math.sin(ang)*(R+12)+4,c=Math.cos(ang);
    out+=`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${c>0.3?'start':c<-0.3?'end':'middle'}" style="fill:var(--vf-body);font-size:11px">${esc(dest?shortBody(dest):'Local')}</text>`;}
  const draw=({i,r,x,y})=>{const f=fresh(r.age)[2],on=i===picked;
    return `<g data-pick="${i}" style="cursor:pointer"><title>${esc(r.legs.map(l=>l.c).join(' then '))}: ${fmt(perHour(r))} aUEC per hour</title><line x1="${C}" y1="${CY}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" style="stroke:transparent;stroke-width:14"/><line x1="${C}" y1="${CY}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" style="stroke:${on?'var(--vf-amber)':'var(--vf-accent)'};stroke-width:${on?6:4};stroke-linecap:round;opacity:${on?1:f===1?.85:f===.9?.55:.3}"/>${on?`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" style="fill:var(--vf-amber)"/>`:''}</g>`;};
  out+=spokes.filter(k=>k.i!==picked).map(draw).join('')+spokes.filter(k=>k.i===picked).map(draw).join('');
  return `<svg viewBox="0 0 400 290" role="img" aria-label="Wagon wheel of ${routes.length} routes from ${esc(start.name)}; the best earns ${fmt(max)} aUEC per hour">${out}<circle cx="${C}" cy="${CY}" r="7" style="fill:var(--vf-bg);stroke:var(--vf-text);stroke-width:2"/></svg>`;
}
// The fewest standard containers for a load, largest first, using only sizes the ship can carry. skip = what leaving the
// small boxes (under 8 SCU) behind would save and cost, when there are at least two of them.
const WHEEL_MAX=12;
const BOX_SIZES=[32,24,16,8,4,2,1];
function containers(q,box=16){const out=[];let left=Math.max(0,Math.floor(Number(q)||0));for(const size of BOX_SIZES){if(size>box)continue;const n=Math.floor(left/size);if(n){out.push([size,n]);left-=n*size;}}return out;}
function loadPlan(q,box,margin=0){const list=containers(q,box),count=f=>list.filter(f).reduce((a,[,n])=>a+n,0),small=([size])=>size<8,scu=list.filter(small).reduce((a,[size,n])=>a+size*n,0),moves=count(()=>true);
  return {list,moves,skip:count(small)>=2&&scu<q?{moves:count(small),scu,cost:scu*margin}:null};}
// The wallet through the run as a step chart: down for each buy, up for each sale.
function moneySvg(r){
  const steps=r.legs.flatMap(l=>[[-l.cost,'Buy',l.c],[l.q*l.sell,'Sell',l.c]]);let bal=0,lo=0,hi=0;const pts=steps.map(([d,k,c])=>{const from=bal;bal+=d;lo=Math.min(lo,bal);hi=Math.max(hi,bal);return {from,to:bal,d,k,c};});
  const W=Math.max(300,60+pts.length*74),T=26,Hh=130,y=v=>T+(hi-v)/((hi-lo)||1)*Hh;let out=`<line x1="10" y1="${y(0).toFixed(1)}" x2="${W-10}" y2="${y(0).toFixed(1)}" style="stroke:var(--vf-line2);stroke-dasharray:4 5"/>`;
  pts.forEach((p,i)=>{const x=24+i*74,top=Math.min(y(p.from),y(p.to)),h=Math.max(2,Math.abs(y(p.from)-y(p.to))),up=p.d>0;
    out+=`<rect x="${x}" y="${top.toFixed(1)}" width="52" height="${h.toFixed(1)}" rx="3" style="fill:${up?'var(--vf-amber)':'var(--vf-line2)'}"/><text x="${x+26}" y="${(up?top-5:top+h+13).toFixed(1)}" text-anchor="middle" style="fill:var(--vf-body);font-size:10px">${up?'+':'−'}${shortNum(Math.abs(p.d))}</text><text x="${x+26}" y="${T+Hh+32}" text-anchor="middle" style="fill:var(--vf-mute);font-size:10px">${p.k} ${esc(p.c.length>9?p.c.slice(0,8)+'…':p.c)}</text>`;});
  return `<svg viewBox="0 0 ${W} ${T+Hh+40}" role="img" aria-label="Wallet through the run: ${pts.map(p=>(p.d>0?'plus ':'minus ')+fmt(Math.abs(p.d))).join(', ')}; ends ${fmt(bal)} ahead" style="max-width:${W}px">${out}</svg>`;
}
const engine={systemMap,mapSvg,wheelSvg,containers,loadPlan,moneySvg,SORTS,money,tradable,marketRows,cleanForm,encodeShare,decodeShare,optionsFor,crewBrief,SHIPS,ageH,fresh,ageText,travel,loadMinutes,bestLegs,planRoutes,priceTable,runActual,index,navigator,pairKey,driveSizeFor,assumedSpeed,compareDrives,compareShips,driveRow,shipRow,shipNavs,sortDrives,rateWith};

// ---------- page ----------
function mount(root,{dataUrl='api/freight',shipsUrl=dataUrl+'/ships',distancesUrl=dataUrl+'/distances',storageKey='voyager-freight',shareBase='',shared=null,onPlan=null,onPost=null,marketUrl=dataUrl+'/market'}={}){
  if(!root||root.dataset.vfMounted)return;root.dataset.vfMounted='1';root.classList.add('vf');
  const store={get(k,d){try{const v=localStorage.getItem(storageKey+'-'+k);return v?JSON.parse(v):d;}catch{return d;}},set(k,v){try{localStorage.setItem(storageKey+'-'+k,JSON.stringify(v));}catch{}}};
  let data=null,term={},routes=[],run=store.get('run',null),log=store.get('log',[]),view='planner',ref=null,gm=null,ships=SHIPS.map(([name,scu])=>({name,scu,box:16,pad:'',price:0,at:''}));
  if(!Array.isArray(log))log=[];
  // A plan opened from a crewmate's link replaces the saved form once, and says so.
  let incoming=cleanForm(shared);const savedForm=()=>incoming||store.get('form',null);
  const shareLink=form=>{const code=encodeShare(form);if(!code)return '';const base=shareBase||(location.origin+location.pathname);return base+'?haul='+code+'#freight';};
  async function copy(text,say,done){try{await navigator_.clipboard.writeText(text);say(done);}catch{say('Copying was blocked. Select and copy this: '+text);}}
  root.innerHTML=`
<div class="vf-head">
 <div class="vf-views" role="tablist" aria-label="Freight">
  <button type="button" role="tab" data-view="planner">Route planner</button><button type="button" role="tab" data-view="run">Run mode</button><button type="button" role="tab" data-view="ships">Ships</button><button type="button" role="tab" data-view="log">Trade log</button><button type="button" role="tab" data-view="prices">Prices</button><button type="button" role="tab" data-view="market">Player market</button>
 </div>
 <span class="vf-chip" data-id="chip" role="status"><span class="vf-dot" style="background:var(--vf-mute)"></span>Loading prices…</span>
</div>
<p class="vf-warn" data-id="problem" hidden></p>
<p class="vf-card" data-id="sharedNote" hidden style="border-color:var(--vf-accent)">This plan was shared with you. Prices may have moved since it was made, so the routes below are worked out fresh.</p>

<div class="vf-plan" data-pane="planner">
 <form class="vf-card vf-form" data-id="form" autocomplete="off">
  <h3>Plan a run</h3>
  <label><span class="vf-lab">Ship</span><select class="vf-fld" data-id="ship">${SHIPS.map(s=>`<option>${esc(s[0])}</option>`).join('')}</select></label>
  <label><span class="vf-lab">Cargo capacity (SCU)</span><input class="vf-fld" data-id="cap" type="number" min="1" inputmode="numeric" value="${SHIPS[0][1]}"><span class="vf-note" data-id="shipNote"></span></label>
  <div class="vf-two" data-id="driveBox" hidden>
   <label><span class="vf-lab">Drive size</span><select class="vf-fld" data-id="dsize"><option value="1">Size 1</option><option value="2">Size 2</option><option value="3">Size 3</option><option value="4">Size 4</option></select></label>
   <label><span class="vf-lab">Quantum drive</span><select class="vf-fld" data-id="drive"></select></label>
   <span class="vf-note" style="grid-column:1/-1">Not sure what your ship takes? Check its fit on <a href="https://www.erkul.games/" target="_blank" rel="noopener">Erkul ↗</a></span>
  </div>
  <label><span class="vf-lab">Starting at</span><select class="vf-fld" data-id="start"></select></label>
  <label><span class="vf-lab">Budget (aUEC)</span><input class="vf-fld" data-id="budget" type="number" min="0" step="1000" inputmode="numeric" value="500000"></label>
  <label><span class="vf-lab">Route length</span><select class="vf-fld" data-id="legs"><option value="2">Chain up to two trades</option><option value="1">Single trade</option></select></label>
  <label><span class="vf-lab">Loading</span><select class="vf-fld" data-id="load"><option value="auto">Freight elevator, auto-load</option><option value="tractor">Tractor beam, large containers</option><option value="hand">By hand, small boxes</option></select></label>
  <label class="vf-chk"><input data-id="sameSystem" type="checkbox" checked><span>Stay in my starting system</span></label>
  <span class="vf-note" style="grid-column:1/-1;font-size:13px">Where you start sets the flight to the first buying terminal, which counts in every route's time and profit per hour. Each route shows that flight. Places in the same orbit give the same list.</span>
  <label class="vf-chk"><input data-id="safe" type="checkbox" checked><span>Safe mode: skip lawless stops and prices over 48 h old</span></label>
  <button class="vf-btn vf-pri" type="submit" style="min-height:52px;border-radius:12px;font-size:15px">Find best routes</button>
 </form>
 <div class="vf-routes">
  <div class="vf-rhead"><h3>Best routes</h3><span class="vf-note" data-id="routesNote" style="font-size:13px"></span></div>
  <div class="vf-tools" data-id="tools">
   <label><span class="vf-lab">Sort by</span><select class="vf-fld" data-id="sort">${Object.entries(SORTS).map(([k,v])=>`<option value="${k}">${esc(v[0])}</option>`).join('')}</select></label>
   <label><span class="vf-lab">Commodity</span><select class="vf-fld" data-id="fCommodity"><option value="">Any commodity</option></select></label>
   <label><span class="vf-lab">Price age</span><select class="vf-fld" data-id="fAge"><option value="0">Any age</option><option value="48">Under 48 h</option><option value="12">Under 12 h</option></select></label>
   <label><span class="vf-lab">Min profit</span><input class="vf-fld" data-id="fProfit" type="number" min="0" step="10000" inputmode="numeric" placeholder="Any"></label>
   <label><span class="vf-lab">Max minutes</span><input class="vf-fld" data-id="fMins" type="number" min="0" step="5" inputmode="numeric" placeholder="Any"></label>
   <button class="vf-btn" type="button" data-id="fClear">Clear filters</button>
  </div>
  <div class="vf-card vf-board" data-id="board" hidden>
   <div class="vf-rhead"><h3>Route board</h3><span class="vf-note" style="font-size:13px">Drawn from UEX orbit distances. Which way is up is arbitrary.</span></div>
   <div class="vf-boardgrid">
    <figure><figcaption class="vf-lab">Best routes from <span data-id="wheelFrom"></span></figcaption><div data-id="wheel"></div>
     <p class="vf-note" style="font-size:13px">One spoke for each of the best ${WHEEL_MAX} routes, pointing to where it takes you. Longer earns more per hour; paler has older prices. Select a spoke to see that route on the map.</p></figure>
    <figure><figcaption class="vf-lab" data-id="mapTitle"></figcaption><div data-id="map"></div><ol class="vf-stops" data-id="mapStops"></ol><p class="vf-note" data-id="mapNote" style="font-size:13px" hidden></p></figure>
   </div>
  </div>
  <div data-id="routes" style="display:flex;flex-direction:column;gap:12px"></div>
  <button class="vf-btn" type="button" data-id="more" hidden>Show more routes</button>
  <div class="vf-card" data-id="advisor" hidden style="display:flex;flex-direction:column;gap:10px">
   <div class="vf-rhead"><h3>Quantum drive advisor</h3><span class="vf-note" data-id="advNote" style="font-size:13px"></span></div>
   <div class="vf-tw"><table><thead><tr><th>Drive</th><th class="vf-r">Speed</th><th class="vf-r">Best run</th><th class="vf-r">aUEC / h</th><th class="vf-r">Price</th><th>Cheapest at</th><th class="vf-r">Pays back in</th><th></th></tr></thead><tbody data-id="advRows"></tbody></table></div>
   <p class="vf-note">Each row is today's best route for your ship with that drive fitted. Speed is the drive's top quantum speed; fuel use, cooling and power are not compared here. Build the full fit on <a href="https://www.erkul.games/" target="_blank" rel="noopener">Erkul ↗</a>.</p>
  </div>
  <p class="vf-note" data-id="timeNote">Travel and loading times are estimates. Stock and demand at a terminal can change before you arrive. Prices are reported by players to UEX (uexcorp.space); Voyager is not affiliated with Cloud Imperium Games.</p>
 </div>
</div>

<div data-pane="run" hidden style="display:flex;flex-direction:column;gap:12px;max-width:860px">
 <div class="vf-card" data-id="runEmpty" style="color:var(--vf-body)">No run in progress. Pick a route in the route planner and press Start run.</div>
 <div class="vf-card" data-id="runBox" hidden style="display:flex;flex-direction:column;gap:4px">
  <div class="vf-rhead" style="margin-bottom:10px"><h3 data-id="runTitle"></h3><span data-id="runPlan" style="color:var(--vf-body);font-size:13px"></span></div>
  <div class="vf-tele" data-id="tele"></div>
  <div data-id="steps"></div>
  <p class="vf-note" data-id="runMsg" role="status" style="overflow-wrap:anywhere"></p>
  <div class="vf-runfoot">
   <span style="flex:1 1 200px">Actual profit so far: <b class="vf-num" data-id="runActual" style="color:var(--vf-amber);font-size:18px">0</b> aUEC<br><span class="vf-note" data-id="runSpent" style="font-size:13px"></span></span>
   <label class="vf-act" style="font-size:13px;color:var(--vf-body)">Crew <input class="vf-fld" data-id="crew" type="number" min="1" max="50" value="1" inputmode="numeric" style="width:72px"></label>
   <span data-id="crewEach" style="flex:1 1 160px;color:var(--vf-body)"></span>
   <button class="vf-btn" type="button" data-id="brief">Copy crew brief</button><button class="vf-btn" type="button" data-id="shareRun">Copy plan link</button>
   <button class="vf-btn" type="button" data-id="replan">Re-plan from here</button><button class="vf-btn" type="button" data-id="abandon">Abandon run</button><button class="vf-btn vf-pri" type="button" data-id="finish">Finish and log run</button>
  </div>
 </div>
 <p class="vf-note">Enter the price you actually paid or received per SCU if it differs from the plan. Leave it alone to use the planned price.</p>
</div>

<div data-pane="ships" hidden style="display:flex;flex-direction:column;gap:12px">
 <p class="vf-warn" data-id="shipsEmpty" hidden>The ship list has not loaded yet. It is refreshed once a day; the planner works without it.</p>
 <div class="vf-card vf-tw" data-id="shipsCard"><div class="vf-rhead" style="margin-bottom:8px"><h3>Which ship earns most?</h3><span class="vf-note" data-id="shipsNote" style="font-size:13px"></span></div>
  <table><thead><tr><th>Ship</th><th class="vf-r">Cargo</th><th class="vf-r">Largest box</th><th class="vf-r">Best run</th><th class="vf-r">aUEC / h</th><th class="vf-r">In-game price</th><th>Sold at</th><th class="vf-r">Pays back in</th></tr></thead><tbody data-id="shipRows"></tbody></table></div>
 <p class="vf-note">Every ship is run through your planner settings (start, budget, route length, loading, safe mode) with a middling quantum drive of its usual size. Your budget caps what a bigger hold can carry, so raise it to see what large ships can really do. Prices are in-game aUEC purchases reported to UEX; ships that are pledge-only show no price.</p>
</div>

<div data-pane="log" hidden style="display:flex;flex-direction:column;gap:12px">
 <div class="vf-tiles">
  <div class="vf-card"><span class="vf-lab">Runs logged</span><b class="vf-num" data-id="tRuns">0</b></div>
  <div class="vf-card"><span class="vf-lab">Actual profit</span><b class="vf-num" data-id="tProfit" style="color:var(--vf-amber)">0</b></div>
  <div class="vf-card"><span class="vf-lab">Versus plan</span><b class="vf-num" data-id="tVs">0</b></div>
  <div class="vf-card"><span class="vf-lab">aUEC per hour</span><b class="vf-num" data-id="tPph">0</b></div>
 </div>
 <div class="vf-card vf-tw"><table><thead><tr><th>Date</th><th>Ship</th><th>Route</th><th class="vf-r">Planned</th><th class="vf-r">Actual</th><th class="vf-r">Minutes</th><th></th></tr></thead><tbody data-id="logRows"></tbody></table>
  <p data-id="logEmpty" style="color:var(--vf-body);padding-top:8px">No runs yet. Finish a run in run mode and it lands here.</p></div>
 <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center"><button class="vf-btn" type="button" data-id="copyCsv">Copy log as CSV</button><span class="vf-note" data-id="copyMsg" role="status" style="font-size:13px">The log is saved in this browser only.</span></div>
</div>

<div data-pane="prices" hidden style="display:flex;flex-direction:column;gap:12px">
 <div class="vf-tools">
  <label><span class="vf-lab">Find a commodity</span><input class="vf-fld" data-id="q" type="search" placeholder="e.g. Quartz"></label>
  <label><span class="vf-lab">System</span><select class="vf-fld" data-id="pSystem"><option value="">All systems</option></select></label>
  <label><span class="vf-lab">Sort by</span><select class="vf-fld" data-id="pSort"><option value="margin">Biggest margin</option><option value="name">Name</option><option value="buy">Cheapest to buy</option><option value="sell">Highest sell price</option><option value="fresh">Freshest</option></select></label>
  <label class="vf-chk" style="align-self:end;min-height:44px"><input data-id="pBoth" type="checkbox"><span>Only ones you can buy and sell</span></label>
 </div>
 <div class="vf-card vf-tw"><table><thead><tr><th>Commodity</th><th>Cheapest to buy</th><th class="vf-r">Buy</th><th>Best place to sell</th><th class="vf-r">Sell</th><th class="vf-r">Margin / SCU</th><th>Freshness</th></tr></thead><tbody data-id="priceRows"></tbody></table></div>
</div>

<div data-pane="market" hidden style="display:flex;flex-direction:column;gap:12px">
 <div class="vf-rhead"><h3>Player market</h3><span class="vf-note" data-id="mNote" style="font-size:13px"></span></div>
 <div class="vf-tools">
  <label><span class="vf-lab">Show</span><select class="vf-fld" data-id="mOp"><option value="">Everything</option><option value="sell">For sale</option><option value="buy">Wanted</option><option value="rent">For rent</option><option value="trade">For trade</option></select></label>
  <label><span class="vf-lab">Search</span><input class="vf-fld" data-id="mQ" type="search" placeholder="Item, player or place"></label>
  <label><span class="vf-lab">Category</span><select class="vf-fld" data-id="mCat"><option value="">All categories</option></select></label>
  <label><span class="vf-lab">System</span><select class="vf-fld" data-id="mSys"><option value="">All systems</option></select></label>
  <label><span class="vf-lab">Max price</span><input class="vf-fld" data-id="mMax" type="number" min="0" step="10000" inputmode="numeric" placeholder="Any"></label>
  <label><span class="vf-lab">Sort by</span><select class="vf-fld" data-id="mSort"><option value="new">Newest</option><option value="low">Price, low to high</option><option value="high">Price, high to low</option><option value="views">Most viewed</option></select></label>
 </div>
 <p class="vf-warn" data-id="mProblem" hidden></p>
 <div class="vf-card vf-tw" data-id="mCard"><table><thead><tr><th>Listing</th><th>Kind</th><th class="vf-r">Price</th><th>Where</th><th>Posted by</th><th class="vf-r">In stock</th><th>Posted</th><th></th></tr></thead><tbody data-id="mRows"></tbody></table></div>
 <button class="vf-btn" type="button" data-id="mMore" hidden>Show more listings</button>
 <p class="vf-note">These are offers posted by players on the UEX marketplace (uexcorp.space), shown here as they were when last read. Voyager does not run, check or guarantee any trade: open a listing on UEX to talk to the player, and agree the price and the meeting place there. Trades between players happen in the game, at your own risk.</p>
</div>`;
  const $=id=>root.querySelector('[data-id="'+id+'"]');
  const formValues=()=>({ship:$('ship').value,cap:Math.max(1,Number($('cap').value)||1),start:$('start').value,budget:Math.max(0,Number($('budget').value)||0),legs:$('legs').value,load:$('load').value,sameSystem:$('sameSystem').checked,safe:$('safe').checked,dsize:Number($('dsize').value)||2,drive:$('drive').value,fitted:!!ref});
  const shipNow=()=>ships.find(s=>s.name===$('ship').value)||null;
  const driveNow=()=>ref?.drives?.find(d=>d.name===$('drive').value)||null;
  // Planner settings with the chosen ship's largest container and, when distances are loaded, travel times for the chosen drive.
  function planOptions(){return optionsFor(formValues(),ref,gm);}
  const hours=h=>h<1?'under 1 h':h<100?(Math.round(h*10)/10)+' h':Math.round(h)+' h';
  const chipFor=h=>{const f=fresh(h);return `<span class="vf-chip"><span class="vf-dot" style="background:${f[1]}"></span>${f[0]} · ${ageText(h)}</span>`;};

  function show(v){view=v;
    for(const p of root.querySelectorAll('[data-pane]'))p.hidden=p.dataset.pane!==v;
    for(const b of root.querySelectorAll('[data-view]'))b.setAttribute('aria-selected',String(b.dataset.view===v));
    if(v==='run')drawRun();if(v==='log')drawLog();if(v==='prices')drawPrices();if(v==='ships')drawShips();if(v==='market')drawMarket();}
  root.querySelector('.vf-views').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(b)show(b.dataset.view);});

  // ----- planner -----
  // The list's own filters and order. They are kept in this browser, but are not part of a plan link.
  const routeFilters=()=>({sort:$('sort').value,commodity:$('fCommodity').value,maxAge:Number($('fAge').value)||0,minProfit:Math.max(0,Number($('fProfit').value)||0),maxMins:Math.max(0,Number($('fMins').value)||0)});
  const filtersOn=f=>!!(f.commodity||f.maxAge||f.minProfit||f.maxMins);
  let shown=6;
  function plan(){if(!data)return;const f=formValues(),rf=routeFilters();routes=planRoutes(data,{...planOptions(),...rf},Date.now(),30);for(const r of routes)r.ship=f.ship;store.set('form',f);store.set('list',rf);shown=6;picked=0;drawRoutes();drawAdvisor();if(view==='ships')drawShips();try{onPlan?.({form:f,code:encodeShare(f),link:shareLink(f),routes});}catch{}}
  function fillDrives(keep){const size=Number($('dsize').value)||2,list=(ref?.drives||[]).filter(d=>d.size===size);
    $('drive').innerHTML='<option value="">Stock or not sure (estimate)</option>'+list.map(d=>`<option value="${esc(d.name)}">${esc(d.name)} · ${esc(d.grade)} · ${esc(d.speed)} Mm/s</option>`).join('');
    if(keep&&list.some(d=>d.name===keep))$('drive').value=keep;}
  function shipChanged(){const s=shipNow();if(s){$('cap').value=s.scu;$('shipNote').textContent=ref?'Largest container '+s.box+' SCU'+(s.pad?' · '+s.pad+' pad':''):'';const size=driveSizeFor(s.name);if(size&&ref){$('dsize').value=size;fillDrives('');}}}
  // The comparisons run a plan for every drive or ship, so they are worked out a little at a time after the routes are on
  // screen; a newer plan cancels an older comparison.
  let advJob=0,shipJob=0;const breathe=()=>new Promise(r=>setTimeout(r,0));
  async function drawAdvisor(){
    const box=$('advisor'),job=++advJob;if(!ref?.drives?.length||!gm||!routes.length){box.hidden=true;return;}
    const o={...planOptions(),...routeFilters()},size=o.dsize,current=driveNow(),list=ref.drives.filter(d=>d.size===size);if(!list.length){box.hidden=true;return;}
    box.hidden=false;const base=perHour(routes[0]);
    $('advNote').textContent='Size '+size+' drives · compared with '+(current?current.name:'a middling size '+size+' drive')+' at '+fmt(base)+' aUEC / h';
    $('advRows').innerHTML='<tr><td colspan="8" style="color:var(--vf-body)">Comparing '+list.length+' drives…</td></tr>';
    const rows=[];let t=Date.now();
    for(const d of list){rows.push(driveRow(data,o,d,gm,base));if(Date.now()-t>30){await breathe();if(job!==advJob)return;t=Date.now();}}
    sortDrives(rows);const value=rows.filter(r=>r.payback!==null).sort((a,b)=>a.payback-b.payback)[0];
    $('advRows').innerHTML=rows.slice(0,8).map((r,i)=>{const d=r.drive,shop=d.shops[0],on=current&&current.name===d.name;
      return `<tr><td style="font-weight:600;white-space:normal">${esc(d.name)} <span style="color:var(--vf-mute);font-weight:400">${esc(d.grade)}${d.cls?' · '+esc(d.cls):''}</span>${i===0?' <span class="vf-chip" style="border-color:var(--vf-accent);color:var(--vf-accent)">Fastest earner</span>':''}${value&&value.drive.name===d.name?' <span class="vf-chip" style="border-color:var(--vf-green);color:var(--vf-green)">Best value</span>':''}</td>
<td class="vf-r">${esc(d.speed)} Mm/s</td><td class="vf-r">${Math.round(r.mins)} min</td><td class="vf-r" style="color:var(--vf-amber);font-weight:600">${fmt(r.pph)}</td><td class="vf-r">${shop?fmt(shop.price):'—'}</td><td style="white-space:normal">${shop?esc(shop.at)+' <span style="color:var(--vf-mute)">'+esc(shop.body)+'</span>':'<span style="color:var(--vf-mute)">No shop reported</span>'}</td>
<td class="vf-r">${on?'<span style="color:var(--vf-mute)">fitted</span>':r.payback===null?'—':hours(r.payback)}</td><td class="vf-r">${on?'':`<button class="vf-btn" type="button" data-use="${esc(d.name)}" style="min-height:36px;padding:0 10px">Use</button>`}</td></tr>`;}).join('');
  }
  $('advRows').addEventListener('click',e=>{const b=e.target.closest('[data-use]');if(!b)return;$('drive').value=b.dataset.use;plan();});
  $('dsize').addEventListener('change',()=>{fillDrives('');plan();});$('drive').addEventListener('change',plan);
  async function drawShips(){
    const has=!!ref?.ships?.length&&!!data,job=++shipJob;$('shipsEmpty').hidden=has;$('shipsCard').hidden=!has;if(!has)return;
    const o={...planOptions(),...routeFilters()},mine=routes[0]?perHour(routes[0]):0,nav=shipNavs(ref.drives,gm),all=[];
    $('shipsNote').textContent='Compared with your '+o.ship+' at '+fmt(mine)+' aUEC / h';
    $('shipRows').innerHTML='<tr><td colspan="8" style="color:var(--vf-body)">Comparing '+ref.ships.length+' ships…</td></tr>';
    // Your own ship is shown with the drive you chose (the route planner's top route), every other ship with a middling drive.
    let t=Date.now();for(const s of ref.ships){all.push(s.name===o.ship&&routes[0]&&Number(o.cap)===s.scu?{ship:s,pph:mine,profit:routes[0].profit,mins:routes[0].mins,payback:null}:shipRow(data,o,s,nav,mine));if(Date.now()-t>30){await breathe();if(job!==shipJob)return;t=Date.now();}}
    const rows=all.filter(r=>r.pph>0).sort((a,b)=>b.pph-a.pph).slice(0,40);
    $('shipRows').innerHTML=rows.map(r=>{const s=r.ship,me=s.name===o.ship;return `<tr${me?' style="background:#13253c"':''}><td style="font-weight:600;white-space:normal">${esc(s.name)}${me?' <span class="vf-chip">Yours</span>':''}</td><td class="vf-r">${fmt(s.scu)} SCU</td><td class="vf-r">${esc(s.box)} SCU</td><td class="vf-r">${Math.round(r.mins)} min</td><td class="vf-r" style="color:var(--vf-amber);font-weight:600">${fmt(r.pph)}</td><td class="vf-r">${s.price?fmt(s.price):'—'}</td><td style="white-space:normal">${s.at?esc(s.at):'<span style="color:var(--vf-mute)">Pledge only or not reported</span>'}</td><td class="vf-r">${me?'':r.payback===null?'—':hours(r.payback)}</td></tr>`;}).join('')||'<tr><td colspan="8" style="color:var(--vf-body)">No ship has a profitable route with these settings.</td></tr>';
  }
  const pc=v=>(Math.round(v*1000)/10)+'%';
  // ----- visuals -----
  let picked=0;const maps=new Map();
  function posFor(system){if(!gm||!data)return null;if(!maps.has(system))maps.set(system,systemMap(gm,[...new Set(data.terminals.filter(t=>t.system===system).map(t=>t.body))]));return maps.get(system);}
  function drawBoard(){
    const start=term[Number($('start').value)],pos=start&&posFor(start.system),r=routes[picked];
    if(!r||!pos||!pos[start.body]){$('board').hidden=true;return;}
    $('board').hidden=false;$('wheelFrom').textContent=start.name;$('wheel').innerHTML=wheelSvg(pos,start,routes,picked);
    const m=mapSvg(pos,start,r);$('map').innerHTML=m.svg;$('mapTitle').textContent=(picked?'Route '+(picked+1):'Top pick')+' · '+r.legs.map(l=>l.c).join(' then ')+' · '+fmt(perHour(r))+' aUEC / h';
    $('mapStops').innerHTML=r.legs.map(l=>`<li>Buy <b>${esc(l.c)}</b> at ${esc(l.from.name)} <span style="color:var(--vf-mute)">${esc(l.from.body)}</span></li><li>Sell <b>${esc(l.c)}</b> at ${esc(l.to.name)} <span style="color:var(--vf-mute)">${esc(l.to.body)}</span></li>`).join('');
    $('mapNote').hidden=!m.missing.length;$('mapNote').textContent=m.missing.length?'Not on this map (another system): '+m.missing.join(', ')+'.':'';
  }
  $('wheel').addEventListener('click',e=>{const g=e.target.closest('[data-pick]');if(!g)return;picked=Number(g.dataset.pick)||0;drawBoard();});
  function vizFor(r,i){
    const f=formValues(),cap=Math.max(1,Number(f.cap)||1),box=planOptions().box||16,blocks=Math.ceil(cap/box),few=blocks<=66;
    return `<details class="vf-viz"${i?'':' open'}><summary>Hold, containers and money flow</summary><div class="vf-vizbody">${r.legs.map((l,k)=>{const lp=loadPlan(l.q,box,l.sell-l.buy),full=l.q/box,color=LEG_COLORS[k%2];
      return `<div class="vf-vleg"><span class="vf-lab">Trade ${k+1} · ${esc(l.c)} · ${fmt(l.q)} of ${fmt(cap)} SCU · ${Math.round(l.q/cap*100)}% of the hold</span>
${few?`<div class="vf-hold" role="img" aria-label="${Math.round(l.q/cap*100)} percent of the hold filled">${Array.from({length:blocks},(_,b)=>`<i style="${b<Math.floor(full)?'background:'+color:b<full?'background:'+color+';opacity:.45':''}"></i>`).join('')}</div>`:`<div class="vf-bar" role="img" aria-label="${Math.round(l.q/cap*100)} percent of the hold filled"><i style="width:${l.q/cap*100}%;background:${color}"></i></div>`}
<div class="vf-bar" role="img" aria-label="Buy ${fmt(l.buy)}, sell ${fmt(l.sell)} per SCU"><i style="width:${l.buy/l.sell*100}%;background:var(--vf-line2)"></i><i style="flex:1;background:${color}"></i></div>
<div class="vf-split"><span>Buy ${fmt(l.buy)}</span><span style="color:var(--vf-amber)">+${fmt(l.sell-l.buy)} / SCU</span><span>Sell ${fmt(l.sell)}</span></div>
<p class="vf-note" style="font-size:13px"><b style="color:var(--vf-text)">Fewest containers:</b> ${lp.list.map(([size,n])=>n+' × '+size+' SCU').join(', ')} · ${lp.moves} to move.${lp.skip?` Leaving the ${lp.skip.moves} small boxes behind saves ${lp.skip.moves} moves and gives up ${fmt(lp.skip.cost)} aUEC.`:''}</p></div>`;}).join('')}
<p class="vf-note" style="font-size:13px">Each block is one ${box} SCU container, the largest your ship takes. Load the cargo you sell last deepest in the hold. The terminal decides which container sizes it hands you.</p>
<span class="vf-lab">Your wallet through the run</span>${moneySvg(r)}</div></details>`;
  }
  // 3.9.7: the card shows the flight from where you are to the first buying terminal, so the starting place is visible in the plan.
  const mm=m=>Math.max(1,Math.round(m))+' min';
  const flyLine=(l,k)=>{const s=l.start;if(!s||!(l.approach>0))return k?'Already there: you buy where you just sold':'Already there: <b style="font-weight:600">'+esc(l.from.name)+'</b> is where you start';
    return (k?'On from ':'From <b style="font-weight:600">')+esc(s.name)+(k?'':'</b>')+' to '+esc(l.from.name)+' <span style="color:var(--vf-mute)">'+(s.system!==l.from.system?esc(s.system)+' to '+esc(l.from.system):s.body===l.from.body?'same orbit':esc(s.body)+' to '+esc(l.from.body))+' · '+mm(l.approach)+' flight</span>';};
  const timeSplit=r=>{const a=r.legs.reduce((x,l)=>x+(l.approach||0),0),h=r.legs.reduce((x,l)=>x+(l.haul||0),0),ld=r.legs.reduce((x,l)=>x+(l.load||0),0);return ' <span style="color:var(--vf-mute)">('+Math.round(a)+' getting to the cargo · '+Math.round(h)+' hauling · '+Math.round(ld)+' loading)</span>';};
  function drawRoutes(){
    const rf=routeFilters();$('routesNote').textContent=routes.length+' route'+(routes.length===1?'':'s')+' · sorted by '+SORTS[rf.sort][0].toLowerCase()+(rf.sort==='rate'?', marked down for stale prices':'')+(filtersOn(rf)?' · filtered':'');
    $('fClear').hidden=!filtersOn(rf);$('more').hidden=routes.length<=shown;
    if(picked>=routes.length)picked=0;drawBoard();
    if(!routes.length){$('routes').innerHTML='<div class="vf-card" style="color:var(--vf-body)">'+(filtersOn(rf)?'No route passes these filters. Clear them, or loosen the one that is too tight.':'No profitable route fits these settings. Try a bigger budget, turning off safe mode, or allowing other systems.')+'</div>';return;}
    $('routes').innerHTML=routes.slice(0,shown).map((r,i)=>`<article class="vf-card vf-route${i?'':' vf-best'}">
<div class="vf-rhead"><h4>${i?'':'<span style="color:var(--vf-accent)">Top pick · </span>'}${esc(r.legs.map(l=>l.c).join(' then '))}</h4><span><b class="vf-num" style="font-size:22px;color:var(--vf-amber)">${fmt(perHour(r))}</b> <span style="color:var(--vf-mute)">aUEC / h</span></span></div>
<div class="vf-stats"><span>Total profit <b style="color:var(--vf-amber)">${fmt(r.profit)}</b></span><span>Total cost <b>${fmt(r.spend)}</b></span><span>Time <b>${Math.round(r.mins)} min</b>${timeSplit(r)}</span><span>Return <b>${pc(r.roi)}</b></span><span>Profit / SCU <b>${fmt(r.profit/r.scu)}</b></span>${chipFor(r.age)}${r.risk?'<span class="vf-chip" style="border-color:#5A2231;color:var(--vf-red)">Lawless stop</span>':''}</div>
${r.legs.map((l,k)=>`<div class="vf-leg vf-first"><span class="vf-tag vf-fly">FLY</span><span>${flyLine(l,k)}</span></div>
<div class="vf-leg"><span class="vf-tag">BUY</span><span><b style="font-weight:600">${fmt(l.q)} SCU ${esc(l.c)}</b> at ${esc(l.from.name)} <span style="color:var(--vf-mute)">${esc(l.from.body)} · ${fmt(l.buy)}/SCU</span></span></div>
<div class="vf-leg"><span class="vf-tag vf-sell">SELL</span><span>at <b style="font-weight:600">${esc(l.to.name)}</b> <span style="color:var(--vf-mute)">${esc(l.to.body)} · ${fmt(l.sell)}/SCU · ${mm(l.haul)} flight</span></span></div>`).join('')}
<div class="vf-tw"><table class="vf-money"><thead><tr><th>Trade</th><th class="vf-r">Buy cost</th><th class="vf-r">Sells for</th><th class="vf-r">Profit</th></tr></thead><tbody>
${r.legs.map(l=>`<tr><td>${esc(l.c)} <span style="color:var(--vf-mute)">${fmt(l.q)} SCU</span></td><td class="vf-r">${fmt(l.cost)} <span style="color:var(--vf-mute)">${fmt(l.q)} × ${fmt(l.buy)}</span></td><td class="vf-r">${fmt(l.q*l.sell)} <span style="color:var(--vf-mute)">${fmt(l.q)} × ${fmt(l.sell)}</span></td><td class="vf-r" style="color:var(--vf-amber)">${fmt(l.profit)}</td></tr>`).join('')}
<tr class="vf-total"><td>Whole run</td><td class="vf-r">${fmt(r.spend)}</td><td class="vf-r">${fmt(r.revenue)}</td><td class="vf-r" style="color:var(--vf-amber)">${fmt(r.profit)}</td></tr></tbody></table></div>
<p class="vf-note" style="font-size:13px">You need <b style="color:var(--vf-text)">${fmt(r.capital)} aUEC</b> in your wallet to start${r.legs.length>1&&r.capital<r.spend?': the first sale pays for part of the second trade':''}.</p>
${vizFor(r,i)}
<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><button class="vf-btn${i?'':' vf-pri'}" type="button" data-start="${i}">Start run</button><button class="vf-btn" type="button" data-map="${i}">Show on map</button>${onPost?`<button class="vf-btn" type="button" data-post="${i}">Post to org</button>`:''}<button class="vf-btn" type="button" data-share="${i}">Copy plan link</button><span class="vf-note" data-msg="${i}" role="status" style="overflow-wrap:anywhere"></span></div></article>`).join('');
  }
  $('routes').addEventListener('click',e=>{const po=e.target.closest('[data-post]');if(po&&onPost){const r=routes[Number(po.dataset.post)];if(r){const f=formValues();onPost(r,{ship:f.ship,cap:f.cap,box:planOptions().box||16});}return;}
    const mp=e.target.closest('[data-map]');if(mp){picked=Number(mp.dataset.map)||0;drawBoard();if(!$('board').hidden)$('board').scrollIntoView({behavior:'smooth',block:'start'});return;}
    const sh=e.target.closest('[data-share]');
    if(sh){const msg=root.querySelector('[data-msg="'+sh.dataset.share+'"]');copy(shareLink(formValues()),t=>{msg.textContent=t;},'Link copied. It opens the planner with your ship, start and budget.');return;}
    const b=e.target.closest('[data-start]');if(!b)return;const r=routes[Number(b.dataset.start)];if(!r)return;
    run={ship:r.ship,planned:r.profit,spend:r.spend,revenue:r.revenue,capital:r.capital,mins:r.mins,box:planOptions().box||16,form:cleanForm(formValues()),started:Date.now(),steps:r.legs.flatMap(l=>[{k:'buy',c:l.c,q:l.q,p:l.buy,at:l.from.name,tid:l.from.id,done:false,actual:''},{k:'sell',c:l.c,q:l.q,p:l.sell,at:l.to.name,tid:l.to.id,done:false,actual:''}])};
    store.set('run',run);show('run');});
  $('form').addEventListener('submit',e=>{e.preventDefault();plan();});
  // 3.9.7: changing where you start, the budget, the hold, the route length, loading or either tick box re-plans at once.
  // Before, only the ship and drive did; a new starting place changed nothing until "Find best routes" was pressed, so it looked ignored.
  $('form').addEventListener('change',e=>{const id=e.target?.dataset?.id;if(['start','cap','budget','legs','load','sameSystem','safe'].includes(id))plan();});
  $('tools').addEventListener('change',plan);
  $('fClear').addEventListener('click',()=>{$('fCommodity').value='';$('fAge').value='0';$('fProfit').value='';$('fMins').value='';plan();});
  $('more').addEventListener('click',()=>{shown+=6;drawRoutes();});
  $('ship').addEventListener('change',()=>{shipChanged();plan();});

  // ----- run mode -----
  function drawRun(){
    $('runEmpty').hidden=!!run;$('runBox').hidden=!run;if(!run)return;
    $('runTitle').textContent=run.ship+' run';$('runPlan').textContent=(run.spend?'Planned: spend '+fmt(run.spend)+' · receive '+fmt(run.revenue)+' · profit ':'Planned profit ')+fmt(run.planned)+' aUEC'+(run.capital?' · needs '+fmt(run.capital)+' to start':'');
    $('steps').innerHTML=run.steps.map((s,i)=>`<div class="vf-step${s.done?' vf-done':''}"><input type="checkbox" id="${storageKey}-s${i}" data-i="${i}" ${s.done?'checked':''}>
<label class="vf-what" for="${storageKey}-s${i}"><span class="vf-tag${s.k==='sell'?' vf-sell':''}">${s.k.toUpperCase()}</span> <b style="font-weight:600">${fmt(s.q)} SCU ${esc(s.c)}</b> at ${esc(s.at)} <span style="color:var(--vf-mute)">· plan ${fmt(s.p)}/SCU = ${fmt(s.q*s.p)}${s.k==='buy'?' · '+containers(s.q,run.box||16).map(([size,n])=>n+' × '+size).join(', ')+' SCU boxes':''}</span></label>
<label class="vf-act">Actual /SCU <input class="vf-fld" type="number" min="0" inputmode="numeric" data-p="${i}" value="${esc(s.actual)}" placeholder="${esc(s.p)}"></label></div>`).join('');
    $('runActual').textContent=fmt(runActual(run));runMoney();crewShare();drawTele();
  }
  // Run telemetry: where the run stands, from the ticked steps, the prices entered and the clock.
  function drawTele(){
    if(!run||view!=='run')return;const st=run.steps,next=st.find(x=>!x.done),elapsed=Math.max(0,(Date.now()-(run.started||Date.now()))/60000),actual=runActual(run);
    const aboard=st.filter((x,i)=>x.k==='buy'&&x.done&&!st[i+1]?.done),hold=aboard.reduce((a,x)=>a+x.q*stepPrice(x),0),sold=st.some(x=>x.k==='sell'&&x.done),pace=sold&&elapsed>=1?actual/elapsed*60:0,plannedPace=run.mins?run.planned/run.mins*60:0;
    const t=(label,value,note,bar)=>`<div class="vf-ttile"><span class="vf-lab">${label}</span><b class="vf-num">${value}</b>${bar===undefined?'':`<div class="vf-bar"><i style="width:${Math.max(0,Math.min(100,bar))}%;background:var(--vf-amber)"></i></div>`}<span class="vf-note" style="font-size:12px">${note}</span></div>`;
    $('tele').innerHTML=`<div class="vf-stages" role="img" aria-label="${st.filter(x=>x.done).length} of ${st.length} steps done">${st.map(x=>`<span class="${x.done?'vf-on':x===next?'vf-now':''}">${x.k==='buy'?'Buy':'Sell'} ${esc(x.c)}</span>`).join('')}</div>
<div class="vf-tgrid">${t('Clock',Math.round(elapsed)+' min',run.mins?'of about '+Math.round(run.mins)+' planned':'since you started',run.mins?elapsed/run.mins*100:undefined)}
${t('Wallet so far',(actual>0?'+':'')+fmt(actual),'ends at +'+fmt(run.planned)+' if the plan holds',run.planned?actual/run.planned*100:undefined)}
${t('In the hold',hold?fmt(hold):'Empty',hold?'aUEC of '+esc(aboard.map(x=>x.c).join(', '))+' aboard, at what you paid':'nothing bought and unsold')}
${t('Pace',pace?fmt(pace):'—',pace?'aUEC per hour so far · plan '+fmt(plannedPace):'shows after your first sale · plan '+fmt(plannedPace)+' / h')}
${t('Next',next?(next.k==='buy'?'Buy ':'Sell ')+esc(next.c):'Done',next?'at '+esc(next.at):'every step is ticked')}</div>`;
  }
  setInterval(drawTele,30000);
  function runMoney(){if(!run)return;const done=run.steps.filter(s=>s.done),sum=k=>done.filter(s=>s.k===k).reduce((a,s)=>a+s.q*stepPrice(s),0);$('runSpent').textContent='Spent '+fmt(sum('buy'))+' · received '+fmt(sum('sell'));}
  function crewShare(){if(!run)return;const n=Math.max(1,Math.floor(Number($('crew').value)||1));$('crewEach').textContent=n>1?'Each of '+n+': '+fmt(run.planned/n)+' planned · '+fmt(runActual(run)/n)+' so far':'';}
  $('crew').addEventListener('input',crewShare);
  const runSay=t=>{$('runMsg').textContent=t;};
  $('brief').addEventListener('click',()=>{if(run)copy(crewBrief(run,$('crew').value,run.form?shareLink(run.form):''),runSay,'Crew brief copied. Paste it in Discord or chat.');});
  $('shareRun').addEventListener('click',()=>{if(run)copy(shareLink(run.form||formValues()),runSay,'Link copied. It opens the planner with your ship, start and budget.');});
  $('steps').addEventListener('change',e=>{const t=e.target;if(!run)return;
    if(t.dataset.i){run.steps[Number(t.dataset.i)].done=t.checked;store.set('run',run);drawRun();}
    else if(t.dataset.p){run.steps[Number(t.dataset.p)].actual=t.value;store.set('run',run);$('runActual').textContent=fmt(runActual(run));runMoney();crewShare();drawTele();}});
  const endRun=()=>{run=null;store.set('run',null);drawRun();};
  $('abandon').addEventListener('click',endRun);
  $('finish').addEventListener('click',()=>{if(!run)return;for(const s of run.steps)s.done=true;
    log.unshift({id:Date.now(),date:new Date().toISOString(),ship:run.ship,route:[...new Set(run.steps.map(s=>s.at))].join(' → '),planned:run.planned,actual:runActual(run),mins:Math.max(1,Math.round((Date.now()-run.started)/6e4))});
    log=log.slice(0,500);store.set('log',log);endRun();show('log');});
  $('replan').addEventListener('click',()=>{if(!run)return;const last=[...run.steps].reverse().find(s=>s.done);if(last&&term[last.tid])$('start').value=last.tid;show('planner');plan();});

  // ----- trade log -----
  function drawLog(){
    const P=log.reduce((a,r)=>a+r.actual,0),PL=log.reduce((a,r)=>a+r.planned,0),M=log.reduce((a,r)=>a+r.mins,0),d=P-PL;
    $('tRuns').textContent=log.length;$('tProfit').textContent=fmt(P);$('tVs').textContent=(d>0?'+':'')+fmt(d);$('tVs').style.color=d<0?'var(--vf-red)':'var(--vf-green)';$('tPph').textContent=M?fmt(P/M*60):'0';
    $('logEmpty').hidden=!!log.length;
    $('logRows').innerHTML=log.map(r=>`<tr><td>${esc(new Date(r.date).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}))}</td><td>${esc(r.ship)}</td><td style="white-space:normal;min-width:200px">${esc(r.route)}</td><td class="vf-r">${fmt(r.planned)}</td><td class="vf-r" style="color:var(--vf-amber);font-weight:600">${fmt(r.actual)}</td><td class="vf-r">${esc(r.mins)}</td><td class="vf-r"><button class="vf-btn" type="button" data-del="${esc(r.id)}" aria-label="Delete this run" style="min-height:36px;padding:0 10px">Delete</button></td></tr>`).join('');
  }
  $('logRows').addEventListener('click',e=>{const b=e.target.closest('[data-del]');if(!b)return;log=log.filter(r=>String(r.id)!==b.dataset.del);store.set('log',log);drawLog();});
  $('copyCsv').addEventListener('click',()=>{const csv=['date,ship,route,planned,actual,minutes',...log.map(r=>[r.date,'"'+String(r.ship).replace(/"/g,'""')+'"','"'+String(r.route).replace(/"/g,'""')+'"',Math.round(r.planned),Math.round(r.actual),r.mins].join(','))].join('\n');
    const say=t=>{$('copyMsg').textContent=t;};
    copy(csv,say,'Copied '+log.length+' runs to the clipboard.');});

  // ----- prices -----
  function drawPrices(){
    if(!data)return;const q=$('q').value.trim().toLowerCase(),both=$('pBoth').checked,rows=priceTable(data,Date.now(),{system:$('pSystem').value,sort:$('pSort').value}).filter(o=>o.c.toLowerCase().includes(q)&&(!both||o.margin!==null));
    $('priceRows').innerHTML=rows.map(o=>`<tr><td style="font-weight:600">${esc(o.c)}</td><td>${o.b?esc(term[o.b.t]?.name):'—'}</td><td class="vf-r">${o.b?fmt(o.b.buy):'—'}</td><td>${o.s?esc(term[o.s.t]?.name):'—'}</td><td class="vf-r">${o.s?fmt(o.s.sell):'—'}</td><td class="vf-r" style="font-weight:600;color:${o.margin>0?'var(--vf-amber)':'var(--vf-mute)'}">${o.margin===null?'—':fmt(o.margin)}</td><td>${chipFor(o.age)}</td></tr>`).join('')||'<tr><td colspan="7" style="color:var(--vf-body)">No commodity matches.</td></tr>';
  }
  $('q').addEventListener('input',drawPrices);for(const id of ['pSystem','pSort','pBoth'])$(id).addEventListener('change',drawPrices);

  // ----- player market -----
  let market=null,marketBusy=false,mShown=30;
  const ago=t=>{const h=(Date.now()-t)/36e5;return h<1?'under 1 h ago':h<48?Math.round(h)+' h ago':Math.round(h/24)+' days ago';};
  const OP={sell:['For sale','var(--vf-green)'],buy:['Wanted','var(--vf-accent)'],rent:['For rent','var(--vf-amber)'],trade:['For trade','#B79CFF']};
  function drawMarket(){
    if(!market){if(!marketBusy)loadMarket();return;}
    const rows=marketRows(market.listings,{op:$('mOp').value,q:$('mQ').value,cat:$('mCat').value,sys:$('mSys').value,max:$('mMax').value,sort:$('mSort').value});
    $('mNote').textContent=rows.length+' of '+market.listings.length+' listings · read from UEX '+ago(Date.parse(market.updated_at));$('mMore').hidden=rows.length<=mShown;
    $('mRows').innerHTML=rows.slice(0,mShown).map(l=>{const op=OP[l.op]||[l.op,'var(--vf-mute)'];
      return `<tr><td style="font-weight:600;white-space:normal;min-width:200px">${esc(l.title)}${l.cat?` <span style="color:var(--vf-mute);font-weight:400">${esc(l.cat)}</span>`:''}</td><td><span class="vf-chip" style="border-color:${op[1]};color:${op[1]}">${esc(op[0])}</span></td>
<td class="vf-r" style="color:var(--vf-amber);font-weight:600">${l.price?fmt(l.price)+' <span style="color:var(--vf-mute);font-weight:400">'+esc(l.cur)+' / '+esc(l.unit)+'</span>':'<span style="color:var(--vf-mute);font-weight:400">Make an offer</span>'}</td>
<td style="white-space:normal">${esc(l.loc)||'<span style="color:var(--vf-mute)">Not given</span>'}${l.sys?' <span style="color:var(--vf-mute)">'+esc(l.sys)+'</span>':''}</td><td>${esc(l.user)}</td><td class="vf-r">${l.stock||'—'}</td><td>${esc(ago(l.added))}</td>
<td class="vf-r"><a class="vf-btn" style="display:inline-flex;align-items:center;min-height:36px;padding:0 10px;text-decoration:none" href="https://uexcorp.space/marketplace/item/info/${encodeURIComponent(l.slug)}" target="_blank" rel="noopener noreferrer">Open on UEX ↗</a></td></tr>`;}).join('')||'<tr><td colspan="8" style="color:var(--vf-body)">No listing matches. Loosen the filters or search for something else.</td></tr>';
  }
  async function loadMarket(){
    marketBusy=true;$('mNote').textContent='Loading listings…';
    try{const r=await fetch(marketUrl,{cache:'no-cache'});if(!r.ok)throw Object.assign(new Error('HTTP '+r.status),{status:r.status});const d=await r.json();if(!Array.isArray(d?.listings))throw new Error('Unexpected listings file');
      market={updated_at:d.updated_at,listings:d.listings.filter(l=>l&&typeof l.title==='string'&&/^[A-Za-z0-9-]{3,160}$/.test(String(l.slug||'')))};
      const opts=(id,vals,all)=>{$(id).innerHTML=`<option value="">${all}</option>`+vals.map(v=>`<option>${esc(v)}</option>`).join('');};
      opts('mCat',[...new Set(market.listings.map(l=>l.cat).filter(Boolean))].sort((a,b)=>a.localeCompare(b)),'All categories');opts('mSys',[...new Set(market.listings.map(l=>l.sys).filter(Boolean))].sort((a,b)=>a.localeCompare(b)),'All systems');
      $('mProblem').hidden=true;$('mCard').hidden=false;drawMarket();}
    catch(e){$('mNote').textContent='';$('mCard').hidden=true;const p=$('mProblem');p.hidden=false;p.textContent=e?.status===404?'The player market has not been read yet. The website fetches it from UEX every two hours; try again later.':'The player market could not be loaded. Check your connection and open this view again.';}
    finally{marketBusy=false;}
  }
  for(const id of ['mOp','mCat','mSys','mSort'])$(id).addEventListener('change',()=>{mShown=30;drawMarket();});for(const id of ['mQ','mMax'])$(id).addEventListener('input',()=>{mShown=30;drawMarket();});
  $('mMore').addEventListener('click',()=>{mShown+=30;drawMarket();});

  // ----- data -----
  function useData(d){
    data=d;term=Object.fromEntries(d.terminals.map(t=>[t.id,t]));
    const used=new Set(d.prices.map(p=>p.t)),list=d.terminals.filter(t=>used.has(t.id)).sort((a,b)=>((a.system!=='Stanton')-(b.system!=='Stanton'))||(a.system+a.body+a.name).localeCompare(b.system+b.body+b.name));
    $('start').innerHTML=list.map(t=>`<option value="${esc(t.id)}">${esc(t.name)} · ${esc(t.body)}${t.system!=='Stanton'?' ('+esc(t.system)+')':''}</option>`).join('');
    const home=list.find(t=>!t.risk);if(home)$('start').value=home.id;
    $('fCommodity').innerHTML='<option value="">Any commodity</option>'+tradable(d).map(c=>`<option>${esc(c)}</option>`).join('');
    $('pSystem').innerHTML='<option value="">All systems</option>'+[...new Set(list.map(t=>t.system))].map(x=>`<option>${esc(x)}</option>`).join('');
    const lf=store.get('list',null);if(lf&&typeof lf==='object'){if(SORTS[lf.sort])$('sort').value=lf.sort;if(typeof lf.commodity==='string'){$('fCommodity').value=lf.commodity;if($('fCommodity').value!==lf.commodity)$('fCommodity').value='';}if([0,12,48].includes(Number(lf.maxAge)))$('fAge').value=String(lf.maxAge);if(lf.minProfit>0)$('fProfit').value=lf.minProfit;if(lf.maxMins>0)$('fMins').value=lf.maxMins;}
    const h=(Date.now()-Date.parse(d.updated_at))/36e5,late=h>36;
    $('chip').innerHTML=`<span class="vf-dot" style="background:${late?'var(--vf-warn)':'var(--vf-green)'}"></span>UEX prices · refreshed ${h<1?'under an hour ago':h<48?Math.round(h)+' h ago':Math.round(h/24)+' days ago'}${late?' · refresh overdue':''}`;
    const f=savedForm();
    if(f&&typeof f==='object'){if(ships.some(s=>s.name===f.ship))$('ship').value=f.ship;if(f.cap>0)$('cap').value=f.cap;if(term[f.start]&&used.has(Number(f.start)))$('start').value=f.start;if(f.budget>=0)$('budget').value=f.budget;if(['1','2'].includes(String(f.legs)))$('legs').value=f.legs;if(['auto','tractor','hand'].includes(f.load))$('load').value=f.load;$('sameSystem').checked=f.sameSystem!==false;$('safe').checked=f.safe!==false;}
    if(incoming){$('sharedNote').hidden=false;view='planner';}
    plan();show(view);
  }
  // Ships, drives and distances arrive on their own; each one that loads sharpens the plan, none is required.
  function useRef(d){
    if(!Array.isArray(d?.ships)||!Array.isArray(d?.drives)||!d.ships.length)return;ref=d;const f=savedForm()||{},was=$('ship').value,wanted=ships.some(s=>s.name===f.ship)?f.ship:was;
    const match=n=>d.ships.find(s=>s.name===n)||d.ships.find(s=>s.name.startsWith(n))||null;
    ships=d.ships;$('ship').innerHTML=ships.map(s=>`<option value="${esc(s.name)}">${esc(s.name)} · ${fmt(s.scu)} SCU</option>`).join('');
    const pick=match(f.ship||'')||match(wanted)||match('C2 Hercules')||ships[0];$('ship').value=pick.name;
    const cap=Number($('cap').value)||0;shipChanged();if(f.cap>0&&match(f.ship||'')&&f.cap!==pick.scu)$('cap').value=f.cap;else if(!match(f.ship||'')&&cap&&!match(was))$('cap').value=cap;
    // A drive choice is only restored if it was made with the ship list loaded (fitted); before that the form has no real one.
    const fitted=f.fitted&&match(f.ship||'');if(fitted&&[1,2,3,4].includes(Number(f.dsize)))$('dsize').value=f.dsize;fillDrives(fitted?f.drive:'');$('driveBox').hidden=false;
    if(incoming){incoming=null;}
    if(data)plan();
  }
  function useDistances(d){if(!d?.gm||typeof d.gm!=='object'||Object.keys(d.gm).length<50)return;gm=d.gm;maps.clear();$('timeNote').firstChild.textContent='Quantum travel uses UEX distances and your drive\'s speed; take-off, landing and loading are estimates.';if(data)plan();}
  const optional=(url,use)=>fetch(url,{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(d=>{if(d)use(d);}).catch(()=>{});
  function problem(text){$('chip').innerHTML='<span class="vf-dot" style="background:var(--vf-red)"></span>No prices';const p=$('problem');p.textContent=text;p.hidden=false;$('routes').innerHTML='';}
  let loading=false;
  async function load(){
    if(loading||data)return;loading=true;
    try{const r=await fetch(dataUrl,{cache:'no-cache'});if(r.status===404){problem('Prices have not been loaded yet. The website fetches them from UEX every six hours; try again later.');return;}
      if(!r.ok)throw new Error('HTTP '+r.status);const d=await r.json();
      if(!Array.isArray(d?.prices)||!Array.isArray(d?.terminals)||!d.prices.length)throw new Error('Unexpected price file');useData(d);optional(shipsUrl,useRef);optional(distancesUrl,useDistances);}
    catch(e){try{console.error('Voyager Freight:',e);}catch{}problem('Prices could not be loaded. Check your connection and open this page again.');}
    finally{loading=false;}
  }
  show(run?'run':'planner');
  // Prices are fetched the first time the planner is actually on screen, not on every visit to the site.
  if('IntersectionObserver' in window){const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){io.disconnect();load();}});io.observe(root);}else load();
  return {reload:()=>{data=null;return load();}};
}
globalThis.VoyagerFreight={mount,engine};
})();
