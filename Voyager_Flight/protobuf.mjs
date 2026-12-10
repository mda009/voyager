// Voyager Flight: a small protobuf reader for Star Citizen's local telemetry stream
// (sc.game.telemetry.v1.TelemetryStreamResponse). No dependencies.
//
// The field numbers below are the ones the game ships in LIVE 4.10 and the 5.0 PTU (5.0 only adds fields).
// Anything not listed here is skipped, so a patch that adds fields does not break the recorder; a patch that
// renumbers them would, and the recorder's --check prints what it decodes so that is easy to spot.
//
// proto3 leaves out default values: a missing bool is false, a missing number is 0, a missing message is absent.

const ENUMS={
  VehicleType:['UNSPECIFIED','SPACESHIP','GROUND','GRAVLEV','BOAT'],
  Deploy:['UNSPECIFIED','RETRACTED','DEPLOYING','DEPLOYED','RETRACTING'],
  Annunciator:['UNSPECIFIED','NOMINAL','OFF','MINOR_FLASHING','MINOR_ON','MAJOR_FLASHING','MAJOR_ON'],
  MasterMode:['UNSPECIFIED','NAVIGATION','SCM','STEALTH'],
  GameEvent:['UNSPECIFIED','ACTOR_SPAWN','ACTOR_DEAD','ACTOR_ENTER_SEAT','ACTOR_LEAVE_SEAT','ACTOR_RESPAWN','ACTOR_DOWNED'],
  Locomotion:['UNSPECIFIED','ON_FOOT','EVA','SEATED'],
  CrewRole:['UNSPECIFIED','PILOT','GUNNER','CREW'],
  Countermeasure:['UNSPECIFIED','DECOY','NOISE']
};
// message -> field number -> [name, type, repeated?]. Types: bool, float, uint, int, string, enum:<Name>, or a message name.
export const SCHEMA={
  TelemetryStreamResponse:{3:['vehicle','VehicleFrame'],4:['weapons','WeaponsFrame'],5:['events','EventsFrame'],6:['actor','ActorFrame']},
  VehicleFrame:{2:['state','VehicleState']},
  VehicleState:{1:['name','string'],2:['class_name','string'],3:['manufacturer','string'],4:['type','enum:VehicleType'],5:['lights_enabled','bool'],
    7:['annunciators','VehicleAnnunciator'],8:['flight','VehicleFlight'],9:['power','VehiclePowerState'],10:['shields','VehicleShields'],11:['health','float'],12:['master_mode','VehicleMasterModeState']},
  VehicleAnnunciator:Object.fromEntries(['pwr','wpn','thr','shld','cool','qdrv','radr','prox','hit','misl'].map((n,i)=>[i+1,[n,'enum:Annunciator']])),
  VehicleFlight:{1:['state','VehicleFlightState'],3:['instruments','VehicleFlightInstruments']},
  VehicleFlightState:{1:['is_landed','bool'],2:['gear','enum:Deploy'],3:['vtol','enum:Deploy'],4:['transformation','enum:Deploy']},
  VehicleFlightInstruments:{1:['speed','float'],2:['hydrogen_fuel','float'],3:['quantum_fuel','float'],4:['g_meter','Gauge'],5:['boost','VehicleThrusterBoost'],
    6:['altitude','float'],7:['radar_altitude','float'],8:['vertical_speed_indicator','float'],9:['atmospheric_density','float'],10:['heading','float']},
  VehicleThrusterBoost:{1:['engaged','bool'],2:['output','float'],3:['reserves','float'],4:['critical','bool']},
  VehiclePowerState:Object.fromEntries(['powerplants','engines','weapons','coolers','life_support','gravity_generators','sensors','shield_generators','shield_emitters'].map((n,i)=>[i+1,[n,'bool']])),
  VehicleShields:{1:['level','float'],2:['faces','float',true]},
  VehicleMasterModeState:{1:['mode','enum:MasterMode'],2:['spooled','bool']},
  Gauge:{1:['current','float'],2:['max','float']},
  WeaponsFrame:{2:['preset_index','uint'],3:['preset_name','string'],4:['weapons','WeaponState',true],5:['countermeasures','Countermeasures',true]},
  WeaponState:{1:['name','string'],2:['is_powered','bool'],3:['ready_to_fire','bool'],4:['contained_in_preset','bool']},
  Countermeasures:{1:['type','enum:Countermeasure'],2:['amount','uint']},
  EventsFrame:{1:['events','GameEvent',true]},
  GameEvent:{1:['type','enum:GameEvent']},
  ActorFrame:{1:['vitals','ActorVitals'],2:['state','ActorState'],3:['environment','ActorEnvironment']},
  ActorVitals:{1:['health','Gauge'],2:['oxygen','Gauge'],3:['hunger','Gauge'],4:['thirst','Gauge'],5:['body_temperature','Gauge'],7:['heart_rate','float'],8:['gravity','float'],9:['pressure','float'],10:['intoxication_level','int']},
  ActorState:{1:['locomotion','enum:Locomotion'],2:['crew_role','enum:CrewRole'],3:['seat_name','string'],4:['uec_balance','int']},
  ActorEnvironment:{1:['external_temperature','float'],2:['ambient_radiation_rate','float'],3:['breathable_atmosphere','bool']}
};

