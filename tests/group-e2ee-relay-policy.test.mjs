import test from "node:test";
import assert from "node:assert/strict";
import {createPilotPolicy} from "../supabase/functions/e2ee-key-transport/group-pilot-policy.mjs";
const raw=JSON.stringify({g:["a","b","c"]}),p=createPilotPolicy("true",raw),d="KLK-PILOT-123456789012",dm="KLK-123456789012";
test("closed by default and malformed config denies the complete pilot",()=>{
 for(const q of [createPilotPolicy("false",raw),createPilotPolicy("true","{"),createPilotPolicy("true",JSON.stringify({g:["a","b"],bad:["a","a"]}))]){
 assert.equal(q.requestAllowed({action:"register-device",deviceId:d},"a"),false);
 assert.equal(q.requestAllowed({action:"list-device-keys",scopeType:"group",scopeId:"g"},"a"),false);
 assert.equal(q.requestAllowed({action:"register-device",deviceId:dm},"a"),true);}
});
test("group requires exact version, membership and administrator authorization",()=>{
 assert.equal(p.scopeAllowed("g","a",["c","b","a"],"1"),true);
 for(const [id,u,m,v] of [["g","a",["a","b"],"1"],["g","a",["a","b","c"],"0"],["g","x",["a","b","c"],"1"],["other","a",["a","b","c"],"1"]])assert.equal(p.scopeAllowed(id,u,m,v),false);
});
test("device namespace cannot cross DM/group or enroll an outsider",()=>{
 assert.equal(p.requestAllowed({action:"register-device",deviceId:d},"x"),false);
 assert.equal(p.requestAllowed({action:"register-device",deviceId:d},"a"),true);
 assert.equal(p.requestAllowed({action:"register-device",deviceId:"KLK-PILOT-x"},"a"),false);
 for(const action of ["claim-one-time-key","send-to-device"]){
 const body={action,scopeType:"group",scopeId:"g",deviceId:d,claimingDeviceId:d,senderDeviceId:d,recipientDeviceId:d};
 assert.equal(p.requestAllowed(body,"a"),true);
 assert.equal(p.requestAllowed({...body,scopeType:"dm"},"a"),false);
 assert.equal(p.requestAllowed({...body,deviceId:dm,recipientDeviceId:dm},"a"),false);
 assert.equal(p.requestAllowed({...body,scopeType:"dm",deviceId:dm,claimingDeviceId:dm,senderDeviceId:dm,recipientDeviceId:dm},"a"),true);}
});

test("pilot shutdown and loss of eligibility still permit owner-scoped revocation, not key access",()=>{
 for(const [q,user] of [[createPilotPolicy("false",raw),"a"],[p,"x"]]){
  assert.equal(q.requestAllowed({action:"revoke-device",deviceId:d},user),true);
  for(const action of ["register-device","upload-one-time-keys","upload-fallback-key","get-key-counts","poll-inbox","ack-inbox"]){
   assert.equal(q.requestAllowed({action,deviceId:d},user),false,action);
  }
  assert.equal(q.requestAllowed({action:"list-device-keys",scopeType:"group",scopeId:"g"},user),false);
  assert.equal(q.requestAllowed({action:"revoke-device",deviceId:"KLK-PILOT-invalid"},user),false);
  assert.equal(q.requestAllowed({action:"revoke-device",deviceId:d},""),false);
 }
});
