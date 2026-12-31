import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const start=html.indexOf("function klkVoiceScopeValid("),end=html.indexOf("let voiceHoldActive = false;",start);
assert.ok(start>=0&&end>start);
const make=new Function("uploadMedia",`let auth={currentUser:{uid:"u"}},activeConversationId="a",klkVoiceSessionEpoch=1,klkVoiceDrafts=new Map(),sending=false,mediaRecorder=null;
const controls={};const $=id=>controls[id]||(controls[id]={});
${html.slice(start,end)}
return {drafts:klkVoiceDrafts,controls,get:klkCurrentVoiceDraft,refresh:klkRefreshVoiceRetry,send:klkSendVoiceDraft,chat:id=>activeConversationId=id,account:id=>{auth.currentUser=id?{uid:id}:null;++klkVoiceSessionEpoch;}};`);
const draft=(overrides={})=>({uid:"u",conversationId:"a",epoch:1,file:"voice",seconds:7,id:"stable",viewOnce:true,busy:false,...overrides});
test("failed voice retry stays with original chat and preserves identity and privacy",async()=>{
 let fail=true,calls=[];const ctx=make(async(file,type,seconds,options)=>{calls.push({file,type,seconds,id:options.voiceDraft.id,once:options.voiceDraft.viewOnce});if(fail)throw Error("network");return options.voiceDraft.id;});
 const d=draft();ctx.drafts.set("a",d);ctx.refresh();assert.equal(ctx.controls.sendAudio.disabled,false);
 await ctx.send(d);assert.equal(ctx.drafts.get("a"),d);
 ctx.chat("b");ctx.refresh();assert.equal(ctx.get(),null);assert.equal(ctx.controls.sendAudio.disabled,true);await ctx.send(d);assert.equal(calls.length,1);
 ctx.chat("a");fail=false;await ctx.send(d);assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);assert.equal(ctx.drafts.has("a"),false);
});
test("old session cannot send a voice draft even after returning to same UID",async()=>{
 let calls=0;const ctx=make(async()=>{calls++;return "stable";});const d=draft();ctx.drafts.set("a",d);
 ctx.account(null);ctx.account("u");assert.equal(ctx.get(),null);await ctx.send(d);assert.equal(calls,0);
});
test("in-flight voice retry cannot delete another chat draft or start twice",async()=>{
 let resolve,calls=0;const ctx=make(()=>{calls++;return new Promise(r=>resolve=r);});
 const a=draft(),b=draft({conversationId:"b",id:"other"});ctx.drafts.set("a",a);ctx.drafts.set("b",b);
 const p=ctx.send(a);assert.equal(a.busy,true);await ctx.send(a);assert.equal(calls,1);
 ctx.chat("b");resolve("stable");await p;assert.equal(ctx.drafts.get("b"),b);assert.equal(ctx.drafts.has("a"),false);
});

test("release signature is marked once only for a recording explicitly sent",()=>{
 const start=html.indexOf("const klkVoiceReleaseFeedback=new WeakSet()");
 const end=html.indexOf("async function playVoiceFeedbackSound",start);
 assert.ok(start>=0&&end>start);
 const f=new Function(html.slice(start,end)+";return {stop:klkStopVoiceForSend,feedback:klkVoiceReleaseFeedback};")();
 const recorder={state:"recording",stop(){this.state="inactive";}};
 assert.equal(f.stop(recorder),true);
 assert.equal(f.stop(recorder),false);
 assert.equal(f.feedback.delete(recorder),true);
 assert.equal(f.feedback.delete(recorder),false);
 const interrupted={state:"recording",stop(){this.state="inactive";}};
 f.stop(interrupted,false);assert.equal(f.feedback.has(interrupted),false);
 const failed={state:"recording",stop(){throw Error("stop failed");}};
 assert.throws(()=>f.stop(failed));assert.equal(f.feedback.has(failed),false);
 assert.equal(f.stop(null),false);
});
test("voice release cue follows microphone shutdown and valid audio checks",()=>{
 const start=html.indexOf("recorder.onstop=async()=>");
 const end=html.indexOf("recorder.start(250)",start);
 const block=html.slice(start,end);
 const cue=block.indexOf('void playVoiceFeedbackSound("release")');
 assert.ok(cue>block.indexOf("track.stop()"));
 assert.ok(cue>block.indexOf("if(discarded)"));
 assert.ok(cue>block.indexOf("if(!blob.size)"));
 assert.ok(block.indexOf("if(releaseFeedback&&klkVoiceScopeValid(scope,true))")>=0);
 assert.ok(cue<block.indexOf("await klkSendVoiceDraft(draft)"));
});

