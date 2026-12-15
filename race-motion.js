/* Voyager Slipstream Race: smooth ship motion between host updates (3.8.2). No imports, so it is tested on its own.
   The host moves the race ten times a second and the overlay reads it five times a second. Until 3.8.2 each ship eased
   toward the newest number, so it surged after every read and slowed before the next: a five-times-a-second pulse that
   showed as stutter, most of all on the chase camera. Here each ship keeps a measured speed and glides at it; a new
   reading only corrects the speed and gently closes any gap. Display only: the host's number is still where the ship is. */
export class Motion{
  constructor(max){this.sp=new Float64Array(max);this.tp=new Float64Array(max);this.tAt=new Float64Array(max);this.vel=new Float64Array(max);this.has=new Uint8Array(max);}
  clear(){this.sp.fill(0);this.tp.fill(0);this.tAt.fill(0);this.vel.fill(0);this.has.fill(0);}
  // i: slot. p: the host's progress 0..1. at: the host time of that progress, in seconds. now: the host time now, in seconds.
  // dt: seconds since the last frame. hold: the ship is stalled. Returns the progress to draw.
  step(i,p,at,now,dt,hold=false){
    if(!this.has[i]||p<this.sp[i]-.02){this.has[i]=1;this.sp[i]=this.tp[i]=p;this.tAt[i]=at;this.vel[i]=0;return p;}
    if(at>this.tAt[i]){const gap=at-this.tAt[i],v=Math.max(0,(p-this.tp[i])/gap);
      // a wormhole (a sudden jump up the track) must not read as a speed: the ship closes that gap by the correction below
      const cap=this.vel[i]>0?this.vel[i]*3+1e-4:1;this.vel[i]=this.vel[i]>0?this.vel[i]+(Math.min(v,cap)-this.vel[i])*.5:Math.min(v,.05);this.tp[i]=p;this.tAt[i]=at;}
    if(hold||now-this.tAt[i]>2.5)this.vel[i]*=Math.exp(-dt*6); // stalled, or the host has gone quiet for a while: roll to a stop instead of running on
    const target=Math.min(1,this.tp[i]+this.vel[i]*Math.max(0,Math.min(1.5,now-this.tAt[i]))); // 3.9.6: keep gliding through a late reading of up to 1.5 s (was 0.5 s, which showed as a hitch of the whole field)
    const move=this.vel[i]*dt+(target-this.sp[i])*Math.min(1,dt*2.5);
    if(move>0)this.sp[i]=Math.min(1,this.sp[i]+move);
    return this.sp[i];
  }
}
