/* Voyager giveaway "Signal lock" (3.6.0, asked for: replaces the wheel). Display only, exactly like the wheel: the winner
   and the pool come from the saved draw (wheel-model.js validates them); nothing here chooses or changes a winner.
   Pure timing and ordering, so it can be tested without a browser. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.VoyagerSignalModel=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 // Fractions of the draw's duration (30 s in the full sequence).
 const INTRO=.06,THIN=.80,TWO=.84,ONE=.88,DECODED=.955,LOCK=.965,ROWS=16;
 const ez=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
 function hash(text){let h=2166136261;for(const c of String(text)){h^=c.codePointAt(0);h=Math.imul(h,16777619)>>>0;}return h>>>0;}
 function rng(seed){let s=seed>>>0||1;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
 function shuffle(list,rand){const a=list.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
 // How many entrants are still on the board at fraction u of the draw.
 function left(n,u){if(n<=1)return Math.max(0,n);if(u>=ONE)return 1;const floor=Math.min(3,n);let v=Math.round(n-(n-floor)*ez((u-INTRO)/(THIN-INTRO)));if(u>=TWO)v=Math.min(v,2);return Math.max(u>=TWO?Math.min(2,n):floor,Math.min(n,v));}
 // plan: {pool,index,draw} from VoyagerWheelModel.plan. Returns the order entrants drop off (never the winner) and who is listed.
 function layout(plan,rows=ROWS){
  const pool=plan.pool,n=pool.length,rand=rng(hash(plan.draw?.id||'')^(n*2654435761>>>0));
  const others=shuffle(pool.map((_,i)=>i).filter(i=>i!==plan.index),rand),rank=new Array(n).fill(Infinity);others.forEach((i,k)=>{rank[i]=k;});
  // The board lists at most rows×2 names: the winner plus an even spread of the rest, so names keep dropping through the whole draw.
  const cap=rows*2,shown=[plan.index];if(n-1<=cap-1)shown.push(...others);else for(let k=0;k<cap-1;k++)shown.push(others[Math.floor((k+.5)*(n-1)/(cap-1))]);
  return{n,order:others,rank,board:shuffle(shown,rand),hidden:n-shown.length,total:pool.reduce((s,u)=>s+Number(u.weight??1),0),maxWeight:pool.reduce((m,u)=>Math.max(m,Number(u.weight??1)),1)};
 }
 const gone=(l,i,u)=>l.rank[i]<l.n-left(l.n,u);
 // The decoder's name at time ms into a draw of `duration` ms: flicks through whoever is left, slowing down.
 function ticks(duration){const out=[];let t=duration*INTRO,dt=45;const end=duration*ONE;while(t<end){out.push(t);t+=dt;dt=Math.min(1400,dt*1.02);}return out;}
 function reel(l,plan,tk,ms,duration){const u=ms/duration,k=l.n-left(l.n,u),alive=l.order.slice(k).concat(plan.index).sort((a,b)=>a-b);let n=0,lo=0,hi=tk.length;while(lo<hi){const m=(lo+hi)>>1;if(tk[m]<=ms)lo=m+1;else hi=m;}n=lo;return{index:alive[(n*7)%alive.length],fresh:n>0&&ms-tk[n-1]<60,count:alive.length};}
 // Letters of the winner's name shown so far while decoding.
 function decoded(name,u){const chars=Array.from(name),p=Math.max(0,Math.min(1,(u-ONE)/(DECODED-ONE)));return Math.min(chars.length,p>=1?chars.length:Math.floor(ez(p)*chars.length));}
 return{INTRO,THIN,TWO,ONE,DECODED,LOCK,ROWS,ez,hash,rng,left,layout,gone,ticks,reel,decoded};
});
