import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const engine=readFileSync(new URL("../e2ee-crypto-engine.js",import.meta.url),"utf8");
test("files outside Android automatic caching can still be opened explicitly",()=>{
 const a=html.indexOf("const attachmentMeta=decoded.payload"),b=html.indexOf("const transferOptions=",a);
 assert.ok(a>=0&&b>a);
 assert.match(html.slice(a,b),/!klkExplicitMediaRequests\.has\(requestKey\)/);
 assert.match(html.slice(a,b),/klkDeferredAttachment:true/);
 assert.match(html,/klkExplicitMediaRequests\.add\(key\)/);
});
test("small video thumbnail is encrypted inside the key envelope",()=>{
 const a=engine.indexOf("const thumbnail=await klkEncryptedVideoThumbnail"),b=engine.indexOf("return {",a);
 assert.match(engine.slice(a,b),/\.\.\.\(thumbnail\?\{thumbnail\}:\{\}\)/);
 assert.match(engine,/thumbnail\.length<=9000/);
 assert.match(html,/data:image\\\/jpeg;base64/);
});

test("recorded voice notes use the inline player and reuse the authorized local file",()=>{
 const a=html.indexOf("const attachmentMeta=decoded.payload"),b=html.indexOf("const transferOptions=",a);
 const block=html.slice(a,b);
 assert.match(block,/const isVoiceNote=deferredMime\.startsWith\("audio\/"\)/);
 assert.match(block,/data\.uid===auth\.currentUser\?\.uid&&localVoice\?\.uid===data\.uid&&localVoice\.conversationId===conversationId/);
 assert.match(block,/URL\.createObjectURL\(localVoice\.file\)/);
 assert.match(block,/else if\(!isVoiceNote&&!deferredMime\.startsWith/);
 assert.match(html,/klkCreateVoicePlayer\(url,data\.uid,conversationId,data\.duration,data\.fileName\)/);
});
test("confirmation preserves every sender preview until a rendered replacement exists",()=>{
 const a=html.indexOf("function klkConfirmPendingMedia("),b=html.indexOf("function klkRestorePendingMedia(",a);
 const x=html.indexOf("function klkSetMessageReceipt("),y=html.indexOf("function klkShowOptimisticText(",x);
 assert.ok(a>=0&&b>a&&x>=0&&y>x);
 const entries=new Map();
 const confirm=new Function("klkPendingMedia",html.slice(x,y)+html.slice(a,b)+";return klkConfirmPendingMedia;")(entries);
 const tick=()=>({dataset:{},classList:{toggle(){}},textContent:"◷",setAttribute(key,value){this[key]=value;}});
 for(const type of ["audio","file","image","text"])entries.set(type,{...(type==="text"?{}:{type}),tick:tick()});
 for(const type of ["audio","file","image","text"]){confirm(type);assert.equal(entries.has(type),true);assert.equal(entries.get(type).tick.textContent,"✓");assert.equal(entries.get(type).tick["aria-label"],"Enviado");}
 assert.match(html,/if\(rendered.has\(id\)\)\{klkDropPendingMedia\(id\);continue;\}/);
 assert.match(html,/if\(result==="confirmed"\)klkConfirmPendingMedia\(row\.mid\)/);
 assert.match(html,/onConfirmed:r=>klkConfirmPendingMedia\(r\.messageId\)/);
});

test("media reception keeps chronological anchors invisible until final content or explicit failure",()=>{
 const a=html.indexOf("function klkCreateRoomMessageSlot("),b=html.indexOf("function klkUpdateRoomMessageTime(",a);
 assert.ok(a>=0&&b>a);
 const make=()=>({hidden:false,dataset:{},children:[],style:{setProperty(k,v,p){this[k]=v;this.priority=p},removeProperty(k){delete this[k]}},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children}});
 const {create,show}=new Function("document","klkUpdateRoomMessageTime",html.slice(a,b)+";return {create:klkCreateRoomMessageSlot,show:klkShowRoomAttachmentSlot};")({createElement:make},(time,value)=>time.value=value);
 for(const type of ["image","audio","file"]){
  const slot=create(type,false);assert.equal(slot.hidden,true);assert.equal(slot.style.display,"none");assert.equal(slot["aria-hidden"],"true");assert.equal(slot.children.length,0);
 }
 const slot=create("failed",false);let retried=0;
 show(slot,123,()=>retried++);
 assert.equal(slot.hidden,false);assert.equal(slot.style.display,undefined);assert.equal(slot["aria-hidden"],undefined);
 assert.equal(slot.children[0].textContent,"Reintentar recepción");slot.children[0].onclick();assert.equal(retried,1);
 assert.equal(slot.children[1].children[0].value,123);
 const initial=html.slice(html.indexOf("const slots=new Map(),desiredNodes"),html.indexOf("const pendingNodes=",html.indexOf("const slots=new Map(),desiredNodes")));
 assert.doesNotMatch(initial,/klkShowRoomAttachmentSlot/);
 const transfer=html.slice(html.indexOf("const attachmentMeta=decoded.payload"),html.indexOf("const ciphertext=transfer.blob"));
 assert.doesNotMatch(transfer,/klkShowRoomAttachmentSlot|klkRoomAttachmentLabel/);
 assert.ok(html.includes("preserveSlot=!!rawMessageData.attachmentStoragePath"));
 assert.ok(html.includes("receiptReady=!item.dataset.klkMediaFailed"));
 assert.ok(html.includes('if(localMediaUrl){img.loading="eager";img.src=localMediaUrl;}'));
 assert.ok(html.includes("slot.replaceWith(renderedMessages)"));
});

