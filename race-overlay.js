/* Voyager Slipstream Race overlay (3.7.0). Reads /api/race/overlay (display names only) and draws the grid, the race and the podium.
   ?stage=1: shown inside the game stage. ?preview=1: plays an invented race on a loop (no host needed). */
(()=>{'use strict';
 const q=new URLSearchParams(location.search),preview=q.get('preview')==='1',inStage=q.get('stage')==='1',canvas=document.getElementById('stage'),g=canvas.getContext('2d');
 const C={ink:'rgba(2,9,20,.86)',panel:'rgba(7,19,33,.9)',cyan:'#7de5ff',hot:'#00d8ff',blue:'#4169e1',text:'#edf7ff',silver:'#d9e5ef',muted:'#9dbbd1',dim:'#4d6478',gold:'#ffc249',red:'#ff5468',green:'#53fc18',line:'rgba(125,229,255,.16)'};
 const font=(s,w=600)=>w+' '+s+'px Rajdhani,"Segoe UI",sans-serif';let scale=1,data=null,offset=0,rows=new Map(),stars=null,lastSeq=0,banner=null,gotAt=0;
 function text(s,x,y,size,color,align='left',weight=600){g.font=font(size,weight);g.fillStyle=color;g.textAlign=align;g.fillText(s,x,y);}
 function clip(s,max,size,weight){g.font=font(size,weight);if(g.measureText(s).width<=max)return s;const a=Array.from(s);while(a.length>1&&g.measureText(a.join('')+'…').width>max)a.pop();return a.join('')+'…';}
 function fit(){const w=innerWidth||1920,h=innerHeight||1080,d=Math.min(2,devicePixelRatio||1);canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);scale=Math.min(canvas.width/1920,canvas.height/1080);}
 const mmss=ms=>{const t=Math.max(0,Math.ceil(ms/1000));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};
 const FEED={boost:e=>e.name+' hits !boost'+(e.amount?' ('+e.amount+' left)':' (last one)'),pulse:e=>e.name+' fires an ion pulse'+who(e),beam:e=>e.name+' locks a tractor beam'+who(e),mines:e=>e.name+' lays a minefield'+who(e),hazard:e=>e.line+who(e,true),win:e=>e.name+' takes the flag!',finish:e=>e.name+' finishes '+(e.amount===2?'2nd':'3rd')};
 function who(e,plain){const h=e.hit||[];return h.length?(plain?': ':' on ')+h.slice(0,3).join(', ')+(h.length>3?' +'+(h.length-3):''):plain?'':' (shields held)';}
 function ship(x,y,size,color,glow){g.shadowColor=glow||color;g.shadowBlur=14;g.fillStyle=color;g.beginPath();g.moveTo(x+size,y);g.lineTo(x-size*.8,y-size*.7);g.lineTo(x-size*.35,y);g.lineTo(x-size*.8,y+size*.7);g.closePath();g.fill();g.shadowBlur=0;}
 function draw(){
  requestAnimationFrame(draw);const r=data?.race;canvas.hidden=!r;if(!r)return;const now=Date.now()+offset,t=now/1000;
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,canvas.width,canvas.height);g.setTransform(scale,0,0,scale,(canvas.width-1920*scale)/2,(canvas.height-1080*scale)/2);
  g.fillStyle=C.ink;g.fillRect(0,0,1920,1080);const racing=r.phase==='race';
  if(!stars){let s=11;const rnd=()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296;};stars=Array.from({length:160},()=>[rnd()*1920,rnd()*1080,rnd()*1.8+.5,rnd()*6.28]);}
  for(const s of stars){const x=racing?((s[0]-t*60*s[2])%1920+1920)%1920:s[0];g.globalAlpha=.25+.3*Math.sin(t*1.3+s[3]);g.fillStyle=C.silver;g.fillRect(x,s[1],racing?s[2]*5:s[2],s[2]);}g.globalAlpha=1;
  text('VOYAGER  ·  SLIPSTREAM RACE'+(r.practice?'  ·  PRACTICE':''),70,84,24,C.cyan,'left',700);
  text(r.racers+(r.racers===1?' RACER':' RACERS'),1850,84,24,C.muted,'right',700);
  if(r.phase==='lobby'){
   text('THE GRID IS FORMING',70,150,62,C.text,'left',700);text('Type  !race  to line up',960,470,74,C.gold,'center',700);
   text('Race starts in '+mmss(r.phaseEndsAt-now),960,560,44,C.text,'center',700);text('Two free !boost each · cheers and subs slow the leaders · the track has surprises',960,620,28,C.muted,'center',600);
   if(!r.practice&&r.tickets>0)text(r.tickets+' ticket'+(r.tickets===1?'':'s')+' for racing'+(r.bitsTickets>0?' · +'+r.bitsTickets+' if you cheer':'')+(r.giftTickets>0?' · +'+r.giftTickets+' if you gift subs':'')+(r.winnerTickets>0?' · winner '+(r.tickets+r.winnerTickets):''),960,664,26,C.gold,'center',700);
   const names=r.grid||[];names.slice(-24).forEach((m,i)=>{const col=i%4,row=Math.floor(i/4);text(clip(m.name,400,26,600),180+col*420,720+row*44,26,C.silver,'left',600);});
   if(!names.length)text('Nobody on the grid yet',960,760,30,C.dim,'center',600);return;}
  if(r.phase==='result'&&r.result){const x=r.result,p=x.podium||[];g.fillStyle=C.panel;g.strokeStyle=C.gold;g.lineWidth=3;g.beginPath();g.roundRect(360,230,1200,620,14);g.fill();g.stroke();
   if(x.outcome==='empty'){text('NOBODY LINED UP THIS TIME',960,560,54,C.muted,'center',700);return;}
   text('WINNER',960,320,34,C.gold,'center',700);g.shadowColor=C.hot;g.shadowBlur=36;text(clip(p[0]?.name||'',1080,120,700),960,450,120,'#c9f0ff','center',700);g.shadowBlur=0;
   if(p[1])text('2ND   '+clip(p[1].name,460,40,700),660,570,40,C.silver,'center',700);if(p[2])text('3RD   '+clip(p[2].name,460,40,700),1260,570,40,C.silver,'center',700);
   text(x.racers+' racer'+(x.racers===1?'':'s')+'  ·  '+mmss(x.seconds*1000)+'  ·  '+x.hazards+' hazard'+(x.hazards===1?'':'s')+'  ·  '+x.boosts+' boost'+(x.boosts===1?'':'s'),960,680,30,C.muted,'center',600);
   text(x.practice?'Practice race: no tickets':(x.winnerTotal>0?'Winner '+x.winnerTotal+' giveaway tickets':'')+(x.tickets>0?(x.winnerTotal>0?'  ·  ':'')+'every racer '+x.tickets:''),960,745,32,C.gold,'center',700);
   if(!x.practice&&(x.bitsTickets>0||x.giftTickets>0))text((x.bitsTickets>0?'+'+x.bitsTickets+' for racers who cheered':'')+(x.bitsTickets>0&&x.giftTickets>0?'  ·  ':'')+(x.giftTickets>0?'+'+x.giftTickets+' for racers who gifted subs':''),960,790,26,C.muted,'center',600);return;}
  // The race
  const lanes=r.lanes||[],x0=470,x1=1730,top=180,lh=Math.min(58,700/Math.max(lanes.length,1)),elapsed=now-r.phaseAt;
  text(mmss(elapsed),960,150,62,C.text,'center',700);text('TO THE VOYAGER GATE',70,150,34,C.text,'left',700);
  g.fillStyle='rgba(255,194,73,.85)';g.fillRect(x1,top-10,5,lanes.length*lh+20);g.fillStyle='rgba(255,194,73,.1)';g.fillRect(x1+5,top-10,40,lanes.length*lh+20);
  g.save();g.translate(x1+32,top+lanes.length*lh/2);g.rotate(-1.5708);text('VOYAGER GATE',0,0,20,C.gold,'center',700);g.restore();
  const seen=new Set();lanes.forEach((m,i)=>{seen.add(m.n);let s=rows.get(m.n);const ty=top+i*lh+lh/2;if(!s){s={y:ty,p:m.p};rows.set(m.n,s);}s.y+=(ty-s.y)*.18;s.p+=(m.p-s.p)*.25;
   const y=s.y,x=x0+Math.min(1,s.p)*(x1-x0),lead=i===0&&!m.place,done=m.place>0,col=done?C.gold:m.slow==='stall'?C.dim:m.slow?C.red:m.boost?'#ffffff':m.lift?C.green:lead?C.cyan:'#9cc8ff';
   g.strokeStyle=C.line;g.lineWidth=1;g.beginPath();g.moveTo(x0,y+lh/2);g.lineTo(x1,y+lh/2);g.stroke();
   text(String(m.pos),96,y+9,30,i<3?C.gold:C.dim,'right',700);text(clip(m.name,300,28,lead?700:600),116,y+9,28,done?C.gold:lead?C.text:C.silver,'left',lead||done?700:600);
   for(let k=0;k<(r.boostsEach||2);k++){g.fillStyle=k<m.boosts?C.cyan:'#1b2c40';g.fillRect(430+k*14-28,y-8,9,16);}
   if(m.boost){const gr=g.createLinearGradient(x-170,0,x-8,0);gr.addColorStop(0,'rgba(125,229,255,0)');gr.addColorStop(1,'rgba(255,255,255,.95)');g.fillStyle=gr;g.fillRect(x-170,y-4,160,8);}
   else if(!m.slow&&!done){const gr=g.createLinearGradient(x-70,0,x-8,0);gr.addColorStop(0,'rgba(65,105,225,0)');gr.addColorStop(1,'rgba(65,105,225,.8)');g.fillStyle=gr;g.fillRect(x-70,y-2,60,4);}
   ship(x,y,13,col,m.slow?C.red:C.hot);
   const tag=done?(m.place===1?'WINNER':m.place===2?'2ND':m.place===3?'3RD':'FINISHED'):m.slow==='stall'?'STALLED':m.slow?'SLOWED':m.boost?'BOOST':m.lift?'SURGE':'';if(tag)text(tag,Math.min(x+24,x1-6),y-12,17,col,x+24>x1-90?'right':'left',700);});
  for(const k of rows.keys())if(!seen.has(k))rows.delete(k);
  if(r.racers>lanes.length)text('+ '+(r.racers-lanes.length)+' more on the track',1850,top+lanes.length*lh+44,22,C.muted,'right',600);
  // New events: banners for hazards and paid hits
  for(const e of r.events||[])if(e.seq>lastSeq){lastSeq=e.seq;if(['hazard','pulse','beam','mines','win'].includes(e.kind))banner={e,at:now};}
  if(banner&&now-banner.at<4200){const e=banner.e,a=Math.min(1,(now-banner.at)/200)*Math.min(1,(4200-(now-banner.at))/400),haz=e.kind==='hazard';g.globalAlpha=a;g.fillStyle=C.panel;g.strokeStyle=haz?C.gold:e.kind==='win'?C.gold:C.red;g.lineWidth=3;g.beginPath();g.roundRect(480,930,960,96,10);g.fill();g.stroke();
   text(haz?'⚠ '+e.name:e.kind==='pulse'?'ION PULSE':e.kind==='beam'?'TRACTOR BEAM':e.kind==='mines'?'MINEFIELD':'CHEQUERED FLAG',960,966,30,haz||e.kind==='win'?C.gold:C.red,'center',700);text(clip((FEED[e.kind]||(()=>''))(e),900,26,600),960,1004,26,C.text,'center',600);g.globalAlpha=1;}
  else{text('!boost  two free bursts each',70,1000,24,C.cyan,'left',700);text('Cheers (100+) slow the top three  ·  a sub tractor-beams the leader  ·  gift subs lay mines',1850,1000,22,C.muted,'right',600);}
  const feed=(r.feed||[]).filter(e=>FEED[e.kind]).slice(-3);feed.forEach((e,i)=>{g.globalAlpha=.5+.2*i;text(clip(FEED[e.kind](e),620,20,600),1850,112+i*22,20,C.muted,'right',600);});g.globalAlpha=1;
 }
 // An invented race for ?preview=1, driven by the same shapes the host sends.
 function fake(){const names=['NebulaKnight','AuroraFox','StarlingVex','QuasarJo','OrbitOtter','CometCass','IonWake','LunarScout','VoidRunner','PulsarPip'];let s=5;const rnd=()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296;};
  let t0=Date.now(),R=null,seq=0;const reset=()=>{t0=Date.now();seq=0;lastSeq=0;rows.clear();R=names.map((name,n)=>({n,name,p:0,v:1/(46+rnd()*8),boosts:2,boost:0,slow:0,place:0}));};reset();const ev=[];
  setInterval(()=>{const now=Date.now(),e=now-t0;if(e>70000){reset();ev.length=0;}
   if(e<6000){data={serverAt:now,race:{phase:'lobby',phaseAt:t0,phaseEndsAt:t0+6000,racers:R.length,grid:R,practice:true,events:[],feed:[]}};return;}
   let fin=R.filter(m=>m.place).length;for(const m of R){if(m.place)continue;if(rnd()<.004&&m.boosts){m.boosts--;m.boost=now+5000;ev.push({seq:++seq,kind:'boost',name:m.name,amount:m.boosts});}
    m.p+=m.v*.1*(m.boost>now?1.7:1)*(m.slow>now?.5:1);if(m.p>=1){m.p=1;m.place=++fin;if(fin===1)ev.push({seq:++seq,kind:'win',name:m.name});}}
   const order=[...R].sort((a,b)=>(a.place||99)-(b.place||99)||b.p-a.p);if(rnd()<.006&&!fin){const hit=order.slice(0,3);hit.forEach(m=>m.slow=now+5000);ev.push({seq:++seq,kind:rnd()<.5?'hazard':'pulse',name:rnd()<.5?'SOLAR FLARE':'AuroraFox',line:'A solar flare hits the front of the pack',hit:hit.map(m=>m.name),amount:300});}
   const done=fin>=3;data={serverAt:now,race:{phase:done?'result':'race',phaseAt:t0+6000,racers:R.length,practice:true,boostsEach:2,events:ev.slice(-16),feed:ev.slice(-6),
    lanes:order.map((m,i)=>({n:m.n,pos:i+1,name:m.name,p:m.p,boost:m.boost>now,slow:m.slow>now?'slow':'',lift:false,boosts:m.boosts,place:m.place})),
    result:done?{outcome:'finished',racers:R.length,practice:true,tickets:0,winnerTickets:0,seconds:Math.round((e-6000)/1000),hazards:3,boosts:R.reduce((a,m)=>a+2-m.boosts,0),podium:order.slice(0,3).map((m,i)=>({place:i+1,name:m.name}))}:null}};},100);}
 async function poll(){try{const r=await fetch('/api/race/overlay'+(inStage?'?stage=1':''),{cache:'no-store'});if(r.ok){const d=await r.json();offset=(Number(d.serverAt)||Date.now())-Date.now();if(!d.race){rows.clear();lastSeq=0;banner=null;}data=d;gotAt=Date.now();}}catch{if(Date.now()-gotAt>5000)data=null;}}
 addEventListener('resize',fit);fit();
 (document.fonts?.load?Promise.all([document.fonts.load(font(30,600)),document.fonts.load(font(30,700))]).catch(()=>{}):Promise.resolve()).then(()=>{if(preview)fake();else{poll();setInterval(poll,200);}requestAnimationFrame(draw);});
})();
