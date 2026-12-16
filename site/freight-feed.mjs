// Voyager Freight: turns UEX's commodity prices and terminals (api.uexcorp.uk, API 2.0) into the small price file the
// Freight planner reads. Shared by the site Worker (site/worker.mjs) and its tests. Pure: no network, no clock of its own.
//   prices:    GET https://api.uexcorp.uk/2.0/commodities_prices_all
//   terminals: GET https://api.uexcorp.uk/2.0/terminals?type=commodity
export const UEX_PRICES='https://api.uexcorp.uk/2.0/commodities_prices_all',UEX_TERMINALS='https://api.uexcorp.uk/2.0/terminals?type=commodity';
export const LAWLESS_SYSTEMS=['Pyro'];
const int=v=>{const n=Math.round(Number(v));return Number.isFinite(n)&&n>0?n:0;};
const text=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);

// Returns {source:'uex',updated_at,terminals:[{id,name,system,body,risk}],prices:[{t,c,buy,sell,scu_buy,scu_sell,reported_at}]}.
// Only terminals that are in the live game and rows with a price are kept; reported_at is when UEX last had the row confirmed.
export function buildFreight(pricesRaw,terminalsRaw,now=Date.now()){
  const live=new Map();
  for(const t of Array.isArray(terminalsRaw)?terminalsRaw:[]){
    if(!t||t.is_available_live!==1||!Number.isInteger(t.id))continue;
    const system=text(t.star_system_name,40);if(!system)continue;
    live.set(t.id,{id:t.id,name:text(t.displayname||t.nickname||t.name,60),system,body:text(t.orbit_name||t.planet_name||system,60),risk:LAWLESS_SYSTEMS.includes(system)});
  }
  const prices=[],used=new Set();
  for(const r of Array.isArray(pricesRaw)?pricesRaw:[]){
    if(!r||!live.has(r.id_terminal))continue;
    const buy=int(r.price_buy),sell=int(r.price_sell),at=Number(r.date_modified)*1000,c=text(r.commodity_name,60);
    if(!(buy||sell)||!c||!Number.isFinite(at)||at<=0||at>now+86400000)continue;
    prices.push({t:r.id_terminal,c,buy,sell,scu_buy:int(r.scu_buy),scu_sell:int(r.scu_sell),reported_at:new Date(at).toISOString().replace(/\.\d+Z$/,'Z')});used.add(r.id_terminal);
  }
  return {source:'uex',updated_at:new Date(now).toISOString().replace(/\.\d+Z$/,'Z'),terminals:[...live.values()].filter(t=>used.has(t.id)),prices};
}
// A refresh is only stored when it looks like a real price list: enough rows, and at least half of them reported in the last 30 days.
export function freightLooksRight(f,now=Date.now()){
  if(!f||!Array.isArray(f.prices)||!Array.isArray(f.terminals)||f.prices.length<500||f.terminals.length<40)return false;
  const recent=f.prices.filter(p=>now-Date.parse(p.reported_at)<30*86400000).length;
  return recent>=f.prices.length/2;
}

