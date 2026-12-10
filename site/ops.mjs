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
  bounty:{name:'Bounty and ace pilots',roles:['Lead','Pilot','Pilot','Gunner'],yields:['Ace Interceptor Helmet']}};
export function buildActivity(body,now=Date.now()){
  const type=String(body?.type||''),a=ACTIVITIES[type];if(!a)return {error:'Choose one of the listed activities.'};
  const start=Number(body?.start)||now;if(start<now-10*60000||start>now+OPS_AHEAD_MS)return {error:'Pick a start time within the next week.'};
  return {run:{kind:'activity',type,ship:'',cap:0,box:16,legs:[],start:Math.max(start,now),mins:0,spend:0,planned:0,slots:a.roles.map(role=>({role,name:'',dev:'',at:0})),placed:[],steps:[],state:'open'}};
}
// ---------- the org: admins and officers, the goal and what members hold (KV 'ops-org') ----------
// The org admin is whoever holds the admin key (the Worker secret OPS_ADMIN_KEY, or the Voyager Flight key when that is
// not set). The admin can make members officers; an officer is remembered by their browser's id.
export const emptyOrg=()=>({officers:[],requests:[],goal:null,stock:{},scale:{...DEFAULT_SCALE}});
export const DEFAULT_SCALE={Lead:1.5,Pilot:1.25,Gunship:1.25,'Extraction pilot':1.25};
const weightOf=(scale,role)=>{const w=Number(scale?.[role]);return w>=0.5&&w<=3?w:1;};
const cleanScale=raw=>{const out={};for(const [k,v] of Object.entries(raw&&typeof raw==='object'?raw:{}).slice(0,24)){const role=clean(k,24),w=Math.round(Number(v)*4)/4;if(role&&w>=0.5&&w<=3)out[role]=w;}return out;};
export function publicOrg(org,now=Date.now()){
  const stock={};for(const [item,rows] of Object.entries(org.stock||{}))stock[item]=rows.filter(r=>r.n>0).map(r=>({name:r.name,n:r.n}));
  return {goal:org.goal,stock,scale:org.scale||{...DEFAULT_SCALE},officers:(org.officers||[]).map(o=>o.name)};
}
// One change to the org. who = {name, dev, admin (key holder or officer), keyAdmin (key holder)}. body.name is always the
// member's own card name, so a goal's name is body.title and another member is body.target.
export function applyOrg(org,action,body,who,now=Date.now()){
  const no=(error,status=400)=>({error,status}),next=structuredClone(org),ok=()=>({org:next});
  if(action==='hold'){ // a member records how many of a goal item they are holding
    const item=String(body?.item||'');if(!next.goal?.recipe.some(r=>r[0]===item))return no('That item is not in the org goal.');
    const n=int(body?.n,0,9999),rows=(next.stock[item]||[]).filter(r=>r.dev!==who.dev&&!same(r.name,who.name));if(n>0)rows.push({name:who.name,dev:who.dev,n,at:now});
    if(rows.length>60)return no('Too many members are listed for that item.',409);next.stock[item]=rows;return ok();
  }
  if(action==='officer-request'){
    if(next.officers.some(o=>o.dev===who.dev))return no('You are already an officer.',409);
    next.requests=[...next.requests.filter(r=>r.dev!==who.dev&&now-r.at<7*86400000),{name:who.name,dev:who.dev,at:now}].slice(-20);return ok();
  }
  if(action==='goal'||action==='goal-clear'||action==='scale'){
    if(!who.admin)return no('Only an org admin or officer can do that.',403);
    if(action==='goal-clear'){next.goal=null;next.stock={};return ok();}
    if(action==='scale'){next.scale={...DEFAULT_SCALE,...cleanScale(body?.scale)};return ok();}
    const name=clean(body?.title,48),recipe=[];for(const row of Array.isArray(body?.recipe)?body.recipe.slice(0,16):[]){const item=clean(row?.[0],60),n=int(row?.[1],1,9999);if(item&&!recipe.some(r=>r[0]===item))recipe.push([item,n]);}
    if(!name||!recipe.length)return no('A goal needs a name and at least one item.');
    next.goal={name,recipe,by:who.name,at:now};for(const item of Object.keys(next.stock))if(!recipe.some(r=>r[0]===item))delete next.stock[item];return ok();
  }
  if(action==='officer-add'||action==='officer-remove'){
    if(!who.keyAdmin)return no('Only the org admin can choose officers.',403);const name=clean(body?.target,60);
    if(action==='officer-remove'){next.officers=next.officers.filter(o=>!same(o.name,name));return ok();}
    const req=next.requests.find(r=>same(r.name,name));if(!req)return no('That member has not asked to be an officer. They ask from the board first.',404);
    if(next.officers.length>=12)return no('There are already 12 officers.',409);
    next.officers=[...next.officers.filter(o=>o.dev!==req.dev),{name:req.name,dev:req.dev,at:now}];next.requests=next.requests.filter(r=>r.dev!==req.dev);return ok();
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
    crew:run.slots.filter(s=>s.name).map(s=>({name:s.name,dev:s.dev,role:s.role,mins:Math.min(total,Math.max(1,Math.round((now-Math.max(begin,s.at||begin))/60000)))})),sheet:null};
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
    rec.sheet={...built.sheet,by:who.name,at:now};return out();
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
    const crew=r.crew.map(c=>({name:c.name,role:c.role,mins:c.mins})),base={id:r.id,title:r.title,kind:r.kind,doneAt:r.doneAt,mins:r.mins,suggested:r.suggested};
    if(who.admin)return {...base,crew,sheet:r.sheet,mine:me?.name||''};
    const l=r.sheet?.lines.find(x=>same(x.name,me.name));return {...base,mine:me.name,sheet:r.sheet?{rule:r.sheet.rule,lines:l?[l]:[]}:null};}).filter(Boolean).sort((a,b)=>b.doneAt-a.doneAt);
}

