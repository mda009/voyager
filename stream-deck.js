/* Voyager Control > Live. 2.59.0: the stream controls of the combined Live page (Voyager_Command_Center.html?page=live),
   loaded after the dashboard scripts that draw the audience stats. In stream order: connect, start-of-stream resets,
   big moments and chat games, on-screen panels and moments, celebrations and tests, the end-of-stream awards, and the
   feed of what you pressed. The live stats strip, ticket panel and leaderboard panel keep their own dashboard scripts. */
(()=>{'use strict';
const $=id=>document.getElementById(id),hosted=location.protocol==='http:'&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;};
let token='',log=[];
const notice=(text,bad)=>{const n=$('sd-notice');if(!n)return;n.hidden=!text;n.textContent=text||'';n.dataset.state=bad?'error':'ok';};
async function api(path,body,method){
  if(!token)token=(await(await fetch('/api/admin',{cache:'no-store'})).json()).token;
  const r=await fetch(path,{method:method||(body?'POST':'GET'),cache:'no-store',headers:{'X-Voyager-Token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||'Voyager answered '+r.status);return d;
}
const when=t=>new Date(t).toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'});
function record(label,ok,message){log.unshift({at:Date.now(),label,ok,message});log=log.slice(0,40);const h=$('log');h.textContent='';for(const e of log){const li=el('li',e.ok?'':'bad');li.append(el('time','',when(e.at)),el('b','',e.label),el('span','',e.message||''));h.append(li);}}
async function act(button,label,fn,done){
  button.disabled=true;try{const r=await fn();const msg=typeof done==='function'?done(r):done||r?.message||'Done.';record(label,true,msg);notice(label+' · '+msg);}
  catch(e){record(label,false,e.message);notice(label+' · '+e.message,true);}
  finally{button.disabled=false;setTimeout(refresh,700);}
}
let s={};
// Chat games (2.59.0): one button each. Pressed = running; a second press stops it (the Raffle closes entries and draws).
const GAMES=[{key:'battleship',name:'🚢 Battleship',sub:'Chat sinks the fleet · !fire',stop:'/api/battleship/stop',stopped:'Battle called off. Nothing was paid.'},
 {key:'race',name:'🏁 Slipstream Race',sub:'Viewers race each other · !race !boost',stop:'/api/race/stop',stopped:'Race called off. Nothing was paid.'},
 {key:'prospect',name:'⛏ Prospect Run',sub:'Mine, haul and sell · !mine !fire !sell',stop:'/api/prospect/stop',stopped:'Run called off. Nothing was paid.'},
 {key:'raffle',name:'🎟 Raffle',sub:'Ticket raffle · !raffle to enter',stop:'/api/raffle/close',stopped:'Entries closed. Drawing now.',stopWord:'close entries and draw'},
 {key:'doorframe',name:'▯ Doorframe',sub:'The clumsy-platform vote game',stop:'/api/doorframe/stop',stopped:'Round stopped.'},
 // 3.10.4: a Bridge Quiz round. It lives on the Chat engagement page, so it reads that page's state and uses its start and cancel routes.
 {key:'quiz',name:'🧠 Bridge Quiz',get:'/api/engage',start:'/api/engage/quiz/round',stop:'/api/engage/quiz/cancel',stopped:'Quiz round stopped. Answers already won keep their rewards.',stopAsk:'Stop the Bridge Quiz round now? Questions already won keep their rewards.',
  running:v=>!!(v.quiz?.round||(v.quiz?.active&&!v.quiz.active.winner&&Date.now()<v.quiz.active.endsAt)),
  sub:v=>!v?.settings?.quiz?.enabled?'Turned off · turn it on under Chat engagement':!v.quiz?.remaining?'No unasked questions left · add more under Chat engagement':'A round of '+Math.min(v.settings.quiz.roundQuestions||10,v.quiz.remaining)+' questions · first right answer in chat wins',
  runningSub:v=>v.quiz?.round?'Question '+Math.min(v.quiz.round.total,v.quiz.round.done+1)+' of '+v.quiz.round.total+' · press to stop':'A question is running · press to stop',started:'Quiz round started. The first question is in chat.'}];
function renderGames(){const box=$('games');if(!box)return;box.replaceChildren();const running=[];
  for(const g of GAMES){const v=s.games?.[g.key],on=!!v&&(g.running?g.running(v):!!v.running),b=el('button',on?'primary':'');b.type='button';b.setAttribute('aria-pressed',String(on));b.disabled=!v;if(on)running.push(g.name.replace(/^\S+ /,''));
    b.append(el('span','',g.name),el('small','',!v?'Not available':on?(g.runningSub?g.runningSub(v):'Running · press to '+(g.stopWord||'stop')):typeof g.sub==='function'?g.sub(v):g.sub));
    b.onclick=()=>{if(on){if(!confirm(g.stopAsk||(g.stopWord?'Close the Raffle entries and draw now?':'Stop '+g.name.replace(/^\S+ /,'')+' now? Nobody is paid.')))return;act(b,g.name,()=>api(g.stop,{}),g.stopped);}else act(b,g.name,()=>api(g.start||'/api/'+g.key+'/start',{}),g.started||'Started. Watch the overlay.');};box.append(b);}
  const p=$('games-pill');p.dataset.state=running.length?'ok':'wait';p.textContent=running.length?running.join(', ')+' running':'None running';}
function stat(key,label,state,value,sub){let d=$('status').querySelector(`[data-key="${key}"]`);if(!d){d=el('div','sd-st');d.dataset.key=key;d.append(el('small','',label),el('b'),el('span'));$('status').append(d);}d.dataset.state=state;const b=d.querySelector('b');b.textContent='';b.append(el('i'),document.createTextNode(value));d.querySelector('span').textContent=sub||'';}
const PHASE={lobby:'Lobby',calling:'Challenger call',countdown:'Countdown',battle:'Battle',result:'Result'};
function render(){
  const c=s.state?.connection||{},g=s.state?.game||{},b=s.boss?.live||{},cg=s.community?.season||{},fx=s.sb?.goalFx||{},site=s.site?.upload||{},lf=s.lf?.summary;
  {const t=lf?.total,st=lf?.stream,live=!!st?.live,mins=st?.start?Math.max(0,Math.round((Date.now()-st.start)/60000)):0;
   stat('stream','This stream',live?'ok':'off',live?'On air · '+(mins>=60?Math.floor(mins/60)+' h '+(mins%60)+' min':mins+' min'):lf?'Not live':'—',t?t.points.toLocaleString()+' points and '+t.tickets.toLocaleString()+' tickets to '+t.members.toLocaleString()+' crew'+(live?'':' last stream'):'No stream read yet');}
  stat('sb','Streamer.bot',c.connected?'ok':/Connecting|retrying/.test(c.message||'')?'warn':'off',c.connected?'Connected':'Disconnected',c.message||'');
  stat('boss','Dreadnought',b.phase==='battle'?'warn':b.phase==='lobby'?'ok':'off',b.phase==='idle'||!b.phase?'Idle':b.phase==='lobby'?'Boarding':b.phase==='battle'?'Fighting':b.phase==='result'?'Result':b.phase,b.phase==='battle'||b.phase==='lobby'?(b.pilots||0)+' pilots · '+Math.max(0,Math.ceil(((b.phase==='lobby'?b.lobbyEndsAt:b.endsAt)-Date.now())/1000))+' s left':'');
  stat('vs','Voyager Versus',g.paused?'off':g.phase&&g.phase!=='lobby'?'warn':'ok',g.paused?'Paused':PHASE[g.phase]||g.phase||'—',(g.open===false?'Entries closed':'Entries open')+(g.queue?.length?' · '+g.queue.length+' waiting':''));
  stat('goal','Community goal',cg.active?'ok':'off',cg.active?cg.name:'None running',cg.active&&cg.endsAt?'due '+new Date(cg.endsAt).toLocaleDateString('en-AU',{day:'numeric',month:'short'}):'Start one on Community goals');
  stat('fx','Goal FX overlay',fx.polling?'ok':'warn',fx.polling?'Open in OBS':'Not polling',fx.polling?'Ready for celebrations':'Refresh the OBS source');
  // 3.11.0: points payments at a glance, so owed rewards that are not being paid are seen during the stream, not after it
  {const ap=s.community?.autoPay;if(ap){const owed=ap.pending||0,pts=(ap.pendingPoints||0).toLocaleString();
    stat('pay','Points payments',ap.busy?'ok':ap.waitWhy?'warn':!ap.enabled&&owed?'off':ap.last?.failed?'warn':'ok',
      ap.busy?'Paying'+(ap.progress?' '+ap.progress.done+' of '+ap.progress.total:''):ap.waitWhy?'Waiting':!ap.enabled?(owed?'Auto-pay OFF':'Auto-pay off'):owed?owed+' owed':'Up to date',
      ap.waitWhy?ap.waitWhy.slice(0,110):!ap.enabled?(ap.pausedBy?'Switched off by the points check: '+ap.pausedBy.slice(0,90):owed?owed+' rewards ('+pts+' points) owed · pay on Missions':'Nothing owed'):ap.last?.failed?ap.last.failed+' failed last run · see Missions':owed?pts+' points · paying shortly':'Everything owed has been paid');}}
  stat('site','voyagercommand.com',site.enabled?(site.lastError?'off':'ok'):'warn',site.enabled?(site.lastError?'Last push failed':'Publishing'):'Publishing off',site.lastOkAt?'last push '+when(site.lastOkAt):'');
  $('sb-pill').dataset.state=c.connected?'ok':'error';$('sb-pill').textContent=c.connected?'Connected':'Disconnected';$('sb-text').textContent=c.message||'';$('connect').hidden=!!c.connected;$('disconnect').hidden=!c.connected;
  const bp=$('boss-pill');bp.dataset.state=b.phase==='battle'?'error':b.phase==='lobby'?'ok':'wait';bp.textContent=b.phase==='idle'||!b.phase?'Idle':b.phase==='lobby'?'Boarding':b.phase==='battle'?'Fighting':b.phase;
  $('boss-call').disabled=!!b.phase&&b.phase!=='idle'&&b.phase!=='result'&&b.phase!=='done';$('boss-start').disabled=b.phase!=='lobby';$('boss-cancel').disabled=!(b.phase==='lobby'||b.phase==='battle');
  $('boss-text').textContent=b.phase==='lobby'?(b.pilots||0)+' pilots boarded · fight starts in '+Math.max(0,Math.ceil((b.lobbyEndsAt-Date.now())/1000))+' s':b.phase==='battle'?(b.hp||0).toLocaleString()+' / '+(b.maxHp||0).toLocaleString()+' hull · '+Math.max(0,Math.ceil((b.endsAt-Date.now())/1000))+' s left':'Call it when chat is ready. Settings are on the Dreadnought page.';
  const vp=$('vs-pill');vp.dataset.state=g.paused?'error':g.phase&&g.phase!=='lobby'?'ok':'wait';vp.textContent=g.paused?'Paused':PHASE[g.phase]||'—';
  $('vs-text').textContent=(g.open===false?'Entries are closed. ':'Entries are open. ')+(g.queue?.length?g.queue.length+' waiting. ':'')+'Per stream: one initiator and one challenger each.';
  const p=s.community?.panel;if(p){$('panel-pill').dataset.state=p.visible?'ok':'wait';$('panel-pill').textContent=p.visible?'On stream · '+(p.config?.kind||''):'Hidden';if(document.activeElement!==$('panel-kind')&&p.config?.kind)$('panel-kind').value=p.config.kind;}
  const su=s.mo?.surge,surgeOn=su?.until>Date.now();$('surge-start').classList.toggle('danger',!!surgeOn);$('surge-start').querySelector('small').textContent=surgeOn?'Surge on'+(su.source==='hype'?' (hype train level '+su.level+')':'')+' · '+Math.max(0,Math.ceil((su.until-Date.now())/1000))+' s left · press to end':(su?.minutes||3)+' minutes of ×'+(su?.bonus||1.5)+' on gifted subs and bits';
  $('fx-pill').dataset.state=fx.polling?'ok':'wait';$('fx-pill').textContent=fx.polling?'Overlay open':'Overlay not polling';
  const aw=s.aw,awOn=!!aw?.show||!!aw?.queued?.length;$('aw-pill').dataset.state=awOn?'ok':'wait';$('aw-pill').textContent=awOn?'On stream'+(aw.queued?.length?' · '+aw.queued.length+' to come':''):'Idle';$('aw-stop').disabled=!awOn;
}
async function refresh(){
  if(!hosted)return;
  const get=async(path,withToken=true)=>{try{return withToken?await api(path):await(await fetch(path,{cache:'no-store'})).json();}catch{return null;}};
  const [state,boss,community,sb,site,mo,eng,lf,aw,...gv]=await Promise.all([get('/api/state',false),get('/api/boss'),get('/api/community'),get('/api/streamerbot'),get('/api/public-site'),get('/api/moments'),get('/api/engage'),get('/api/awards/stream'),get('/api/awards'),...GAMES.map(g=>get(g.get||'/api/'+g.key))]);
  s={state,boss,community,sb,site,mo,eng,lf,aw,games:Object.fromEntries(GAMES.map((g,i)=>[g.key,gv[i]]))};render();renderGames();renderMoments();renderSources();
}
// ---- buttons ----
$('connect').onclick=()=>act($('connect'),'Connect chat',()=>api('/api/control',{type:'connect_saved'}));
$('disconnect').onclick=()=>act($('disconnect'),'Disconnect',()=>api('/api/control',{type:'disconnect'}),'Disconnected.');
$('new-stream').onclick=()=>{if(!confirm('Reset the per-stream counters now? !report muster, squadrons, arrival cards and Versus stream entries start again from zero.'))return;
  act($('new-stream'),'New stream',async()=>{await api('/api/engage/stream/new',{});const r=await api('/api/control',{type:'new_stream',value:{confirm:true}}).catch(e=>({message:'Chat counters reset. Versus: '+e.message}));return r;},r=>r?.message||'Counters reset.');};
$('goals-read').onclick=()=>act($('goals-read'),'Read goals from OBS',()=>api('/api/streamerbot/run',{key:'goals.read'}));
$('points-scan').onclick=()=>act($('points-scan'),'Scan tier groups',()=>api('/api/streamerbot/run',{key:'points.scan'}));
$('publish').onclick=()=>act($('publish'),'Publish website',()=>api('/api/public-site/publish-now',{}));
$('boss-call').onclick=()=>act($('boss-call'),'Call the Dreadnought',()=>api('/api/boss/control',{action:'call'}),'Boarding has begun.');
$('boss-start').onclick=()=>act($('boss-start'),'Start the fight',()=>api('/api/boss/control',{action:'start'}),'Fight started.');
$('boss-cancel').onclick=()=>{if(!confirm('Cancel the Dreadnought fight? Nobody is paid.'))return;act($('boss-cancel'),'Cancel the Dreadnought',()=>api('/api/boss/control',{action:'cancel'}),'Cancelled.');};
$('vs-open').onclick=()=>act($('vs-open'),'Versus entries',()=>api('/api/control',{type:'open'}),()=>'Toggled.');
{const b=$('vs-reset');let armed=0;b.onclick=()=>{if(Date.now()>armed){armed=Date.now()+4000;b.textContent='Click again to reset';setTimeout(()=>{if(Date.now()>=armed)b.textContent='Reset Versus';},4100);return;}armed=0;b.textContent='Reset Versus';act(b,'Reset Versus',()=>api('/api/control',{type:'reset'}),r=>r?.message||'Versus reset.');};} // 3.10.3
$('vs-now').onclick=()=>act($('vs-now'),'Open Versus now',()=>api('/api/control',{type:'open_arena'}),r=>r?.message||'Versus is open.');
$('vs-pause').onclick=()=>act($('vs-pause'),'Versus pause',()=>api('/api/control',{type:'pause'}),()=>'Toggled.');
$('vs-clear').onclick=()=>{if(!confirm('Clear the waiting challenger call and queue?'))return;act($('vs-clear'),'Clear the Versus call',()=>api('/api/control',{type:'clear'}),'Cleared.');};
$('vs-ready').onclick=()=>act($('vs-ready'),'Versus ready alert',()=>api('/api/control',{type:'ready_alert_test'}),'Playing in OBS.');
$('panel-show').onclick=()=>act($('panel-show'),'Community panel',()=>api('/api/community/panel',{config:{...(s.community?.panel?.config||{}),kind:$('panel-kind').value},visible:true}),'On stream.');
$('panel-hide').onclick=()=>act($('panel-hide'),'Community panel',()=>api('/api/community/panel',{visible:false}),'Hidden.');
for(const [id,seconds,msg] of [['sq-show',60,'On stream for 60 s.'],['sq-stay',3600,'On stream until hidden.'],['sq-hide',0,'Hidden.']])$(id).onclick=()=>act($(id),'Squadron panel',()=>api('/api/engage/panel',{seconds}),msg);
// 2.20.75: say whether the OBS source behind each panel is loaded (it polls the host every few seconds while open in OBS).
function renderSources(){const sq=s.eng?.squadrons;if(sq&&$('sq-pill')){$('sq-pill').dataset.state=sq.panel?'ok':'wait';$('sq-pill').textContent=sq.panel?'On stream'+(sq.panelUntil?' · '+Math.max(0,Math.round((sq.panelUntil-Date.now())/1000))+' s':''):'Hidden';}
  const line=(id,at,name,page)=>{const e=$(id);if(!e)return;const ok=at&&Date.now()-at<20000;e.textContent=ok?'':name+' source is not loaded in OBS: add a Browser source (1920 × 1080, Local file unticked) with '+location.origin+page+', or refresh its cache if it is there.';e.hidden=!!ok;};
  line('panel-src',s.community?.sourceAt,'The Community panel','/control/Voyager_Community_Panel.html');line('sq-src',s.eng?.sourceAt,'The Chat engagement (squadron panel)','/engage.html');}
// On-screen moments (2.20.64): one button per element, pressed = on stream.
function renderMoments(){const box=$('moments');if(!box)return;const m=s.mo;box.replaceChildren();if(!m){box.append(Object.assign(document.createElement('span'),{className:'st-hint',textContent:'Update Voyager to 2.20.64 for on-screen moments.'}));return;}
  for(const [k,name] of Object.entries(m.elements)){const b=document.createElement('button');b.type='button';const on=!!m.settings.elements[k];b.className=on?'primary':'';b.setAttribute('aria-pressed',String(on));b.innerHTML='<span></span><small></small>';b.firstChild.textContent=name;b.lastChild.textContent=on?'On stream · press to hide':'Hidden · press to show';
    b.onclick=()=>act(b,name,async()=>{s.mo={...s.mo,...await api('/api/moments/element',{key:k,on:!on})};renderMoments();},on?'Hidden.':'On stream.');box.append(b);}}
for(const t of ['silver','gold','platinum'])$('fx-'+t).onclick=()=>act($('fx-'+t),'Goal FX · '+t,()=>api('/api/goalfx/control',{kind:'play',tier:t}),'Queued for the overlay.');
$('fx-rearm').onclick=()=>act($('fx-rearm'),'Goal FX re-arm',()=>api('/api/goalfx/control',{kind:'rearm'}),'Re-armed.');
$('card-preview').onclick=()=>act($('card-preview'),'Card preview',()=>api('/api/cards/preview',{tier:'gold',side:'front',tierUp:true}),'Showing on the card overlay.');
$('quiz-ask').onclick=()=>act($('quiz-ask'),'Quiz question',()=>api('/api/engage/quiz/ask',{}),r=>r?.quiz?.active?'Asked: '+(r.quiz.active.question||r.quiz.active.q||'a question'):'Asked.');
$('surge-start').onclick=()=>{const on=s.mo?.surge?.until>Date.now();if(on){act($('surge-start'),'Crew surge',()=>api('/api/moments/surge',{action:'clear'}),'Surge ended.');return;}act($('surge-start'),'Crew surge',()=>api('/api/moments/surge',{action:'start'}),'Surge started.');};
$('fleet-test').onclick=()=>act($('fleet-test'),'Test support alert',()=>api('/api/streamerbot/run',{key:'fleet.test',stage:'1',name:'Nova Pilot',platform:'twitch'}));
// End of stream: the awards show.
$('aw-all').onclick=()=>act($('aw-all'),'Stream awards',()=>api('/api/awards/play',{kind:'all'}),'The show is on stream.');
$('aw-points').onclick=()=>act($('aw-points'),'Stream MVP',()=>api('/api/awards/play',{kind:'points'}),'On stream.');
$('aw-tickets').onclick=()=>act($('aw-tickets'),'Ticket Champion',()=>api('/api/awards/play',{kind:'tickets'}),'On stream.');
$('aw-stop').onclick=()=>act($('aw-stop'),'Stop the awards',()=>api('/api/awards/stop',{}),'Stopped.');
// Jump bar: scroll to a step without changing the page address.
for(const b of document.querySelectorAll('#lc-jump [data-step]'))b.onclick=()=>$('step-'+b.dataset.step)?.scrollIntoView({behavior:'smooth',block:'start'});
$('refresh')?.addEventListener('click',()=>refresh());
if(!hosted){$('sd-not-hosted').hidden=false;}else{refresh();setInterval(()=>{if(!document.hidden)refresh();},5000);}
})();
