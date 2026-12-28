// SCTC recorder (3.18.1). SCTC (sctc.app) has no events feed, so to learn what its chat bot says Voyager keeps that bot's
// own chat lines, and nothing else, in sctc-lines.jsonl in the data folder. Nothing is shown on stream and nothing is sent
// anywhere. Each entry: the time, the bot's line and the command word (not the viewer) of the chat line just before it.
// The file stops growing at 5 MB. This is groundwork for on-screen SCTC notifications; delete the file at any time.
import {appendFile,mkdir,stat} from 'node:fs/promises';
import {join} from 'node:path';
export const SCTC_BOT='sctc_atc',SCTC_LOG_LIMIT=5*1024*1024;
export class SctcLog{
  constructor({dataDir,now=()=>Date.now(),bot=SCTC_BOT}={}){this.dataDir=dataDir;this.file=dataDir?join(dataDir,'sctc-lines.jsonl'):'';this.now=now;this.bot=bot;this.lastWord='';this.count=0;this.size=-1;this.full=false;this.writing=Promise.resolve();}
  who(chat){return String(chat?.login||chat?.userName||chat?.name||chat?.displayName||'').trim().toLowerCase();}
  // Returns true when the line was the bot's and was queued for writing.
  chat(chat){const text=String(chat?.text??chat?.message??'').replace(/\s+/g,' ').trim();if(!text)return false;
    if(this.who(chat)!==this.bot){const w=text.split(' ')[0].toLowerCase();this.lastWord=w.startsWith('!')?w.slice(0,24):'';return false;}
    if(!this.file||this.full)return false;const line=JSON.stringify({at:this.now(),text:text.slice(0,500),after:this.lastWord})+'\n';this.count++;
    this.writing=this.writing.then(async()=>{if(this.size<0){try{this.size=(await stat(this.file)).size;}catch{this.size=0;}}
      if(this.size+line.length>SCTC_LOG_LIMIT){this.full=true;return;}await mkdir(this.dataDir,{recursive:true});await appendFile(this.file,line);this.size+=Buffer.byteLength(line);}).catch(()=>{});
    return true;}
}
