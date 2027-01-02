// 3.27.0 Finance: what the stream earns and what it spends, as it happens (asked for: "see in realtime all revenue being
// created by each platform, also build in expenses i.e cost of giveaways").
// Income is worked out from the support events Voyager already hears (Fleet Alerts: subs, resubs, gifted subs, bits,
// memberships, Super Chats, Kick subs and Kicks) using the rates on the Finance page. It is an ESTIMATE of the owner's share,
// never a payout figure: the platforms' own dashboards are the truth. Not seen at all: renewals nobody announces in chat,
// adverts, sponsorships and anything paid outside the three platforms; those go in by hand.
// Expenses: prize-wheel prizes are added by themselves at their listed cost; everything else is typed in.
// Kept in finance.json on this computer only. Nothing here goes to an overlay, the website or chat.
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const FINANCE_PLATFORMS=['twitch','youtube','kick','other'];
export const EXPENSE_CATEGORIES=['Giveaway prize','Equipment','Software & subscriptions','Fees','Other'];
export const FINANCE_DEFAULTS={currency:'USD',
  twitch:{split:60,tier1:5.99,tier2:9.99,tier3:24.99,prime:2.25,bit:0.01},
  youtube:{share:70,member:4.99,jewel:0.0001},
  kick:{share:95,sub:4.99,kick:0.01},
  // Rough conversions to USD for Super Chats sent in another currency. Change them on the page; a currency not listed is flagged.
  fx:{USD:1,AUD:0.65,NZD:0.59,CAD:0.72,EUR:1.08,GBP:1.27}};
