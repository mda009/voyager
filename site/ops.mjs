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
  return {id:r.id,by:r.by,at:r.at,start:r.start,ship:r.ship,cap:r.cap,box:r.box,legs:r.legs,mins:r.mins,spend:r.spend,planned:r.planned,state:r.state,doneAt:r.doneAt||0,actual:r.actual??null,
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
  if(action==='post'){
    if(runs.filter(r=>r.state==='open'&&r.dev===who.dev).length>=OPS_OPEN_PER_DEVICE)return no('You already have '+OPS_OPEN_PER_DEVICE+' runs open. Finish or cancel one first.',409);
    if(runs.filter(r=>r.net===who.net&&now-r.at<86400000).length>=OPS_POSTS_PER_NETWORK)return no('Too many runs posted from this network today.',429);
    if(runs.filter(r=>r.state==='open').length>=OPS_MAX_RUNS)return no('The board is full. Try again when a run finishes.',409);
    const built=buildRun(body,ctx.freight,ctx.ships,now);if(built.error)return no(built.error);
    const run={...built.run,id:ctx.id,by:who.name,dev:who.dev,net:who.net,at:now};run.slots[0]={role:'Pilot',name:who.name,dev:who.dev};
    return {runs:[...runs,run],id:run.id};
  }
  const i=runs.findIndex(r=>r.id===String(body?.id||''));if(i<0)return no('That run is no longer on the board.',404);
  const run=structuredClone(runs[i]),out=()=>({runs:runs.map((r,k)=>k===i?run:r),id:run.id}),owner=run.dev===who.dev,crew=run.slots.some(mine);
  if(action==='cancel'){if(!owner)return no('Only the member who posted a run can cancel it.',403);return {runs:runs.filter((r,k)=>k!==i),id:run.id};}
  if(run.state!=='open')return no('That run is finished.',409);
  if(action==='join'){
    if(crew||run.slots.some(s=>s.name&&same(s.name,who.name)))return no('You are already on this run.',409);
    const k=int(body?.slot,0,run.slots.length-1);if(run.slots[k].name)return no('That slot has just been taken.',409);
    run.slots[k]={...run.slots[k],name:who.name,dev:who.dev};return out();
  }
  if(action==='leave'){
    if(owner)return no('You posted this run. Cancel it instead.',409);const k=run.slots.findIndex(mine);if(k<0)return no('You are not on this run.',409);
    run.slots[k]={...run.slots[k],name:'',dev:''};return out();
  }
  if(!crew)return no('Join the run first.',403);
  if(action==='place'){
    const leg=int(body?.leg,0,run.legs.length-1),total=boxCount(run.legs[leg].q,run.box),b=int(body?.box,0,Math.max(0,total-1)),key=String(b),was=run.placed[leg][key];
    if(body?.on){if(was&&!same(was,who.name))return no('Someone has already placed that one.',409);run.placed[leg][key]=who.name;}
    else{if(was&&!same(was,who.name)&&!owner)return no('Only the member who placed it, or the pilot, can untick it.',403);delete run.placed[leg][key];}
    return out();
  }
  if(action==='step'){const k=int(body?.step,0,run.steps.length-1);run.steps[k]=!!body?.on;return out();}
  if(action==='finish'){
    if(!owner)return no('Only the member who posted a run can finish it.',403);
    const given=Number(body?.actual),actual=Number.isFinite(given)?Math.round(Math.min(1e11,Math.max(-1e11,given))):run.planned,names=run.slots.filter(s=>s.name).map(s=>s.name),share=Math.round(actual/Math.max(1,names.length));
    run.state='done';run.doneAt=now;run.actual=actual;run.steps=run.steps.map(()=>true);
    const week=weekOf(now),led=ledger?.week===week?structuredClone(ledger):{week,rows:{}};
    for(const name of names){const key=name.toLowerCase(),row=led.rows[key]||(led.rows[key]={name,runs:0,share:0});row.runs++;row.share+=share;}
    return {...out(),ledger:led};
  }
  return no('Not found.',404);
}

const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
async function sha(text){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('');}
// GET /api/ops: the board. POST /api/ops: {action, name, device, …} then the board again.
export async function opsApi(req,env,now=Date.now()){
  if(!env.PUSH)return json({message:'The operations board is not set up on this site.'},503);
  const stored=await env.PUSH.get('ops','json'),runs=liveRuns(stored,now),ledger=await env.PUSH.get('ops-ledger','json');
  const board=(list,led)=>({now,runs:list.map(publicRun).sort((a,b)=>(a.state==='done')-(b.state==='done')||a.start-b.start),ledger:publicLedger(led,now)});
  if(req.method==='GET')return json(board(runs,ledger));
  if(req.method!=='POST')return json({message:'Not found.'},404);
  let body=null;try{const text=await req.text();if(text.length>2000)return json({message:'Too large.'},413);body=JSON.parse(text);}catch{return json({message:'Send JSON.'},400);}
  const name=clean(body?.name,60),dev=String(body?.device||''),action=String(body?.action||'');
  if(!name||!/^[a-f0-9]{16,40}$/.test(dev))return json({message:'Find your card first, then try again.'},400);
  const net=(await sha((req.headers.get('cf-connecting-ip')||'')+':'+new Date(now).toISOString().slice(0,10))).slice(0,16);
  const ctx=action==='post'?{freight:await env.PUSH.get('freight','json'),ships:await env.PUSH.get('freight-ships','json'),id:(await sha(dev+':'+now+':'+Math.random())).slice(0,16)}:{};
  const r=applyAction(runs,ledger,action,body,{name,dev,net},ctx,now);if(r.error)return json({message:r.error},r.status||400);
  await env.PUSH.put('ops',JSON.stringify(r.runs));if(r.ledger)await env.PUSH.put('ops-ledger',JSON.stringify(r.ledger));
  return json({ok:true,id:r.id,...board(r.runs,r.ledger||ledger)});
}
