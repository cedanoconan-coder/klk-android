// Bounded administrative stage, not exported or deployed. Only live profile objects.
// A separate retention review must account for soft-deleted and versioned objects.
import {classify} from "./account-deletion-media-plan.mjs";
const validUid=u=>typeof u==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(u);
const validGeneration=g=>typeof g==="string"&&/^[1-9][0-9]{0,30}$/.test(g);
export async function inventoryFirebaseProfiles(bucket,uid){
 if(!validUid(uid))throw Error("Invalid UID");
 const prefix="users/"+uid+"/profile/",result=new Map(),tokens=new Set();
 let pageToken;
 do{
  const response=await bucket.getFiles({prefix,autoPaginate:false,maxResults:100,...(pageToken?{pageToken}:{})});
  const [files,next]=response;
  if(!Array.isArray(files)||files.length>100)throw Error("Invalid inventory");
  for(const f of files){
   const path=f?.name,generation=f?.metadata?.generation;
   if(classify(uid,"firebase-profile",path)!=="owned-profile"||!validGeneration(generation)||result.has(path))throw Error("Unsafe profile inventory");
   result.set(path,generation);
   if(result.size>5000)throw Error("Inventory limit exceeded");
  }
  pageToken=next?.pageToken;
  if(next&&(!pageToken||typeof pageToken!=="string"||tokens.has(pageToken)))throw Error("Unstable pagination");
  if(pageToken){tokens.add(pageToken);if(tokens.size>50)throw Error("Inventory page limit exceeded");}
 }while(pageToken);
 return result;
}
export async function removeReviewedFirebaseProfiles({db,auth,bucket,uid,now=Date.now()}){
 if(!validUid(uid)||!Number.isFinite(now))throw Error("Invalid identity");
 const [config,request,review]=await Promise.all([
  db.doc("accountDeletionConfig/current").get(),
  db.doc("accountDeletionRequests/"+uid).get(),
  db.doc("accountDeletionFirebaseReviews/"+uid).get()
 ]);
 const c=config.data(),r=request.data(),v=review.data();
 if(c?.enabled!==true||c.executionEnabled!==true)throw Error("Execution disabled");
 if(r?.uid!==uid||r.status!=="processing"||r.stage!=="owned-data-removed")throw Error("Invalid stage");
 if(v?.uid!==uid||v.approved!==true||v.accessFenceVerified!==true||v.sharedReferencesReviewed!==true||v.bucket!==bucket.name||typeof bucket.name!=="string"||!bucket.name)throw Error("Profile review required");
 const fencedAt=v.fencedAt?.toMillis?.();
 if(!Number.isFinite(fencedAt)||now-fencedAt<7*86400000)throw Error("Upload quiet period incomplete");
 if(!(await auth.getUser(uid)).disabled)throw Error("Account still active");
 if(!Array.isArray(v.objects)||v.objects.length>5000)throw Error("Invalid manifest");
 const allowed=new Map();
 for(const o of v.objects){
  if(classify(uid,"firebase-profile",o?.path)!=="owned-profile"||!validGeneration(o.generation)||allowed.has(o.path))throw Error("Unsafe reviewed object");
  allowed.set(o.path,o.generation);
 }
 const current=await inventoryFirebaseProfiles(bucket,uid);
 for(const [path,generation] of current)if(allowed.get(path)!==generation)throw Error("Inventory changed; new review required");
 // Use the exact generation precondition, never a prefix-wide delete.
 for(const [path,generation] of current)await bucket.file(path).delete({ifGenerationMatch:generation});
 if((await inventoryFirebaseProfiles(bucket,uid)).size)throw Error("Profile objects still present");
 return {stage:"live-firebase-profile-verified-empty",count:current.size,identityDeleted:false};
}
