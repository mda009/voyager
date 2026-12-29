/* Voyager Control > Missions (2.13). Edit weekly missions, see who finished, and pay rewards through the
   Points Ledger's audited preview/apply (the same path as Points > member controls). */
(()=>{'use strict';
const $=id=>document.getElementById(id),hosted=location.protocol==='http:'&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;};
let token='',view=null,missions=[],paying=false,points=null,medalNames={},dirty=false;
// 3.21.7: edits used to be thrown away by the page's own 30-second refresh unless a text box happened to have the cursor in it.
// Now any change marks the list as unsaved, and the refresh leaves the list alone until it is saved or discarded.
const pick=v=>v.missions.map(({id,title,type,target,reward,platform,enabled})=>({id,title,type,target,reward,platform,enabled}));
function showDirty(){const b=$('save-missions');if(b){b.textContent=dirty?'Save missions (unsaved changes)':'Save missions';b.classList.toggle('primary',true);}const d=$('discard-missions');if(d)d.hidden=!dirty;}
const touch=()=>{if(!dirty){dirty=true;showDirty();}};
addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
const notice=(text,bad)=>{const n=$('notice');n.hidden=!text;n.textContent=text||'';n.dataset.state=bad?'error':'ok';};
async function api(path,body){
  if(!token)token=(await(await fetch('/api/admin')).json()).token;
  const r=await fetch(path,{method:body?'POST':'GET',headers:{'X-Voyager-Token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||'Voyager answered '+r.status);return d;
}
const when=t=>new Date(t).toLocaleString(undefined,{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
function render(){
  if(!view)return;
  renderShow();
  $('week-note').textContent='This week ends '+when(view.week.endsAt)+' · '+view.members+' members tracked';
  const box=$('missions');box.textContent='';
  missions.forEach((m,i)=>{
    const live=view.missions.find(x=>x.id===m.id);
    const card=el('article','card cm-mission'+(m.enabled?'':' off'));
    const head=el('div','cm-mhead');
    const title=el('input','cm-title');title.value=m.title;title.maxLength=40;title.setAttribute('aria-label','Mission name');title.oninput=()=>{m.title=title.value;touch();};
    const on=el('label','cm-on');const cb=el('input');cb.type='checkbox';cb.checked=m.enabled;cb.onchange=()=>{m.enabled=cb.checked;touch();render();};on.append(cb,' On');
    const del=el('button','link','Remove');del.type='button';del.onclick=()=>{missions.splice(i,1);touch();render();};
    const mv=(label,to,tip)=>{const b=el('button','link',label);b.type='button';b.title=tip;b.setAttribute('aria-label',tip);b.disabled=to<0||to>=missions.length;b.onclick=()=>{missions.splice(to,0,missions.splice(i,1)[0]);touch();render();};return b;};
    head.append(title,on,mv('↑',i-1,'Move up'),mv('↓',i+1,'Move down'),del);card.append(head);
    const row=el('div','cm-fields');
    const type=el('select');for(const [k,t] of Object.entries(view.types)){const o=el('option','',t.label);o.value=k;o.selected=k===m.type;type.append(o);}type.onchange=()=>{m.type=type.value;const nt=view.types[m.type]||{},mx=m.type==='earnPoints'?10000000:nt.max||7;if(!(m.target>=1))m.target=1;if(m.target>mx)m.target=mx;/* 3.21.7: a goal left over from the old type no longer blocks the save */touch();render();};
    const lt=el('label','','What to do');lt.append(type);
    const mid=view.missionMedals?.[m.type];if(mid){const tag=el('span','cm-medal','⬢ Works toward '+(medalNames[mid]||mid));tag.title='Progress this week counts toward the '+(medalNames[mid]||mid)+' medal too.';lt.append(tag);}
    const t=view.types[m.type]||{},max=m.type==='earnPoints'?10000000:t.max||7;if(t.max===1)m.target=1;
    const goal=el('input');goal.type='number';goal.min='1';goal.max=String(max);goal.value=m.target;goal.disabled=max===1;goal.oninput=()=>{m.target=Number(goal.value);touch();};
    const lg=el('label','','Goal ('+(view.types[m.type]?.unit||'')+')');lg.append(goal);
    const reward=el('input');reward.type='number';reward.min='0';reward.max=String(view.rewardMax||50);reward.value=m.reward;reward.oninput=()=>{m.reward=Math.min(view.rewardMax||50,Number(reward.value));touch();};reward.onchange=()=>{reward.value=m.reward;};
    const lr=el('label','','Reward (max '+(view.rewardMax||50)+' points)');lr.append(reward);
    const plat=el('select');for(const [k,label] of Object.entries(view.platforms||{all:'All platforms'})){const o=el('option','',label);o.value=k;o.selected=k===(m.platform||'all');plat.append(o);}plat.onchange=()=>{m.platform=plat.value;touch();};
    const lp=el('label','','Platform');lp.append(plat);
    row.append(lt,lg,lr,lp);card.append(row);
    if(t.support)card.append(el('p','st-hint cm-sub-hint',m.type==='subscribe'?'Counts a new sub, a renewal (resub / membership milestone) or a gifted sub received this week.':m.type==='giftSubs'?'Counts subs or memberships gifted this week. Anonymous gifts can\'t be credited.':'Counts anyone who renews this week with at least this many months.'));
    if(live){
      const stat=el('div','cm-stat');stat.append(el('b','',String(live.completed)),' finished · '+live.started+' started');card.append(stat);
      const ul=el('ul','cm-progress');
      for(const p of live.top.slice(0,5)){const li=el('li');const bar=el('span','cm-bar');const fill=el('i');fill.style.width=Math.round(p.progress/live.target*100)+'%';bar.append(fill);li.append(el('span','cm-name',p.name),bar,el('span','cm-num',p.done?'✓':p.progress+' / '+live.target));ul.append(li);}
      if(!live.top.length)ul.append(el('li','cm-empty','Nobody has started yet this week.'));
      card.append(ul);
    }else card.append(el('p','st-hint','Save to start tracking this mission.'));
    box.append(card);
  });
  $('add-mission').disabled=missions.length>=8;
  renderIdeas();
  const owed=$('owed');owed.textContent='';
  const rows=view.payables.slice().sort((a,b)=>(a.status==='paid')-(b.status==='paid')||b.week-a.week);
  for(const p of rows){
    const li=el('li','cm-owe');li.dataset.status=p.status;
    const who=el('div');who.append(el('b','',p.name),el('span','',p.title+' · '+(p.label||(p.week===view.week.id?'this week':'last week'))));
    li.append(who,el('span','cm-amt','+'+p.reward.toLocaleString()),el('span','cm-st',p.status==='paid'?'Paid':p.status==='accruing'?'Accruing · paid when the run ends':!p.payable?'No points account':p.status==='failed'?'Failed':'Owed'));
    if(p.note)li.title=p.note;owed.append(li);
  }
  if(!rows.length)owed.append(el('li','cm-empty','Nothing owed yet.'));
  const sup=view.support||{},subTypes=missions.some(m=>view.types[m.type]?.support);
  $('sub-status').hidden=!subTypes;
  $('sub-status').textContent=!sup.updatedAt?'Subscriber missions are waiting for data. Install Voyager - Community Tracker, update Voyager - Stream Stats to v6 and keep Voyager running (it reads subs through the Public website publisher).':sup.tracked+' recent subscribers and gifters tracked · last read '+new Date(sup.updatedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})+'.';
  const due=rows.filter(p=>p.status!=='paid'&&p.payable);
  $('pay-summary').textContent=due.length?due.length+' payments · '+due.reduce((a,p)=>a+p.reward,0).toLocaleString()+' points':'All paid';
  $('pay-all').disabled=paying||!due.length||!!view.autoPay?.busy;
  // 2.21.12 auto-pay status
  const ap=view.autoPay,cb=$('autopay'),pill=$('autopay-pill');if(ap&&cb){if(document.activeElement!==cb)cb.checked=!!ap.enabled;
    const ago=at=>at?Math.max(0,Math.round((Date.now()-at)/60000))+' min ago':'';
    // 2.50.0 over-allocation guard: why auto-pay was switched off, what it refused to pay twice, what it is holding
    const gn=$('guard-note');if(gn){const parts=[];if(ap.pausedBy&&!ap.enabled)parts.push('Auto-pay was switched off by the points check ('+ago(ap.pausedAt)+'): '+ap.pausedBy+' Tick Pay automatically to switch it back on once you have looked.');
      if(ap.held?.length)parts.push('Held, over the daily limit: '+ap.held.slice(0,6).map(h=>h.name+' '+h.reward+' ('+h.title+')').join('; ')+(ap.held.length>6?' and '+(ap.held.length-6)+' more':'')+'. They stay owed; pay by hand if they are right.');
      if(ap.stopped?.length)parts.push('Repeat payments stopped: '+ap.stopped.slice(0,4).map(h=>h.name+' '+h.reward+' ('+h.title+')').join('; ')+'.');
      if(ap.waitWhy)parts.unshift(ap.waitWhy+' Nothing has been marked failed.');if(ap.unanswered)parts.push(ap.unanswered+' payment'+(ap.unanswered===1?' has':'s have')+' had no answer yet; Voyager is checking with the ledger before trying again, so nothing is paid twice.');
      if(ap.found?.length)parts.push('Not paid again, already in the ledger: '+ap.found.slice(0,4).map(h=>h.name+' '+h.reward+' ('+h.title+')').join('; ')+(ap.found.length>4?' and more':'')+'.');
      gn.hidden=!parts.length;gn.textContent=parts.join(' ');
      if(ap.guard){if(document.activeElement!==$('guard-member'))$('guard-member').value=ap.guard.memberDayLimit;if(document.activeElement!==$('guard-day'))$('guard-day').value=ap.guard.dayLimit;}}
    if(ap.busy){pill.dataset.state='wait';pill.textContent='Paying… '+(ap.progress?ap.progress.done+' of '+ap.progress.total:'');}
    else if(ap.waitWhy){pill.dataset.state='warn';pill.textContent='Waiting · '+ap.waitWhy.slice(0,90);}
    else if(!ap.enabled){pill.dataset.state=ap.pending?'warn':'';pill.textContent=ap.pending?'OFF · '+ap.pending+' rewards owed are not being paid':'Off · pay by hand';}
    else if(ap.last?.failed){pill.dataset.state='warn';pill.textContent=ap.last.failed+' failed '+ago(ap.last.at)+(ap.last.message?' · '+ap.last.message.slice(0,80):'');}
    else if(ap.pending){pill.dataset.state='wait';pill.textContent=ap.pending+' waiting · pays when Streamer.bot is connected';}
    else{pill.dataset.state='ok';pill.textContent='On · '+(ap.last?.at?'last paid '+ago(ap.last.at):'nothing owed');}}
}
async function load(){try{view=await api('/api/community');if(!dirty)missions=pick(view);render();}catch(e){notice(e.message,true);}}
$('show-missions').onclick=async()=>{try{const showing=view?.panel?.visible&&view.panel.config.kind==='missions';const r=await api('/api/community/panel',showing?{visible:false}:{config:{...(view?.panel?.config||{}),kind:'missions'},visible:true});view.panel=r.panel;notice(showing?'Missions panel hidden.':'Missions panel is on stream. Change its size and position in Seasons › Show on stream.');renderShow();}catch(e){notice(e.message,true);}};
function renderShow(){const on=view?.panel?.visible&&view.panel.config.kind==='missions';$('show-missions').textContent=on?'Hide from stream':'Show on stream';}
$('add-mission').onclick=()=>{missions.push({id:'m'+Date.now().toString(36),title:'New mission',type:'earnPoints',target:300,reward:25,platform:'all',enabled:true});touch();render();};
// 2.20.21: mission ideas, each tied to a medal. Add one, then Save missions.
function renderIdeas(){
  const box=$('ideas');if(!box||!view?.ideas)return;box.textContent='';
  for(const idea of view.ideas){
    const have=missions.some(m=>m.id===idea.id),card=el('div','cm-idea');
    const mid=view.missionMedals?.[idea.type];
    card.append(el('b','',idea.title),el('span','cm-idea-what',idea.blurb),el('span','cm-medal','⬢ '+(medalNames[mid]||mid||'')+' · +'+idea.reward+' pts'));
    const b=el('button','',have?'Added':'+ Add');b.type='button';b.disabled=have||missions.length>=8;
    b.onclick=()=>{missions.push({id:idea.id,title:idea.title,type:idea.type,target:idea.target,reward:idea.reward,platform:'all',enabled:true});touch();render();notice(idea.title+' added. Save missions to start it (up to 8 missions).');};
    card.append(b);box.append(card);
  }
}
(async()=>{try{if(!hosted)return;const r=await fetch('/api/admin');token=token||(await r.json()).token;const m=await(await fetch('/api/medals',{headers:{'X-Voyager-Token':token}})).json();medalNames=Object.fromEntries((m.catalogue||[]).map(x=>[x.id,x.name]));if(view)render();}catch{}})();
$('save-missions').onclick=async()=>{try{view=await api('/api/community/missions',{missions});missions=pick(view);dirty=false;showDirty();notice('Missions saved.');render();}catch(e){notice('Not saved: '+e.message,true);}};
if($('discard-missions'))$('discard-missions').onclick=()=>{if(!view)return;missions=pick(view);dirty=false;showDirty();render();notice('Changes discarded. The list is back to the saved missions.');};
$('autopay').onchange=async()=>{try{const r=await api('/api/community/autopay',{enabled:$('autopay').checked});view.autoPay=r.autoPay;render();notice($('autopay').checked?'Auto-pay on: owed points are paid as they come.':'Auto-pay off: use Pay all owed now.');}catch(e){notice(e.message,true);}};
// 3.11.0: Pay all owed now runs in Voyager's own guarded queue (the same one auto-pay uses). This page no longer pays through its
// own connection, so a slow answer cannot pay a reward twice and two open pages cannot pay the same list at once.
async function followPay(reload,label){paying=true;for(let i=0;i<900;i++){await new Promise(r=>setTimeout(r,1500));const v=await reload();const ap=v?.autoPay||v;const pr=ap?.progress;if(pr&&!ap.busy){paying=false;
    const bits=[pr.paid+' paid'];if(pr.already)bits.push(pr.already+' already in the ledger (not paid again)');if(pr.failed)bits.push(pr.failed+' failed');const left=pr.total-pr.paid-pr.already-pr.failed;if(left>0)bits.push(left+' waiting');
    notice(label+': '+bits.join(', ')+'.'+(ap.waitWhy?' '+ap.waitWhy:pr.failed?' Hover a failed row to see why.':''),pr.failed>0||left>0);await reload();return;}
    if(pr)notice(label+'… '+pr.done+' of '+pr.total);}paying=false;}
$('pay-all').onclick=async()=>{
  const due=view.payables.filter(p=>p.status!=='paid'&&p.payable);if(!due.length)return;
  if(!confirm('Pay '+due.length+' rewards ('+due.reduce((a,p)=>a+p.reward,0).toLocaleString()+' points)? Anything the ledger shows as already paid is skipped.'))return;
  try{const r=await api('/api/community/pay-now',{});notice(r.message);if(r.autoPay)view.autoPay=r.autoPay;if(!r.started&&!r.autoPay?.busy){await load();return;}render();await followPay(async()=>{await load();return view;},'Paying');}catch(e){paying=false;notice(e.message,true);render();}
};
// 2.16.1: subscriber rewards follow the Currency System's own sub and gift points (read from Points history).
const GIFT_EVENTS=['TwitchGiftSub','KickGiftSubscription','YouTubeMembershipGift'],SUB_EVENTS=['TwitchSub','TwitchReSub','KickSubscription','KickResubscription','YouTubeNewSponsor','YouTubeMemberMileStone'];
const ALIGN_DEFAULTS={supporter:250,gifter:250,veteran:125,crew:250,'gift-fleet':200};let detected=null,alignEdited=false,autoTried=false;
const mode=list=>{const c=new Map();for(const v of list)c.set(v,(c.get(v)||0)+1);return [...c.entries()].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0]?.[0]??null;};
async function readAllocation(){
  const found={gift:[],sub:[]};
  for(const [kind,events] of [['gift',GIFT_EVENTS],['sub',SUB_EVENTS]])for(const ev of events){
    try{const r=await points.call('history',{pointsQuery:ev,pointsKind:'all',pointsPlatform:'all',pointsLimit:'300'});
      for(const e of r?.entries||[])if(e.actionLabel==='StreamUP / '+ev&&Number(e.delta)>0)found[kind].push(Number(e.delta));}catch{}
  }
  return {gift:mode(found.gift),sub:mode(found.sub),giftCount:found.gift.length,subCount:found.sub.length};
}
function renderAlign(){
  const st=$('align-state');if(!detected){st.dataset.state='wait';st.textContent=points?.transportReady?'Reading points history…':'Waiting for Points Ledger';return;}
  const parts=[];if(detected.gift!==null)parts.push(detected.gift.toLocaleString()+' per gift ('+detected.giftCount+' seen)');if(detected.sub!==null)parts.push(detected.sub.toLocaleString()+' per sub ('+detected.subCount+' seen)');
  st.dataset.state=parts.length?'ok':'wait';st.textContent=parts.length?'Found: '+parts.join(' · '):'No sub or gift events in Points history yet';
  if(!alignEdited){if(detected.gift!==null)$('align-gift').value=detected.gift;if(detected.sub!==null)$('align-sub').value=detected.sub;}
}
for(const id of ['align-gift','align-sub'])$(id).addEventListener('input',()=>{alignEdited=true;});
async function applyAlign(gift,sub,auto){
  const G=Number.isInteger(gift)&&gift>=0?gift:sub,S=Number.isInteger(sub)&&sub>=0?sub:gift;if(!Number.isInteger(G)||!Number.isInteger(S))throw new Error('Enter the points per gifted sub (and per sub if different).');
  const cap=v=>Math.min(view?.rewardMax||50,v);// missions are capped at 50 points (2.20.21); season goals keep the full payout
  const next=missions.map(m=>m.type==='subscribe'?{...m,reward:cap(S)}:m.type==='giftSubs'?{...m,reward:cap(G)}:m.type==='loyalSub'?{...m,reward:cap(Math.round(S/2))}:m);
  view=await api('/api/community/missions',{missions:next});missions=pick(view);dirty=false;showDirty();
  // 2.20.48: community goals keep the rewards you set on the Community goals page; only the supporter bonus follows.
  view=await api('/api/community/season',{supportBonus:G});
  $('align-note').textContent=(auto?'Matched automatically: ':'Saved: ')+'Crew Supporter '+cap(S)+', Fleet Gifter '+cap(G)+', Veteran Crew '+cap(Math.round(S/2))+' (missions max '+(view?.rewardMax||50)+'), supporter bonus '+G+'.';
  render();
}
$('align-apply').onclick=async()=>{try{await applyAlign(parseInt($('align-gift').value,10),parseInt($('align-sub').value,10),false);notice('Subscriber rewards now match your Currency System.');}catch(e){notice(e.message,true);}};
async function detectAllocation(){
  if(autoTried||!points?.transportReady||!view)return;autoTried=true;
  detected=await readAllocation();renderAlign();
  if(detected.gift===null&&detected.sub===null)return;
  // Untouched defaults are matched automatically once; anything you edited yourself is left for the button.
  const untouched=missions.filter(m=>ALIGN_DEFAULTS[m.id]!==undefined).every(m=>m.reward===ALIGN_DEFAULTS[m.id])&&(view.goals||[]).filter(g=>ALIGN_DEFAULTS[g.id]!==undefined).every(g=>g.reward===ALIGN_DEFAULTS[g.id]);
  if(untouched&&!dirty)try{await applyAlign(detected.gift,detected.sub,true);notice('Subscriber rewards were matched to your Currency System ('+(detected.gift??detected.sub)+' per gift).');}catch(e){notice(e.message,true);}
}
setInterval(()=>{if(!autoTried)detectAllocation();},3000);
// 2.49.0: end-of-stream points check (reads the Points Ledger; reports only).
let pcheck=null,pchecking=false;
function renderCheck(){const v=pcheck;if(!v||!$('pcheck'))return;const n=x=>Number(x||0).toLocaleString(),r=v.latest,pill=$('pcheck-pill');
  if(document.activeElement!==$('pcheck-max'))$('pcheck-max').value=v.settings.maxEarned;$('pcheck-on').checked=!!v.settings.enabled;$('pcheck-run').disabled=pchecking;
  const ul=$('pcheck-flags');ul.textContent='';
  if(!r){pill.textContent=pchecking?'Checking…':v.error?'Ledger not found':'No stream checked yet';pill.dataset.state=v.error?'error':'wait';$('pcheck-stats').textContent=v.error||'';$('pcheck-more').hidden=true;return;}
  pill.textContent=pchecking?'Checking…':r.verdict==='fault'?n(r.excess)+' points too many':r.verdict==='review'?r.flagCount+' to review':'All in order';pill.dataset.state=pchecking?'wait':r.verdict==='fault'?'error':r.verdict==='review'?'wait':'ok';
  const d=new Date(r.start),h=Math.floor(r.minutes/60),m=r.minutes%60;
  $('pcheck-stats').textContent=(r.final?'Stream of ':'Stream so far, ')+d.toLocaleDateString()+' '+d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})+' · '+(h?h+' h ':'')+m+' min · '+(r.gamesPlayed?r.games.map(g=>g.played+' '+g.name+(g.game==='quiz'?' questions':'')).join(', '):'no games')+' · '+n(r.total)+' points to '+n(r.earners)+' members ('+r.groups.slice(0,4).map(g=>g.name+' '+n(g.points)).join(', ')+')'+(v.error?' · '+v.error:'');
  if(!r.flags.length)ul.append(el('li','','Nothing unusual: every reward was paid once, at its own size, and watch time matches the length of the stream.'));
  for(const f of r.flags.slice(0,40)){const li=el('li');li.append(el('b','',(f.level==='fault'?'Fault':'Review')+(f.name?' · '+f.name:'')+': '),document.createTextNode(f.text+(f.excess?' '+n(f.excess)+' too many.':'')));if(f.level==='fault')li.style.color='#ff9d8a';ul.append(li);}
  if(r.flagCount>40)ul.append(el('li','','…and '+(r.flagCount-40)+' more.'));
  const t=$('pcheck-table');t.textContent='';$('pcheck-more').hidden=!r.members.length;const head=el('tr');for(const c of ['Member','Earned','Watch time','Voyager rewards','Stream events','Other','Flags'])head.append(el('th','',c));t.append(head);
  for(const x of r.members.slice(0,40)){const g=x.groups||{},tr=el('tr');for(const c of [x.name,n(x.earned),n(g.watch),n(g.voyager),n(g.events),n((g.first||0)+(g.unclassified||0)+(g.other||0)+(g.membership||0)),x.flags||''])tr.append(el('td','',c));t.append(tr);}
  for(const c of t.querySelectorAll('th,td')){c.style.padding='5px 8px';c.style.textAlign=c.cellIndex?'right':'left';c.style.borderBottom='1px solid rgba(151,223,255,.1)';c.style.whiteSpace='nowrap';}}
async function loadCheck(){try{pcheck=await api('/api/community/points-check');}catch(e){pcheck={settings:{maxEarned:1000,enabled:true},latest:null,error:e.message};}renderCheck();}
$('pcheck-run').onclick=async()=>{if(pchecking)return;pchecking=true;renderCheck();try{pcheck=await api('/api/community/points-check/run',{});notice('Points check finished.');}catch(e){notice(e.message);}pchecking=false;renderCheck();};
for(const [id,f] of [['guard-member','memberDayLimit'],['guard-day','dayLimit']])$(id).onchange=async()=>{try{const r=await api('/api/community/autopay',{[f]:Number($(id).value)});view.autoPay=r.autoPay;render();notice('Daily limit saved.');}catch(e){notice(e.message);}};
$('pcheck-on').onchange=async()=>{try{pcheck=await api('/api/community/points-check/settings',{enabled:$('pcheck-on').checked});}catch(e){notice(e.message);}renderCheck();};
$('pcheck-max').onchange=async()=>{try{pcheck=await api('/api/community/points-check/settings',{maxEarned:Number($('pcheck-max').value)});notice('Saved. It applies from the next check.');}catch(e){notice(e.message);}renderCheck();};
// 2.48.2: one-click correction for the Dreadnought MVP bonus that auto-pay repeated (12 Nov – 4 Dec 2026).
let fixPlan=null,fixing=false;
function renderFix(){const sec=$('mvpfix'),p=fixPlan;if(!sec)return;if(!p){sec.hidden=true;return;}
  if(p.ok===false){sec.hidden=false;$('mvpfix-pill').textContent='Ledger not found';$('mvpfix-pill').dataset.state='error';$('mvpfix-note').textContent=p.message;$('mvpfix-table').textContent='';$('mvpfix-go').disabled=true;return;}
  sec.hidden=!p.rows.length;if(sec.hidden)return;const n=x=>Number(x||0).toLocaleString();
  const left=p.toTake>0||(p.lifetimeLeft>0&&$('mvpfix-life').checked)||p.toSettle>0,pill=$('mvpfix-pill');pill.textContent=fixing?'Working…':p.toTake>0?n(p.toTake)+' points to remove':p.lifetimeLeft>0?'Balances done · lifetime to do':p.toSettle>0?'Ranks and promotions to adjust':'Corrected';pill.dataset.state=fixing?'wait':left?'error':'ok';
  $('mvpfix-note').textContent='Auto-pay repeated the Dreadnought MVP bonus every 10 minutes until 2.48.1. From the Points Ledger: '+n(p.total)+' points were paid too many times to '+p.rows.length+' members.'+(p.alreadyTaken?' Already taken back: '+n(p.alreadyTaken)+'.':'')+(p.toTake?' This removes '+n(p.toTake)+' from their balances now.':'')+(p.spent?' '+n(p.spent)+' had already been spent and cannot be removed (the ledger has no negative balances); those members go to 0.':'')+(p.last?' Last run: '+new Date(p.last.at).toLocaleString()+', '+n(p.last.took)+' removed'+(p.last.failed?', '+p.last.failed+' failed':'')+'.':'')+(p.rankChanges?.length&&$('mvpfix-life').checked?' Ranks follow the corrected lifetime points: '+p.rankChanges.filter(c=>c.to<c.from).length+' member'+(p.rankChanges.filter(c=>c.to<c.from).length===1?'':'s')+' move down'+(p.rankOthers?.length?', and '+p.rankOthers.map(c=>c.name+' moves to '+c.toName).join(', '):'')+'; promotions they no longer hold are removed from the promotions list.':'')+(p.toSettle>0&&!p.lifetimeLeft?' The points are corrected; '+p.toSettle+' rank or promotion record'+(p.toSettle===1?'':'s')+' still to adjust.':'')+(p.connected===false?' Streamer.bot is not connected.':'');
  const t=$('mvpfix-table');t.textContent='';const head=el('tr');for(const h of ['Member','Paid','Overpaid','Balance','Remove now','After','Taken back','Rank'])head.append(el('th','',h));t.append(head);
  for(const r of p.rows){const tr=el('tr');for(const c of [r.name,r.payments+'× for '+r.wins+' win'+(r.wins===1?'':'s'),n(r.overpaid),r.balance===null?'?':n(r.balance),r.take?'−'+n(r.take)+(r.spent?' (+'+n(r.spent)+' spent)':''):'0',r.after===null?'?':n(r.after),n(r.taken),r.rankFrom&&$('mvpfix-life').checked?r.rankFrom+' → '+r.rankTo:r.lifetimeLeft?'no change':'corrected'])tr.append(el('td','',c));t.append(tr);}
  for(const c of t.querySelectorAll('th,td')){c.style.padding='5px 8px';c.style.textAlign=c.cellIndex?'right':'left';c.style.borderBottom='1px solid rgba(151,223,255,.1)';c.style.whiteSpace='nowrap';}
  $('mvpfix-go').disabled=fixing||!left||(p.connected===false&&p.toTake>0);$('mvpfix-go').textContent=p.toTake>0?'Remove the overpaid points':p.lifetimeLeft>0&&$('mvpfix-life').checked?'Correct lifetime points and ranks':'Adjust ranks and promotions';}
async function loadFix(){try{fixPlan=await api('/api/community/mvp-correction');}catch(e){fixPlan={ok:false,message:e.message,rows:[]};}renderFix();}
$('mvpfix-refresh').onclick=()=>{$('mvpfix-pill').textContent='Checking…';loadFix();};$('mvpfix-life').onchange=renderFix;
$('mvpfix-go').onclick=async()=>{const p=fixPlan;if(!p||fixing)return;const life=$('mvpfix-life').checked;
  if(p.toTake>0||p.lifetimeLeft>0)if(!confirm('Remove '+Number(p.toTake).toLocaleString()+' points from '+p.rows.filter(r=>r.take>0).length+' members\' balances'+(life?', and bring their lifetime points down by the overpaid amount':'')+'?\n\nEach removal is an audited Points Ledger adjustment and shows in Points history. This cannot be undone in one click.'))return;
  fixing=true;renderFix();try{const r=await api('/api/community/mvp-correction',{confirm:'REMOVE',lifetime:life});const bad=r.results.filter(x=>!x.ok);notice('Correction finished: '+Number(r.last.took).toLocaleString()+' points removed from '+r.results.filter(x=>x.took>0).length+' members'+(r.last.lifetime?', lifetime points corrected':'')+(r.ranks?.changes?.length?'. Ranks: '+r.ranks.changes.map(c=>c.name+' '+c.fromName+' → '+c.toName).join(', '):'')+(r.ranks?.removedPromotions?'. '+r.ranks.removedPromotions+' promotion'+(r.ranks.removedPromotions===1?'':'s')+' removed from the promotions list':'')+(bad.length?'. '+bad.length+' could not be done: '+bad.map(x=>x.name+' ('+x.message+')').join('; '):'.'),bad.length>0);}catch(e){notice(e.message,true);}
  fixing=false;await loadFix();load();};
if(!hosted){$('not-hosted').hidden=false;}else{load();loadFix();loadCheck();setInterval(()=>{if(!pchecking&&document.activeElement!==$('pcheck-max'))loadCheck();},60000);setInterval(()=>{if(!paying&&!document.querySelector('.cm-missions :focus'))load();},30000);}
if(window.VoyagerPointsConnection&&new URLSearchParams(location.search).get('demo')!=='1'){
  points=new window.VoyagerPointsConnection(window.VOYAGER_CONFIG||{});
  points.addEventListener('status',e=>{const s=$('points-status'),st=e.detail?.state;s.dataset.state=st==='live'?'ok':st==='error'||st==='offline'?'error':'wait';s.textContent=st==='live'?'Points Ledger connected':'Points Ledger · '+(e.detail?.message||st);render();if(st==='live')detectAllocation();else renderAlign();});
  points.connect();
}
})();
