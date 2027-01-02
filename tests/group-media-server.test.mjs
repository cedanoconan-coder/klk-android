import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
const source=readFileSync("supabase/functions/media/index.ts","utf8");
const start=source.indexOf('  if (body.action === "create-group-upload"');
const end=source.indexOf('  if (body.action === "create-upload")',start);
assert.ok(start>=0&&end>start);
const handler=stripTypeScriptTypes("async function run(){"+source.slice(start,end)+"}");
const field=stringValue=>({stringValue});
async function run(body,{member=true,closed=false,encrypted=false,wrongPath=false,missing=false,budget="allowed"}={}){
 const calls=[],group={members:{arrayValue:{values:(member?["sender","reader"]:["sender"]).map(field)}},closed:{booleanValue:closed},...(encrypted?{encryptionVersion:{integerValue:"1"}}:{})};
 let ctx=vm.createContext({body,uid:"reader",PROJECT_ID:"test",firebaseToken:"token",MAX_FILE_BYTES:20*1024*1024,BUCKET:"Chat-media",DISTRIBUTED_UPLOAD_BUDGET:true,
   reply:(status,body)=>({status,body}),allowUploadTicket:()=>true,distributedUploadBudget:async()=>budget,
   mediaFirestoreFetch:async(url,token)=>{calls.push({url,token});if(url.includes("/messages/"))return {ok:!missing,json:async()=>({fields:{type:field("attachment"),uid:field("sender"),attachmentStoragePath:field(wrongPath?"groups/else/sender/m.bin":"groups/g/sender/m.bin")}})};return {ok:member,json:async()=>({fields:group})};},
   admin:{storage:{from:()=>({createSignedUploadUrl:async(path,options)=>{calls.push({upload:path,upsert:options.upsert});return {data:{token:"ticket"}};},createSignedUrl:async(path,expires)=>{calls.push({download:path,expires});return {data:{signedUrl:"url"}};}})}}});
 let result=await vm.runInContext(handler+"\nrun()",ctx);
 return {result,calls};
}
const upload={action:"create-group-upload",groupId:"g",messageId:"m",size:1024};
const download={action:"create-group-download-url",groupId:"g",messageId:"m"};
test("members can upload only to fixed group/sender/message path, no overwrite",async()=>{
 const {result,calls}=await run(upload);assert.equal(result.status,200);assert.equal(result.body.path,"groups/g/reader/m.bin");assert.equal(calls.at(-1).upsert,false);
 for(const opts of [{member:false},{closed:true},{encrypted:true},{budget:"denied"}]){const r=await run(upload,opts);assert.ok(r.result.status>=400);assert.ok(!r.calls.some(c=>c.upload));}
 for(const size of [0,20*1024*1024+1,"1"]){const r=await run({...upload,size});assert.ok(r.result.status>=400);}
});
test("download is bound to a published group message, requires membership, and allows closed-group history",async()=>{
 const {result,calls}=await run(download,{closed:true});assert.equal(result.status,200);assert.equal(calls.at(-1).download,"groups/g/sender/m.bin");assert.equal(calls.at(-1).expires,60);
 for(const opts of [{member:false},{wrongPath:true},{missing:true},{encrypted:true}]){const r=await run(download,opts);assert.equal(r.result.status,403);assert.ok(!r.calls.some(c=>c.download));}
 const traversal=await run({...download,groupId:"../g"});assert.equal(traversal.result.status,400);assert.equal(traversal.calls.length,0);
});
