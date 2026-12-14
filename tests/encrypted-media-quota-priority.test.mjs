import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const section=(a,b)=>{const start=html.indexOf(a),end=html.indexOf(b,start);assert.ok(start>=0&&end>start);return html.slice(start,end);};
function fixture(){
 const auth={currentUser:{uid:"u"}};let signed="url1",allow=true,calls=0;
 const api=new Function("auth","getMediaUrl","fetch","URL","AbortSignal","klkCountQuotaActivity","klkRecordDataUsage","klkNativeCallBridge","navigator","caches",section("const klkAvatarBytes=new Map()","function klkLoadPhotoWhenVisible")+"\nreturn {get:klkGetProfileImage,clear:klkClearAvatarCache};")(
 auth,async()=>{if(!allow)throw Error("denied");return signed},async()=>{calls++;return {ok:true,headers:{get:()=>"image/jpeg"},blob:async()=>new Blob([new Uint8Array(100)],{type:"image/jpeg"})}}, {createObjectURL:()=>"blob:"+calls,revokeObjectURL:()=>{}},{timeout:()=>null},()=>{},()=>{},()=>null,{onLine:true},undefined);
 return {api,renew:()=>{signed="url2"},deny:()=>{allow=false},calls:()=>calls};
}
test("avatar signed URL renewal reuses bytes, while authorization is still required",async()=>{
 const f=fixture(),path="avatars/a/uuid.jpg";
 const a=await f.api.get(path);f.renew();assert.equal(await f.api.get(path),a);assert.equal(f.calls(),1);
 f.deny();await assert.rejects(f.api.get(path),/denied/);
});
test("avatar cache is cleared at session reset",async()=>{
 const f=fixture(),path="avatars/a/uuid.jpg";await f.api.get(path);f.api.clear();await f.api.get(path);assert.equal(f.calls(),2);
});
test("status music signing happens on opening rather than feed construction",()=>{
 assert.match(section("async function renderViewerAt","async function view(item)"),/if\(item\.musicStoragePath\)\{try\{item\.musicUrl=await klkStoryNetworkDeadline\(\(\)=>getMediaUrl\(item\.musicStoragePath,null,item\.id\),2500\)/);
 assert.doesNotMatch(html,/await klkBoundedMap\(items,4,async item=>[^\n]*musicStoragePath/);
 assert.doesNotMatch(html,/klkWarmNextStory\(currentStatuses\[index\+1\]\)/);
});
test("quota backoff covers new signed URLs, but valid cached URLs are checked first",()=>{
 const code=section("async function getMediaUrl","function formatMessageTime");
 assert.ok(code.indexOf("return cached.url")<code.indexOf("if(klkStorageQuotaUntil>Date.now())"));
 assert.match(code,/response\.status === 402\) \{klkStorageQuotaUntil=Date\.now\(\)\+30\*60\*1000/);
});