// ---------- ships, quantum drives and distances (reference data, refreshed once a day) ----------
export const UEX='https://api.uexcorp.uk/2.0/',QD_CATEGORY=22,STAR_SYSTEMS=[68,64,55]; // Stanton, Pyro, Nyx
const num=v=>{const n=parseFloat(String(v??'').replace(':','.').replace(/[^0-9.]/g,''));return Number.isFinite(n)?n:0;};
// Cargo ships: every flyable, quantum-capable ship with a cargo grid. box = the largest container it takes (SCU);
// price / at = the cheapest in-game purchase, when the ship is sold for aUEC.
export function buildShips(vehiclesRaw,purchasesRaw){
  const cheapest=new Map();
  for(const p of Array.isArray(purchasesRaw)?purchasesRaw:[]){const price=int(p?.price_buy);if(!price)continue;const had=cheapest.get(p.id_vehicle);if(!had||price<had.price)cheapest.set(p.id_vehicle,{price,at:text(p.terminal_name,60)});}
  const out=[];
  for(const v of Array.isArray(vehiclesRaw)?vehiclesRaw:[]){
    if(!v||v.is_spaceship!==1||v.is_concept===1||v.is_addon===1||v.is_quantum_capable!==1)continue;const scu=int(v.scu),name=text(v.name,60);if(!scu||!name)continue;
    const box=Math.max(0,...String(v.container_sizes||'').split(',').map(int)),buy=cheapest.get(v.id);
    out.push({name,scu,box:box||1,pad:text(v.pad_type,4),price:buy?.price||0,at:buy?.at||''});
  }
  return out.sort((a,b)=>a.name.localeCompare(b.name));
}
// Quantum drives. UEX lists speed in km/s for some drives and Mm/s for others; speed here is always Mm/s (megametres a
// second). A drive with no usable speed is left out. shops = up to six cheapest places to buy it.
export function buildDrives(itemsRaw,attributesRaw,pricesRaw){
  const attr=new Map();
  for(const a of Array.isArray(attributesRaw)?attributesRaw:[]){if(!a)continue;const o=attr.get(a.id_item)||{};o[String(a.attribute_name||'')]=a.value;attr.set(a.id_item,o);}
  const shops=new Map();
  for(const p of Array.isArray(pricesRaw)?pricesRaw:[]){const price=int(p?.price_buy);if(!price)continue;const list=shops.get(p.id_item)||[];list.push({price,at:text(p.terminal_name,60),system:text(p.star_system_name,40),body:text(p.orbit_name||p.planet_name,60)});shops.set(p.id_item,list);}
  const out=[];
  for(const it of Array.isArray(itemsRaw)?itemsRaw:[]){
    if(!it)continue;const a=attr.get(it.id)||{},size=int(it.size||a.Size),name=text(it.name,60);let speed=num(a['Quantum Speed']);if(speed>5000)speed/=1000;
    if(!name||size<1||size>4||speed<50||speed>1000)continue;
    out.push({name,size,grade:text(a.Grade,2),cls:text(a.Class,20),speed:Math.round(speed*10)/10,shops:(shops.get(it.id)||[]).sort((x,y)=>x.price-y.price).slice(0,6)});
  }
  return out.sort((a,b)=>a.size-b.size||b.speed-a.speed);
}
// 3.10.0 The ship matrix: every ship and ground vehicle UEX lists (add-ons left out), flyable or still a concept.
// k = 'ship' | 'ground'; st = 'ready' | 'concept'; r = up to five roles from UEX's flags; crew = '1' or '1-5';
// l / w / h in metres; box = largest cargo container (SCU); price / at = cheapest in-game purchase in aUEC; v = game version
// UEX last checked it against; store = its RSI pledge page.
const ROLE_FLAGS=[['is_starter','Starter'],['is_cargo','Cargo'],['is_mining','Mining'],['is_salvage','Salvage'],['is_refinery','Refinery'],['is_medical','Medical'],['is_refuel','Refuel'],['is_repair','Repair'],['is_exploration','Exploration'],['is_racing','Racing'],
  ['is_bomber','Bomber'],['is_carrier','Carrier'],['is_interdiction','Interdiction'],['is_stealth','Stealth'],['is_passenger','Passenger'],['is_datarunner','Data'],['is_science','Science'],['is_research','Science'],['is_construction','Construction'],['is_scanning','Scanning'],['is_military','Combat'],['is_industrial','Industrial']];
