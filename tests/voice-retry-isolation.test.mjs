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
