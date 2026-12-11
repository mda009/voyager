// Voyager Operations: the org operations board (3.6.0). Members post a hauling run planned in Voyager Freight, others join
// a crew slot, and the crew ticks off the shared load plan and the run's steps together. The Worker keeps everything in two
// KV entries: 'ops' (the runs) and 'ops-ledger' (finished runs this week).
//
// Who is who: the same honour system as viewer requests. A member is the name on their Voyager card plus a random id kept
// in their browser; there is no sign-in, so the id is what proves "this is the same browser that joined". Ids and network
// hashes never leave the Worker.
//
// No free text is stored. A run is built from terminal ids, commodity names and prices looked up in the Freight price
// file on the server, a ship name checked against the ship list, and numbers. Names are the card name, cleaned.

export const BOX_SIZES=[32,24,16,8,4,2,1];
// The fewest standard containers for a load, largest first, using only sizes the ship can carry (same as the Freight page).
export function containers(q,box=16){const out=[];let left=Math.max(0,Math.floor(Number(q)||0));for(const size of BOX_SIZES){if(size>box)continue;const n=Math.floor(left/size);if(n){out.push([size,n]);left-=n*size;}}return out;}
export const boxCount=(q,box)=>containers(q,box).reduce((a,[,n])=>a+n,0);

export const OPS_MAX_RUNS=40,OPS_OPEN_PER_DEVICE=2,OPS_POSTS_PER_NETWORK=10,OPS_OPEN_MS=12*3600000,OPS_DONE_MS=2*3600000,OPS_AHEAD_MS=7*86400000;
const clean=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const int=(v,lo,hi)=>{const n=Math.floor(Number(v));return Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):lo;};
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();

// Runs still worth showing: open ones until 12 h after their start, finished ones for 2 h.
export const liveRuns=(list,now=Date.now())=>(Array.isArray(list)?list:[]).filter(r=>r&&(r.state==='done'?now-(r.doneAt||0)<OPS_DONE_MS:now-r.start<OPS_OPEN_MS));

