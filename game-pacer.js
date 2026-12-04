/* Voyager 3D games: picture-resolution pacing (2.44.0). No imports, so it can be tested on its own.
   Shared by battleship-3d.js, bounty-3d.js and the Prospect Run overlay. */
export const LEVELS=[{name:'high',w:1920,h:1080},{name:'medium',w:1600,h:900},{name:'low',w:1280,h:720}];
// Decides when to lower the picture resolution. OBS may run a browser source at 30 or 60 frames a second, so a late
// frame is judged against the page's own steady rhythm (the quickest tenth of recent frames), not against 60.
export class Pacer{
  constructor({level=0,pinned=false,window=90}={}){this.level=level;this.pinned=pinned;this.n=window;this.buf=new Float32Array(window);this.sorted=new Float32Array(window);this.i=0;this.bad=0;this.cpu=0;this.settle=120;}
  // dt: milliseconds since the last frame; work: milliseconds this page spent building the frame. Returns the level to use.
  push(dt,work=0){if(this.settle>0){this.settle--;return this.level;}this.buf[this.i++]=dt;this.cpu+=work;if(this.i<this.n)return this.level;
    this.sorted.set(this.buf);this.sorted.sort();const base=this.sorted[Math.floor(this.n*.1)],cpu=this.cpu/this.n;let late=0;for(let k=0;k<this.n;k++)if(this.buf[k]>base*1.6)late++;this.i=0;this.cpu=0;
    const struggling=late/this.n>.12||base>45||cpu>12;this.bad=struggling?this.bad+1:0;
    if(!this.pinned&&this.bad>=2&&this.level<LEVELS.length-1){this.level++;this.bad=0;this.settle=60;}return this.level;}
}

// A tileable rock / water bump map (normal in RGB, height in alpha), drawn once at load. Returns a canvas.
function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
export function noiseNormalCanvas(size){const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d'),r=rng(7),h=new Float32Array(size*size);
 for(let o=0;o<4;o++){const cells=8<<o,amp=1/(1<<o),grid=new Float32Array(cells*cells);for(let i=0;i<grid.length;i++)grid[i]=r();
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const fx=x/size*cells,fy=y/size*cells,x0=Math.floor(fx),y0=Math.floor(fy),tx=fx-x0,ty=fy-y0,sx=tx*tx*(3-2*tx),sy=ty*ty*(3-2*ty),a=grid[(y0%cells)*cells+x0%cells],b=grid[(y0%cells)*cells+(x0+1)%cells],cc=grid[((y0+1)%cells)*cells+x0%cells],d=grid[((y0+1)%cells)*cells+(x0+1)%cells];
   h[y*size+x]+=((a+(b-a)*sx)+((cc+(d-cc)*sx)-(a+(b-a)*sx))*sy)*amp;}}
 const img=g.createImageData(size,size);for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=y*size+x,dx=h[y*size+(x+1)%size]-h[y*size+(x+size-1)%size],dy=h[((y+1)%size)*size+x]-h[((y+size-1)%size)*size+x];const l=Math.hypot(dx*4,dy*4,1);
   img.data[i*4]=(-dx*4/l*.5+.5)*255;img.data[i*4+1]=(-dy*4/l*.5+.5)*255;img.data[i*4+2]=(1/l*.5+.5)*255;img.data[i*4+3]=255*Math.min(1,h[i]/1.6);}
 g.putImageData(img,0,0);return c;}

/* Cinematic camera (2.55.0). Shared by Battleship, Bounty Hunt and Prospect Run; no imports, no allocation per frame.
   The camera orbits a look-at point: az (radians round the vertical axis, 0 = looking from +Z), el (radians above the
   horizon) and dist. It is never still: three slow, unrelated swings (round, up-and-down, in-and-out) keep it drifting.
   On top of that a game asks for a "shot" (push in on a hit, swing wide for the result…), which is eased into and out of,
   never cut to, and "kicks" it for a short, decaying shake. A higher-rank shot is not interrupted by a lower one. */
