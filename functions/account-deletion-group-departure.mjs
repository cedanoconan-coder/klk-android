// Review-only proposal. No writes, membership changes, key rotation or message access.
// A replacement administrator must be an eligible remaining member and explicitly accept.
const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
export function planGroupDeparture({uid,group,eligibleUids=[],successorConsent=null}={}){
 if(!validId(uid)||!group||!Array.isArray(group.members)||group.members.length<1||group.members.length>50||group.members.some(x=>!validId(x))||new Set(group.members).size!==group.members.length||!group.members.includes(group.admin)||!group.members.includes(uid))throw Error("Invalid group membership");
 if(!Array.isArray(eligibleUids)||eligibleUids.some(x=>!validId(x)))throw Error("Invalid eligibility evidence");
 const encrypted=group.encryptionVersion===1;
 if(group.encryptionVersion!==undefined&&!encrypted)throw Error("Unknown encryption protocol");
 const remaining=group.members.filter(x=>x!==uid);
 const eligible=remaining.filter(x=>eligibleUids.includes(x));
 let proposedAdmin=group.admin===uid?null:group.admin;
 let reason="review-required";
 if(remaining.length<2)reason="archive-or-singleton-review";
 else if(group.admin===uid){
  const candidate=successorConsent?.uid;
  if(eligible.includes(candidate)&&successorConsent?.accepted===true&&successorConsent.groupId===group.id&&validId(group.id))proposedAdmin=candidate;
  else reason="successor-consent-required";
 }else if(!eligible.includes(group.admin))reason="remaining-admin-review";
 if(encrypted&&reason==="review-required")reason="key-rotation-required";
 return {mode:"review-only",remaining,proposedAdmin,reason,keyRotationRequired:encrypted,historyPreserved:true,executionAuthorized:false};
}
