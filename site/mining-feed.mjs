// Voyager Mining: the data the Mining planner reads, built by the site Worker (site/worker.mjs). Pure functions: no
// network, no clock of their own.
//   Ores and where they are found: the Star Citizen Wiki API, https://api.star-citizen.wiki/api/commodities (7 pages of 30;
//     each mineable commodity lists its locations with the deposit groups it appears in). Please keep the credit to
//     api.star-citizen.wiki on any page that shows this.
//   Prices, refineries and mining gear: UEX (api.uexcorp.uk, API 2.0), the same source as Voyager Freight.
export const WIKI_COMMODITIES='https://api.star-citizen.wiki/api/commodities';
export const GEAR_CATEGORIES={lasers:29,modules:30,gadgets:28};
const text=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const int=v=>{const n=Math.round(Number(v));return Number.isFinite(n)&&n>0?n:0;};
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null;};
// "Quantainium (Raw)", "Raw Ouratite", "Gold (Ore)" and "Hephaestanite (R)" are all the ore; the planner calls it by the
// name it sells under once refined ("Quantainium", "Ouratite", "Gold").
export const oreName=name=>text(name,60).replace(/\s*\((Raw|Ore|R)\)\s*$/i,'').replace(/^Raw\s+/i,'').trim();
const GROUPS={SpaceShip_Mineables:'ship',GroundVehicle_Mineables:'roc',FPS_Mineables:'fps'};

// One page of the Wiki's commodity list, cut down to the mineable ones with somewhere to find them.
// loc rows: [place name, system, place type, parent, method (ship|roc|fps), quality min, quality max, deposit entries]
export function reduceWikiPage(page){
  const ores=[];
  for(const c of Array.isArray(page?.data)?page.data:[]){
    if(!c||c.kind!=='mineable'||!Array.isArray(c.locations)||!c.locations.length)continue;
    const locs=[];
    for(const l of c.locations)for(const e of Array.isArray(l?.entries)?l.entries:[]){const method=GROUPS[e?.group_name];if(!method||e.resource_kind!=='mineable')continue;
      locs.push([text(l.display_name||l.name,60),text(l.system,40).replace(/\s+System$/i,''),text(l.type,24).replace(/_ValidQT$/,''),text(l.parent_name,60),method,int(e.quality_min),int(e.quality_max),int(e.entry_count)]);}
    if(!locs.length)continue;
    ores.push({name:text(c.refined_version?.name,60)||oreName(c.name),raw:text(c.name,60),tier:text(c.tier,16),instability:num(c.instability)??0,resistance:num(c.resistance)??0,signature:int(c.signature),locs});
  }
  return {last:int(page?.meta?.last_page)||1,ores};
}
// All pages together: places are listed once and each ore points at them by number, per mining method.
// The game files name every asteroid mining site on its own ("Mining Base #4PI-3YY", "RMB-KELT": about 140 of them);
// those are folded into one place each, "Mining Base sites" and "RMB sites", with the number of sites it stands for.
// {updated_at, places:[{n,s,t,p,sites}], ores:[{name,raw,tier,instability,resistance,signature,
//   ship:[[place, quality min, quality max, most deposit entries at one site, sites with this ore]], roc:[...], fps:[...]}]}
export const placeGroup=n=>/^Mining Base #/.test(n)?'Mining Base sites':/^RMB-/.test(n)?'RMB sites':n;
export function finishOres(list,now=Date.now()){
  const places=[],index=new Map(),members=[];
  const place=(raw,s,t,p)=>{const n=placeGroup(raw),k=s+'|'+n;let i=index.get(k);if(i===undefined){i=places.length;index.set(k,i);places.push({n,s,t,p,sites:0});members.push(new Set());}members[i].add(raw);return i;};
  const byName=new Map();
  for(const o of Array.isArray(list)?list:[]){if(!o?.name)continue;const had=byName.get(o.name)||{name:o.name,raw:o.raw,tier:o.tier,instability:o.instability,resistance:o.resistance,signature:o.signature,ship:[],roc:[],fps:[]};
    for(const [n,s,t,p,method,qmin,qmax,count] of o.locs||[]){const rows=had[method];if(!rows)continue;const i=place(n,s,t,p),row=rows.find(r=>r[0]===i);
      if(!row)rows.push([i,qmin,qmax,count,1]);else{row[1]=Math.min(row[1],qmin);row[2]=Math.max(row[2],qmax);row[3]=Math.max(row[3],count);row[4]++;}}
    byName.set(o.name,had);}
  places.forEach((p,i)=>{p.sites=members[i].size;});
  return {updated_at:new Date(now).toISOString().replace(/\.\d+Z$/,'Z'),places,ores:[...byName.values()].sort((a,b)=>a.name.localeCompare(b.name))};
}
export const oresLookRight=o=>Array.isArray(o?.ores)&&o.ores.length>=15&&Array.isArray(o?.places)&&o.places.length>=30&&o.ores.some(x=>x.ship.length);

