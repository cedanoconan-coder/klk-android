// Local-only HTTP adapter for the disposable Supabase integration tests.
import assert from "node:assert/strict";
const url=new URL(process.env.KLK_LOCAL_API_URL||"");
assert.equal(url.origin,"http://127.0.0.1:54321");
assert.equal(url.href,url.origin+"/");
const key=process.env.KLK_LOCAL_SERVICE_KEY;
assert.ok(key,"Local service key required");
async function api(path,{method="GET",body,headers={}}={}){
 assert.ok(path.startsWith("/")&&!path.startsWith("//"));
 const res=await fetch(url.origin+path,{method,redirect:"error",headers:{apikey:key,authorization:"Bearer "+key,"Content-Type":"application/json",...headers},body:body===undefined?undefined:JSON.stringify(body)});
 if(!res.ok)throw Error("Local API "+method+" "+path.split("?")[0]+" returned "+res.status);
 const raw=await res.text();return {data:raw?JSON.parse(raw):null,headers:res.headers};
}
const bucket="Chat-media";
// Thin adapter for the exact API operations used by the administrative modules.
// No mocked HTTP responses; failures are propagated, no network fallback.
const storage={from(name){assert.equal(name,bucket);return{
 async list(prefix,opts){return {...await api("/storage/v1/object/list/"+bucket,{method:"POST",body:{prefix,...opts}}),error:null};},
 async remove(paths){return {...await api("/storage/v1/object/"+bucket,{method:"DELETE",body:{prefixes:paths}}),error:null};}
};}};
const relay={from(table){
 assert.equal(table,"e2ee_devices");
 let method="GET",body,count=false;const params=new URLSearchParams();
 const query={update(v){method="PATCH";body=v;return query;},select(col,opts){params.set("select",col);count=opts?.count==="exact";method=opts?.head?"HEAD":"GET";return query;},eq(k,v){params.set(k,"eq."+v);return query;},is(k,v){assert.equal(v,null);params.set(k,"is.null");return query;},
 then(resolve,reject){return api("/rest/v1/"+table+"?"+params,{method,body,headers:count?{Prefer:"count=exact"}:{Prefer:"return=minimal"}}).then(r=>{const total=r.headers.get("content-range")?.split("/").pop();return {error:null,count:count&&/^\d+$/.test(total||"")?Number(total):null};}).then(resolve,reject);}
 };return query;
}};
export {api,bucket,storage,relay};
