/* Voyager Bounty Hunt: the 3D sector (3.2.0). Used by Voyager_Bounty_Overlay.html.
   Voyager's own fighters (the Versus ship models and their hull surface maps) fly the search ring through an asteroid
   belt in front of a gas giant; the ring, its radar sweep and the scanner pulses are one shader on a disc; the target
   is revealed, bracketed and captured or streaks away at the end.

   Built not to stutter in an OBS browser source, the same way as Battleship: everything is created and compiled at
   load, the frame loop allocates nothing, every hunter is one instance of a single mesh (40 ships cost five draw
   calls), nothing is rendered while no hunt is on screen, and the picture resolution steps down by itself if frames
   run late (?quality=high|medium|low pins it). No third-party art: the textures are Voyager's own or generated here. */
import * as T from '/vendor/three.module.min.js';
import {RoomEnvironment} from '/vendor/RoomEnvironment.mjs';
import {createShip,shipMeshesReady,materialsReady} from '/ship-models.mjs?v=3.21.10';
import {Pacer,LEVELS,particlePool,noiseNormal} from './battleship-3d.js?v=3.21.10';
import {CineCam,orbitFrom} from './game-pacer.js?v=3.21.10';

const MAXH=40,MAXW=20,cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
// Where things are, from the hunt's own numbers (angle picks the target's hiding place; fix closes the ring onto it).
export function sectorGeo(angle,fix,out={tx:0,tz:0,x:0,z:0,r:0}){const e=1-Math.pow(1-cl(fix),1.6);out.tx=Math.cos(angle)*30;out.tz=Math.sin(angle)*15;
  out.x=out.tx-Math.cos(angle+.9)*43*(1-e);out.z=out.tz-Math.sin(angle+.9)*22*(1-e);out.r=56-(56-7)*e;return out;}
function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}

