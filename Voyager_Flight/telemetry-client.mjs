// Voyager Flight: reads Star Citizen's own local telemetry stream.
//
// From 4.10 the game can serve a read-only gRPC stream on this computer only (127.0.0.1:2942, plain HTTP/2):
//   /sc.game.telemetry.v1.GameTelemetryService/TelemetryStream
// It is off until the player turns it on in user.cfg (see FLIGHT_SETUP.html). This client only ever calls that one
// read-only stream. It never calls the 5.0 "TriggerGameAction" method and has no code that could.
import http2 from 'node:http2';
import {decode} from './protobuf.mjs';

export const TELEMETRY_PATH='/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream';
export const TELEMETRY_PORT=2942;

// Splits a gRPC response body into messages. push(chunk) returns the complete messages so far.
export function grpcSplitter(maxBytes=4*1024*1024){
  let pending=Buffer.alloc(0);
  return chunk=>{
    pending=pending.length?Buffer.concat([pending,chunk]):chunk;const out=[];
    while(pending.length>=5){
      const len=pending.readUInt32BE(1);
      if(len>maxBytes)throw new RangeError('Telemetry message too large');
      if(pending.length<5+len)break;
      if(pending[0]!==0)throw new Error('Compressed telemetry is not supported');
      out.push(pending.subarray(5,5+len));pending=pending.subarray(5+len);
    }
    return out;
  };
}

// Nothing is listening (the game is closed, or telemetry is off): that is 'waiting', not an error.
const why=e=>/ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH/.test([e?.code,e?.message,e?.cause?.code].join(' '))?'waiting':'error: '+(e?.message||e);

// Keeps one stream open and reconnects when the game is closed or restarted.
//   onFrame(frame, at)   every decoded frame (about 15 a second)
//   onStatus(text)       'connected' | 'waiting' (game not running or telemetry off) | 'error: …'
// Returns {close()}.
export function openTelemetry({host='127.0.0.1',port=TELEMETRY_PORT,onFrame,onStatus=()=>{},retryMs=5000,now=Date.now}={}){
  let closed=false,session=null,timer=null,status='';
  const say=s=>{if(s!==status){status=s;onStatus(s);}};
  const again=()=>{if(closed||timer)return;timer=setTimeout(()=>{timer=null;connect();},retryMs);timer.unref?.();};
  function connect(){
    if(closed)return;
    let done=false;const finish=why=>{if(done)return;done=true;try{session?.destroy();}catch{}session=null;say(why);again();};
    try{
      session=http2.connect('http://'+host+':'+port);
      session.on('error',e=>finish(why(e)));
      session.on('close',()=>finish('waiting'));
      const req=session.request({':method':'POST',':path':TELEMETRY_PATH,'content-type':'application/grpc',te:'trailers','user-agent':'voyager-flight'});
      const split=grpcSplitter();
      req.on('response',h=>{if(Number(h[':status'])!==200)finish('error: HTTP '+h[':status']);else say('connected');});
      req.on('data',chunk=>{
        try{for(const msg of split(chunk))onFrame(decode(msg),now());}
        catch(e){finish('error: '+(e?.message||e));}
      });
      req.on('trailers',t=>{const code=Number(t['grpc-status']);if(code)finish('error: gRPC status '+code+(t['grpc-message']?' '+t['grpc-message']:''));});
      req.on('error',e=>finish(why(e)));
      req.on('close',()=>finish('waiting'));
      req.end(Buffer.from([0,0,0,0,0])); // one empty TelemetryStreamRequest, then the game streams until we hang up
    }catch(e){finish('error: '+(e?.message||e));}
  }
  connect();
  return {close(){closed=true;if(timer)clearTimeout(timer);try{session?.destroy();}catch{}}};
}
