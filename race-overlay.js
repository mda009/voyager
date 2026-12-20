/* Voyager Slipstream Race overlay (3.7.0; 3.8.0: the race itself is a 3D circuit, race-3d.js, with this page drawing the
   broadcast graphics over it). Reads /api/race/overlay (display names only).
   ?stage=1: shown inside the game stage. ?preview=1: plays an invented race on a loop (no host needed).
   ?flat=1: the earlier flat lanes instead of the 3D circuit (also used by itself if the 3D scene cannot start).
   3.9.6: ?racers=50 sets the size of the sample race, ?stats=1 shows frames a second and what is being drawn, ?fps=30 draws
   every other frame. Per frame the page now only renders the 3D picture and moves three name tags: the graphics canvas is
   repainted when its content changes, not copied to the screen sixty times a second. */
(()=>{'use strict';
 const q=new URLSearchParams(location.search),preview=q.get('preview')==='1',inStage=q.get('stage')==='1',notch=q.get('notch')||'',canvas=document.getElementById('stage'),world=document.getElementById('world'),screen=canvas.getContext('2d');let g=screen;
 const C={ink:'rgba(2,9,20,.86)',panel:'rgba(7,19,33,.9)',glass:'rgba(4,13,26,.72)',cyan:'#7de5ff',hot:'#00d8ff',blue:'#4169e1',text:'#edf7ff',silver:'#d9e5ef',muted:'#9dbbd1',dim:'#4d6478',gold:'#ffc249',red:'#ff5468',green:'#53fc18',line:'rgba(125,229,255,.16)'};
 const font=(s,w=600)=>w+' '+s+'px Rajdhani,"Segoe UI",sans-serif',LAPS=3;let scale=1,data=null,offset=0,rows=new Map(),stars=null,lastSeq=0,flareAt=0,banner=null,gotAt=0,scene=null,lastFrame=0,shownId='',stamp=0,hudKey='',skip=false,owed=0;
 const tagBox=document.getElementById('tags'),tagEls=[...tagBox.children],tagText=['','',''],statsEl=q.get('stats')==='1'?document.getElementById('stats'):null,fps30=q.get('fps')==='30';let css=1,ox=0,oy=0,sN=0,sT=0,sWorst=0;
 function text(s,x,y,size,color,align='left',weight=600){g.font=font(size,weight);g.fillStyle=color;g.textAlign=align;g.fillText(s,x,y);}
 function clip(s,max,size,weight){g.font=font(size,weight);if(g.measureText(s).width<=max)return s;const a=Array.from(s);while(a.length>1&&g.measureText(a.join('')+'…').width>max)a.pop();return a.join('')+'…';}
 function fit(){const w=innerWidth||1920,h=innerHeight||1080,d=Math.min(2,devicePixelRatio||1);canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);scale=Math.min(canvas.width/1920,canvas.height/1080);hudKey='';
  css=Math.min(w/1920,h/1080);ox=(w-1920*css)/2;oy=(h-1080*css)/2;tagBox.style.fontSize=(22*css)+'px';}
 // 3.10.1: where each racer joined from. A small coloured mark beside the name: TW / YT / KI, or the platform's name in full where there is room.
 const PLAT={twitch:['TW','TWITCH','#9146ff','#ffffff'],youtube:['YT','YOUTUBE','#ff3b3b','#ffffff'],kick:['KI','KICK','#53fc18','#04110a']};
 function plat(p,x,y,size,full,align){const d=PLAT[p];if(!d)return 0;const label=d[full?1:0];g.font=font(size*.78,700);const w=Math.round(g.measureText(label).width+size*.56),h=size*1.08,left=align==='center'?x-w/2:x;g.fillStyle=d[2];g.beginPath();g.roundRect(left,y-size*.86,w,h,size*.2);g.fill();g.fillStyle=d[3];g.textAlign='center';g.fillText(label,left+w/2,y-size*.86+h*.76);return w;}
 const mmss=ms=>{const t=Math.max(0,Math.ceil(ms/1000));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};
 const FEED={boost:e=>e.name+' hits !boost'+(e.amount?' ('+e.amount+' left)':' (last one)'),pulse:e=>e.name+' fires an ion pulse'+who(e),beam:e=>e.name+' locks a tractor beam'+who(e),mines:e=>e.name+' lays a minefield'+who(e),hazard:e=>e.line+who(e,true),win:e=>e.name+' takes the flag!',finish:e=>e.name+' finishes '+(e.amount===2?'2nd':'3rd')};
 function who(e,plain){const h=e.hit||[];return h.length?(plain?': ':' on ')+h.slice(0,3).join(', ')+(h.length>3?' +'+(h.length-3):''):plain?'':' (shields held)';}
 function ship(x,y,size,color,glow){g.shadowColor=glow||color;g.shadowBlur=14;g.fillStyle=color;g.beginPath();g.moveTo(x+size,y);g.lineTo(x-size*.8,y-size*.7);g.lineTo(x-size*.35,y);g.lineTo(x-size*.8,y+size*.7);g.closePath();g.fill();g.shadowBlur=0;}
 function shade(y0,y1,a0,a1){const gr=g.createLinearGradient(0,y0,0,y1);gr.addColorStop(0,'rgba(2,9,20,'+a0+')');gr.addColorStop(1,'rgba(2,9,20,'+a1+')');g.fillStyle=gr;g.fillRect(0,Math.min(y0,y1),1920,Math.abs(y1-y0));}
 const tagOf=m=>m.place>0?(m.place===1?'WINNER':m.place===2?'2ND':m.place===3?'3RD':'FINISHED'):m.slow==='stall'?'STALLED':m.slow?'SLOWED':m.boost?'BOOST':m.lift?'SURGE':'';
 const colOf=(m,lead)=>m.place>0?C.gold:m.slow==='stall'?C.dim:m.slow?C.red:m.boost?'#ffffff':m.lift?C.green:lead?C.cyan:'#9cc8ff';
 function events(r,now){for(const e of r.events||[])if(e.seq>lastSeq){lastSeq=e.seq;if(['hazard','pulse','beam','mines','win'].includes(e.kind))banner={e,at:now};
   if(e.kind==='hazard'&&e.hazard==='flare')flareAt=now; // 3.13.0: a solar flare washes the whole picture
   if(scene)try{scene.event(e.kind,e.kind==='boost'||e.kind==='win'?[e.name]:e.hit,e.hazard||'',e.targets||null);}catch{}}}
 function bannerBox(now){if(!(banner&&now-banner.at<4200))return false;const e=banner.e,a=Math.min(1,(now-banner.at)/200)*Math.min(1,(4200-(now-banner.at))/400),haz=e.kind==='hazard';g.globalAlpha=a;g.fillStyle=C.panel;g.strokeStyle=haz||e.kind==='win'?C.gold:C.red;g.lineWidth=3;g.beginPath();g.roundRect(480,930,960,96,10);g.fill();g.stroke();
   text(haz?'⚠ '+e.name:e.kind==='pulse'?'ION PULSE':e.kind==='beam'?'TRACTOR BEAM':e.kind==='mines'?'MINEFIELD':'CHEQUERED FLAG',960,966,30,haz||e.kind==='win'?C.gold:C.red,'center',700);text(clip((FEED[e.kind]||(()=>''))(e),900,26,600),960,1004,26,C.text,'center',600);g.globalAlpha=1;return true;}
 function resultCard(r){const x=r.result,p=x.podium||[];g.fillStyle=scene?C.glass:C.panel;g.strokeStyle=C.gold;g.lineWidth=3;g.beginPath();g.roundRect(360,230,1200,620,14);g.fill();g.stroke();
   if(x.outcome==='empty'){text('NOBODY LINED UP THIS TIME',960,560,54,C.muted,'center',700);return;}
   text('WINNER',960,320,34,C.gold,'center',700);plat(p[0]?.platform,960,356,24,true,'center');g.shadowColor=C.hot;g.shadowBlur=36;text(clip(p[0]?.name||'',1080,120,700),960,450,120,'#c9f0ff','center',700);g.shadowBlur=0;
   for(const [k,cx] of [[1,660],[2,1260]]){const m=p[k];if(!m)continue;const label=(k===1?'2ND   ':'3RD   ')+clip(m.name,400,40,700);text(label,cx,560,40,C.silver,'center',700);plat(m.platform,cx,596,22,true,'center');}
   text(x.racers+' racer'+(x.racers===1?'':'s')+'  ·  '+mmss(x.seconds*1000)+'  ·  '+x.hazards+' hazard'+(x.hazards===1?'':'s')+'  ·  '+x.boosts+' boost'+(x.boosts===1?'':'s'),960,640,28,C.muted,'center',600);
   const rest=(x.top||[]).slice(3);rest.forEach((m,i)=>{const col=i%4,row=Math.floor(i/4);const x=420+col*290,y=712+row*36;text(String(m.place),x+22,y,24,C.muted,'right',700);const w=plat(m.platform,x+32,y,20);text(clip(m.name,w?150:190,24,600)+(m.tickets?'  ·  '+m.tickets:''),x+32+(w?w+8:0),y,24,C.silver,'left',600);});
   text(x.practice?'Practice race: no tickets':x.places>0?'Giveaway tickets for the top '+x.places+':  '+(x.top||[]).filter(m=>m.tickets>0).map(m=>m.tickets).join(' · ')+(x.winnerPoints?'     MVP +'+x.winnerPoints+' Voyager points':''):'',960,812,26,C.gold,'center',700);}
 // The broadcast graphics over the 3D circuit.
 const pt={x:0,y:0};
 function hudStatic(r,now,live){
  shade(0,200,.82,0);shade(1080,880,.82,0);
  text('VOYAGER  ·  SLIPSTREAM RACE'+(r.practice?'  ·  PRACTICE':''),70,84,24,C.cyan,'left',700);text(r.racers+(r.racers===1?' RACER':' RACERS'),1850,84,24,C.muted,'right',700);
  if(r.phase==='lobby'){text('THE GRID IS FORMING',70,150,62,C.text,'left',700);
   const lx=notch==='br'?-210:notch==='bl'?210:0; // 3.9.0: on the stage the scene window covers a bottom corner; the call to line up moves clear of it
   g.fillStyle=C.glass;g.beginPath();g.roundRect(380+lx,820,1160,190,12);g.fill();text('Type  !race  to line up',960+lx,892,64,C.gold,'center',700);text('Race starts in '+mmss(r.phaseEndsAt-now)+'  ·  three laps  ·  two free !boost each',960+lx,944,30,C.text,'center',700);
   if(!r.practice&&r.winnerTickets>0)text('Top '+r.places+' earn giveaway tickets: '+r.winnerTickets+' for the winner, one fewer for each place after'+(r.winnerPoints?' · MVP +'+r.winnerPoints+' points':''),960+lx,986,24,C.muted,'center',600);
   const grid=(r.grid||[]).slice(-10).reverse();if(grid.length){const x0=44,y0=250,rh=42;g.fillStyle=C.glass;g.beginPath();g.roundRect(x0,y0-40,412,grid.length*rh+56,10);g.fill();text('ON THE GRID',x0+16,y0-8,20,C.cyan,'left',700);
    grid.forEach((m,i)=>{const y=y0+34+i*rh,w=plat(m.platform,x0+16,y,22,true);text(clip(m.name,w?372-w:380,26,600),x0+16+(w?w+10:0),y,26,i===0?C.text:C.silver,'left',600);});}
   return;}
  if(r.phase==='result'&&r.result){g.save();g.translate(96,262);g.scale(.9,.9);resultCard(r);g.restore();return;}
  const lanes=r.lanes||[],lead=lanes[0],lap=Math.min(LAPS,Math.floor(Math.min(.9999,lead?lead.p:0)*LAPS)+1),final=lap===LAPS&&!(lead&&lead.place);
  text(mmss(now-r.phaseAt),960,128,64,C.text,'center',700);text(lead&&lead.place?'CHEQUERED FLAG':final?'FINAL LAP':'LAP '+lap+' / '+LAPS,960,172,30,final||lead?.place?C.gold:C.cyan,'center',700);
  // timing tower
  const n=Math.min(10,lanes.length),rh=46,x0=44,y0=214;g.fillStyle=C.glass;g.beginPath();g.roundRect(x0,y0-36,412,n*rh+22,10);g.fill();
  for(let i=0;i<n;i++){const m=lanes[i],y=y0+i*rh,col=colOf(m,i===0),tag=tagOf(m);if(i===0){g.fillStyle='rgba(125,229,255,.12)';g.fillRect(x0,y-30,412,rh-4);}
   text(String(m.pos),x0+44,y,28,i<3?C.gold:C.muted,'right',700);const pw=plat(m.platform,x0+58,y-1,20),nx=x0+58+(pw?pw+8:0);text(clip(m.name,x0+(tag?288:364)-nx,26,i===0?700:600),nx,y,26,m.place?C.gold:i===0?C.text:C.silver,'left',i===0?700:600);
   if(tag)text(tag,x0+370,y-1,18,col,'right',700);for(let k=0;k<(r.boostsEach||2);k++){g.fillStyle=k<m.boosts?C.cyan:'#1b2c40';g.fillRect(x0+382+k*10,y-18,6,18);}}
  if(r.racers>n)text('+ '+(r.racers-n)+' more on the track',x0+12,y0+n*rh+16,20,C.muted,'left',600);
  if(!live){const hint='Cheers (100+) slow the top three  ·  a sub tractor-beams the leader  ·  gift subs lay mines';
   if(notch==='br'){text('!boost  two free bursts each',70,964,24,C.cyan,'left',700);text(hint,70,1000,22,C.muted,'left',600);}else if(notch==='bl'){text('!boost  two free bursts each',1850,964,24,C.cyan,'right',700);text(hint,1850,1000,22,C.muted,'right',600);}
   else{text('!boost  two free bursts each',70,1000,24,C.cyan,'left',700);text(hint,1850,1000,22,C.muted,'right',600);}}
  const feed=(r.feed||[]).filter(e=>FEED[e.kind]).slice(-3);feed.forEach((e,i)=>{g.globalAlpha=.55+.2*i;text(clip(FEED[e.kind](e),620,20,600),1850,112+i*22,20,C.silver,'right',600);});g.globalAlpha=1;
 }
 // name tags on the first three ships: these follow the ships, so they are drawn every frame
 function tags(r){const lanes=r&&r.phase==='race'?r.lanes||[]:[];
  let ty0=-99,tx0=-999;for(let i=0;i<3;i++){const el=tagEls[i],m=lanes[i],s=m?scene.screenOf(m.n,pt):null;
   if(!s||s.x<480||s.x>1880||s.y<210||s.y>880||(Math.abs(s.y-ty0)<34&&Math.abs(s.x-tx0)<230)){if(!el.hidden)el.hidden=true;continue;}ty0=s.y;tx0=s.x;
   const label=m.pos+'  '+(m.name.length>18?m.name.slice(0,17)+'…':m.name),d=PLAT[m.platform],key=label+'|'+(d?m.platform:'');if(tagText[i]!==key){tagText[i]=key;el.lastChild.textContent=label;const chip=el.firstChild;chip.textContent=d?d[0]:'';chip.className=d?m.platform:'';chip.hidden=!d;}
   el.style.transform='translate('+(ox+s.x*css).toFixed(1)+'px,'+(oy+(s.y-4)*css).toFixed(1)+'px) translate(-50%,-100%)';if(el.hidden)el.hidden=false;}
 }
 /* 3.8.2: the broadcast graphics are painted onto their own layer only when something on them changes (a new reading
    from the host, the clock's second, a banner starting or ending) and that layer is copied to the screen each frame.
    Before, every word, gradient and glow was drawn again sixty times a second on top of the 3D picture. */
 // 3.13.0: a solar flare. A hot wash sweeps in from the sun's side of the picture and fades in a second and a half; drawn under the graphics.
 function flareWash(now){const a=now-flareAt;if(a<0||a>1600)return;const k=a<160?a/160:1-(a-160)/1440,gr=g.createRadialGradient(240,160,40,240,160,1900);gr.addColorStop(0,'rgba(255,236,190,'+(.85*k).toFixed(3)+')');gr.addColorStop(.35,'rgba(255,170,70,'+(.5*k).toFixed(3)+')');gr.addColorStop(1,'rgba(255,110,40,'+(.12*k).toFixed(3)+')');g.fillStyle=gr;g.fillRect(0,0,1920,1080);}
 function hud3d(r,now){
  // 3.9.6: the graphics canvas itself is the layer. It is repainted on a new reading from the host, on the clock's second and
  // while a banner fades in or out (20 times a second for those few tenths of a second); otherwise it is left alone.
  const age=banner?now-banner.at:1e9,live=r.phase==='race'&&age<4200,fading=live&&(age<250||age>3750),key=r.phase==='result'?r.id+':result':r.phase+':'+Math.floor(now/1000)+':'+(live?1:0)+':'+(fading?Math.floor(now/50):0)+':'+(r.phase==='race'?stamp:r.racers)+':'+(now-flareAt<1600?Math.floor(now/50):0);
  if(key!==hudKey){hudKey=key;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,canvas.width,canvas.height);g.setTransform(scale,0,0,scale,(canvas.width-1920*scale)/2,(canvas.height-1080*scale)/2);flareWash(now);hudStatic(r,now,live);if(live)bannerBox(now);}
  tags(r);
 }
 function stats(frameMs){sN++;sT+=frameMs;if(frameMs>sWorst)sWorst=frameMs;if(sT<1000)return;const i=scene?scene.info():null;
  statsEl.textContent=Math.round(sN*1000/sT)+' fps · worst frame '+Math.round(sWorst)+' ms'+(i?' · '+i.ships+' ships · '+i.level+(i.half?' · half rate':'')+' · '+i.calls+' draws · '+Math.round(i.triangles/1000)+'k triangles':' · flat view');statsEl.hidden=false;sN=0;sT=0;sWorst=0;}
 function flat(r,now,t){
  g.fillStyle=C.ink;g.fillRect(0,0,1920,1080);const racing=r.phase==='race';
  if(!stars){let s=11;const rnd=()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296;};stars=Array.from({length:160},()=>[rnd()*1920,rnd()*1080,rnd()*1.8+.5,rnd()*6.28]);}
  for(const s of stars){const x=racing?((s[0]-t*60*s[2])%1920+1920)%1920:s[0];g.globalAlpha=.25+.3*Math.sin(t*1.3+s[3]);g.fillStyle=C.silver;g.fillRect(x,s[1],racing?s[2]*5:s[2],s[2]);}g.globalAlpha=1;
  text('VOYAGER  ·  SLIPSTREAM RACE'+(r.practice?'  ·  PRACTICE':''),70,84,24,C.cyan,'left',700);text(r.racers+(r.racers===1?' RACER':' RACERS'),1850,84,24,C.muted,'right',700);
  if(r.phase==='lobby'){
   text('THE GRID IS FORMING',70,150,62,C.text,'left',700);text('Type  !race  to line up',960,470,74,C.gold,'center',700);
   text('Race starts in '+mmss(r.phaseEndsAt-now),960,560,44,C.text,'center',700);text('Two free !boost each · cheers and subs slow the leaders · the track has surprises',960,620,28,C.muted,'center',600);
   if(!r.practice&&r.winnerTickets>0)text('Top '+r.places+' earn giveaway tickets: '+r.winnerTickets+' for the winner, one fewer for each place after'+(r.winnerPoints?' · MVP +'+r.winnerPoints+' points':''),960,664,26,C.gold,'center',700);
   const names=r.grid||[];names.slice(-24).forEach((m,i)=>{const col=i%4,row=Math.floor(i/4),x=180+col*420,y=720+row*44,w=plat(m.platform,x,y,22);text(clip(m.name,w?350:400,26,600),x+(w?w+10:0),y,26,C.silver,'left',600);});
   if(!names.length)text('Nobody on the grid yet',960,760,30,C.dim,'center',600);return;}
  if(r.phase==='result'&&r.result){resultCard(r);return;}
  const lanes=r.lanes||[],x0=470,x1=1730,top=180,lh=Math.min(58,700/Math.max(lanes.length,1));
  text(mmss(now-r.phaseAt),960,150,62,C.text,'center',700);text('TO THE VOYAGER GATE',70,150,34,C.text,'left',700);
  g.fillStyle='rgba(255,194,73,.85)';g.fillRect(x1,top-10,5,lanes.length*lh+20);g.fillStyle='rgba(255,194,73,.1)';g.fillRect(x1+5,top-10,40,lanes.length*lh+20);
  g.save();g.translate(x1+32,top+lanes.length*lh/2);g.rotate(-1.5708);text('VOYAGER GATE',0,0,20,C.gold,'center',700);g.restore();
  const seen=new Set();lanes.forEach((m,i)=>{seen.add(m.n);let s=rows.get(m.n);const ty=top+i*lh+lh/2;if(!s){s={y:ty,p:m.p};rows.set(m.n,s);}s.y+=(ty-s.y)*.18;s.p+=(m.p-s.p)*.25;
   const y=s.y,x=x0+Math.min(1,s.p)*(x1-x0),lead=i===0&&!m.place,done=m.place>0,col=colOf(m,lead);
   g.strokeStyle=C.line;g.lineWidth=1;g.beginPath();g.moveTo(x0,y+lh/2);g.lineTo(x1,y+lh/2);g.stroke();
   text(String(m.pos),96,y+9,30,i<3?C.gold:C.dim,'right',700);const pw=plat(m.platform,116,y+8,22);text(clip(m.name,pw?254:300,28,lead?700:600),116+(pw?pw+8:0),y+9,28,done?C.gold:lead?C.text:C.silver,'left',lead||done?700:600);
   for(let k=0;k<(r.boostsEach||2);k++){g.fillStyle=k<m.boosts?C.cyan:'#1b2c40';g.fillRect(430+k*14-28,y-8,9,16);}
   if(m.boost){const gr=g.createLinearGradient(x-170,0,x-8,0);gr.addColorStop(0,'rgba(125,229,255,0)');gr.addColorStop(1,'rgba(255,255,255,.95)');g.fillStyle=gr;g.fillRect(x-170,y-4,160,8);}
   else if(!m.slow&&!done){const gr=g.createLinearGradient(x-70,0,x-8,0);gr.addColorStop(0,'rgba(65,105,225,0)');gr.addColorStop(1,'rgba(65,105,225,.8)');g.fillStyle=gr;g.fillRect(x-70,y-2,60,4);}
   ship(x,y,13,col,m.slow?C.red:C.hot);const tag=tagOf(m);if(tag)text(tag,Math.min(x+24,x1-6),y-12,17,col,x+24>x1-90?'right':'left',700);});
  for(const k of rows.keys())if(!seen.has(k))rows.delete(k);
  if(r.racers>lanes.length)text('+ '+(r.racers-lanes.length)+' more on the track',1850,top+lanes.length*lh+44,22,C.muted,'right',600);
  if(!bannerBox(now)){text('!boost  two free bursts each',70,1000,24,C.cyan,'left',700);text('Cheers (100+) slow the top three  ·  a sub tractor-beams the leader  ·  gift subs lay mines',1850,1000,22,C.muted,'right',600);}
  const feed=(r.feed||[]).filter(e=>FEED[e.kind]).slice(-3);feed.forEach((e,i)=>{g.globalAlpha=.5+.2*i;text(clip(FEED[e.kind](e),620,20,600),1850,112+i*22,20,C.muted,'right',600);});g.globalAlpha=1;
 }
 window.__raceProps=()=>scene?{...scene.props,flare:Date.now()+offset-flareAt<1600,shot:scene.shot}:null; // for checking the hazard visuals
 function draw(ts){
  requestAnimationFrame(draw);const r=data?.race;let frameMs=lastFrame?ts-lastFrame:16.7;lastFrame=ts;canvas.hidden=!r;world.hidden=!r||!scene;
  if(!r){if(shownId){if(scene){try{scene.reset();scene.clear();}catch{}}tags(null);hudKey='';}shownId='';return;}shownId=r.id||'race';
  // 3.9.6: at half rate every other frame is skipped whole and its time carried over, so motion stays true to the clock
  if(scene&&(fps30||scene.half)){skip=!skip;if(skip){owed+=frameMs;return;}frameMs+=owed;owed=0;}
  if(statsEl)stats(frameMs);
  const now=Date.now()+offset,t=now/1000;
  if(r.phase==='race')events(r,now);
  if(scene){try{scene.frame(r,Math.min(.1,frameMs/1000),frameMs,r.phase==='result'?now-r.phaseAt:0,now);hud3d(r,now);return;}catch(e){console.error('[race] 3D scene stopped, using the flat view',e);scene=null;world.hidden=true;tags(null);}}
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,canvas.width,canvas.height);g.setTransform(scale,0,0,scale,(canvas.width-1920*scale)/2,(canvas.height-1080*scale)/2);
  flat(r,now,t);
 }
 // An invented race for ?preview=1, driven by the same shapes the host sends.
 function fake(){const names=['NebulaKnight','AuroraFox','StarlingVex','QuasarJo','OrbitOtter','CometCass','IonWake','LunarScout','VoidRunner','PulsarPip','DriftHawk','SolarMina','HaloTheo','KestrelAsh'];let s=5;const rnd=()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296;};
  const LEN=Number(q.get('seconds'))||60,LOBBY=6000;let t0=Date.now(),R=null,seq=0,run=0;const ev=[];const N=Math.max(1,Math.min(200,Number(q.get('racers'))||names.length)),all=Array.from({length:N},(_,n)=>names[n%names.length]+(n<names.length?'':String(Math.floor(n/names.length)+1))),reset=()=>{t0=Date.now();seq=0;lastSeq=0;rows.clear();ev.length=0;run++;R=all.map((name,n)=>({n,name,platform:['twitch','youtube','twitch','kick','twitch','youtube'][n%6],p:Math.min(.98,Number(q.get('from'))||0),v:1/(LEN*(.94+rnd()*.14)),boosts:2,boost:0,slow:0,place:0}));};reset();
  setInterval(()=>{const now=Date.now(),e=now-t0;if(e>LOBBY+LEN*1000+34000)reset();const id='preview'+run;
   const pack=()=>[...R].sort((a,b)=>(a.place||999)-(b.place||999)||b.p-a.p).slice(0,64).map(m=>({n:m.n,name:m.name,p:m.p,f:(m.boost>now?1:0)|(m.slow>now?2:0)|(m.place?16:0)}));
   stamp++;if(e<LOBBY){data={serverAt:now,race:{id,at:now,phase:'lobby',phaseAt:t0,phaseEndsAt:t0+LOBBY,racers:R.length,grid:R,pack:pack(),practice:true,events:[],feed:[]}};return;}
   let fin=R.filter(m=>m.place).length;const was=fin;for(const m of R){if(m.place)continue;if(rnd()<.004&&m.boosts){m.boosts--;m.boost=now+5000;ev.push({seq:++seq,kind:'boost',name:m.name,amount:m.boosts});}
    m.p+=m.v*.1*(m.boost>now?1.7:1)*(m.slow>now?.5:1);if(m.p>=1){m.p=1;m.place=++fin;if(fin===1){ev.push({seq:++seq,kind:'win',name:m.name});R.winAt=now;}}}
   const order=[...R].sort((a,b)=>(a.place||99)-(b.place||99)||b.p-a.p);if((now-(R.hazAt||t0+LOBBY-4000)>9000)&&!fin&&e>LOBBY+3000){R.hazAt=now;const H=[['turrets','TURRET FIRE','Trackside turrets open fire on the leaders',order.slice(0,3)],['debris','DEBRIS FIELD','Wreckage across the track: some of the pack is picking its way through',order.filter((m,i)=>i%3===0)],['asteroids','ASTEROID SHOWER','Asteroids tumble across the track into the middle of the pack',order.slice(Math.floor(order.length/3),Math.ceil(order.length*2/3))],['flare','SOLAR FLARE','A solar flare hits the front of the pack',order.slice(0,Math.ceil(order.length/3))]],want=q.get('hazard'),h=H.find(x=>x[0]===want)||H[(R.hazN=(R.hazN||0)+1)%H.length-0]||H[0],hit=h[3];hit.forEach(m=>m.slow=now+5000);ev.push({seq:++seq,kind:'hazard',name:h[1],hazard:h[0],line:h[2],hit:hit.map(m=>m.name).slice(0,5),targets:hit.map(m=>m.name).slice(0,16),amount:hit.length});}
   const done=fin>=10||(R.winAt&&now-R.winAt>16000);if(done&&!R.doneAt)R.doneAt=now;
   data={serverAt:now,race:{id,at:now,phase:done?'result':'race',phaseAt:done?R.doneAt:t0+LOBBY,racers:R.length,practice:true,boostsEach:2,events:ev.slice(-16),feed:ev.slice(-6),pack:pack(),
    lanes:order.slice(0,12).map((m,i)=>({n:m.n,pos:i+1,name:m.name,platform:m.platform,p:m.p,boost:m.boost>now,slow:m.slow>now?'slow':'',lift:false,boosts:m.boosts,place:m.place})),
    result:done?{outcome:'finished',racers:R.length,practice:true,tickets:0,places:0,top:order.slice(0,10).map((m,i)=>({place:i+1,name:m.name,platform:m.platform,tickets:0})),winnerTickets:0,seconds:Math.round(((R.winAt||now)-t0-LOBBY)/1000),hazards:3,boosts:R.reduce((a,m)=>a+2-m.boosts,0),podium:order.slice(0,3).map((m,i)=>({place:i+1,name:m.name,platform:m.platform}))}:null}};},100);}
 async function poll(){try{const r=await fetch('/api/race/overlay'+(inStage?'?stage=1':''),{cache:'no-store'});if(r.ok){const d=await r.json(),o=(Number(d.serverAt)||Date.now())-Date.now();offset=gotAt&&Math.abs(o-offset)<250?offset+(o-offset)*.1:o;if(!d.race){rows.clear();lastSeq=0;banner=null;}data=d;stamp++;gotAt=Date.now();}}catch{if(Date.now()-gotAt>5000)data=null;}}
 addEventListener('resize',fit);fit();
 const fonts=document.fonts?.load?Promise.all([document.fonts.load(font(30,600)),document.fonts.load(font(30,700))]).catch(()=>{}):Promise.resolve();
 // The 3D circuit loads beside the fonts; if it cannot start (no WebGL, a file missing) the flat lanes are used instead.
 const three=q.get('flat')==='1'?Promise.resolve():import('./race-3d.js?v=3.13.0').then(m=>m.createCircuit(world,{quality:q.get('quality')||''})).then(s=>{scene=s;}).catch(e=>{console.warn('[race] 3D circuit unavailable, using the flat view:',e?.message||e);scene=null;});
 Promise.all([fonts,three]).then(()=>{if(preview)fake();else{poll();setInterval(poll,200);}requestAnimationFrame(draw);});
})();