const LIMIT=20000,GAP=6*3600000;
const cents=v=>Math.round((Number(v)||0)*100)/100;
const clean=(v,n)=>String(v??'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n);
const num=(v,lo,hi,d)=>{const n=Number(v);return Number.isFinite(n)&&n>=lo&&n<=hi?n:d;};

export function financeSettings(input={},base=FINANCE_DEFAULTS){const o=JSON.parse(JSON.stringify(base)),t=input.twitch||{},y=input.youtube||{},k=input.kick||{};
  o.twitch={split:num(t.split,0,100,o.twitch.split),tier1:num(t.tier1,0,1000,o.twitch.tier1),tier2:num(t.tier2,0,1000,o.twitch.tier2),tier3:num(t.tier3,0,1000,o.twitch.tier3),prime:num(t.prime,0,1000,o.twitch.prime),bit:num(t.bit,0,1,o.twitch.bit)};
  o.youtube={share:num(y.share,0,100,o.youtube.share),member:num(y.member,0,1000,o.youtube.member),jewel:num(y.jewel,0,1,o.youtube.jewel)};
  o.kick={share:num(k.share,0,100,o.kick.share),sub:num(k.sub,0,1000,o.kick.sub),kick:num(k.kick,0,1,o.kick.kick)};
  if(input.fx&&typeof input.fx==='object'){const fx={USD:1};for(const [c,r] of Object.entries(input.fx)){const code=String(c).toUpperCase().trim();if(/^[A-Z]{3}$/.test(code)&&code!=='USD'){const v=num(r,0.000001,1000,null);if(v!==null)fx[code]=v;}}o.fx=fx;}
  return o;}

// One support event -> what it is worth. Returns null for things that earn nothing (follows, raids, a gift received).
export function priceSupport(e,s=FINANCE_DEFAULTS){
  const source=String(e?.source||''),platform=['twitch','youtube','kick'].includes(e?.platform)?e.platform:/^YouTube/.test(source)?'youtube':/^Kick/.test(source)?'kick':'twitch';
  const stage=Number(e?.stage)||0,amount=Math.max(0,Math.floor(Number(e?.amount)||0)),qty=Math.max(1,amount),tier=String(e?.tier||'').toLowerCase();
  const out=(kind,q,gross,net,extra={})=>({platform,kind,qty:q,tier:extra.tier||'',gross:cents(gross),net:cents(net),review:extra.review||''});
  if(platform==='twitch'){const T=s.twitch,share=T.split/100;
    const level=/prime/.test(tier)?'prime':/(^|\D)3(000)?\b/.test(tier)?'tier 3':/(^|\D)2(000)?\b/.test(tier)?'tier 2':'tier 1',price=level==='tier 3'?T.tier3:level==='tier 2'?T.tier2:T.tier1;
    if(source==='TwitchCheer'||(!source&&stage===5)){if(!amount)return null;return out('bits',amount,amount*T.bit,amount*T.bit);}
    if(source==='TwitchGiftBomb'||source==='TwitchGiftSub'||(!source&&stage===3))return out('gifted subs',qty,qty*price,qty*price*share,{tier:level==='prime'?'tier 1':level});
    if(source==='TwitchSub'||source==='TwitchReSub'||(!source&&(stage===2||stage===4)))return level==='prime'?out('subs',1,T.tier1,T.prime,{tier:'prime'}):out('subs',1,price,price*share,{tier:level});
    return null;}
  if(platform==='youtube'){const Y=s.youtube,share=Y.share/100;
    if(source==='YouTubeGiftMembershipReceived'||source==='YouTubeNewSubscriber'||stage===1)return null;
    if(source==='YouTubeSuperChat'||source==='YouTubeSuperSticker'){const micro=Number(e.microAmount),code=String(e.currencyCode||'USD').toUpperCase(),rate=s.fx?.[code];
      if(!(micro>0))return out(source==='YouTubeSuperChat'?'super chats':'super stickers',1,0,0,{review:'No amount came with it'+(e.displayAmount?' ('+clean(e.displayAmount,30)+')':'')+'.'});
      if(!rate)return out(source==='YouTubeSuperChat'?'super chats':'super stickers',1,0,0,{review:'No conversion rate for '+code+' ('+clean(e.displayAmount,30)+'): add one on the Finance page, then fix this entry.'});
      const usd=micro/1e6*rate;return out(source==='YouTubeSuperChat'?'super chats':'super stickers',1,usd,usd*share,{tier:code==='USD'?'':code});}
    if(source==='YouTubeJewelsGifted')return amount?out('jewels',amount,amount*Y.jewel,amount*Y.jewel):null;
    if(source==='YouTubeNewSponsor'&&e.isUpgrade===true)return null; // an upgrade is not a new payment we can price
    if(source==='YouTubeMembershipGift'||stage===3)return out('gifted memberships',qty,qty*Y.member,qty*Y.member*share);
    if(stage===2||stage===4)return out('memberships',1,Y.member,Y.member*share);
    return null;}
  const K=s.kick,share=K.share/100;
  if(source==='KickKicksGifted'||(!source&&stage===5))return amount?out('kicks',amount,amount*K.kick,amount*K.kick):null;
  if(stage===3)return out('gifted subs',qty,qty*K.sub,qty*K.sub*share);
  if(stage===2||stage===4)return out('subs',1,K.sub,K.sub*share);
  return null;}

export class Finance{
  constructor({dataDir,now=Date.now,log=()=>{}}={}){this.dataDir=dataDir;this.file=join(dataDir,'finance.json');this.now=now;this.log=log;
    this.state={settings:financeSettings(),income:[],expenses:[],startedAt:0,seq:0};this.saving=null;}
  async load(){try{const raw=JSON.parse(await readFile(this.file,'utf8'));this.state={settings:financeSettings(raw.settings||{}),income:Array.isArray(raw.income)?raw.income:[],expenses:Array.isArray(raw.expenses)?raw.expenses:[],startedAt:Number(raw.startedAt)||0,seq:Number(raw.seq)||0};}catch{}
    if(!this.state.startedAt){this.state.startedAt=this.now();await this.persist();}return this;}
  async persist(){const run=async()=>{try{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,JSON.stringify({schema:1,...this.state}));await rename(tmp,this.file);}catch{}};
    this.saving=(this.saving||Promise.resolve()).then(run);return this.saving;}
  id(p){return p+(++this.state.seq).toString(36)+this.now().toString(36).slice(-4);}
  configure(input={}){this.state.settings=financeSettings(input,this.state.settings);void this.persist();return this.state.settings;}
  // A support event from Fleet Alerts. Each one is recorded once (its alert id).
  record(e){if(!e||e.test)return null;const ref=e.id?'fleet:'+String(e.id):'';if(ref&&this.state.income.some(x=>x.ref===ref))return null;
    const p=priceSupport(e,this.state.settings);if(!p)return null;
    const row={id:this.id('i'),at:Number(e.at)>0&&Math.abs(Number(e.at)-this.now())<3600000?Number(e.at):this.now(),...p,name:clean(e.name,60),source:clean(e.source,40),auto:true,ref,note:''};
    return this.push('income',row);}
  push(list,row){const L=this.state[list];L.push(row);if(L.length>LIMIT)L.splice(0,L.length-LIMIT);void this.persist();return row;}
  addIncome(input={}){const platform=FINANCE_PLATFORMS.includes(input.platform)?input.platform:'other',net=cents(input.net??input.amount),gross=cents(input.gross??net);
    if(!(net>0&&net<=1e7))throw new Error('Enter an amount above zero.');const kind=clean(input.kind,40)||'other';
    return this.push('income',{id:this.id('i'),at:this.when(input.at),platform,kind,qty:Math.max(1,Math.floor(Number(input.qty)||1)),tier:'',gross:Math.max(gross,net),net,review:'',name:clean(input.name,60),source:'manual',auto:false,ref:clean(input.ref,80),note:clean(input.note,200)});}
  addExpense(input={}){const amount=cents(input.amount);if(!(amount>0&&amount<=1e7))throw new Error('Enter a cost above zero.');const label=clean(input.label,120);if(!label)throw new Error('Say what it was.');
    const ref=clean(input.ref,80);if(ref&&this.state.expenses.some(x=>x.ref===ref))return null;
    return this.push('expenses',{id:this.id('x'),at:this.when(input.at),category:EXPENSE_CATEGORIES.includes(input.category)?input.category:'Other',label,amount,note:clean(input.note,200),auto:!!input.auto,ref});}
  when(at){const t=Number(at);return t>1e12&&t<this.now()+86400000?t:this.now();}
  remove(id){for(const list of ['income','expenses']){const i=this.state[list].findIndex(x=>x.id===id);if(i>=0){const [row]=this.state[list].splice(i,1);void this.persist();return row;}}throw new Error('That entry is no longer there.');}
  // Fix an entry by hand (a Super Chat in a currency with no rate, a prize that cost something else).
  amend(id,input={}){const inc=this.state.income.find(x=>x.id===id);if(inc){const net=cents(input.net??input.amount);if(!(net>=0&&net<=1e7))throw new Error('Enter an amount.');inc.net=net;inc.gross=Math.max(cents(input.gross??inc.gross),net);inc.review='';inc.edited=true;if(input.note!==undefined)inc.note=clean(input.note,200);void this.persist();return inc;}
    const exp=this.state.expenses.find(x=>x.id===id);if(!exp)throw new Error('That entry is no longer there.');const amount=cents(input.amount);if(!(amount>=0&&amount<=1e7))throw new Error('Enter a cost.');exp.amount=amount;exp.edited=true;if(input.note!==undefined)exp.note=clean(input.note,200);void this.persist();return exp;}
  // The latest run of activity: entries with no more than six hours between them.
  streamStart(){const times=[...this.state.income,...this.state.expenses].map(x=>x.at).sort((a,b)=>b-a);if(!times.length)return 0;let start=times[0];for(const t of times){if(start-t>GAP)break;start=t;}return start;}
  sum(from,to=Infinity){const platforms=Object.fromEntries(FINANCE_PLATFORMS.map(p=>[p,{gross:0,net:0,count:0,kinds:{}}])),categories={};let gross=0,net=0,spent=0,review=0;
    for(const r of this.state.income){if(r.at<from||r.at>=to)continue;const P=platforms[r.platform]||platforms.other,K=P.kinds[r.kind]||(P.kinds[r.kind]={qty:0,gross:0,net:0});
      P.gross+=r.gross;P.net+=r.net;P.count++;K.qty+=r.qty;K.gross+=r.gross;K.net+=r.net;gross+=r.gross;net+=r.net;if(r.review)review++;}
    for(const r of this.state.expenses){if(r.at<from||r.at>=to)continue;categories[r.category]=cents((categories[r.category]||0)+r.amount);spent+=r.amount;}
    for(const P of Object.values(platforms)){P.gross=cents(P.gross);P.net=cents(P.net);for(const K of Object.values(P.kinds)){K.gross=cents(K.gross);K.net=cents(K.net);}}
    return {from,gross:cents(gross),income:cents(net),expenses:cents(spent),net:cents(net-spent),platforms,categories,review};}
  view(){const now=this.now(),d=new Date(now),day=new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime(),month=new Date(d.getFullYear(),d.getMonth(),1).getTime(),year=new Date(d.getFullYear(),0,1).getTime(),stream=this.streamStart();
    const last=Math.max(0,...this.state.income.map(x=>x.at),...this.state.expenses.map(x=>x.at));
    return {settings:this.state.settings,defaults:FINANCE_DEFAULTS,categories:EXPENSE_CATEGORIES,platforms:FINANCE_PLATFORMS,startedAt:this.state.startedAt,now,
      periods:{stream:{...this.sum(stream||now),live:!!last&&now-last<GAP},today:this.sum(day),month:this.sum(month),year:this.sum(year),all:this.sum(0)},
      income:this.state.income.slice(-150).reverse(),expenses:this.state.expenses.slice(-150).reverse(),counts:{income:this.state.income.length,expenses:this.state.expenses.length}};}
  csv(){const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"',rows=[['type','date','platform or category','what','name','quantity','tier','gross','your share or cost','automatic','note'].join(',')];
    for(const r of this.state.income)rows.push(['income',new Date(r.at).toISOString(),r.platform,r.kind,r.name,r.qty,r.tier,r.gross,r.net,r.auto?'yes':'no',r.review||r.note].map(q).join(','));
    for(const r of this.state.expenses)rows.push(['expense',new Date(r.at).toISOString(),r.category,r.label,'','','','',r.amount,r.auto?'yes':'no',r.note].map(q).join(','));return rows.join('\r\n');}
}
