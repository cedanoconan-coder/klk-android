import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {drainDurableSends} from "../durable-sends.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const fixture=()=>{
 let held=false,valid=true;
 const rows=new Map([["m1",{uid:"owner",cid:"owner__peer",mid:"m1"}],["m2",{uid:"owner",cid:"owner__private",mid:"m2"}]]);
 const reads=[],sent=[],removed=[];
 const store={list:async uid=>Array.from(rows.values()).filter(x=>x.uid===uid),read:async(uid,cid,mid)=>{reads.push(mid);return rows.get(mid)},remove:async(uid,cid,mid)=>{removed.push(mid);rows.delete(mid);}};
 const locks={async request(name,opts,fn){assert.equal(name,"klk-durable-sends:owner");assert.equal(opts.ifAvailable,true);if(held)return fn(null);held=true;try{return await fn({});}finally{held=false;}}};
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
 assert.match(media,/await klkDurableQueue\([\s\S]*?klkScheduleDurableSends\(\);\s*return messageRef.id/);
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
 assert.match(src,/aria-label","Pendiente"/);
 assert.match(src,/if\(!navigator\.onLine\)klkSetMessageReceipt\(tick,true\)/);
 assert.match(src,/setTimeout\([\s\S]*?,500\)/);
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
 const online=exercise(true);assert.equal(online.tick.textContent,"");assert.equal(online.timers[0].ms,500);
 online.timers[0].fn();assert.equal(online.tick.textContent,"◷");assert.equal(online.tick["aria-label"],"Pendiente");
});

