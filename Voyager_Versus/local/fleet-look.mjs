// Support alerts: how the slim alert line looks and behaves (3.17.0). Saved on this PC in fleet-look.json and read by the
// OBS overlay (Voyager_Fleet_Overlay.html) every few seconds, so the Support alerts page can change it without touching the
// OBS source address. Options written on the address (?pos=, ?size= ...) still win over what is saved here.
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';

export const LOOK_DEFAULTS=Object.freeze({style:'glass',pos:'top',align:'center',size:1,hold:8,sound:true,tick:true,exit:'retract',fold:true,messages:true,points:true,subathon:true,fireworks:true,
  big:Object.freeze({gift:10,bits:1000,raid:1}),huge:Object.freeze({gift:50,bits:10000,raid:100})});
const pick=(v,list,d)=>list.includes(v)?v:d;
const num=(v,min,max,d)=>{const n=Number(v);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):d;};
const whole=(v,min,max,d)=>Math.round(num(v,min,max,d));
export function normalizeLook(raw={},base=LOOK_DEFAULTS){
  const r=raw&&typeof raw==='object'?raw:{},b=base||LOOK_DEFAULTS,flag=k=>typeof r[k]==='boolean'?r[k]:b[k]!==false;
  const tier=(k)=>{const x=r[k]&&typeof r[k]==='object'?r[k]:{},y=b[k]||LOOK_DEFAULTS[k];return {gift:whole(x.gift,1,100000,y.gift),bits:whole(x.bits,1,100000000,y.bits),raid:whole(x.raid,1,1000000,y.raid)};};
  const out={style:pick(r.style,['glass','classic'],b.style||'glass'),pos:pick(r.pos,['top','middle','bottom'],b.pos),align:pick(r.align,['left','center','right'],b.align),size:Math.round(num(r.size,.6,2,b.size)*10)/10,hold:whole(r.hold,4,20,b.hold),
    sound:flag('sound'),tick:flag('tick'),exit:pick(r.exit,['retract','fade'],b.exit),fold:flag('fold'),messages:flag('messages'),points:flag('points'),subathon:flag('subathon'),fireworks:flag('fireworks'),big:tier('big'),huge:tier('huge')};
  for(const k of ['gift','bits','raid'])if(out.huge[k]<out.big[k])out.huge[k]=out.big[k]; // the largest line never starts below the large one
  return out;
}
export class FleetLook{
  constructor({dataDir}={}){this.dataDir=dataDir;this.file=dataDir?join(dataDir,'fleet-look.json'):'';this.look=normalizeLook();this.revision=0;this.saving=Promise.resolve();}
  async load(){if(!this.file)return this;try{const raw=JSON.parse(await readFile(this.file,'utf8'));this.look=normalizeLook(raw.look||{});this.revision=Number(raw.revision)||0;}catch{}return this;}
  save(input){this.look=normalizeLook(input||{},this.look);this.revision++;const data=JSON.stringify({schema:1,revision:this.revision,look:this.look});
    if(this.file)this.saving=this.saving.then(async()=>{await mkdir(this.dataDir,{recursive:true});const tmp=this.file+'.tmp';await writeFile(tmp,data);await rename(tmp,this.file);}).catch(()=>{});
    return this.view();}
  reset(){this.look=normalizeLook();return this.save({});}
  view(){return {revision:this.revision,look:this.look,defaults:LOOK_DEFAULTS};}
}
