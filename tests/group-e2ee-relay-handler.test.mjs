import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import * as policy from "../supabase/functions/e2ee-key-transport/group-pilot-policy.mjs";
import {memberAccess} from "../supabase/functions/_shared/member-access.mjs";

const source=readFileSync(new URL("../supabase/functions/e2ee-key-transport/index.ts",import.meta.url),"utf8");
const pilot=i=>"KLK-PILOT-"+String(i).repeat(12),dm=i=>"KLK-"+String(i).repeat(12);
const rows=[{user_id:"a",device_id:pilot(1),curve25519_key:"pa"},{user_id:"b",device_id:pilot(2),curve25519_key:"pb"},{user_id:"c",device_id:pilot(3),curve25519_key:"pc"},{user_id:"a",device_id:dm(1),curve25519_key:"da"},{user_id:"b",device_id:dm(2),curve25519_key:"db"},{user_id:"b",device_id:pilot(4),curve25519_key:"revoked",revoked_at:"yesterday"}].map(x=>({revoked_at:null,...x,device_keys:{device_id:x.device_id}}));
function fixture(enabled="true"){
 const calls=[],writes=[],env={FIREBASE_PROJECT_ID:"synthetic",SUPABASE_URL:"https://invalid.test",SUPABASE_SERVICE_ROLE_KEY:"fixture",KLK_GROUP_PILOT_ENABLED:enabled,KLK_GROUP_PILOT_GROUPS_JSON:JSON.stringify({g:["a","b","c"]})};
 let version="1",members=["a","b","c"],handler,deletionStatus=null;
 const assertTable=t=>assert.ok(["e2ee_devices","e2ee_inbox"].includes(t),"unexpected table: "+t);
 function from(table){
  assertTable(table);calls.push(table);
  let data=table==="e2ee_devices"?rows:[],head=false;
  const q={
   select(_s,opts){head=opts?.head===true;return q;},
   eq(key,value){data=data.filter(r=>r[key]===value);return q;},
   in(key,values){data=data.filter(r=>values.includes(r[key]));return q;},
   is(key,value){data=data.filter(r=>r[key]===value);return q;},
   like(key,pattern){assert.equal(pattern,"KLK-PILOT-%");data=data.filter(r=>r[key].startsWith("KLK-PILOT-"));return q;},
   not(key,op,pattern){assert.equal(op,"like");assert.equal(pattern,"KLK-PILOT-%");data=data.filter(r=>!r[key].startsWith("KLK-PILOT-"));return q;},
   order(){return q;},gt(){return q;},
   maybeSingle(){return Promise.resolve({data:data[0]||null,error:null});},
   upsert(row){writes.push({table,row});return Promise.resolve({error:null});},
   then(resolve,reject){return Promise.resolve({data:head?null:data,count:data.length,error:null}).then(resolve,reject);}
  };return q;
 }
 const admin={from,rpc:async(name,args)=>{calls.push(name);if(name==="prune_e2ee_key_transport")return {error:null};if(name==="claim_e2ee_one_time_key"){writes.push({name,args});return {error:null,data:{key_id:"fixture",key_data:{key:"synthetic"}}};}throw Error("unexpected RPC");}};
 const fakeFetch=async(url,options)=>{
  assert.match(url,/^https:\/\/firestore.googleapis.com\//);assert.ok(options.headers.Authorization.startsWith("Bearer "));
  calls.push("firestore");
  const caller=options.headers.Authorization.slice(7);
  if(url.endsWith("/users/"+caller))return Response.json({fields:{uid:{stringValue:caller}}});
  if(url.endsWith("/accountDeletionRequests/"+caller))return deletionStatus?Response.json({fields:{uid:{stringValue:caller},status:{stringValue:deletionStatus}}}):new Response(null,{status:404});
  const m=url.includes("/conversations/")?["a","b"]:members;
  return Response.json({fields:{members:{arrayValue:{values:m.map(stringValue=>({stringValue}))}},encryptionVersion:{integerValue:version}}});
 };
 // Run the actual handler, replacing only imports and runtime dependencies.
 const prelude='const {createPilotPolicy,isPilotDevice,PILOT_LIKE,Deno,fetch,createClient,createRemoteJWKSet,jwtVerify,memberAccess}=deps;\n';
 const stripped=source.replace(/^import .*;\r?$/gm,"");
 const js=stripTypeScriptTypes(stripped,{mode:"transform"});
 const deps={...policy,memberAccess:args=>memberAccess({...args,fetcher:fakeFetch}),Deno:{env:{get:k=>env[k]},serve:fn=>{handler=fn;}},fetch:fakeFetch,createClient:()=>admin,createRemoteJWKSet:()=>null,jwtVerify:async token=>{if(!["a","b","c","x"].includes(token))throw Error("invalid");return {payload:{sub:token}};}};
 new Function("deps",prelude+js)(deps);
 assert.equal(typeof handler,"function");
 async function call(user,body){const r=await handler(new Request("https://invalid.test",{method:"POST",headers:{Authorization:"Bearer "+user},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};}
 return {call,calls,writes,setVersion:v=>version=v,setMembers:m=>members=m,setDeletionStatus:s=>deletionStatus=s};
}
const list=(scopeType="group",scopeId="g")=>({action:"list-device-keys",scopeType,scopeId});
const send={action:"send-to-device",scopeType:"group",scopeId:"g",senderDeviceId:pilot(1),recipientUid:"b",recipientDeviceId:pilot(2),transactionId:"txn",eventType:"m.room.encrypted",encryptedContent:{algorithm:"m.olm.v1.curve25519-aes-sha2",sender_key:"pa",ciphertext:{pb:{type:0,body:"opaque-fixture"}}}};
test("actual handler: disabled pilot and invalid token cannot access pilot registry",async()=>{
 const f=fixture("false");
 assert.equal((await f.call("bad",list())).status,401);
 assert.equal((await f.call("a",list())).status,403);
 assert.equal((await f.call("a",{action:"register-device",deviceId:pilot(1)})).status,403);
 assert.deepEqual(f.writes,[]);
 const result=await f.call("a",list("dm","ab"));
 assert.equal(result.status,200);assert.deepEqual(Object.keys(result.body.device_keys.a),[dm(1)]);
});
test("actual handler: exact version and members required, DM/group key listing separated",async()=>{
 const f=fixture();
 const g=await f.call("a",list());assert.equal(g.status,200);
 assert.deepEqual(Object.keys(g.body.device_keys.b),[pilot(2)]);
 const d=await f.call("a",list("dm","ab"));assert.equal(d.status,200);assert.deepEqual(Object.keys(d.body.device_keys.b),[dm(2)]);
 assert.equal((await f.call("x",list())).status,403);
 f.setVersion("0");assert.equal((await f.call("a",list())).status,403);
 f.setVersion("1");f.setMembers(["a","b"]);assert.equal((await f.call("a",list())).status,403);
 assert.equal(f.writes.length,0);
});
test("actual handler: only approved group envelope is queued; wrong identity and cross-scope denied",async()=>{
 const f=fixture();
 for(const invalid of [{...send,scopeType:"dm"},{...send,recipientDeviceId:dm(2)},{...send,recipientUid:"x"},{...send,encryptedContent:{...send.encryptedContent,sender_key:"wrong"}},{...send,encryptedContent:{...send.encryptedContent,ciphertext:{...send.encryptedContent.ciphertext,extra:{type:0,body:"extra"}}}}]){
 assert.ok([400,403].includes((await f.call("a",invalid)).status));
 }
 assert.equal(f.writes.length,0);
 assert.equal((await f.call("a",send)).status,200);
 assert.equal(f.writes.length,1);assert.equal(f.writes[0].row.scope_type,"group");assert.equal(f.writes[0].row.recipient_device_id,pilot(2));
});
test("actual handler: mixed namespace claim rejected before RPC",async()=>{
 const f=fixture(),body={action:"claim-one-time-key",scopeType:"group",scopeId:"g",ownerUid:"b",deviceId:pilot(2),claimingDeviceId:pilot(1)};
 assert.equal((await f.call("a",{...body,deviceId:dm(2)})).status,403);
 assert.equal((await f.call("a",{...body,scopeType:"dm"})).status,403);
 assert.equal(f.writes.length,0);
 assert.equal((await f.call("a",body)).status,200);
 assert.equal(f.writes[0].name,"claim_e2ee_one_time_key");
});

test("actual handler: account deletion fence blocks both direct and group key operations",async()=>{ const f=fixture(); f.setDeletionStatus("processing"); assert.equal((await f.call("a",list())).status,403); assert.equal((await f.call("a",list("dm","ab"))).status,403); assert.deepEqual(f.writes,[]); assert.ok(!f.calls.includes("prune_e2ee_key_transport")); });
