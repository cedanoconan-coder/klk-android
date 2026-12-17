import {test} from "node:test";
import assert from "node:assert/strict";
import {inventoryProfileObjects,rehearseReviewedProfileRemoval} from "../functions/account-deletion-firebase-profile.mjs";
const uid="synthetic-owner",file={path:"users/"+uid+"/profile/a.png",generation:"123"},other={path:"users/other/profile/a.png",generation:"444"};
function fixture(o={}){
 const objects=[...(o.objects??[file,other])],calls=[];
 const docs={"accountDeletionConfig/current":{enabled:true,executionEnabled:true,...o.config},["accountDeletionRequests/"+uid]:{uid,status:"processing",stage:"owned-data-removed",...o.request},["accountDeletionFirebaseProfileReviews/"+uid]:{uid,approved:true,uploadFenceVerified:true,versionRetentionReviewed:true,sharedReferencesReviewed:true,objects:[file],...o.review}};
 const db={doc:p=>({get:async()=>({data:()=>docs[p]})})};
 const auth={getUser:async()=>({disabled:o.disabled??true})};
 const adapter={list:async({prefix,cursor,limit})=>{assert.equal(prefix,"users/"+uid+"/profile/");const rows=objects.filter(x=>x.path.startsWith(prefix));const offset=cursor?Number(cursor):0;return {entries:rows.slice(offset,offset+limit),nextCursor:rows.length>offset+limit?String(offset+limit):null};},removeExact:async x=>{calls.push(x);const idx=objects.findIndex(y=>y.path===x.path&&y.generation===x.ifGenerationMatch);if(idx<0||o.conflict)throw Error("Generation conflict");if(!o.sticky)objects.splice(idx,1);}};
 return {objects,calls,args:{uid,db,auth,adapter}};
}
test("exact reviewed generations only; other user remains; safe retry",async()=>{
 const f=fixture();assert.deepEqual(await rehearseReviewedProfileRemoval(f.args),{stage:"firebase-profile-candidate-verified-empty",count:1,identityDeleted:false});
 assert.deepEqual(f.objects,[other]);assert.deepEqual(f.calls,[{...file,ifGenerationMatch:file.generation}]);
 assert.equal((await rehearseReviewedProfileRemoval(f.args)).count,0);
});
test("missing authorization, upload fence, retention review, foreign or changed generation block before removal",async()=>{
 for(const o of [{config:{executionEnabled:false}},{request:{status:"pending"}},{review:{approved:false}},{review:{uploadFenceVerified:false}},{review:{versionRetentionReviewed:false}},{review:{sharedReferencesReviewed:false}},{review:{objects:[other]}},{disabled:false},{objects:[{...file,generation:"124"},other]},{objects:[{...file,path:"users/"+uid+"/profile/nested/a.png"}]}]){
  const f=fixture(o);await assert.rejects(rehearseReviewedProfileRemoval(f.args));assert.deepEqual(f.calls,[]);
 }
 for(const o of [{sticky:true},{conflict:true}])await assert.rejects(rehearseReviewedProfileRemoval(fixture(o).args));
});
test("pagination is bounded, exact and rejects repeated cursors and foreign results",async()=>{
 const objects=Array.from({length:101},(_,i)=>({path:"users/"+uid+"/profile/a"+i+".png",generation:String(i+1)}));
 assert.equal((await inventoryProfileObjects(fixture({objects}).args)).length,101);
 for(const list of [async()=>({entries:[other],nextCursor:null}),async()=>({entries:[],nextCursor:"same"}),async()=>({entries:[file,file],nextCursor:null}),async()=>({entries:[]})]){
  await assert.rejects(inventoryProfileObjects({uid,adapter:{list}}));
 }
});
