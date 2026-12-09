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