// What ore is worth and where to refine it.
//   ores: {name:{refined: what a refined SCU sells for (UEX average), raw: {price, at} best price for the unrefined ore}}
//   refineries: [{name,system,body,bonus:{ore name: yield bonus in % for that ore at that refinery}}]
//   methods: [{name,yield,cost,speed}] each rated 1 (low) to 3 (high)
export function buildMarket(commoditiesRaw,rawPricesRaw,yieldsRaw,methodsRaw,now=Date.now()){
  const ores={},ore=n=>ores[n]||(ores[n]={refined:0,raw:null});
  // UEX's flags for raw, refined and mineral are not consistent, so the name decides: "Gold (Ore)" and "Quartz (Raw)" are
  // the unrefined ore; anything else with a sell price is what the ore sells as (gems such as Hadanite are sold as mined).
  for(const c of Array.isArray(commoditiesRaw)?commoditiesRaw:[]){if(!c||c.is_available_live===0)continue;const full=text(c.name,60),n=oreName(full),p=int(c.price_sell);if(!n||!p)continue;
    if(n===full)ore(n).refined=p;else{const o=ore(n);if(!o.raw||p>o.raw.price)o.raw={price:p,at:''};}}
  for(const r of Array.isArray(rawPricesRaw)?rawPricesRaw:[]){const p=int(r?.price_sell),n=oreName(r?.commodity_name);if(!p||!n)continue;const o=ore(n);if(!o.raw||p>o.raw.price)o.raw={price:p,at:text(r.terminal_name,60)};}
  const ref=new Map();
  for(const y of Array.isArray(yieldsRaw)?yieldsRaw:[]){const name=text(y?.space_station_name||y?.city_name||y?.outpost_name||y?.terminal_name,60),n=oreName(y?.commodity_name),v=num(y?.value);if(!name||!n||v===null)continue;
    const r=ref.get(name)||{name,system:text(y.star_system_name,40),body:text(y.orbit_name||y.planet_name,60),bonus:{}};r.bonus[n]=v;ref.set(name,r);}
  const methods=(Array.isArray(methodsRaw)?methodsRaw:[]).map(m=>({name:text(m?.name,40),yield:int(m?.rating_yield),cost:int(m?.rating_cost),speed:int(m?.rating_speed)})).filter(m=>m.name);
  for(const k of Object.keys(ores))if(!ores[k].refined&&!ores[k].raw)delete ores[k];
  return {updated_at:new Date(now).toISOString().replace(/\.\d+Z$/,'Z'),ores,refineries:[...ref.values()].sort((a,b)=>a.name.localeCompare(b.name)),methods};
}
export const marketLooksRight=m=>Object.keys(m?.ores||{}).length>=15&&Array.isArray(m?.refineries)&&m.refineries.length>=5;

