import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const html=read("index.html"),sw=read("sw.js");
function extract(start,end){
 const a=html.indexOf(start),b=html.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,start);return html.slice(a,b);
}
function avatarFixture(){
 const stores=new Map();
 const caches={
  async open(name){
   if(!stores.has(name))stores.set(name,new Map());
   const map=stores.get(name);
   const key=req=>typeof req==="string"?req:req.url;
   return {async match(req){return map.get(key(req))?.clone()},async put(req,response){map.set(key(req),response.clone())},async delete(req){return map.delete(key(req))},async keys(){return Array.from(map.keys())}};
  },
  async keys(){return Array.from(stores.keys())},async delete(name){return stores.delete(name)}
 };
 const auth={currentUser:{uid:"a"}};
 let now=1000000;
 class Clock extends Date {static now(){return now}}
 const context={URL,Response,Blob,Date:Clock,location:{href:"https://example.org/klk/index.html"},caches,auth,conversationCache:new Map(),scheduleConversationRender(){},activeConversationId:null,$(){return null}};
 const api=vm.runInNewContext(extract("const klkAvatarBytes=new Map()","// Use only already authorized profile pixels")+";({klkWriteOfflineAvatar,klkReadOfflineAvatar,klkReadCachedAvatarForDisplay,klkForgetOfflineAvatar,klkClearAvatarCache,klkAvatarDiskJob})",context);
 return {api,auth,caches,setNow(value){now=value}};
}
test("offline avatar storage is viewer-scoped, time bounded and cleared on logout",async()=>{
 const {api,auth,setNow,caches}=avatarFixture();
 const path="avatars/peer/photo.jpg",blob=new Blob(["image"],{type:"image/jpeg"});
 await api.klkWriteOfflineAvatar("a",path,blob,()=>true);
 assert.equal((await api.klkReadOfflineAvatar("a",path)).blob.size,5);
 assert.equal(await api.klkReadOfflineAvatar("b",path),null);
 assert.ok((await api.klkReadCachedAvatarForDisplay("a",path)).startsWith("blob:"));
 auth.currentUser={uid:"b"};
 assert.equal(await api.klkReadCachedAvatarForDisplay("a",path),"");
 auth.currentUser={uid:"a"};
 setNow(1000000+7*24*60*60*1000+1);
 assert.equal(await api.klkReadOfflineAvatar("a",path),null);
 assert.equal(await api.klkReadCachedAvatarForDisplay("a",path),"");
 await api.klkWriteOfflineAvatar("a",path,blob,()=>true);
 api.klkForgetOfflineAvatar("a",path);
 assert.equal(await api.klkReadOfflineAvatar("a",path),null);
 await api.klkWriteOfflineAvatar("a",path,blob,()=>true);
 api.klkClearAvatarCache();
 await api.klkAvatarDiskJob(async()=>{});
 assert.equal((await caches.keys()).length,0);
});
test("offline history validates cached membership and never synchronizes remote keys",async()=>{
 const user={uid:"owner"},calls=[];
 let members=["owner","peer"];
 const ctx={auth:{currentUser:user},db:{collection(){return {doc(){return {async get(options){calls.push(options?.source||"network");return {exists:true,data:()=>({members})}}}}}}},window:{async klkEnsureE2EEEngine(options){calls.push(options.localHistory?"local-engine":"online-engine");return {async processToDeviceInbox(){calls.push("inbox")}}}},klkSyncHistoryInbox:async()=>{calls.push("inbox")},console};
 const prepare=vm.runInNewContext(extract("async function klkPrepareDmE2EE(","async function klkEncryptDmMessage(")+";klkPrepareDmE2EE",ctx);
 const result=await prepare("room",{localHistory:true,allowInboxFailure:true});
 assert.deepEqual(Array.from(result.security.members),["owner","peer"]);
 assert.deepEqual(calls,["cache","local-engine"]);
 members=["other","peer"];
 await assert.rejects(prepare("room",{localHistory:true}),/participantes/);
});
test("an offline engine must publish keys before the normal online path returns it",async()=>{
 const user={uid:"owner"},engine={},calls=[],local=new WeakSet();
 const win={async klkGetBackgroundE2EEPassphrase(){return "local-passphrase"},async klkCreateE2EECryptoEngine(options){calls.push(options.localHistory?"local":"normal");if(options.localHistory)local.add(engine);win.klkE2EECryptoEngine=engine;return engine;},async klkGetE2EEKeyTransport(){return {}}};
 const ctx={window:win,auth:{currentUser:user},klkLocalReadEngines:local,klkE2EEPublishPromise:null,klkPublishOpenedEngine:async()=>{calls.push("publish")}};
 const ensure=vm.runInNewContext(extract("let klkE2EEInitPromise=null;","const KLK_VAPID_PUBLIC_KEY")+";window.klkEnsureE2EEEngine",ctx);
 assert.equal(await ensure({localHistory:true}),engine);
 assert.deepEqual(calls,["local"]);
 await Promise.all([ensure(),ensure()]);
 assert.deepEqual(calls,["local","publish"]);
 assert.equal(local.has(engine),false);
});
test("cold boot bundles all script entry points and retains authoritative profile denial",()=>{
 const urls=Array.from(html.matchAll(/<script[^>]+src=["']([^"']+)["']/g),m=>m[1]);
 assert.ok(urls.length>10);
 for(const url of urls){assert.ok(url.startsWith("./"),url);assert.ok(sw.includes(JSON.stringify(url)),url);}
 assert.match(html,/if\(entry\.profile===undefined&&snapshot\.exists&&klkProfileGrant\(owner,uid,snapshot\.data\(\)\)\)apply\(snapshot\.data\(\)\)/);
 assert.match(html,/permission-denied"\|\|error\?\.code==="unauthenticated"\)\{klkProfileGrant\(owner,uid,null,true\);apply\(null\)/);
 assert.match(html,/if\(localHistory\|\|stage!=="descifrar con la clave de sala"/);
 assert.match(html,/lastRenderedFingerprint=pendingEncryptedCount\?null:renderFingerprint/);
});

test("a cached profile requires a current server grant for the exact viewer and path",()=>{
 const grants=new Map();const ctx={localStorage:{getItem:k=>grants.get(k)||null,setItem:(k,v)=>grants.set(k,v),removeItem:k=>grants.delete(k)}};
 const grant=vm.runInNewContext(extract('const KLK_PROFILE_GRANT_PREFIX=','function klkWatchChatProfile(')+';klkProfileGrant',ctx);
 const profile={directoryVisible:true,photoPath:"avatars/peer/photo"};
 assert.equal(grant("owner","peer",profile),false);
 grant("owner","peer",profile,true);
 assert.equal(grant("owner","peer",profile),true);
 assert.equal(grant("another","peer",profile),false);
 assert.equal(grant("owner","peer",{...profile,photoPath:"new"}),false);
 assert.equal(grant("owner","peer",{...profile,directoryVisible:false}),false);
 grant("owner","peer",null,true);
 assert.equal(grant("owner","peer",profile),false);
});

test("online history falls back to existing local keys without relaxing send requirements",async()=>{
 const user={uid:"owner"},calls=[],engine={async processToDeviceInbox(){calls.push("direct-inbox")}};
 let members=["owner","peer"],failPublish=true,changeSession=false;
 const ctx={auth:{currentUser:user},db:{collection(){return {doc(){return {async get(){calls.push("membership");return {exists:true,data:()=>({members})}}}}}}},window:{async klkEnsureE2EEEngine({localHistory}){calls.push(localHistory?"local-engine":"online-engine");if(!localHistory&&changeSession)ctx.auth.currentUser={uid:"other"};if(!localHistory&&failPublish)throw Error("relay unavailable");return engine}},klkSyncHistoryInbox:async()=>{calls.push("inbox")},klkHistoryWithTimeout:p=>p,console:{warn(){}}};
 const prepare=vm.runInNewContext(extract("async function klkPrepareDmE2EE(","async function klkEncryptDmMessage(")+";klkPrepareDmE2EE",ctx);
 const fallback=await prepare("room",{allowInboxFailure:true});
 assert.equal(fallback.engine,engine);
 assert.equal(fallback.historyLocalOnly,true);
 assert.deepEqual(calls,["membership","local-engine","online-engine"]);
 await assert.rejects(prepare("room"),/relay unavailable/);
 failPublish=false;
 assert.equal((await prepare("room",{allowInboxFailure:true})).historyLocalOnly,false);
 assert.equal(calls.at(-1),"inbox");
 members=["other","peer"];
 await assert.rejects(prepare("room",{allowInboxFailure:true}),/participantes/);
 members=["owner","peer"];changeSession=true;
 await assert.rejects(prepare("room",{allowInboxFailure:true}),/sesión cambió/);
});


test("cold online initialization does not block local history on a stalled key publication",async()=>{
 const user={uid:"owner"},engine={},local=new WeakSet(),calls=[];
 let started,finish;
 const publicationStarted=new Promise(resolve=>{started=resolve});
 const publication=new Promise((_,reject)=>{finish=reject});
 const win={async klkGetBackgroundE2EEPassphrase(){return "local-passphrase"},async klkCreateE2EECryptoEngine(options){calls.push(options.localHistory?"local":"normal");if(options.localHistory)local.add(engine);win.klkE2EECryptoEngine=engine;return engine;},async klkGetE2EEKeyTransport(){return {}}};
 const ctx={window:win,auth:{currentUser:user},klkLocalReadEngines:local,klkE2EEPublishPromise:null,klkPublishOpenedEngine:async()=>{calls.push("publish");started();return publication}};
 const ensure=vm.runInNewContext(extract("let klkE2EEInitPromise=null;","const KLK_VAPID_PUBLIC_KEY")+";window.klkEnsureE2EEEngine",ctx);
 const online=ensure();
 const rejected=assert.rejects(online,/relay unavailable/);
 await publicationStarted;
 assert.equal(await ensure({localHistory:true}),engine);
 assert.deepEqual(calls,["local","publish"]);
 finish(Error("relay unavailable"));
 await rejected;
 assert.equal(local.has(engine),true);
});

test("history recovery notice is separate from message bubbles and read receipts",()=>{
 const source=extract("function loadMessages(","// Solicitar solo ubicación");
 assert.match(source,/function showHistoryRecovery\(\)/);
 assert.match(source,/pendingEncryptedCount\)showHistoryRecovery\(\)/);
 assert.match(source,/if\(receiptReady\)\{alertRenderedMessage\(doc\);acknowledgeRenderedMessage\(doc\);pane.querySelector\('\.klkHistoryRecovery'\)\?\.remove\(\)/);
});

test("key relay deadline releases stalled fetch and prevents a late token from sending",async()=>{
 const code=read("e2ee-key-transport.js");
 const {createE2EEKeyTransport}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
 const opts={supabaseUrl:"https://example.org",publishableKey:"public-key-123456",requestTimeoutMs:15};
 let signal;
 const stalled=createE2EEKeyTransport({...opts,getFirebaseIdToken:async()=>"token-12345678901234567890",fetchImpl:async(_,options)=>{signal=options.signal;return new Promise(()=>{})}});
 await assert.rejects(stalled.getKeyCounts({deviceId:"device"}),{code:"KLK_KEY_TRANSPORT_TIMEOUT"});
 assert.equal(signal.aborted,true);
 let resolveToken,requests=0;
 const late=createE2EEKeyTransport({...opts,getFirebaseIdToken:()=>new Promise(resolve=>{resolveToken=resolve}),fetchImpl:async()=>{requests++;throw Error("unexpected request")}});
 await assert.rejects(late.getKeyCounts({deviceId:"device"}),{code:"KLK_KEY_TRANSPORT_TIMEOUT"});
 resolveToken("token-12345678901234567890");
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests,0);
 const good=createE2EEKeyTransport({...opts,requestTimeoutMs:1000,getFirebaseIdToken:async()=>"token-12345678901234567890",fetchImpl:async()=>({ok:true,json:async()=>({count:7})})});
 assert.equal((await good.getKeyCounts({deviceId:"device"})).count,7);
});

test("a blocked background vault can reopen without changing its existing records",async()=>{
 const requests=[],win={},db={transaction(){return {objectStore(){return {get(){const request={};queueMicrotask(()=>{request.result={key:{},iv:{},ciphertext:{}};request.onsuccess()});return request}}}}},close(){}};
 const ctx={window:win,indexedDB:{open(){const req={};requests.push(req);return req}},crypto:{subtle:{async decrypt(){return new TextEncoder().encode("original-local-secret").buffer}}},TextEncoder,TextDecoder,Uint8Array};
 vm.runInNewContext(read("e2ee-background-vault.js"),ctx);
 const failed=win.klkGetBackgroundE2EEPassphrase("owner");
 requests[0].onblocked();await assert.rejects(failed,/Cierra/);
 const retry=win.klkGetBackgroundE2EEPassphrase("owner");
 assert.equal(requests.length,2);
 requests[1].result=db;requests[1].onsuccess();
 assert.equal(await retry,"original-local-secret");
});
test("messaging diagnostics expose only fixed stage names for the active session",()=>{
 const user={uid:"owner"},ctx={auth:{currentUser:user},window:{}};
 const api=vm.runInNewContext(extract("const klkMessagingDiagnostics=","let klkE2EEInitPromise=null;")+";({klkRememberMessagingStage,klkMessagingDiagnosticLines})",ctx);
 api.klkRememberMessagingStage(user,"history",{klkE2EEStage:"descifrar con la clave de sala",message:"private content"},"fallback");
 api.klkRememberMessagingStage(user,"send",{klkE2EEStage:"secret-id"},"envío pendiente");
 const lines=api.klkMessagingDiagnosticLines(user).join(" ");
 assert.match(lines,/descifrar con la clave de sala/);assert.match(lines,/envío pendiente/);assert.doesNotMatch(lines,/private content|secret-id|owner/);
 ctx.auth.currentUser={uid:"other"};assert.doesNotMatch(api.klkMessagingDiagnosticLines(ctx.auth.currentUser).join(" "),/descifrar con la clave de sala/);
});