const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
async function sha(text){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('');}
// Which key was given. Hashes are compared, so the comparison time says nothing about the key.
export async function isAdminKey(key,env){
  const k=String(key||''),real=env.OPS_ADMIN_KEY||env.FLIGHT_KEY||'';if(k.length<16||k.length>200||real.length<16)return false;return await sha(k)===await sha(real);
}
const ORG_ACTIONS=['hold','officer-request','goal','goal-clear','scale','officer-add','officer-remove'],PAY_ACTIONS=['pay-open','pay-sent','pay-confirm'];
// GET /api/ops: the board, the goal and what members hold. POST /api/ops: {action, name, device, key?, …} then the board again,
// with `me` (am I an admin, my pay) for the visitor who asked.
export async function opsApi(req,env,now=Date.now()){
  if(!env.PUSH)return json({message:'The operations board is not set up on this site.'},503);
  const stored=await env.PUSH.get('ops','json'),runs=liveRuns(stored,now),ledger=await env.PUSH.get('ops-ledger','json'),org={...emptyOrg(),...(await env.PUSH.get('ops-org','json')||{})};
  const board=(list,led,o)=>({now,runs:list.map(publicRun).sort((a,b)=>(a.state==='done')-(b.state==='done')||a.start-b.start),ledger:publicLedger(led,now),org:publicOrg(o,now),activities:ACTIVITIES});
  if(req.method==='GET')return json(board(runs,ledger,org));
  if(req.method!=='POST')return json({message:'Not found.'},404);
  let body=null;try{const text=await req.text();if(text.length>4000)return json({message:'Too large.'},413);body=JSON.parse(text);}catch{return json({message:'Send JSON.'},400);}
  const name=clean(body?.name,60),dev=String(body?.device||''),action=String(body?.action||'');
  if(!name||!/^[a-f0-9]{16,40}$/.test(dev))return json({message:'Find your card first, then try again.'},400);
  const net=(await sha((req.headers.get('cf-connecting-ip')||'')+':'+new Date(now).toISOString().slice(0,10))).slice(0,16);
  const keyAdmin=body?.key?await isAdminKey(body.key,env):false;if(body?.key&&!keyAdmin)return json({message:'That admin key is not right.'},403);
  const who={name,dev,net,keyAdmin,admin:keyAdmin||org.officers.some(o=>o.dev===dev)};
  let records=await env.PUSH.get('ops-pay','json');records=Array.isArray(records)?records:[];
  let nextRuns=runs,nextLedger=ledger,nextOrg=org,id;
  if(action==='me'){/* nothing to change */}
  else if(ORG_ACTIONS.includes(action)){const r=applyOrg(org,action,body,who,now);if(r.error)return json({message:r.error},r.status||400);nextOrg=r.org;await env.PUSH.put('ops-org',JSON.stringify(nextOrg));}
  else if(PAY_ACTIONS.includes(action)){const r=applyPay(records,org,action,body,who,now);if(r.error)return json({message:r.error},r.status||400);records=r.records;await env.PUSH.put('ops-pay',JSON.stringify(records));
    if(action==='pay-open'&&body?.weights){nextOrg={...org,scale:{...DEFAULT_SCALE,...org.scale,...cleanScale(body.weights)}};await env.PUSH.put('ops-org',JSON.stringify(nextOrg));}}
  else{
    const ctx=action==='post'?{freight:await env.PUSH.get('freight','json'),ships:await env.PUSH.get('freight-ships','json')}:{};if(action==='post'||action==='activity')ctx.id=(await sha(dev+':'+now+':'+Math.random())).slice(0,16);
    const r=applyAction(runs,ledger,action,body,who,ctx,now);if(r.error)return json({message:r.error},r.status||400);
    nextRuns=r.runs;id=r.id;await env.PUSH.put('ops',JSON.stringify(nextRuns));if(r.ledger){nextLedger=r.ledger;await env.PUSH.put('ops-ledger',JSON.stringify(nextLedger));}
    if(r.record){records=[...records.filter(x=>x.id!==r.record.id),r.record].slice(-PAY_KEEP);await env.PUSH.put('ops-pay',JSON.stringify(records));}
  }
  const me={admin:who.admin,keyAdmin,officer:org.officers.some(o=>o.dev===dev),asked:nextOrg.requests.some(r=>r.dev===dev),pay:payView(records,who),...(keyAdmin?{requests:nextOrg.requests.map(r=>r.name)}:{})};
  return json({ok:true,id,...board(nextRuns,nextLedger,nextOrg),me});
}
