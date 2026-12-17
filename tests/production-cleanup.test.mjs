import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const html=read("index.html");
test("experimental payment and NFC UI and runtime are absent",()=>{
 assert.doesNotMatch(html,/klkAdminPayments|klkPaymentPilot|klk-private-payments-demo|KlkNfcDemo|klk-demo-nfc/);
});
test("production Android workflows exclude native experimental NFC",()=>{
 for(const file of [".github/workflows/android-apk.yml",".github/workflows/android-release.yml"]) assert.doesNotMatch(read(file),/inject-nfc-demo/);
 assert.match(read("scripts/verify-release-apk.sh"),/assert not any\(p.get\('classpath'\)=='com.klk.familia.KlkNfcDemoPlugin'/);
});
test("login animation is bounded and core feature entry points remain",()=>{
 assert.match(html,/animation:klkThumbBounce 1\.8s ease-in-out 2[;}]/);
 assert.doesNotMatch(html,/animation:klkThumbBounce[^;}]*infinite/);
 for(const id of ["chatsPanel","callsPanel","updatesPanel","klkDataPanel","recordAudio","messages"]) assert.ok(html.includes('id="'+id+'"'),id);
 assert.ok(html.includes("qr-contacts.js"));
 assert.ok(html.includes("klkPublishDurableDraft"));
 assert.ok(html.includes("klkRunRoomTextAndMedia"));
});

test("successful message deletion is silent but failures are visible",async()=>{
 const start=html.indexOf(" async function deleteSelected(){\n  const items=ordered();");
 const end=html.indexOf(" async function forwardSelected(){",start);
 assert.ok(start>=0&&end>start);
 const source=html.slice(start,end);
 const status={textContent:""},writes=[];
 const owner={uid:"owner"};
 const items=[{data:{uid:"owner"},ref:{delete:async()=>writes.push("delete")}},
 {data:{uid:"peer"},ref:{update:async value=>writes.push(value.deletedFor)}}];
 let cancelled=0;
 const run=new Function("ordered","auth","klkChooseDeleteMode","firebase","document","cancel",source+";return deleteSelected;")(
 ()=>items,{currentUser:owner},async()=>"all",{firestore:{FieldValue:{arrayUnion:uid=>uid}}},{getElementById:()=>status},()=>cancelled++);
 await run();
 assert.deepEqual(writes,["delete","owner"]);assert.equal(status.textContent,"");assert.equal(cancelled,1);
 items[0].ref.delete=async()=>{throw Error("sin conexión")};
 await run();
 assert.match(status.textContent,/No se pudieron eliminar todos los mensajes/);assert.equal(cancelled,1);
});

test("chat list coalesces hidden changes and repaints once on foreground",()=>{
 const start=html.indexOf("let conversationRenderDebounce=null,klkConversationRenderDeferred=false;");
 const end=html.indexOf("function renderConversations() {",start);
 assert.ok(start>=0&&end>start);
 const events={},doc={hidden:false,addEventListener:(name,fn)=>events[name]=fn};
 let calls=0,seq=0;const timers=new Map();
 const schedule=new Function("document","setTimeout","clearTimeout","renderConversations",html.slice(start,end)+";return scheduleConversationRender;")(doc,fn=>{timers.set(++seq,fn);return seq;},id=>timers.delete(id),()=>calls++);
 schedule();schedule();assert.equal(timers.size,1);
 doc.hidden=true;events.visibilitychange();assert.equal(timers.size,0);
 schedule();schedule();assert.equal(timers.size,0);assert.equal(calls,0);
 doc.hidden=false;events.visibilitychange();events.visibilitychange();assert.equal(calls,1);
});
test("secondary call history sleeps after grace and resumes without changing incoming call listener",()=>{
 const code=read("calls.js");
 const start=code.indexOf(" let callHistoryIdleTimer=null;"),end=code.indexOf(" if(callHome)new MutationObserver",start);
 assert.ok(start>=0&&end>start);
 const events={},doc={hidden:false,addEventListener:(name,fn)=>events[name]=fn},home={dataset:{klkTab:"calls"}};
 let seq=0,stops=0,watches=0;const timers=new Map();
 new Function("document","callHome","setTimeout","clearTimeout","watch","stop", "let currentUid='owner',callHistoryOwner=null;function watchCallHistory(uid){callHistoryOwner=uid;watch()}function stopCallHistory(){callHistoryOwner=null;stop()}function renderCallContacts(){}function hydrateCallHistoryProfiles(){}"+code.slice(start,end))(doc,home,(fn,delay)=>{assert.equal(delay,30000);timers.set(++seq,fn);return seq;},id=>timers.delete(id),()=>watches++,()=>stops++);
 events.visibilitychange();assert.equal(watches,1);
 doc.hidden=true;events.visibilitychange();assert.equal(timers.size,1);
 doc.hidden=false;events.visibilitychange();assert.equal(timers.size,0);assert.equal(stops,0);
 doc.hidden=true;events.visibilitychange();const [id,fn]=[...timers][0];timers.delete(id);fn();assert.equal(stops,1);
 doc.hidden=false;events.visibilitychange();assert.equal(watches,3);
 assert.match(code,/listenIncoming\(user\.uid\)/);
});
test("room snapshots defer rendering in background but retain authorization invalidations",()=>{
 const capture=html.indexOf("if(!localRetry){lastRoomSnapshot=snapshot;");
 const deferred=html.indexOf("if(document.hidden){klkRoomRenderDeferred=true;return;}",capture);
 const paint=html.indexOf("const chronologicalDocs=klkSortRoomDocs(snapshot.docs);",deferred);
 assert.ok(capture>=0&&deferred>capture&&paint>deferred);
 assert.match(html,/klkRoomRenderDeferred=false;localRetryCount=0;void renderRoomSnapshot\(lastRoomSnapshot,true\)/);
 assert.match(html,/if\(klkPeerPresenceRefreshTimer!==null\)\{clearInterval\(klkPeerPresenceRefreshTimer\);klkPeerPresenceRefreshTimer=null;\}/);
});

