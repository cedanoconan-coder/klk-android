import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const start=html.indexOf("const klkCipherCache=new Map()"),end=html.indexOf("const klkAvatarBytes=new Map()",start);
assert.ok(start>=0&&end>start);
function fixture(fetch){
 const user={uid:"u"},auth={currentUser:user},records=[];
 const scope={auth,fetch,AbortSignal,AbortController,setTimeout,clearTimeout,klkHistoryWithTimeout:p=>p,klkRecordDataUsage:(...a)=>records.push(a)};
 const api=vm.runInNewContext(html.slice(start,end)+"\n;({get:klkGetCipherBlob,clear:klkClearCipherCache,forget:klkForgetCipherBlob,size:()=>klkCipherBytes})",scope);
 return {api,auth,records};
}
test("parallel encrypted attachment downloads share one fetch, including subsequent cache use",async()=>{
 let calls=0;const blob=new Blob(["abc"]);
 const {api,records}=fixture(async()=>{calls++;return {ok:true,blob:async()=>blob};});
 const args=["dm/c/file","c","https://example.test/signed"];
 const [a,b]=await Promise.all([api.get(...args),api.get(...args)]);
 assert.equal(a.blob,blob);assert.equal(b.blob,blob);assert.equal(a.downloaded,true);assert.equal(b.downloaded,false);
 assert.equal((await api.get(...args)).downloaded,false);assert.equal(calls,1);assert.equal(api.size(),3);
 assert.equal(records.filter(x=>x[0]==="cipherDownloads").length,1);
 assert.equal(records.filter(x=>x[0]==="cipherHits").length,2);
 api.forget(args[0],args[1]);assert.equal(api.size(),0);
});
test("a cleared session cannot repopulate the encrypted cache from a pending request",async()=>{
 let resolve;const {api,auth}=fixture(()=>new Promise(r=>resolve=r));
 const pending=api.get("dm/c/file","c","https://example.test/signed");
 api.clear();auth.currentUser={uid:"v"};
 resolve({ok:true,blob:async()=>new Blob(["abc"])});
 await assert.rejects(pending,/sesión cambió/);assert.equal(api.size(),0);
});
test("cache does not bypass missing authorization or invalid conversation path",async()=>{
 const {api}=fixture(async()=>({ok:true,blob:async()=>new Blob(["abc"])}));
 await api.get("dm/c/file","c","https://example.test/signed");
 await assert.rejects(api.get("dm/c/file","c",""),/no autorizado/);
 await assert.rejects(api.get("dm/c/file","other","https://example.test/signed"),/no autorizado/);
});
test("view-once download remains separate from reusable encrypted cache",()=>{
 const start=html.indexOf("async function klkViewOnceRequest");
 const end=html.indexOf("async function klkGetMediaRecoveryController",start);
 assert.ok(start>=0&&end>start);
 assert.doesNotMatch(html.slice(start,end),/klkGetCipherBlob\(/);
});

test("a new history render does not inherit an obsolete encrypted download",async()=>{
 const requests=[];const {api}=fixture(()=>new Promise(resolve=>requests.push(resolve)));
 let oldCurrent=true;const args=["dm/c/file","c","https://example.test/signed"];
 const old=api.get(...args,{isCurrent:()=>oldCurrent});const oldResult=assert.rejects(old,/sesión cambió/);
 oldCurrent=false;const fresh=api.get(...args,{isCurrent:()=>true});assert.equal(requests.length,2);
 const blob=new Blob(["fresh"]);requests[1]({ok:true,blob:async()=>blob});assert.equal((await fresh).blob,blob);
 requests[0]({ok:true,blob:async()=>new Blob(["stale"])});await oldResult;
 assert.equal((await api.get(...args)).blob,blob);assert.equal(api.size(),blob.size);
});
