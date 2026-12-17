// Candidate only: no SDK, no deployment, no client-callable function.
// Adapter must enumerate every live object version under the exact prefix,
// and remove a specific generation with a generation-match precondition.
// The production adapter, IAM, upload fence and retention/versioning review are not implemented.
import {classify} from "./account-deletion-media-plan.mjs";
const validUid=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const safeGeneration=s=>typeof s==="string"&&/^[1-9][0-9]{0,30}$/.test(s);
const LIMIT=5000;
const key=x=>JSON.stringify([x.path,x.generation]);
function verifyEntry(uid,entry){
 if(!entry||classify(uid,"firebase-profile",entry.path)!=="owned-profile"||!safeGeneration(entry.generation))throw Error("Unsafe profile object");
 return {path:entry.path,generation:entry.generation};
}
export async function inventoryProfileObjects({uid,adapter}){
 if(!validUid(uid))throw Error("Invalid UID");
 const prefix="users/"+uid+"/profile/";
 const found=new Map(),tokens=new Set();
 let cursor=null;
 for(let page=0;page<=LIMIT;page++){
  const result=await adapter.list({prefix,cursor,limit:100});
  if(!result||!Array.isArray(result.entries)||result.entries.length>100||!("nextCursor" in result))throw Error("Incomplete profile inventory");
  for(const item of result.entries){
   const entry=verifyEntry(uid,item),id=key(entry);
   if(found.has(id)||found.size>=LIMIT)throw Error("Unstable or oversized inventory");
   found.set(id,entry);
  }
  if(result.nextCursor===null)return [...found.values()].sort((a,b)=>key(a).localeCompare(key(b)));
  if(typeof result.nextCursor!=="string"||!result.nextCursor||tokens.has(result.nextCursor))throw Error("Invalid pagination");
  tokens.add(result.nextCursor);cursor=result.nextCursor;
 }
 throw Error("Inventory incomplete");
}
export async function rehearseReviewedProfileRemoval({uid,db,auth,adapter}){
 if(!validUid(uid))throw Error("Invalid UID");
 const [cfg,req,review]=await Promise.all([
  db.doc("accountDeletionConfig/current").get(),
  db.doc("accountDeletionRequests/"+uid).get(),
  db.doc("accountDeletionFirebaseProfileReviews/"+uid).get()
 ]);
 const c=cfg.data(),r=req.data(),v=review.data();
 if(c?.enabled!==true||c.executionEnabled!==true)throw Error("Execution disabled");
 if(r?.uid!==uid||r.status!=="processing"||r.stage!=="owned-data-removed")throw Error("Invalid request stage");
 if(v?.uid!==uid||v.approved!==true||v.uploadFenceVerified!==true||v.versionRetentionReviewed!==true||v.sharedReferencesReviewed!==true)throw Error("Profile review required");
 if(!(await auth.getUser(uid)).disabled)throw Error("Account still active");
 if(!Array.isArray(v.objects)||v.objects.length>LIMIT)throw Error("Invalid manifest");
 const approved=new Set(v.objects.map(x=>key(verifyEntry(uid,x))));
 const current=await inventoryProfileObjects({uid,adapter});
 if(current.some(x=>!approved.has(key(x))))throw Error("Inventory changed; review required");
 for(const entry of current){
  // Adapter contract: fail if generation differs, never delete by prefix.
  await adapter.removeExact({path:entry.path,generation:entry.generation,ifGenerationMatch:entry.generation});
 }
 if((await inventoryProfileObjects({uid,adapter})).length)throw Error("Profile objects remain");
 return {stage:"firebase-profile-candidate-verified-empty",count:current.length,identityDeleted:false};
}