// Turns what the page sent into a run, or returns {error}. freight = the Freight price file ({terminals, prices});
// ships = the ship list ({ships:[{name,scu,box}]}) or null.
export function buildRun(body,freight,ships,now=Date.now()){
  const term=new Map((freight?.terminals||[]).map(t=>[t.id,t]));if(!term.size)return {error:'Prices are not loaded yet. Try again in a few minutes.'};
  const legsIn=Array.isArray(body?.legs)?body.legs:[];if(legsIn.length<1||legsIn.length>2)return {error:'A run has one or two trades.'};
  const shipName=clean(body?.ship,40),known=(ships?.ships||[]).find(s=>s.name===shipName);
  if(!shipName||(!known&&!/^[A-Za-z0-9 .'-]{1,40}$/.test(shipName)))return {error:'Choose a ship in the planner first.'};
  const cap=int(body?.cap,1,20000),box=BOX_SIZES.includes(Number(body?.box))?Number(body.box):known?.box&&BOX_SIZES.includes(known.box)?known.box:16,legs=[];
  for(const l of legsIn){
    const from=term.get(Number(l?.from)),to=term.get(Number(l?.to)),c=String(l?.c??'');if(!from||!to||from.id===to.id)return {error:'That route is not in the price list any more. Plan it again.'};
    const b=(freight.prices||[]).find(p=>p.t===from.id&&p.c===c&&p.buy>0),s=(freight.prices||[]).find(p=>p.t===to.id&&p.c===c&&p.sell>0);
    if(!b||!s)return {error:'That route is not in the price list any more. Plan it again.'};
    const q=int(l?.q,1,cap);legs.push({c:b.c,q,buy:b.buy,sell:s.sell,from:{id:from.id,name:from.name,body:from.body},to:{id:to.id,name:to.name,body:to.body}});
  }
  const start=Number(body?.start)||now;if(start<now-10*60000||start>now+OPS_AHEAD_MS)return {error:'Pick a start time within the next week.'};
  const spend=legs.reduce((a,l)=>a+l.q*l.buy,0),planned=legs.reduce((a,l)=>a+l.q*l.sell,0)-spend;
  const slots=[{role:'Pilot'},...Array.from({length:int(body?.loaders,0,4)},()=>({role:'Loader'})),...Array.from({length:int(body?.escorts,0,3)},()=>({role:'Escort'}))].map(s=>({...s,name:'',dev:''}));
  return {run:{ship:shipName,cap,box,legs,start:Math.max(start,now),mins:int(body?.mins,1,1000),spend,planned,slots,placed:legs.map(()=>({})),steps:legs.flatMap(()=>[false,false]),state:'open'}};
}

// What everyone may see of a run: no device ids, no network hashes.
export function publicRun(r){
  return {id:r.id,kind:r.kind||'run',type:r.type||'',by:r.by,at:r.at,start:r.start,ship:r.ship,cap:r.cap,box:r.box,legs:r.legs,mins:r.mins,spend:r.spend,planned:r.planned,state:r.state,doneAt:r.doneAt||0,actual:r.actual??null,
    slots:r.slots.map(s=>({role:s.role,name:s.name})),placed:r.placed,steps:r.steps};
}
export const weekOf=(now=Date.now())=>{const d=new Date(now),day=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-day);return d.toISOString().slice(0,10);}; // the Monday, UTC
export function publicLedger(ledger,now=Date.now()){
  const rows=ledger?.week===weekOf(now)?Object.values(ledger.rows||{}):[];
  return {week:weekOf(now),rows:rows.sort((a,b)=>b.share-a.share||b.runs-a.runs||a.name.localeCompare(b.name)).slice(0,10)};
}

// One change to the list of runs. who = {name, dev, net}. Returns {runs, ledger?, id?} or {error, status}.
export function applyAction(runs,ledger,action,body,who,ctx,now=Date.now()){
  const no=(error,status=400)=>({error,status}),mine=s=>s.dev===who.dev;
  if(action==='post'||action==='activity'){
    if(action==='activity'&&!ACTIVITIES[String(body?.type||'')])return no('Choose one of the listed activities.');
    if(runs.filter(r=>r.state==='open'&&r.dev===who.dev).length>=OPS_OPEN_PER_DEVICE)return no('You already have '+OPS_OPEN_PER_DEVICE+' runs open. Finish or cancel one first.',409);
    if(runs.filter(r=>r.net===who.net&&now-r.at<86400000).length>=OPS_POSTS_PER_NETWORK)return no('Too many runs posted from this network today.',429);
    if(runs.filter(r=>r.state==='open').length>=OPS_MAX_RUNS)return no('The board is full. Try again when a run finishes.',409);
    const built=action==='activity'?buildActivity(body,now):buildRun(body,ctx.freight,ctx.ships,now);if(built.error)return no(built.error);
    const run={...built.run,id:ctx.id,by:who.name,dev:who.dev,net:who.net,at:now};run.slots[0]={...run.slots[0],name:who.name,dev:who.dev,at:now};
    return {runs:[...runs,run],id:run.id};
  }
  const i=runs.findIndex(r=>r.id===String(body?.id||''));if(i<0)return no('That run is no longer on the board.',404);
  const run=structuredClone(runs[i]),out=()=>({runs:runs.map((r,k)=>k===i?run:r),id:run.id}),owner=run.dev===who.dev,crew=run.slots.some(mine);
  if(action==='cancel'){if(!owner&&!who.admin)return no('Only the member who posted a run, or an org admin, can cancel it.',403);return {runs:runs.filter((r,k)=>k!==i),id:run.id};}
  if(run.state!=='open')return no('That run is finished.',409);
  if(action==='join'){
    if(crew||run.slots.some(s=>s.name&&same(s.name,who.name)))return no('You are already on this run.',409);
    const k=int(body?.slot,0,run.slots.length-1);if(run.slots[k].name)return no('That slot has just been taken.',409);
    run.slots[k]={...run.slots[k],name:who.name,dev:who.dev,at:now};return out();
  }
  if(action==='leave'){
    if(owner)return no('You posted this run. Cancel it instead.',409);const k=run.slots.findIndex(mine);if(k<0)return no('You are not on this run.',409);
    run.slots[k]={...run.slots[k],name:'',dev:'',at:0};return out();
  }
  if(!crew)return no('Join the run first.',403);
  if(action==='place'){
    if(!run.legs.length)return no('This activity has no load plan.');const leg=int(body?.leg,0,run.legs.length-1),total=boxCount(run.legs[leg].q,run.box),b=int(body?.box,0,Math.max(0,total-1)),key=String(b),was=run.placed[leg][key];
    if(body?.on){if(was&&!same(was,who.name))return no('Someone has already placed that one.',409);run.placed[leg][key]=who.name;}
    else{if(was&&!same(was,who.name)&&!owner)return no('Only the member who placed it, or the pilot, can untick it.',403);delete run.placed[leg][key];}
    return out();
  }
  if(action==='step'){if(!run.steps.length)return no('This activity has no steps.');const k=int(body?.step,0,run.steps.length-1);run.steps[k]=!!body?.on;return out();}
  if(action==='finish'){
    if(!owner&&!who.admin)return no('Only the member who posted a run, or an org admin, can finish it.',403);
    const given=Number(body?.actual),actual=Number.isFinite(given)?Math.round(Math.min(1e11,Math.max(-1e11,given))):run.planned,names=run.slots.filter(s=>s.name).map(s=>s.name),share=Math.round(actual/Math.max(1,names.length));
    run.state='done';run.doneAt=now;run.actual=actual;run.steps=run.steps.map(()=>true);
    const week=weekOf(now),led=ledger?.week===week?structuredClone(ledger):{week,rows:{}};
    for(const name of names){const key=name.toLowerCase(),row=led.rows[key]||(led.rows[key]={name,runs:0,share:0});row.runs++;row.share+=share;}
    return {...out(),ledger:led,record:payRecord(run,now)};
  }
  return no('Not found.',404);
}

// ---------- activities (3.7.0): operations that are not a hauling run ----------
// A fixed list: what the activity is, the crew it wants and what it brings back. Nothing here is typed by members.
export const ACTIVITIES={
  apex:{name:'Apex valakkar hunt',roles:['Lead','Gunship','Ground team','Ground team','Ground team','Medic','Hauler'],yields:['Irradiated Valakkar Fang (Apex)','Irradiated Valakkar Pearl (Grade AAA)']},
  valakkar:{name:'Valakkar hunt',roles:['Lead','Ground team','Ground team','Medic'],yields:['Irradiated Valakkar Fang (Adult)','Irradiated Valakkar Fang (Juvenile)','Irradiated Valakkar Pearl (Grade AA)']},
  hangar:{name:'Executive hangar run',roles:['Lead','Entry team','Entry team','Overwatch','Extraction pilot'],yields:['DCHS-05 Comp-Board','Tevarin War Service Marker (Pristine)']},
  strike:{name:'Tactical Strike Group',roles:['Lead','Pilot','Assault','Assault','Assault','Engineer','Medic'],yields:['MG Scrip']},
  favor:{name:'Wikelo favour runs',roles:['Lead','Runner','Runner'],yields:['Wikelo Favor']},
  mining:{name:'Mining run',roles:['Lead','Laser','Laser','Hauler'],yields:['Carinite','Carinite (Pure)']},
  bounty:{name:'Bounty and ace pilots',roles:['Lead','Pilot','Pilot','Gunner'],yields:['Ace Interceptor Helmet']},
  olp:{name:'OLP and Hathor loot run',roles:['Lead','Pilot','Ground team','Ground team','Ground team','Engineer'],yields:[]},
  recomb:{name:'Recombinant run',roles:['Lead','Pilot','Ground team','Ground team','Medic'],yields:[]}};
// Items a crew may log as loot without an admin: everything the activities bring back, plus the usual Wikelo hand-ins.
export const LOOT_ITEMS=[...new Set([...Object.values(ACTIVITIES).flatMap(a=>a.yields),'Irradiated Kopion Horn','Polaris Bit','ASD Secure Drive','Government Cartography Agency Medal (Pristine)','UEE 6th Platoon Medal (Pristine)','Vanduul Plating','Vanduul Metal','Yormandi Eye','Large Artifact Fragment (Pristine)','Recombinant','Quantainium','aUEC'])].sort();
export function buildActivity(body,now=Date.now()){
  const type=String(body?.type||''),a=ACTIVITIES[type];if(!a)return {error:'Choose one of the listed activities.'};
  const start=Number(body?.start)||now;if(start<now-10*60000||start>now+OPS_AHEAD_MS)return {error:'Pick a start time within the next week.'};
  return {run:{kind:'activity',type,ship:'',cap:0,box:16,legs:[],start:Math.max(start,now),mins:0,spend:0,planned:0,slots:a.roles.map(role=>({role,name:'',dev:'',at:0})),placed:[],steps:[],state:'open'}};
}
// ---------- the org: admins and officers, the goal and what members hold (KV 'ops-org') ----------
// The org admin is whoever holds the admin key (the Worker secret OPS_ADMIN_KEY, or the Voyager Flight key when that is
// not set), or signed in with the admin's email address. Leadership signs in by email too (see the sign-in section below).
export const emptyOrg=()=>({officers:[],requests:[],leads:[],goals:[],stock:{},fleet:[],bank:[],scale:{...DEFAULT_SCALE}});
// An org saved before 3.8.0 had one goal; it becomes the first of the list.
export function loadOrg(raw){const o={...emptyOrg(),...(raw||{})};if(o.goal){if(!o.goals.length)o.goals=[{id:'g1',...o.goal}];}delete o.goal;return o;}
export const GOALS_MAX=6,FLEET_PER_MEMBER=12,BANK_KEEP=200,BANK_KINDS=['Deposit','Withdrawal','Purchase','Correction'];
const goalItems=org=>new Set((org.goals||[]).flatMap(g=>g.recipe.map(r=>r[0])));
const bankAdd=(org,kind,amount,by,now)=>{const balance=(org.bank[org.bank.length-1]?.balance||0)+amount;org.bank=[...org.bank,{at:now,by,kind,amount,balance}].slice(-BANK_KEEP);};
export const DEFAULT_SCALE={Lead:1.5,Pilot:1.25,Gunship:1.25,'Extraction pilot':1.25};
const weightOf=(scale,role)=>{const w=Number(scale?.[role]);return w>=0.5&&w<=3?w:1;};
const cleanScale=raw=>{const out={};for(const [k,v] of Object.entries(raw&&typeof raw==='object'?raw:{}).slice(0,24)){const role=clean(k,24),w=Math.round(Number(v)*4)/4;if(role&&w>=0.5&&w<=3)out[role]=w;}return out;};
export function publicOrg(org,now=Date.now()){
  const stock={};for(const [item,rows] of Object.entries(org.stock||{}))stock[item]=rows.filter(r=>r.n>0).map(r=>({name:r.name,n:r.n}));
  const fleet={};for(const f of org.fleet||[])(fleet[f.ship]||(fleet[f.ship]=[])).push(f.name);
  return {goals:org.goals||[],stock,fleet,scale:org.scale||{...DEFAULT_SCALE},officers:(org.leads||[]).map(l=>l.name)};
}
// One change to the org. who = {name, dev, admin (key holder or officer), keyAdmin (key holder)}. body.name is always the
// member's own card name, so a goal's name is body.title and another member is body.target.
export function applyOrg(org,action,body,who,now=Date.now()){
  const no=(error,status=400)=>({error,status}),next=structuredClone(org),ok=()=>({org:next});
  if(action==='hold'){ // a member records how many of a goal item they are holding
    const item=String(body?.item||'');if(!goalItems(next).has(item))return no('That item is not in an org goal.');
    const n=int(body?.n,0,9999),rows=(next.stock[item]||[]).filter(r=>r.dev!==who.dev&&!same(r.name,who.name));if(n>0)rows.push({name:who.name,dev:who.dev,n,at:now});
    if(rows.length>60)return no('Too many members are listed for that item.',409);next.stock[item]=rows;return ok();
  }
  if(action==='fleet-add'||action==='fleet-remove'){ // a member lists the ships they own; names come from the Freight ship list
    const ship=String(body?.ship||''),mine=f=>f.dev===who.dev||same(f.name,who.name);
    if(action==='fleet-remove'){next.fleet=next.fleet.filter(f=>!(mine(f)&&f.ship===ship));return ok();}
    if(!(body?.known||[]).includes(ship))return no('Choose a ship from the list.');if(next.fleet.some(f=>mine(f)&&f.ship===ship))return no('That ship is already on your list.',409);
    if(next.fleet.filter(mine).length>=FLEET_PER_MEMBER)return no('You can list up to '+FLEET_PER_MEMBER+' ships.',409);if(next.fleet.length>=600)return no('The fleet list is full.',409);
    next.fleet=[...next.fleet,{name:who.name,dev:who.dev,ship,at:now}];return ok();
  }
  if(action==='bank'){
    if(!who.admin)return no('Only org leadership can record a bank transaction.',403);const kind=BANK_KINDS.includes(body?.kind)?body.kind:'',raw=int(body?.amount,-1e11,1e11),amount=kind==='Correction'?raw:kind==='Deposit'?Math.abs(raw):-Math.abs(raw);
    if(!kind||!amount)return no('Choose what it was and enter an amount.');bankAdd(next,kind,amount,who.name,now);return ok();
  }
  if(action==='goal'||action==='goal-clear'||action==='scale'){
    if(!who.admin)return no('Only an org admin or officer can do that.',403);
    const prune=()=>{const keep=goalItems(next);for(const item of Object.keys(next.stock))if(!keep.has(item))delete next.stock[item];};
    if(action==='goal-clear'){next.goals=next.goals.filter(g=>g.id!==String(body?.id||''));prune();return ok();}
    if(action==='scale'){next.scale={...DEFAULT_SCALE,...cleanScale(body?.scale)};return ok();}
    const name=clean(body?.title,48),recipe=[];for(const row of Array.isArray(body?.recipe)?body.recipe.slice(0,16):[]){const item=clean(row?.[0],60),n=int(row?.[1],1,9999);if(item&&!recipe.some(r=>r[0]===item))recipe.push([item,n]);}
    if(!name||!recipe.length)return no('A goal needs a name and at least one item.');
    const id=String(body?.id||''),at=next.goals.findIndex(g=>g.id===id),goal={id:at>=0?id:'g'+now.toString(36),name,recipe,by:who.name,at:now};
    if(at>=0)next.goals[at]=goal;else{if(next.goals.length>=GOALS_MAX)return no('There are already '+GOALS_MAX+' goals. Clear one first.',409);next.goals.push(goal);}
    prune();return ok();
  }
  return no('Not found.',404);
}
// ---------- pay (KV 'ops-pay'): what each member is owed for a finished operation ----------
// Voyager never moves credits. An admin works out the sheet here and sends each payment in the game, then marks it sent;
// the member says whether it arrived.
export const PAY_RULES=['even','role','both'],PAY_KEEP=60;
export function payRecord(run,now=Date.now()){
  const begin=Math.min(run.start,now),total=Math.max(1,Math.round((now-begin)/60000));
  return {id:run.id,title:run.kind==='activity'?(ACTIVITIES[run.type]?.name||'Activity'):run.legs.map(l=>l.c).join(' then '),kind:run.kind||'run',doneAt:now,mins:total,suggested:run.kind==='activity'?0:Math.max(0,run.actual??run.planned),
    crew:run.slots.filter(s=>s.name).map(s=>({name:s.name,dev:s.dev,role:s.role,mins:Math.min(total,Math.max(1,Math.round((now-Math.max(begin,s.at||begin))/60000)))})),loot:{},sheet:null};
}
// The sums. proceeds less costs (repaid in full first), less the treasury cut, shared by rule; amounts are whole aUEC.
export function paySheet(record,input,scale){
  const rule=PAY_RULES.includes(input?.rule)?input.rule:'both',cutPct=int(input?.cut,0,50),proceeds=int(input?.proceeds,0,1e11),weights={...scale,...cleanScale(input?.weights)};
  const costs=record.crew.map(c=>int(input?.costs?.[c.name],0,1e10)),costSum=costs.reduce((a,v)=>a+v,0);
  if(costSum>proceeds)return {error:'The costs to repay are more than the proceeds.'};
  const net=proceeds-costSum,cut=Math.floor(net*cutPct/100),pool=net-cut,longest=Math.max(1,...record.crew.map(c=>c.mins));
  const shares=record.crew.map(c=>rule==='even'?1:weightOf(weights,c.role)*(rule==='both'?c.mins/longest:1)),total=shares.reduce((a,v)=>a+v,0)||1;
  const lines=record.crew.map((c,i)=>({name:c.name,role:c.role,mins:c.mins,weight:weightOf(weights,c.role),share:Math.floor(pool*shares[i]/total),cost:costs[i],amount:Math.floor(pool*shares[i]/total)+costs[i],sent:false,state:''}));
  return {sheet:{rule,cut:cutPct,proceeds,costs:costSum,treasury:cut+(pool-lines.reduce((a,l)=>a+l.share,0)),pool,lines}};
}
export function applyPay(records,org,action,body,who,now=Date.now()){
  const no=(error,status=400)=>({error,status}),i=records.findIndex(r=>r.id===String(body?.rec||''));if(i<0)return no('That operation is no longer in the pay list.',404);
  const rec=structuredClone(records[i]),out=()=>({records:records.map((r,k)=>k===i?rec:r)});
  if(action==='pay-open'){
    if(!who.admin)return no('Only an org admin or officer can set pay.',403);const built=paySheet(rec,body,org.scale);if(built.error)return no(built.error);
    for(const l of built.sheet.lines){const was=rec.sheet?.lines.find(x=>same(x.name,l.name));if(was&&was.amount===l.amount){l.sent=was.sent;l.state=was.state;}}
    const delta=built.sheet.treasury-(rec.sheet?.treasury||0);rec.sheet={...built.sheet,by:who.name,at:now};return {...out(),treasury:delta,title:rec.title};
  }
  if(action==='loot'){ // what the operation brought back: the crew logs listed items; leadership may name any item
    const onIt=rec.crew.some(c=>c.dev===who.dev);if(!onIt&&!who.admin)return no('Only the crew of that operation, or org leadership, can log its loot.',403);
    const loot={};for(const row of Array.isArray(body?.items)?body.items.slice(0,24):[]){const item=clean(row?.[0],60),n=int(row?.[1],0,999999);if(!item||!n)continue;if(!who.admin&&!LOOT_ITEMS.includes(item)&&!(body?.known||[]).includes(item))return no('"'+item+'" is not on the loot list. Ask leadership to add it.');loot[item]=n;}
    rec.loot=loot;rec.lootBy=who.name;return out();
  }
  if(!rec.sheet)return no('Pay has not been worked out for that operation yet.',409);
  const line=name=>rec.sheet.lines.find(l=>same(l.name,name));
  if(action==='pay-sent'){if(!who.admin)return no('Only an org admin or officer can mark a payment.',403);const l=line(clean(body?.target,60));if(!l)return no('That member is not on the sheet.',404);l.sent=!!body?.on;if(!l.sent)l.state='';return out();}
  if(action==='pay-confirm'){
    const me=rec.crew.find(c=>c.dev===who.dev),l=me&&line(me.name);if(!l)return no('You were not on that operation.',403);
    if(!l.sent)return no('That payment has not been marked as sent yet.',409);l.state=body?.state==='flag'?'flag':'ok';return out();
  }
  return no('Not found.',404);
}
// What one visitor may see of the pay list: an admin sees every sheet, a member only their own line.
export function payView(records,who){
  return records.map(r=>{const me=r.crew.find(c=>c.dev===who.dev);if(!who.admin&&!me)return null;
    const crew=r.crew.map(c=>({name:c.name,role:c.role,mins:c.mins})),base={id:r.id,title:r.title,kind:r.kind,doneAt:r.doneAt,mins:r.mins,suggested:r.suggested,loot:r.loot||{},lootBy:r.lootBy||''};
    if(who.admin)return {...base,crew,sheet:r.sheet,mine:me?.name||''};
    const l=r.sheet?.lines.find(x=>same(x.name,me.name));return {...base,mine:me.name,sheet:r.sheet?{rule:r.sheet.rule,lines:l?[l]:[]}:null};}).filter(Boolean).sort((a,b)=>b.doneAt-a.doneAt);
}

// ---------- the roster (KV 'ops-roster'): what each member has done, for ranks and specialisations ----------
// One row per member: operations finished, minutes on them and how many in each role. Leadership sees every row, a member their own.
export const SPECIALISATIONS={Medic:'Medic',Hauler:'Hauler',Laser:'Miner',Engineer:'Engineer','Ground team':'Infantry',Assault:'Infantry','Entry team':'CQB Expert',Overwatch:'QRF',Pilot:'Fighter Pilot',Gunship:'Fighter Pilot','Extraction pilot':'Fighter Pilot',Gunner:'Fighter Pilot'};
export function rosterAdd(roster,record){
  const next=structuredClone(roster&&typeof roster==='object'?roster:{});
  for(const c of record.crew){const key=c.name.toLowerCase(),row=next[key]||(next[key]={name:c.name,dev:c.dev,ops:0,mins:0,roles:{},last:0});row.name=c.name;row.dev=c.dev;row.ops++;row.mins+=c.mins;row.roles[c.role]=(row.roles[c.role]||0)+1;row.last=record.doneAt;}
  const keys=Object.keys(next);if(keys.length>500)for(const k of keys.sort((a,b)=>next[a].last-next[b].last).slice(0,keys.length-500))delete next[k];
  return next;
}
export function rosterView(roster,who){
  const rows=Object.values(roster||{}).filter(r=>who.admin||r.dev===who.dev).map(r=>{const spec={};for(const [role,n] of Object.entries(r.roles)){const s=SPECIALISATIONS[role];if(s)spec[s]=(spec[s]||0)+n;}return {name:r.name,ops:r.ops,mins:r.mins,roles:r.roles,spec,last:r.last};});
  return rows.sort((a,b)=>b.ops-a.ops||a.name.localeCompare(b.name)).slice(0,200);
}
// ---------- Discord: one line in the org's channel when something happens (optional) ----------
// Off unless the Worker secret DISCORD_WEBHOOK holds a Discord webhook address. Nobody is pinged and nothing is read back.
const plain=t=>String(t).replace(/[`*_~|@#<>\\]/g,'').slice(0,160);
export function discordLine(action,result,body,who,site){
  const run=result.runs?.find(r=>r.id===result.id),link=site?' '+site+'/#ops':'';
  if(action==='post'&&run)return '**New run:** '+plain(run.legs.map(l=>l.c).join(' then '))+' with '+plain(who.name)+' · '+(run.slots.length-1)+' crew slots open.'+link;
  if(action==='activity'&&run)return '**New operation:** '+plain(ACTIVITIES[run.type]?.name||'Operation')+', led by '+plain(who.name)+' · '+(run.slots.length-1)+' crew slots open.'+link;
  if(action==='finish'&&result.record)return '**Finished:** '+plain(result.record.title)+' · '+result.record.crew.length+' on it for '+result.record.mins+' min.'+link;
  if(action==='goal'&&result.org)return '**Org goal set:** '+plain(clean(body?.title,48))+'. Log what you hold on the board.'+link;
  return '';
}
export async function discordSend(env,text,fetcher=fetch){
  const url=String(env.DISCORD_WEBHOOK||'');if(!text||!/^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(url))return false;
  try{const r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({content:text.slice(0,600),allowed_mentions:{parse:[]}}),signal:AbortSignal.timeout(4000)});return !!r.ok;}catch{return false;}
}
// ---------- the org record (KV 'ops-history'): operations from before the board, brought in from the Discord ledger ----------
// Entries are typed in or pasted by the org admin (the key holder), so their text is the admin's own; it is still cleaned.
// Names of who took part are shown to leadership only. Everyone with a card sees the totals.
export const HISTORY_KEEP=600;
export async function historyEntry(raw,now=Date.now()){
  const at=Number(raw?.at)||Date.parse(String(raw?.date||''));if(!(at>Date.UTC(2020,0,1)&&at<=now+86400000))return null;
  const type=ACTIVITIES[String(raw?.type||'')]?String(raw.type):'other',title=clean(raw?.title,60)||(ACTIVITIES[type]?.name||'Operation'),crew=[];
  for(const n of Array.isArray(raw?.crew)?raw.crew.slice(0,30):[]){const name=clean(n,40);if(name&&!crew.some(c=>same(c,name)))crew.push(name);}
  const loot={};for(const [k,v] of Object.entries(raw?.loot&&typeof raw.loot==='object'?raw.loot:{}).slice(0,16)){const item=clean(k,60),n=int(v,0,999999);if(item&&n)loot[item]=n;}
  const note=clean(raw?.note,240),id=(await sha([at,type,title,crew.join(','),JSON.stringify(loot)].join('|'))).slice(0,16);
  return {id,at,type,title,crew,loot,note,src:clean(raw?.src,24)||'import'};
}
// Totals over the imported entries and the operations finished on the board. Names appear only for leadership.
export function orgRecord(history,records,roster,who){
  const all=[...(history||[]).map(e=>({id:e.id,at:e.at,title:e.title,crew:e.crew,loot:e.loot,note:e.note,src:e.src})),...(records||[]).map(r=>({id:r.id,at:r.doneAt,title:r.title,crew:r.crew.map(c=>c.name),loot:r.loot||{},note:'',src:'board'}))].sort((a,b)=>b.at-a.at);
  const loot={},byType={},byMonth={},people=new Set(),times={};
  for(const e of all){byType[e.title]=(byType[e.title]||0)+1;const m=new Date(e.at).toISOString().slice(0,7);byMonth[m]=(byMonth[m]||0)+1;for(const [k,n] of Object.entries(e.loot))loot[k]=(loot[k]||0)+n;for(const c of e.crew){const key=c.toLowerCase();people.add(key);times[key]=times[key]||{name:c,ops:0};times[key].ops++;}}
  const mine=times[String(who.name||'').toLowerCase()]?.ops||0;
  return {ops:all.length,people:people.size,loot,byType,byMonth:Object.entries(byMonth).sort(),first:all.length?all[all.length-1].at:0,mine,
    ...(who.admin?{entries:all.slice(0,300),turnout:Object.values(times).sort((a,b)=>b.ops-a.ops||a.name.localeCompare(b.name)).slice(0,60)}:{})};
}
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...extra}});

// ---------- the org's ship component inventory (KV 'ops-inventory') ----------
// Brought in by the org admin from the quartermaster's sheet; leadership keeps the counts. Members with a card see what the
// org holds (item, type, size, grade, class, count); who holds it, where, and who has claimed one are for leadership.
export const INV_MAX=400,INV_TYPES=['Cooler','Power plant','Shield generator','Quantum drive','Ordnance','Other'];
const invKey=r=>[r.item,r.size,r.grade,r.type,r.custodian,r.location].join('|').toLowerCase();
export function inventoryRow(raw){
  const item=clean(raw?.item,40);if(!item)return null;const type=INV_TYPES.find(t=>same(t,raw?.type))||'Other',g=String(raw?.grade||'').toUpperCase();
  const row={item,qty:int(raw?.qty,0,9999),size:int(raw?.size,0,12),grade:/^[A-D]$/.test(g)?g:'',cls:clean(raw?.cls??raw?.class,20),type,custodian:clean(raw?.custodian,40),location:clean(raw?.location,40),note:clean(raw?.note,200)};
  return {id:invKey(row),...row};
}
export function applyInventory(inv,action,body,who,now){
  const rows=Array.isArray(inv?.rows)?inv.rows:[],no=(error,status=400)=>({error,status}),done=next=>({inv:{rows:next.slice(0,INV_MAX),at:now,by:who.name}});
  if(action==='inv-import'){
    if(!who.keyAdmin)return no('Only the org admin can bring in an inventory.',403);const fresh=[];
    for(const raw of Array.isArray(body?.rows)?body.rows.slice(0,INV_MAX):[]){const r=inventoryRow(raw);if(!r)continue;const dup=fresh.find(x=>x.id===r.id);if(dup)dup.qty=Math.min(9999,dup.qty+r.qty);else fresh.push(r);}
    if(!fresh.length)return no('There were no inventory rows in that. Paste the whole file.');return done(fresh.sort((a,b)=>a.item.localeCompare(b.item)||a.size-b.size));
  }
  if(!who.admin)return no('Only org leadership can change the inventory.',403);const sorted=list=>list.slice().sort((a,b)=>a.item.localeCompare(b.item)||a.size-b.size);
  if(action==='inv-add'){ // a new line; the same component in the same place with the same custodian is added to the line already there
    const r=inventoryRow(body);if(!r)return no('Give the component a name.');const k=rows.findIndex(x=>x.id===r.id);
    if(k>=0){const next=rows.slice();next[k]={...rows[k],qty:Math.min(9999,rows[k].qty+r.qty),note:r.note||rows[k].note};return done(next);}
    if(rows.length>=INV_MAX)return no('The inventory is full at '+INV_MAX+' lines.',409);return done(sorted([...rows,r]));
  }
  const id=String(body?.id||''),i=rows.findIndex(r=>r.id===id);if(i<0)return no('That row is no longer in the inventory.',404);
  if(action==='inv-edit'){const r=inventoryRow(body);if(!r)return no('Give the component a name.');if(r.id!==id&&rows.some(x=>x.id===r.id))return no('There is already a line for that component in that place. Change that line instead.',409);
    const next=rows.slice();next[i]=r;return done(sorted(next));}
  if(action==='inv-remove')return done(rows.filter((r,k)=>k!==i));
  if(action==='inv-set'){const next=rows.slice();next[i]={...rows[i],qty:int(body?.qty,0,9999)};return done(next);}
  return no('Not found.',404);
}
export function inventoryView(inv,who){
  const rows=Array.isArray(inv?.rows)?inv.rows:[];
  return {at:inv?.at||0,rows:rows.map(r=>who.admin?r:{id:r.id,item:r.item,qty:r.qty,size:r.size,grade:r.grade,cls:r.cls,type:r.type})};
}

// ---------- the org's fleet register (KV 'ops-fleet-list') ----------
// Who owns which ships, kept by leadership (the admin can bring a whole list in at once). Members with a card see which
// ships the org has and how many; who owns them is for leadership. Separate from the ships members list themselves.
export const REG_MAX=1500,MY_REG_MAX=150;
export const myRegister=(reg,who)=>(Array.isArray(reg?.rows)?reg.rows:[]).filter(r=>same(r.owner,who.name)).map(r=>({ship:r.ship,n:r.n}));
export function registerRow(raw){
  const owner=clean(raw?.owner,40),ship=clean(raw?.ship,48);if(!owner||!ship)return null;
  return {id:(owner+'|'+ship).toLowerCase(),owner,ship,n:int(raw?.n??1,1,99),seen:clean(raw?.seen,24),note:clean(raw?.note,120)};
}
export function applyRegister(reg,action,body,who,now){
  const rows=Array.isArray(reg?.rows)?reg.rows:[],no=(error,status=400)=>({error,status}),sorted=list=>list.slice().sort((a,b)=>a.ship.localeCompare(b.ship)||a.owner.localeCompare(b.owner)),done=next=>({reg:{rows:sorted(next).slice(0,REG_MAX),at:now,by:who.name}});
  if(action==='reg-import'){
    if(!who.keyAdmin)return no('Only the org admin can bring in a fleet list.',403);const fresh=[];
    for(const raw of Array.isArray(body?.rows)?body.rows.slice(0,REG_MAX):[]){const r=registerRow(raw);if(!r)continue;const dup=fresh.find(x=>x.id===r.id);if(dup)dup.n=Math.min(99,dup.n+r.n);else fresh.push(r);}
    if(!fresh.length)return no('There were no fleet rows in that. Paste the whole file.');
    // body.keep: add to what is there, replacing only the owners named in the file; otherwise replace everything
    const named=new Set(fresh.map(r=>r.owner.toLowerCase()));return done(body?.keep?[...rows.filter(r=>!named.has(r.owner.toLowerCase())),...fresh]:fresh);
  }
  if(action==='reg-mine'){ // a member keeps their own entry from Voyager Hangar: their rows are replaced by this list (empty: taken off)
    const seen=new Date(now).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}),mine=[];
    for(const raw of Array.isArray(body?.ships)?body.ships.slice(0,MY_REG_MAX):[]){const r=registerRow({owner:who.name,ship:raw?.ship,n:raw?.n,seen,note:'Listed by the member'});if(!r)continue;const dup=mine.find(x=>x.id===r.id);if(dup)dup.n=Math.min(99,dup.n+r.n);else mine.push(r);}
    const others=rows.filter(r=>!same(r.owner,who.name));if(others.length+mine.length>REG_MAX)return no('The fleet register is full.',409);return done([...others,...mine]);
  }
  if(!who.admin)return no('Only org leadership can change the fleet register.',403);
  if(action==='reg-add'){const r=registerRow(body);if(!r)return no('Give the owner and the ship.');const k=rows.findIndex(x=>x.id===r.id);
    if(k>=0){const next=rows.slice();next[k]={...rows[k],n:Math.min(99,rows[k].n+r.n),note:r.note||rows[k].note};return done(next);}
    if(rows.length>=REG_MAX)return no('The fleet register is full.',409);return done([...rows,r]);}
  const id=String(body?.id||''),i=rows.findIndex(r=>r.id===id);if(i<0)return no('That line is no longer in the register.',404);
  if(action==='reg-remove')return done(rows.filter((r,k)=>k!==i));
  if(action==='reg-set'){const next=rows.slice();next[i]={...rows[i],n:int(body?.n,1,99)};return done(next);}
  return no('Not found.',404);
}
export function registerView(reg,who){
  const rows=Array.isArray(reg?.rows)?reg.rows:[],ships={};for(const r of rows){const s2=ships[r.ship]=ships[r.ship]||{ship:r.ship,n:0,owners:0};s2.n+=r.n;s2.owners++;}
  return {at:reg?.at||0,ships:Object.values(ships).sort((a,b)=>b.n-a.n||a.ship.localeCompare(b.ship)),owners:new Set(rows.map(r=>r.owner.toLowerCase())).size,...(who.admin?{rows}:{})};
}

// ---------- the org calendar (KV 'ops-events') ----------
// Leadership schedules an operation ahead of time with named roles; members take a role. Shown on the board like runs are
// (card names only). Discord gets one post when it is scheduled and one reminder in the hour before it starts.
export const EVENT_MAX=40,EVENT_SLOTS=24,EVENT_AHEAD_MS=90*86400000,EVENT_KEEP_MS=6*3600000;
const liveEvents=(events,now)=>(Array.isArray(events)?events:[]).filter(e=>e&&e.at>now-EVENT_KEEP_MS).sort((a,b)=>a.at-b.at);
export function applyEvents(events,action,body,who,now){
  const list=liveEvents(events,now),no=(error,status=400)=>({error,status}),id=String(body?.id||''),i=list.findIndex(e=>e.id===id);
  if(action==='event-add'){
    if(!who.admin)return no('Only org leadership can schedule an operation.',403);if(list.length>=EVENT_MAX)return no('The calendar is full. Cancel an old operation first.',409);
    const type=ACTIVITIES[body?.type]?body.type:'',title=clean(body?.title,60)||(type?ACTIVITIES[type].name:''),at=typeof body?.at==='number'?body.at:Date.parse(String(body?.at||''));
    if(!title)return no('Give the operation a name.');if(!Number.isFinite(at)||at<now-600000||at>now+EVENT_AHEAD_MS)return no('Pick a start time in the next 90 days.');
    const roles=[];for(const r of Array.isArray(body?.roles)?body.roles.slice(0,EVENT_SLOTS):[]){const role=clean(r,30);if(role)roles.push(role);}
    if(!roles.length)for(let k=0;k<8;k++)roles.push('Crew');
    const ev={id:'e'+now.toString(36)+Math.floor(at/60000).toString(36),title,type,at,note:clean(body?.note,300),by:who.name,slots:roles.map(role=>({role,name:'',dev:''})),reminded:false};
    return {events:[...list,ev].sort((a,b)=>a.at-b.at),event:ev};
  }
  if(i<0)return no('That operation is no longer on the calendar.',404);const next=structuredClone(list),ev=next[i];
  if(action==='event-cancel'){if(!who.admin)return no('Only org leadership can cancel an operation.',403);next.splice(i,1);return {events:next,event:ev};}
  if(action==='event-leave'){for(const sl of ev.slots)if(sl.dev===who.dev){sl.name='';sl.dev='';}return {events:next};}
  if(action==='event-join'){const k=int(body?.slot,0,EVENT_SLOTS-1),sl=ev.slots[k];if(!sl)return no('That role is not on this operation.',404);if(sl.dev&&sl.dev!==who.dev)return no('Someone has just taken that role. Pick another.',409);
    if(ev.at<now-3600000)return no('That operation has already started.',409);for(const o of ev.slots)if(o.dev===who.dev){o.name='';o.dev='';}sl.name=who.name;sl.dev=who.dev;return {events:next};}
  return no('Not found.',404);
}
export const eventsView=(events,now)=>liveEvents(events,now).map(e=>({id:e.id,title:e.title,type:e.type,at:e.at,note:e.note,by:e.by,slots:e.slots.map(sl=>({role:sl.role,name:sl.name}))}));
const stamp=at=>'<t:'+Math.floor(at/1000)+':F>';
export const eventLine=(ev,site,word='scheduled')=>{const open=ev.slots.filter(sl=>!sl.name).length;return '**Operation '+word+':** '+ev.title.replace(/[*_~`|>@#]/g,'')+', '+stamp(ev.at)+'. '+(ev.slots.length-open)+' of '+ev.slots.length+' signed up'+(open?', '+open+' role'+(open===1?'':'s')+' open':'')+'.'+(site?' Sign up: '+site+'/#ops':'');};
// Called from the Worker's clock: one reminder for each operation starting within the hour.
export async function eventReminders(env,now,fetcher=fetch,site='https://voyagercommand.com'){
  if(!env.PUSH||!env.DISCORD_WEBHOOK)return 0;const events=await env.PUSH.get('ops-events','json');if(!Array.isArray(events))return 0;let sent=0;
  for(const ev of events)if(ev&&!ev.reminded&&ev.at>now&&ev.at-now<=3600000){ev.reminded=true;sent++;await discordSend(env,eventLine(ev,site,'starting soon'),fetcher);}
  if(sent)await env.PUSH.put('ops-events',JSON.stringify(events));return sent;
}

// ---------- the contract board (KV 'ops-contracts') ----------
// Members post paid jobs for each other. Pay is tracked the way org pay is: the poster sends the aUEC in game and marks it
// sent, the member who did the job confirms it arrived. Voyager keeps the record; it cannot move credits.
export const CONTRACT_KINDS=['Escort','Hauling','Refuel','Crafting','Medical','Other'],CONTRACT_MAX=80,CONTRACT_OPEN_EACH=3,CONTRACT_KEEP_MS=7*86400000;
const liveContracts=(list,now)=>(Array.isArray(list)?list:[]).filter(c=>c&&(!['paid','cancelled'].includes(c.state)||now-(c.endAt||c.at)<CONTRACT_KEEP_MS));
export function applyContracts(contracts,action,body,who,now){
  const list=liveContracts(contracts,now),no=(error,status=400)=>({error,status});
  if(action==='con-post'){
    const title=clean(body?.title,80),pay=int(body?.pay,0,999999999),kind=CONTRACT_KINDS.find(k=>same(k,body?.kind))||'Other';if(!title)return no('Say what the job is.');if(!(pay>0))return no('Say what the job pays, in aUEC.');
    if(list.filter(c=>c.by.dev===who.dev&&['open','taken','done','sent'].includes(c.state)).length>=CONTRACT_OPEN_EACH)return no('You already have '+CONTRACT_OPEN_EACH+' contracts running. Finish or cancel one first.',409);
    if(list.length>=CONTRACT_MAX)return no('The contract board is full right now.',409);
    const c={id:'c'+now.toString(36)+who.dev.slice(0,4),kind,title,pay,when:clean(body?.when,40),by:{name:who.name,dev:who.dev},taker:null,state:'open',at:now};return {contracts:[c,...list],contract:c};
  }
  const id=String(body?.id||''),i=list.findIndex(c=>c.id===id);if(i<0)return no('That contract is no longer on the board.',404);const next=structuredClone(list),c=next[i],mine=c.by.dev===who.dev,took=c.taker?.dev===who.dev;
  if(action==='con-take'){if(mine)return no('You cannot take your own contract.',409);if(c.state!=='open')return no('Someone has just taken that contract.',409);c.taker={name:who.name,dev:who.dev};c.state='taken';return {contracts:next};}
  if(action==='con-drop'){if(!took||c.state!=='taken')return no('Only the member doing an unfinished job can hand it back.',403);c.taker=null;c.state='open';return {contracts:next};}
  if(action==='con-done'){if(!took||c.state!=='taken')return no('Only the member doing the job can mark it done.',403);c.state='done';c.doneAt=now;return {contracts:next};}
  if(action==='con-sent'){if(!mine||c.state!=='done')return no('Only the poster can mark a finished job as paid.',403);c.state='sent';return {contracts:next};}
  if(action==='con-confirm'){if(!took||c.state!=='sent')return no('Only the member who did the job can confirm the pay arrived.',403);c.state='paid';c.endAt=now;return {contracts:next};}
  if(action==='con-cancel'){if(!(mine||who.admin))return no('Only the poster or leadership can cancel a contract.',403);if(!['open','taken'].includes(c.state))return no('That job is already done. Settle the pay instead.',409);c.state='cancelled';c.endAt=now;return {contracts:next};}
  return no('Not found.',404);
}
export const contractsView=(contracts,who,now)=>liveContracts(contracts,now).map(c=>({id:c.id,kind:c.kind,title:c.title,pay:c.pay,when:c.when,by:c.by.name,taker:c.taker?.name||'',state:c.state,at:c.at,mine:c.by.dev===who.dev?'poster':c.taker?.dev===who.dev?'taker':''}));

// ---------- parts requests against the component inventory (KV 'ops-parts') ----------
// A member asks for a component the org holds; leadership approves or declines, then marks it handed over, which takes one
// off the inventory line. Members see their own requests; leadership sees them all.
export const PARTS_OPEN_EACH=2,PARTS_MAX=200;
export function applyParts(parts,inv,action,body,who,now){
  const list=Array.isArray(parts)?parts:[],rows=Array.isArray(inv?.rows)?inv.rows:[],no=(error,status=400)=>({error,status}),open=p=>p.state==='new'||p.state==='approved';
  if(action==='part-ask'){
    const row=rows.find(r=>r.id===String(body?.inv||''));if(!row)return no('That component is no longer in the inventory.',404);
    const held=row.qty-list.filter(p=>p.state==='approved'&&p.inv===row.id).length;if(held<1)return no('The org has none of those free right now.',409);
    if(list.filter(p=>p.by.dev===who.dev&&open(p)).length>=PARTS_OPEN_EACH)return no('You can have '+PARTS_OPEN_EACH+' requests open at a time.',409);
    if(list.some(p=>p.by.dev===who.dev&&open(p)&&p.inv===row.id))return no('You have already asked for that one.',409);
    const p={id:'p'+now.toString(36)+who.dev.slice(0,4),inv:row.id,item:row.item,spec:[row.type,row.size?'size '+row.size:'',row.grade?'grade '+row.grade:''].filter(Boolean).join(' · '),ship:clean(body?.ship,48),why:clean(body?.why,160),by:{name:who.name,dev:who.dev},state:'new',at:now};
    return {parts:[p,...list].slice(0,PARTS_MAX)};
  }
  const id=String(body?.id||''),i=list.findIndex(p=>p.id===id);if(i<0)return no('That request is no longer listed.',404);const next=structuredClone(list),p=next[i];
  if(action==='part-cancel'){if(p.by.dev!==who.dev||!open(p))return no('Only your own open request can be withdrawn.',403);next.splice(i,1);return {parts:next};}
  if(!who.admin)return no('Only org leadership can decide a request.',403);
  if(action==='part-approve'||action==='part-decline'){if(p.state!=='new')return no('That request has already been decided.',409);p.state=action==='part-approve'?'approved':'declined';p.decidedBy=who.name;p.decidedAt=now;return {parts:next};}
  if(action==='part-handed'){if(p.state!=='approved')return no('Approve the request first.',409);p.state='handed';p.handedAt=now;p.decidedBy=p.decidedBy||who.name;
    const k=rows.findIndex(r=>r.id===p.inv);if(k<0)return {parts:next};const nextRows=rows.slice();nextRows[k]={...rows[k],qty:Math.max(0,rows[k].qty-1)};return {parts:next,inv:{...inv,rows:nextRows,at:now,by:who.name}};}
  return no('Not found.',404);
}
export function partsView(parts,who){
  const list=Array.isArray(parts)?parts:[],pub=p=>({id:p.id,inv:p.inv,item:p.item,spec:p.spec,ship:p.ship,why:p.why,by:p.by.name,state:p.state,at:p.at,decidedBy:p.decidedBy||'',handedAt:p.handedAt||0,mine:p.by.dev===who.dev});
  const open=list.filter(p=>p.state==='new'||p.state==='approved'),done=list.filter(p=>p.state==='handed'||p.state==='declined');
  return who.admin?{open:open.map(pub),done:done.slice(0,20).map(pub)}:{open:open.filter(p=>p.by.dev===who.dev).map(pub),done:done.filter(p=>p.by.dev===who.dev).slice(0,6).map(pub),waiting:open.length};
}

// ---------- leadership sign-in by email ----------
// The org admin's address is the Worker secret OPS_ADMIN_EMAIL; the admin adds leadership addresses (kept in 'ops-org', never
// shown on the open board). Signing in: a six-digit code is emailed (Resend, secret RESEND_API_KEY), good for ten minutes and
// five tries; the right code sets a session cookie the page's scripts cannot read. Codes and sessions are stored hashed.
export const SIGNIN_CODE_MS=10*60000,SIGNIN_TRIES=5,SIGNIN_GAP_MS=60000,SIGNIN_PER_HOUR=5,SIGNIN_PER_NET=12,SESSION_MS=30*86400000,LEADS_MAX=12,COOKIE='vo_session';
export const cleanEmail=v=>{const e=String(v??'').trim().toLowerCase();return e.length<=120&&/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e)?e:'';};
export const maskEmail=e=>{const [a,d]=String(e).split('@');return d?a.slice(0,1)+'…@'+d:'';};
const adminEmail=env=>cleanEmail(env.OPS_ADMIN_EMAIL);
export const mailReady=env=>!!(env.RESEND_API_KEY&&adminEmail(env));
const roleOf=(email,env,org)=>!email?'':email===adminEmail(env)?'admin':(org.leads||[]).some(l=>l.email===email)?'lead':'';
const kvDel=async(env,k)=>{if(env.PUSH.delete)await env.PUSH.delete(k);else await env.PUSH.put(k,'null');};
const randomHex=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(b=>b.toString(16).padStart(2,'0')).join('');
export const newCode=()=>String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
export async function mailSend(env,to,subject,text,fetcher=fetch){
  if(!env.RESEND_API_KEY)return false;
  try{const r=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{authorization:'Bearer '+env.RESEND_API_KEY,'content-type':'application/json'},body:JSON.stringify({from:clean(env.OPS_MAIL_FROM,120)||'Voyager <signin@voyagercommand.com>',to:[to],subject,text})});return !!r.ok;}catch{return false;}
}
const SIGNIN_SAID='If that address is on the leadership list, a code is on its way. It works for ten minutes.';
// Step one: email a code. The answer is the same whether or not the address is on the list, so the list cannot be guessed at.
export async function signinStart(env,org,body,net,now,fetcher,code=newCode()){
  if(!mailReady(env))return {error:'Email sign-in is not switched on for this site yet.',status:503};
  const email=cleanEmail(body?.email);if(!email)return {error:'Enter a full email address.'};
  const nk='ops-signin-net:'+net,seen=int(await env.PUSH.get(nk,'json'),0,9999);if(seen>=SIGNIN_PER_NET)return {error:'Too many sign-in tries from this network today. Try again tomorrow.',status:429};
  await env.PUSH.put(nk,JSON.stringify(seen+1),{expirationTtl:86400});
  if(!roleOf(email,env,org))return {said:SIGNIN_SAID};
  const k='ops-signin:'+(await sha(email)).slice(0,32),old=await env.PUSH.get(k,'json'),sent=(old?.sent||[]).filter(t=>t>now-3600000);
  if(sent.some(t=>t>now-SIGNIN_GAP_MS))return {error:'A code was sent a moment ago. Wait a minute before asking for another.',status:429};
  if(sent.length>=SIGNIN_PER_HOUR)return {said:SIGNIN_SAID};
  await env.PUSH.put(k,JSON.stringify({h:await sha(code+':'+email),exp:now+SIGNIN_CODE_MS,tries:0,sent:[...sent,now]}),{expirationTtl:3600});
  const ok=await mailSend(env,email,'Your Voyager sign-in code: '+code,'Your Voyager Operations sign-in code is '+code+'.\n\nIt works for ten minutes. If you did not ask for it, ignore this email; nobody can sign in without the code.',fetcher);
  return ok?{said:SIGNIN_SAID}:{error:'The code could not be emailed just now. Try again in a minute.',status:502};
}
// Step two: the code. Right: a session and its cookie. Wrong five times: the code is thrown away.
export async function signinCheck(env,org,body,now){
  const email=cleanEmail(body?.email),code=String(body?.code||'').replace(/\D/g,''),bad={error:'That code is not right, or it has run out. Ask for a new one.',status:403};
  if(!email||code.length!==6||!roleOf(email,env,org))return bad;
  const k='ops-signin:'+(await sha(email)).slice(0,32),rec=await env.PUSH.get(k,'json');if(!rec?.h||rec.exp<now||rec.tries>=SIGNIN_TRIES)return bad;
  if(await sha(code+':'+email)!==rec.h){await env.PUSH.put(k,JSON.stringify({...rec,tries:rec.tries+1}),{expirationTtl:3600});return bad;}
  await env.PUSH.put(k,JSON.stringify({sent:rec.sent||[]}),{expirationTtl:3600});
  const token=randomHex(32);await env.PUSH.put('ops-session:'+await sha(token),JSON.stringify({email,exp:now+SESSION_MS}),{expirationTtl:SESSION_MS/1000});
  return {email,cookie:`${COOKIE}=${token}; Path=/; Max-Age=${SESSION_MS/1000}; HttpOnly; Secure; SameSite=Strict`};
}
const cookieToken=req=>{const m=(req.headers.get('cookie')||'').match(new RegExp('(?:^|;\\s*)'+COOKIE+'=([a-f0-9]{64})(?:;|$)'));return m?m[1]:'';};
export async function sessionEmail(req,env,now){const t=cookieToken(req);if(!t)return '';const rec=await env.PUSH.get('ops-session:'+await sha(t),'json');return rec?.email&&rec.exp>now?cleanEmail(rec.email):'';}
const CLEAR_COOKIE=`${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
// The admin's list of leadership addresses.
export function applyLeads(org,action,body,now){
  const next=structuredClone(org);next.leads=next.leads||[];const email=cleanEmail(body?.email);if(!email)return {error:'Enter a full email address.'};
  if(action==='lead-remove'){next.leads=next.leads.filter(l=>l.email!==email);return {org:next};}
  const name=clean(body?.target,60);if(!name)return {error:'Enter the member\'s name as well.'};
  if(next.leads.some(l=>l.email===email))return {error:'That address is already on the list.',status:409};if(next.leads.length>=LEADS_MAX)return {error:'There are already '+LEADS_MAX+' on the leadership list.',status:409};
  next.leads.push({email,name,at:now});return {org:next};
}
async function sha(text){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('');}
// Which key was given. Hashes are compared, so the comparison time says nothing about the key.
export async function isAdminKey(key,env){
  const k=String(key||''),real=env.OPS_ADMIN_KEY||env.FLIGHT_KEY||'';if(k.length<16||k.length>200||real.length<16)return false;return await sha(k)===await sha(real);
}
const ORG_ACTIONS=['hold','goal','goal-clear','scale','fleet-add','fleet-remove','bank'],PAY_ACTIONS=['pay-open','pay-sent','pay-confirm','loot'];
// GET /api/ops: the board, the goal and what members hold. POST /api/ops: {action, name, device, key?, …} then the board again,
// with `me` (am I an admin, my pay) for the visitor who asked.
export async function opsApi(req,env,now=Date.now(),fetcher=fetch){
  if(!env.PUSH)return json({message:'The operations board is not set up on this site.'},503);
  const stored=await env.PUSH.get('ops','json'),runs=liveRuns(stored,now),ledger=await env.PUSH.get('ops-ledger','json'),org=loadOrg(await env.PUSH.get('ops-org','json'));
  const board=(list,led,o)=>({now,runs:list.map(publicRun).sort((a,b)=>(a.state==='done')-(b.state==='done')||a.start-b.start),ledger:publicLedger(led,now),org:publicOrg(o,now),activities:ACTIVITIES,lootItems:LOOT_ITEMS,bankKinds:BANK_KINDS});
  if(req.method==='GET')return json({...board(runs,ledger,org),events:eventsView(await env.PUSH.get('ops-events','json'),now),contractKinds:CONTRACT_KINDS});
  if(req.method!=='POST')return json({message:'Not found.'},404);
  let body=null;try{const text=await req.text();if(text.length>60000)return json({message:'Too large.'},413);body=JSON.parse(text);if(text.length>4000&&body?.action!=='history-import'&&body?.action!=='inv-import'&&body?.action!=='reg-import'&&body?.action!=='reg-mine')return json({message:'Too large.'},413);}catch{return json({message:'Send JSON.'},400);}
  const name=clean(body?.name,60),dev=String(body?.device||''),action=String(body?.action||'');
  if(!name||!/^[a-f0-9]{16,40}$/.test(dev))return json({message:'Find your card first, then try again.'},400);
  const net=(await sha((req.headers.get('cf-connecting-ip')||'')+':'+new Date(now).toISOString().slice(0,10))).slice(0,16);
  const keyOk=body?.key?await isAdminKey(body.key,env):false;if(body?.key&&!keyOk)return json({message:'That admin key is not right.'},403);
  // Who is leadership: the key holder, or someone signed in by email whose address is still the admin's or on the list.
  let email=await sessionEmail(req,env,now),role=roleOf(email,env,org),cookie='';
  if(action==='signin-start'){const r=await signinStart(env,org,body,net,now,fetcher);return r.error?json({message:r.error},r.status||400):json({ok:true,message:r.said});}
  if(action==='signin-check'){const r=await signinCheck(env,org,body,now);if(r.error)return json({message:r.error},r.status||400);email=r.email;role=roleOf(email,env,org);cookie=r.cookie;}
  if(action==='signout'){const t=cookieToken(req);if(t)await kvDel(env,'ops-session:'+await sha(t));email='';role='';cookie=CLEAR_COOKIE;}
  if(action.startsWith('officer-'))return json({message:'Leadership now signs in by email. The org admin adds leadership from the Org record page.'},410);
  const keyAdmin=keyOk||role==='admin',who={name,dev,net,keyAdmin,admin:keyAdmin||role==='lead'};
  let records=await env.PUSH.get('ops-pay','json');records=Array.isArray(records)?records:[];
  let history=await env.PUSH.get('ops-history','json');history=Array.isArray(history)?history:[];
  let inventory=await env.PUSH.get('ops-inventory','json'),register=await env.PUSH.get('ops-fleet-list','json'),events=await env.PUSH.get('ops-events','json'),contracts=await env.PUSH.get('ops-contracts','json'),parts=await env.PUSH.get('ops-parts','json');
  let nextRuns=runs,nextLedger=ledger,nextOrg=org,id,said='',roster=null,imported;const site=new URL(req.url).origin;
  if(action==='me'||action==='signin-check'||action==='signout'){/* nothing more to change */}
  else if(action.startsWith('event-')){const r=applyEvents(events,action,body,who,now);if(r.error)return json({message:r.error},r.status||400);events=r.events;await env.PUSH.put('ops-events',JSON.stringify(events));if(action==='event-add')said=eventLine(r.event,site);else if(action==='event-cancel')said='**Operation cancelled:** '+r.event.title.replace(/[*_~`|>@#]/g,'')+', '+stamp(r.event.at)+'.';}
  else if(action.startsWith('con-')){const r=applyContracts(contracts,action,body,who,now);if(r.error)return json({message:r.error},r.status||400);contracts=r.contracts;await env.PUSH.put('ops-contracts',JSON.stringify(contracts));if(action==='con-post')said='**Contract posted:** '+r.contract.kind+', '+r.contract.title.replace(/[*_~`|>@#]/g,'')+'. Pays '+r.contract.pay.toLocaleString('en-US')+' aUEC.'+(site?' Take it: '+site+'/#ops':'');}
  else if(action.startsWith('part-')){const r=applyParts(parts,inventory,action,body,who,now);if(r.error)return json({message:r.error},r.status||400);parts=r.parts;await env.PUSH.put('ops-parts',JSON.stringify(parts));if(r.inv){inventory=r.inv;await env.PUSH.put('ops-inventory',JSON.stringify(inventory));}}
  else if(action.startsWith('reg-')){const r=applyRegister(register,action,body,who,now);if(r.error)return json({message:r.error},r.status||400);register=r.reg;if(action==='reg-import')imported=register.rows.length;await env.PUSH.put('ops-fleet-list',JSON.stringify(register));}
  else if(action.startsWith('inv-')){const r=applyInventory(inventory,action,body,who,now);if(r.error)return json({message:r.error},r.status||400);inventory=r.inv;if(action==='inv-import')imported=inventory.rows.length;await env.PUSH.put('ops-inventory',JSON.stringify(inventory));}
  else if(action==='lead-add'||action==='lead-remove'){
    if(!keyAdmin)return json({message:'Only the org admin can choose leadership.'},403);const r=applyLeads(org,action,body,now);if(r.error)return json({message:r.error},r.status||400);nextOrg=r.org;await env.PUSH.put('ops-org',JSON.stringify(nextOrg));}
  else if(action==='history-import'||action==='history-delete'){
    if(!keyAdmin)return json({message:'Only the org admin can change the org record.'},403);
    if(action==='history-delete')history=history.filter(e=>e.id!==String(body?.id||''));
    else{const fresh=[];for(const raw of Array.isArray(body?.entries)?body.entries.slice(0,300):[]){const e=await historyEntry(raw,now);if(e&&!history.some(x=>x.id===e.id)&&!fresh.some(x=>x.id===e.id))fresh.push(e);}
      if(!fresh.length)return json({message:'Nothing new to bring in. Entries already in the record are skipped.'},400);history=[...history,...fresh].sort((a,b)=>a.at-b.at).slice(-HISTORY_KEEP);imported=fresh.length;}
    await env.PUSH.put('ops-history',JSON.stringify(history));
  }
  else if(ORG_ACTIONS.includes(action)){if(action==='fleet-add')body.known=((await env.PUSH.get('freight-ships','json'))?.ships||[]).map(x=>x.name);else if(body)delete body.known;
    const r=applyOrg(org,action,body,who,now);if(!r.error)said=discordLine(action,r,body,who,site);if(r.error)return json({message:r.error},r.status||400);nextOrg=r.org;await env.PUSH.put('ops-org',JSON.stringify(nextOrg));}
  else if(PAY_ACTIONS.includes(action)){if(body)body.known=[...goalItems(org)];const r=applyPay(records,org,action,body,who,now);if(r.error)return json({message:r.error},r.status||400);records=r.records;await env.PUSH.put('ops-pay',JSON.stringify(records));
    if(r.treasury){nextOrg=structuredClone(nextOrg);bankAdd(nextOrg,'Treasury cut · '+r.title,r.treasury,who.name,now);await env.PUSH.put('ops-org',JSON.stringify(nextOrg));}
    if(action==='pay-open'&&body?.weights){nextOrg={...nextOrg,scale:{...DEFAULT_SCALE,...org.scale,...cleanScale(body.weights)}};await env.PUSH.put('ops-org',JSON.stringify(nextOrg));}}
  else{
    const ctx=action==='post'?{freight:await env.PUSH.get('freight','json'),ships:await env.PUSH.get('freight-ships','json')}:{};if(action==='post'||action==='activity')ctx.id=(await sha(dev+':'+now+':'+Math.random())).slice(0,16);
    const r=applyAction(runs,ledger,action,body,who,ctx,now);if(r.error)return json({message:r.error},r.status||400);
    nextRuns=r.runs;id=r.id;await env.PUSH.put('ops',JSON.stringify(nextRuns));if(r.ledger){nextLedger=r.ledger;await env.PUSH.put('ops-ledger',JSON.stringify(nextLedger));}
    if(r.record){records=[...records.filter(x=>x.id!==r.record.id),r.record].slice(-PAY_KEEP);await env.PUSH.put('ops-pay',JSON.stringify(records));
      roster=rosterAdd(await env.PUSH.get('ops-roster','json'),r.record);await env.PUSH.put('ops-roster',JSON.stringify(roster));}
    said=discordLine(action,r,body,who,site);
  }
  if(said)await discordSend(env,said,fetcher);
  roster=roster||await env.PUSH.get('ops-roster','json');
  const me={admin:who.admin,keyAdmin,officer:role==='lead',signedIn:role,email:role?maskEmail(email):'',mail:mailReady(env),pay:payView(records,who),roster:rosterView(roster,who),record:orgRecord(history,records,roster,who),inventory:inventoryView(inventory,who),register:registerView(register,who),myRegister:myRegister(register,who),contracts:contractsView(contracts,who,now),parts:partsView(parts,who),myShips:nextOrg.fleet.filter(f=>f.dev===dev).map(f=>f.ship),...(who.admin?{bank:nextOrg.bank.slice(-30).reverse()}:{}),...(keyAdmin?{leads:(nextOrg.leads||[]).map(l=>({name:l.name,email:l.email}))}:{})};
  return json({ok:true,id,imported,...board(nextRuns,nextLedger,nextOrg),events:eventsView(events,now),contractKinds:CONTRACT_KINDS,me},200,cookie?{'set-cookie':cookie}:{});
}
