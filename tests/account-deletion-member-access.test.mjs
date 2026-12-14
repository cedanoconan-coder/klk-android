import {test} from "node:test";
import assert from "node:assert/strict";
import {memberAccess} from "../supabase/functions/_shared/member-access.mjs";
const uid="synthetic-owner";
const doc=(fields)=>Response.json({fields:Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,{stringValue:v}]))});
const status=n=>new Response(null,{status:n});
function check(profile,request){
 const calls=[];
 const fetcher=async(url,opts)=>{
  assert.equal(opts.headers.Authorization,"Bearer synthetic-token");
  calls.push(url);
  return calls.length===1?profile:request;
 };
 return {calls,result:memberAccess({projectId:"demo-klk",uid,token:"synthetic-token",fetcher})};
}
test("active and pending accounts retain access; processing and unknown states are denied",async()=>{
 for(const [request,want] of [[status(404),200],[doc({uid,status:"pending"}),200],[doc({uid,status:"processing"}),403],[doc({uid,status:"completed"}),403],[doc({uid,status:"unknown"}),403],[doc({uid:"other",status:"pending"}),403],[status(429),503],[status(403),503],[status(401),401]]){
  const a=check(doc({uid}),request);assert.equal(await a.result,want);
  assert.ok(a.calls[0].endsWith("/users/"+uid));
  assert.ok(a.calls[1].endsWith("/accountDeletionRequests/"+uid));
 }
});
test("missing, mismatched, or unavailable profile cannot reach privileged services",async()=>{
 for(const [profile,want] of [[status(404),403],[status(403),403],[status(401),401],[status(500),503],[doc({uid:"other"}),403]]){
  const a=check(profile,status(404));assert.equal(await a.result,want);assert.equal(a.calls.length,1);
 }
 assert.equal(await memberAccess({projectId:"demo-klk",uid,token:"synthetic-token",fetcher:async()=>{throw Error("offline");}}),503);
 assert.equal(await memberAccess({projectId:"demo-klk",uid:"../other",token:"synthetic-token",fetcher:async()=>{throw Error("must not call");}}),403);
});
