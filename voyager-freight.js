/* Voyager Freight: a hauling planner for Star Citizen. Route planner (ranked by profit per hour, marked down for stale
   prices), a run checklist, a trade log (planned against actual) and a price table.

   One script for both homes: the website's Freight page (site/viewer) and the Freight page in the Voyager app
   (Voyager_Freight.html). Use: VoyagerFreight.mount(element,{dataUrl}). Prices come from the site Worker's /api/freight,
   which reads UEX (uexcorp.space) every six hours; see site/freight-feed.mjs for the file's shape.

   Nothing here talks to the game. The form, the run in progress and the trade log are kept in this browser only
   (localStorage keys voyager-freight-*). Travel and loading times are estimates, not measured distances. */
(()=>{'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Math.round(n).toLocaleString('en-US');
const SHIPS=[['C2 Hercules',696],['Caterpillar',576],['M2 Hercules',522],['Starlancer MAX',224],['RAFT',192],['Constellation Taurus',174],['Zeus Mk II CL',128],['Freelancer MAX',120],['C1 Spirit',64],['Hull A',64],['Cutlass Black',46],['Nomad',24],['Avenger Titan',8],['Other (enter capacity)',100]];
const SAFE_MAX_AGE_H=48;

// ---------- engine (no DOM) ----------
const ageH=(row,now)=>Math.max(0,(now-Date.parse(row.reported_at))/36e5);
// [label, colour, ranking weight]: a route built on old prices is marked down in the ranking, never hidden.
const fresh=h=>h<=12?['Fresh','var(--vf-green)',1]:h<=48?['Ageing','var(--vf-amber)',.9]:['Stale','var(--vf-red)',.7];
const ageText=h=>h<1?'under 1 h old':h<48?Math.round(h)+' h old':Math.round(h/24)+' days old';
// Minutes between two terminals: same place 0, same orbit 5, same system 12, another system 26.
function travel(a,b){if(!a||!b||a.id===b.id)return 0;if(a.system!==b.system)return 26;return a.body===b.body?5:12;}
// Minutes to load or unload q SCU. auto: a freight elevator / paid loading; tractor: large containers; hand: small boxes.
const loadMinutes=(q,mode)=>mode==='auto'?4:mode==='tractor'?2+q/16:2+q/4;
function index(data){
  const term=Object.fromEntries((data.terminals||[]).map(t=>[t.id,t])),buys=[],sells={};
  for(const p of data.prices||[]){if(p.buy>0)buys.push(p);if(p.sell>0)(sells[p.c]||(sells[p.c]=[])).push(p);}
  return {term,buys,sells};
}
// Every profitable single trade reachable from `from` with this budget and hold.
function bestLegs(ix,from,budget,cap,opt,now){
  const out=[];
  for(const b of ix.buys){const tb=ix.term[b.t];if(!tb)continue;
    if(opt.system&&tb.system!==opt.system)continue;if(opt.safe&&(tb.risk||ageH(b,now)>SAFE_MAX_AGE_H))continue;
    for(const s of ix.sells[b.c]||[]){if(!(s.sell>b.buy)||s.t===b.t)continue;const ts=ix.term[s.t];if(!ts)continue;
      if(opt.system&&ts.system!==opt.system)continue;if(opt.safe&&(ts.risk||ageH(s,now)>SAFE_MAX_AGE_H))continue;
      const q=Math.floor(Math.min(cap,budget/b.buy,b.scu_buy||cap,s.scu_sell||cap));if(q<1)continue;
      const mins=travel(from,tb)+travel(tb,ts)+loadMinutes(q,opt.load)*2;
      out.push({c:b.c,q,buy:b.buy,sell:s.sell,from:tb,to:ts,profit:q*(s.sell-b.buy),cost:q*b.buy,mins,age:Math.max(ageH(b,now),ageH(s,now)),risk:!!(tb.risk||ts.risk)});
    }}
  return out;
}
const perHour=r=>r.profit/r.mins*60;
const score=r=>perHour(r)*fresh(r.age)[2];
// opt: {start (terminal id), cap, budget, legs (1|2), load, sameSystem, safe}. Returns up to `limit` routes, best first.
function planRoutes(data,opt,now=Date.now(),limit=6){
  const ix=index(data),from=ix.term[opt.start];if(!from)return [];
  const cap=Math.max(1,Math.floor(Number(opt.cap)||1)),budget=Math.max(0,Number(opt.budget)||0);
  const o={system:opt.sameSystem?from.system:null,safe:!!opt.safe,load:opt.load||'auto'};
  const mk=legs=>({legs,profit:legs.reduce((a,l)=>a+l.profit,0),mins:legs.reduce((a,l)=>a+l.mins,0),cost:legs[0].cost,age:Math.max(...legs.map(l=>l.age)),risk:legs.some(l=>l.risk)});
  const first=bestLegs(ix,from,budget,cap,o,now).map(l=>mk([l])).sort((a,b)=>score(b)-score(a)),all=first.slice(0,40);
  // A second trade starts where the first one ended, with the first trade's profit added to the budget. It may not reuse the
  // first trade's stock or demand (same commodity at the same buy or sell terminal).
  if(Number(opt.legs)===2)for(const r of first.slice(0,25)){const l=r.legs[0];
    const next=bestLegs(ix,l.to,budget+l.profit,cap,o,now).filter(n=>!(n.c===l.c&&(n.from.id===l.from.id||n.to.id===l.to.id))).sort((a,b)=>perHour(b)-perHour(a))[0];
    if(next)all.push(mk([l,next]));}
  const seen=new Set();
  return all.sort((a,b)=>score(b)-score(a)).filter(r=>{const k=r.legs.map(l=>l.c+':'+l.from.id+'>'+l.to.id).join('|');if(seen.has(k))return false;seen.add(k);return true;}).slice(0,limit);
}
// Best place to buy and to sell each commodity, biggest margin first.
function priceTable(data,now=Date.now()){
  const by={};
  for(const p of data.prices||[]){const o=by[p.c]||(by[p.c]={c:p.c,b:null,s:null});if(p.buy>0&&(!o.b||p.buy<o.b.buy))o.b=p;if(p.sell>0&&(!o.s||p.sell>o.s.sell))o.s=p;}
  const margin=o=>o.b&&o.s?o.s.sell-o.b.buy:null;
  return Object.values(by).map(o=>({...o,margin:margin(o),age:Math.max(o.b?ageH(o.b,now):0,o.s?ageH(o.s,now):0)})).sort((a,b)=>(b.margin??-1e12)-(a.margin??-1e12));
}
const stepPrice=s=>s.actual!==''&&Number(s.actual)>0?Number(s.actual):s.p;
const runActual=run=>run.steps.filter(s=>s.done).reduce((a,s)=>a+(s.k==='sell'?1:-1)*s.q*stepPrice(s),0);
const engine={SHIPS,ageH,fresh,ageText,travel,loadMinutes,bestLegs,planRoutes,priceTable,runActual,index};

// ---------- page ----------
function mount(root,{dataUrl='api/freight',storageKey='voyager-freight'}={}){
  if(!root||root.dataset.vfMounted)return;root.dataset.vfMounted='1';root.classList.add('vf');
  const store={get(k,d){try{const v=localStorage.getItem(storageKey+'-'+k);return v?JSON.parse(v):d;}catch{return d;}},set(k,v){try{localStorage.setItem(storageKey+'-'+k,JSON.stringify(v));}catch{}}};
  let data=null,term={},routes=[],run=store.get('run',null),log=store.get('log',[]),view='planner';
  if(!Array.isArray(log))log=[];
  root.innerHTML=`
<div class="vf-head">
 <div class="vf-views" role="tablist" aria-label="Freight">
  <button type="button" role="tab" data-view="planner">Route planner</button><button type="button" role="tab" data-view="run">Run mode</button><button type="button" role="tab" data-view="log">Trade log</button><button type="button" role="tab" data-view="prices">Prices</button>
 </div>
 <span class="vf-chip" data-id="chip" role="status"><span class="vf-dot" style="background:var(--vf-mute)"></span>Loading prices…</span>
</div>
<p class="vf-warn" data-id="problem" hidden></p>

<div class="vf-plan" data-pane="planner">
 <form class="vf-card vf-form" data-id="form" autocomplete="off">
  <h3>Plan a run</h3>
  <label><span class="vf-lab">Ship</span><select class="vf-fld" data-id="ship">${SHIPS.map(s=>`<option>${esc(s[0])}</option>`).join('')}</select></label>
  <label><span class="vf-lab">Cargo capacity (SCU)</span><input class="vf-fld" data-id="cap" type="number" min="1" inputmode="numeric" value="${SHIPS[0][1]}"></label>
  <label><span class="vf-lab">Starting at</span><select class="vf-fld" data-id="start"></select></label>
  <label><span class="vf-lab">Budget (aUEC)</span><input class="vf-fld" data-id="budget" type="number" min="0" step="1000" inputmode="numeric" value="500000"></label>
  <label><span class="vf-lab">Route length</span><select class="vf-fld" data-id="legs"><option value="2">Chain up to two trades</option><option value="1">Single trade</option></select></label>
  <label><span class="vf-lab">Loading</span><select class="vf-fld" data-id="load"><option value="auto">Freight elevator, auto-load</option><option value="tractor">Tractor beam, large containers</option><option value="hand">By hand, small boxes</option></select></label>
  <label class="vf-chk"><input data-id="sameSystem" type="checkbox" checked><span>Stay in my starting system</span></label>
  <label class="vf-chk"><input data-id="safe" type="checkbox" checked><span>Safe mode: skip lawless stops and prices over 48 h old</span></label>
  <button class="vf-btn vf-pri" type="submit" style="min-height:52px;border-radius:12px;font-size:15px">Find best routes</button>
 </form>
 <div class="vf-routes">
  <div class="vf-rhead"><h3>Best routes</h3><span class="vf-note" style="font-size:13px">Ranked by profit per hour, marked down for stale prices</span></div>
  <div data-id="routes" style="display:flex;flex-direction:column;gap:12px"></div>
  <p class="vf-note">Travel and loading times are estimates. Stock and demand at a terminal can change before you arrive. Prices are reported by players to UEX (uexcorp.space); Voyager is not affiliated with Cloud Imperium Games.</p>
 </div>
</div>

<div data-pane="run" hidden style="display:flex;flex-direction:column;gap:12px;max-width:860px">
 <div class="vf-card" data-id="runEmpty" style="color:var(--vf-body)">No run in progress. Pick a route in the route planner and press Start run.</div>
 <div class="vf-card" data-id="runBox" hidden style="display:flex;flex-direction:column;gap:4px">
  <div class="vf-rhead" style="margin-bottom:10px"><h3 data-id="runTitle"></h3><span data-id="runPlan" style="color:var(--vf-body);font-size:13px"></span></div>
  <div data-id="steps"></div>
  <div class="vf-runfoot">
   <span style="flex:1 1 200px">Actual profit so far: <b class="vf-num" data-id="runActual" style="color:var(--vf-amber);font-size:18px">0</b> aUEC</span>
   <button class="vf-btn" type="button" data-id="replan">Re-plan from here</button><button class="vf-btn" type="button" data-id="abandon">Abandon run</button><button class="vf-btn vf-pri" type="button" data-id="finish">Finish and log run</button>
  </div>
 </div>
 <p class="vf-note">Enter the price you actually paid or received per SCU if it differs from the plan. Leave it alone to use the planned price.</p>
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
 <label style="display:flex;flex-direction:column;gap:6px;max-width:360px"><span class="vf-lab">Find a commodity</span><input class="vf-fld" data-id="q" type="search" placeholder="e.g. Quartz"></label>
 <div class="vf-card vf-tw"><table><thead><tr><th>Commodity</th><th>Cheapest to buy</th><th class="vf-r">Buy</th><th>Best place to sell</th><th class="vf-r">Sell</th><th class="vf-r">Margin / SCU</th><th>Freshness</th></tr></thead><tbody data-id="priceRows"></tbody></table></div>
</div>`;
  const $=id=>root.querySelector('[data-id="'+id+'"]');
  const formValues=()=>({ship:$('ship').value,cap:Math.max(1,Number($('cap').value)||1),start:$('start').value,budget:Math.max(0,Number($('budget').value)||0),legs:$('legs').value,load:$('load').value,sameSystem:$('sameSystem').checked,safe:$('safe').checked});
  const chipFor=h=>{const f=fresh(h);return `<span class="vf-chip"><span class="vf-dot" style="background:${f[1]}"></span>${f[0]} · ${ageText(h)}</span>`;};

  function show(v){view=v;
    for(const p of root.querySelectorAll('[data-pane]'))p.hidden=p.dataset.pane!==v;
    for(const b of root.querySelectorAll('[data-view]'))b.setAttribute('aria-selected',String(b.dataset.view===v));
    if(v==='run')drawRun();if(v==='log')drawLog();if(v==='prices')drawPrices();}
  root.querySelector('.vf-views').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(b)show(b.dataset.view);});

  // ----- planner -----
  function plan(){if(!data)return;const f=formValues();routes=planRoutes(data,f);for(const r of routes)r.ship=f.ship;store.set('form',f);drawRoutes();}
  function drawRoutes(){
    if(!routes.length){$('routes').innerHTML='<div class="vf-card" style="color:var(--vf-body)">No profitable route fits these settings. Try a bigger budget, turning off safe mode, or allowing other systems.</div>';return;}
    $('routes').innerHTML=routes.map((r,i)=>`<article class="vf-card vf-route${i?'':' vf-best'}">
<div class="vf-rhead"><h4>${i?'':'<span style="color:var(--vf-accent)">Top pick · </span>'}${esc(r.legs.map(l=>l.c).join(' then '))}</h4><span><b class="vf-num" style="font-size:22px;color:var(--vf-amber)">${fmt(perHour(r))}</b> <span style="color:var(--vf-mute)">aUEC / h</span></span></div>
<div class="vf-stats"><span>Profit <b>${fmt(r.profit)}</b></span><span>Time <b>${Math.round(r.mins)} min</b></span><span>Capital <b>${fmt(r.cost)}</b></span>${chipFor(r.age)}${r.risk?'<span class="vf-chip" style="border-color:#5A2231;color:var(--vf-red)">Lawless stop</span>':''}</div>
${r.legs.map(l=>`<div class="vf-leg vf-first"><span class="vf-tag">BUY</span><span><b style="font-weight:600">${fmt(l.q)} SCU ${esc(l.c)}</b> at ${esc(l.from.name)} <span style="color:var(--vf-mute)">${esc(l.from.body)} · ${fmt(l.buy)}/SCU</span></span></div>
<div class="vf-leg"><span class="vf-tag vf-sell">SELL</span><span>at <b style="font-weight:600">${esc(l.to.name)}</b> <span style="color:var(--vf-mute)">${esc(l.to.body)} · ${fmt(l.sell)}/SCU</span></span></div>`).join('')}
<div><button class="vf-btn${i?'':' vf-pri'}" type="button" data-start="${i}">Start run</button></div></article>`).join('');
  }
  $('routes').addEventListener('click',e=>{const b=e.target.closest('[data-start]');if(!b)return;const r=routes[Number(b.dataset.start)];if(!r)return;
    run={ship:r.ship,planned:r.profit,started:Date.now(),steps:r.legs.flatMap(l=>[{k:'buy',c:l.c,q:l.q,p:l.buy,at:l.from.name,tid:l.from.id,done:false,actual:''},{k:'sell',c:l.c,q:l.q,p:l.sell,at:l.to.name,tid:l.to.id,done:false,actual:''}])};
    store.set('run',run);show('run');});
  $('form').addEventListener('submit',e=>{e.preventDefault();plan();});
  $('ship').addEventListener('change',()=>{const s=SHIPS.find(x=>x[0]===$('ship').value);if(s)$('cap').value=s[1];});

  // ----- run mode -----
  function drawRun(){
    $('runEmpty').hidden=!!run;$('runBox').hidden=!run;if(!run)return;
    $('runTitle').textContent=run.ship+' run';$('runPlan').textContent='Planned profit '+fmt(run.planned)+' aUEC';
    $('steps').innerHTML=run.steps.map((s,i)=>`<div class="vf-step${s.done?' vf-done':''}"><input type="checkbox" id="${storageKey}-s${i}" data-i="${i}" ${s.done?'checked':''}>
<label class="vf-what" for="${storageKey}-s${i}"><span class="vf-tag${s.k==='sell'?' vf-sell':''}">${s.k.toUpperCase()}</span> <b style="font-weight:600">${fmt(s.q)} SCU ${esc(s.c)}</b> at ${esc(s.at)} <span style="color:var(--vf-mute)">· plan ${fmt(s.p)}/SCU</span></label>
<label class="vf-act">Actual /SCU <input class="vf-fld" type="number" min="0" inputmode="numeric" data-p="${i}" value="${esc(s.actual)}" placeholder="${esc(s.p)}"></label></div>`).join('');
    $('runActual').textContent=fmt(runActual(run));
  }
  $('steps').addEventListener('change',e=>{const t=e.target;if(!run)return;
    if(t.dataset.i){run.steps[Number(t.dataset.i)].done=t.checked;store.set('run',run);drawRun();}
    else if(t.dataset.p){run.steps[Number(t.dataset.p)].actual=t.value;store.set('run',run);$('runActual').textContent=fmt(runActual(run));}});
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
    try{navigator.clipboard.writeText(csv).then(()=>say('Copied '+log.length+' runs to the clipboard.'),()=>say('Copying was blocked by the browser.'));}catch{say('Copying was blocked by the browser.');}});

  // ----- prices -----
  function drawPrices(){
    if(!data)return;const q=$('q').value.trim().toLowerCase(),rows=priceTable(data).filter(o=>o.c.toLowerCase().includes(q));
    $('priceRows').innerHTML=rows.map(o=>`<tr><td style="font-weight:600">${esc(o.c)}</td><td>${o.b?esc(term[o.b.t]?.name):'—'}</td><td class="vf-r">${o.b?fmt(o.b.buy):'—'}</td><td>${o.s?esc(term[o.s.t]?.name):'—'}</td><td class="vf-r">${o.s?fmt(o.s.sell):'—'}</td><td class="vf-r" style="font-weight:600;color:${o.margin>0?'var(--vf-amber)':'var(--vf-mute)'}">${o.margin===null?'—':fmt(o.margin)}</td><td>${chipFor(o.age)}</td></tr>`).join('')||'<tr><td colspan="7" style="color:var(--vf-body)">No commodity matches.</td></tr>';
  }
  $('q').addEventListener('input',drawPrices);

  // ----- data -----
  function useData(d){
    data=d;term=Object.fromEntries(d.terminals.map(t=>[t.id,t]));
    const used=new Set(d.prices.map(p=>p.t)),list=d.terminals.filter(t=>used.has(t.id)).sort((a,b)=>((a.system!=='Stanton')-(b.system!=='Stanton'))||(a.system+a.body+a.name).localeCompare(b.system+b.body+b.name));
    $('start').innerHTML=list.map(t=>`<option value="${esc(t.id)}">${esc(t.name)} · ${esc(t.body)}${t.system!=='Stanton'?' ('+esc(t.system)+')':''}</option>`).join('');
    const home=list.find(t=>!t.risk);if(home)$('start').value=home.id;
    const h=(Date.now()-Date.parse(d.updated_at))/36e5,late=h>36;
    $('chip').innerHTML=`<span class="vf-dot" style="background:${late?'var(--vf-amber)':'var(--vf-green)'}"></span>UEX prices · refreshed ${h<1?'under an hour ago':h<48?Math.round(h)+' h ago':Math.round(h/24)+' days ago'}${late?' · refresh overdue':''}`;
    const f=store.get('form',null);
    if(f&&typeof f==='object'){if(SHIPS.some(s=>s[0]===f.ship))$('ship').value=f.ship;if(f.cap>0)$('cap').value=f.cap;if(term[f.start]&&used.has(Number(f.start)))$('start').value=f.start;if(f.budget>=0)$('budget').value=f.budget;if(['1','2'].includes(String(f.legs)))$('legs').value=f.legs;if(['auto','tractor','hand'].includes(f.load))$('load').value=f.load;$('sameSystem').checked=f.sameSystem!==false;$('safe').checked=f.safe!==false;}
    plan();show(view);
  }
  function problem(text){$('chip').innerHTML='<span class="vf-dot" style="background:var(--vf-red)"></span>No prices';const p=$('problem');p.textContent=text;p.hidden=false;$('routes').innerHTML='';}
  let loading=false;
  async function load(){
    if(loading||data)return;loading=true;
    try{const r=await fetch(dataUrl,{cache:'no-cache'});if(r.status===404){problem('Prices have not been loaded yet. The website fetches them from UEX every six hours; try again later.');return;}
      if(!r.ok)throw new Error('HTTP '+r.status);const d=await r.json();
      if(!Array.isArray(d?.prices)||!Array.isArray(d?.terminals)||!d.prices.length)throw new Error('Unexpected price file');useData(d);}
    catch{problem('Prices could not be loaded. Check your connection and open this page again.');}
    finally{loading=false;}
  }
  show(run?'run':'planner');
  // Prices are fetched the first time the planner is actually on screen, not on every visit to the site.
  if('IntersectionObserver' in window){const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){io.disconnect();load();}});io.observe(root);}else load();
  return {reload:()=>{data=null;return load();}};
}
globalThis.VoyagerFreight={mount,engine};
})();
