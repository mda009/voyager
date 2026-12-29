import {cooldownView,gamesView} from './cooldown-state.mjs?v=3.21.10';
const BUILD='3.21.10';

const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const local=['127.0.0.1','localhost','[::1]'].includes(location.hostname);
const preview=params.get('preview')==='1';
let packet=null,receivedAt=0,connected=false,source=null;

function render(){
  const view=cooldownView(packet,{elapsedMs:performance.now()-receivedAt,connected});
  $('cooldown').dataset.mode=view.mode;
  $('timer-label').textContent=view.label;
  $('timer-value').textContent=view.value;
  $('timer-hint').textContent=view.hint;
  $('timer-progress').style.transform=`scaleX(${view.progress})`;
  // 2.47.0: the bottom line takes turns (4 seconds each): the Versus hint, then each game that is ready to be called.
  const games=gamesView(packet,{elapsedMs:performance.now()-receivedAt,connected}),slots=[null,...games.ready],slot=slots[Math.floor(performance.now()/4000)%slots.length]||null;
  const badge=$('games-badge');badge.hidden=!games.ready.length&&!games.next&&!games.queue.length;badge.textContent=games.queue.length?'UP NEXT: '+games.queue[0].toUpperCase()+(games.queue.length>1?' +'+(games.queue.length-1):''):games.ready.length?games.ready.length+(games.ready.length===1?' GAME READY':' GAMES READY'):games.next?games.next.label.toUpperCase()+' IN '+games.next.value:'';
  badge.classList.toggle('on',games.ready.length>0);$('cooldown').classList.toggle('game',!!slot);
  if(slot){const hint=$('timer-hint');hint.textContent='';const b=document.createElement('b');b.textContent=slot.label.toUpperCase()+' READY';hint.append(b);if(slot.command){const c=document.createElement('code');c.textContent=slot.command;hint.append(' · type ',c);}}
}

if(preview){
  // Explicit visual preview only: never creates an Arena or calls a control API.
  $('preview-label').hidden=false;
  const start=performance.now();
  const showPreview=()=>{
    const remaining=Math.max(0,12-Math.floor((performance.now()-start)/1000));
    packet={serverTime:0,connection:{connected:true},calls:{open:true,busy:'',games:[{label:'Battleship',command:'!battleship',readyAt:0},{label:'Bridge Quiz',command:'!quiz',readyAt:0},{label:'Bounty Hunt',command:'!bountyhunt',readyAt:9e5}]},game:{cooldownRemaining:remaining,cooldownUntil:remaining*1000,phase:'lobby',open:true,paused:false,players:[],queue:[],matches:[]}};
    connected=true;receivedAt=performance.now();render();
  };
  showPreview();setInterval(showPreview,250);
}else if(local){
  source=new EventSource('/api/events');
  source.onmessage=event=>{
    try{
      const value=JSON.parse(event.data);
      if(!value.game||!Number.isFinite(value.game.cooldownRemaining)||!Number.isFinite(value.game.cooldownUntil))throw new Error('Invalid state');
      packet=value;receivedAt=performance.now();connected=true;
      // a newer Voyager is running than the page OBS has kept: load the new page (at most once a minute)
      if(value.version&&value.version!==BUILD){let last=0;try{last=Number(sessionStorage.getItem('voyager-timer-reload'))||0;}catch{}if(Date.now()-last>60000){try{sessionStorage.setItem('voyager-timer-reload',String(Date.now()));}catch{}location.reload();return;}}
    }catch{connected=false;}
    render();
  };
  source.onerror=()=>{connected=false;render();};
  setInterval(render,250);
  document.addEventListener('visibilitychange',render);
  render();
}else{
  render();
  $('timer-hint').textContent='Start Voyager on your OBS PC to show the live timer';
}
