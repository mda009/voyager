// Voyager Operations: the org operations board. Members post a hauling run planned in Voyager Freight, others join a crew
// slot, and the crew ticks off the shared load plan and the steps together. The board lives on the website (the Worker's
// /api/ops, see site/ops.mjs); this file draws it. It uses Voyager Freight's styles (voyager-freight.css, the .vf classes)
// plus the few in voyager-ops.css.
// Classic script (no modules): exposes globalThis.VoyagerOps = {mount, engine}.
(()=>{
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Math.round(n).toLocaleString('en-US');
const same=(a,b)=>String(a||'').toLowerCase()===String(b||'').toLowerCase();
// ---------- engine (no DOM) ----------
const BOX_SIZES=[32,24,16,8,4,2,1];
function containers(q,box=16){const out=[];let left=Math.max(0,Math.floor(Number(q)||0));for(const size of BOX_SIZES){if(size>box)continue;const n=Math.floor(left/size);if(n){out.push([size,n]);left-=n*size;}}return out;}
// One entry per container of a trade, in loading order (largest first): [32,32,…,8].
const boxList=(q,box)=>containers(q,box).flatMap(([size,n])=>Array(n).fill(size));
const crewOf=run=>run.slots.filter(s=>s.name).map(s=>s.name);
// Even split of the planned (or, once finished, the actual) profit between the crew on the run.
const share=run=>{const n=crewOf(run).length;return n?Math.round((run.state==='done'&&run.actual!==null?run.actual:run.planned)/n):0;};
const status=(run,now)=>run.state==='done'?['Finished','done']:run.start<=now?[run.kind==='activity'?'Under way':'Flying now','live']:run.start-now<=3600000?['Forming up','soon']:['Planned','later'];
function when(run,now){
  if(run.state==='done')return 'Finished '+Math.max(1,Math.round((now-run.doneAt)/60000))+' min ago';
  const m=Math.round(Math.abs(run.start-now)/60000),t=m<60?m+' min':m<1440?(Math.round(m/6)/10)+' h':Math.round(m/1440)+' days';
  return run.start<=now?(m<1?'Starting now':'Started '+t+' ago'):'Starts in '+t;
}
const routeText=run=>{const stops=[];for(const l of run.legs)for(const t of [l.from,l.to])if(stops[stops.length-1]!==t.name)stops.push(t.name);return stops.join(' → ');};
const placedScu=(run,leg)=>{const list=boxList(run.legs[leg].q,run.box);return Object.keys(run.placed[leg]||{}).reduce((a,k)=>a+(list[Number(k)]||0),0);};
// What the page sends to post a run planned in Freight. route = a Freight route ({legs:[{c,q,from:{id},to:{id}}], mins}).
const draftFrom=(route,form)=>({ship:String(form.ship||''),cap:Number(form.cap)||0,box:Number(form.box)||16,mins:Math.round(route.mins||0),legs:route.legs.map(l=>({c:l.c,q:l.q,from:l.from.id,to:l.to.id})),
  show:{title:route.legs.map(l=>l.c).join(' then '),route:routeText(route),planned:route.profit}});
// ---------- the org goal, activities and pay ----------
// Recipes to start a goal from. They are what public Wikelo trade lists showed on 10 December 2026 and change with patches:
// an admin checks them against the game and edits them before saving.
const TEMPLATES={
  'RAFT':[['Wikelo Favor',8],['Irradiated Valakkar Fang (Adult)',10],['Irradiated Valakkar Fang (Juvenile)',20],['Irradiated Kopion Horn',5],['Irradiated Valakkar Pearl (Grade AAA)',1]],
  'Starlancer MAX':[['Wikelo Favor',30],['Ace Interceptor Helmet',10],['Carinite (Pure)',3],['Irradiated Valakkar Pearl (Grade AAA)',3]],
  'Scorpius':[['Wikelo Favor',15],['Tevarin War Service Marker (Pristine)',1],['DCHS-05 Comp-Board',4]],
  'Fortune':[['Wikelo Favor',3],['Carinite (Pure)',1]],
  'Polaris':[['Wikelo Favor',50],['Polaris Bit',15],['DCHS-05 Comp-Board',10],['Carinite',20],['Irradiated Valakkar Fang (Apex)',20],['MG Scrip',20],['Ace Interceptor Helmet',15],['Irradiated Valakkar Pearl (Grade AAA)',15]]};
const titleOf=(run,acts)=>run.kind==='activity'?(acts?.[run.type]?.name||'Activity'):run.legs.map(l=>l.c).join(' then ');
// The goal's recipe against what members hold: [{item, need, have, short, holders:[{name,n}]}] and the share complete.
function goalRows(org,goal=org?.goals?.[0]){
  const rows=(goal?.recipe||[]).map(([item,need])=>{const holders=(org.stock?.[item]||[]).slice().sort((a,b)=>b.n-a.n),have=holders.reduce((a,h)=>a+h.n,0);return {item,need,have,short:Math.max(0,need-have),holders};});
  const need=rows.reduce((a,r)=>a+r.need,0),got=rows.reduce((a,r)=>a+Math.min(r.need,r.have),0);return {rows,pct:need?Math.round(got/need*100):0};
}
// Which listed activities bring back something the goal is still short of: [{type, name, items:[{item, short}]}].
function gapActivities(org,acts,goal=org?.goals?.[0]){
  const short=new Map(goalRows(org,goal).rows.filter(r=>r.short>0).map(r=>[r.item,r.short]));
  return Object.entries(acts||{}).map(([type,a])=>({type,name:a.name,items:a.yields.filter(y=>short.has(y)).map(item=>({item,short:short.get(item)}))})).filter(x=>x.items.length);
}
const RULES={even:'Even split',role:'By role',both:'Role and time on the operation'};
const engine={containers,boxList,crewOf,share,status,when,routeText,placedScu,draftFrom,TEMPLATES,titleOf,goalRows,gapActivities,RULES};

// ---------- page ----------
// options: apiUrl; who() -> {name, device} or null when the visitor has not chosen their card; onNeedCard() opens the card
// finder; onPlan() opens the Freight planner; draft (see draftFrom) shows the "post this run" card straight away.
// adminEntry: show the box where the org admin types the admin key. Off unless the page asks for it, so ordinary visitors
// are never shown a field that asks for a secret.
function mount(root,{apiUrl='api/ops',shipsUrl='',who=()=>null,onNeedCard=null,onPlan=null,draft=null,pollMs=20000,adminEntry=false}={}){
  root.classList.add('vf','vo');
  root.innerHTML=`<p class="vf-warn" data-id="problem" role="alert" hidden></p><p class="vf-note" data-id="msg" role="status" style="font-size:13px;min-height:18px"></p><div data-id="body" style="display:flex;flex-direction:column;gap:16px"></div>`;
  const $=id=>root.querySelector('[data-id="'+id+'"]');
  let board=null,room=null,busy=false,last='',start=0,loaders=2,escorts=0,meInfo=null,goalEdit=null,payEdit=null,lootEdit=null,shipNames=null,aType='apex',aStart=60,view='board',signStep='',signEmail='',invEdit=null,evForm=false,conForm=false;
  const keyStore={get(){try{return localStorage.getItem('voyager-ops-key')||'';}catch{return '';}},set(v){try{if(v)localStorage.setItem('voyager-ops-key',v);else localStorage.removeItem('voyager-ops-key');}catch{}}};
  const admin=()=>!!meInfo?.admin,acts=()=>board?.activities||{};
  const say=t=>{$('msg').textContent=t||'';};
  const me=()=>{try{return who();}catch{return null;}};
  const mine=(run,m=me())=>!!m&&run.slots.some(s=>same(s.name,m.name));
  const owner=(run,m=me())=>!!m&&same(run.by,m.name)&&same(run.slots[0]?.name,m.name);

  function slotsHtml(run,m){
    return `<div class="vo-slots">${run.slots.map((s,k)=>s.name?`<div class="vo-slot"><span class="vf-lab">${esc(s.role)}</span><b${m&&same(s.name,m.name)?' style="color:var(--vf-amber)"':''}>${m&&same(s.name,m.name)?'You':esc(s.name)}</b></div>`
      :run.state==='open'&&!mine(run,m)?`<button class="vo-slot vo-open" type="button" data-act="join" data-id-run="${esc(run.id)}" data-slot="${k}"><span class="vf-lab">${esc(s.role)}</span><b>Join this slot</b></button>`
      :`<div class="vo-slot vo-open"><span class="vf-lab">${esc(s.role)}</span><b>Open slot</b></div>`).join('')}</div>`;
  }
  function runCard(run,now,m){
    const [label,kind]=status(run,now),n=crewOf(run).length,open=run.slots.length-n;
    return `<article class="vf-card vo-run"><div class="vf-rhead"><div style="display:flex;flex-direction:column;gap:8px;min-width:0"><span class="vf-tag${kind==='live'?' vf-sell':''}" style="align-self:flex-start">${label}</span><h4>${esc(titleOf(run,acts()))}</h4><span style="color:var(--vf-body)">${run.kind==='activity'?'Brings back: '+esc((acts()[run.type]?.yields||[]).join(', ')):esc(routeText(run))}</span></div>
${run.kind==='activity'?'':`<span style="text-align:right"><b class="vf-num" style="font-size:24px;color:var(--vf-amber)">${fmt(run.state==='done'&&run.actual!==null?run.actual:run.planned)}</b><br><span class="vf-note">aUEC ${run.state==='done'?'earned':'planned'} · about ${run.mins} min</span></span>`}</div>
<div style="display:flex;flex-wrap:wrap;gap:8px">${run.kind==='activity'?`<span class="vf-chip">${run.slots.length} crew wanted</span>`:`<span class="vf-chip">${esc(run.ship)} · ${fmt(run.cap)} SCU</span>`}<span class="vf-chip">${esc(when(run,now))}</span>${run.kind==='activity'?'':`<span class="vf-chip">Even split · ${n?fmt(share(run))+' each':'no crew yet'}</span>`}${open&&run.state==='open'?`<span class="vf-chip" style="border-color:var(--vf-amber);color:var(--vf-amber)">${open} slot${open===1?'':'s'} open</span>`:''}</div>
${slotsHtml(run,m)}
<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><button class="vf-btn${mine(run,m)?' vf-pri':''}" type="button" data-act="room" data-id-run="${esc(run.id)}">Open run room</button>${mine(run,m)&&!owner(run,m)&&run.state==='open'?`<button class="vf-btn" type="button" data-act="leave" data-id-run="${esc(run.id)}">Leave run</button>`:''}${admin()&&!owner(run,m)&&run.state==='open'?`<button class="vf-btn" type="button" data-act="cancel" data-id-run="${esc(run.id)}">Remove</button>`:''}<span class="vf-note">Posted by ${esc(run.by)}</span></div></article>`;
  }
  function draftCard(m){
    const d=draft.show||{};
    return `<section class="vf-card vo-draft" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><div><span class="vf-lab" style="color:var(--vf-amber)">Post this run to the org</span><h4>${esc(d.title||'Your route')}</h4><span style="color:var(--vf-body)">${esc(d.route||'')}</span></div><span><b class="vf-num" style="font-size:22px;color:var(--vf-amber)">${fmt(d.planned||0)}</b> <span class="vf-note">aUEC planned</span></span></div>
<div class="vf-tools" style="border:0;padding:0;background:none"><label><span class="vf-lab">Start</span><select class="vf-fld" data-id="dStart">${[[0,'Now'],[15,'In 15 minutes'],[30,'In 30 minutes'],[60,'In 1 hour'],[120,'In 2 hours'],[180,'In 3 hours'],[360,'In 6 hours'],[1440,'This time tomorrow']].map(([v,t])=>`<option value="${v}"${v===start?' selected':''}>${t}</option>`).join('')}</select></label>
<label><span class="vf-lab">Loaders wanted</span><select class="vf-fld" data-id="dLoaders">${[0,1,2,3,4].map(v=>`<option${v===loaders?' selected':''}>${v}</option>`).join('')}</select></label>
<label><span class="vf-lab">Escorts wanted</span><select class="vf-fld" data-id="dEscorts">${[0,1,2,3].map(v=>`<option${v===escorts?' selected':''}>${v}</option>`).join('')}</select></label></div>
<p class="vf-note" style="font-size:13px">${esc(draft.ship)} · ${fmt(draft.cap)} SCU. You take the pilot slot${m?' as '+esc(m.name):''}. The board shows your card name, the route and the crew to everyone who opens this page.</p>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="post">Post run</button><button class="vf-btn" type="button" data-act="discard">Discard</button></div></section>`;
  }
  const numFld=(attrs,value,ph='')=>`<input class="vf-fld" type="number" inputmode="numeric" min="0" ${attrs} value="${esc(value)}" placeholder="${esc(ph)}">`;
  function goalsHtml(m){
    const org=board.org||{},goals=org.goals||[];
    return (goalEdit&&!goals.some(g=>g.id===goalEdit.id)?goalCard(m,null):'')+goals.map(g=>goalCard(m,g)).join('')+(admin()&&!goalEdit?`<div class="vf-card" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between"><span style="color:var(--vf-body)">${goals.length?'The org can work towards several goals at once.':'No org goal is set. Set one and the board shows what the org holds against it and which operations fill the gaps.'}</span><button class="vf-btn" type="button" data-act="goal-edit" data-goal="">${goals.length?'Add another goal':'Set a goal'}</button></div>`:'');
  }
  function goalCard(m,goal){
    const org=board.org||{};
    if(goalEdit&&(goal?goalEdit.id===goal.id:true)){const rows=[...goalEdit.recipe,...Array.from({length:Math.max(2,10-goalEdit.recipe.length)},()=>['',''])];
      return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Set the org goal</h4><span class="vf-note" style="font-size:13px">Recipes change with patches. Check each line against the game before you save.</span></div>
<div class="vf-tools" style="border:0;padding:0;background:none"><label><span class="vf-lab">Start from</span><select class="vf-fld" data-id="gTpl"><option value="">An empty list</option>${Object.keys(TEMPLATES).map(k=>`<option${k===goalEdit.tpl?' selected':''}>${esc(k)}</option>`).join('')}</select></label>
<label><span class="vf-lab">Goal name</span><input class="vf-fld" data-id="gName" maxlength="48" value="${esc(goalEdit.name)}" placeholder="e.g. Polaris"></label></div>
<div class="vo-recipe">${rows.map((r,i)=>`<input class="vf-fld" data-gi="${i}" maxlength="60" value="${esc(r[0])}" placeholder="Item name" aria-label="Item ${i+1}">${numFld(`data-gn="${i}" max="9999" aria-label="How many of item ${i+1}"`,r[1],'Qty')}`).join('')}</div>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="goal-save">Save goal</button><button class="vf-btn" type="button" data-act="goal-cancel">Cancel</button></div></section>`;}
    if(!goal)return '';
    const g=goalRows(org,goal),gaps=gapActivities(org,acts(),goal);
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><div><span class="vf-lab" style="color:var(--vf-amber)">Org goal</span><h3>${esc(goal.name)}</h3></div><span><b class="vf-num" style="font-size:26px;color:var(--vf-amber)">${g.pct}%</b> <span class="vf-note">of the recipe held</span></span></div>
<div class="vf-bar" style="max-width:none;height:12px"><i style="width:${g.pct}%;background:var(--vf-amber)"></i></div>
${g.rows.map(r=>{const mineN=m?(r.holders.find(h=>same(h.name,m.name))?.n||0):0,done=r.have>=r.need;
      return `<div class="vo-goalrow"><div style="min-width:0"><b style="font-weight:600">${esc(r.item)}</b><br><span class="vf-note">${r.holders.length?r.holders.slice(0,4).map(h=>esc(h.name)+' '+h.n).join(' · ')+(r.holders.length>4?' and '+(r.holders.length-4)+' more':''):'Nobody holds any yet'}</span></div>
<div class="vf-bar" style="max-width:none"><i style="width:${Math.min(100,r.have/r.need*100)}%;background:${done?'var(--vf-green)':'var(--vf-amber)'}"></i></div><b class="vf-num" style="color:${done?'var(--vf-green)':'var(--vf-text)'};white-space:nowrap">${fmt(Math.min(r.have,r.need))} / ${fmt(r.need)}</b>
${m?`<label class="vo-hold"><span class="vf-note">I hold</span>${numFld(`data-hold="${esc(r.item)}" max="9999" aria-label="How many ${esc(r.item)} I hold"`,mineN||'','0')}</label>`:''}</div>`;}).join('')}
${gaps.length?`<div style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Operations that fill the gaps</span>${gaps.map(x=>`<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between"><span style="color:var(--vf-body)"><b style="color:var(--vf-text);font-weight:600">${esc(x.name)}</b> · short of ${x.items.map(i=>fmt(i.short)+' '+esc(i.item)).join(', ')}</span><button class="vf-btn" type="button" data-act="activity-pick" data-type="${esc(x.type)}" style="min-height:36px">Plan one</button></div>`).join('')}</div>`:g.pct>=100?'<p style="color:var(--vf-green)">The org holds the whole recipe. Bring it together and make the trade.</p>':''}
<p class="vf-note">Set by ${esc(goal.by)}. Counts are what members say they hold; Voyager cannot see inventories. ${m?'Type how many you hold and it saves when you leave the box.':'Find your card to log what you hold.'}</p>
${admin()?`<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn" type="button" data-act="goal-edit" data-goal="${esc(goal.id)}">Change goal</button><button class="vf-btn" type="button" data-act="goal-clear" data-goal="${esc(goal.id)}">Clear goal</button></div>`:''}</section>`;
  }
  function activityCard(){
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Plan an operation</h4><span class="vf-note" style="font-size:13px">Hunts, contested zones, strike groups and other org activities. You take the lead slot.</span></div>
<div class="vf-tools" style="border:0;padding:0;background:none"><label><span class="vf-lab">Operation</span><select class="vf-fld" data-id="aType">${Object.entries(acts()).map(([k,a])=>`<option value="${esc(k)}"${k===aType?' selected':''}>${esc(a.name)} · ${a.roles.length} crew</option>`).join('')}</select></label>
<label><span class="vf-lab">Start</span><select class="vf-fld" data-id="aStart">${[[0,'Now'],[30,'In 30 minutes'],[60,'In 1 hour'],[120,'In 2 hours'],[360,'In 6 hours'],[1440,'This time tomorrow'],[2880,'In 2 days'],[4320,'In 3 days']].map(([v,t])=>`<option value="${v}"${v===aStart?' selected':''}>${t}</option>`).join('')}</select></label>
<button class="vf-btn vf-pri" type="button" data-act="activity">Post operation</button></div></section>`;
  }
  const payState=l=>!l.sent?['Not sent yet','var(--vf-mute)']:l.state==='ok'?['Received','var(--vf-green)']:l.state==='flag'?['Flagged: not received','var(--vf-red)']:['Sent · waiting for the member','var(--vf-warn)'];
  function payCard(m){
    const list=meInfo?.pay||[];if(!list.length)return admin()?'<section class="vf-card"><h4>Pay</h4><p class="vf-note" style="font-size:13px">Finished operations appear here for you to work out pay.</p></section>':'';
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:14px"><div class="vf-rhead"><h4>Loot and pay</h4><span class="vf-note" style="font-size:13px">Voyager does not move credits. An admin sends aUEC in the game and marks it here.</span></div>${list.map(r=>{
      const date=new Date(r.doneAt).toLocaleDateString([], {weekday:'short',day:'numeric',month:'short'}),loot=Object.entries(r.loot||{}),items=[...new Set([...(board.lootItems||[]),...(board.org?.goals||[]).flatMap(g=>g.recipe.map(x=>x[0]))])].sort();
      const lootHtml=lootEdit===r.id?`<div class="vo-recipe">${[...loot,...Array.from({length:Math.max(2,6-loot.length)},()=>['',''])].map(([item,n],i)=>`${admin()?`<input class="vf-fld" data-li="${i}" maxlength="60" list="${esc(r.id)}-items" value="${esc(item)}" placeholder="Item" aria-label="Loot item ${i+1}">`:`<select class="vf-fld" data-li="${i}" aria-label="Loot item ${i+1}"><option value="">Choose an item</option>${items.map(x=>`<option${x===item?' selected':''}>${esc(x)}</option>`).join('')}</select>`}${numFld(`data-ln="${i}" max="999999" aria-label="How many of loot item ${i+1}"`,n,'Qty')}`).join('')}</div>${admin()?`<datalist id="${esc(r.id)}-items">${items.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`:''}<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="loot-save" data-rec="${esc(r.id)}" style="min-height:36px">Save loot</button><button class="vf-btn" type="button" data-act="loot-cancel" style="min-height:36px">Cancel</button></div>`
        :`<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center"><span class="vf-lab">Loot</span>${loot.length?loot.map(([item,n])=>`<span class="vf-chip">${fmt(n)} × ${esc(item)}</span>`).join(''):'<span class="vf-note" style="font-size:13px">Nothing logged yet.</span>'}<button class="vf-btn" type="button" data-act="loot-edit" data-rec="${esc(r.id)}" style="min-height:36px">${loot.length?'Change':'Log loot'}</button></div>`;
      const head=`<div class="vf-rhead"><b style="font-weight:600">${esc(r.title)}</b><span class="vf-note" style="font-size:13px">${esc(date)} · ${r.mins} min</span></div>${lootHtml}`;
      if(payEdit===r.id&&admin()){const sc=board.org?.scale||{},sh=r.sheet,roles=[...new Set(r.crew.map(c=>c.role))];
        return `<div class="vo-pay">${head}<div class="vf-tools" style="border:0;padding:0;background:none"><label><span class="vf-lab">Proceeds (aUEC)</span>${numFld('data-id="pProceeds"',sh?sh.proceeds:(r.suggested||''),'What the loot sold for')}</label>
<label><span class="vf-lab">Treasury cut</span><select class="vf-fld" data-id="pCut">${[0,5,10,15,20,25,30].map(v=>`<option value="${v}"${v===(sh?sh.cut:10)?' selected':''}>${v}%</option>`).join('')}</select></label>
<label><span class="vf-lab">Pay rule</span><select class="vf-fld" data-id="pRule">${Object.entries(RULES).map(([k,t])=>`<option value="${k}"${k===(sh?sh.rule:'both')?' selected':''}>${t}</option>`).join('')}</select></label></div>
<span class="vf-lab">Role weights (0.5 to 3)</span><div class="vo-recipe">${roles.map(role=>`<span style="align-self:center">${esc(role)}</span><input class="vf-fld" type="number" min="0.5" max="3" step="0.25" data-pw="${esc(role)}" value="${Number(sc[role])||1}" aria-label="Weight for ${esc(role)}">`).join('')}</div>
<span class="vf-lab">Costs to repay first (aUEC)</span><div class="vo-recipe">${r.crew.map(c=>`<span style="align-self:center">${esc(c.name)} <span class="vf-note">${esc(c.role)} · ${c.mins} min</span></span>${numFld(`data-pc="${esc(c.name)}" aria-label="Costs to repay ${esc(c.name)}"`,sh?.lines.find(l=>same(l.name,c.name))?.cost||'','0')}`).join('')}</div>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="pay-save" data-rec="${esc(r.id)}">Work out pay</button><button class="vf-btn" type="button" data-act="pay-cancel">Cancel</button></div></div>`;}
      if(!r.sheet)return `<div class="vo-pay">${head}<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between"><span class="vf-note" style="font-size:13px">${admin()?r.crew.length+' on the operation. Pay has not been worked out.':'Pay has not been worked out yet.'}</span>${admin()?`<button class="vf-btn" type="button" data-act="pay-edit" data-rec="${esc(r.id)}">Work out pay</button>`:''}</div></div>`;
      const top=Math.max(1,...r.sheet.lines.map(l=>l.amount));
      return `<div class="vo-pay">${head}${admin()?`<span class="vf-note" style="font-size:13px">${esc(RULES[r.sheet.rule])} · proceeds ${fmt(r.sheet.proceeds)} · costs repaid ${fmt(r.sheet.costs)} · treasury ${fmt(r.sheet.treasury)} · pool ${fmt(r.sheet.pool)}</span>`:''}
${r.sheet.lines.map(l=>{const [t,c]=payState(l),you=same(l.name,r.mine);return `<div class="vo-payline"><div style="min-width:0"><b style="font-weight:600${you?';color:var(--vf-amber)':''}">${you?'You':esc(l.name)}</b> <span class="vf-note">${esc(l.role)} × ${l.weight} · ${l.mins} min${l.cost?' · includes '+fmt(l.cost)+' costs':''}</span><div class="vf-bar" style="max-width:none;margin-top:6px"><i style="width:${l.amount/top*100}%;background:${l.sent?'var(--vf-green)':'var(--vf-amber)'}"></i></div></div>
<b class="vf-num" style="font-size:20px;color:var(--vf-amber);white-space:nowrap">${fmt(l.amount)}</b><span style="color:${c};font-size:13px">${t}</span>
<span style="display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end">${admin()?`<button class="vf-btn" type="button" data-act="pay-sent" data-rec="${esc(r.id)}" data-name="${esc(l.name)}" data-on="${l.sent?0:1}" aria-pressed="${l.sent}" style="min-height:36px">${l.sent?'Undo sent':'Mark as sent'}</button>`:''}${you&&l.sent&&l.state!=='ok'?`<button class="vf-btn vf-pri" type="button" data-act="pay-confirm" data-rec="${esc(r.id)}" data-state="ok" style="min-height:36px">I received it</button>`:''}${you&&l.sent&&l.state===''?`<button class="vf-btn" type="button" data-act="pay-confirm" data-rec="${esc(r.id)}" data-state="flag" style="min-height:36px">Not received</button>`:''}</span></div>`;}).join('')}
${admin()?`<button class="vf-btn" type="button" data-act="pay-edit" data-rec="${esc(r.id)}" style="align-self:flex-start;min-height:36px">Change the sums</button>`:''}</div>`;}).join('')}</section>`;
  }
  const hours=mins=>mins<90?mins+' min':(Math.round(mins/6)/10)+' h';
  function rosterCard(m){
    const rows=meInfo?.roster||[];if(!m||!rows.length)return '';
    return `<section class="vf-card vf-tw" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>${admin()?'Roster':'Your record'}</h4><span class="vf-note" style="font-size:13px">Finished operations by role, for ranks and specialisations. ${admin()?'Leadership sees everyone; a member sees only their own row.':''}</span></div>
<table><thead><tr><th>Member</th><th class="vf-r">Operations</th><th class="vf-r">Time</th><th>Roles</th><th>Counts towards</th></tr></thead><tbody>${rows.map(r=>`<tr><td style="font-weight:600">${esc(r.name)}</td><td class="vf-r">${r.ops}</td><td class="vf-r">${hours(r.mins)}</td><td style="white-space:normal">${Object.entries(r.roles).sort((a,b)=>b[1]-a[1]).map(([k,n])=>esc(k)+' × '+n).join(' · ')}</td><td style="white-space:normal">${Object.entries(r.spec).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<span class="vf-chip">${esc(k)} ${n}</span>`).join(' ')||'<span style="color:var(--vf-mute)">—</span>'}</td></tr>`).join('')}</tbody></table>
<p class="vf-note">Counted from operations finished on this board. Which specialisation a role counts towards is Voyager's own mapping; leadership decides who has earned one.</p></section>`;
  }
  function fleetCard(m){
    const fleet=Object.entries(board.org?.fleet||{}).sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0])),mine=meInfo?.myShips||[],total=fleet.reduce((a,f)=>a+f[1].length,0);
    if(!fleet.length&&!m)return '';
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Org fleet</h4><span class="vf-note" style="font-size:13px">${total} ship${total===1?'':'s'} listed by members</span></div>
${fleet.length?`<div class="vo-fleet">${fleet.map(([ship,owners])=>`<div class="vo-slot"><b>${esc(ship)}${owners.length>1?' × '+owners.length:''}</b><span class="vf-note">${owners.slice(0,5).map(esc).join(', ')}${owners.length>5?' and '+(owners.length-5)+' more':''}</span></div>`).join('')}</div>`:'<p class="vf-note" style="font-size:13px">No ships listed yet.</p>'}
${m?`<div class="vf-tools" style="border:0;padding:0;background:none"><label><span class="vf-lab">Add a ship you own</span><select class="vf-fld" data-id="fShip">${shipNames?shipNames.map(n=>`<option>${esc(n)}</option>`).join(''):'<option value="">Loading the ship list…</option>'}</select></label><button class="vf-btn" type="button" data-act="fleet-add">Add to my ships</button></div>
${mine.length?`<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center"><span class="vf-lab">My ships</span>${mine.map(s2=>`<button class="vf-btn" type="button" data-act="fleet-remove" data-ship="${esc(s2)}" style="min-height:36px" aria-label="Remove ${esc(s2)} from my ships">${esc(s2)} ✕</button>`).join('')}</div>`:''}`:''}</section>`;
  }
  function bankCard(){
    if(!admin())return '';const rows=meInfo?.bank||[],bal=rows[0]?.balance||0;
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Org bank</h4><span><b class="vf-num" style="font-size:24px;color:var(--vf-amber)">${fmt(bal)}</b> <span class="vf-note">aUEC by this log</span></span></div>
<p class="vf-note" style="font-size:13px">A record only: Voyager cannot see or move the org's credits. The treasury cut of each pay sheet is added here by itself. Leadership only.</p>
<div class="vf-tools" style="border:0;padding:0;background:none"><label><span class="vf-lab">Transaction</span><select class="vf-fld" data-id="bKind">${(board.bankKinds||[]).map(k=>`<option>${esc(k)}</option>`).join('')}</select></label><label><span class="vf-lab">Amount (aUEC)</span><input class="vf-fld" type="number" inputmode="numeric" data-id="bAmount" placeholder="0"></label><button class="vf-btn" type="button" data-act="bank-add">Record it</button></div>
${rows.length?`<div class="vf-tw"><table><thead><tr><th>When</th><th>What</th><th>By</th><th class="vf-r">Amount</th><th class="vf-r">Balance</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(new Date(x.at).toLocaleDateString([], {day:'numeric',month:'short'}))}</td><td style="white-space:normal">${esc(x.kind)}</td><td>${esc(x.by)}</td><td class="vf-r" style="color:${x.amount<0?'var(--vf-red)':'var(--vf-green)'}">${x.amount>0?'+':''}${fmt(x.amount)}</td><td class="vf-r">${fmt(x.balance)}</td></tr>`).join('')}</tbody></table></div>`:''}</section>`;
  }
  // ----- the org record: what the org has done and brought back, from the board and from the old Discord ledger -----
  const bars=(rows,colour='var(--vf-amber)')=>{const top=Math.max(1,...rows.map(r=>r[1]));return rows.map(([label,n,note])=>`<div class="vo-bar"><span>${esc(label)}${note?` <span class="vf-note">${esc(note)}</span>`:''}</span><div class="vf-bar" style="max-width:none"><i style="width:${Math.max(1.5,n/top*100)}%;background:${colour}"></i></div><b class="vf-num">${fmt(n)}</b></div>`).join('');};
  function recordHtml(m){
    const rec=meInfo?.record;
    if(!m)return `<div class="vf-card" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between"><span style="color:var(--vf-body)">Find your Voyager card to see the org record.</span>${onNeedCard?'<button class="vf-btn" type="button" data-act="card">Find my card</button>':''}</div>`;
    if(!rec)return '<div class="vf-card" style="color:var(--vf-body)">Loading the org record…</div>';
    const loot=Object.entries(rec.loot).sort((a,b)=>b[1]-a[1]),types=Object.entries(rec.byType).sort((a,b)=>b[1]-a[1]),months=rec.byMonth,mtop=Math.max(1,...months.map(x=>x[1])),since=rec.first?new Date(rec.first).toLocaleDateString([], {month:'long',year:'numeric'}):'';
    const monthName=k=>new Date(k+'-15T00:00:00Z').toLocaleDateString([], {month:'short'});
    return `<div class="vf-tiles"><div class="vf-tile"><span class="vf-lab">Operations logged</span><b class="vf-num">${fmt(rec.ops)}</b><span class="vf-note">${since?'since '+esc(since):'none yet'}</span></div>
<div class="vf-tile"><span class="vf-lab">Members who took part</span><b class="vf-num">${fmt(rec.people)}</b><span class="vf-note">named on at least one</span></div>
<div class="vf-tile"><span class="vf-lab">You were on</span><b class="vf-num" style="color:var(--vf-amber)">${fmt(rec.mine)}</b><span class="vf-note">counted under ${esc(m.name)}</span></div>
<div class="vf-tile"><span class="vf-lab">Kinds of loot</span><b class="vf-num">${loot.length}</b><span class="vf-note">${loot[0]?'most: '+esc(loot[0][0]):'nothing logged'}</span></div></div>
${rec.ops?`<div class="vf-plan"><section class="vf-card" style="flex:2 1 340px;min-width:0;display:flex;flex-direction:column;gap:10px"><h4>What the org has brought back</h4>${loot.length?bars(loot):'<p class="vf-note" style="font-size:13px">No loot has been logged.</p>'}<p class="vf-note">Added up from every logged operation. It is what was brought back, not what is held now.</p></section>
<div style="flex:1 1 280px;min-width:0;display:flex;flex-direction:column;gap:12px"><section class="vf-card" style="display:flex;flex-direction:column;gap:10px"><h4>Operations by month</h4><div class="vo-months" role="img" aria-label="${months.map(([k,n])=>monthName(k)+' '+n).join(', ')}">${months.slice(-12).map(([k,n])=>`<div><b class="vf-num">${n}</b><i style="height:${Math.max(4,n/mtop*90)}px"></i><span>${esc(monthName(k))}</span></div>`).join('')}</div></section>
<section class="vf-card" style="display:flex;flex-direction:column;gap:10px"><h4>By kind of operation</h4>${bars(types,'var(--vf-accent)')}</section></div></div>`:'<div class="vf-card" style="color:var(--vf-body)">Nothing has been logged yet. Operations finished on the board appear here, and the org admin can bring in the old Discord ledger.</div>'}
${rec.turnout?`<section class="vf-card" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>Turnout</h4><span class="vf-note" style="font-size:13px">Operations each member is named on. Leadership only.</span></div><div class="vo-turn">${bars(rec.turnout.slice(0,30).map(t=>[t.name,t.ops]),'var(--vf-accent)')}</div></section>`:''}
${rec.entries?`<section class="vf-card vf-tw" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>Every logged operation</h4><span class="vf-note" style="font-size:13px">Leadership only. Newest first.</span></div><table><thead><tr><th>Date</th><th>Operation</th><th>Who</th><th>Loot</th><th>Note</th><th></th></tr></thead><tbody>${rec.entries.map(e=>`<tr><td>${esc(new Date(e.at).toLocaleDateString([], {day:'numeric',month:'short',year:'2-digit'}))}</td><td style="font-weight:600;white-space:normal">${esc(e.title)}<br><span class="vf-note">${e.src==='board'?'board':'from '+esc(e.src)}</span></td><td style="white-space:normal;min-width:200px">${e.crew.length?e.crew.map(esc).join(', '):'<span style="color:var(--vf-mute)">not recorded</span>'}</td><td style="white-space:normal;min-width:150px">${Object.entries(e.loot).map(([k,n])=>fmt(n)+' × '+esc(k)).join('<br>')||'<span style="color:var(--vf-mute)">not recorded</span>'}</td><td style="white-space:normal;min-width:140px;color:var(--vf-body)">${esc(e.note)}</td><td>${meInfo.keyAdmin&&e.src!=='board'?`<button class="vf-btn" type="button" data-act="history-delete" data-entry="${esc(e.id)}" style="min-height:36px" aria-label="Remove this entry">Remove</button>`:''}</td></tr>`).join('')}</tbody></table></section>`:''}
${meInfo.keyAdmin?`<details class="vf-card vo-admin" data-keep="import"${kept.import?' open':''}><summary>Bring in older operations</summary><div style="display:flex;flex-direction:column;gap:10px;padding-top:10px"><p class="vf-note" style="font-size:13px">Paste a ledger file here: a list of entries, each with a date, a kind of operation, who was on it and what it brought back. Entries already in the record are skipped, so the same file can be pasted twice safely.</p>
<textarea class="vf-fld" data-id="importText" rows="6" style="height:auto;padding:10px;font-family:ui-monospace,Consolas,monospace;font-size:12px" placeholder='[{"date":"2026-05-24","type":"apex","crew":["Name"],"loot":{"Item":6}}]' aria-label="Ledger entries to bring in"></textarea>
<button class="vf-btn vf-pri" type="button" data-act="history-import" style="align-self:flex-start">Bring them in</button></div></details>`:''}`;
  }
  // ----- the org calendar: operations scheduled ahead, with roles to take -----
  const whenText=at=>new Date(at).toLocaleString([], {weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
  function calendarCard(m){
    const evs=board.events||[],lead=!!meInfo?.admin,acts=board.activities||{};
    const form=!lead?'':evForm?`<div class="vf-card" style="box-shadow:none;display:flex;flex-direction:column;gap:10px"><b style="font-weight:600">Schedule an operation</b><div class="vf-tools" style="border:0;padding:0;background:none">
<label><span class="vf-lab">Kind</span><select class="vf-fld" data-id="evType"><option value="">Something else</option>${Object.entries(acts).map(([k,a])=>`<option value="${esc(k)}">${esc(a.name)}</option>`).join('')}</select></label>
<label style="flex:1 1 200px"><span class="vf-lab">Name (optional for a listed kind)</span><input class="vf-fld" data-id="evTitle" maxlength="60" placeholder="Saturday worm night"></label>
<label><span class="vf-lab">Starts (your time)</span><input class="vf-fld" data-id="evAt" type="datetime-local"></label></div>
<label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Roles, separated by commas (leave empty for eight crew places)</span><input class="vf-fld" data-id="evRoles" maxlength="400" placeholder="Lead, Gunship pilot, Gunner, Gunner, Medic"></label>
<label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Note for the crew</span><input class="vf-fld" data-id="evNote" maxlength="300" placeholder="Where to meet, what to bring"></label>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="event-add">Put it on the calendar</button><button class="vf-btn" type="button" data-act="event-form">Cancel</button></div></div>`
      :'<button class="vf-btn" type="button" data-act="event-form" style="align-self:flex-start">Schedule an operation</button>';
    const one=e=>{const open=e.slots.filter(sl=>!sl.name).length,mine=m?e.slots.findIndex(sl=>sl.name===m.name):-1;
      return `<div class="vo-ev"><div class="vf-rhead"><div><span class="vf-lab" style="color:var(--vf-amber)">${esc(whenText(e.at))}</span><h4 style="margin-top:2px">${esc(e.title)}</h4></div><span class="vf-note" style="font-size:13px">${e.slots.length-open} of ${e.slots.length} signed up${e.at<Date.now()?' · started':''}</span></div>
${e.note?`<p class="vf-note" style="font-size:13px">${esc(e.note)}</p>`:''}<div class="vo-slots">${e.slots.map((sl,k)=>`<div class="vo-slot${sl.name?'':' open'}"><span>${esc(sl.role)}</span>${sl.name?`<b>${esc(sl.name)}</b>`:m?`<button class="vf-btn" type="button" data-act="event-join" data-ev="${esc(e.id)}" data-slot="${k}" style="min-height:36px" aria-label="Take the role ${esc(sl.role)} on ${esc(e.title)}">Take it</button>`:'<span class="vf-note">open</span>'}</div>`).join('')}</div>
<div style="display:flex;flex-wrap:wrap;gap:8px">${mine>=0?`<button class="vf-btn" type="button" data-act="event-leave" data-ev="${esc(e.id)}">Give up my role</button>`:''}${lead?`<button class="vf-btn" type="button" data-act="event-cancel" data-ev="${esc(e.id)}">Cancel this operation</button>`:''}</div></div>`;};
    if(!evs.length&&!lead)return '';
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Calendar</h4><span class="vf-note" style="font-size:13px">${evs.length?evs.length+' operation'+(evs.length===1?'':'s')+' coming up · times are yours':'Nothing scheduled'}</span></div>${evs.map(one).join('')}${form}</section>`;
  }
  // ----- the contract board: paid jobs between members -----
  const CON_STATE={open:['Open','var(--vf-green,#7fe3b0)'],taken:['Taken','var(--vf-warn)'],done:['Done, awaiting pay','var(--vf-warn)'],sent:['Paid, awaiting confirmation','var(--vf-warn)'],paid:['Paid and confirmed','var(--vf-green,#7fe3b0)'],cancelled:['Cancelled','var(--vf-mute)']};
  function contractsCard(m){
    if(!m)return '';const list=meInfo?.contracts;if(!list)return '';const kinds=board.contractKinds||['Other'],lead=!!meInfo.admin,open=list.filter(c=>c.state==='open'),offer=open.reduce((a,c)=>a+c.pay,0);
    const acts=c=>{const b=(act,label,pri)=>`<button class="vf-btn${pri?' vf-pri':''}" type="button" data-act="${act}" data-con="${esc(c.id)}" style="min-height:36px">${label}</button>`,out=[];
      if(c.state==='open'&&!c.mine)out.push(b('con-take','Take it',true));if(c.state==='taken'&&c.mine==='taker')out.push(b('con-done','Mark it done',true),b('con-drop','Hand it back'));
      if(c.state==='done'&&c.mine==='poster')out.push(b('con-sent','I have sent the pay',true));if(c.state==='sent'&&c.mine==='taker')out.push(b('con-confirm','The pay arrived',true));
      if(['open','taken'].includes(c.state)&&(c.mine==='poster'||lead))out.push(b('con-cancel','Cancel'));return out.join('');};
    const one=c=>`<div class="vo-con"><div class="vf-rhead"><span class="vf-lab">${esc(c.kind)}</span><span class="vo-st" style="color:${CON_STATE[c.state][1]};border-color:${CON_STATE[c.state][1]}">${CON_STATE[c.state][0]}</span></div><b class="vo-con-t">${esc(c.title)}</b>
<span class="vf-note" style="font-size:13px">Posted by ${esc(c.by)}${c.mine==='poster'?' (you)':''}${c.when?' · '+esc(c.when):''}${c.taker?' · doing it: '+esc(c.taker)+(c.mine==='taker'?' (you)':''):''}</span>
<div class="vf-rhead"><b class="vf-num" style="color:var(--vf-amber);font-size:22px">${fmt(c.pay)} aUEC</b><div style="display:flex;flex-wrap:wrap;gap:8px">${acts(c)}</div></div></div>`;
    const form=conForm?`<div class="vf-card" style="box-shadow:none;display:flex;flex-direction:column;gap:10px"><b style="font-weight:600">Post a contract</b><div class="vf-tools" style="border:0;padding:0;background:none">
<label><span class="vf-lab">Kind</span><select class="vf-fld" data-id="conKind">${kinds.map(k=>`<option>${esc(k)}</option>`).join('')}</select></label>
<label style="flex:2 1 240px"><span class="vf-lab">What you need</span><input class="vf-fld" data-id="conTitle" maxlength="80" placeholder="Escort a Hull C from Area18 to Checkmate"></label>
<label><span class="vf-lab">Pays (aUEC)</span><input class="vf-fld" data-id="conPay" type="number" min="1" inputmode="numeric" placeholder="150000"></label>
<label><span class="vf-lab">When</span><input class="vf-fld" data-id="conWhen" maxlength="40" placeholder="Tonight, 9 pm"></label></div>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="con-post">Post to the org</button><button class="vf-btn" type="button" data-act="con-form">Cancel</button></div></div>`
      :'<button class="vf-btn" type="button" data-act="con-form" style="align-self:flex-start">Post a contract</button>';
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Contracts</h4><span class="vf-note" style="font-size:13px">${open.length?open.length+' open · '+fmt(offer)+' aUEC on offer':'No open contracts'}</span></div>
${list.length?`<div class="vo-cons">${list.map(one).join('')}</div>`:'<p class="vf-note" style="font-size:13px">Members post paid jobs for each other here: escorts, hauling, refuelling, crafting.</p>'}${form}
<p class="vf-note">The poster sends the aUEC in game and marks it sent; the member who did the job confirms it arrived. Voyager keeps the record; it cannot move credits.</p></section>`;
  }
  // ----- parts requests against the component inventory -----
  const PART_STATE={new:['Waiting on leadership','var(--vf-warn)'],approved:['Approved, awaiting hand-over','var(--vf-warn)'],handed:['Handed over','var(--vf-green,#7fe3b0)'],declined:['Declined','var(--vf-mute)']};
  function partsCard(m){
    const parts=meInfo?.parts,inv=meInfo?.inventory;if(!m||!parts||!inv?.rows?.length)return '';const lead=!!meInfo.admin,stock=inv.rows.filter(r=>r.qty>0),day=at=>new Date(at).toLocaleDateString([], {day:'numeric',month:'short'});
    const row=p=>`<div class="vo-con"><div class="vf-rhead"><b class="vo-con-t">${esc(p.item)} <span class="vf-note" style="text-transform:none;letter-spacing:0">${esc(p.spec)}</span></b><span class="vo-st" style="color:${PART_STATE[p.state][1]};border-color:${PART_STATE[p.state][1]}">${PART_STATE[p.state][0]}</span></div>
<span class="vf-note" style="font-size:13px">${esc(p.by)}${p.mine?' (you)':''}${p.ship?' · for '+esc(p.ship):''} · asked ${esc(day(p.at))}${p.why?' · '+esc(p.why):''}${p.decidedBy?' · decided by '+esc(p.decidedBy):''}</span>
<div style="display:flex;flex-wrap:wrap;gap:8px">${lead&&p.state==='new'?`<button class="vf-btn vf-pri" type="button" data-act="part-approve" data-part="${esc(p.id)}" style="min-height:36px">Approve</button><button class="vf-btn" type="button" data-act="part-decline" data-part="${esc(p.id)}" style="min-height:36px">Decline</button>`:''}${lead&&p.state==='approved'?`<button class="vf-btn vf-pri" type="button" data-act="part-handed" data-part="${esc(p.id)}" style="min-height:36px">Mark handed over</button>`:''}${p.mine&&(p.state==='new'||p.state==='approved')?`<button class="vf-btn" type="button" data-act="part-cancel" data-part="${esc(p.id)}" style="min-height:36px">Withdraw</button>`:''}</div></div>`;
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Parts requests</h4><span class="vf-note" style="font-size:13px">${lead?parts.open.length+' open':parts.waiting?parts.waiting+' waiting across the org':'Ask for a component the org holds'}</span></div>
${parts.open.length?`<div class="vo-cons">${parts.open.map(row).join('')}</div>`:lead?'<p class="vf-note" style="font-size:13px">No requests are waiting.</p>':''}
<div class="vf-tools" style="border:0;padding:0;background:none"><label style="flex:2 1 260px"><span class="vf-lab">Component</span><select class="vf-fld" data-id="partInv">${stock.map(r=>`<option value="${esc(r.id)}">${esc(r.item)} · ${esc(r.type)}${r.size?' · size '+r.size:''}${r.grade?' · '+esc(r.grade):''} · ${r.qty} held</option>`).join('')}</select></label>
<label style="flex:1 1 160px"><span class="vf-lab">For which ship</span><input class="vf-fld" data-id="partShip" maxlength="48" placeholder="Cutlass Black"></label>
<label style="flex:2 1 220px"><span class="vf-lab">Why you need it</span><input class="vf-fld" data-id="partWhy" maxlength="160" placeholder="Replacing a stock shield"></label>
<button class="vf-btn vf-pri" type="button" data-act="part-ask">Ask for it</button></div>
${parts.done.length?`<details class="vo-admin" data-keep="partsdone"${kept.partsdone?' open':''}><summary>${lead?'Handed out and declined':'Your earlier requests'}</summary><div class="vo-cons" style="padding-top:10px">${parts.done.map(row).join('')}</div></details>`:''}
<p class="vf-note">${lead?'Approving reserves the part. Marking it handed over takes one off the inventory line.':'You can have two requests open at a time. Leadership decides and hands the part over in game.'}</p></section>`;
  }
  // ----- the fleet register: which ships the org has; for leadership also who owns them -----
  function registerCard(m){
    const reg=meInfo?.register;if(!m||!reg)return '';const lead=!!meInfo.admin,ships=reg.ships||[],rows=reg.rows||[],total=ships.reduce((a,x)=>a+x.n,0),owners=[...new Set(rows.map(r=>r.owner))].sort((a,b)=>a.localeCompare(b));
    const importBox=meInfo.keyAdmin?`<details class="vf-card vo-admin" data-keep="regimport"${kept.regimport?' open':''} style="box-shadow:none"><summary>Bring in a fleet list</summary><div style="display:flex;flex-direction:column;gap:10px;padding-top:10px"><p class="vf-note" style="font-size:13px">Paste a fleet file: a list of rows, each with an owner, a ship and a count.</p>
<textarea class="vf-fld" data-id="regText" rows="5" style="height:auto;padding:10px;font-family:ui-monospace,Consolas,monospace;font-size:12px" placeholder='[{"owner":"Name","ship":"Perseus","n":1}]' aria-label="Fleet rows to bring in"></textarea>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="reg-import" data-keep="1">Add or update these owners</button><button class="vf-btn" type="button" data-act="reg-import">Replace the whole register</button></div></div></details>`:'';
    const addForm=lead?`<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end"><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 150px"><span class="vf-lab">Owner</span><input class="vf-fld" data-id="rOwner" maxlength="40" list="vo-reg-owners" placeholder="Member name"></label><datalist id="vo-reg-owners">${owners.map(o=>`<option value="${esc(o)}">`).join('')}</datalist>
<label style="display:flex;flex-direction:column;gap:6px;flex:1 1 180px"><span class="vf-lab">Ship</span><input class="vf-fld" data-id="rShip" maxlength="48" list="vo-reg-ships" placeholder="Ship name"></label><datalist id="vo-reg-ships">${[...new Set([...ships.map(x=>x.ship),...(shipNames||[])])].sort().map(n=>`<option value="${esc(n)}">`).join('')}</datalist>
<label style="display:flex;flex-direction:column;gap:6px;flex:0 1 80px"><span class="vf-lab">How many</span><input class="vf-fld" data-id="rN" type="number" min="1" max="99" value="1" inputmode="numeric"></label><button class="vf-btn" type="button" data-act="reg-add">Add to the register</button></div>`:'';
    if(!ships.length)return `<section class="vf-card" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>Fleet register</h4></div><p class="vf-note" style="font-size:13px">No ships are on the register yet.${lead?'':' Leadership keeps it.'}</p>${addForm}${importBox}</section>`;
    const table=lead?`<table class="vo-reg"><thead><tr><th>Ship</th><th>Owner</th><th>Count</th><th>As of</th><th>Note</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr data-f="${esc((r.ship+' '+r.owner).toLowerCase())}" data-o="${esc(r.owner)}"><td style="font-weight:600">${esc(r.ship)}</td><td>${esc(r.owner)}</td><td class="vf-num">${r.n}</td><td style="color:var(--vf-body)">${esc(r.seen)}</td><td style="white-space:normal;min-width:120px;color:var(--vf-body)">${esc(r.note)}</td><td style="white-space:nowrap"><button class="vf-btn" type="button" data-act="reg-set" data-reg="${esc(r.id)}" data-n="${r.n-1}" style="min-height:36px;min-width:36px" aria-label="One fewer ${esc(r.ship)} for ${esc(r.owner)}"${r.n>1?'':' disabled'}>−</button> <button class="vf-btn" type="button" data-act="reg-set" data-reg="${esc(r.id)}" data-n="${r.n+1}" style="min-height:36px;min-width:36px" aria-label="One more ${esc(r.ship)} for ${esc(r.owner)}">+</button> <button class="vf-btn" type="button" data-act="reg-remove" data-reg="${esc(r.id)}" style="min-height:36px" aria-label="Remove ${esc(r.ship)} from ${esc(r.owner)}">Remove</button></td></tr>`).join('')}</tbody></table>`
      :`<table class="vo-reg"><thead><tr><th>Ship</th><th>In the org</th><th>Owners</th></tr></thead><tbody>${ships.map(x=>`<tr data-f="${esc(x.ship.toLowerCase())}"><td style="font-weight:600">${esc(x.ship)}</td><td class="vf-num" style="font-weight:700;color:var(--vf-amber)">${x.n}</td><td class="vf-num">${x.owners}</td></tr>`).join('')}</tbody></table>`;
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Fleet register</h4><span class="vf-note" style="font-size:13px">${fmt(total)} ships of ${ships.length} kinds across ${reg.owners} members${reg.at?' · updated '+esc(new Date(reg.at).toLocaleDateString([], {day:'numeric',month:'short'})):''}</span></div>
<div class="vo-turn">${bars(ships.slice(0,12).map(x=>[x.ship,x.n]))}</div>
<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end"><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 200px"><span class="vf-lab">${lead?'Find a ship or a member':'Find a ship'}</span><input class="vf-fld" type="search" data-id="regFind" placeholder="${lead?'Ship or owner':'Ship'}" autocomplete="off"></label>
${lead?`<label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Owner</span><select class="vf-fld" data-id="regOwner"><option value="">Everyone</option>${owners.map(o=>`<option>${esc(o)}</option>`).join('')}</select></label>`:''}</div>
<div class="vf-tw" style="max-height:520px;overflow:auto">${table}</div><p class="vf-note" data-id="regNone" hidden>Nothing matches.</p>
<p class="vf-note">${lead?'Who owns what is shown to leadership only. Members see the ships and counts.':'Ships owned across the org. Leadership keeps this list.'}</p>${addForm}${importBox}</section>`;
  }
  const regFilter=()=>{const q=($('regFind')?.value||'').trim().toLowerCase(),o=$('regOwner')?.value||'';let shown=0;root.querySelectorAll('.vo-reg tbody tr').forEach(tr=>{const ok=(!q||tr.dataset.f.includes(q))&&(!o||tr.dataset.o===o);tr.hidden=!ok;if(ok)shown++;});const none=$('regNone');if(none)none.hidden=shown>0;};
  // ----- the org's ship components: what is held; for leadership also who holds it, where, and claims -----
  function inventoryCard(m){
    const inv=meInfo?.inventory;if(!m||!inv)return '';const rows=inv.rows||[],lead=!!meInfo.admin,total=rows.reduce((a,r)=>a+r.qty,0),types=[...new Set(rows.map(r=>r.type))].sort(),sizes=[...new Set(rows.map(r=>r.size))].sort((a,b)=>a-b);
    const byType={};for(const r of rows)byType[r.type]=(byType[r.type]||0)+r.qty;
    const importBox=meInfo.keyAdmin?`<details class="vf-card vo-admin" data-keep="invimport"${kept.invimport?' open':''} style="box-shadow:none"><summary>Bring in an inventory</summary><div style="display:flex;flex-direction:column;gap:10px;padding-top:10px"><p class="vf-note" style="font-size:13px">Paste an inventory file: a list of rows, each with an item, a count, size, grade, class and type. This replaces the whole inventory.</p>
<textarea class="vf-fld" data-id="invText" rows="5" style="height:auto;padding:10px;font-family:ui-monospace,Consolas,monospace;font-size:12px" placeholder='[{"item":"FR-66","qty":2,"size":1,"grade":"A","class":"Military","type":"Shield generator"}]' aria-label="Inventory rows to bring in"></textarea>
<button class="vf-btn vf-pri" type="button" data-act="inv-import" style="align-self:flex-start">Replace the inventory</button></div></details>`:'';
    const er=invEdit&&invEdit!=='new'?rows.find(r=>r.id===invEdit):null,f=er||{item:'',qty:1,size:1,grade:'A',cls:'',type:'Cooler',custodian:m.name,location:'',note:''},fld=(label,id,value,extra='',flex='1 1 120px')=>`<label style="display:flex;flex-direction:column;gap:6px;flex:${flex};min-width:0"><span class="vf-lab">${label}</span><input class="vf-fld" data-id="${id}" value="${esc(value)}" ${extra}></label>`;
    const TYPES=['Cooler','Power plant','Shield generator','Quantum drive','Ordnance','Other'];
    const form=!lead?'':invEdit&&(er||invEdit==='new')?`<div class="vf-card" data-id="invForm" style="box-shadow:none;display:flex;flex-direction:column;gap:10px"><b style="font-weight:600">${er?'Change '+esc(er.item):'Add a component'}</b><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end">
${fld('Component','iItem',f.item,'maxlength="40" placeholder="Name"','2 1 180px')}${fld('Held','iQty',f.qty,'type="number" min="0" max="9999" inputmode="numeric"','0 1 90px')}
<label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Type</span><select class="vf-fld" data-id="iType">${TYPES.map(t=>`<option${t===f.type?' selected':''}>${t}</option>`).join('')}</select></label>
<label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Size</span><select class="vf-fld" data-id="iSize">${[0,1,2,3,4,5,6].map(z=>`<option value="${z}"${z===f.size?' selected':''}>${z||'None'}</option>`).join('')}</select></label>
<label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Grade</span><select class="vf-fld" data-id="iGrade">${['','A','B','C','D'].map(g=>`<option value="${g}"${g===f.grade?' selected':''}>${g||'None'}</option>`).join('')}</select></label>
${fld('Class','iCls',f.cls,'maxlength="20" placeholder="Military, Stealth…" list="vo-inv-cls"')}<datalist id="vo-inv-cls">${['Military','Stealth','Industrial','Civilian','Competition'].map(c=>`<option value="${c}">`).join('')}</datalist></div>
<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end">${fld('Custodian','iCust',f.custodian,'maxlength="40"')}${fld('Where it is stored','iLoc',f.location,'maxlength="40" placeholder="Levski, Orbituary…"')}${fld('Notes and claims','iNote',f.note,'maxlength="200"','3 1 220px')}</div>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="inv-save">${er?'Save changes':'Add to the inventory'}</button><button class="vf-btn" type="button" data-act="inv-cancel">Cancel</button></div></div>`
      :'<button class="vf-btn" type="button" data-act="inv-new" style="align-self:flex-start">Add a component</button>';
    if(!rows.length)return `<section class="vf-card" style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><h4>Ship components</h4></div><p class="vf-note" style="font-size:13px">No components are listed yet.${lead?'':' Leadership can add them.'}</p>${form}${importBox}</section>`;
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><div class="vf-rhead"><h4>Ship components</h4><span class="vf-note" style="font-size:13px">${fmt(total)} held across ${rows.length} lines${inv.at?' · updated '+esc(new Date(inv.at).toLocaleDateString([], {day:'numeric',month:'short'})):''}</span></div>
<div class="vo-turn">${bars(Object.entries(byType).sort((a,b)=>b[1]-a[1]))}</div>
<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end"><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 180px"><span class="vf-lab">Find a component</span><input class="vf-fld" type="search" data-id="invFind" placeholder="Name" autocomplete="off"></label>
<label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Type</span><select class="vf-fld" data-id="invType"><option value="">All types</option>${types.map(t=>`<option>${esc(t)}</option>`).join('')}</select></label>
<label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Size</span><select class="vf-fld" data-id="invSize"><option value="">All sizes</option>${sizes.map(z=>`<option value="${z}">Size ${z}</option>`).join('')}</select></label>
<label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Grade</span><select class="vf-fld" data-id="invGrade"><option value="">All grades</option>${['A','B','C','D'].map(g=>`<option>${g}</option>`).join('')}</select></label></div>
${form}
<div class="vf-tw" style="max-height:520px;overflow:auto"><table class="vo-inv"><thead><tr><th>Component</th><th>Type</th><th>Size</th><th>Grade</th><th>Class</th><th>Held</th>${lead?'<th>Custodian</th><th>Where</th><th>Notes and claims</th><th></th>':''}</tr></thead><tbody>${rows.map(r=>`<tr data-f="${esc(r.item.toLowerCase())}" data-t="${esc(r.type)}" data-z="${r.size}" data-g="${esc(r.grade)}"${r.qty?'':' style="opacity:.55"'}><td style="font-weight:600">${esc(r.item)}</td><td>${esc(r.type)}</td><td class="vf-num">${r.size||''}</td><td>${esc(r.grade)}</td><td>${esc(r.cls)}</td><td class="vf-num" style="font-weight:700;color:${r.qty?'var(--vf-amber)':'var(--vf-mute)'}">${fmt(r.qty)}</td>${lead?`<td>${esc(r.custodian)}</td><td>${esc(r.location)}</td><td style="white-space:normal;min-width:140px;color:var(--vf-body)">${esc(r.note)}</td><td style="white-space:nowrap"><button class="vf-btn" type="button" data-act="inv-set" data-inv="${esc(r.id)}" data-qty="${Math.max(0,r.qty-1)}" style="min-height:36px;min-width:36px" aria-label="One fewer ${esc(r.item)}"${r.qty?'':' disabled'}>−</button> <button class="vf-btn" type="button" data-act="inv-set" data-inv="${esc(r.id)}" data-qty="${r.qty+1}" style="min-height:36px;min-width:36px" aria-label="One more ${esc(r.item)}">+</button> <button class="vf-btn" type="button" data-act="inv-change" data-inv="${esc(r.id)}" style="min-height:36px" aria-label="Change ${esc(r.item)}">Change</button> <button class="vf-btn" type="button" data-act="inv-remove" data-inv="${esc(r.id)}" style="min-height:36px" aria-label="Remove ${esc(r.item)}">Remove</button></td>`:''}</tr>`).join('')}</tbody></table></div>
<p class="vf-note" data-id="invNone" hidden>Nothing matches those filters.</p>
<p class="vf-note">${lead?'A record only: Voyager cannot see anyone\'s in-game inventory. Use − and + when a part is handed out or brought in, Change to correct a line, and Add a component for something new.':'What the org holds for its members. Ask leadership if you need a part.'}</p>${importBox}</section>`;
  }
  const invFilter=()=>{const q=($('invFind')?.value||'').trim().toLowerCase(),t=$('invType')?.value||'',z=$('invSize')?.value||'',g=$('invGrade')?.value||'';let shown=0;root.querySelectorAll('.vo-inv tbody tr').forEach(tr=>{const ok=(!q||tr.dataset.f.includes(q))&&(!t||tr.dataset.t===t)&&(!z||tr.dataset.z===z)&&(!g||tr.dataset.g===g);tr.hidden=!ok;if(ok)shown++;});const none=$('invNone');if(none)none.hidden=shown>0;};
  function adminCard(m){
    if(!m)return '';const officers=board.org?.officers||[],mi=meInfo||{},row='display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between';
    const signIn=mi.signedIn?`<div style="${row}"><span>Signed in as <b style="font-weight:600">${esc(mi.email)}</b> <span class="vf-note">${mi.signedIn==='admin'?'org admin':'leadership'}</span></span><button class="vf-btn" type="button" data-act="signout" style="min-height:36px">Sign out</button></div>`
      :!mi.mail?(mi.keyAdmin?'':'<p class="vf-note" style="font-size:13px">Email sign-in is not switched on for this site yet.</p>')
      :signStep==='code'?`<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end"><label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Code from the email to ${esc(signEmail)}</span><input class="vf-fld vf-num" data-id="signCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6 digits" style="max-width:160px"></label><button class="vf-btn vf-pri" type="button" data-act="signin-check">Sign in</button><button class="vf-btn" type="button" data-act="signin-reset">Use a different address</button></div>`
      :`<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end"><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 240px;max-width:360px"><span class="vf-lab">Leadership email</span><input class="vf-fld" type="email" data-id="signEmail" autocomplete="email" placeholder="you@example.com" value="${esc(signEmail)}"></label><button class="vf-btn vf-pri" type="button" data-act="signin-start">Email me a code</button></div><p class="vf-note">For org leadership. A six-digit code is sent to your address; there is no password.</p>`;
    const leads=mi.keyAdmin?`<span class="vf-lab">Leadership who can sign in</span>${(mi.leads||[]).length?mi.leads.map(l=>`<div style="${row}"><span>${esc(l.name)} <span class="vf-note">${esc(l.email)}</span></span><button class="vf-btn" type="button" data-act="lead-remove" data-email="${esc(l.email)}" style="min-height:36px">Remove</button></div>`).join(''):'<span class="vf-note" style="font-size:13px">Nobody yet. Add a member\'s name and email and they can sign in.</span>'}
<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end"><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 150px"><span class="vf-lab">Member</span><input class="vf-fld" data-id="leadName" maxlength="60" placeholder="Their name"></label><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 220px"><span class="vf-lab">Email</span><input class="vf-fld" type="email" data-id="leadEmail" maxlength="120" placeholder="them@example.com"></label><button class="vf-btn" type="button" data-act="lead-add">Add to leadership</button></div>`:'';
    const keyBox=keyStore.get()&&mi.keyAdmin?'<button class="vf-btn" type="button" data-act="key-forget" style="align-self:flex-start">Forget the admin key on this device</button>'
      :adminEntry&&!mi.keyAdmin?`<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end"><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 240px;max-width:420px"><span class="vf-lab">Backup: admin key</span><input class="vf-fld" type="password" data-id="adminKey" autocomplete="off" placeholder="Only the org admin has this"></label><button class="vf-btn" type="button" data-act="key-save">Use this key</button></div><p class="vf-note">The key is kept in this browser only and is sent with your actions on this board.</p>`:'';
    return `<details class="vf-card vo-admin" data-keep="signin"${signStep||kept.signin?' open':''}><summary>Leadership sign-in${mi.keyAdmin?' · you are the org admin':mi.admin?' · you are leadership':''}</summary><div style="display:flex;flex-direction:column;gap:12px;padding-top:10px">
<p class="vf-note" style="font-size:13px">Leadership sees who was on each operation, turnout, pay and the bank log, and sets goals. Members see totals without signing in. Leadership: ${officers.length?officers.map(esc).join(', '):'none added yet'}.</p>
${signIn}${leads}${keyBox}</div></details>`;
  }
  function ledgerCard(){
    const rows=board.ledger?.rows||[],top=Math.max(1,...rows.map(r=>Math.abs(r.share)));
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><h4>Org ledger · this week</h4>${rows.length?rows.map((r,i)=>`<div style="display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;gap:10px"><b style="font-weight:600">${i+1} · ${esc(r.name)}</b><span class="vf-note" style="font-size:13px">${fmt(r.share)} aUEC · ${r.runs} run${r.runs===1?'':'s'}</span></div><div class="vf-bar"><i style="width:${Math.max(2,Math.abs(r.share)/top*100)}%;background:${i?'var(--vf-accent)':'var(--vf-amber)'}"></i></div></div>`).join(''):'<p class="vf-note" style="font-size:13px">No finished runs yet this week. When a pilot finishes a run, each crew member\'s share is added here.</p>'}
<p class="vf-note">Shares are an even split of the profit the pilot entered when finishing the run. The week starts on Monday (UTC).</p></section>`;
  }
  function roomHtml(run,now,m){
    const crew=mine(run,m),own=owner(run,m)||admin(),open=run.state==='open',[label,kind]=status(run,now),activity=run.kind==='activity';
    if(activity)return `<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><button class="vf-btn" type="button" data-act="back">‹ Operations board</button><span class="vf-tag${kind==='live'?' vf-sell':''}">${label}</span><span class="vf-note" style="font-size:13px">${esc(when(run,now))}</span></div>
<div class="vf-plan"><section class="vf-card" style="flex:999 1 420px;min-width:0;display:flex;flex-direction:column;gap:12px"><h3>${esc(titleOf(run,acts()))}</h3><p style="color:var(--vf-body)">Brings back: ${esc((acts()[run.type]?.yields||[]).join(', '))}.</p>${slotsHtml(run,m)}
<p class="vf-note" style="font-size:13px">When it is finished, everyone logs what they are holding on the board, and an org admin works out pay from who was on the operation and for how long.</p>
${crew&&!owner(run,m)&&open?`<button class="vf-btn" type="button" data-act="leave" data-id-run="${esc(run.id)}" style="align-self:flex-start">Leave operation</button>`:''}</section>
<div style="flex:1 1 280px;min-width:0;display:flex;flex-direction:column;gap:16px">${own&&open?`<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><h4>Finish the operation</h4><p class="vf-note" style="font-size:13px">It moves to the pay list with the crew and the time each was on it.</p><div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="finish">Finish</button><button class="vf-btn" type="button" data-act="cancel">Cancel</button></div></section>`:''}${run.state==='done'?'<section class="vf-card"><h4>Finished</h4><p style="color:var(--vf-body)">Pay is worked out by an org admin.</p></section>':''}</div></div>`;
    const legs=run.legs.map((l,k)=>{const list=boxList(l.q,run.box),placed=run.placed[k]||{},done=placedScu(run,k);
      return `<div style="display:flex;flex-direction:column;gap:10px"><div class="vf-rhead"><span class="vf-lab">Trade ${k+1} · ${fmt(l.q)} SCU ${esc(l.c)} at ${esc(l.from.name)}</span><b class="vf-num">${fmt(done)} of ${fmt(l.q)} SCU placed</b></div>
<div class="vo-boxes">${list.map((size,b)=>{const by=placed[b],you=m&&same(by,m.name),can=open&&crew&&(!by||you||own);
        return `<button type="button" class="vo-box${by?you?' vo-you':' vo-other':''}" data-act="place" data-leg="${k}" data-box="${b}" data-on="${by?0:1}" aria-pressed="${by?'true':'false'}"${can?'':' disabled'}><b>${size} SCU</b><span>${by?you?'Placed by you':esc(by):'Not placed'}</span></button>`;}).join('')}</div>
<div class="vf-bar"><i style="width:${l.q?done/l.q*100:0}%;background:var(--vf-amber)"></i></div></div>`;}).join('');
    const steps=run.legs.flatMap((l,k)=>[['BUY',l,l.from,l.buy,2*k],['SELL',l,l.to,l.sell,2*k+1]]).map(([kind2,l,t,p,i])=>`<label class="vf-step${run.steps[i]?' vf-done':''}"><input type="checkbox" data-act="step" data-step="${i}" ${run.steps[i]?'checked':''}${open&&crew?'':' disabled'}><span class="vf-what"><span class="vf-tag${kind2==='SELL'?' vf-sell':''}">${kind2}</span> <b style="font-weight:600">${fmt(l.q)} SCU ${esc(l.c)}</b> at ${esc(t.name)} <span style="color:var(--vf-mute)">${esc(t.body)} · ${fmt(p)}/SCU = ${fmt(l.q*p)}</span></span></label>`).join('');
    return `<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><button class="vf-btn" type="button" data-act="back">‹ Operations board</button><span class="vf-tag${kind==='live'?' vf-sell':''}">${label}</span><span class="vf-note" style="font-size:13px">${esc(when(run,now))} · ${esc(run.ship)} · ${fmt(run.cap)} SCU</span></div>
<div class="vf-plan"><section class="vf-card" style="flex:999 1 420px;min-width:0;display:flex;flex-direction:column;gap:16px"><div class="vf-rhead"><h3>${esc(run.legs.map(l=>l.c).join(' then '))}</h3><span><b class="vf-num" style="font-size:22px;color:var(--vf-amber)">${fmt(run.planned)}</b> <span class="vf-note">aUEC planned</span></span></div>
<p class="vf-note" style="font-size:13px">${crew?'Select a container when you have placed it. Everyone on the run sees it within a few seconds.':'Join a slot to tick containers and steps. You can watch the run without joining.'} Each trade is split into the fewest containers of up to ${run.box} SCU; the terminal decides the sizes it really hands you.</p>
${legs}<h4>Run steps</h4><div>${steps}</div></section>
<div style="flex:1 1 280px;min-width:0;display:flex;flex-direction:column;gap:16px"><section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><h4>Crew and shares</h4>${slotsHtml(run,m)}<p class="vf-note" style="font-size:13px">Even split: ${crewOf(run).length?fmt(share(run))+' aUEC each between '+crewOf(run).length:'no crew yet'}.</p>
${crew&&!owner(run,m)&&open?`<button class="vf-btn" type="button" data-act="leave" data-id-run="${esc(run.id)}">Leave run</button>`:''}</section>
${own&&open?`<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><h4>Finish the run</h4><label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Profit you really made (aUEC)</span><input class="vf-fld" data-id="actual" type="number" inputmode="numeric" placeholder="${run.planned}"></label><p class="vf-note" style="font-size:13px">Leave it empty to use the planned profit. Each crew member's share goes on the org ledger.</p>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="finish">Finish and log</button><button class="vf-btn" type="button" data-act="cancel">Cancel run</button></div></section>`:''}
${run.state==='done'?`<section class="vf-card"><h4>Finished</h4><p style="color:var(--vf-body)">${fmt(run.actual??run.planned)} aUEC, ${fmt(share(run))} each.</p></section>`:''}</div></div>`;
  }
  function draw(force){
    if(!board)return;const sig=JSON.stringify([board.runs,board.ledger,board.org,meInfo,goalEdit,payEdit,lootEdit,!!shipNames,aType,room,view,signStep,invEdit,evForm,conForm,board.events,!!draft,me()?.name||'']);if(!force&&sig===last)return;
    if(!force&&root.contains(document.activeElement)&&/^(INPUT|SELECT)$/.test(document.activeElement.tagName)&&document.activeElement.dataset.act!=='step')return; // do not redraw under someone typing
    last=sig;const now=Date.now(),m=me(),run=room&&board.runs.find(r=>r.id===room);
    if(room&&!run){room=null;say('That run is no longer on the board.');}
    if(run){$('body').innerHTML=roomHtml(run,now,m);return;}
    const open=board.runs.filter(r=>r.state==='open'),done=board.runs.filter(r=>r.state==='done'),slots=open.reduce((a,r)=>a+r.slots.filter(s=>!s.name).length,0);
    const switcher=`<div class="vf-views" role="tablist" aria-label="Org views" style="align-self:flex-start"><button type="button" role="tab" data-act="view" data-view="board" aria-selected="${view==='board'}">Operations board</button><button type="button" role="tab" data-act="view" data-view="org" aria-selected="${view==='org'}">Org record</button></div>`;
    if(view==='org'){$('body').innerHTML=`${switcher}<div class="vf-rhead"><h3>Org record</h3><span class="vf-note" style="font-size:13px">What the org has done and brought back</span></div>${recordHtml(m)}${registerCard(m)}${inventoryCard(m)}${partsCard(m)}${fleetCard(m)}${rosterCard(m)}${bankCard()}${adminCard(m)}`;return;}
    $('body').innerHTML=`${switcher}<div class="vf-rhead"><h3>Org operations board</h3><span class="vf-note" style="font-size:13px">${open.length} run${open.length===1?'':'s'} open · ${slots} crew slot${slots===1?'':'s'} free</span></div>
${m?'':`<div class="vf-card" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between"><span style="color:var(--vf-body)">Find your Voyager card to post a run or join a crew. The board shows your card name.</span>${onNeedCard?'<button class="vf-btn" type="button" data-act="card">Find my card</button>':''}</div>`}
${goalsHtml(m)}
${draft?draftCard(m):`<div class="vf-card" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between"><span style="color:var(--vf-body)">Plan a route in Freight, then press <b style="color:var(--vf-text)">Post to org</b> on it to put it on this board.</span>${onPlan?'<button class="vf-btn" type="button" data-act="plan">Open Freight</button>':''}</div>`}
<div class="vf-plan"><div style="flex:999 1 420px;min-width:0;display:flex;flex-direction:column;gap:12px">${open.length?open.map(r=>runCard(r,now,m)).join(''):'<div class="vf-card" style="color:var(--vf-body)">No runs on the board right now. Be the first to post one.</div>'}${done.length?'<span class="vf-lab">Just finished</span>'+done.map(r=>runCard(r,now,m)).join(''):''}</div>
<div style="flex:1 1 280px;min-width:0;display:flex;flex-direction:column;gap:12px">${m?activityCard():''}${ledgerCard()}</div></div>
${calendarCard(m)}${contractsCard(m)}${payCard(m)}`;
  }
  async function load(){
    try{const m=me(),key=keyStore.get();
      // With a card chosen the board is asked for as that member, so it comes back with their pay and whether they are an admin.
      let r=m?await fetch(apiUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'me',name:m.name,device:m.device,...(key?{key}:{})})}):await fetch(apiUrl,{cache:'no-store'});
      if(m&&r.status===403&&key){keyStore.set('');say('The admin key saved on this device is no longer right, so it was forgotten.');r=await fetch(apiUrl,{cache:'no-store'});}
      if(!r.ok)throw new Error('HTTP '+r.status);const d=await r.json();if(!Array.isArray(d?.runs))throw new Error('Unexpected board');board=d;meInfo=d.me||null;$('problem').hidden=true;draw();}
    catch{if(!board){const p=$('problem');p.hidden=false;p.textContent='The operations board could not be loaded. Check your connection; it will try again shortly.';}}
  }
  async function send(action,extra={}){
    const m=me();if(!m){say('Find your card first.');onNeedCard?.();return false;}if(busy)return false;busy=true;say('');
    try{const r=await fetch(apiUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...extra,action,name:m.name,device:m.device,...(keyStore.get()?{key:keyStore.get()}:{})})}),d=await r.json().catch(()=>({}));
      if(!r.ok){say(d.message||'That did not go through. Try again.');if(r.status===404||r.status===409)load();return false;}
      if(d.runs){board=d;meInfo=d.me||meInfo;draw(true);}return d;}
    catch{say('That did not go through. Check your connection and try again.');return false;}finally{busy=false;}
  }
  const kept={};root.addEventListener('toggle',e=>{const k=e.target.dataset?.keep;if(k)kept[k]=e.target.open;},true); // a card the member opened stays open when the page redraws
  root.addEventListener('input',e=>{const fid=e.target.dataset?.id||'';if(/^inv(Find|Type|Size|Grade)$/.test(fid))invFilter();else if(fid==='regFind'||fid==='regOwner')regFilter();});
  root.addEventListener('change',e=>{const t=e.target;if(t.dataset.id==='dStart')start=Number(t.value)||0;else if(t.dataset.id==='dLoaders')loaders=Number(t.value)||0;else if(t.dataset.id==='dEscorts')escorts=Number(t.value)||0;
    else if(t.dataset.id==='aType')aType=t.value;else if(t.dataset.id==='aStart')aStart=Number(t.value)||0;
    else if(t.dataset.id==='gTpl'&&goalEdit){goalEdit={id:goalEdit.id,tpl:t.value,name:t.value||goalEdit.name,recipe:(TEMPLATES[t.value]||[]).map(r=>[...r])};draw(true);}
    else if(t.dataset.id==='gName'&&goalEdit)goalEdit.name=t.value;
    else if(t.dataset.gi!==undefined&&goalEdit){const i=Number(t.dataset.gi);(goalEdit.recipe[i]||(goalEdit.recipe[i]=['','']))[0]=t.value;}
    else if(t.dataset.gn!==undefined&&goalEdit){const i=Number(t.dataset.gn);(goalEdit.recipe[i]||(goalEdit.recipe[i]=['','']))[1]=t.value;}
    else if(t.dataset.hold!==undefined)send('hold',{item:t.dataset.hold,n:Number(t.value)||0}).then(ok=>{if(ok)say('Saved what you hold.');});
    else if(t.dataset.act==='step'&&room)send('step',{id:room,step:Number(t.dataset.step),on:t.checked}).then(ok=>{if(!ok)draw(true);});});
  root.addEventListener('click',async e=>{const b=e.target.closest('button[data-act]');if(!b)return;const act=b.dataset.act,id=b.dataset.idRun||room;
    if(act==='card'){onNeedCard?.();return;}if(act==='plan'){onPlan?.();return;}
    if(act==='view'){view=b.dataset.view==='org'?'org':'board';say('');draw(true);return;}
    if(act==='history-import'){let entries=null;try{entries=JSON.parse($('importText').value);}catch{}if(!Array.isArray(entries)){say('That is not a list of entries. Paste the whole file.');return;}
      let done=0;for(let i=0;i<entries.length;i+=40){const d=await send('history-import',{entries:entries.slice(i,i+40)});if(!d)break;done+=d.imported||0;}if(done)say(done+' operation'+(done===1?'':'s')+' brought in.');return;}
    if(act==='event-form'){evForm=!evForm;say('');draw(true);return;}
    if(act==='event-add'){const v=$('evAt').value,at=v?new Date(v).getTime():NaN;if(!Number.isFinite(at)){say('Pick when it starts.');return;}const roles=($('evRoles').value||'').split(',').map(x=>x.trim()).filter(Boolean);
      if(await send('event-add',{type:$('evType').value,title:$('evTitle').value,at,roles,note:$('evNote').value})){evForm=false;say('On the calendar.');draw(true);}return;}
    if(act==='event-join'){if(await send('event-join',{id:b.dataset.ev,slot:Number(b.dataset.slot)}))say('You are signed up.');return;}
    if(act==='event-leave'||act==='event-cancel'){if(await send(act,{id:b.dataset.ev}))say(act==='event-leave'?'Role given up.':'Operation cancelled.');return;}
    if(act==='con-form'){conForm=!conForm;say('');draw(true);return;}
    if(act==='con-post'){if(await send('con-post',{kind:$('conKind').value,title:$('conTitle').value,pay:Number($('conPay').value)||0,when:$('conWhen').value})){conForm=false;say('Contract posted.');draw(true);}return;}
    if(/^con-(take|drop|done|sent|confirm|cancel)$/.test(act)){if(await send(act,{id:b.dataset.con}))say({'con-take':'It is yours. Mark it done when you finish.','con-done':'Marked done. The poster now sends the pay.','con-sent':'Marked as sent.','con-confirm':'Settled.','con-drop':'Handed back.','con-cancel':'Contract cancelled.'}[act]);return;}
    if(act==='part-ask'){if(await send('part-ask',{inv:$('partInv').value,ship:$('partShip').value,why:$('partWhy').value}))say('Request sent to leadership.');return;}
    if(/^part-(approve|decline|handed|cancel)$/.test(act)){if(await send(act,{id:b.dataset.part}))say({'part-approve':'Approved.','part-decline':'Declined.','part-handed':'Handed over; the inventory is updated.','part-cancel':'Request withdrawn.'}[act]);return;}
    if(act==='reg-import'){let rows=null;try{rows=JSON.parse($('regText').value);}catch{}if(!Array.isArray(rows)){say('That is not a list of rows. Paste the whole file.');return;}const d=await send('reg-import',{rows,keep:b.dataset.keep==='1'});if(d)say('The fleet register now has '+(d.imported||0)+' lines.');return;}
    if(act==='reg-add'){const row={owner:$('rOwner').value,ship:$('rShip').value,n:Number($('rN').value)||1};if(!row.owner.trim()||!row.ship.trim()){say('Give the owner and the ship.');return;}if(await send('reg-add',row))say('Added to the fleet register.');return;}
    if(act==='reg-set'){await send('reg-set',{id:b.dataset.reg,n:Number(b.dataset.n)});return;}
    if(act==='reg-remove'){if(await send('reg-remove',{id:b.dataset.reg}))say('Line removed.');return;}
    if(act==='inv-import'){let rows=null;try{rows=JSON.parse($('invText').value);}catch{}if(!Array.isArray(rows)){say('That is not a list of rows. Paste the whole file.');return;}const d=await send('inv-import',{rows});if(d)say((d.imported||0)+' inventory lines brought in.');return;}
    if(act==='inv-new'||act==='inv-change'){invEdit=act==='inv-new'?'new':b.dataset.inv;say('');draw(true);$('invForm')?.scrollIntoView({block:'nearest'});$('iItem')?.focus();return;}
    if(act==='inv-cancel'){invEdit=null;draw(true);return;}
    if(act==='inv-save'){const row={item:$('iItem').value,qty:Number($('iQty').value)||0,size:Number($('iSize').value)||0,grade:$('iGrade').value,cls:$('iCls').value,type:$('iType').value,custodian:$('iCust').value,location:$('iLoc').value,note:$('iNote').value};
      if(!row.item.trim()){say('Give the component a name.');return;}const adding=invEdit==='new';if(await send(adding?'inv-add':'inv-edit',adding?row:{...row,id:invEdit})){invEdit=null;say(adding?'Added to the inventory.':'Line updated.');draw(true);}return;}
    if(act==='inv-set'){await send('inv-set',{id:b.dataset.inv,qty:Number(b.dataset.qty)});return;}
    if(act==='inv-remove'){if(await send('inv-remove',{id:b.dataset.inv}))say('Line removed.');return;}
    if(act==='history-delete'){if(await send('history-delete',{id:b.dataset.entry}))say('Entry removed.');return;}
    if(act==='room'){room=id;say('');draw(true);root.scrollIntoView({block:'start'});return;}if(act==='back'){room=null;say('');draw(true);return;}
    if(act==='discard'){draft=null;draw(true);return;}
    if(act==='post'&&draft){const {show,...body}=draft;const d=await send('post',{...body,start:Date.now()+start*60000,loaders,escorts});if(d){draft=null;room=d.id||null;say('Your run is on the board.');draw(true);}return;}
    if(act==='activity'){const d=await send('activity',{type:aType,start:Date.now()+aStart*60000});if(d){room=d.id||null;say('Your operation is on the board.');draw(true);}return;}
    if(act==='activity-pick'){aType=b.dataset.type;draw(true);root.querySelector('[data-id="aType"]')?.scrollIntoView({behavior:'smooth',block:'center'});return;}
    if(act==='goal-edit'){const g=(board.org?.goals||[]).find(x=>x.id===b.dataset.goal);goalEdit={id:g?.id||'new',tpl:'',name:g?.name||'',recipe:(g?.recipe||[]).map(r=>[...r])};draw(true);return;}
    if(act==='goal-cancel'){goalEdit=null;draw(true);return;}
    if(act==='goal-save'&&goalEdit){const recipe=goalEdit.recipe.filter(r=>r&&String(r[0]).trim()&&Number(r[1])>0).map(r=>[String(r[0]).trim(),Number(r[1])]);if(await send('goal',{title:goalEdit.name,recipe,...(goalEdit.id==='new'?{}:{id:goalEdit.id})})){goalEdit=null;say('Goal saved.');draw(true);}return;}
    if(act==='goal-clear'){if(await send('goal-clear',{id:b.dataset.goal}))say('Goal cleared.');return;}
    if(act==='loot-edit'){lootEdit=b.dataset.rec;draw(true);return;}if(act==='loot-cancel'){lootEdit=null;draw(true);return;}
    if(act==='loot-save'){const names=[...root.querySelectorAll('[data-li]')],items=names.map(i=>[i.value.trim(),Number(root.querySelector('[data-ln="'+i.dataset.li+'"]')?.value)||0]).filter(x=>x[0]&&x[1]>0);if(await send('loot',{rec:b.dataset.rec,items})){lootEdit=null;say('Loot saved.');draw(true);}return;}
    if(act==='fleet-add'){const ship=$('fShip')?.value;if(ship&&await send('fleet-add',{ship}))say(ship+' added to your ships.');return;}
    if(act==='fleet-remove'){await send('fleet-remove',{ship:b.dataset.ship});return;}
    if(act==='bank-add'){const amount=Number($('bAmount')?.value)||0;if(await send('bank',{kind:$('bKind').value,amount}))say('Recorded.');return;}
    if(act==='pay-edit'){payEdit=b.dataset.rec;draw(true);return;}if(act==='pay-cancel'){payEdit=null;draw(true);return;}
    if(act==='pay-save'){const q=sel=>[...root.querySelectorAll(sel)],weights=Object.fromEntries(q('[data-pw]').map(i=>[i.dataset.pw,Number(i.value)||1])),costs=Object.fromEntries(q('[data-pc]').filter(i=>Number(i.value)>0).map(i=>[i.dataset.pc,Number(i.value)]));
      if(await send('pay-open',{rec:b.dataset.rec,proceeds:Number($('pProceeds').value)||0,cut:Number($('pCut').value)||0,rule:$('pRule').value,weights,costs})){payEdit=null;say('Pay worked out. Send each amount in the game, then mark it sent.');draw(true);}return;}
    if(act==='pay-sent'){await send('pay-sent',{rec:b.dataset.rec,target:b.dataset.name,on:b.dataset.on==='1'});return;}
    if(act==='pay-confirm'){if(await send('pay-confirm',{rec:b.dataset.rec,state:b.dataset.state}))say(b.dataset.state==='ok'?'Thanks. Marked as received.':'Flagged. An admin will see it.');return;}
    if(act==='key-save'){const v=$('adminKey')?.value||'';if(v.length<16){say('That key is too short.');return;}keyStore.set(v);if(await send('me'))say(meInfo?.keyAdmin?'You are signed in as the org admin on this device.':'');else keyStore.set('');return;}
    if(act==='key-forget'){keyStore.set('');await send('me');say('The admin key was forgotten on this device.');return;}
    if(act==='signin-start'){const v=($('signEmail')?.value||'').trim();if(!/^\S+@\S+\.\S+$/.test(v)){say('Enter a full email address.');return;}signEmail=v;const d=await send('signin-start',{email:v});if(d){signStep='code';say(d.message||'');draw(true);}return;}
    if(act==='signin-check'){const code=($('signCode')?.value||'').replace(/\D/g,'');if(code.length!==6){say('Enter the six digits from the email.');return;}if(await send('signin-check',{email:signEmail,code})){signStep='';signEmail='';say(meInfo?.admin?'You are signed in.':'');draw(true);}return;}
    if(act==='signin-reset'){signStep='';say('');draw(true);return;}
    if(act==='signout'){if(await send('signout'))say('Signed out.');return;}
    if(act==='lead-add'){if(await send('lead-add',{target:$('leadName')?.value||'',email:$('leadEmail')?.value||''}))say('Added. They can sign in with that address now.');return;}
    if(act==='lead-remove'){if(await send('lead-remove',{email:b.dataset.email}))say('Removed from leadership.');return;}
    if(act==='join'){if(await send('join',{id,slot:Number(b.dataset.slot)}))say('You are on the run.');return;}
    if(act==='leave'){if(await send('leave',{id}))say('You have left the run.');return;}
    if(act==='place'){await send('place',{id,leg:Number(b.dataset.leg),box:Number(b.dataset.box),on:b.dataset.on==='1'});return;}
    if(act==='finish'){const v=root.querySelector('[data-id="actual"]')?.value,act2=board.runs.find(r=>r.id===id)?.kind==='activity';if(await send('finish',{id,...(act2?{actual:0}:v===''||v===undefined?{}:{actual:Number(v)})}))say('Finished. It is in the pay list for an org admin.');return;}
    if(act==='cancel'){if(await send('cancel',{id})){room=null;say('Run cancelled.');draw(true);}return;}
  });
  if(shipsUrl)fetch(shipsUrl).then(r=>r.ok?r.json():null).then(d=>{if(Array.isArray(d?.ships)){shipNames=d.ships.map(x=>x.name).sort((a,b)=>a.localeCompare(b));draw();}}).catch(()=>{});
  load();const timer=setInterval(()=>{if(document.visibilityState==='visible'&&root.offsetParent!==null)load();},pollMs);
  return {setDraft(d){draft=d;room=null;draw(true);if(!board)load();},refresh:load,stop(){clearInterval(timer);}};
}
globalThis.VoyagerOps={mount,engine};
})();