export class CineCam{
  constructor(base,{az=.07,el=.022,dist=.035,look=1.2,speed=1,minEl=.06,shake=1}={}){
    this.base={az:base.az,el:base.el,dist:base.dist,lx:base.look[0],ly:base.look[1],lz:base.look[2]};this.drift={az,el,dist,look,speed};this.minEl=minEl;this.shakeScale=shake;
    this.c={...this.base};this.s=null;this.until=0;this.rank=0;this.spin=0;this.shake=0;this.t=0;this.x=0;this.y=0;this.z=0;this.tx=0;this.ty=0;this.tz=0;this.update(0);
  }
  // Ask for a framing for `seconds`. o: az / el added to the base (radians), dist a multiplier, look [x,y,z] a point to
  // lean towards by `pull` (0–1), spin radians a second of slow orbit while it lasts, ease how quickly it is reached.
  // The same name asked for again only extends it (so a held shot keeps its orbit).
  shot(name,o={},seconds=1.5,rank=1){
    if(this.t<this.until&&this.s&&rank<this.rank&&name!==this.s.name)return false;
    if(!(this.s&&this.s.name===name&&this.t<this.until))this.spin=0;
    const l=o.look,s=this.s&&this.s.name===name?this.s:(this.s={name}); // a held shot is updated in place: nothing is allocated per frame
    s.az=o.az||0;s.el=o.el||0;s.dist=o.dist||1;s.pull=l?(o.pull===undefined?1:o.pull):0;s.lx=l?l[0]:0;s.ly=l?l[1]:0;s.lz=l?l[2]:0;s.spinRate=o.spin||0;s.ease=o.ease||2.2;this.until=this.t+seconds;this.rank=rank;return true;
  }
  // Put the camera somewhere at once (the start of an establishing move); it then eases back to wherever it should be.
  jump(o={}){const b=this.base,c=this.c;c.az=b.az+(o.az||0);c.el=Math.max(this.minEl,b.el+(o.el||0));c.dist=b.dist*(o.dist||1);if(o.look){c.lx=o.look[0];c.ly=o.look[1];c.lz=o.look[2];}}
  kick(amount){if(amount>this.shake)this.shake=amount;}
  get shotName(){return this.t<this.until&&this.s?this.s.name:'';}
  update(dt){
    this.t+=dt;const t=this.t,b=this.base,d=this.drift,c=this.c,on=t<this.until&&this.s,s=on?this.s:null,sp=d.speed;
    if(s&&s.spinRate)this.spin+=s.spinRate*dt;else if(!s)this.spin*=Math.exp(-dt*.8);
    const az=b.az+(s?s.az:0)+this.spin+Math.sin(t*.061*sp)*d.az+Math.sin(t*.023*sp+1.3)*d.az*.5,
      el=Math.max(this.minEl,b.el+(s?s.el:0)+Math.sin(t*.047*sp+.7)*d.el),dist=b.dist*(s?s.dist:1)*(1+Math.sin(t*.039*sp+2.1)*d.dist),p=s?s.pull:0,
      lx=b.lx+(s?(s.lx-b.lx)*p:0)+Math.sin(t*.031*sp+.4)*d.look,ly=b.ly+(s?(s.ly-b.ly)*p:0),lz=b.lz+(s?(s.lz-b.lz)*p:0)+Math.cos(t*.027*sp)*d.look;
    const k=1-Math.exp(-dt*(s?s.ease:1.4));c.az+=(az-c.az)*k;c.el+=(el-c.el)*k;c.dist+=(dist-c.dist)*k;c.lx+=(lx-c.lx)*k;c.ly+=(ly-c.ly)*k;c.lz+=(lz-c.lz)*k;
    this.shake*=Math.exp(-dt*3.2);if(this.shake<.002)this.shake=0;const a=this.shake*this.shakeScale,ce=Math.cos(c.el);
    this.tx=c.lx;this.ty=c.ly;this.tz=c.lz;
    this.x=c.lx+Math.sin(c.az)*ce*c.dist+Math.sin(t*47.3)*Math.sin(t*31.1+1)*a;this.y=c.ly+Math.sin(c.el)*c.dist+Math.sin(t*53.7+2)*Math.sin(t*29.3)*a;this.z=c.lz+Math.cos(c.az)*ce*c.dist+Math.sin(t*41.9+4)*a*.4;
    return this;
  }
}
// The orbit that puts a camera at `pos` looking at `look` (for turning an existing fixed camera into a CineCam base).
export function orbitFrom(pos,look){const x=pos[0]-look[0],y=pos[1]-look[1],z=pos[2]-look[2],r=Math.hypot(x,z);return {az:Math.atan2(x,z),el:Math.atan2(y,r),dist:Math.hypot(r,y),look:[look[0],look[1],look[2]]};}
