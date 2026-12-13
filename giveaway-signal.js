/* Voyager giveaway "Signal lock" overlay (3.6.0). Speaks the wheel's protocol so the sequence page can host either:
   parent → {type:'voyager.wheel.preview.v1',state,offset}; this page → {type:'voyager.wheel.preview.ready.v1'}.
   ?demo=1 plays an invented pool on a loop (no connection, no real draw). */
(()=>{'use strict';
 const M=window.VoyagerWheelModel,S=window.VoyagerSignalModel,Q=window.VoyagerGiveawaySequence,q=new URLSearchParams(location.search),demo=q.get('demo')==='1';
 const $=id=>document.getElementById(id),canvas=$('stage'),g=canvas.getContext('2d'),store=new M.Store();
 const C={ink:'#020914',panel:'rgba(7,19,33,.92)',cyan:'#7de5ff',hot:'#00d8ff',blue:'#4169e1',text:'#edf7ff',silver:'#d9e5ef',muted:'#9dbbd1',dim:'#4d6478',gold:'#ffc249',red:'#ff3449'};
 const GL='ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&';let raf=0,cache=null,stars=null,scale=1;
 const font=(size,weight=600)=>weight+' '+size+'px Rajdhani,"Segoe UI",sans-serif';
 function text(s,x,y,size,color,align='center',weight=600){g.font=font(size,weight);g.fillStyle=color;g.textAlign=align;g.fillText(s,x,y);}
 function clip(s,max,size,weight){g.font=font(size,weight);if(g.measureText(s).width<=max)return s;let a=Array.from(s);while(a.length>1&&g.measureText(a.join('')+'…').width>max)a.pop();return a.join('')+'…';}
 function fit(){const w=innerWidth||1920,h=innerHeight||1080,d=Math.min(2,devicePixelRatio||1);canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);scale=Math.min(canvas.width/1920,canvas.height/1080);}
 function prepare(view){const p=view.plan,id=p.draw.id+':'+p.pool.length+':'+p.index;if(cache?.id===id)return cache;const layout=S.layout(p);cache={id,layout,ticks:S.ticks(view.duration)};return cache;}
 function draw(view,now){
  const p=view.plan,{layout:l,ticks}=prepare(view),D=view.duration,ms=Math.max(0,Math.min(D,now-view.at)),u=ms/D,t=ms/1000,locked=u>=S.LOCK,tickets=view.session.mode==='tickets';
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,canvas.width,canvas.height);g.setTransform(scale,0,0,scale,(canvas.width-1920*scale)/2,(canvas.height-1080*scale)/2);
  const fade=Math.min(1,ms/500);g.globalAlpha=fade;g.fillStyle='rgba(2,9,20,.86)';g.fillRect(0,0,1920,1080);
  if(!stars){const r=S.rng(7);stars=Array.from({length:170},()=>[r()*1920,r()*1080,r()*1.8+.5,r()*6.28]);}
  for(const s of stars){g.globalAlpha=fade*(.25+.3*Math.sin(t*1.3+s[3]));g.fillStyle=C.silver;g.fillRect(s[0],s[1],s[2],s[2]);}g.globalAlpha=fade;
  // Header
  text('VOYAGER  ·  GIVEAWAY',70,84,24,C.cyan,'left',700);text(clip(String(view.session.title||'Community giveaway').toUpperCase(),1100,58,700),70,144,58,C.text,'left',700);
  text(l.n+(l.n===1?' ENTRANT':' ENTRANTS')+(tickets?'  ·  '+l.total.toLocaleString('en-AU')+' TICKETS':''),1850,84,24,C.muted,'right',700);
  // The board: who is still in
  const rows=Math.ceil(l.board.length/2),step=Math.min(46,720/Math.max(rows,1)),y0=Math.max(250,510-(rows-1)*step/2),size=Math.min(27,step*.6);
  l.board.forEach((i,k)=>{const right=k>=rows,row=right?k-rows:k,x=right?1850:70,y=y0+row*step,e=p.pool[i],out=S.gone(l,i,u),win=locked&&i===p.index;
   g.globalAlpha=fade*S.ez(t/.7-row*.04)*(out?.3:1);text(clip(e.name,300,size,win?700:600),x,y,size,win?C.gold:out?C.dim:C.silver,right?'right':'left',win?700:600);
   const bw=tickets?Math.max(8,Math.round(120*Math.sqrt(Number(e.weight??1)/l.maxWeight))):40;g.fillStyle=win?C.gold:out?'#1b2c40':C.blue;g.fillRect(right?x-bw:x,y+8,bw,3);});
  g.globalAlpha=fade;if(l.hidden>0)text('+ '+l.hidden.toLocaleString('en-AU')+' MORE IN THE DRAW',960,1030,22,C.muted,'center',600);
  // Scanner
  const cx=960,cy=500;if(!locked)for(let k=0;k<5;k++){const rr=110+k*90+((t*38)%90),a=.2*(1-(rr-110)/450);if(a>0){g.strokeStyle='rgba(65,105,225,'+a+')';g.lineWidth=2;g.beginPath();g.arc(cx,cy,rr,0,6.2832);g.stroke();}}
  g.strokeStyle=locked?C.gold:'rgba(125,229,255,.6)';g.lineWidth=3;g.beginPath();const amp=locked?7:36+24*Math.sin(t*2.3)*(1-u*.5);
  for(let x=470;x<=1450;x+=8){const v=(x-470)/980,y=cy+236+Math.sin(x*.05+t*9)*amp*Math.sin(3.1416*v)*(locked?1:.6+.4*Math.sin(x*.13-t*5));if(x===470)g.moveTo(x,y);else g.lineTo(x,y);}g.stroke();
  g.fillStyle=C.panel;g.strokeStyle=locked?C.gold:'rgba(125,229,255,.55)';g.lineWidth=3;g.beginPath();g.roundRect(cx-450,cy-95,900,190,10);g.fill();g.stroke();
  for(const sx of [-1,1])for(const sy of [-1,1]){g.strokeStyle=locked?C.gold:C.cyan;g.lineWidth=5;g.beginPath();g.moveTo(cx+sx*450,cy+sy*95-sy*34);g.lineTo(cx+sx*450,cy+sy*95);g.lineTo(cx+sx*450-sx*34,cy+sy*95);g.stroke();}
  let show,color=C.text,label='INCOMING SIGNAL',count=S.left(l.n,u);const name=p.pool[p.index].name;
  if(u<S.INTRO){show='SCANNING';color=C.muted;}
  else if(u<S.ONE&&l.n>1){const r=S.reel(l,p,ticks,ms,D);show=p.pool[r.index].name;if(r.fresh)color=C.cyan;label=r.count<=3?'FINAL '+(r.count===2?'TWO':'THREE'):'INCOMING SIGNAL';}
  else{const chars=Array.from(name),k=l.n>1?S.decoded(name,u):chars.length;show=chars.map((c,i)=>i<k||c===' '?c:GL[Math.floor((t*30+i*7)%GL.length)]).join('');color=locked?'#c9f0ff':'#ffffff';label=locked?'SIGNAL LOCKED':'DECODING';}
  g.font=font(104,700);const tw=g.measureText(show).width,sc=Math.min(1,820/Math.max(tw,1));g.save();g.translate(cx,cy+36);g.scale(sc,sc);g.shadowColor=C.hot;g.shadowBlur=locked?46:14;text(show,0,0,104,color,'center',700);g.restore();g.shadowBlur=0;
  text(label,cx,cy-122,30,locked||label.startsWith('FINAL')?C.gold:C.cyan,'center',700);
  text(locked?'STAND BY':count.toLocaleString('en-AU')+(count===1?' SIGNAL LEFT':' SIGNALS LEFT'),cx,cy+330,30,locked?C.gold:C.muted,'center',700);
  if(locked){const d=(u-S.LOCK)*D/1000;if(d<.3){g.fillStyle='rgba(255,255,255,'+(.5*(1-d/.3))+')';g.fillRect(0,0,1920,1080);}g.strokeStyle='rgba(255,194,73,'+Math.max(0,.85-d*.8)+')';g.lineWidth=4;g.beginPath();g.roundRect(cx-450-d*90,cy-95-d*40,900+d*180,190+d*80,10+d*12);g.stroke();}
  g.globalAlpha=1;
 }
 function frame(){raf=0;const now=Date.now()+store.offset,view=store.frame(now);canvas.hidden=!view.visible;$('note').hidden=!view.error;if(view.error)$('note').textContent=view.error;
  if(view.visible){draw(view,now);raf=requestAnimationFrame(frame);}else if(view.waiting)setTimeout(kick,Math.max(30,Math.min(1000,view.wakeAt-now)));}
 function kick(){if(!raf)raf=requestAnimationFrame(frame);}
 function accept(state,offset=0){if(store.accept(state,offset))kick();}
 addEventListener('resize',()=>{fit();kick();});addEventListener('pagehide',()=>{cancelAnimationFrame(raf);raf=0;});
 addEventListener('message',e=>{if(parent!==window&&e.source===parent&&e.data?.type==='voyager.wheel.preview.v1')accept(e.data.state,Number(e.data.offset)||0);});
 fit();
 const go=()=>{if(demo){let rev=1;const play=()=>{const s=Q.wheelState(Q.previewState(q.get('mode')==='chat'?'chat':'tickets',Date.now()-Q.LEAD+800));s.revision=rev++;accept(s,0);};play();setInterval(play,Q.SPIN+6000);}
  else if(parent!==window)parent.postMessage({type:'voyager.wheel.preview.ready.v1'},'*');};
 (document.fonts?.load?Promise.all([document.fonts.load(font(30,600)),document.fonts.load(font(30,700))]).catch(()=>{}):Promise.resolve()).then(go);
})();
