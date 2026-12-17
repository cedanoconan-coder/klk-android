import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,setDoc,updateDoc,getDoc,serverTimestamp,Timestamp} from "firebase/firestore";
assert.match(process.env.FIRESTORE_EMULATOR_HOST||"",/^(localhost|127\.0\.0\.1):\d+$/);
test("successor acceptance is private, explicit, immutable, and does not change membership",{timeout:60000},async()=>{
 const base=readFileSync("firestore.rules","utf8"),fragment=readFileSync("tests/fixtures/group-succession-candidate.rules","utf8");
 const anchor="    match /accountDeletionConfig/{id} {";
 assert.equal(base.split(anchor).length,2);
 const env=await initializeTestEnvironment({projectId:"demo-klk",firestore:{rules:base.replace(anchor,fragment+"\n"+anchor)}});
 const owner="synthetic-departing",candidate="synthetic-successor",other="synthetic-other",group="synthetic-group";
 const path="accountDeletionGroupSuccession/"+group;
 const db=u=>env.authenticatedContext(u).firestore();
 const admin=fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore()));
 const offer={groupId:group,departingUid:owner,candidateUid:candidate,status:"pending",expiresAt:Timestamp.fromMillis(Date.now()+600000)};
 const groupData={members:[owner,candidate,other],admin:owner};
 const accept={status:"accepted",acceptedAt:serverTimestamp()};
 try{
  await admin(async d=>{
   for(const u of [owner,candidate,other])await setDoc(doc(d,"users",u),{uid:u});
   await setDoc(doc(d,"klkGroups",group),groupData);
   await setDoc(doc(d,"accountDeletionRequests",owner),{uid:owner,status:"processing"});
   await setDoc(doc(d,path),offer);
  });
  await assertSucceeds(getDoc(doc(db(candidate),path)));
  await assertFails(getDoc(doc(db(other),path)));
  await assertFails(updateDoc(doc(db(owner),path),accept));
  await assertFails(updateDoc(doc(db(other),path),accept));
  await assertFails(updateDoc(doc(db(candidate),path),{...accept,candidateUid:other}));
  await assertFails(updateDoc(doc(db(candidate),path),{...accept,acceptedAt:Timestamp.fromMillis(1)}));
  await admin(d=>setDoc(doc(d,path),{...offer,expiresAt:Timestamp.fromMillis(1)}));
  await assertFails(updateDoc(doc(db(candidate),path),accept));
  await admin(async d=>{await setDoc(doc(d,path),offer);await setDoc(doc(d,"klkGroups",group),{...groupData,encryptionVersion:1});});
  await assertFails(updateDoc(doc(db(candidate),path),accept));
  await admin(d=>setDoc(doc(d,"klkGroups",group),groupData));
  await assertSucceeds(updateDoc(doc(db(candidate),path),accept));
  await assertFails(updateDoc(doc(db(candidate),path),accept));
  await assertFails(updateDoc(doc(db(candidate),"klkGroups",group),{admin:candidate}));
  await admin(async d=>assert.deepEqual((await getDoc(doc(d,"klkGroups",group))).data(),groupData));
 }finally{await env.clearFirestore();await env.cleanup();}
});
