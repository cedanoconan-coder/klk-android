import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,setDoc,getDoc,updateDoc,writeBatch,serverTimestamp,Timestamp} from "firebase/firestore";

// Only synthetic versions. Never deploy these rules or treat this as legal acceptance.
const version="test-only-v1";
const original=readFileSync("firestore.rules","utf8");
const anchor="&& validInvitationForProfile()";
const gate=`
        && !exists(/databases/$(database)/documents/users/$(userId)/legalAcceptance/registration)
        && existsAfter(/databases/$(database)/documents/users/$(userId)/legalAcceptance/registration)
        && getAfter(/databases/$(database)/documents/users/$(userId)/legalAcceptance/registration).data.acceptedAt == request.time`;
const record=`
    match /users/{userId}/legalAcceptance/registration {
      allow get: if authenticated() && request.auth.uid == userId;
      allow list, update, delete: if false;
      allow create: if authenticated() && request.auth.uid == userId
        && request.auth.token.get('email_verified', false) == true
        && !exists(/databases/$(database)/documents/users/$(userId))
        && existsAfter(/databases/$(database)/documents/users/$(userId))
        && request.resource.data.keys().hasOnly(['termsVersion','privacyVersion','acceptedAt'])
        && request.resource.data.keys().hasAll(['termsVersion','privacyVersion','acceptedAt'])
        && request.resource.data.termsVersion == 'test-only-v1'
        && request.resource.data.privacyVersion == 'test-only-v1'
        && request.resource.data.acceptedAt == request.time;
    }
`;
const profileAnchor="    match /users/{userId} {";
assert.equal(original.split(anchor).length,2);
assert.equal(original.split(profileAnchor).length,2);
const candidate=original.replace(anchor,anchor+gate).replace(profileAnchor,record+profileAnchor);

test("aceptación legal sintética: atómica, versionada y privada, sin despliegue",async()=>{
 assert.match(process.env.FIRESTORE_EMULATOR_HOST||"",/^(localhost|127\.0\.0\.1):\d+$/);
 const env=await initializeTestEnvironment({projectId:"demo-klk-legal",firestore:{rules:candidate}});
 try {
  await env.clearFirestore();
  const owner="legal-owner",uid="legal-new",other="legal-other",code="LEGALTEST001";
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   for(const id of [owner,other])await setDoc(doc(db,"users",id),{uid:id,displayName:id,updatedAt:Timestamp.now()});
   await setDoc(doc(db,"invitations",code),{createdBy:owner,createdAt:Timestamp.now(),maxUses:1,uses:0,revoked:false});
  });
  const db=env.authenticatedContext(uid,{email_verified:true,email:"legal@example.test"}).firestore();
  const outsider=env.authenticatedContext(other,{email_verified:true}).firestore();
  const receipt=doc(db,"users",uid,"legalAcceptance","registration");
  const body={termsVersion:version,privacyVersion:version,acceptedAt:serverTimestamp()};
  const redeem=(acceptance)=>{
   const b=writeBatch(db);
   b.update(doc(db,"invitations",code),{uses:1});
   b.set(doc(db,"users",uid),{uid,email:"legal@example.test",displayName:"Prueba legal",inviteCode:code,invitedBy:owner,updatedAt:serverTimestamp()});
   b.set(doc(db,"invitations",code,"registrations",uid),{displayName:"Prueba legal",registeredAt:serverTimestamp()});
   if(acceptance)b.set(receipt,acceptance);
   return b.commit();
  };
  await assertFails(setDoc(receipt,body)); // no profile creation
  await assertFails(redeem(null));
  await assertFails(redeem({...body,termsVersion:"old"}));
  await assertFails(redeem({...body,privacyVersion:"draft"}));
  await assertFails(redeem({...body,acceptedAt:Timestamp.fromMillis(1)}));
  await assertFails(redeem({...body,extra:"no"}));
  await env.withSecurityRulesDisabled(async ctx=>{
   assert.equal((await getDoc(doc(ctx.firestore(),"invitations",code))).data().uses,0);
   assert.equal((await getDoc(doc(ctx.firestore(),"users",uid))).exists(),false);
  });
  await assertFails(setDoc(doc(outsider,"users",uid,"legalAcceptance","registration"),body));
  await assertSucceeds(redeem(body));
  assert.equal((await assertSucceeds(getDoc(receipt))).data().termsVersion,version);
  await assertFails(getDoc(doc(outsider,"users",uid,"legalAcceptance","registration")));
  await assertFails(updateDoc(receipt,{termsVersion:"changed"}));
  await assertSucceeds(updateDoc(doc(outsider,"users",other),{displayName:"Cuenta existente",updatedAt:serverTimestamp()}));
 } finally {await env.cleanup();}
});
