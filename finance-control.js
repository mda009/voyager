/* Voyager Control > Finance (3.27.0). Income and expenses as they happen. Owner-only; nothing here is shown on stream. */
(()=>{'use strict';
const $=id=>document.getElementById(id),hosted=location.protocol==='http:'&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;};
const PERIODS=[['stream','This stream'],['today','Today'],['month','This month'],['year','This year'],['all','All time']];
const PLAT={twitch:['Twitch','#a970ff'],youtube:['YouTube','#ff6b6b'],kick:['Kick','#53fc18'],other:['Other','#6cb6ff']};
let token='',view=null,period='stream',busy=false,ratesDirty=false;
try{const p=localStorage.getItem('voyager.finance.period');if(PERIODS.some(x=>x[0]===p))period=p;}catch{}
const notice=(text,bad)=>{const n=$('notice');n.hidden=!text;n.textContent=text||'';n.dataset.state=bad?'error':'ok';};
async function api(path,body){
  if(!token)token=(await(await fetch('/api/admin')).json()).token;
  const r=await fetch(path,{method:body?'POST':'GET',headers:{'X-Voyager-Token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||'Voyager answered '+r.status);return d;
}
const money=v=>{const n=Number(v)||0;return (n<0?'−':'')+'$'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});};
const when=t=>{const d=new Date(t),today=new Date().toDateString()===d.toDateString();return (today?'':d.toLocaleDateString([], {day:'numeric',month:'short'})+' ')+d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});};
const cap=s=>String(s||'').replace(/^./,c=>c.toUpperCase());
function what(r){const q=Number(r.qty)||1;
  if(r.kind==='bits'||r.kind==='kicks'||r.kind==='jewels')return q.toLocaleString()+' '+r.kind;
  if(r.kind==='subs'||r.kind==='memberships')return (r.kind==='subs'?'Sub':'Membership')+(r.tier?' · '+cap(r.tier):'');
  if(r.kind==='gifted subs'||r.kind==='gifted memberships')return q.toLocaleString()+' '+(q===1?r.kind.replace(/s$/,''):r.kind)+(r.tier&&r.tier!=='tier 1'?' · '+cap(r.tier):'');
  if(r.kind==='super chats'||r.kind==='super stickers')return cap(r.kind.replace(/s$/,''))+(r.tier?' · '+r.tier:'');
  return cap(r.kind)+(q>1?' × '+q:'');}
function removeButton(id,label){const b=el('button','', '✕');b.type='button';b.title='Remove this '+label;let armed=0;
  b.onclick=async()=>{if(Date.now()-armed>5000){armed=Date.now();b.textContent='Sure?';setTimeout(()=>{if(Date.now()-armed>=5000)b.textContent='✕';},5200);return;}
    try{view=await api('/api/finance/remove',{id});render();}catch(e){notice(e.message,true);}};return b;}
function fixButton(r){const b=el('button','','Set');b.type='button';b.title='Set your share for this entry';
  b.onclick=async()=>{const cell=b.parentElement;cell.textContent='';const i=el('input');i.type='number';i.min='0';i.step='0.01';i.style.width='80px';i.placeholder='US$';const ok=el('button','','OK');ok.type='button';cell.append(i,ok);i.focus();
    ok.onclick=async()=>{try{view=await api('/api/finance/amend',{id:r.id,net:Number(i.value)});render();}catch(e){notice(e.message,true);}};};return b;}
