import {test} from "node:test";
import assert from "node:assert/strict";
import {removeReviewedPersonalMedia} from "../functions/account-deletion-reviewed-media.mjs";
const uid="synthetic",now=200000000,old=now-90000000;
function fixture(overrides={}){
 const calls=[],cfg={enabled:true,executionEnabled:true,...overrides.cfg},req={uid,status:"processing",stage:"owned-data-removed",...overrides.req};
 const review={uid,approved:true,uploadFenceVerified:true,sharedReferencesReviewed:true,fencedAt:{toMillis:()=>old},paths:["avatars/"+uid+"/x.png","covers/"+uid+"/x.png","avatars/"+uid+"/x.png"],...overrides.review};
 const db={doc:path=>({get:async()=>({data:()=>({"accountDeletionConfig/current":cfg,["accountDeletionRequests/"+uid]:req,["accountDeletionMediaReviews/"+uid]:review})[path]})})};
 const auth={getUser:async()=>({disabled:overrides.disabled??true})};
 const storage={from:name=>{assert.equal(name,"Chat-media");return {remove:async paths=>{calls.push(paths);return {error:overrides.error??null};}};}};
 return {calls,args:{db,auth,storage,uid,now}};
}
test("only reviewed exact personal paths are removed, without finalizing account",async()=>{
 const f=fixture();assert.deepEqual(await removeReviewedPersonalMedia(f.args),{stage:"personal-media-removal-attempted",count:2,identityDeleted:false});
 assert.deepEqual(f.calls,[["avatars/"+uid+"/x.png","covers/"+uid+"/x.png"]]);
});
test("fails closed before mutation for unapproved or shared data",async()=>{
 for(const o of [{cfg:{executionEnabled:false}},{req:{status:"pending"}},{review:{approved:false}},{review:{uploadFenceVerified:false}},{review:{sharedReferencesReviewed:false}},{review:{fencedAt:{toMillis:()=>now-1000}}},{disabled:false},{review:{paths:["avatars/other/x.png"]}},{review:{paths:["dm/chat/"+uid+"/x.bin"]}},{review:{paths:[uid+"/x.bin"]}},{review:{paths:["avatars/"+uid+"/../x.png"]}}]){
  const f=fixture(o);await assert.rejects(removeReviewedPersonalMedia(f.args));assert.deepEqual(f.calls,[]);
 }
 const f=fixture({error:{message:"synthetic error"}});await assert.rejects(removeReviewedPersonalMedia(f.args),/incomplete/);
});
