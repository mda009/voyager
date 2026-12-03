import {createHash} from 'node:crypto';
export function authentication(password,salt,challenge){const secret=createHash('sha256').update(password+salt).digest('base64');return createHash('sha256').update(secret+challenge).digest('base64');}
export function parseStreamOnline(payload){
  if(payload?.event?.source!=='Twitch'||payload?.event?.type!=='StreamOnline')return null;
  const d=payload.data;if(!d||d.isTest||d.isFromSharedChatGuest||d.meta?.isTest||d.meta?.internal)return null;
  const channelId=String(d.channelId||d.broadcaster?.id||''),startedAt=Date.parse(d.startedAt);
  if(!/^\d{1,25}$/.test(channelId)||!Number.isFinite(startedAt)||startedAt<=0)return null;
  return {key:`twitch:${channelId}:${startedAt}`,channelId,startedAt};
}
// 2.20.70: Twitch watch streak shared in chat (Streamer.bot Twitch › Watch Streak event, or a viewermilestone chat message).
// 2.51.0: Twitch hype train events. The level is read from wherever this Streamer.bot build puts it.
export function parseHypeTrain(payload){
  const type=payload?.event?.type;if(payload?.event?.source!=='Twitch'||!/^HypeTrain(Start|Update|LevelUp|End)$/.test(String(type)))return null;
  const d=payload.data||{},level=Number(d.level??d.currentLevel??d.hypeTrain?.level??d.train?.level??d.Level??0);
  return {type,level:Number.isFinite(level)?Math.floor(level):0};
}
export function parseWatchStreak(payload){
  const src=payload?.event?.source,type=payload?.event?.type;if(src!=='Twitch')return null;const d=payload.data;if(!d||d.isTest||d.meta?.isTest)return null;
  let streak=null;
  if(type==='WatchStreak')streak=d.watchStreak??d.streak??d.value;
  else if(type==='ChatMessage'){const m=d.message&&typeof d.message==='object'?d.message:{};const msgId=d.msgId||m.msgId||d.messageType||'';const cat=d.msgParamCategory||m.msgParamCategory||d.tags?.['msg-param-category']||'';
    if(!(/viewermilestone/i.test(String(msgId))||/watch-streak/i.test(String(cat))))return null;streak=d.msgParamValue??m.msgParamValue??d.tags?.['msg-param-value']??d.watchStreak;}
  else return null;
  if(streak==null&&typeof d.systemMessage==='string'){const m=/(\d+)\s+consecutive streams/i.exec(d.systemMessage);if(m)streak=m[1];}
  const n=Number(streak);if(!Number.isFinite(n)||n<1)return null;
  const user=d.user||(d.message&&typeof d.message==='object'?d.message.user:null)||{};const login=user.login||d.userName||d.username||d.login||'';const name=user.name||d.displayName||user.displayName||login;
  return {userId:String(user.id||user.userId||d.userId||''),login:String(login).toLowerCase(),name:String(name),streak:Math.round(n),points:Number(d.channelPointsAwarded)||0};
}
export function parseChat(payload){
  if(payload?.event?.source!=='Twitch'||payload?.event?.type!=='ChatMessage')return null;
  const d=payload.data;if(!d||d.isTest||d.isInternal||d.isFromSharedChatGuest||d.meta?.internal||d.meta?.isTest)return null;
  // Current Streamer.bot 1.x schema, plus the earlier nested-message format.
  const m=d.message&&typeof d.message==='object'?d.message:null;
  if(m?.isTest||m?.isInternal||m?.isFromSharedChatGuest)return null;
  const user=d.user||m?.user;
  const login=user?.login||m?.username||m?.userName||d.username;
  const name=user?.name||m?.displayName||d.displayName||login;
  const text=d.text??m?.message??(typeof d.message==='string'?d.message:null);
  if(!login||typeof text!=='string')return null;
  // 2.20.84: colour, role (1 viewer · 2 VIP · 3 moderator · 4 broadcaster) and subscriber flag for the stage chat window.
  return {userId:String(user?.id||user?.userId||m?.userId||d.userId||''),login:String(login).toLowerCase(),name:String(name),text,messageId:d.messageId||m?.msgId||m?.messageId||null,demo:false,color:String(user?.color||m?.color||''),role:Number(user?.role??m?.role??0)||0,sub:!!(user?.subscribed||m?.subscriber||m?.subscribed)};
}
// Kick and YouTube chat (2.20.8): read straight from Streamer.bot so !join, !fire, !voyager and !medals work there even
// when a Streamer.bot command trigger is missing. Field names differ between Streamer.bot builds, so read them defensively.
export function parseOtherChat(payload){
  const src=payload?.event?.source,type=payload?.event?.type;
  const platform=src==='Kick'&&/^Chat(Message)?/.test(type||'')?'kick':src==='YouTube'&&/^(Message|ChatMessage)$/.test(type||'')?'youtube':'';
  if(!platform)return null;
  const d=payload.data;if(!d||d.isTest||d.meta?.isTest||d.meta?.internal||d.isInternal)return null;
  const m=d.message&&typeof d.message==='object'?d.message:null,u=d.user||m?.sender||m?.user||d.sender||{};
  const text=typeof d.text==='string'?d.text:typeof d.message==='string'?d.message:m?.content??m?.message??m?.text??d.content??null;
  const id=String(u.id??u.userId??d.userId??m?.userId??''),login=String(u.login??u.username??u.slug??u.userName??d.userName??d.username??u.name??'').replace(/^@/,'').toLowerCase();
  const name=String(u.name??u.displayName??u.display_name??u.username??d.displayName??login);
  if(typeof text!=='string'||(!id&&!login))return null;
  return {platform,userId:id,login,name,text,messageId:d.messageId||m?.id||d.id||null,demo:false,color:String(u.color||u.identity?.color||''),role:Number(u.role??0)||0,sub:!!(u.subscribed||u.isSubscriber||u.isMember)};
}
export class StreamerBot {
  constructor({onOtherChat=()=>{},onChat=()=>{},onStatus=()=>{},onStreamOnline=()=>{},onBoss=()=>{},onMedals=()=>{},onCards=()=>{},onFleet=()=>{},onGoals=()=>{},onWatchStreak=()=>{},onHypeTrain=()=>{},onStage=()=>{},onStats=()=>{},onTickets=()=>{},onPoints=()=>{},WebSocketImpl=globalThis.WebSocket,retryMs=3000}={}){
    this.onTickets=onTickets;this.onStreamOnline=onStreamOnline;this.onOtherChat=onOtherChat;this.otherChat={kick:0,youtube:0,subscribed:null};this.onBoss=onBoss;this.onMedals=onMedals;this.onGoals=onGoals;this.onWatchStreak=onWatchStreak;this.onHypeTrain=onHypeTrain;this.hypeSubscribed=null;this.onStage=onStage;this.onStats=onStats;this.onPoints=onPoints;this.onCards=onCards;this.onFleet=onFleet;this.rewardResponses=new Map();
    this.pending=new Map();this.requestSequence=0;this.onChat=onChat;this.onStatus=onStatus;this.WebSocketImpl=WebSocketImpl;this.retryMs=retryMs;this.generation=0;this.socket=null;this.timer=null;this.handshake=null;this.wanted=false;this.seen=new Map();this.status={connected:false,message:'Streamer.bot disconnected'};
  }
  statusUpdate(connected,message){this.status={connected,message};this.onStatus(this.status);}
  connect({url,password=''}){
    const parsed=new URL(url);if(!['ws:','wss:'].includes(parsed.protocol)||parsed.username||parsed.password)throw new Error('Use a ws:// or wss:// address without embedded credentials.');
    this.disconnect(false);this.url=parsed.href;this.password=String(password);this.wanted=true;this.open();
  }
  open(){
    if(!this.wanted)return;const gen=++this.generation;let ws;
    this.statusUpdate(false,'Connecting to Streamer.bot…');
    try{ws=new this.WebSocketImpl(this.url);}catch{this.statusUpdate(false,'Connection failed. Check the WebSocket address.');this.schedule();return;}
    this.socket=ws;let authenticated=false,subscribed=false;
    const send=value=>ws.readyState===1&&ws.send(JSON.stringify(value));
    const subscribe=()=>send({request:'Subscribe',id:'vv-subscribe',events:{Twitch:['ChatMessage','StreamOnline'],General:['Custom']}});
    this.handshake=setTimeout(()=>{if(gen===this.generation&&!subscribed){this.statusUpdate(false,'Handshake timed out. Check Streamer.bot server and password.');ws.close();}},12000);this.handshake.unref?.();
    ws.addEventListener('message',event=>{
      if(gen!==this.generation)return;
      let data;try{data=JSON.parse(event.data);}catch{return;}
      if(data.request==='Hello'){
        if(data.authentication){
          if(!this.password){this.wanted=false;this.statusUpdate(false,'Password required. Enter your Streamer.bot WebSocket password.');ws.close();return;}
          send({request:'Authenticate',id:'vv-auth',authentication:authentication(this.password,data.authentication.salt,data.authentication.challenge)});
        }else{authenticated=true;subscribe();}
        return;
      }
      if(data.id==='vv-auth'){
        if(data.status!=='ok'){this.wanted=false;this.statusUpdate(false,'Authentication failed. Check your WebSocket password.');ws.close();return;}
        authenticated=true;subscribe();return;
      }
      if(data.id==='vv-subscribe'){
        if(data.status!=='ok'){this.wanted=false;this.statusUpdate(false,'Chat subscription rejected by Streamer.bot.');ws.close();return;}
        subscribed=true;clearTimeout(this.handshake);this.statusUpdate(true,'Streamer.bot connected · Twitch chat ready');
        // Separate request: an older Streamer.bot that doesn't know these events must not break the Twitch subscription.
        send({request:'Subscribe',id:'vv-subscribe-chat',events:{Kick:['ChatMessage'],YouTube:['Message']}});
        send({request:'Subscribe',id:'vv-subscribe-streak',events:{Twitch:['WatchStreak']}}); // 2.20.70: separate, older builds may not know it
        send({request:'Subscribe',id:'vv-subscribe-hype',events:{Twitch:['HypeTrainStart','HypeTrainUpdate','HypeTrainLevelUp','HypeTrainEnd']}}); // 2.51.0: crew surge from a hype train
        return;
      }
      if(!authenticated||!subscribed)return;
      if(data.id==='vv-subscribe-chat'){this.otherChat.subscribed=data.status==='ok';return;}
      if(data.id==='vv-subscribe-streak'){this.watchStreakSubscribed=data.status==='ok';return;}
      if(data.id==='vv-subscribe-hype'){this.hypeSubscribed=data.status==='ok';return;}
      if(data.id&&this.pending.has(data.id)){const p=this.pending.get(data.id);clearTimeout(p.timer);this.pending.delete(data.id);p.resolve(data);return;}
      // C# broadcasts can arrive before the DoAction acknowledgement. Retain only
      // bounded, correlated rewards replies; the dispatcher still verifies IDs.
      let reply=data.event?.type==='Custom'?data.data:data;
      if(typeof reply==='string'){try{reply=JSON.parse(reply);}catch{reply=null;}}
      if(reply?.type==='voyager.versus.reward.response'&&reply.protocol===2&&typeof reply.requestId==='string'&&typeof reply.clientId==='string'){
        this.rewardResponses.set(reply.requestId,{reply,at:Date.now()});
        for(const[key,value]of this.rewardResponses)if(Date.now()-value.at>60000)this.rewardResponses.delete(key);
        while(this.rewardResponses.size>128)this.rewardResponses.delete(this.rewardResponses.keys().next().value);
        return;
      }
      // Voyager Dreadnought: chat and support events from the "Voyager - Dreadnought" action.
      if(reply?.type==='voyager.boss.event'&&reply.v===1){try{this.onBoss(reply);}catch{}return;}
      // Dreadnought stage (2.20.86): what OBS did with the move/restore cue, from the "Voyager - Dreadnought Stage" action.
      if(reply?.type==='voyager.stage.result'&&reply.v===1){try{this.onStage(reply);}catch{}return;}
      // Stream Stats (2.21.7): follower/subscriber counts from the "Voyager - Stream Stats" action, whoever asked for them.
      if(reply?.type==='voyager.tickets.v1'){try{this.onTickets(reply);}catch{}return;} // 2.28.0: ticket grants from games wait for this answer
      if(reply?.type==='voyager.stream.stats.v1'){try{this.onStats(reply);}catch{}return;}
      // Points Ledger (2.21.8): the member snapshot (tiers, VIP / Emerald groups, balances), whoever asked for it.
      if(reply?.type==='voyager.points.v1'){try{this.onPoints(reply);}catch{}return;}
      // Voyager Medals (2.18): !medals and the medal data export from the "Voyager - Medals" action.
      // Membership cards (2.19): !voyager and tier-ups from the "Voyager - Membership Card" action.
      if(reply?.type==='voyager.card.event'&&reply.v===1){try{this.onCards(reply);}catch{}return;}
      // Fleet alerts (2.20.23): the "Voyager - Fleet Alerts" queue, so cards can follow each Fleet animation.
      if(reply?.type==='voyager.fleet.alerts.v1'&&reply.schema===1&&reply.state){try{this.onFleet(reply);}catch{}return;}
      if((reply?.type==='voyager.medals.event'||reply?.type==='voyager.medals.data')&&reply.v===1){try{this.onMedals(reply);}catch{}return;}
      // Giveaway goal readings (2.20.64): the "Voyager - Read OBS Percentages" broadcast the goals strip and Goal FX use.
      {let g=reply;for(let i=0;i<3&&g&&g.channel!=='mda009.voyager.goals';i++){g=typeof g.data==='string'?(()=>{try{return JSON.parse(g.data);}catch{return null;}})():g.data;}
        if(g&&g.channel==='mda009.voyager.goals'){if(g.samples)try{this.onGoals(g);}catch{}return;}}
      const streak=parseWatchStreak(data);if(streak){try{this.onWatchStreak(streak);}catch{}if(data.event?.type==='WatchStreak')return;}
      const hype=parseHypeTrain(data);if(hype){try{this.onHypeTrain(hype);}catch{}return;}
      const online=parseStreamOnline(data);if(online){this.onStreamOnline(online);return;}
      const other=parseOtherChat(data);
      if(other){if(other.messageId){if(this.seen.has(other.messageId))return;this.seen.set(other.messageId,Date.now());}this.otherChat[other.platform]=Date.now();try{this.onOtherChat(other);}catch{}return;}
      const chat=parseChat(data);if(!chat)return;
      if(chat.messageId){if(this.seen.has(chat.messageId))return;this.seen.set(chat.messageId,Date.now());if(this.seen.size>3000)this.seen.delete(this.seen.keys().next().value);}
      this.onChat(chat);
    });
    ws.addEventListener('close',()=>{if(gen!==this.generation)return;clearTimeout(this.handshake);this.rejectPending();if(this.wanted){this.statusUpdate(false,'Streamer.bot disconnected · retrying in 3s');this.schedule();}});
    ws.addEventListener('error',()=>{if(gen!==this.generation)return;this.statusUpdate(false,'Cannot reach Streamer.bot. Check host, port and server.');try{ws.close();}catch{};});
  }
  request(request,values={},timeout=8000){
    if(!this.status.connected||this.socket?.readyState!==1)return Promise.reject(new Error('Streamer.bot is disconnected.'));
    const id=`vv-request-${++this.requestSequence}`;
    return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('Streamer.bot request timed out.'));},timeout);timer.unref?.();this.pending.set(id,{resolve,reject,timer});try{this.socket.send(JSON.stringify({...values,request,id}));}catch(e){clearTimeout(timer);this.pending.delete(id);reject(e);}});
  }
  takeRewardResponse(requestId,clientId){const entry=this.rewardResponses.get(requestId);if(!entry||entry.reply.clientId!==clientId)return null;this.rewardResponses.delete(requestId);return Date.now()-entry.at<60000?entry.reply:null;}
  rejectPending(){for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error('Streamer.bot disconnected.'));}this.pending.clear();this.rewardResponses.clear();}
  schedule(){clearTimeout(this.timer);if(this.wanted){this.timer=setTimeout(()=>this.open(),this.retryMs);this.timer.unref?.();}}
  disconnect(report=true){this.rejectPending();this.wanted=false;this.generation++;clearTimeout(this.timer);clearTimeout(this.handshake);try{this.socket?.close();}catch{}this.socket=null;this.password='';if(report)this.statusUpdate(false,'Streamer.bot disconnected');}
}
