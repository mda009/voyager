// Voyager Dreadnought Stage v1.8. One action: Voyager - Dreadnought Stage. No triggers: Voyager runs it (DoAction) when the
// Dreadnought stage comes up and goes down. It moves the OBS scene item that holds your game (any source that sits directly in the
// scene: a capture, a nested scene or a group; found automatically, or named on Voyager Control › Voyager Dreadnought › Stage) into the picture-in-picture window with a short animation, and
// moves it back afterwards. The item's original transform is kept in a Streamer.bot global so a restart can still restore it.
// Arguments from Voyager: stagePhase (on|off), stageScene, stageSource, stageX, stageY, stageW, stageH, stageMs, stageHide (JSON list of
// source names to hide while the stage is up; they are shown again on off, only the ones that were visible before).
// v1.8 (3.25.0): no folder (group) or nested scene needed. stageSource empty or "auto": the action finds your game itself, the largest visible capture
// (video capture device, game, window or display capture) directly in the scene that is not a stage camera or a hidden source. The picture's real place and
// size are worked out for every OBS sizing mode (a capture "scaled to inner bounds" used to be measured wrongly), and the item that was moved is the one put
// back, even when the name on the page changed or the source was deleted meanwhile.
// v1.7 (3.9.3): a second camera the same way (stageCam2, stageCam2X/Y/W/H).
// v1.6 (3.9.2): stageCam names a camera source in the scene. While the stage is up it is shown and placed over the stage's camera window
// (stageCamX/Y/W/H on the 1920 x 1080 layout), cropped at the edges to the window's shape; afterwards its place, crop and visibility are put back.
// v1.5 (3.9.1): stageFit=screen puts the SAME VIEW your stream shows into the window, so it fills the window. Before, the whole source was shrunk to fit:
// a group or capture that is larger than the canvas (zoomed in, or an ultrawide game with its sides off screen) came out small with empty space round it.
// stageZoom (1 to 3) zooms that view in further and stageShift (-0.4 to 0.4 of the screen's height) moves its middle down or up: Voyager works both out from
// the bars you ask it to trim off the top and bottom of your screen. stageFit=source keeps the old behaviour.
// v1.4: stagePhase show|hide with stageSources (JSON list) shows or hides those sources in the current scene (or stageScene when
// named) — Voyager's timed sources (Screen & overlays › Layout), e.g. a referral code for 30 s every 10 minutes.
// If Compile reports CS0012 "The type 'Uri' is defined in an assembly that is not referenced": click Find Refs (or References › add System.dll), then Compile again.
using System;using System.Globalization;using System.Threading;using Newtonsoft.Json;using Newtonsoft.Json.Linq;
public class CPHInline {
 const string Store="VoyagerDreadnoughtStageV1";static readonly object Gate=new object();
 public bool Execute(){
  string phase=Read("stagePhase"),scene=Read("stageScene"),source=Read("stageSource");
  string requestId=Read("requestId");
  if(phase=="show"||phase=="hide"){Toggle(phase=="show",scene,requestId);return true;}
  if(phase!="on"&&phase!="off"){Report(requestId,phase,false,"No stagePhase argument: this action is run by Voyager, it needs no triggers.");return true;}
  if(scene.Length==0){Report(requestId,phase,false,"Scene not named yet (Voyager Control › Voyager Dreadnought › Stage).");return true;}
  bool auto=source.Length==0||String.Equals(source,"auto",StringComparison.OrdinalIgnoreCase);
  double x=Num("stageX",1252),y=Num("stageY",704),w=Num("stageW",640),h=Num("stageH",360);int ms=(int)Math.Max(200,Math.Min(4000,Num("stageMs",1200)));
  bool screen=Read("stageFit")=="screen";double zoom=Math.Max(1,Math.Min(3,Num("stageZoom",1))),shift=Math.Max(-.4,Math.Min(.4,Num("stageShift",0)));
  lock(Gate){try{
   // The window is given on Voyager's 1920 x 1080 layout; scale it to the OBS canvas (a 2560 x 1440 or 3840 x 2160 canvas puts it in the same corner).
   double[] canvas=Canvas();double fx=canvas[0]/1920.0,fy=canvas[1]/1080.0;x*=fx;y*=fy;w*=fx;h*=fy;
   JObject saved=Saved();
   if(phase=="on"){
    long id;string how="";
    // Already up in this scene: keep working on the item that was moved (v1.8), whatever is visible or named now.
    bool same=saved!=null&&(string)saved["scene"]==scene&&(auto||String.Equals((string)saved["source"],source,StringComparison.OrdinalIgnoreCase));
    if(same){id=(long)saved["id"];source=(string)saved["source"];}
    else if(auto){JObject pick=Pick(scene);id=(long)pick["id"];source=(string)pick["name"];how=" (found automatically: the largest capture in the scene)";}
    else id=ItemId(scene,source);
    JObject cur=Transform(scene,id);double[] from=Rect(cur);
    if(!same){saved=new JObject{["scene"]=scene,["id"]=id,["source"]=source,["t"]=cur,["at"]=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()};CPH.SetGlobalVar(Store,saved.ToString(Formatting.None),true);}
    double[] to=new double[]{x,y,w,h};
    if(screen){
     // Where the picture sits on the canvas in normal use (its saved transform), shrunk about the middle of the canvas into the window.
     // Whatever was off screen stays outside the window, behind the stage's backdrop.
     double[] home=Rect((JObject)saved["t"]);double kx=w/canvas[0]*zoom,ky=h/canvas[1]*zoom;
     to=new double[]{x+w/2+(home[0]-canvas[0]/2)*kx,y+h/2+(home[1]-canvas[1]*(.5+shift))*ky,Math.Max(1,home[2]*kx),Math.Max(1,home[3]*ky)};}
    Animate(scene,id,from,to,ms,screen);
    string hid=Hide(scene,saved);
    foreach(string n in new[]{"","2"}){try{hid+=Cam(scene,saved,fx,fy,n);}catch(Exception e){hid+=" Camera"+(n.Length>0?" 2":"")+" not placed: "+e.Message;}}
    Report(requestId,phase,true,"'"+source+"'"+how+" moved to the picture-in-picture window ("+Math.Round(w)+"x"+Math.Round(h)+" at "+Math.Round(x)+","+Math.Round(y)+" on a "+canvas[0]+"x"+canvas[1]+" canvas"+(screen?", same view as your stream"+(zoom>1?" zoomed "+Math.Round(zoom*100)+"%":""):", whole source fitted")+") in "+ms+" ms."+hid);
   }else{
    if(saved==null){Report(requestId,phase,true,"Nothing to restore (the game was never moved).");return true;}
    // v1.8: put back the item that was moved (kept with its scene and id), not whatever the page names now.
    scene=(string)saved["scene"];long id=(long)saved["id"];source=(string)saved["source"]??source;
    JObject t=(JObject)saved["t"];
    string shown=Unhide(saved);
    foreach(string n in new[]{"","2"}){try{shown+=CamBack(saved,n);}catch(Exception e){shown+=" Camera"+(n.Length>0?" 2":"")+" not put back: "+e.Message;}}
    JObject cur;try{cur=Transform(scene,id);}catch(Exception e){CPH.SetGlobalVar(Store,"",true);Report(requestId,phase,false,"'"+source+"' could not be put back: it is no longer in '"+scene+"' (deleted or replaced in OBS while the stage was up?). "+e.Message+shown);return true;}
    Animate(scene,id,Rect(cur),Rect(t),ms,(string)cur["boundsType"]=="OBS_BOUNDS_STRETCH");
    // Exact original transform back (scale or bounds mode, alignment, crop are untouched).
    JObject restore=new JObject{["positionX"]=t["positionX"],["positionY"]=t["positionY"],["alignment"]=t["alignment"],["boundsType"]=t["boundsType"],["boundsAlignment"]=t["boundsAlignment"]};
    if(D(t["scaleX"])!=0)restore["scaleX"]=t["scaleX"];if(D(t["scaleY"])!=0)restore["scaleY"]=t["scaleY"];
    if((string)t["boundsType"]!="OBS_BOUNDS_NONE"){restore["boundsWidth"]=t["boundsWidth"];restore["boundsHeight"]=t["boundsHeight"];}
    Set(scene,id,restore);CPH.SetGlobalVar(Store,"",true);
    Report(requestId,phase,true,"'"+source+"' restored to its place."+shown);
   }
  }catch(Exception e){Report(requestId,phase,false,e.Message);}}
  return true;
 }
 // v1.8: the game picture when no source is named: the largest visible capture directly in the scene, leaving out the stage cameras and the sources
 // hidden while the stage is up. Two the same size: the lower one in the source list.
 JObject Pick(string scene){string raw=CPH.ObsSendRaw("GetSceneItemList","{\"sceneName\":"+JsonConvert.ToString(scene)+"}");if(String.IsNullOrWhiteSpace(raw))throw new Exception("No reply from OBS (is the OBS connection on in Streamer.bot?).");
  JArray items=JObject.Parse(raw)["sceneItems"] as JArray;if(items==null)throw new Exception("Scene '"+scene+"' not found in OBS: check the scene name.");
  var skip=new System.Collections.Generic.List<string>{Read("stageCam"),Read("stageCam2")};try{foreach(JToken n in JArray.Parse(Read("stageHide")))skip.Add(((string)n??"").Trim());}catch{}
  JObject best=null;double bestArea=0,bestIndex=0;
  foreach(JObject it in items){if((bool?)it["sceneItemEnabled"]!=true)continue;string kind=((string)it["inputKind"]??"").ToLowerInvariant(),name=(string)it["sourceName"]??"";
   if(!(kind.Contains("dshow")||kind.Contains("capture")||kind.Contains("ndi")||kind.Contains("v4l2")||kind.Contains("decklink")||kind.Contains("xshm")||kind.Contains("pipewire")))continue;
   bool left=false;foreach(string k in skip)if(k.Length>0&&String.Equals(k,name,StringComparison.OrdinalIgnoreCase))left=true;if(left)continue;
   double area=0,index=D(it["sceneItemIndex"]);try{double[] r=Rect(Transform(scene,(long)it["sceneItemId"]));area=r[2]*r[3];}catch{}
   if(best==null||area>bestArea*1.02||(area>=bestArea*.98&&index<bestIndex)){best=new JObject{["id"]=it["sceneItemId"],["name"]=name};bestArea=area;bestIndex=index;}}
  if(best==null)throw new Exception("No visible capture (video capture device, game, window or display capture) sits directly in the scene '"+scene+"'. Items in that scene: "+Items(scene)+". Name the source that shows your game on Voyager Control › Voyager Dreadnought › Stage.");
  return best;}
 // Top-left rectangle the picture covers now. v1.8: with a bounds mode OBS' own width/height are the source times its scale, which says nothing about
 // where the picture is drawn, so the rectangle is worked out from the bounds box, the source's size after cropping and the bounds mode.
 double[] Rect(JObject t){double px=D(t["positionX"]),py=D(t["positionY"]);int a=(int)D(t["alignment"]);string bt=(string)t["boundsType"]??"OBS_BOUNDS_NONE";
  if(bt=="OBS_BOUNDS_NONE"){double w=Math.Abs(D(t["width"])),h=Math.Abs(D(t["height"]));return new double[]{px-((a&1)!=0?0:(a&2)!=0?w:w/2),py-((a&4)!=0?0:(a&8)!=0?h:h/2),w,h};}
  double bw=D(t["boundsWidth"]),bh=D(t["boundsHeight"]),bl=px-((a&1)!=0?0:(a&2)!=0?bw:bw/2),btop=py-((a&4)!=0?0:(a&8)!=0?bh:bh/2);
  double sw=D(t["sourceWidth"])-D(t["cropLeft"])-D(t["cropRight"]),sh=D(t["sourceHeight"])-D(t["cropTop"])-D(t["cropBottom"]);
  if(bt=="OBS_BOUNDS_STRETCH"||sw<=0||sh<=0)return new double[]{bl,btop,bw,bh};
  double kx=bw/sw,ky=bh/sh,k=bt=="OBS_BOUNDS_SCALE_OUTER"?Math.Max(kx,ky):bt=="OBS_BOUNDS_SCALE_TO_WIDTH"?kx:bt=="OBS_BOUNDS_SCALE_TO_HEIGHT"?ky:bt=="OBS_BOUNDS_MAX_ONLY"?Math.Min(1,Math.Min(kx,ky)):Math.Min(kx,ky);
  double dw=sw*k,dh=sh*k;int ba=(int)D(t["boundsAlignment"]);
  return new double[]{bl+((ba&1)!=0?0:(ba&2)!=0?bw-dw:(bw-dw)/2),btop+((ba&4)!=0?0:(ba&8)!=0?bh-dh:(bh-dh)/2),dw,dh};}
 // Animate position and size with the item in "scale to inner bounds" mode and top-left alignment, so any source size fits the window.
 // v1.5: with stretch the item is drawn at exactly the rectangle given (used for the same-view fit, where the rectangle already has the item's own shape).
 void Animate(string scene,long id,double[] from,double[] to,int ms,bool stretch){
  int steps=Math.Max(6,ms/33);
  for(int i=1;i<=steps;i++){double k=(double)i/steps;k=k<.5?4*k*k*k:1-Math.Pow(-2*k+2,3)/2; // ease in-out cubic
   double x=from[0]+(to[0]-from[0])*k,y=from[1]+(to[1]-from[1])*k,w=Math.Max(1,from[2]+(to[2]-from[2])*k),h=Math.Max(1,from[3]+(to[3]-from[3])*k);
   Set(scene,id,new JObject{["positionX"]=x,["positionY"]=y,["alignment"]=5,["boundsType"]=stretch?"OBS_BOUNDS_STRETCH":"OBS_BOUNDS_SCALE_INNER",["boundsAlignment"]=0,["boundsWidth"]=w,["boundsHeight"]=h});
   if(i<steps)Thread.Sleep(ms/steps);}
 }
 void Set(string scene,long id,JObject t){CPH.ObsSendRaw("SetSceneItemTransform","{\"sceneName\":"+JsonConvert.ToString(scene)+",\"sceneItemId\":"+id+",\"sceneItemTransform\":"+t.ToString(Formatting.None)+"}");}
 JObject Transform(string scene,long id){string raw=CPH.ObsSendRaw("GetSceneItemTransform","{\"sceneName\":"+JsonConvert.ToString(scene)+",\"sceneItemId\":"+id+"}");if(String.IsNullOrWhiteSpace(raw))throw new Exception("No reply from OBS (is the OBS connection on in Streamer.bot?).");
  JObject t=JObject.Parse(raw)["sceneItemTransform"] as JObject;if(t==null)throw new Exception("OBS gave no transform for item "+id+" in '"+scene+"'.");return t;}
 long ItemId(string scene,string source){string raw=CPH.ObsSendRaw("GetSceneItemId","{\"sceneName\":"+JsonConvert.ToString(scene)+",\"sourceName\":"+JsonConvert.ToString(source)+"}");
  if(String.IsNullOrWhiteSpace(raw))throw new Exception("No reply from OBS (is the OBS connection on in Streamer.bot?).");JToken id=JObject.Parse(raw)["sceneItemId"];
  if(id==null)throw new Exception("'"+source+"' is not directly in the scene '"+scene+"'. Items in that scene: "+Items(scene)+". Name a source that sits directly in that scene (not inside a folder), or leave the name empty to have your game capture found automatically.");return (long)id;}
 string Items(string scene){try{string raw=CPH.ObsSendRaw("GetSceneItemList","{\"sceneName\":"+JsonConvert.ToString(scene)+"}");JArray items=JObject.Parse(raw)["sceneItems"] as JArray;if(items==null)return "(scene '"+scene+"' not found in OBS: check the scene name)";
  var names=new System.Collections.Generic.List<string>();foreach(JObject it in items)names.Add((string)it["sourceName"]+((bool?)it["isGroup"]==true?" (group)":(string)it["sourceType"]=="OBS_SOURCE_TYPE_SCENE"?" (scene)":""));return names.Count==0?"(none)":String.Join(", ",names);}catch{return "(could not list)";}}
 // Tells Voyager what OBS did, so the Dreadnought page's checklist can show it (and logs the same line in Streamer.bot).
 void Report(string requestId,string phase,bool ok,string message){Report(requestId,phase,ok,message,"");}
 void Report(string requestId,string phase,bool ok,string message,string sources){if(ok)CPH.LogInfo("[Voyager Stage] "+message);else CPH.LogWarn("[Voyager Stage] "+message);
  try{CPH.WebsocketBroadcastJson(new JObject{["type"]="voyager.stage.result",["v"]=1,["requestId"]=requestId,["phase"]=phase,["ok"]=ok,["message"]=message,["sources"]=sources,["backendVersion"]="1.8",["at"]=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}.ToString(Formatting.None));}catch{}}
 // v1.4: show or hide the named sources (stageSources) in the current program scene, or in `scene` when Voyager names one. Nothing is remembered.
 void Toggle(bool on,string scene,string requestId){string raw=Read("stageSources");JArray names;try{names=String.IsNullOrWhiteSpace(raw)?new JArray():JArray.Parse(raw);}catch{names=new JArray();}
  if(names.Count==0){Report(requestId,on?"show":"hide",false,"No stageSources named.");return;}
  if(scene.Length==0){try{scene=(string)JObject.Parse(CPH.ObsSendRaw("GetCurrentProgramScene","{}"))["currentProgramSceneName"];}catch(Exception e){Report(requestId,on?"show":"hide",false,"Could not read the current OBS scene: "+e.Message);return;}}
  var done=new System.Collections.Generic.List<string>();var missing=new System.Collections.Generic.List<string>();
  lock(Gate){foreach(JToken n in names){string name=(string)n;if(String.IsNullOrWhiteSpace(name))continue;JObject hit=Find(scene,name);if(hit==null){missing.Add(name);continue;}
   if((bool?)hit["enabled"]==on){done.Add(name);continue;}try{SetEnabled((string)hit["scene"],(long)hit["id"],on);done.Add(name);}catch(Exception e){missing.Add(name+" (failed: "+e.Message+")");}}}
  Report(requestId,on?"show":"hide",missing.Count==0,(done.Count>0?(on?"Shown: ":"Hidden: ")+String.Join(", ",done)+" in '"+scene+"'.":"")+(missing.Count>0?" Not found in '"+scene+"': "+String.Join(", ",missing)+".":""),raw);}
 // Hide the named sources (anywhere in the scene, including inside groups) that are visible now; remember them for Unhide.
 string Hide(string scene,JObject saved){string raw=Read("stageHide");JArray names;try{names=String.IsNullOrWhiteSpace(raw)?new JArray():JArray.Parse(raw);}catch{names=new JArray();}
  JArray hidden=saved["hidden"] as JArray??new JArray();var missing=new System.Collections.Generic.List<string>();
  foreach(JToken n in names){string name=(string)n;if(String.IsNullOrWhiteSpace(name))continue;bool already=false;foreach(JObject h in hidden)if(String.Equals((string)h["name"],name,StringComparison.OrdinalIgnoreCase))already=true;if(already)continue;
   JObject hit=Find(scene,name);if(hit==null){missing.Add(name);continue;}
   if((bool?)hit["enabled"]!=true)continue;SetEnabled((string)hit["scene"],(long)hit["id"],false);hidden.Add(new JObject{["scene"]=hit["scene"],["id"]=hit["id"],["name"]=name});}
  saved["hidden"]=hidden;CPH.SetGlobalVar(Store,saved.ToString(Formatting.None),true);
  var hiddenNames=new System.Collections.Generic.List<string>();foreach(JObject h in hidden)hiddenNames.Add((string)h["name"]);
  return (hiddenNames.Count>0?" Hidden: "+String.Join(", ",hiddenNames)+".":"")+(missing.Count>0?" Not found in '"+scene+"': "+String.Join(", ",missing)+".":"");}
 string Unhide(JObject saved){JArray hidden=saved["hidden"] as JArray;if(hidden==null||hidden.Count==0)return "";var names=new System.Collections.Generic.List<string>();
  foreach(JObject h in hidden){try{SetEnabled((string)h["scene"],(long)h["id"],true);names.Add((string)h["name"]);}catch(Exception e){names.Add((string)h["name"]+" (failed: "+e.Message+")");}}
  return " Shown again: "+String.Join(", ",names)+".";}
 // v1.6: show the camera source over the stage's camera window, filling it (the overhang is cropped off evenly); remember how it was.
 string Cam(string scene,JObject saved,double fx,double fy,string n){string name=Read("stageCam"+n);if(String.IsNullOrWhiteSpace(name))return "";
  if(saved["cam"+n] is JObject)return " Camera '"+name+"' already in its window.";
  double x=Num("stageCam"+n+"X",0)*fx,y=Num("stageCam"+n+"Y",0)*fy,w=Num("stageCam"+n+"W",0)*fx,h=Num("stageCam"+n+"H",0)*fy;if(w<8||h<8)return "";
  JObject hit=Find(scene,name);if(hit==null)return " Camera '"+name+"' not found in '"+scene+"'.";
  if((string)hit["scene"]!=scene)return " Camera '"+name+"' is inside a group ('"+(string)hit["scene"]+"'): put it directly in '"+scene+"' so it can be placed.";
  long id=(long)hit["id"];JObject t=Transform(scene,id);
  saved["cam"+n]=new JObject{["scene"]=scene,["id"]=id,["name"]=name,["enabled"]=(bool?)hit["enabled"]==true,["t"]=t};CPH.SetGlobalVar(Store,saved.ToString(Formatting.None),true);
  double cl=D(t["cropLeft"]),cr=D(t["cropRight"]),ct=D(t["cropTop"]),cb=D(t["cropBottom"]),vw=D(t["sourceWidth"])-cl-cr,vh=D(t["sourceHeight"])-ct-cb,a=w/h;
  if(vw>0&&vh>0){if(vw/vh>a){double extra=(vw-vh*a)/2;cl+=extra;cr+=extra;}else{double extra=(vh-vw/a)/2;ct+=extra;cb+=extra;}}
  Set(scene,id,new JObject{["positionX"]=x,["positionY"]=y,["alignment"]=5,["boundsType"]="OBS_BOUNDS_STRETCH",["boundsAlignment"]=0,["boundsWidth"]=Math.Max(1,w),["boundsHeight"]=Math.Max(1,h),["cropLeft"]=(int)Math.Round(cl),["cropRight"]=(int)Math.Round(cr),["cropTop"]=(int)Math.Round(ct),["cropBottom"]=(int)Math.Round(cb)});
  SetEnabled(scene,id,true);
  return " Camera '"+name+"' shown in its window ("+Math.Round(w)+"x"+Math.Round(h)+" at "+Math.Round(x)+","+Math.Round(y)+")"+(vw>0&&vh>0?"":"; it has no picture yet, so it could not be cropped to the window's shape")+".";}
 string CamBack(JObject saved,string n){JObject c=saved["cam"+n] as JObject;if(c==null)return "";string scene=(string)c["scene"];long id=(long)c["id"];JObject t=(JObject)c["t"];
  if((bool?)c["enabled"]!=true)SetEnabled(scene,id,false);
  JObject r=new JObject{["positionX"]=t["positionX"],["positionY"]=t["positionY"],["alignment"]=t["alignment"],["boundsType"]=t["boundsType"],["boundsAlignment"]=t["boundsAlignment"],["cropLeft"]=t["cropLeft"],["cropRight"]=t["cropRight"],["cropTop"]=t["cropTop"],["cropBottom"]=t["cropBottom"]};
  if(D(t["scaleX"])!=0)r["scaleX"]=t["scaleX"];if(D(t["scaleY"])!=0)r["scaleY"]=t["scaleY"];
  if((string)t["boundsType"]!="OBS_BOUNDS_NONE"){r["boundsWidth"]=t["boundsWidth"];r["boundsHeight"]=t["boundsHeight"];}
  Set(scene,id,r);return " Camera '"+(string)c["name"]+"' put back"+((bool?)c["enabled"]!=true?" and hidden":"")+".";}
 void SetEnabled(string scene,long id,bool on){CPH.ObsSendRaw("SetSceneItemEnabled","{\"sceneName\":"+JsonConvert.ToString(scene)+",\"sceneItemId\":"+id+",\"sceneItemEnabled\":"+(on?"true":"false")+"}");}
 // A source by name in the scene, or inside one of its groups: {scene (scene or group name), id, enabled}.
 JObject Find(string scene,string name){try{string raw=CPH.ObsSendRaw("GetSceneItemList","{\"sceneName\":"+JsonConvert.ToString(scene)+"}");JArray items=JObject.Parse(raw)["sceneItems"] as JArray;if(items==null)return null;
   foreach(JObject it in items){if(String.Equals((string)it["sourceName"],name,StringComparison.OrdinalIgnoreCase))return new JObject{["scene"]=scene,["id"]=it["sceneItemId"],["enabled"]=it["sceneItemEnabled"]};}
   foreach(JObject it in items){if((bool?)it["isGroup"]!=true)continue;string g=(string)it["sourceName"];string graw=CPH.ObsSendRaw("GetGroupSceneItemList","{\"sceneName\":"+JsonConvert.ToString(g)+"}");JArray gi=JObject.Parse(graw)["sceneItems"] as JArray;if(gi==null)continue;
    foreach(JObject x in gi)if(String.Equals((string)x["sourceName"],name,StringComparison.OrdinalIgnoreCase))return new JObject{["scene"]=g,["id"]=x["sceneItemId"],["enabled"]=x["sceneItemEnabled"]};}
  }catch{}return null;}
 // OBS canvas (base) size; 1920 x 1080 when OBS does not answer.
 double[] Canvas(){try{string raw=CPH.ObsSendRaw("GetVideoSettings","{}");JObject v=JObject.Parse(raw);double bw=D(v["baseWidth"]),bh=D(v["baseHeight"]);if(bw>=320&&bh>=180)return new double[]{bw,bh};}catch{}return new double[]{1920,1080};}
 JObject Saved(){string raw=CPH.GetGlobalVar<string>(Store,true);if(String.IsNullOrWhiteSpace(raw))return null;try{return JObject.Parse(raw);}catch{return null;}}
 double D(JToken v){return v==null?0:Convert.ToDouble(v.ToString(),CultureInfo.InvariantCulture);}
 double Num(string k,double d){string v=Read(k);double n;return Double.TryParse(v,NumberStyles.Float,CultureInfo.InvariantCulture,out n)?n:d;}
 string Read(string k){object v;return CPH.TryGetArg<object>(k,out v)&&v!=null?Convert.ToString(v,CultureInfo.InvariantCulture).Trim():"";}
}