export async function createSector(canvas,{solo=false,quality=''}={}){
  await shipMeshesReady();try{await materialsReady();}catch{} // without the hull maps the ships are plain painted metal
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;renderer.setClearColor(0x000000,0);renderer.setPixelRatio(1);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,16/9,1,4000),loader=new T.TextureLoader(),R=Math.random;
  {const pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(new RoomEnvironment(),0.04).texture;scene.environmentIntensity=.35;pm.dispose();}
  const SUN=new T.Vector3(-.62,.5,.6).normalize(),sun=new T.DirectionalLight(0xfff0dc,4.2);sun.position.copy(SUN).multiplyScalar(400);scene.add(sun,new T.HemisphereLight(0x6f8fc8,0x0a0d16,.55));
  const glow=new T.PointLight(0xff5a4a,0,0,1.5);scene.add(glow);

  // backdrop: Voyager's star field and gas giant (left out with ?backdrop=0)
  const far=new T.Group();far.visible=!solo;scene.add(far);
  if(!solo){const bg=loader.load('/materials/space-2048.webp');bg.colorSpace=T.SRGBColorSpace;scene.background=bg;scene.backgroundIntensity=.85;
    const pm=loader.load('/materials/planet-2048.webp');pm.colorSpace=T.SRGBColorSpace;pm.anisotropy=4;
    const planet=new T.Mesh(new T.SphereGeometry(230,64,32),new T.MeshStandardMaterial({map:pm,roughness:1,metalness:0,envMapIntensity:0}));planet.position.set(-330,-120,-520);planet.rotation.set(.25,1.2,.18);far.add(planet);
    const rim=new T.Mesh(new T.SphereGeometry(236,48,24),new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.BackSide,uniforms:{sunDir:{value:SUN}},
      vertexShader:'varying vec3 n;varying vec3 v;void main(){n=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);v=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader:'uniform vec3 sunDir;varying vec3 n;varying vec3 v;void main(){float f=pow(1.-abs(dot(normalize(n),normalize(v))),2.2);float l=.25+.75*max(dot(-normalize(n),sunDir),0.);gl_FragColor=vec4(vec3(.45,.68,1.)*f*l*.9,1.);}'}));
    rim.position.copy(planet.position);far.add(rim);far.userData.planet=planet;}
  // a few hundred near stars that drift against the backdrop as the camera moves
  {const n=700,p=new Float32Array(n*3),r=rng(11);for(let i=0;i<n;i++){const a=r()*6.283,e=(r()-.35)*1.6,d=700+r()*900;p[i*3]=Math.cos(a)*Math.cos(e)*d;p[i*3+1]=Math.sin(e)*d-80;p[i*3+2]=-Math.abs(Math.sin(a)*Math.cos(e)*d)-150;}
   const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));const st=new T.Points(g,new T.PointsMaterial({color:0xdbe9ff,size:2.2,sizeAttenuation:false,transparent:true,opacity:.85,depthWrite:false}));st.frustumCulled=false;far.add(st);}

  // asteroid belt: one rock shape, 110 instances
  const rocks=new T.Group();scene.add(rocks);
  {const g=new T.IcosahedronGeometry(1,3),p=g.attributes.position,v=new T.Vector3(),r=rng(3),bumps=Array.from({length:9},()=>[new T.Vector3(r()-.5,r()-.5,r()-.5).normalize(),.18+r()*.3,(r()<.6?-1:1)*(.08+r()*.2)]);
   for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).normalize();let d=1;for(const [c,w,h] of bumps){const k=Math.max(0,1-v.distanceTo(c)/(w*2.4));d+=h*k*k;}d+=Math.sin(v.x*9+v.y*5)*.025+Math.sin(v.z*13+v.x*7)*.02;p.setXYZ(i,v.x*d,v.y*d*.82,v.z*d);}
   g.computeVertexNormals();const nm=noiseNormal(256);const mat=new T.MeshStandardMaterial({color:0x6b6258,roughness:.96,metalness:.05,normalMap:nm,normalScale:new T.Vector2(1.6,1.6),envMapIntensity:.5});
   const N=110,im=new T.InstancedMesh(g,mat,N),d=new T.Object3D(),col=new T.Color();
   for(let i=0;i<N;i++){const a=r()*6.283,rad=30+r()*150,near=i<70;d.position.set(Math.cos(a)*rad+(near?0:-40),near?-9-r()*16:-20-r()*40+(r()<.3?45:0),Math.sin(a)*rad*.7-(near?0:90));const s=near?.9+r()*r()*5:2+r()*9;d.scale.set(s,s*(.7+r()*.5),s*(.8+r()*.4));d.rotation.set(r()*6,r()*6,r()*6);d.updateMatrix();im.setMatrixAt(i,d.matrix);
     col.setHSL(.07+r()*.04,.08+r()*.1,.32+r()*.22);im.setColorAt(i,col);}
   im.instanceMatrix.needsUpdate=true;im.frustumCulled=false;rocks.add(im);}

  // the search ring: fill, dashed edge, range rings, radar sweep and up to four scanner pulses in one shader
  const pulseU=[0,1,2,3].map(()=>new T.Vector3(0,0,-1)),DU={time:{value:0},r:{value:56},fade:{value:0},pulses:{value:pulseU},lock:{value:0}};
  const disc=new T.Mesh(new T.PlaneGeometry(420,420).rotateX(-Math.PI/2),new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,uniforms:DU,
    vertexShader:'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float time;uniform float r;uniform float fade;uniform float lock;uniform vec3 pulses[4];varying vec2 p;
     void main(){float d=length(p),w=fwidth(d)*1.5,a=atan(p.y,p.x);vec3 c=vec3(0.);
      float inside=1.-smoothstep(r-w,r+w,d);
      c+=vec3(.95,.80,.45)*inside*(.012+.07*pow(d/r,4.));
      float dash=step(.5,fract(a*r/5.2-time*.35));c+=mix(vec3(.95,.80,.45),vec3(1.,.3,.35),lock)*(1.-smoothstep(0.,w*1.6,abs(d-r)))*dash*1.5;
      float rings=1.-smoothstep(0.,w,abs(fract(d/14.)-.5)*14.);c+=vec3(.25,.75,1.)*rings*inside*.10;
      float sw=mod(a-time*1.45,6.2831853);c+=vec3(.30,.80,1.)*inside*(pow(1.-sw/6.2831853,10.)*.10+(1.-smoothstep(0.,.010,sw))*.45);
      for(int i=0;i<4;i++){if(pulses[i].z>=0.){float k=pulses[i].z,pr=k*120.,pd=length(p-pulses[i].xy);c+=vec3(1.,.6,.28)*(1.-smoothstep(0.,1.2+3.*(1.-k),abs(pd-pr)))*(1.-k)*1.6;}}
      gl_FragColor=vec4(c*fade,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
     }`}));
  disc.frustumCulled=false;disc.renderOrder=2;scene.add(disc);

  // ships: one instanced fighter for the hunters, one for the wingmen, and the target itself
  const mk=(key,count)=>{const src=createShip(key).children[0],im=new T.InstancedMesh(src.geometry,src.material,count);im.count=0;im.frustumCulled=false;scene.add(im);return im;};
  const hunters=mk('interceptor',MAXH),wing=mk('phantom',MAXW),target=createShip('sentinel');target.scale.setScalar(.085);target.visible=false;scene.add(target);
  const trail=particlePool(scene,620,T.AdditiveBlending),sparks=particlePool(scene,260,T.AdditiveBlending);
  const dummy=new T.Object3D(),G={tx:0,tz:0,x:0,z:0,r:56},prj=new T.Vector3(),HS=.022,WS=.017;
  const pos=new Float32Array(MAXH*3),born=new Float32Array(MAXH).fill(-1),names=new Array(MAXH).fill('');let shown=0;
  let t=0,level=LEVELS.findIndex(l=>l.name===quality);const pinned=level>=0;if(level<0)level=0;const pacer=new Pacer({level,pinned});
  let lastOutcome='',escT=0;
  function size(){const L=LEVELS[level];renderer.setSize(L.w,L.h,false);camera.aspect=16/9;camera.updateProjectionMatrix();const sc=L.h/(2*Math.tan(camera.fov*Math.PI/360));trail.m.uniforms.scale.value=sparks.m.uniforms.scale.value=sc;}
  // 3.2.0 cinematic camera: a slow wide orbit while the hunt is called, then it follows the search ring and closes in as the
  // fix tightens, pushes right in on the capture and circles it, or whips after a target that gets away.
  const cam=new CineCam(orbitFrom([Math.sin(.06)*150+6,86,Math.cos(.06)*150],[6,-4,2]),{az:.085,el:.022,dist:.04,look:1.2,minEl:.14,shake:1.2});let camMode='';
  const AIM=[0,0,0],SH={lobby:{spin:.04,el:-.18,dist:1.25,ease:.5},hunt:{look:AIM,pull:.55,dist:1,el:0,ease:1.1},captured:{look:AIM,pull:.85,dist:.5,el:-.22,spin:.07,ease:1.5},escaped:{look:AIM,pull:.5,az:.28,dist:1.1,el:-.12,ease:1.3}};
  function placeCamera(dt=0,mode='',h=null){
    if(mode!==camMode){if(mode==='lobby')cam.jump({az:.7,el:-.3,dist:1.5});if(mode==='captured')cam.kick(1);if(mode==='escaped')cam.kick(.5);camMode=mode;}
    if(mode==='lobby')cam.shot('lobby',SH.lobby,.5,0);
    else if(mode==='hunt'){const f=Math.max(0,Math.min(1,Number(h?.fix)||0));AIM[0]=G.x;AIM[1]=0;AIM[2]=G.z;SH.hunt.dist=1.04-.2*f;SH.hunt.el=-.05*f;cam.shot('hunt',SH.hunt,.5,0);}
    else if(mode==='captured'){AIM[0]=G.tx;AIM[1]=0;AIM[2]=G.tz;cam.shot('captured',SH.captured,.5,3);}
    else if(mode==='escaped'){AIM[0]=G.tx+60;AIM[1]=6;AIM[2]=G.tz-26;cam.shot('escaped',SH.escaped,.5,3);}
    cam.update(dt);camera.position.set(cam.x,cam.y,cam.z);camera.lookAt(cam.tx,cam.ty,cam.tz);camera.updateMatrixWorld();}
  const toScreen=(x,y,z,out)=>{prj.set(x,y,z).project(camera);out.x=(prj.x*.5+.5)*1920;out.y=(-prj.y*.5+.5)*1080;return out;};
  size();placeCamera();
  // warm-up: draw one of everything once so no shader is compiled during a hunt
  {hunters.count=1;wing.count=1;target.visible=true;dummy.position.set(0,0,0);dummy.scale.setScalar(HS);dummy.updateMatrix();hunters.setMatrixAt(0,dummy.matrix);wing.setMatrixAt(0,dummy.matrix);DU.fade.value=1;renderer.compile(scene,camera);renderer.render(scene,camera);hunters.count=0;wing.count=0;target.visible=false;DU.fade.value=0;renderer.clear();}

  return {
    get level(){return LEVELS[level].name;},
    reset(){born.fill(-1);names.fill('');shown=0;trail.clear();sparks.clear();for(const p of pulseU)p.z=-1;target.visible=false;glow.intensity=0;DU.fade.value=0;lastOutcome='';escT=0;},
    // A scanner pulse sweeps out from a hunter's ship (or from the ring's centre if that hunter is not on screen).
    pulse(name){cam.kick(.18);const i=names.indexOf(name),slot=pulseU.find(p=>p.z<0)||pulseU[0];if(i>=0&&i<shown)slot.set(pos[i*3]-G.x,pos[i*3+2]-G.z,0);else slot.set(0,0,0);},
    hunterScreen(name,out){const i=names.indexOf(name);if(i<0||i>=shown)return null;return toScreen(pos[i*3],pos[i*3+1]+2.5,pos[i*3+2],out);},
    indexScreen(i,out){return i<shown?toScreen(pos[i*3],pos[i*3+1]+2.5,pos[i*3+2],out):null;},
    centreScreen(out){return toScreen(G.x,0,G.z,out);},targetScreen(out){return toScreen(target.position.x,target.position.y,target.position.z,out);},
    count(){return shown;},nameAt(i){return names[i];},
    // One frame. h is the hunt as the host sends it; since = milliseconds into the result phase.
    frame(h,dt,frameMs,since){
      const t0=performance.now();t+=dt;
      const lobby=!h||h.phase==='lobby',res=!!h&&h.phase==='result',out=res?(h.result?.outcome||''):'';
      if(far.userData.planet)far.userData.planet.rotation.y+=dt*.004;rocks.rotation.y+=dt*.0025;
      sectorGeo(h?h.angle:0,lobby?0:h.fix,G);placeCamera(dt,lobby?'lobby':out==='captured'?'captured':out==='escaped'?'escaped':'hunt',h);disc.position.set(G.x,0,G.z);DU.time.value=t;DU.r.value=G.r;DU.lock.value=out==='captured'?1:0;
      const want=lobby?0:res?Math.max(0,1-since/(out==='captured'?2600:700)):1;DU.fade.value+=(want-DU.fade.value)*Math.min(1,dt*5);
      for(const p of pulseU)if(p.z>=0){p.z+=dt/1.6;if(p.z>=1)p.z=-1;}
      // hunters ride the ring, nose along their track, banked into the turn
      const ships=lobby?[]:(h.ships||[]);shown=Math.min(MAXH,ships.length);
      for(let i=0;i<shown;i++){const s=ships[i];if(names[i]!==s.name){names[i]=s.name;born[i]=t;}const k=cl((t-born[i])/1.1),e=1-(1-k)*(1-k),w=.22+(s.n%5)*.05,a=s.n*2.39996+t*w,rr=G.r+(1-e)*90,
          x=G.x+Math.cos(a)*rr,z=G.z+Math.sin(a)*rr,y=Math.sin(t*1.3+s.n)*.9+(1-e)*16;pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=z;
        dummy.position.set(x,y,z);dummy.rotation.set(0,0,0);dummy.rotateY(-(a+Math.PI/2));dummy.rotateX(-.5-Math.min(.5,6/G.r));dummy.scale.setScalar(HS);dummy.updateMatrix();hunters.setMatrixAt(i,dummy.matrix);
        if(R()<dt*26){const bx=-Math.sin(a),bz=Math.cos(a);trail.spawn(x-bx*3.4,y,z-bz*3.4,-bx*4+(R()-.5),(R()-.5)*.6,-bz*4+(R()-.5),0,.35+R()*.25,1.5,.2,.9,.45,.85,1,.1,.3,1);}}
      hunters.count=shown;if(shown)hunters.instanceMatrix.needsUpdate=true;
      const wn=lobby?0:Math.min(MAXW,h.wingmen||0);
      for(let i=0;i<wn;i++){const a=-(i*1.9+t*(.55+(i%4)*.06)),rr=G.r+9+(i%3)*2.6,x=G.x+Math.cos(a)*rr,z=G.z+Math.sin(a)*rr,y=2+Math.sin(t*1.7+i)*.8;
        dummy.position.set(x,y,z);dummy.rotation.set(0,0,0);dummy.rotateY(-(a-Math.PI/2));dummy.rotateX(.55);dummy.scale.setScalar(WS);dummy.updateMatrix();wing.setMatrixAt(i,dummy.matrix);
        if(R()<dt*22){const bx=Math.sin(a),bz=-Math.cos(a);trail.spawn(x-bx*2.6,y,z-bz*2.6,-bx*4,(R()-.5)*.5,-bz*4,0,.3+R()*.2,1.3,.2,.9,.3,1,.6,.1,.6,.3);}}
      wing.count=wn;if(wn)wing.instanceMatrix.needsUpdate=true;
      // the target: unseen until the hunt ends
      if(out!==lastOutcome){lastOutcome=out;escT=0;if(out==='captured'){glow.position.set(G.tx,6,G.tz);glow.intensity=900;for(let i=0;i<110;i++){const a=R()*6.283,e=(R()-.5)*2,v=6+R()*22;sparks.spawn(G.tx,0,G.tz,Math.cos(a)*v,e*v*.5,Math.sin(a)*v,0,.6+R()*.9,2.4,.3,1,i%3?.95:.45,i%3?.8:.85,i%3?.45:1,1,.4,.1);}}}
      if(out==='captured'){const k=cl(since/900),e=1-(1-k)*(1-k);target.visible=true;target.position.set(G.tx,Math.sin(t*.8)*.6,G.tz);target.rotation.set(0,-.6+t*.12,.12);target.scale.setScalar(.085*(.3+.7*e));glow.intensity=Math.max(60,glow.intensity*Math.pow(.25,dt));}
      else if(out==='escaped'){escT+=dt;const k=escT,d=k*k*190;target.visible=k<1.6;target.position.set(G.tx+d,k*k*26,G.tz-d*.45);target.rotation.set(0,.42,.2);target.scale.setScalar(.085);
        if(target.visible)for(let i=0;i<3;i++)trail.spawn(target.position.x-6-R()*d*.25,target.position.y,target.position.z+R()*d*.1,-20,0,6,0,.5+R()*.4,4,.4,1,1,.45,.4,1,.1,.1);glow.intensity=0;}
      else{target.visible=false;glow.intensity=0;}
      trail.step(dt);sparks.step(dt);renderer.render(scene,camera);
      const lv=pacer.push(frameMs,performance.now()-t0);if(lv!==level){level=lv;size();}
    },
  };
}
