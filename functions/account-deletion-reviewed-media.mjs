// Unexposed administrative stage. Requires a server-reviewed exact manifest.
// Never delete from shared/legacy paths or directly from storage.objects.
import {classify} from "./account-deletion-media-plan.mjs";
const MIN_QUIET_MS=24*60*60*1000; // conservative upper bound for resumable URLs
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
 for(let i=0;i<paths.length;i+=100){
  const {error}=await bucket.remove(paths.slice(i,i+100));
  if(error)throw Error("Storage removal incomplete");
 }
 // This stage does not claim account deletion is complete: fresh enumeration,
 // reference reconciliation and relay cleanup are separate required stages.
 return {stage:"personal-media-removal-attempted",count:paths.length,identityDeleted:false};
}