export function buildMatrix(vehiclesRaw,purchasesRaw){
  const cheapest=new Map();
  for(const p of Array.isArray(purchasesRaw)?purchasesRaw:[]){const price=int(p?.price_buy);if(!price)continue;const had=cheapest.get(p.id_vehicle);if(!had||price<had.price)cheapest.set(p.id_vehicle,{price,at:text(p.terminal_name,60)});}
  const out=[],m1=v=>Math.round(Number(v)*10)/10||0;
  for(const v of Array.isArray(vehiclesRaw)?vehiclesRaw:[]){
    if(!v||v.is_addon===1)continue;const n=text(v.name,60);if(!n)continue;
    const r=[...new Set(ROLE_FLAGS.filter(([f])=>v[f]===1).map(([,label])=>label))].slice(0,5),crew=String(v.crew??'').split(',').map(int).filter(Boolean),buy=cheapest.get(v.id),store=String(v.url_store||'');
    out.push({n,m:text(v.company_name,40),k:v.is_ground_vehicle===1&&v.is_spaceship!==1?'ground':'ship',st:v.is_concept===1?'concept':'ready',r,crew:crew.length>1&&crew[1]>crew[0]?crew[0]+'-'+crew[1]:crew.length?String(crew[0]):'',
      scu:int(v.scu),box:Math.max(0,...String(v.container_sizes||'').split(',').map(int)),l:m1(v.length),w:m1(v.width),h:m1(v.height),mass:int(v.mass),pad:text(v.pad_type,4),price:buy?.price||0,at:buy?.at||'',v:text(v.game_version,12),
      store:/^https:\/\/robertsspaceindustries\.com\/[\w\-./]+$/.test(store)?store.slice(0,200):''});
  }
  return out.sort((a,b)=>a.m.localeCompare(b.m)||a.n.localeCompare(b.n));
}
export const matrixLooksRight=r=>Array.isArray(r?.ships)&&r.ships.length>=150&&r.ships.filter(s=>s.st==='ready').length>=100;
export const shipsLookRight=r=>Array.isArray(r?.ships)&&r.ships.length>=40&&Array.isArray(r?.drives)&&r.drives.length>=15;
// Distances between orbits in gigametres, as {"A|B":gm} with the two orbit names in alphabetical order. A terminal's
// `body` in the price file is its orbit name, so the planner looks a pair of terminals up directly.
export const pairKey=(a,b)=>a<b?a+'|'+b:b+'|'+a;
export function addDistances(map,rowsRaw){
  const out={...(map||{})};
  for(const r of Array.isArray(rowsRaw)?rowsRaw:[]){const a=text(r?.orbit_origin_name,60),b=text(r?.orbit_destination_name,60),gm=num(r?.distance);if(!a||!b||a===b||!(gm>0)||gm>5000)continue;out[pairKey(a,b)]=Math.round(gm*10)/10;}
  return out;
}

// ---------- the player market ----------
// Listings players have posted on UEX's marketplace (GET marketplace_listings; categories gives the category names).
// Kept: what is on offer, the price, where, who posted it and the listing's address on UEX. Left out: descriptions, photos
// and avatars, sold-out and expired listings. Voyager only shows these; the trade itself happens on UEX between players.
export const MARKET_SYSTEMS={68:'Stanton',64:'Pyro',55:'Nyx'},MARKET_OPS=['sell','buy','rent','trade'];
export function buildMarketplace(listingsRaw,categoriesRaw,now=Date.now()){
  const cats=new Map((Array.isArray(categoriesRaw)?categoriesRaw:[]).map(c=>[c?.id,text(c?.name,40)]));
  const listings=[];
  for(const l of Array.isArray(listingsRaw)?listingsRaw:[]){
    if(!l||l.is_sold_out===1||!MARKET_OPS.includes(l.operation))continue;const title=text(l.title,90),slug=String(l.slug||'');if(!title||!/^[A-Za-z0-9-]{3,160}$/.test(slug))continue;
    const expires=Number(l.date_expiration)*1000;if(expires>0&&expires<now)continue;
    const price=Math.round(Number(l.price));
    listings.push({id:int(l.id),op:l.operation,title,price:Number.isFinite(price)&&price>0?price:0,cur:text(l.currency,8)||'UEC',unit:text(l.unit,12)||'unit',loc:text(l.location,60),sys:MARKET_SYSTEMS[l.id_star_system]||'',cat:cats.get(l.id_category)||'',
      stock:int(l.in_stock),user:text(l.user_username||l.user_name,40),added:int(l.date_added)*1000,views:int(l.total_views),src:text(l.source,16),slug});
  }
  return {updated_at:new Date(now).toISOString().replace(/\.\d+Z$/,'Z'),listings:listings.sort((a,b)=>b.added-a.added)};
}
export const marketplaceLooksRight=m=>Array.isArray(m?.listings)&&m.listings.length>=20;
