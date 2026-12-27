import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertFails,assertSucceeds} from "@firebase/rules-unit-testing";
import {ref,uploadBytes,getMetadata} from "firebase/storage";

const host=process.env.FIREBASE_STORAGE_EMULATOR_HOST||process.env.STORAGE_EMULATOR_HOST||"";
assert.match(host,/^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\]):\d+$/,"Se exige un emulador Storage local.");
test("profile uploads are owner-only, raster-only, bounded; former global messages remain denied",async()=>{
 const env=await initializeTestEnvironment({projectId:"demo-klk",storage:{rules:readFileSync("storage.rules","utf8")}});
 try{
  const alice=env.authenticatedContext("alice").storage(),bob=env.authenticatedContext("bob").storage(),guest=env.unauthenticatedContext().storage();
  const data=new Uint8Array([137,80,78,71,13,10,26,10]);
  const file=ref(alice,"users/alice/profile/avatar.png");
  await assertSucceeds(uploadBytes(file,data,{contentType:"image/png"}));
  await assertSucceeds(getMetadata(ref(bob,"users/alice/profile/avatar.png")));
  await assertFails(getMetadata(ref(guest,"users/alice/profile/avatar.png")));
  await assertFails(uploadBytes(ref(bob,"users/alice/profile/other.png"),data,{contentType:"image/png"}));
  for(const type of ["image/svg+xml","text/html","application/octet-stream","image/unknown"]){
   await assertFails(uploadBytes(ref(alice,"users/alice/profile/blocked"),data,{contentType:type}));
  }
  await assertFails(uploadBytes(ref(alice,"users/alice/profile/large.png"),new Uint8Array(5*1024*1024+1),{contentType:"image/png"}));
  await assertFails(uploadBytes(ref(alice,"messages/old.png"),data,{contentType:"image/png"}));
 }finally{await env.cleanup();}
});
