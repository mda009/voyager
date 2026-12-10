// Voyager Flight: turns the game's internal names into ones a viewer can read.
//   place(code)   a location code from Game.log ("stanton1_lorville", "rr_hur_leo", "pyro2_outpost_col_m_trdp_indy_001")
//   ship(cls)     a vehicle class from telemetry or Game.log ("DRAK_Cutlass_Black", "AEGS_Gladius_948031347757")
// Both are best effort: anything unknown is tidied up and shown rather than hidden.

// Planets by star system and index; moons by letter. Stanton and Pyro are the systems with location codes in the logs.
const BODIES={
  stanton:{name:'Stanton',planets:{1:['Hurston',{a:'Arial',b:'Aberdeen',c:'Magda',d:'Ita'}],2:['Crusader',{a:'Cellin',b:'Daymar',c:'Yela'}],3:['ArcCorp',{a:'Lyria',b:'Wala'}],4:['microTech',{a:'Calliope',b:'Clio',c:'Euterpe'}]}},
  pyro:{name:'Pyro',planets:{1:['Pyro I',{}],2:['Monox',{}],3:['Bloom',{}],4:['Pyro IV',{}],5:['Pyro V',{a:'Ignis',b:'Vatra',c:'Adir',d:'Fairo',e:'Fuego',f:'Vuur'}],6:['Terminus',{}]}},
  nyx:{name:'Nyx',planets:{}}
};
// Well-known places whose code does not read well on its own. Keys are matched against the lower-cased code.
const KNOWN=[
  [/lorville/,'Lorville','Hurston','Stanton'],[/area_?18/,'Area18','ArcCorp','Stanton'],[/orison/,'Orison','Crusader','Stanton'],[/new_?babbage/,'New Babbage','microTech','Stanton'],
  [/grim_?hex|grimhex/,'GrimHEX','Yela','Stanton'],[/levski/,'Levski','Delamar','Nyx'],[/ruin_?station/,'Ruin Station','Terminus','Pyro'],
  [/rr_hur_leo|everus/,'Everus Harbor','Hurston','Stanton'],[/rr_cru_leo|seraphim/,'Seraphim Station','Crusader','Stanton'],[/rr_arc_leo|baijini/,'Baijini Point','ArcCorp','Stanton'],[/rr_mic_leo|tressler/,'Port Tressler','microTech','Stanton'],
  [/klescher|prison/,'Klescher Rehabilitation Facility','Aberdeen','Stanton']
];
const ORBIT={hur:'Hurston',cru:'Crusader',arc:'ArcCorp',mic:'microTech'};
const WORDS={col:'',otlw:'',indy:'',occ:'',unoc:'',otpst:'',optst:'',outpost:'Outpost',drlct:'Derelict',mng:'Mining',scrp:'Scrap',trdp:'Trading',trdpst:'Trading Post',dpt:'Depot',frm:'Farm',hmstd:'Homestead',rr:'Rest Stop',asd:'',xs:'',s:'',m:'',l:''};
const title=s=>s.replace(/\b[a-z]/g,c=>c.toUpperCase());
const tidy=code=>title(String(code).toLowerCase().split(/[_\s]+/).filter(w=>!/^\d+$/.test(w)).map(w=>WORDS[w]??w).filter(Boolean).join(' ')).replace(/\s+/g,' ').trim();

export function place(code){
  const raw=String(code??'').trim().slice(0,120);if(!raw||/^invalid$/i.test(raw))return null;
  const low=raw.toLowerCase().replace(/^@/,'');
  for(const [rx,name,body,system] of KNOWN)if(rx.test(low))return {code:raw,name,body,system};
  // Lagrange rest stops: rr_hur_l1 -> "HUR-L1"
  const lag=/^rr_(hur|cru|arc|mic)_l(\d)/.exec(low);if(lag)return {code:raw,name:lag[1].toUpperCase()+'-L'+lag[2],body:ORBIT[lag[1]],system:'Stanton'};
  const m=/^(stanton|pyro|nyx)_?(\d)?([a-f])?(?:_(.*))?$/.exec(low);
  if(m){
    const sys=BODIES[m[1]],planet=sys.planets[m[2]],body=planet?(m[3]&&planet[1][m[3]])||planet[0]:sys.name,rest=tidy(m[4]||'');
    return {code:raw,name:rest||body,body,system:sys.name};
  }
  return {code:raw,name:tidy(low)||raw,body:'',system:''};
}

const MAKERS={AEGS:'Aegis',ANVL:'Anvil',ARGO:'Argo',BANU:'Banu',CNOU:'Consolidated Outland',CRUS:'Crusader',DRAK:'Drake',ESPR:'Esperia',GAMA:'Gatac',GRIN:'Greycat',KRIG:'Kruger',MISC:'MISC',MRAI:'Mirai',ORIG:'Origin',RSI:'RSI',TMBL:'Tumbril',VNCL:'Vanduul',XIAN:'Aopoa',XNAA:'Aopoa'};
// "DRAK_Cutlass_Black_948031347757" -> {cls:'DRAK_Cutlass_Black', name:'Drake Cutlass Black'}
export function ship(value){
  let cls=String(value??'').trim().slice(0,80).replace(/_\d{6,}$/,'').replace(/_(PU|EA)_AI_.*$/,'');if(!cls)return null;
  const parts=cls.split('_'),maker=MAKERS[parts[0].toUpperCase()],model=(maker?parts.slice(1):parts).join(' ').replace(/\s+/g,' ').trim();
  return {cls,name:((maker?maker+' ':'')+model).trim()||cls};
}
// A name from the kill lines: an NPC or a thing (long numeric id, or a known AI prefix), or a player's handle.
export const isNpcName=n=>/_\d{6,}$/.test(n)||/^(PU_|AIModule_|NPC_|Kopion|vlk_|Hazard|Rotation|Oscillation|SCItem_|unknown$)/i.test(n);