function render(){
  if(!view)return;const P=view.periods[period]||view.periods.stream;
  const bar=$('periods');bar.textContent='';for(const [k,label] of PERIODS){const b=el('button','',k==='stream'&&!view.periods.stream.live?'Last stream':label);b.type='button';b.setAttribute('aria-pressed',String(k===period));b.onclick=()=>{period=k;try{localStorage.setItem('voyager.finance.period',k);}catch{}render();};bar.append(b);}
  $('since-note').textContent=period==='stream'?(P.from&&(P.income||P.expenses)?'Since '+when(P.from):'No activity yet'):period==='all'?'Tracking since '+new Date(view.startedAt).toLocaleDateString([], {day:'numeric',month:'long',year:'numeric'}):'';
  $('t-income').textContent=money(P.income);$('t-gross').textContent='Viewers paid about '+money(P.gross);
  $('t-expenses').textContent=money(P.expenses);const cats=Object.entries(P.categories||{}).sort((a,b)=>b[1]-a[1]);$('t-cats').textContent=cats.length?cats.slice(0,2).map(([c,v])=>c+' '+money(v)).join(' · '):'Nothing spent';
  $('t-net').textContent=money(P.net);$('tile-net').classList.toggle('neg',P.net<0);
  const count=Object.values(P.platforms).reduce((t,p)=>t+p.count,0);$('t-count').textContent=count.toLocaleString();$('t-review').textContent=P.review?P.review+' need an amount set (marked below)':'Subs, gifts, bits, Super Chats…';
  const box=$('plats');box.textContent='';
  for(const key of view.platforms){const p=P.platforms[key],[name,color]=PLAT[key],card=el('section','card fi-plat');card.style.setProperty('--c',color);
    card.append(el('h3','',name),el('b','',money(p.net)),el('small','',p.count?'from '+money(p.gross)+' paid · '+(P.income>0?Math.round(p.net/P.income*100):0)+'% of income':'Nothing yet'));
    const ul=el('ul');for(const [k,v] of Object.entries(p.kinds).sort((a,b)=>b[1].net-a[1].net)){const li=el('li');li.append(el('span','',cap(k)+' × '+v.qty.toLocaleString()),el('span','',money(v.net)));ul.append(li);}
    if(ul.children.length)card.append(ul);box.append(card);}
  const live=$('live-pill');live.dataset.state=view.connected?'ok':'wait';live.textContent=view.connected?'Listening':'Streamer.bot not connected';
  const ib=$('income');ib.textContent='';
  for(const r of view.income){const tr=el('tr',r.review?'review':''),[name,color]=PLAT[r.platform]||PLAT.other;
    const from=el('td');const dot=el('span','fi-dot');dot.style.setProperty('--c',color);from.append(dot,document.createTextNode(r.name||name));from.append(el('small','',name+(r.auto?'':' · by hand')));
    const w=el('td','',what(r));if(r.review||r.note)w.append(el('small','',r.review||r.note));
    const act=el('td','n');if(r.review)act.append(fixButton(r));act.append(removeButton(r.id,'entry'));
    tr.append(el('td','',when(r.at)),from,w,el('td','n',money(r.gross)),el('td','n',money(r.net)),act);ib.append(tr);}
  $('income-empty').hidden=view.income.length>0;
  const eb=$('expenses');eb.textContent='';
  for(const r of view.expenses){const tr=el('tr'),w=el('td','',r.label);w.append(el('small','',r.category+(r.auto?' · added by itself':'')+(r.note&&r.note!=='Prize wheel'?' · '+r.note:'')));const act=el('td','n');act.append(removeButton(r.id,'expense'));
    tr.append(el('td','',when(r.at)),w,el('td','n',money(r.amount)),act);eb.append(tr);}
  $('expenses-empty').hidden=view.expenses.length>0;
  const sel=$('expense-category');if(!sel.options.length)for(const c of view.categories){const o=el('option','',c);o.value=c;sel.append(o);}
  if(!ratesDirty){const f=$('rates'),s=view.settings;for(const i of f.querySelectorAll('input[name]')){if(i.name==='fx'){i.value=Object.entries(s.fx).filter(([c])=>c!=='USD').map(([c,r])=>c+' '+r).join(', ');continue;}const [g,k]=i.name.split('.');i.value=s[g][k];}}
}
async function refresh(){if(busy)return;try{view=await api('/api/finance');render();}catch(e){notice(e.message,true);}}
const dateOf=v=>{if(!v)return undefined;const d=new Date(v+'T12:00:00');if(new Date().toDateString()===d.toDateString())return undefined;return d.getTime();};
$('income-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);busy=true;
  try{view=await api('/api/finance/income',{platform:f.get('platform'),kind:f.get('kind')||'other',net:Number(f.get('net')),note:f.get('note'),at:dateOf(f.get('date'))});e.target.reset();notice('Income added.');render();}catch(err){notice(err.message,true);}busy=false;};
$('expense-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);busy=true;
  try{view=await api('/api/finance/expense',{category:f.get('category'),label:f.get('label'),amount:Number(f.get('amount')),note:f.get('note'),at:dateOf(f.get('date'))});e.target.reset();notice('Expense added.');render();}catch(err){notice(err.message,true);}busy=false;};
$('rates').oninput=()=>{ratesDirty=true;};
function ratesBody(){const out={twitch:{},youtube:{},kick:{},fx:{}};for(const i of $('rates').querySelectorAll('input[name]')){if(i.name==='fx'){for(const m of String(i.value).toUpperCase().matchAll(/([A-Z]{3})\s*[:=]?\s*([0-9]*\.?[0-9]+)/g))out.fx[m[1]]=Number(m[2]);continue;}const [g,k]=i.name.split('.');out[g][k]=Number(i.value);}return out;}
$('rates').onsubmit=async e=>{e.preventDefault();try{view=await api('/api/finance/settings',ratesBody());ratesDirty=false;notice('Rates saved. They apply to new entries.');render();}catch(err){notice(err.message,true);}};
$('rates-reset').onclick=async()=>{try{view=await api('/api/finance/settings',view.defaults);ratesDirty=false;notice('Rates are back to the defaults.');render();}catch(err){notice(err.message,true);}};
$('export').onclick=async()=>{try{const d=await api('/api/finance/export'),a=el('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+d.csv],{type:'text/csv'}));a.download='voyager-finance-'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}catch(e){notice(e.message,true);}};
if(!hosted){$('not-hosted').hidden=false;}else{refresh();setInterval(refresh,3000);}
})();
