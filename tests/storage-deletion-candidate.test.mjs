import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,setDoc,deleteDoc} from "firebase/firestore";
import {ref,uploadBytes,getMetadata} from "firebase/storage";
test("candidate profile storage blocks old account tokens and preserves other members", {timeout:90000}, async()=>{
 for(const k of ["FIRESTORE_EMULATOR_HOST","FIREBASE_STORAGE_EMULATOR_HOST"]){
   assert.match(process.env[k]||"",/^(localhost|127\.0\.0\.1):\d+$/,k+" must be local");
 }
 const env=await initializeTestEnvironment({projectId:"demo-klk",firestore:{rules:readFileSync("firestore.rules","utf8")},storage:{rules:readFileSync("tests/storage-deletion-candidate.rules","utf8")}});
 try {
   const a="synthetic-owner",b="synthetic-other";
   await env.withSecurityRulesDisabled(async c=>{
     await setDoc(doc(c.firestore(),"users",a),{uid:a});
     await setDoc(doc(c.firestore(),"users",b),{uid:b});
   });
   const owner=env.authenticatedContext(a).storage(),other=env.authenticatedContext(b).storage(),outsider=env.authenticatedContext("synthetic-no-profile").storage(),anon=env.unauthenticatedContext().storage();
   const p=id=>"users/"+id+"/profile/test.png";
   const put=(s,id)=>uploadBytes(ref(s,p(id)),new Uint8Array([1,2,3]),{contentType:"image/png"});
   await assertSucceeds(put(owner,a));await assertSucceeds(put(other,b));
   await assertSucceeds(getMetadata(ref(other,p(a))));
   await assertFails(put(other,a));await assertFails(getMetadata(ref(outsider,p(a))));await assertFails(getMetadata(ref(anon,p(a))));
   await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),"accountDeletionRequests",a),{uid:a,status:"pending"}));
   await assertSucceeds(put(owner,a));
   await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),"accountDeletionRequests",a),{uid:a,status:"processing"}));
   await assertFails(put(owner,a));
   await env.withSecurityRulesDisabled(async c=>deleteDoc(doc(c.firestore(),"users",a)));
   await assertFails(put(owner,a));await assertFails(getMetadata(ref(owner,p(b))));await assertFails(getMetadata(ref(other,p(a))));
   await assertSucceeds(put(other,b));await assertSucceeds(getMetadata(ref(other,p(b))));
 } finally {await env.cleanup();}
});
