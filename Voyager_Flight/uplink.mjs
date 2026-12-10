// Voyager Flight: the recorder's one connection to the website (a WebSocket to /api/flight/source).
// It says hello with the key, then sends the session's state and events. It reconnects by itself.
// Node 22.4 or newer has the WebSocket client built in, so nothing needs installing.

export function sourceUrl(site){
  const u=new URL(String(site||'').trim());
  if(u.protocol!=='https:'&&!(u.protocol==='http:'&&/^(localhost|127\.0\.0\.1)$/.test(u.hostname)))throw new Error('The site address must start with https://');
  return (u.protocol==='https:'?'wss://':'ws://')+u.host+'/api/flight/source';
}

// onStatus(text): 'connecting' | 'connected' | 'denied: …' | 'replaced' | 'offline'
// onReady(): called every time the site has accepted the hello (send everything again after this).
export function openUplink({site,key,role='streamer',name='',onStatus=()=>{},onReady=()=>{},retryMs=5000,deniedRetryMs=60000,WebSocketImpl=globalThis.WebSocket}={}){
  if(!WebSocketImpl)throw new Error('This Node.js has no WebSocket client. Install Node.js 22.4 or newer.');
  const url=sourceUrl(site);
  let ws=null,ready=false,closed=false,timer=null,status='';
  const say=s=>{if(s!==status){status=s;onStatus(s);}};
  const later=ms=>{if(closed||timer)return;timer=setTimeout(()=>{timer=null;connect();},ms);timer.unref?.();};
  function connect(){
    if(closed)return;say('connecting');let denied=false;
    try{ws=new WebSocketImpl(url);}catch(e){say('offline');later(retryMs);return;}
    const mine=ws;
    mine.onopen=()=>{try{mine.send(JSON.stringify({t:'hello',v:1,key,role,name}));}catch{}};
    mine.onmessage=ev=>{
      let m=null;try{m=JSON.parse(String(ev.data));}catch{}
      if(m?.t==='ok'){ready=true;say('connected');onReady(m);}
      else if(m?.t==='denied'){denied=true;say('denied: '+(m.reason||'the key was not accepted'));}
      else if(m?.t==='replaced'){closed=true;say('replaced');}
    };
    mine.onerror=()=>{};
    mine.onclose=()=>{if(ws!==mine)return;ws=null;ready=false;if(closed)return;if(!denied)say('offline');later(denied?deniedRetryMs:retryMs);};
  }
  const send=data=>{if(!ready||!ws)return false;try{ws.send(JSON.stringify(data));return true;}catch{return false;}};
  connect();
  return {
    get ready(){return ready;},
    sendState:s=>send({t:'state',s}),
    // 40 events a message is the site's limit.
    sendEvents(sid,events){let ok=true;for(let i=0;i<events.length;i+=40)ok=send({t:'events',sid,events:events.slice(i,i+40)})&&ok;return ok;},
    close(){closed=true;ready=false;if(timer)clearTimeout(timer);try{ws?.close(1000);}catch{}}
  };
}