// Mining lasers, modules and gadgets with their modifiers as numbers. UEX writes "+40", "-60", "" and, for a laser's power,
// "1305-4350" (minimum to maximum).
const mod=v=>{const s=String(v??'').trim();if(!s)return null;const n=parseFloat(s.replace(/,/g,'').replace(/[^0-9.+-]/g,''));return Number.isFinite(n)?n:null;};
// A module's power is written either as a percentage of normal (85, 115) or as a change (+15, -15); both become a change.
const delta=v=>{const n=mod(v);return n===null?null:n>=50?n-100:n;};
const range=v=>{const m=String(v??'').match(/([\d.]+)\s*-\s*([\d.]+)/);if(m)return [Number(m[1]),Number(m[2])];const n=mod(v);return n===null?null:[n,n];};
function gearList(itemsRaw,attrsRaw,pricesRaw,shape){
  const attr=new Map();for(const a of Array.isArray(attrsRaw)?attrsRaw:[]){if(!a)continue;const o=attr.get(a.id_item)||{};const k=String(a.attribute_name||'');if(o[k]===undefined||o[k]==='')o[k]=a.value;attr.set(a.id_item,o);}
  const shops=new Map();for(const p of Array.isArray(pricesRaw)?pricesRaw:[]){const price=int(p?.price_buy);if(!price)continue;const l=shops.get(p.id_item)||[];l.push({price,at:text(p.terminal_name,60),system:text(p.star_system_name,40),body:text(p.orbit_name||p.planet_name,60)});shops.set(p.id_item,l);}
  const out=[];
  for(const it of Array.isArray(itemsRaw)?itemsRaw:[]){if(!it)continue;const name=text(it.name,60).replace(/\s+Mining Laser$/i,'').replace(/\s+Module$/i,'');if(!name)continue;const a=attr.get(it.id)||{};
    const row=shape(name,it,a);if(row)out.push({...row,shops:(shops.get(it.id)||[]).sort((x,y)=>x.price-y.price).slice(0,4)});}
  return out.sort((a,b)=>a.name.localeCompare(b.name));
}
// The modifiers every piece of gear may carry, in percent (null = it does not change that):
//   res: rock resistance, inst: laser instability, win: optimal charge window size, rate: optimal charge rate, inert: inert
//   material level, power: laser power, extract: extraction power (modules: the change in percent, -15 = 15% less).
const mods=a=>({res:mod(a.Resistance),inst:mod(a['Laser Instability']??a.Instability),win:mod(a['Optimal Charge Window Size']),rate:mod(a['Optimal Charge Window Rate']??a['Optimal Charge Rate']),inert:mod(a['Inert Material Level'])});
export function buildGear(raw){
  const lasers=gearList(raw.lasers?.items,raw.lasers?.attrs,raw.lasers?.prices,(name,it,a)=>{const size=int(it.size||a.Size),power=range(a['Mining Laser Power']);if(!power)return null;
    return {name,size,power,extract:mod(a['Extraction Laser Power']),slots:int(a['Module Slots']),range:mod(a['Optimal Range']),...mods(a)};});
  const modules=gearList(raw.modules?.items,raw.modules?.attrs,raw.modules?.prices,(name,it,a)=>({name,active:/active/i.test(String(a['Item Type']||'')),power:delta(a['Mining Laser Power']),extract:delta(a['Extraction Laser Power']),uses:int(a.Uses),duration:mod(a.Duration),shatter:mod(a['Shatter Damage']),overcharge:mod(a['Catastrophic Charge Rate']),...mods(a)}));
  const gadgets=gearList(raw.gadgets?.items,raw.gadgets?.attrs,raw.gadgets?.prices,(name,it,a)=>({name,cluster:mod(a['Cluster Modifier']),...mods(a)}));
  return {lasers,modules,gadgets};
}
export const gearLooksRight=g=>Array.isArray(g?.lasers)&&g.lasers.length>=8&&Array.isArray(g?.modules)&&g.modules.length>=10;
