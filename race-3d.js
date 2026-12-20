/* Voyager Slipstream Race: the 3D circuit (3.8.0, asked for). Used by Voyager_Race_Overlay.html.
   Voyager's own fighters race three laps of an orbital circuit: a banked ribbon of track with light rails and timing
   gates, strung through an asteroid field in front of the gas giant. The picture is cut like a race broadcast: a chase
   camera on the leader, trackside pans, a nose camera looking back at the pack, a helicopter shot, a wide view of the
   whole circuit, a camera on a fight further back, and the finish line for the flag.

   Display only: every ship's place on the track is the host's own progress number (0..1 over the whole race); nothing
   here decides anything. Built like the other game scenes so it does not stutter in an OBS browser source: everything
   is made and compiled at load, the frame loop allocates nothing, all ships are one instanced mesh, nothing is rendered
   while no race is on, and the resolution steps down by itself if frames run late (?quality=high|medium|low pins it).
   No third-party art: the ships, textures and track are Voyager's own or generated here. */
import * as T from '/vendor/three.module.min.js';
import {RoomEnvironment} from '/vendor/RoomEnvironment.mjs';
import {createShip,shipMeshesReady,materialsReady} from '/ship-models.mjs';
import {Pacer,LEVELS,particlePool,noiseNormal} from './battleship-3d.js';
import {Motion} from './race-motion.js';

export const LAPS=3,MAX=64,HALF=11; // HALF: half the track's width
const cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),SEG=720;
function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
// The circuit: a closed loop, start / finish in the middle of the long straight (first point).
const POINTS=[[0,0,150],[110,0,150],[205,8,112],[252,20,22],[226,30,-78],[136,14,-142],[24,0,-122],[-36,-10,-44],[-112,-6,-72],[-204,10,-124],[-264,22,-42],[-232,10,62],[-152,0,132],[-78,0,150]];
// Where a racer is on the loop: progress 0..1 covers LAPS laps; a finisher coasts on past the line.
export function trackU(p,coast=0){const d=cl(p)*LAPS+coast;return d-Math.floor(d);}
export function lapOf(p){return Math.min(LAPS,Math.floor(cl(p)*LAPS)+1);}
export function laneOf(n){return (((n*37)%9)-4)/4*(HALF-3.5);}

