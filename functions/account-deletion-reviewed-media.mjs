// Unexposed administrative stage. Requires a server-reviewed exact manifest.
// Never delete from shared/legacy paths or directly from storage.objects.
import {classify} from "./account-deletion-media-plan.mjs";
const MIN_QUIET_MS=24*60*60*1000; // conservative upper bound for resumable URLs
// Scan only canonical personal-media prefixes; nested or unfamiliar entries require review.
export async function listCanonicalPersonalMedia(bucket,uid){
 if(typeof uid!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(uid))throw Error("Invalid UID");
 const seen=new Set();
 for(const kind of ["avatars","covers","statuses"]){
  const prefix=kind+"/"+uid;
  for(let offset=0;;offset+=100){
   if(offset>5000)throw Error("Inventory limit exceeded");
   const {data,error}=await bucket.list(prefix,{limit:100,offset,sortBy:{column:"name",order:"asc"}});
   if(error||!Array.isArray(data)||data.length>100)throw Error("Inventory incomplete");
   for(const item of data){
    if(typeof item?.id!=="string"||!item.id||typeof item.name!=="string"||item.name.includes("/"))throw Error("Unexpected media entry");
    const path=prefix+"/"+item.name;
    if(classify(uid,"Chat-media",path)!=="owned-personal-review-references"||seen.has(path))throw Error("Unsafe or unstable inventory");
    seen.add(path);
    if(seen.size>5000)throw Error("Inventory limit exceeded");
   }
   if(data.length<100)break;
  }
 }
 return [...seen].sort();
}
export async function removeReviewedPersonalMedia({db,auth,storage,uid,now=Date.now()}){
 if(typeof uid!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(uid))throw Error("Invalid UID");
 const [cfg,req,manifest]=await Promise.all([
  db.doc("accountDeletionConfig/current").get(),
  db.doc("accountDeletionRequests/"+uid).get(),
  db.doc("accountDeletionMediaReviews/"+uid).get()
 ]);
 if(cfg.data()?.enabled!==true||cfg.data()?.executionEnabled!==true)throw Error("Execution disabled");
 const record=req.data(),review=manifest.data();
 if(record?.uid!==uid||record.status!=="processing"||record.stage!=="owned-data-removed")throw Error("Invalid request stage");
 if(review?.uid!==uid||review.approved!==true||review.uploadFenceVerified!==true||review.sharedReferencesReviewed!==true)throw Error("No approved media review");
 const fencedAt=review.fencedAt?.toMillis?.();
 if(!Number.isFinite(fencedAt)||!Number.isFinite(now)||now-fencedAt<MIN_QUIET_MS)throw Error("Upload quiet period incomplete");
 if(!(await auth.getUser(uid)).disabled)throw Error("Account still active");
 if(!Array.isArray(review.paths)||review.paths.length>5000)throw Error("Invalid manifest");
 const paths=[...new Set(review.paths)];
 if(paths.some(path=>classify(uid,"Chat-media",path)!=="owned-personal-review-references"))throw Error("Unsafe media path");
 const bucket=storage.from("Chat-media");
 const current=await listCanonicalPersonalMedia(bucket,uid);
 const approved=new Set(paths);
 if(current.some(path=>!approved.has(path)))throw Error("Inventory changed; new review required");
 for(let i=0;i<current.length;i+=100){
  const {error}=await bucket.remove(current.slice(i,i+100));
  if(error)throw Error("Storage removal incomplete");
 }
 if((await listCanonicalPersonalMedia(bucket,uid)).length)throw Error("Media still present; review required");
 // Shared/legacy media, Firebase Storage, relay and identity are not finalized.
 return {stage:"canonical-personal-media-verified-empty",count:current.length,identityDeleted:false};
}
