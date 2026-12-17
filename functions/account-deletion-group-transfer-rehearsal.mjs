// LOCAL EMULATOR ONLY. Not an exported Cloud Function or production executor.
// Atomically revalidate and apply a previously accepted offer in an unencrypted group.
import {planGroupDeparture} from "./account-deletion-group-departure.mjs";
const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
export async function rehearseGroupTransfer({db,uid,groupId,now=Date.now()}={}){
 if(!/^(localhost|127\.0\.0\.1):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||"")||db?.projectId!=="demo-klk")throw Error("Local demo emulator required");
 if(!validId(uid)||!validId(groupId)||!Number.isSafeInteger(now))throw Error("Invalid transfer");
 const cfg=db.doc("accountDeletionConfig/current"),req=db.doc("accountDeletionRequests/"+uid),group=db.doc("klkGroups/"+groupId),offer=db.doc("accountDeletionGroupSuccession/"+groupId),departing=db.doc("users/"+uid);
 return db.runTransaction(async tx=>{
  const [c,r,g,o,d]=await Promise.all([cfg,req,group,offer,departing].map(ref=>tx.get(ref)));
  const settings=c.data(),request=r.data(),data=g.data(),accepted=o.data();
  if(settings?.enabled!==true||settings.executionEnabled!==true)throw Error("Execution disabled");
  if(request?.uid!==uid||request.status!=="processing"||request.stage!=="owned-data-removed"||d.exists)throw Error("Departure not ready");
  if(!data||Object.hasOwn(data,"encryptionVersion"))throw Error("Encrypted or missing group");
  if(accepted?.groupId!==groupId||accepted.departingUid!==uid||!validId(accepted.candidateUid)||accepted.candidateUid===uid)throw Error("Invalid offer");
  const candidate=accepted.candidateUid;
  if(accepted.status==="applied"&&data.admin===candidate&&Array.isArray(data.members)&&!data.members.includes(uid)&&data.members.includes(candidate))return {stage:"already-applied",identityDeleted:false};
  const expires=accepted.expiresAt?.toMillis?.(),at=accepted.acceptedAt?.toMillis?.();
  if(accepted.status!=="accepted"||!Number.isFinite(expires)||!Number.isFinite(at)||at>now||now>=expires||at>=expires)throw Error("Consent absent or expired");
  const [member,memberRequest]=await Promise.all([tx.get(db.doc("users/"+candidate)),tx.get(db.doc("accountDeletionRequests/"+candidate))]);
  if(!member.exists||memberRequest.exists||data.admin!==uid)throw Error("Successor not eligible");
  const plan=planGroupDeparture({uid,group:{...data,id:groupId},eligibleUids:[candidate],successorConsent:{uid:candidate,groupId,accepted:true}});
  if(plan.reason!=="review-required"||plan.proposedAdmin!==candidate||plan.keyRotationRequired)throw Error("Group requires review");
  tx.update(group,{members:plan.remaining,admin:candidate});
  tx.update(offer,{status:"applied"});
  return {stage:"group-transferred",identityDeleted:false};
 });
}