test("the press cue prefers Android sound, falls back to Web Audio, and honors mute",async()=>{
 const start=html.indexOf("async function playVoicePressFeedback()");
 const end=html.indexOf("function beginVoiceHold(",start);
 const refresh=new Function("window","navigator","klkChatAudioNative","playVoiceFeedbackSound","setTimeout","clearTimeout",
  html.slice(start,end)+";return playVoicePressFeedback;");
 const webCues=[],nativeDeadlines=[],vibrations=[];
 let enabled=true,played=true;
 const press=refresh(
  {klkVoiceSoundsEnabled:()=>enabled},
  {vibrate:ms=>vibrations.push(ms)},
  ()=>({voicePress:async ({soundUntil})=>{nativeDeadlines.push(soundUntil);return {played};}}),
  async kind=>{webCues.push(kind);return true;},
  (callback,delay)=>delay===75?queueMicrotask(callback):0,
  ()=>{}
 );
 await press();
 assert.ok(nativeDeadlines[0]>0);
 assert.deepEqual(webCues,[]);
 played=false;
 await press();
 assert.deepEqual(webCues,["press"]);
 enabled=false;
 await press();
 assert.equal(nativeDeadlines[2],0);
 assert.deepEqual(webCues,["press"]);
 assert.deepEqual(vibrations,[]);
});

test("microphone access runs alongside the press cue and capture waits until it finishes",()=>{
 const start=html.indexOf("async function startVoiceHold(scope)");
 const end=html.indexOf("async function playVoicePressFeedback()",start);
 const block=html.slice(start,end);
 const cue=block.indexOf("const pressFeedback=playVoicePressFeedback()");
 const access=block.indexOf("await navigator.mediaDevices.getUserMedia(");
 const wait=block.indexOf("await pressFeedback;");
 const verifyScope=block.indexOf("||!klkVoiceScopeValid(scope,true)",wait);
 const capture=block.indexOf("recorder.start(250)");
 assert.ok(cue>=0&&cue<access&&access<wait&&wait<verifyScope&&verifyScope<capture);
});

test("voice trash closes when WebView omits animationend and plays only after completed drop",()=>{
 const start=html.indexOf("let klkVoiceTrashTimeout,klkVoiceTrashAnimation;");
 const end=html.indexOf("let voiceStartPending",start);
 assert.ok(start>=0&&end>start);
 function fixture(){
  const listeners={note:new Map(),lid:new Map()},timers=new Map();
  let played=0,timerId=0,finished=false;
  const element=which=>({
   addEventListener(type,fn,options){listeners[which].set(type,{fn,signal:options.signal});},
   getAnimations(){return [{animationName:"klkTrashNote",playState:finished?"finished":"running"}];}
  });
  const note=element("note"),lid=element("lid");
  const rect={x:0,y:0,left:0,top:0,width:44,height:44};
  const trash={hidden:true,style:{setProperty(){}},getBoundingClientRect:()=>rect,querySelector:s=>s===".trashNote"?note:lid};
  const auth={currentUser:{uid:"me"}};
  const api=new Function("$","window","auth","setTimeout","clearTimeout","klkPrepareDeleteSound","AbortController",html.slice(start,end)+`
   let activeConversationId="chat";
   return {animate:klkAnimateVoiceDiscard,chat:id=>activeConversationId=id};
  `)(id=>id==="recordAudio"?{getBoundingClientRect:()=>rect}:trash,{matchMedia:()=>({matches:false})},auth,
   fn=>{timers.set(++timerId,fn);return timerId;},id=>timers.delete(id),()=>()=>played++,AbortController);
  const event=(el,type,name)=>{const l=listeners[el].get(type);if(l&&!l.signal.aborted)l.fn({animationName:name});};
  const watchdog=()=>{for(const fn of [...timers.values()])fn();};
  return {api,event,watchdog,trash,auth,count:()=>played,finish:()=>{finished=true;}};
 }
 const normal=fixture();normal.api.animate();normal.event("note","animationend","klkTrashNote");normal.event("note","animationend","klkTrashNote");assert.equal(normal.count(),1);normal.event("lid","animationend","klkTrashLid");assert.equal(normal.trash.hidden,true);normal.watchdog();assert.equal(normal.count(),1);
 const missed=fixture();missed.api.animate();missed.finish();missed.watchdog();assert.equal(missed.count(),1);assert.equal(missed.trash.hidden,true);
 const incomplete=fixture();incomplete.api.animate();incomplete.watchdog();assert.equal(incomplete.count(),0);assert.equal(incomplete.trash.hidden,true);
 const changed=fixture();changed.api.animate();changed.finish();changed.api.chat("other");changed.watchdog();assert.equal(changed.count(),0);assert.equal(changed.trash.hidden,true);
});
test("a late native press response does not create a tail timer after deadline",async()=>{
 const start=html.indexOf("async function playVoicePressFeedback()");
 const end=html.indexOf("function beginVoiceHold(",start);
 const delays=[];let late;
 const press=new Function("window","navigator","klkChatAudioNative","playVoiceFeedbackSound","setTimeout","clearTimeout",html.slice(start,end)+";return playVoicePressFeedback;")(
  {klkVoiceSoundsEnabled:()=>true},{},()=>({voicePress:()=>new Promise(resolve=>{late=resolve;})}),async()=>false,
  (fn,delay)=>{delays.push(delay);if(delay===135)queueMicrotask(fn);return delays.length;},()=>{});
 await press();late({played:true});await new Promise(setImmediate);assert.deepEqual(delays,[135]);
});
