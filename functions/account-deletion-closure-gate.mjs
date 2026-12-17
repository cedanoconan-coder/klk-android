// Read-only rehearsal gate. No SDK, no mutations, no deletion, no production caller.
// Evidence must eventually come from independently verified administrative records,
// not client input. This module only evaluates synthetic evidence in CI.
export const REQUIRED_CHECKS=Object.freeze([
 "requestAuthorized","identityDisabled","sessionsRevoked","oldTokenAccessDenied",
 "ownedFirestoreVerified","incomingReferencesReviewed","sharedContentResolved",
 "personalMediaVerified","sharedAndLegacyMediaResolved","firebaseStorageVerified",
 "uploadFenceVerified","relayDevicesRevoked","relayRetentionResolved",
 "backupsResolved","retentionExceptionsDocumented","legalPolicyApproved",
 "externalRequestChannelVerified","otherAccountsPreserved"
]);
const safeUid=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,120}$/.test(s);
export function assessDeletionClosure({uid,request,evidence}={}){
 if(!safeUid(uid))throw Error("Invalid identity");
 if(request?.uid!==uid||request.status!=="processing")return {readyForReview:false,identityDeleted:false,missing:["authorized-processing-request"]};
 const missing=[];
 for(const check of REQUIRED_CHECKS){
  const row=evidence?.[check];
  if(row?.uid!==uid||row.verified!==true||typeof row.reference!=="string"||!row.reference.trim()||row.reference.length>200)missing.push(check);
 }
 return {readyForReview:missing.length===0,identityDeleted:false,missing};
}