export async function createCircuit(canvas,{quality=''}={}){
  await shipMeshesReady();try{await materialsReady();}catch{}
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;renderer.setClearColor(0x000000,0);renderer.setPixelRatio(1);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,16/9,1,6000),loader=new T.TextureLoader(),R=Math.random;
  {const pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(new RoomEnvironment(),0.04).texture;scene.environmentIntensity=.4;pm.dispose();}
  const SUN=new T.Vector3(-.55,.62,.5).normalize(),sun=new T.DirectionalLight(0xfff0dc,4);sun.position.copy(SUN).multiplyScalar(600);scene.add(sun,new T.HemisphereLight(0x6f8fc8,0x0a0d16,.6));
  const flash=new T.PointLight(0xffb060,0,0,1.4);scene.add(flash);

  // backdrop: star field and the gas giant
  {const bg=loader.load('/materials/space-2048.webp');bg.colorSpace=T.SRGBColorSpace;scene.background=bg;scene.backgroundIntensity=.8;
   const pm=loader.load('/materials/planet-2048.webp');pm.colorSpace=T.SRGBColorSpace;pm.anisotropy=4;
   const planet=new T.Mesh(new T.SphereGeometry(520,64,32),new T.MeshStandardMaterial({map:pm,roughness:1,metalness:0,envMapIntensity:0}));planet.position.set(-700,-360,-1300);planet.rotation.set(.25,1.2,.18);scene.add(planet);
   const n=900,p=new Float32Array(n*3),r=rng(11);for(let i=0;i<n;i++){const a=r()*6.283,e=(r()-.5)*2.2,d=1800+r()*1600;p[i*3]=Math.cos(a)*Math.cos(e)*d;p[i*3+1]=Math.sin(e)*d;p[i*3+2]=Math.sin(a)*Math.cos(e)*d;}
   const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));const st=new T.Points(g,new T.PointsMaterial({color:0xdbe9ff,size:2,sizeAttenuation:false,transparent:true,opacity:.8,depthWrite:false}));st.frustumCulled=false;scene.add(st);}

  // the track: sampled once into flat arrays (position, tangent, side, curvature)
  const curve=new T.CatmullRomCurve3(POINTS.map(p=>new T.Vector3(...p)),true,'centripetal'),sp=curve.getSpacedPoints(SEG);
  const P=new Float32Array(SEG*3),TG=new Float32Array(SEG*3),SD=new Float32Array(SEG*3),CV=new Float32Array(SEG),BK=new Float32Array(SEG);
  {const a=new T.Vector3(),b=new T.Vector3(),up=new T.Vector3(0,1,0);
   for(let i=0;i<SEG;i++){const p=sp[i],q=sp[(i+1)%SEG],o=sp[(i+SEG-1)%SEG];a.subVectors(q,o).normalize();P.set([p.x,p.y,p.z],i*3);TG.set([a.x,a.y,a.z],i*3);}
   for(let i=0;i<SEG;i++){const j=(i+6)%SEG,k=(i+SEG-6)%SEG;const c=(TG[k*3]*TG[j*3+2]-TG[k*3+2]*TG[j*3]);CV[i]=c;}
   for(let i=0;i<SEG;i++){let s=0;for(let k=-10;k<=10;k++)s+=CV[(i+k+SEG)%SEG];BK[i]=cl(s/21*2.6,-.5,.5);
     a.set(TG[i*3],TG[i*3+1],TG[i*3+2]);b.crossVectors(a,up).normalize();b.applyAxisAngle(a,BK[i]);SD.set([b.x,b.y,b.z],i*3);}}
  // A point on the track: u 0..1 round the loop, lat = metres to the right of the centre line, h = height above the surface.
  const tmp={x:0,y:0,z:0,tx:0,ty:0,tz:0,sx:0,sy:0,sz:0,bank:0};
  function at(u,lat,h,o=tmp){const f=((u%1)+1)%1*SEG,i=Math.floor(f)%SEG,j=(i+1)%SEG,k=f-Math.floor(f),m=(a,c)=>a[i*3+c]+(a[j*3+c]-a[i*3+c])*k;
    o.tx=m(TG,0);o.ty=m(TG,1);o.tz=m(TG,2);o.sx=m(SD,0);o.sy=m(SD,1);o.sz=m(SD,2);o.bank=BK[i]+(BK[j]-BK[i])*k;
    const ux=o.sy*o.tz-o.sz*o.ty,uy=o.sz*o.tx-o.sx*o.tz,uz=o.sx*o.ty-o.sy*o.tx; // up = side × tangent
    o.x=m(P,0)+o.sx*lat+ux*h;o.y=m(P,1)+o.sy*lat+uy*h;o.z=m(P,2)+o.sz*lat+uz*h;return o;}
  {// the ribbon, with its lane lines drawn into one small texture
   const c=document.createElement('canvas');c.width=256;c.height=256;const x=c.getContext('2d');x.fillStyle='#0a1422';x.fillRect(0,0,256,256);
   x.fillStyle='#12233a';for(let i=0;i<8;i++)x.fillRect(0,i*32,256,2);x.fillStyle='#2a8fd0';x.fillRect(0,0,7,256);x.fillRect(249,0,7,256);x.fillStyle='#bfe9ff';x.fillRect(2,0,2,256);x.fillRect(252,0,2,256);
   x.fillStyle='#1d4a78';for(const lx of [64,128,192])x.fillRect(lx-1,0,3,150);
   const map=new T.CanvasTexture(c);map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;map.repeat.set(1,150);
   const pos=new Float32Array((SEG+1)*6),uv=new Float32Array((SEG+1)*4),idx=[];
   for(let i=0;i<=SEG;i++){const u=i/SEG;at(u,-HALF,0);pos.set([tmp.x,tmp.y,tmp.z],i*6);at(u,HALF,0);pos.set([tmp.x,tmp.y,tmp.z],i*6+3);uv.set([0,u,1,u],i*4);if(i<SEG)idx.push(i*2,i*2+1,i*2+2,i*2+1,i*2+3,i*2+2);}
   const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
   const road=new T.Mesh(g,new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.75,roughness:.75,metalness:.15,envMapIntensity:.3,side:T.DoubleSide,transparent:true,opacity:.95}));road.frustumCulled=false;scene.add(road);
   // light rails along both edges
   for(const side of [-1,1]){const rp=new Float32Array((SEG+1)*3);for(let i=0;i<=SEG;i++){at(i/SEG,side*(HALF+.4),1.1);rp.set([tmp.x,tmp.y,tmp.z],i*3);}
     const rg=new T.BufferGeometry();rg.setAttribute('position',new T.BufferAttribute(rp,3));const line=new T.Line(rg,new T.LineBasicMaterial({color:0x7de5ff,transparent:true,opacity:.9,toneMapped:false}));line.frustumCulled=false;scene.add(line);}
   // timing gates: arches over the track; the start / finish arch is gold with a chequered band
   const arch=new T.TorusGeometry(HALF+3.5,.3,8,32,Math.PI),N=14,im=new T.InstancedMesh(arch,new T.MeshBasicMaterial({color:0x6f9bff,toneMapped:false}),N),d=new T.Object3D(),look=new T.Vector3();
   for(let i=0;i<N;i++){const u=(i+.5)/N;at(u,0,0);d.position.set(tmp.x,tmp.y,tmp.z);look.set(tmp.x+tmp.tx,tmp.y+tmp.ty,tmp.z+tmp.tz);d.lookAt(look);d.rotateZ(-tmp.bank);d.updateMatrix();im.setMatrixAt(i,d.matrix);}
   im.frustumCulled=false;scene.add(im);
   at(0,0,0);const gate=new T.Mesh(new T.TorusGeometry(HALF+5,.7,10,36,Math.PI),new T.MeshBasicMaterial({color:0xffc249,toneMapped:false}));gate.position.set(tmp.x,tmp.y,tmp.z);look.set(tmp.x+tmp.tx,tmp.y+tmp.ty,tmp.z+tmp.tz);gate.lookAt(look);scene.add(gate);
   const cc=document.createElement('canvas');cc.width=256;cc.height=32;const cx=cc.getContext('2d');for(let i=0;i<16;i++)for(let j=0;j<2;j++){cx.fillStyle=(i+j)%2?'#f4f7fb':'#0a1422';cx.fillRect(i*16,j*16,16,16);}
   const ct=new T.CanvasTexture(cc);ct.colorSpace=T.SRGBColorSpace;const stripe=new T.Mesh(new T.PlaneGeometry(HALF*2,5),new T.MeshBasicMaterial({map:ct,transparent:true,opacity:.9,toneMapped:false,side:T.DoubleSide}));
   at(0,0,.15);stripe.position.set(tmp.x,tmp.y,tmp.z);stripe.rotation.set(-Math.PI/2,0,0);stripe.rotateZ(-Math.atan2(tmp.tz,tmp.tx)+Math.PI/2);scene.add(stripe);}
  // asteroids around (never on) the circuit
  let rockGeo=null,rockMat=null; // 3.13.0: the asteroid shower uses the same rock
  {const g=new T.IcosahedronGeometry(1,2),p=g.attributes.position,v=new T.Vector3(),r=rng(3),bumps=Array.from({length:9},()=>[new T.Vector3(r()-.5,r()-.5,r()-.5).normalize(),.18+r()*.3,(r()<.6?-1:1)*(.08+r()*.2)]);
   for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).normalize();let d=1;for(const [c,w,h] of bumps){const k=Math.max(0,1-v.distanceTo(c)/(w*2.4));d+=h*k*k;}p.setXYZ(i,v.x*d,v.y*d*.82,v.z*d);}
   g.computeVertexNormals();const mat=new T.MeshStandardMaterial({color:0x6b6258,roughness:.96,metalness:.05,normalMap:noiseNormal(256),normalScale:new T.Vector2(1.6,1.6),envMapIntensity:.5});
   const N=150,im=new T.InstancedMesh(g,mat,N),d=new T.Object3D(),col=new T.Color();
   for(let i=0;i<N;i++){const u=r(),side=(r()<.5?-1:1)*(70+r()*r()*300),h=-46+r()*70-(r()<.4?60:0);at(u,side,h);const s=1.5+r()*r()*13;d.position.set(tmp.x,tmp.y,tmp.z);d.scale.set(s,s*(.7+r()*.5),s*(.8+r()*.4));d.rotation.set(r()*6,r()*6,r()*6);d.updateMatrix();im.setMatrixAt(i,d.matrix);col.setHSL(.07+r()*.04,.08+r()*.1,.3+r()*.22);im.setColorAt(i,col);}
   im.frustumCulled=false;scene.add(im);rockGeo=g;rockMat=mat;}

  // ships: one instanced fighter
  const src=createShip('interceptor').children[0],ships=new T.InstancedMesh(src.geometry,src.material,MAX);ships.count=0;ships.frustumCulled=false;scene.add(ships);
  const trail=particlePool(scene,1400,T.AdditiveBlending),sparks=particlePool(scene,500,T.AdditiveBlending);
  const dummy=new T.Object3D(),prj=new T.Vector3(),SC=.023,slot=new Map(),sp_=new Float32Array(MAX),coast=new Float32Array(MAX),pos=new Float32Array(MAX*3),nOf=new Int32Array(MAX).fill(-1),names=new Array(MAX).fill(''),lat=new Float32Array(MAX),motion=new Motion(MAX),raw=new Float32Array(MAX),lastSeen=new Int32Array(MAX),free=[],gone=new T.Matrix4().makeScale(0,0,0);
  let frameNo=0,half=false,shown=0,t=0,raceId='',level=LEVELS.findIndex(l=>l.name===quality);const pinned=level>=0;if(level<0)level=0;const pacer=new Pacer({level,pinned});
  function size(){const L=LEVELS[level];renderer.setSize(L.w,L.h,false);camera.aspect=16/9;camera.updateProjectionMatrix();const sc=L.h/(2*Math.tan(camera.fov*Math.PI/360));trail.m.uniforms.scale.value=sparks.m.uniforms.scale.value=sc;}
  // ---- 3.13.0 hazards you can see (asked for): turrets beside the track that fire on the leaders, wreckage lying on the course,
  // and asteroids tumbling across it. Display only: the host has already decided who is slowed. Each set is one instanced mesh made
  // and compiled at load and drawn only while its hazard is on (count 0 otherwise); nothing is allocated in the frame loop.
  const NT=8,ND=40,NR=14,HAZ={turrets:{at:-99,len:6.5},debris:{at:-99,len:10},rocks:{at:-99,len:8}},aim=new T.Vector3(),hitI=new Int32Array(16).fill(-1);let hitN=0,bolts=0;
  const metal=new T.MeshStandardMaterial({color:0x4b5563,roughness:.5,metalness:.85,envMapIntensity:.9}),hot=new T.MeshStandardMaterial({color:0x1c2027,roughness:.45,metalness:.9,emissive:0xff2a1c,emissiveIntensity:.35});
  const tBase=new T.InstancedMesh(new T.CylinderGeometry(1.5,2.3,2.6,10),metal,NT),tGun=new T.InstancedMesh(new T.BoxGeometry(.6,.6,6.4).translate(0,0,3.2),hot,NT),tPos=new Float32Array(NT*3),tNext=new Float32Array(NT);
  const junk=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x565e69,roughness:.6,metalness:.75,emissive:0xff6a1a,emissiveIntensity:.06,envMapIntensity:.8}),ND),jU=new Float32Array(ND),jL=new Float32Array(ND),jH=new Float32Array(ND),jS=new Float32Array(ND*3),jR=new Float32Array(ND*3);
  const rock=new T.InstancedMesh(rockGeo,rockMat,NR),rU=new Float32Array(NR),rD=new Float32Array(NR),rH=new Float32Array(NR),rS=new Float32Array(NR),rT=new Float32Array(NR);
  for(const m of [tBase,tGun,junk,rock]){m.frustumCulled=false;m.count=0;scene.add(m);}
  // ease a prop in over half a second and out over the last second of its time
  const life=(h)=>{const a=t-h.at;return a<0||a>h.len?0:Math.min(1,a/.5)*Math.min(1,(h.len-a)/1);};
  function hazardStart(kind,list){hitN=0;let front=-1,mean=0;for(const name of list||[]){const i=names.indexOf(name);if(i<0||i>=shown||hitN>=16)continue;hitI[hitN++]=i;const u=trackU(sp_[i],coast[i]);mean+=u;if(front<0||((u-front+1.5)%1)-.5>0)front=u;}
    if(!hitN)return;mean/=hitN;const g=rng((frameNo*2654435761)>>>0||7);
    if(kind==='turrets'){HAZ.turrets.at=t;for(let k=0;k<NT;k++){at(front+.012+k*.0125,(k%2?1:-1)*(HALF+4.5),1.3);tPos[k*3]=tmp.x;tPos[k*3+1]=tmp.y;tPos[k*3+2]=tmp.z;tNext[k]=0;}}
    else if(kind==='debris'){HAZ.debris.at=t;for(let k=0;k<ND;k++){jU[k]=front+.012+g()*.075;jL[k]=(g()*2-1)*(HALF-1.2);jH[k]=.7+g()*2.8;const big=g()<.25;jS[k*3]=(big?3.2:.6)+g()*1.6;jS[k*3+1]=.25+g()*.7;jS[k*3+2]=(big?.5:.6)+g()*1.8;jR[k*3]=g()*6;jR[k*3+1]=g()*6;jR[k*3+2]=(g()-.5)*2.4;}}
    else if(kind==='asteroids'){HAZ.rocks.at=t;for(let k=0;k<NR;k++){rU[k]=front+.008+g()*.06;rD[k]=g()<.5?1:-1;rH[k]=1.2+g()*4;rS[k]=1+g()*1.7;rT[k]=g()*2.2;}}}
  function hazards(dt){let a=life(HAZ.turrets);
    if(a>0){tBase.count=tGun.count=NT;for(let k=0;k<NT;k++){const x=tPos[k*3],y=tPos[k*3+1],z=tPos[k*3+2];dummy.position.set(x,y,z);dummy.rotation.set(0,0,0);dummy.scale.setScalar(a);dummy.updateMatrix();tBase.setMatrixAt(k,dummy.matrix);
        let best=-1,bd=70*70;for(let q=0;q<hitN;q++){const i=hitI[q];if(nOf[i]<0)continue;const dx=pos[i*3]-x,dy=pos[i*3+1]-y,dz=pos[i*3+2]-z,d=dx*dx+dy*dy+dz*dz;if(d<bd){bd=d;best=i;}}
        dummy.position.set(x,y+1.9,z);if(best>=0){aim.set(pos[best*3],pos[best*3+1],pos[best*3+2]);dummy.lookAt(aim);}else dummy.rotation.set(-.5,t*.8+k,0);dummy.updateMatrix();tGun.setMatrixAt(k,dummy.matrix);
        if(best>=0&&a>.9&&t>=tNext[k]){tNext[k]=t+.07+R()*.05;bolts++;const d=Math.sqrt(bd)||1,v=260,dx=(pos[best*3]-x)/d,dy=(pos[best*3+1]-y-1.9)/d,dz=(pos[best*3+2]-z)/d; // a bolt: fast, bright, gone when it arrives
          sparks.spawn(x+dx*6,y+1.9+dy*6,z+dz*6,dx*v,dy*v,dz*v,0,Math.max(.05,(d-6)/v),3.4,2.2,1,1,.35,.25,1,.8,.3);
          if(R()<.5)sparks.spawn(pos[best*3],pos[best*3+1],pos[best*3+2],(R()-.5)*14,R()*9,(R()-.5)*14,0,.35,2,.2,1,1,.7,.3,1,.2,.05);}}
      tBase.instanceMatrix.needsUpdate=tGun.instanceMatrix.needsUpdate=true;}else if(tBase.count){tBase.count=tGun.count=0;}
    a=life(HAZ.debris);
    if(a>0){junk.count=ND;for(let k=0;k<ND;k++){at(jU[k],jL[k],jH[k]+Math.sin(t*1.3+k)*.25);dummy.position.set(tmp.x,tmp.y,tmp.z);dummy.rotation.set(jR[k*3]+t*jR[k*3+2],jR[k*3+1]+t*jR[k*3+2]*.7,t*jR[k*3+2]*.4);dummy.scale.set(jS[k*3]*a,jS[k*3+1]*a,jS[k*3+2]*a);dummy.updateMatrix();junk.setMatrixAt(k,dummy.matrix);}
      junk.instanceMatrix.needsUpdate=true;}else if(junk.count)junk.count=0;
    a=life(HAZ.rocks);
    if(a>0){rock.count=NR;const age=t-HAZ.rocks.at;for(let k=0;k<NR;k++){const f=cl((age-rT[k])/4.2,0,1),l=rD[k]*(-(HALF+46)+f*(HALF+46)*2),sc=f<=0||f>=1?0:rS[k]*a;at(rU[k],l,rH[k]+Math.sin(f*Math.PI)*3);dummy.position.set(tmp.x,tmp.y,tmp.z);dummy.rotation.set(age*1.7+k,age*1.1+k*2,k);dummy.scale.set(sc,sc*.8,sc*.9);dummy.updateMatrix();rock.setMatrixAt(k,dummy.matrix);
        if(sc&&R()<dt*14)trail.spawn(tmp.x,tmp.y,tmp.z,(R()-.5)*3,(R()-.5)*3,(R()-.5)*3,0,.7,2.6,.3,.55,.9,.6,.4,.5,.3,.2);}
      rock.instanceMatrix.needsUpdate=true;}else if(rock.count)rock.count=0;}
  // The director: which shot is on, and since when. Cuts are hard, like television; inside a shot the camera eases.
  const SHOTS=['chase','side','nose','heli','battle','chase','wide','side'],cam={shot:'grid',at:0,len:7,i:0,x:0,y:60,z:260,lx:0,ly:0,lz:150,anchor:0,fresh:true,shake:0,sub:-1},A={...tmp},B={...tmp};
  function cut(shot,len){cam.shot=shot;cam.at=t;cam.len=len;cam.fresh=true;}
  function direct(dt,phase,leadI,midI,since){const leadP=leadI>=0?sp_[leadI]:0;
    if(phase==='lobby'){if(cam.shot!=='grid')cut('grid',1e9);}
    else if(phase==='result'){if(cam.shot!=='winner')cut('winner',1e9);}
    else if(leadP>.955){if(cam.shot!=='finish')cut('finish',1e9);}
    else if(cam.shot==='grid'||cam.shot==='winner'||cam.shot==='finish'){cut('start',6);}
    else if(t-cam.at>cam.len){cam.i=(cam.i+1)%SHOTS.length;cut(SHOTS[cam.i],6.5+((cam.i*7)%4));}
    let px,py,pz,lx,ly,lz,ease=4;const s=cam.shot;
    // 3.8.2: the camera keeps the ship it is on until the next cut, unless another has pulled clearly ahead (or finished),
    // so two ships swapping the lead by a nose no longer swing the picture back and forth.
    if(cam.fresh||cam.sub<0||cam.sub>=shown||nOf[cam.sub]<0||(leadI>=0&&raw[leadI]-raw[cam.sub]>.004))cam.sub=leadI;
    const L=cam.sub>=0?cam.sub:0,Lx=pos[L*3],Ly=pos[L*3+1],Lz=pos[L*3+2],leadU=trackU(sp_[L],coast[L]);at(leadU,0,0,A);
    if(s==='grid'){const a=t*.12+.6;at(-.02,0,0,B);px=B.x+Math.cos(a)*58;py=B.y+17+Math.sin(t*.2)*4;pz=B.z+Math.sin(a)*58;lx=B.x;ly=B.y+2;lz=B.z;ease=2;}
    else if(s==='start'){at(.035,HALF+22,11,B);px=B.x;py=B.y;pz=B.z;lx=Lx;ly=Ly;lz=Lz;ease=6;}
    else if(s==='chase'){px=Lx-A.tx*24+A.sx*2.5;py=Ly+7.5-A.ty*24;pz=Lz-A.tz*24+A.sz*2.5;lx=Lx+A.tx*16;ly=Ly+1;lz=Lz+A.tz*16;ease=5;}
    else if(s==='nose'){px=Lx+A.tx*20+A.sx*4;py=Ly+4+A.ty*20;pz=Lz+A.tz*20+A.sz*4;lx=Lx-A.tx*14;ly=Ly+1;lz=Lz-A.tz*14;ease=5;}
    else if(s==='heli'){px=Lx-A.sx*70+A.tx*10;py=Ly+78;pz=Lz-A.sz*70+A.tz*10;lx=Lx-A.tx*18;ly=Ly;lz=Lz-A.tz*18;ease=2.5;}
    else if(s==='wide'){const a=t*.05+1;px=Math.cos(a)*420;py=250;pz=Math.sin(a)*420;lx=0;ly=0;lz=0;ease=1.5;}
    else if(s==='battle'){const M=midI>=0?midI:L,u=trackU(sp_[M],coast[M]);at(u,0,0,B);px=pos[M*3]-B.tx*26-B.sx*9;py=pos[M*3+1]+7;pz=pos[M*3+2]-B.tz*26-B.sz*9;lx=pos[M*3]+B.tx*10;ly=pos[M*3+1];lz=pos[M*3+2]+B.tz*10;ease=5;}
    else if(s==='finish'){at(.012,-(HALF+9),4.5,B);px=B.x;py=B.y;pz=B.z;at(-.03,0,2,B);lx=B.x;ly=B.y;lz=B.z;if(leadP>=1){lx=Lx;ly=Ly;lz=Lz;}ease=3;}
    else if(s==='winner'){const a=t*.3;px=Lx+Math.cos(a)*19;py=Ly+2.5;pz=Lz+Math.sin(a)*19;lx=Lx;ly=Ly-5.2;lz=Lz;ease=3;} // aimed low so the winner sits above the result card
    else{ // side: a camera standing by the track a little way ahead, panning with the leader as it goes past
      let d=cam.anchor-leadU;d-=Math.round(d);if(cam.fresh||d<-.04||d>.1)cam.anchor=leadU+.05;at(cam.anchor,(Math.floor(cam.anchor*40)%2?1:-1)*(HALF+30),12,B);px=B.x;py=B.y;pz=B.z;lx=Lx;ly=Ly;lz=Lz;ease=9;}
    if(cam.fresh){cam.x=px;cam.y=py;cam.z=pz;cam.lx=lx;cam.ly=ly;cam.lz=lz;cam.fresh=false;}
    const k=Math.min(1,dt*ease),k2=Math.min(1,dt*ease*1.6);cam.x+=(px-cam.x)*k;cam.y+=(py-cam.y)*k;cam.z+=(pz-cam.z)*k;cam.lx+=(lx-cam.lx)*k2;cam.ly+=(ly-cam.ly)*k2;cam.lz+=(lz-cam.lz)*k2;
    cam.shake*=Math.pow(.04,dt);const sh=cam.shake;camera.position.set(cam.x+(R()-.5)*sh,cam.y+(R()-.5)*sh,cam.z+(R()-.5)*sh);camera.lookAt(cam.lx,cam.ly,cam.lz);camera.updateMatrixWorld();}
  const toScreen=(x,y,z,out)=>{prj.set(x,y,z).project(camera);if(prj.z>1||prj.z<-1)return null;out.x=(prj.x*.5+.5)*1920;out.y=(-prj.y*.5+.5)*1080;return out;};
  size();camera.position.set(0,60,260);camera.lookAt(0,0,150);
  {ships.count=1;dummy.position.set(0,2,150);dummy.scale.setScalar(SC);dummy.updateMatrix();ships.setMatrixAt(0,dummy.matrix);for(const m of [tBase,tGun,junk,rock]){m.setMatrixAt(0,dummy.matrix);m.count=1;}trail.spawn(0,2,150,0,0,0,0,.1,1,1,1,1,1,1,1,1,1);renderer.compile(scene,camera);renderer.render(scene,camera);ships.count=0;for(const m of [tBase,tGun,junk,rock])m.count=0;trail.clear();renderer.clear();}

  return {
    get level(){return LEVELS[level].name;},get shot(){return cam.shot;},
    // 3.9.6: true once the picture is at its lowest resolution and frames are still late: the page then draws every other frame, which is steadier than uneven ones
    get half(){return half;},
    get props(){return {turrets:tBase.count,debris:junk.count,rocks:rock.count,bolts};},
    info(){const r=renderer.info.render;return {ships:slot.size,calls:r.calls,triangles:r.triangles,level:LEVELS[level].name,half};},
    reset(){for(const k in HAZ)HAZ[k].at=-99;tBase.count=tGun.count=junk.count=rock.count=0;slot.clear();free.length=0;lastSeen.fill(0);nOf.fill(-1);names.fill('');sp_.fill(0);coast.fill(0);motion.clear();raw.fill(0);cam.sub=-1;shown=0;trail.clear();sparks.clear();flash.intensity=0;raceId='';cam.shot='';cam.i=0;},
    // Where racer n is on screen (for the name tags), or null when it is off screen.
    screenOf(n,out){const i=slot.get(n);if(i===undefined||i>=shown)return null;return toScreen(pos[i*3],pos[i*3+1]+3.2,pos[i*3+2],out);},
    // Something happened to these racers (by name): a hazard, an ion pulse, a tractor beam, mines, a boost.
    // hazard = which random hazard (turrets, debris, asteroids, flare, stall, tailwind); targets = everyone it hit.
    event(kind,list,hazard='',targets=null){const red=kind==='pulse'||kind==='beam'||kind==='mines',gold=kind==='hazard';if(red||gold)cam.shake=Math.max(cam.shake,red?.9:hazard==='turrets'?.7:1.3);
      if(gold&&(hazard==='turrets'||hazard==='debris'||hazard==='asteroids')){hazardStart(hazard,targets||list);if(hazard==='turrets')return;} // the turrets' own bolts and hits are the picture; no burst on top
      for(const name of list||[]){const i=names.indexOf(name);if(i<0||i>=shown)continue;const x=pos[i*3],y=pos[i*3+1],z=pos[i*3+2];flash.position.set(x,y+6,z);flash.color.set(red?0xff4050:gold?0xffb060:0x9fe6ff);flash.intensity=red||gold?1400:600;
        for(let k=0;k<(kind==='boost'?26:44);k++){const a=R()*6.283,e=(R()-.5)*2,v=5+R()*20;sparks.spawn(x,y,z,Math.cos(a)*v,e*v*.6,Math.sin(a)*v,0,.5+R()*.7,2.2,.3,1,red?1:gold?1:.6,red?.3:gold?.75:.9,red?.3:gold?.35:1,1,.3,.1);}}},
    // One frame. r is the race as the host sends it (pack: [{n,name,p,f}]); since = milliseconds into the result phase.
    frame(r,dt,frameMs,since,hostNow=Date.now()){
      const t0=performance.now(),nowS=hostNow/1000,atS=(Number(r.at)||hostNow)/1000;t+=dt;if(r.id!==raceId){this.reset();raceId=r.id;}
      const phase=r.phase,pack=r.pack||[];let leadI=-1,leadP=-1,midI=-1,seen=0;frameNo++;
      for(let q=0;q<pack.length&&seen<MAX;q++){const m=pack[q];let i=slot.get(m.n);if(i===undefined){i=free.length?free.pop():shown<MAX?shown++:-1;if(i<0)continue;slot.set(m.n,i);nOf[i]=m.n;names[i]=m.name;sp_[i]=phase==='lobby'?0:m.p;coast[i]=0;lat[i]=laneOf(m.n);motion.has[i]=0;}seen++;lastSeen[i]=frameNo;
        const boost=m.f&1,slow=m.f&2,stall=m.f&4,lift=m.f&8,done=m.f&16;
        if(phase==='lobby'){sp_[i]=0;motion.has[i]=0;}else sp_[i]=motion.step(i,m.p,atS,nowS,dt,!!stall); // 3.8.2: glide at a measured speed (race-motion.js)
        if(done&&sp_[i]>.9995){sp_[i]=1;coast[i]=Math.min(.05+(i%7)*.004,coast[i]+dt*.012*Math.max(.2,1-coast[i]*14));} // finishers roll on a little way past the line and hold there
        let u,l=lat[i]+Math.sin(t*.7+m.n*1.3)*1.1,h=1.7+Math.sin(t*2.1+m.n)*.18;
        if(phase==='lobby'){const row=Math.floor(i/4),col=i%4;u=-.006-row*.0062;l=(col-1.5)*5.2+(row%2?1.3:-1.3);h=1.5;}else u=trackU(sp_[i],coast[i]);
        if(stall)l+=Math.sin(t*9+m.n)*.5;
        at(u,l,h);const x=tmp.x,y=tmp.y,z=tmp.z;pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=z;
        dummy.position.set(x,y,z);dummy.rotation.set(0,0,0);dummy.rotateY(Math.atan2(-tmp.tz,tmp.tx));dummy.rotateZ(Math.asin(cl(tmp.ty,-1,1)));dummy.rotateX(tmp.bank*1.5+Math.sin(t*.7+m.n*1.3)*.08+(stall?Math.sin(t*14+m.n)*.25:0));dummy.scale.setScalar(SC);dummy.updateMatrix();ships.setMatrixAt(i,dummy.matrix);
        if(phase!=='lobby'){const rate=boost?90:stall?6:slow?16:lift?60:38;if(R()<dt*rate){const bx=-tmp.tx,by=-tmp.ty,bz=-tmp.tz,v=boost?26:10;
            trail.spawn(x+bx*3.6,y,z+bz*3.6,bx*v+(R()-.5)*2,by*v+(R()-.5),bz*v+(R()-.5)*2,0,boost?.8:.45+R()*.2,boost?3.4:2,.2,.95,boost?1:slow?1:lift?.5:.45,boost?1:slow?.35:lift?1:.85,boost?1:slow?.3:lift?.6:1,boost?.3:slow?.5:.1,boost?.6:.1,boost?1:slow?.05:1);}
          if((slow||stall)&&R()<dt*10)sparks.spawn(x,y,z,(R()-.5)*8,(R()-.2)*6,(R()-.5)*8,0,.4,1.4,.2,.9,1,.4,.3,1,.1,.05);}
        const rank=m.p+(done?1:0)-q*1e-6;raw[i]=rank;if(rank>leadP){leadP=rank;leadI=i;}if(q===Math.min(pack.length-1,4))midI=i;}
      // 3.9.6: a racer the host no longer sends gives its place up at once (its ship used to stay frozen on the track)
      if(slot.size>seen)for(const [n,i] of slot)if(lastSeen[i]!==frameNo){slot.delete(n);nOf[i]=-1;names[i]='';raw[i]=-1;ships.setMatrixAt(i,gone);free.push(i);}
      ships.count=shown;if(shown)ships.instanceMatrix.needsUpdate=true;
      direct(dt,phase,leadI,midI,since);hazards(dt);
      flash.intensity*=Math.pow(.02,dt);trail.step(dt);sparks.step(dt);renderer.render(scene,camera);
      const lv=pacer.push(frameMs,performance.now()-t0);if(lv!==level){level=lv;size();}else if(!pinned&&!half&&level===LEVELS.length-1&&pacer.bad>=3)half=true;
    },
    clear(){renderer.clear();},
  };
}