// A varint as a JS number. Exact up to 2^53; a 64-bit negative (ten bytes) comes back as its signed value.
function varint(buf,pos){
  let value=0,big=0n,shift=0,i=pos;
  for(;;){
    if(i>=buf.length)throw new RangeError('Truncated varint');
    const b=buf[i++];
    if(shift<49)value+=(b&0x7f)*2**shift;
    big|=BigInt(b&0x7f)<<BigInt(shift);
    shift+=7;
    if(b<0x80)break;
    if(shift>=70)throw new RangeError('Varint too long');
  }
  // Eight bytes or more: go through BigInt so a negative int64 (ten bytes) keeps its sign.
  return [shift>49?Number(BigInt.asIntN(64,big)):value,i];
}
// Every field of one serialized message: {no, wire, value}. Length-delimited values are sub-views, not copies.
export function* fields(buf){
  let pos=0;
  while(pos<buf.length){
    let key;[key,pos]=varint(buf,pos);
    const no=Math.floor(key/8),wire=key%8;let value;
    if(wire===0)[value,pos]=varint(buf,pos);
    else if(wire===1){value=buf.subarray(pos,pos+8);pos+=8;}
    else if(wire===2){let len;[len,pos]=varint(buf,pos);value=buf.subarray(pos,pos+len);pos+=len;}
    else if(wire===5){value=buf.subarray(pos,pos+4);pos+=4;}
    else throw new RangeError('Unsupported wire type '+wire);
    if(pos>buf.length)throw new RangeError('Truncated field '+no);
    yield {no,wire,value};
  }
}
const float32=b=>new DataView(b.buffer,b.byteOffset,4).getFloat32(0,true);
function scalar(type,wire,value){
  if(type==='float')return wire===5?float32(value):wire===1?new DataView(value.buffer,value.byteOffset,8).getFloat64(0,true):Number(value);
  if(type==='bool')return wire===0&&value!==0;
  if(type==='string')return wire===2?Buffer.from(value.buffer,value.byteOffset,value.length).toString('utf8'):'';
  if(type.startsWith('enum:')){const names=ENUMS[type.slice(5)]||[];return names[value]??String(value);}
  return Number(value); // uint, int
}
export function decode(buf,message='TelemetryStreamResponse'){
  const spec=SCHEMA[message];if(!spec)throw new Error('Unknown message '+message);
  const out={};
  for(const {no,wire,value} of fields(buf)){
    const f=spec[no];if(!f)continue;
    const [name,type,repeated]=f;
    if(SCHEMA[type]){if(wire!==2)continue;const v=decode(value,type);if(repeated)(out[name]??=[]).push(v);else out[name]=v;continue;}
    if(repeated){
      const list=out[name]??=[];
      if(wire===2&&type==='float'){for(let i=0;i+4<=value.length;i+=4)list.push(float32(value.subarray(i,i+4)));} // packed
      else list.push(scalar(type,wire,value));
      continue;
    }
    out[name]=scalar(type,wire,value);
  }
  return out;
}

// ---------- writer (tests and the recorder's --mock server; the recorder itself never sends telemetry to the game) ----------
function writeVarint(n,out){let v=n<0?BigInt.asUintN(64,BigInt(n)):BigInt(Math.floor(n));do{let b=Number(v&0x7fn);v>>=7n;if(v>0n)b|=0x80;out.push(b);}while(v>0n);}
export function encode(obj,message='TelemetryStreamResponse'){
  const spec=SCHEMA[message];if(!spec)throw new Error('Unknown message '+message);
  const out=[];
  for(const [no,[name,type,repeated]] of Object.entries(spec)){
    const raw=obj?.[name];if(raw===undefined||raw===null)continue;
    for(const v of repeated?raw:[raw]){
      if(SCHEMA[type]){const body=encode(v,type);writeVarint(Number(no)*8+2,out);writeVarint(body.length,out);for(const b of body)out.push(b);}
      else if(type==='float'){const b=Buffer.alloc(4);b.writeFloatLE(v);writeVarint(Number(no)*8+5,out);out.push(...b);}
      else if(type==='string'){const b=Buffer.from(String(v),'utf8');writeVarint(Number(no)*8+2,out);writeVarint(b.length,out);out.push(...b);}
      else{
        const n=type==='bool'?(v?1:0):type.startsWith('enum:')?Math.max(0,(ENUMS[type.slice(5)]||[]).indexOf(v)):Number(v);
        if(n===0&&!repeated)continue; // proto3: defaults are not written
        writeVarint(Number(no)*8,out);writeVarint(n,out);
      }
    }
  }
  return Buffer.from(out);
}
// One gRPC message: a zero "not compressed" byte, a 4-byte length, then the protobuf.
export function grpcFrame(body){const head=Buffer.alloc(5);head.writeUInt32BE(body.length,1);return Buffer.concat([head,body]);}
