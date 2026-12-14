import {test} from "node:test";
import assert from "node:assert/strict";
import {removeReviewedFirebaseProfiles,inventoryFirebaseProfiles} from "../functions/account-deletion-firebase-profiles.mjs";
const uid="synthetic",path="users/"+uid+"/profile/photo.png",other="users/"+uid+"2/profile/photo.png",now=900000000;
function fixture(o={}){
 const objects=new Map(o.objects??[[path,"123"],[other,"456"]]),deletes=[];
 const docs={"accountDeletionConfig/current":{enabled:true,executionEnabled:true,...o.config},["accountDeletionRequests/"+uid]:{uid,status:"processing",stage:"owned-data-removed",...o.request},["accountDeletionFirebaseReviews/"+uid]:{uid,approved:true,accessFenceVerified:true,sharedReferencesReviewed:true,bucket:"synthetic-bucket",fencedAt:{toMillis:()=>0},objects:[{path,generation:"123"}],...o.review}};
 const db={doc:p=>({get:async()=>({data:()=>docs[p]})})},auth={getUser:async()=>({disabled:o.disabled??true})};
 const bucket={name:"synthetic-bucket",getFiles:async({prefix,maxResults,pageToken})=>{
  const all=[...objects].filter(([p])=>p.startsWith(prefix)).sort(),offset=Number(pageToken??0);
  return [all.slice(offset,offset+maxResults).map(([name,generation])=>({name,metadata:{generation}})),offset+maxResults<all.length?{pageToken:String(offset+maxResults)}:null];
 },file:p=>({delete:async({ifGenerationMatch})=>{
  deletes.push([p,ifGenerationMatch]);
  if(o.race||objects.get(p)!==ifGenerationMatch)throw Error("Generation mismatch");
  if(!o.sticky)objects.delete(p);
 }})};
 return {objects,deletes,args:{db,auth,bucket,uid,now}};
}
test("only approved exact generation removed; other account preserved; repeat safe",async()=>{
 const f=fixture();assert.deepEqual(await removeReviewedFirebaseProfiles(f.args),{stage:"live-firebase-profile-verified-empty",count:1,identityDeleted:false});
 assert.deepEqual(f.deletes,[[path,"123"]]);assert.equal(f.objects.get(other),"456");
 assert.equal((await removeReviewedFirebaseProfiles(f.args)).count,0);
});
test("rejects unauthorized, changed, unreviewed and unsafe inventory before deletion",async()=>{
 for(const o of [{config:{executionEnabled:false}},{request:{status:"pending"}},{review:{approved:false}},{review:{bucket:"other"}},{review:{accessFenceVerified:false}},{review:{sharedReferencesReviewed:false}},{review:{fencedAt:{toMillis:()=>now}}},{disabled:false},{review:{objects:[{path:other,generation:"456"}]}},{objects:[[path,"124"]]},{objects:[[path,"123"],["users/"+uid+"/profile/extra.png","1"]]},{objects:[["users/"+uid+"/profile/nested/file.png","2"]]}]){
  const f=fixture(o);await assert.rejects(removeReviewedFirebaseProfiles(f.args));assert.deepEqual(f.deletes,[]);
 }
 for(const o of [{race:true},{sticky:true}])await assert.rejects(removeReviewedFirebaseProfiles(fixture(o).args));
});
test("inventory handles pagination and rejects repeated token",async()=>{
 const f=fixture({objects:Array.from({length:101},(_,i)=>["users/"+uid+"/profile/f"+i+".png","1"])});
 assert.equal((await inventoryFirebaseProfiles(f.args.bucket,uid)).size,101);
 await assert.rejects(inventoryFirebaseProfiles({getFiles:async()=>[[],{pageToken:"same"}]},uid),/pagination/);
});
