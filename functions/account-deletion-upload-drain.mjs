// Offline rehearsal: evaluates evidence, does not cancel uploads or mutate providers.
const providers=["firebase-storage","supabase-storage","drive-backup"];
const stamp=v=>Number.isSafeInteger(v)&&v>=0;
export function assessUploadDrain({uid,now,evidence}={}){
 if(typeof uid!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||!stamp(now))throw Error("Invalid account or time");
 const pending=[];
 for(const provider of providers){
  const e=evidence?.[provider];
  // Require a provider-specific, independently reviewed cutoff, not a universal TTL.
  const valid=e?.uid===uid&&e.fenceVerified===true&&e.oldClientsReviewed===true&&e.retentionReviewed===true&&e.inFlightVerified===true&&e.pendingCount===0&&e.inventoryComplete===true&&stamp(e.fencedAt)&&stamp(e.safeAfter)&&stamp(e.inventoryAt)&&e.fencedAt<=e.safeAfter&&e.safeAfter<=e.inventoryAt&&e.inventoryAt<=now&&typeof e.reference==="string"&&e.reference.trim().length>0;
  if(!valid)pending.push(provider);
 }
 return {readyForReview:pending.length===0,pending,identityDeleted:false};
}