test("attachment retries resume on reconnect without canceling an active render",()=>{
 const a=html.indexOf(" function retryRoomAttachments(){"),b=html.indexOf(" klkResumeRoomAttachments=",a);
 assert.ok(a>=0&&b>a);
 const run=new Function("state",`let loadEpoch=1,klkMessagesLoadEpoch=1,readOwner="me",auth={currentUser:{uid:"me"}},conversationId="room",lastRoomSnapshot={},navigator={online:true},localRetryCount=5,inFlightFingerprint=state.inFlight,attachmentRetryRequested=false;
 navigator.onLine=state.online;
 const klkRoomVisible=()=>state.visible,klkIsPrivateChat=()=>state.private,klkPrivateUnlocked=()=>state.unlocked;
 let activeConversationPeerUid="peer",calls=0;
 const renderRoomSnapshot=()=>calls++;
 ${html.slice(a,b)}
 retryRoomAttachments();return {calls,requested:attachmentRetryRequested,budget:localRetryCount};`);
 const state={inFlight:null,online:true,visible:true,private:false,unlocked:false};
 assert.deepEqual(run(state),{calls:1,requested:false,budget:0});
 assert.deepEqual(run({...state,inFlight:"active"}),{calls:0,requested:true,budget:0});
 for(const blocked of [{online:false},{visible:false},{private:true}])assert.deepEqual(run({...state,...blocked}),{calls:0,requested:false,budget:5});
 assert.match(html,/roomHasPending=!!pendingEncryptedCount/);
 assert.match(html,/if\(pendingEncryptedCount&&\(requested\|\|localRetryCount<5\)\)/);
 assert.match(html,/window.addEventListener\("online",\(\)=>klkResumeRoomAttachments\?\.\(\)\)/);
});
test("received encrypted attachment operations have finite waits and failed rendering stays retryable",()=>{
 assert.match(html,/klkHistoryWithTimeout\(engine.decryptRoomContent\(/);
 assert.match(html,/klkHistoryWithTimeout\(engine.decryptAttachment\(/);
 assert.match(html,/pendingEncryptedCount\+\+;\s*if\(doc.data\(\).attachmentStoragePath\)\{preserveSlot=true;\}/);
 assert.match(html,/klkExplicitMediaRequests.add\(requestKey\);retryRoomAttachments\(\)/);
});

test("history uses the same confirmed integer timestamp for room and attachment decryptions",()=>{
 const a=html.indexOf("function klkConfirmedRoomTimestamp("),b=html.indexOf("function klkPrioritizeRoomText(",a);
 assert.ok(a>=0&&b>a);
 const stamp=new Function(html.slice(a,b)+";return klkConfirmedRoomTimestamp;")();
 const doc=value=>({data:()=>({createdAt:value})});
 assert.equal(stamp(doc(null)),null);
 assert.equal(stamp(doc(undefined)),null);
 assert.equal(stamp(doc({toMillis:()=>1797340080123.456})),1797340080123);
 assert.equal(stamp(doc({toMillis:()=>1797340080123.456})),1797340080123);
 assert.equal(stamp(doc({toMillis:()=>NaN})),null);
 assert.equal(stamp(doc({toMillis:()=>-1})),null);
 const begin=html.indexOf("const renderRoomSnapshot=async"),end=html.indexOf("// Solicitar solo ubicación",begin);
 const render=html.slice(begin,end);
 assert.match(render,/klkConfirmedRoomTimestamp\(doc\)===null\?"pending-time":"confirmed-time"/);
 assert.match(render,/if\(originServerTs===null\)\{pendingEncryptedCount\+\+/);
 assert.equal((render.match(/eventId:doc.id,originServerTs\}/g)||[]).length,2);
 assert.doesNotMatch(render,/originServerTs:data\.createdAt/);
});
test("cached history retries synchronize keys when online, but remain local offline",()=>{
 assert.match(html,/let localHistory=!navigator\.onLine\|\|\(snapshot\.metadata\.fromCache&&!localRetry\)/);
 assert.match(html,/const membership=!localHistory&&!snapshot\.metadata\.fromCache\?klkHistoryMembershipFromList\(readOwner,conversationId\):null/);
 assert.match(html,/klkPrepareDmE2EE\(conversationId,\{allowInboxFailure:true,localHistory,serverMembership:membership\}\)/);
 assert.match(html,/localHistory=prepared\.historyLocalOnly/);
 assert.match(html,/if\(localHistory\|\|stage!=="descifrar con la clave de sala"/);
});
test("encrypted download supports older WebViews and refreshes rejected signed URLs",()=>{
 const a=html.indexOf("async function klkGetCipherBlob("),b=html.indexOf("function klkForgetCipherBlob(",a);
 const transfer=html.slice(a,b);
 assert.match(transfer,/new AbortController\(\)/);
 assert.match(transfer,/signal:controller\.signal/);
 assert.match(transfer,/finally\{clearTimeout\(timer\);\}/);
 assert.match(transfer,/status:response\.status/);
 assert.match(html,/!current\(\)\|\|offline\|\|!\[401,403\]\.includes\(error\?\.status\)/);
 assert.match(html,/getMediaUrl\(path,conversationId,null,true\)/);
});
test("explicit file requests are queued during an active render and voice duration identifies old recordings",()=>{
 assert.match(html,/klkExplicitMediaRequests\.add\(key\);button\.disabled=true/);
 assert.match(html,/if\(navigator\.onLine\)retryRoomAttachments\(\)/);
 assert.match(html,/Number\.isFinite\(attachmentMeta\.duration\)&&attachmentMeta\.duration>=0/);
});


test("history membership reuse is limited to the active account and confirmed conversation",()=>{
 const a=html.indexOf("function klkHistoryMembershipFromList("),b=html.indexOf("function syncConversationListeners(",a);
 assert.ok(a>=0&&b>a);
 const owner="alice",id="alice__bob",auth={currentUser:{uid:owner}},navigator={onLine:true},entries=new Map();
 const doc={id,exists:true,metadata:{fromCache:false,hasPendingWrites:false},data:()=>({members:[owner,"bob"]})};
 const make=new Function("auth","navigator","conversationListenersOwnerUid","conversationListUnsubscribe","conversationSubscriptions",html.slice(a,b)+";return klkHistoryMembershipFromList;");
 const lookup=make(auth,navigator,owner,()=>{},entries);
 entries.set(id,{historyMembership:doc});
 assert.equal(lookup(owner,id),doc);
 assert.equal(lookup("other",id),null);
 navigator.onLine=false;assert.equal(lookup(owner,id),null);navigator.onLine=true;
 auth.currentUser={uid:"other"};assert.equal(lookup(owner,id),null);auth.currentUser={uid:owner};
 for(const metadata of [{fromCache:true,hasPendingWrites:false},{fromCache:false,hasPendingWrites:true},{}]){
  entries.set(id,{historyMembership:{...doc,metadata}});assert.equal(lookup(owner,id),null);
 }
 entries.set(id,{historyMembership:{...doc,data:()=>({members:[owner,"other"]})}});assert.equal(lookup(owner,id),null);
 entries.set(id,{historyMembership:doc});
 assert.equal(make(auth,navigator,owner,null,entries)(owner,id),null);
 entries.delete(id);assert.equal(lookup(owner,id),null);
});

test("confirmed history reuse saves a document lookup without skipping online key sync or changing send preparation",async()=>{
 const a=html.indexOf("async function klkPrepareDmE2EE("),b=html.indexOf("async function klkEncryptDmMessage(",a);
 assert.ok(a>=0&&b>a);
 const user={uid:"alice"},auth={currentUser:user},id="alice__bob";
 const doc={exists:true,data:()=>({members:["alice","bob"]})};
 const reads=[],syncs=[],engineModes=[];
 const db={collection:()=>({doc:()=>({get:async options=>{reads.push(options);return doc;}})})};
 const engine={processToDeviceInbox:async()=>syncs.push("send")};
 const window={klkEnsureE2EEEngine:async options=>{engineModes.push(options.localHistory);return engine;}};
 const prepare=new Function("auth","db","window","klkSyncHistoryInbox","klkHistoryWithTimeout",html.slice(a,b)+";return klkPrepareDmE2EE;")(auth,db,window,async()=>syncs.push("history"),promise=>promise);
 const online=await prepare(id,{allowInboxFailure:true,localHistory:false,serverMembership:doc});
 assert.equal(online.historyLocalOnly,false);assert.deepEqual(reads,[]);assert.deepEqual(syncs,["history"]);assert.deepEqual(engineModes,[true,false]);
 const offline=await prepare(id,{allowInboxFailure:true,localHistory:true});
 assert.equal(offline.historyLocalOnly,true);assert.deepEqual(reads,[{source:"cache"}]);assert.deepEqual(syncs,["history"]);
 await prepare(id);
 assert.deepEqual(reads,[{source:"cache"},undefined]);assert.deepEqual(syncs,["history","send"]);
 assert.match(html,/const \{engine,security\}=await klkPrepareDmE2EE\(conversationId\)/);
});

test("Android automatically caches ordinary videos, music and PDFs without exporting decrypted copies",()=>{
 const a=html.indexOf("function klkCipherPersistentAllowed("),b=html.indexOf("let klkCipherBytes",a);
 const android={Capacitor:{isNativePlatform:()=>true,getPlatform:()=>"android"}};
 const make=new Function("globalThis","klkIsPrivateChat",html.slice(a,b)+";return klkRoomAutoCacheAllowed;");
 const allowed=make(android,peer=>peer==="private");
 for(const mime of ["video/mp4","audio/mpeg","application/pdf"])assert.ok(allowed({},"peer","me",mime,"archivo"));
 assert.ok(allowed({},"peer","me","application/octet-stream","manual.pdf"));
 for(const data of [{viewOnce:true},{viewOnceOpenedAt:1},{expiresAt:{}},{deletedFor:["me"]}]){
  assert.equal(allowed(data,"peer","me","video/mp4","clip.mp4"),false);
 }
 assert.equal(allowed({},"private","me","video/mp4","clip.mp4"),false);
 assert.equal(allowed({},"peer","me","application/zip","data.zip"),false);
 assert.ok(!make({},()=>false)({},"peer","me","application/pdf","manual.pdf"));
 assert.match(html,/klkWriteCipherDisk\(mediaOwner.uid,path,ciphertext,transferCurrent/);
 assert.doesNotMatch(html,/klkMediaFolders\?\.saveAutomatically/);
});
