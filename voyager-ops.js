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
const status=(run,now)=>run.state==='done'?['Finished','done']:run.start<=now?['Flying now','live']:run.start-now<=3600000?['Forming up','soon']:['Planned','later'];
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
const engine={containers,boxList,crewOf,share,status,when,routeText,placedScu,draftFrom};

// ---------- page ----------
// options: apiUrl; who() -> {name, device} or null when the visitor has not chosen their card; onNeedCard() opens the card
// finder; onPlan() opens the Freight planner; draft (see draftFrom) shows the "post this run" card straight away.
function mount(root,{apiUrl='api/ops',who=()=>null,onNeedCard=null,onPlan=null,draft=null,pollMs=20000}={}){
  root.classList.add('vf','vo');
  root.innerHTML=`<p class="vf-warn" data-id="problem" role="alert" hidden></p><p class="vf-note" data-id="msg" role="status" style="font-size:13px;min-height:18px"></p><div data-id="body" style="display:flex;flex-direction:column;gap:16px"></div>`;
  const $=id=>root.querySelector('[data-id="'+id+'"]');
  let board=null,room=null,busy=false,last='',start=0,loaders=2,escorts=0;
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
    return `<article class="vf-card vo-run"><div class="vf-rhead"><div style="display:flex;flex-direction:column;gap:8px;min-width:0"><span class="vf-tag${kind==='live'?' vf-sell':''}" style="align-self:flex-start">${label}</span><h4>${esc(run.legs.map(l=>l.c).join(' then '))}</h4><span style="color:var(--vf-body)">${esc(routeText(run))}</span></div>
<span style="text-align:right"><b class="vf-num" style="font-size:24px;color:var(--vf-amber)">${fmt(run.state==='done'&&run.actual!==null?run.actual:run.planned)}</b><br><span class="vf-note">aUEC ${run.state==='done'?'earned':'planned'} · about ${run.mins} min</span></span></div>
<div style="display:flex;flex-wrap:wrap;gap:8px"><span class="vf-chip">${esc(run.ship)} · ${fmt(run.cap)} SCU</span><span class="vf-chip">${esc(when(run,now))}</span><span class="vf-chip">Even split · ${n?fmt(share(run))+' each':'no crew yet'}</span>${open&&run.state==='open'?`<span class="vf-chip" style="border-color:var(--vf-amber);color:var(--vf-amber)">${open} slot${open===1?'':'s'} open</span>`:''}</div>
${slotsHtml(run,m)}
<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><button class="vf-btn${mine(run,m)?' vf-pri':''}" type="button" data-act="room" data-id-run="${esc(run.id)}">Open run room</button>${mine(run,m)&&!owner(run,m)&&run.state==='open'?`<button class="vf-btn" type="button" data-act="leave" data-id-run="${esc(run.id)}">Leave run</button>`:''}<span class="vf-note">Posted by ${esc(run.by)}</span></div></article>`;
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
  function ledgerCard(){
    const rows=board.ledger?.rows||[],top=Math.max(1,...rows.map(r=>Math.abs(r.share)));
    return `<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><h4>Org ledger · this week</h4>${rows.length?rows.map((r,i)=>`<div style="display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;gap:10px"><b style="font-weight:600">${i+1} · ${esc(r.name)}</b><span class="vf-note" style="font-size:13px">${fmt(r.share)} aUEC · ${r.runs} run${r.runs===1?'':'s'}</span></div><div class="vf-bar"><i style="width:${Math.max(2,Math.abs(r.share)/top*100)}%;background:${i?'var(--vf-accent)':'var(--vf-amber)'}"></i></div></div>`).join(''):'<p class="vf-note" style="font-size:13px">No finished runs yet this week. When a pilot finishes a run, each crew member\'s share is added here.</p>'}
<p class="vf-note">Shares are an even split of the profit the pilot entered when finishing the run. The week starts on Monday (UTC).</p></section>`;
  }
  function roomHtml(run,now,m){
    const crew=mine(run,m),own=owner(run,m),open=run.state==='open',[label,kind]=status(run,now);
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
${crew&&!own&&open?`<button class="vf-btn" type="button" data-act="leave" data-id-run="${esc(run.id)}">Leave run</button>`:''}</section>
${own&&open?`<section class="vf-card" style="display:flex;flex-direction:column;gap:12px"><h4>Finish the run</h4><label style="display:flex;flex-direction:column;gap:6px"><span class="vf-lab">Profit you really made (aUEC)</span><input class="vf-fld" data-id="actual" type="number" inputmode="numeric" placeholder="${run.planned}"></label><p class="vf-note" style="font-size:13px">Leave it empty to use the planned profit. Each crew member's share goes on the org ledger.</p>
<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="vf-btn vf-pri" type="button" data-act="finish">Finish and log</button><button class="vf-btn" type="button" data-act="cancel">Cancel run</button></div></section>`:''}
${run.state==='done'?`<section class="vf-card"><h4>Finished</h4><p style="color:var(--vf-body)">${fmt(run.actual??run.planned)} aUEC, ${fmt(share(run))} each.</p></section>`:''}</div></div>`;
  }
  function draw(force){
    if(!board)return;const sig=JSON.stringify([board.runs,board.ledger,room,!!draft,me()?.name||'']);if(!force&&sig===last)return;
    if(!force&&root.contains(document.activeElement)&&/^(INPUT|SELECT)$/.test(document.activeElement.tagName)&&document.activeElement.dataset.act!=='step')return; // do not redraw under someone typing
    last=sig;const now=Date.now(),m=me(),run=room&&board.runs.find(r=>r.id===room);
    if(room&&!run){room=null;say('That run is no longer on the board.');}
    if(run){$('body').innerHTML=roomHtml(run,now,m);return;}
    const open=board.runs.filter(r=>r.state==='open'),done=board.runs.filter(r=>r.state==='done'),slots=open.reduce((a,r)=>a+r.slots.filter(s=>!s.name).length,0);
    $('body').innerHTML=`<div class="vf-rhead"><h3>Org operations board</h3><span class="vf-note" style="font-size:13px">${open.length} run${open.length===1?'':'s'} open · ${slots} crew slot${slots===1?'':'s'} free</span></div>
${m?'':`<div class="vf-card" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between"><span style="color:var(--vf-body)">Find your Voyager card to post a run or join a crew. The board shows your card name.</span>${onNeedCard?'<button class="vf-btn" type="button" data-act="card">Find my card</button>':''}</div>`}
${draft?draftCard(m):`<div class="vf-card" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between"><span style="color:var(--vf-body)">Plan a route in Freight, then press <b style="color:var(--vf-text)">Post to org</b> on it to put it on this board.</span>${onPlan?'<button class="vf-btn" type="button" data-act="plan">Open Freight</button>':''}</div>`}
<div class="vf-plan"><div style="flex:999 1 420px;min-width:0;display:flex;flex-direction:column;gap:12px">${open.length?open.map(r=>runCard(r,now,m)).join(''):'<div class="vf-card" style="color:var(--vf-body)">No runs on the board right now. Be the first to post one.</div>'}${done.length?'<span class="vf-lab">Just finished</span>'+done.map(r=>runCard(r,now,m)).join(''):''}</div>
<div style="flex:1 1 280px;min-width:0">${ledgerCard()}</div></div>`;
  }
  async function load(){
    try{const r=await fetch(apiUrl,{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);const d=await r.json();if(!Array.isArray(d?.runs))throw new Error('Unexpected board');board=d;$('problem').hidden=true;draw();}
    catch{if(!board){const p=$('problem');p.hidden=false;p.textContent='The operations board could not be loaded. Check your connection; it will try again shortly.';}}
  }
  async function send(action,extra={}){
    const m=me();if(!m){say('Find your card first.');onNeedCard?.();return false;}if(busy)return false;busy=true;say('');
    try{const r=await fetch(apiUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,name:m.name,device:m.device,...extra})}),d=await r.json().catch(()=>({}));
      if(!r.ok){say(d.message||'That did not go through. Try again.');if(r.status===404||r.status===409)load();return false;}
      board=d;draw(true);return d;}
    catch{say('That did not go through. Check your connection and try again.');return false;}finally{busy=false;}
  }
  root.addEventListener('change',e=>{const t=e.target;if(t.dataset.id==='dStart')start=Number(t.value)||0;else if(t.dataset.id==='dLoaders')loaders=Number(t.value)||0;else if(t.dataset.id==='dEscorts')escorts=Number(t.value)||0;
    else if(t.dataset.act==='step'&&room)send('step',{id:room,step:Number(t.dataset.step),on:t.checked}).then(ok=>{if(!ok)draw(true);});});
  root.addEventListener('click',async e=>{const b=e.target.closest('button[data-act]');if(!b)return;const act=b.dataset.act,id=b.dataset.idRun||room;
    if(act==='card'){onNeedCard?.();return;}if(act==='plan'){onPlan?.();return;}
    if(act==='room'){room=id;say('');draw(true);root.scrollIntoView({block:'start'});return;}if(act==='back'){room=null;say('');draw(true);return;}
    if(act==='discard'){draft=null;draw(true);return;}
    if(act==='post'&&draft){const {show,...body}=draft;const d=await send('post',{...body,start:Date.now()+start*60000,loaders,escorts});if(d){draft=null;room=d.id||null;say('Your run is on the board.');draw(true);}return;}
    if(act==='join'){if(await send('join',{id,slot:Number(b.dataset.slot)}))say('You are on the run.');return;}
    if(act==='leave'){if(await send('leave',{id}))say('You have left the run.');return;}
    if(act==='place'){await send('place',{id,leg:Number(b.dataset.leg),box:Number(b.dataset.box),on:b.dataset.on==='1'});return;}
    if(act==='finish'){const v=root.querySelector('[data-id="actual"]')?.value;if(await send('finish',{id,...(v===''||v===undefined?{}:{actual:Number(v)})}))say('Run finished and logged.');return;}
    if(act==='cancel'){if(await send('cancel',{id})){room=null;say('Run cancelled.');draw(true);}return;}
  });
  load();const timer=setInterval(()=>{if(document.visibilityState==='visible'&&root.offsetParent!==null)load();},pollMs);
  return {setDraft(d){draft=d;room=null;draw(true);if(!board)load();},refresh:load,stop(){clearInterval(timer);}};
}
globalThis.VoyagerOps={mount,engine};
})();
