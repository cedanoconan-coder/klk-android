import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const css=readFileSync(new URL("../klk-live-wallpapers.css",import.meta.url),"utf8");
const sw=readFileSync(new URL("../sw.js",import.meta.url),"utf8");
function harness(){
 let count=0;const timers=new Map(),events={};
 const doc={hidden:false,addEventListener:(k,f)=>events[k]=f};
 const ctx={document:doc,window:{addEventListener:()=>{}},setInterval:f=>{timers.set(++count,f);return count;},clearInterval:id=>timers.delete(id)};
 return {ctx,doc,timers,events};
}
test("share polling stops when hidden, resumes once, and stops on unsupported bridge",()=>{
 const {ctx,doc,timers,events}=harness();let calls=0;
 Object.assign(ctx,{unsupported:false,poll:()=>calls++});
 const fragment=html.match(/let sharePollTimer=null;[\s\S]*?\n syncSharePoll\(\);/)[0];
 vm.runInNewContext(fragment,ctx);assert.equal(calls,1);assert.equal(timers.size,1);
 doc.hidden=true;events.visibilitychange();assert.equal(timers.size,0);
 doc.hidden=false;events.visibilitychange();assert.equal(calls,2);assert.equal(timers.size,1);
 events.visibilitychange();assert.equal(timers.size,1);
 ctx.unsupported=true;[...timers.values()][0]();assert.equal(timers.size,0);
});
test("calendar timer pauses and refreshes immediately on resume",()=>{
 const {ctx,doc,timers,events}=harness();let calls=0;ctx.klkRefreshCalendarLabels=()=>calls++;
 vm.runInNewContext(html.match(/let klkCalendarTimer=null;[\s\S]*?\nklkSyncCalendarTimer\(\);/)[0],ctx);
 assert.equal(calls,1);assert.equal(timers.size,1);
 doc.hidden=true;events.visibilitychange();assert.equal(timers.size,0);
 doc.hidden=false;events.visibilitychange();assert.equal(calls,2);assert.equal(timers.size,1);
});
test("idle peer animation never traverses history; a newer message suppresses animation",()=>{
 const code=html.match(/function klkRenderPeerAnimation\(\)\{[\s\S]*?\n\}/)[0];
 const kindCode=html.match(/function klkPeerAnimationKind\(data,now,newest=0\)\{[^\n]+\}/)[0];
 let traversals=0;const bubble={isConnected:false,dataset:{},setAttribute(){},remove(){this.isConnected=false;this.parentNode=null;}};
 const pane={append(x){x.isConnected=true;x.parentNode=this;}};
 const ctx={document:{hidden:false,getElementById:id=>id==="messages"?pane:{classList:{contains:()=>true}}},window:{klkMessageRecords:{values(){traversals++;return [{conversationId:"c",data:{uid:"p",createdAt:{toMillis:()=>Date.now()+100}}}];}}},activeConversationId:"c",renderedMessagesConversationId:"c",activeConversationPeerUid:"p",klkPeerActivityState:null,klkActivityBubble:bubble,klkScheduleLatest(){}};
 vm.createContext(ctx);vm.runInContext(kindCode+"\n"+code,ctx);
 vm.runInContext("klkRenderPeerAnimation()",ctx);assert.equal(traversals,0);
 ctx.klkPeerActivityState={kind:"typing",updatedAt:{toMillis:()=>Date.now()-10}};
 vm.runInContext("klkRenderPeerAnimation()",ctx);assert.equal(traversals,1);assert.equal(bubble.isConnected,false);
 ctx.document.hidden=true;vm.runInContext("klkRenderPeerAnimation()",ctx);assert.equal(traversals,1);
});
test("wallpaper pause is visibility-scoped and precache matches HTML",()=>{
 assert.match(css,/html\.klk-document-hidden\[data-live-wallpaper\][^\n]+animation-play-state: paused/);
 assert.match(html,/classList\.toggle\("klk-document-hidden",document\.hidden\)/);
 assert.match(html,/klk-live-wallpapers\.css\?v=3/);assert.match(sw,/klk-live-wallpapers\.css\?v=3/);
});

test("Android update polling stops in the background and resumes with one timer",()=>{
 const {ctx,doc,timers,events}=harness();
 let checks=0;
 ctx.window.setInterval=ctx.setInterval;
 ctx.check=async()=>{checks++;};
 ctx.applyIfSafe=()=>{};
 const fragment=html.match(/let updateTimer=null;[\s\S]*?\n  syncUpdateTimer\(\);/)[0];
 vm.runInNewContext(fragment,ctx);
 assert.equal(timers.size,1);
 [...timers.values()][0]();
 assert.equal(checks,1);
 doc.hidden=true;
 events.visibilitychange();
 assert.equal(timers.size,0);
 doc.hidden=false;
 events.visibilitychange();
 events.visibilitychange();
 assert.equal(timers.size,1);
});
