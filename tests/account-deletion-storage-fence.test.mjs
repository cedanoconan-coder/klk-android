import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertFails,assertSucceeds} from "@firebase/rules-unit-testing";
import {doc,setDoc,deleteDoc} from "firebase/firestore";
import {ref,uploadBytes} from "firebase/storage";
for(const k of ["FIRESTORE_EMULATOR_HOST","FIREBASE_STORAGE_EMULATOR_HOST"]){
 assert.match(process.env[k]||"",/^(localhost|127\.0\.0\.1):\d+$/,"Local emulator required: "+k);
}
test("candidate storage fence denies old authenticated contexts after request; other user can upload",{timeout:60000},async()=>{
 const env=await initializeTestEnvironment({projectId:"demo-klk",firestore:{rules:readFileSync("firestore.rules","utf8")},storage:{rules:readFileSync("tests/fixtures/storage-deletion-candidate.rules","utf8")}});
 const uid="synthetic-storage-owner",other="synthetic-storage-other",missing="synthetic-storage-no-profile";
 const bucket="gs://demo-klk.appspot.com";
 const ctx=env.authenticatedContext(uid),otherCtx=env.authenticatedContext(other);
 const upload=(c,u,file="picture.png",type="image/png")=>uploadBytes(ref(c.storage(bucket),"users/"+u+"/profile/"+file),new Uint8Array([1,2,3]),{contentType:type});
 const admin=fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore()));
 try{
  await admin(async db=>{await setDoc(doc(db,"users",uid),{uid});await setDoc(doc(db,"users",other),{uid:other});});
  await assertSucceeds(upload(ctx,uid));
  await assertSucceeds(upload(otherCtx,other));
  await assertFails(upload(ctx,other));
  await assertFails(upload(env.unauthenticatedContext(),uid));
  await assertFails(upload(env.authenticatedContext(missing),missing));
  await assertFails(upload(ctx,uid,"bad.txt","text/plain"));
  for(const status of ["pending","processing","completed","unknown"]){
   await admin(db=>setDoc(doc(db,"accountDeletionRequests",uid),{uid,status}));
   await assertFails(upload(ctx,uid,"blocked.png"));
   await assertSucceeds(upload(otherCtx,other));
  }
  await admin(async db=>{await deleteDoc(doc(db,"users",uid));await deleteDoc(doc(db,"accountDeletionRequests",uid));});
  await assertFails(upload(ctx,uid,"old-token.png"));
  await assertSucceeds(upload(otherCtx,other));
 }finally{await env.clearStorage();await env.clearFirestore();await env.cleanup();}
});