test("presence heartbeat is less frequent and metadata-only profile updates do not repaint",()=>{
 assert.match(html,/klkPresenceInterval=setInterval\(pulse,40000\)/);
 const start=html.indexOf("function klkWatchChatProfile("),end=html.indexOf("let conversationListenersOwnerUid",start);
 assert.ok(start>=0&&end>start);
 const code=html.slice(start,end);
 const profile={displayName:"Contacto",photoPath:"avatars/one"};
 let paints=0,grants=0,onSnapshot,onError,forgot=0;
 const entry={},subscriptions=new Map([["chat",entry]]);
 const db={collection:()=>({doc:()=>({onSnapshot:(opts,cb,err)=>{onSnapshot=cb;onError=err;return()=>{};}})})};
 const watch=new Function("auth","conversationSubscriptions","window","conversationCache","db","klkProfileGrant","klkForgetOfflineAvatar","activeConversationId",code+";return klkWatchChatProfile;")({currentUser:{uid:"owner"}},subscriptions,{klkRefreshCallContacts:()=>paints++},new Map(),db,()=>{grants++;},()=>forgot++,null);
 watch("chat","peer",entry,"owner");
 const event=p=>({metadata:{fromCache:false},exists:!!p,data:()=>p});
 onSnapshot(event(profile));onSnapshot(event({...profile}));assert.equal(paints,1);assert.equal(grants,2);
 onSnapshot(event({...profile,displayName:"Nuevo"}));assert.equal(paints,2);
 onError({code:"permission-denied"});assert.equal(entry.profile,null);assert.equal(forgot,1);assert.equal(paints,3);
});
test("cipher memory reuses disk hits and keeps exact byte accounting and size bound",()=>{
 const start=html.indexOf("function klkRememberCipherMemory("),end=html.indexOf("function klkClearCipherCache",start);
 assert.ok(start>=0&&end>start);
 const state=new Function("const klkCipherCache=new Map(),KLK_CIPHER_CACHE_LIMIT=10;let klkCipherBytes=0;"+html.slice(start,end)+";return {put:klkRememberCipherMemory,cache:klkCipherCache,bytes:()=>klkCipherBytes};")();
 state.put("a",{size:4});state.put("a",{size:5});assert.equal(state.bytes(),5);
 state.put("b",{size:6});assert.equal(state.bytes(),6);assert.equal(state.cache.has("a"),false);
 state.put("c",{size:11});assert.equal(state.bytes(),6);assert.equal(state.cache.has("c"),false);
 assert.match(html,/if\(disk\)\{klkRememberCipherMemory\(key,disk\)/);
});
test("preview ignores only settled metadata repeats and preserves expiry and changes",()=>{
 const start=html.indexOf("const settled=!messages.metadata.fromCache"),end=html.indexOf("    const newest=",start);
 assert.ok(start>=0&&end>start);
 const code=html.slice(start,end),entry={messagesInitialized:true};
 const run=new Function("messages","changes","entry","conversationCache","id","Date",code+";return true;");
 let now=100;
 const docs=[{data:()=>({expiresAt:{toMillis:()=>200}})}];
 const invoke=(pending=false,changes=[],fromCache=false)=>run({metadata:{fromCache,hasPendingWrites:pending},docs},changes,entry,new Map([["chat",{}]]),"chat",{now:()=>now});
 assert.equal(invoke(),true);assert.equal(invoke(),undefined);
 assert.equal(invoke(true),true);assert.equal(invoke(),true);
 assert.equal(invoke(false,[{}]),true);now=201;assert.equal(invoke(),true);
});
