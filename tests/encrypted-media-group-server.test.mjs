import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import vm from "node:vm";
const source=readFileSync("supabase/functions/media/index.ts","utf8");
const start=source.indexOf('  if (body.action === "create-encrypted-group-upload"'),end=source.indexOf('  if (body.action === "create-upload")',start);
assert.ok(start>=0&&end>start);
const handler=stripTypeScriptTypes("async function run(){"+source.slice(start,end)+"}");
const field=stringValue=>({stringValue});
async function run(body,{version="2",member=true,gate=true,consent=true,wrongPath=false,wrongType=false,closed=false,missing=false,budget="allowed"}={}){
 const calls=[];
 const group={encryptionVersion:{integerValue:version},members:{arrayValue:{values:(member?["alice","bob"]:["bob"]).map(field)}},closed:{booleanValue:closed}};
 const message={type:field(wrongType?"attachment":"encrypted"),uid:field("bob"),encryptionVersion:{integerValue:"1"},encryptedContent:{mapValue:{fields:{protocol:field("klk-e2ee-v1")}}},attachmentStoragePath:field(wrongPath?"groups/group/bob/message.bin":"group-e2ee/group/bob/message.bin")};
 const response=(ok,fields)=>({ok,json:async()=>({fields})});
 const ctx=vm.createContext({body,uid:"alice",PROJECT_ID:"test",firebaseToken:"test-token",MAX_FILE_BYTES:20*1024*1024,BUCKET:"Chat-media",DISTRIBUTED_UPLOAD_BUDGET:true,
 reply:(status,body)=>({status,body}),allowUploadTicket:()=>true,distributedUploadBudget:async()=>budget,
 mediaFirestoreFetch:async(url,token)=>{calls.push({url,token});if(url.includes("/pilotAccess/"))return response(gate,{});if(url.includes("/pilotConsents/"))return response(consent,{deviceId:field("device")});if(url.includes("/messages/"))return response(!missing,message);return response(member,group);},
 admin:{storage:{from:()=>({createSignedUploadUrl:async(path,options)=>{calls.push({upload:path,upsert:options.upsert});return{data:{token:"ticket"}};},createSignedUrl:async(path,expires)=>{calls.push({download:path,expires});return{data:{signedUrl:"url"}};}})}}});
 return {result:await vm.runInContext(handler+"\nrun()",ctx),calls};
}
const upload={action:"create-encrypted-group-upload",groupId:"group",messageId:"message",deviceId:"device",size:100},download={action:"create-encrypted-group-download-url",groupId:"group",messageId:"message"};
test("encrypted group tickets require version 2, live readiness, own consent and exact bounded sizes",async()=>{
 const r=await run(upload);assert.equal(r.result.status,200);assert.equal(r.result.body.path,"group-e2ee/group/alice/message.bin");assert.equal(r.calls.at(-1).upsert,false);assert.ok(r.calls.every(c=>!c.url||c.token==="test-token"));
 for(const opts of [{version:"1"},{member:false},{gate:false},{consent:false},{closed:true},{budget:"denied"}]){const bad=await run(upload,opts);assert.ok(bad.result.status>=400);assert.ok(!bad.calls.some(c=>c.upload));}
 for(const body of [{...upload,size:16},{...upload,size:20*1024*1024+1},{...upload,deviceId:"other"},{...upload,groupId:"../group"}]){const bad=await run(body);assert.ok(bad.result.status>=400);assert.ok(!bad.calls.some(c=>c.upload));}
});
test("encrypted group download is bound to readiness and a published encrypted message, never a legacy path",async()=>{
 const r=await run(download);assert.equal(r.result.status,200);assert.equal(r.calls.at(-1).download,"group-e2ee/group/bob/message.bin");assert.equal(r.calls.at(-1).expires,60);
 for(const opts of [{version:"1"},{member:false},{gate:false},{closed:true},{wrongType:true},{wrongPath:true},{missing:true}]){const bad=await run(download,opts);assert.equal(bad.result.status,403);assert.ok(!bad.calls.some(c=>c.download));}
});
