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