test("fresh durable drafts avoid an unnecessary server lookup and reuse verified membership",()=>{
 const src=html.slice(html.indexOf("async function klkPublishDurableDraft"),html.indexOf("function klkScheduleDurableSends"));
 assert.match(src,/const existing=meta\.stage\?await/);
 assert.match(src,/klkPrepareDmE2EE\(cid,\{serverMembership:membership,syncInbox:false\}\)/);
 assert.match(src,/if\(!membership.exists/);
 assert.match(src,/if\(blocked.exists\)throw Error/);
 assert.match(src,/engine.encryptRoomContent/);
 assert.match(src,/engine.encryptAttachment/);
 assert.ok(src.indexOf("await store.stage")<src.indexOf("await expiry.publishEncryptedMedia"));
});

test("open chat notifications are deferred until the incoming bubble is painted",()=>{
 const list=html.slice(html.indexOf("function syncConversationListeners"),html.indexOf("function renderRequests"));
 assert.match(list,/!klkRoomVisible\(id\)&&!klkIsPrivateChat\(uid\)/);
 const room=html.slice(html.indexOf("function loadMessages"),html.indexOf("function loadMessages")+50000);
 assert.match(room,/pendingRoomAlerts\.add\(change\.doc\.id\)/);
 assert.match(room,/slot\.replaceWith\(renderedMessages\);if\(receiptReady\)\{alertRenderedMessage\(doc\)/);
 const alert=room.slice(room.indexOf("function alertRenderedMessage"),room.indexOf("function acknowledgeRenderedMessage"));
 const frames=[],sounds=[],pending=new Set(["m1","m2"]);
 let visible=true,owner="owner",nodes=[];
 const notify=new Function("pendingRoomAlerts","klkRoomVisible","klkIsPrivateChat","auth","readOwner","requestAnimationFrame","loadEpoch","klkMessagesLoadEpoch","conversationId","pane","window","activeConversationPeerUid",alert+";return alertRenderedMessage;")(pending,()=>visible,()=>false,{get currentUser(){return {uid:owner}}},"owner",fn=>frames.push(fn),1,1,"chat",{querySelectorAll:()=>nodes},{klkPlayNotificationSound:()=>sounds.push("played")},"peer");
 notify({id:"m1"});assert.equal(sounds.length,0);
 nodes=[{dataset:{messageId:"m1"},hidden:false}];frames.shift()();assert.equal(sounds.length,0);frames.shift()();assert.equal(sounds.length,1);
 notify({id:"m1"});assert.equal(frames.length,0);
 notify({id:"m2"});visible=false;frames.shift()();frames.shift()();assert.equal(sounds.length,1);
});
test("room reconciliation keeps pending local bubbles attached",()=>{
 const src=html.slice(html.indexOf("function klkReconcileRoomNodes"),html.indexOf("function klkMessageContentFingerprint"));
 assert.match(src,/const keep=new Set\(\[\.\.\.desired,\.\.\.pendingNodes\]\)/);
 assert.ok(src.indexOf("const keep=")<src.indexOf("node.remove()"));
 assert.match(html,/const pendingNodes=\[\.\.\.klkPendingMedia\.values\(\)\]\.filter/);
 assert.match(html,/klkReconcileRoomNodes\(pane,desiredNodes,pendingNodes\)/);
});

test("quota exhaustion stops the entire drain and preserves all pending messages",async()=>{
 const f=fixture();f.args.eligible=()=>true;
 f.args.send=async d=>{f.sent.push(d.mid);throw Object.assign(Error("quota"),{code:"firestore/resource-exhausted"});};
 await assert.rejects(drainDurableSends(f.args),e=>e.code==="firestore/resource-exhausted");
 assert.deepEqual(f.sent,["m1"]);assert.equal(f.rows.size,2);assert.deepEqual(f.removed,[]);
 f.args.send=async d=>{f.sent.push(d.mid);return "confirmed";};
 await drainDurableSends(f.args);assert.equal(f.rows.size,0);
});
test("quota cooldown applies to timers and new send wakeups",()=>{
 assert.match(html,/delay=Math\.max\(delay,\(klkDurableQuotaUntil\.get\(uid\)\|\|0\)-Date\.now\(\)\)/);
 assert.match(html,/klkDurableQuotaUntil\.set\(uid,Date\.now\(\)\+60000\)/);
});

test("confirmed reads update only their own conversation and preserve unread messages",()=>{
 const start=html.indexOf("function klkListReadConfirmed("),end=html.indexOf("function klkChatPrefs(",start);
 assert.ok(start>=0&&end>start);
 const owner={uid:"owner"},auth={currentUser:owner},entry={},other={};
 const conversationSubscriptions=new Map([["room",entry],["other",other]]);
 const unreadIds=new Set(["seen","unavailable","new"]);
 const cached={unreadIds,unreadCount:3},otherCached={unreadIds:new Set(["seen"]),unreadCount:1};
 const conversationCache=new Map([["room",cached],["other",otherCached]]);
 let renders=0;
 const exercise=new Function("auth","conversationListenersOwnerUid","conversationSubscriptions","conversationCache","scheduleConversationRender",html.slice(start,end)+";return {klkListReadConfirmed,klkConfirmListRead};");
 const api=exercise(auth,"owner",conversationSubscriptions,conversationCache,()=>renders++);
 api.klkConfirmListRead("room",owner,"seen");
 assert.equal(cached.unreadCount,2);assert.deepEqual([...cached.unreadIds],["unavailable","new"]);
 assert.equal(otherCached.unreadCount,1);assert.equal(renders,1);
 assert.equal(api.klkListReadConfirmed("room","owner","seen"),true);
 assert.equal(api.klkListReadConfirmed("room","other","seen"),false);
 api.klkConfirmListRead("room",owner,"seen");assert.equal(renders,1);
 auth.currentUser={uid:"replacement"};
 api.klkConfirmListRead("room",owner,"new");assert.equal(cached.unreadCount,2);
});
test("read badges use confirmed receipts and do not acknowledge hidden or failed bubbles",()=>{
 assert.match(html,/!klkListReadConfirmed\(id,user.uid,doc.id\)/);
 assert.match(html,/!item.hidden&&!item.dataset.klkMediaFailed/);
 assert.match(html,/\.then\(\(\)=>\{\s*klkConfirmListRead\(conversationId,roomOwner,doc.id\)/);
 assert.match(html,/readRetryAttempt>=3/);
});

test("recent encrypted attachments start without waiting for older text",async()=>{
 const start=html.indexOf("function klkRoomHasAttachment("),end=html.indexOf("// Only ciphertext transfers",start);
 assert.ok(start>=0&&end>start);
 const run=new Function(html.slice(start,end)+";return klkRunRoomTextAndMedia;")();
 const docs=[{id:"old",data:()=>({type:"text"})},{id:"photo",data:()=>({type:"encrypted",attachmentStoragePath:"dm/test/photo"})},{id:"text2",data:()=>({type:"text"})}];
 const started=[];let release;
 const gate=new Promise(resolve=>release=resolve);
 const work=run(docs,async d=>{started.push(d.id);if(d.id==="old")await gate;},()=>true);
 try{await Promise.resolve();assert.deepEqual(started,["old","photo"]);}finally{release();}
 await work;assert.deepEqual(started,["old","photo","text2"]);
});
test("obsolete decrypt retries stop before additional crypto and inbox operations",()=>{
 const start=html.indexOf("for(let attempt=0;attempt<4;attempt++){",html.indexOf("const renderOneRoomDoc"));
 assert.ok(start>=0);
 const src=html.slice(start,html.indexOf("if(lastDecryptError)throw lastDecryptError;",start));
 assert.match(src,/for\(let attempt=0;attempt<4;attempt\+\+\)\{\s*if\(!current\(\)\)return;/);
 assert.match(src,/catch\(error\)\{\s*if\(!current\(\)\)return;/);
 assert.match(src,/await klkHistoryWithTimeout\(klkSyncHistoryInbox\(engine,scope\),15000\);\s*if\(!current\(\)\)return;/);
});
