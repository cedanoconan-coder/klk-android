import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {drainDurableSends,dispatchDurableText} from "../durable-sends.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const fixture=()=>{
 const held=new Set();let valid=true;
 const rows=new Map([["m1",{uid:"owner",cid:"owner__peer",mid:"m1"}],["m2",{uid:"owner",cid:"owner__private",mid:"m2"}]]);
 const reads=[],sent=[],removed=[];
 const store={list:async uid=>Array.from(rows.values()).filter(x=>x.uid===uid),read:async(uid,cid,mid)=>{reads.push(mid);return rows.get(mid)},remove:async(uid,cid,mid)=>{removed.push(mid);rows.delete(mid);}};
 const locks={async request(name,opts,fn){
  assert.equal(opts.ifAvailable,true);
  if(name==="klk-durable-sends:owner"){assert.equal(opts.mode,"shared");return fn({});}
  assert.ok(name==="klk-durable-sweep:owner"||name.startsWith('klk-durable-row:["owner",'));
  assert.equal(opts.mode,"exclusive");
  if(held.has(name))return fn(null);
  held.add(name);try{return await fn({});}finally{held.delete(name);}
 }};
 const args={store,uid:"owner",locks,valid:()=>valid,eligible:r=>r.mid!=="m2",send:async d=>{sent.push(d.mid);return "confirmed";}};
 return {rows,reads,sent,removed,args,setValid:v=>{valid=v;}};
};
test("offline or locked sessions do not decrypt or publish; private chats stay unopened",async()=>{
 const f=fixture();f.setValid(false);assert.equal(await drainDurableSends(f.args),false);assert.deepEqual(f.reads,[]);
 f.setValid(true);await drainDurableSends(f.args);
 assert.deepEqual(f.reads,["m1"]);assert.deepEqual(f.sent,["m1"]);assert.deepEqual(f.removed,["m1"]);assert.ok(f.rows.has("m2"));
});
test("concurrent drains and lost confirmations keep one stable pending message",async()=>{
 const f=fixture();let attempts=0;
 f.args.send=async d=>{assert.equal(d.mid,"m1");attempts++;await new Promise(r=>setTimeout(r,10));if(attempts===1)throw Error("confirmation lost");return "confirmed";};
 await Promise.all([drainDurableSends(f.args),drainDurableSends(f.args)]);
 assert.equal(attempts,1);assert.ok(f.rows.has("m1"));
 await drainDurableSends(f.args);assert.equal(attempts,2);assert.equal(f.rows.has("m1"),false);
});
test("normal sends persist before clearing the text or acknowledging a voice draft",()=>{
 const text=html.slice(html.indexOf('$("send").onclick = async () => {'),html.indexOf("// Fondos guardados por conversación"));
 assert.ok(text.indexOf("await klkDurableQueue")>=0);
 assert.ok(text.indexOf("await klkDurableQueue")<text.indexOf('input.value=""'));
 const media=html.slice(html.indexOf("async function uploadMedia("),html.indexOf('$("pickPhoto").onclick'));
 assert.match(media,/if\(!viewOnce&&klkDurableSupported\(\)\)/);
 assert.match(media,/await klkDurableQueue\([\s\S]*?void klkDispatchNewDurableSend\(user,conversationId,messageRef.id,true\);\s*return messageRef.id/);
});
test("replay reserves the exact encrypted envelope before transactional publication",()=>{
 const src=html.slice(html.indexOf("async function klkPublishDurableDraft"),html.indexOf("function klkScheduleDurableSends"));
 assert.match(src,/ref.get\(\{source:"server"\}\)/);
 assert.ok(src.indexOf("await store.stage")<src.indexOf("await expiry.publishEncryptedMedia"));
 assert.match(src,/if\(existing\?\.exists\)\{if\(!matches\(existing.data\(\)\)\)throw Error/);
 assert.match(src,/initialHours:meta.hours/);
 assert.match(src,/if\(meta.hours&&Date.now\(\)>=at\+meta.hours\*3600000\)return "expired"/);
});

test("new text wakes a running durable queue instead of waiting for the periodic retry",()=>{
 const src=html.slice(html.indexOf("function klkScheduleDurableSends"),html.indexOf('window.addEventListener("online",()=>klkScheduleDurableSends())'));
 assert.match(src,/if\(klkDurableRunning&&delay===0\)\{klkDurableWake=true;return;\}/);
 assert.match(src,/finally\{\s*klkDurableRunning=false;\s*if\(klkDurableWake\)\{klkDurableWake=false;klkScheduleDurableSends\(\);\}/);
});
test("independent server-side privacy checks run together and remain mandatory",()=>{
 const src=html.slice(html.indexOf("async function klkPublishDurableDraft"),html.indexOf("function klkScheduleDurableSends"));
 assert.match(src,/const \[membership,blocked,expiry,currentSettings\]=await Promise\.all/);
 assert.match(src,/if\(!membership.exists/);
 assert.match(src,/if\(blocked.exists\)throw Error/);
 assert.ok(src.indexOf("if(blocked.exists)")<src.indexOf("engine.encryptRoomContent"));
});
test("optimistic online text does not pretend to be delivered",()=>{
 const src=html.slice(html.indexOf("function klkShowOptimisticText"),html.indexOf("const klkPendingMedia="));
 assert.match(src,/klkSetMessageReceipt\(tick,true\)/);
 assert.doesNotMatch(src,/✓|klkSetMessageReceipt\(tick,false\)/);
 const a=html.indexOf("function klkSetMessageReceipt("),b=html.indexOf("function klkShowOptimisticText(",a);
 assert.ok(a>=0&&b>a);
 const exercise=new Function("online",html.slice(a,b)+src+`
 const make=()=>({dataset:{},classList:{toggle(){}},children:[],isConnected:true,textContent:"",appendChild(n){this.children.push(n)},append(...n){this.children.push(...n)},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]}});
 const pane=make(),timers=[];
 const document={createElement:make},navigator={onLine:online},activeConversationId="room",formatMessageTime=()=>"",klkStampMessageDate=()=>{},$=()=>pane,klkSyncMessageDates=()=>{},klkKeepLatest=()=>{},klkScheduleLatest=()=>{},setTimeout=(fn,ms)=>timers.push({fn,ms});
 const item=klkShowOptimisticText("room","hello",123),tick=item.children[1].children[1];
 return {tick,timers};
 `);
 const offline=exercise(false);assert.equal(offline.tick.textContent,"◷");assert.equal(offline.timers.length,0);
 const online=exercise(true);assert.equal(online.tick.textContent,"◷");assert.equal(online.tick["aria-label"],"Pendiente");assert.equal(online.timers.length,0);
});

test("fresh durable drafts avoid an unnecessary server lookup and reuse verified membership",()=>{
 const src=html.slice(html.indexOf("async function klkPublishDurableDraft"),html.indexOf("function klkScheduleDurableSends"));
 assert.match(src,/const existing=meta\.stage\?await/);
 assert.match(src,/klkPrepareDmE2EE\(cid,\{serverMembership:membership,syncInbox:false\}\)/);
 assert.ok(src.indexOf("await store.stage")<src.indexOf("await expiry.publishEncryptedMedia"));
});

test("fresh permanent text waits for Firebase before showing the first check",()=>{
 const src=html.slice(html.indexOf("async function klkPublishDurableDraft"),html.indexOf("function klkScheduleDurableSends"));
 const fast=src.indexOf('if(fresh&&meta.kind==="text"&&meta.hours===0&&hours===0)');
 assert.ok(fast>src.indexOf("await store.stage"));
 const path=src.slice(fast,src.indexOf("const created=await expiry.publishEncryptedMedia"));
 assert.match(path,/await klkHistoryWithTimeout\(ref\.set[\s\S]*?check\(\);[\s\S]*?klkConfirmPendingMedia\(mid\)/);
 assert.match(src,/if\(existing\?\.metadata\.hasPendingWrites\)throw Error/);
});

test("open chat notifications are deferred until the incoming bubble is painted",()=>{
 const list=html.slice(html.indexOf("function syncConversationListeners"),html.indexOf("function renderRequests"));
 assert.match(list,/!klkRoomVisible\(id\)&&!klkIsPrivateChat\(uid\)/);
 const start=html.indexOf("function loadMessages");
 const end=html.indexOf("async function klkGetShareLocation",start);
 assert.ok(start>=0&&end>start);
 const room=html.slice(start,end);
 assert.match(room,/pendingRoomAlerts\.add\(change\.doc\.id\)/);
 assert.match(room,/slot\.replaceWith\(renderedMessages\);if\(receiptReady\)\{alertRenderedMessage\(doc\)/);
 const alert=room.slice(room.indexOf("function alertRenderedMessage"),room.indexOf("function acknowledgeRenderedMessage"));
 const frames=[],sounds=[],pending=new Set(["m1","m2","m3","m4"]);
 let visible=true,muted=false,owner="owner",nodes=[];
 const notify=new Function("pendingRoomAlerts","klkRoomVisible","klkIsPrivateChat","klkIsChatMuted","auth","readOwner","requestAnimationFrame","loadEpoch","klkMessagesLoadEpoch","conversationId","pane","window","activeConversationPeerUid",alert+";return alertRenderedMessage;")(pending,()=>visible,()=>false,()=>muted,{get currentUser(){return {uid:owner}}},"owner",fn=>frames.push(fn),1,1,"chat",{querySelectorAll:()=>nodes},{klkPlayNotificationSound:()=>sounds.push("played")},"peer");
 notify({id:"m1"});assert.equal(sounds.length,0);
 nodes=[{dataset:{messageId:"m1"},hidden:false}];frames.shift()();assert.equal(sounds.length,0);frames.shift()();assert.equal(sounds.length,1);
 notify({id:"m1"});assert.equal(frames.length,0);
 notify({id:"m2"});visible=false;frames.shift()();frames.shift()();assert.equal(sounds.length,1);
 visible=true;muted=true;nodes=[{dataset:{messageId:"m3"},hidden:false}];notify({id:"m3"});frames.shift()();frames.shift()();assert.equal(sounds.length,1,"muted chat remains silent after rendering");
 muted=false;nodes=[{dataset:{messageId:"m4"},hidden:false}];notify({id:"m4"});frames.shift()();frames.shift()();assert.equal(sounds.length,2,"unmuted chat resumes normal sound");
});
test("room reconciliation keeps pending local bubbles attached",()=>{
 const src=html.slice(html.indexOf("function klkReconcileRoomNodes"),html.indexOf("function klkMessageContentFingerprint"));
 assert.match(src,/const keep=new Set\(\[\.\.\.desired,\.\.\.pendingNodes\]\)/);
 assert.ok(src.indexOf("const keep=")<src.indexOf("node.remove()"));
 assert.match(html,/const pendingNodes=\[\.\.\.klkPendingMedia\.values\(\)\]\.filter/);
 assert.match(html,/klkReconcileRoomNodes\(pane,desiredNodes,pendingNodes\)/);
});

test("a new text skips an older stalled upload, without a second list or duplicate",async()=>{
 const f=fixture(),events=[];let resume;
 const gate=new Promise(resolve=>{resume=resolve;});
 f.args.send=async d=>{events.push(d.mid);if(d.mid==="m1")await gate;return "confirmed";};
 const sweep=drainDurableSends(f.args);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(events,["m1"]);
 f.args.store.list=()=>{throw Error("direct dispatch should never scan the backlog");};
 const row={uid:"owner",cid:"owner__peer",mid:"m3"};f.rows.set(row.mid,row);
 await Promise.all([dispatchDurableText(f.args,row),dispatchDurableText(f.args,row)]);
 assert.deepEqual(events,["m1","m3"]);assert.deepEqual(f.removed,["m3"]);
 resume();await sweep;assert.deepEqual(f.removed,["m3","m1"]);
});
test("a retry sweep cannot republish a new text waiting for confirmation",async()=>{
 const f=fixture(),row=f.rows.get("m1");let release;
 const waiting=new Promise(resolve=>{release=resolve;});
 f.args.send=async d=>{f.sent.push(d.mid);await waiting;return "confirmed";};
 const first=dispatchDurableText(f.args,row);
 await drainDurableSends(f.args);
 assert.deepEqual(f.sent,["m1"]);assert.deepEqual(f.removed,[]);
 release();await first;assert.deepEqual(f.removed,["m1"]);
 await dispatchDurableText(f.args,row);assert.deepEqual(f.sent,["m1"]);
});
test("direct text respects account, privacy, offline mode and failed acknowledgements",async()=>{
 const f=fixture(),row=f.rows.get("m1");
 f.setValid(false);await dispatchDurableText(f.args,row);f.setValid(true);
 await dispatchDurableText(f.args,{...row,uid:"other"});
 await dispatchDurableText(f.args,f.rows.get("m2"));
 assert.deepEqual(f.reads,[]);
 f.args.send=async()=>{throw Error("timeout");};
 await assert.rejects(dispatchDurableText(f.args,row),/timeout/);
 assert.ok(f.rows.has(row.mid));assert.deepEqual(f.removed,[]);
 const read=f.args.store.read;
 f.args.store.read=async(...args)=>{f.setValid(false);return read(...args);};
 assert.equal(await dispatchDurableText(f.args,row),false);
 assert.ok(f.rows.has(row.mid));
});
test("the composer targets the persisted ID even during a recovery sweep",()=>{
 const src=html.slice(html.indexOf('$("send").onclick = async () => {'),html.indexOf("// Fondos guardados por conversación"));
 assert.match(src,/await klkDurableQueue[\s\S]+void klkDispatchNewDurableSend\(user,cid,mid\)/);
 assert.doesNotMatch(src,/klkDurableRunning|klkScheduleDurableSends/);
});

test("layout notices are counted separately and application errors retain a safe reference",()=>{
 const start=html.indexOf("  function technicalReference("),end=html.indexOf("  window.addEventListener(\"unhandledrejection\"",start);
 let handle;
 const window={addEventListener:(name,handler)=>{if(name==="error")handle=handler;}};
 const source=html.slice(start,end);
 const ref=new Function("window","location","document",source+";return technicalReference;")(window,new URL("https://localhost/"),{getElementById:()=>null});
 handle({message:"ResizeObserver loop completed with undelivered notifications."});
 assert.equal(window.klkLayoutWarnings(),1);
 const trace={name:"TypeError",stack:"at foo (https://localhost/index.html?secret=foo:14:8)"};
 assert.equal(ref("Ejecución",trace,"https://other.example/test.js",9,12),"Ejecución · TypeError · index.html:14:8");
 assert.equal(ref("Ejecución",null),"Ejecución · Error · Aplicación · evento del navegador");
});
