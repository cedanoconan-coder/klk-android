// End-to-end bounded deletion rehearsal. Only synthetic identities in disposable local services.
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {api,bucket,storage,relay} from "./helpers/local-supabase-deletion.mjs";
import {removeOwnedFirestoreData} from "../functions/account-deletion-owned-data.mjs";
import {removeReviewedPersonalMedia} from "../functions/account-deletion-reviewed-media.mjs";
import {removeReviewedFirebaseProfiles,inventoryFirebaseProfiles} from "../functions/account-deletion-firebase-profiles.mjs";
import {revokeDeletionRelay} from "../functions/account-deletion-relay.mjs";
const local=k=>{const h=process.env[k]||"";assert.match(h,/^(127\.0\.0\.1|localhost):\d+$/,k+" must be local");return h;};
local("FIREBASE_AUTH_EMULATOR_HOST");local("FIRESTORE_EMULATOR_HOST");
const sh=local("FIREBASE_STORAGE_EMULATOR_HOST");
if(process.env.STORAGE_EMULATOR_HOST)assert.equal(process.env.STORAGE_EMULATOR_HOST,"http://"+sh);
process.env.STORAGE_EMULATOR_HOST="http://"+sh;
const requireAdmin=createRequire(new URL("../functions/package.json",import.meta.url));
const {initializeApp,deleteApp}=requireAdmin("firebase-admin/app");
const {getAuth}=requireAdmin("firebase-admin/auth");
const {getFirestore,Timestamp}=requireAdmin("firebase-admin/firestore");
const {getStorage}=requireAdmin("firebase-admin/storage");
test("one synthetic identity across Firebase and Supabase; fail closed, resume and preserve other owner",{timeout:120000},async()=>{
 const uid="synthetic-"+randomUUID(),other=uid+"-other",now=Date.now();
 const projectId="demo-klk",bucketName="demo-klk.appspot.com";
 const app=initializeApp({projectId,storageBucket:bucketName},"cross-"+randomUUID());
 const auth=getAuth(app),db=getFirestore(app),fbBucket=getStorage(app).bucket(bucketName);
 const config=db.doc("accountDeletionConfig/current"),request=db.doc("accountDeletionRequests/"+uid);
 const personalReview=db.doc("accountDeletionMediaReviews/"+uid),firebaseReview=db.doc("accountDeletionFirebaseReviews/"+uid),relayReview=db.doc("accountDeletionRelayReviews/"+uid);
 const ownPath="avatars/"+uid+"/photo.png",extraPath="covers/"+uid+"/late.png",otherPath="avatars/"+other+"/photo.png";
 const ownFb="users/"+uid+"/profile/photo.png",otherFb="users/"+other+"/profile/photo.png";
 const own=fbBucket.file(ownFb),keep=fbBucket.file(otherFb);
 const args={db,auth,uid,now,storage,relay};
 const fbArgs={db,auth,uid,now,bucket:fbBucket};
 const active=id=>relay.from("e2ee_devices").select("device_id",{count:"exact",head:true}).eq("user_id",id).is("revoked_at",null);
 const files=async(prefix,id)=>(await storage.from(bucket).list(prefix+"/"+id,{limit:100,offset:0})).data;
 const claim=async id=>(await api("/rest/v1/rpc/claim_e2ee_one_time_key",{method:"POST",body:{p_owner_uid:id,p_device_id:"device",p_claiming_uid:"synthetic-caller",p_claiming_device_id:"caller"}})).data;
 try {
  // The preceding local-only test creates this bucket. Assert its private status before use.
  const info=(await api("/storage/v1/bucket/"+bucket)).data;assert.equal(info.public,false);
  for(const id of [uid,other]){
   await auth.createUser({uid:id});
   await db.doc("users/"+id).set({uid:id,synthetic:true});
   await db.doc("publicProfiles/"+id).set({uid:id,synthetic:true});
   await api("/rest/v1/e2ee_devices",{method:"POST",body:{user_id:id,device_id:"device",device_keys:{},curve25519_key:"synthetic-curve",ed25519_key:"synthetic-ed"}});
   await api("/rest/v1/e2ee_one_time_keys",{method:"POST",body:{user_id:id,device_id:"device",key_id:"signed_curve25519:one",key_data:{key:"synthetic"}}});
  }
  for(const p of [ownPath,extraPath,otherPath])await api("/storage/v1/object/"+bucket+"/"+p,{method:"POST",body:"synthetic"});
  await own.save(Buffer.from("synthetic-profile"),{resumable:false,metadata:{contentType:"image/png"}});
  await keep.save(Buffer.from("synthetic-other"),{resumable:false,metadata:{contentType:"image/png"}});
  const generation=(await inventoryFirebaseProfiles(fbBucket,uid)).get(ownFb);assert.match(generation,/^[1-9][0-9]*$/);
  await config.set({enabled:true,executionEnabled:false});await request.set({uid,status:"pending"});
  await assert.rejects(removeOwnedFirestoreData({db,auth,uid}),/execution disabled/);
  assert.equal((await auth.getUser(uid)).disabled,false);
  assert.equal((await active(uid)).count,1);
  await config.update({executionEnabled:true});
  await removeOwnedFirestoreData({db,auth,uid});
  assert.equal((await auth.getUser(uid)).disabled,true);
  assert.equal((await db.doc("users/"+uid).get()).exists,false);
  await assert.rejects(revokeDeletionRelay(args),/Relay review required/);
  await assert.rejects(removeReviewedPersonalMedia(args),/No approved media review/);
  await assert.rejects(removeReviewedFirebaseProfiles(fbArgs),/Profile review required/);
  // Approval and elapsed quiet period are synthetic; the deployed cross-service access fence is not certified here.
  const fencedAt=Timestamp.fromMillis(now-8*86400000);
  await relayReview.set({uid,approved:true,accessFenceVerified:true});
  await personalReview.set({uid,approved:true,uploadFenceVerified:true,sharedReferencesReviewed:true,fencedAt,paths:[ownPath]});
  await firebaseReview.set({uid,approved:true,accessFenceVerified:true,sharedReferencesReviewed:true,bucket:bucketName,fencedAt,objects:[{path:ownFb,generation}]});
  assert.equal((await revokeDeletionRelay(args)).stage,"relay-devices-revoked");
  assert.equal(await claim(uid),null);
  // A changed inventory stops the media phase, preserving both files and the disabled identity.
  await assert.rejects(removeReviewedPersonalMedia(args),/Inventory changed/);
  assert.equal((await files("avatars",uid)).length,1);
  assert.equal((await files("covers",uid)).length,1);
  assert.equal((await own.exists())[0],true);
  assert.equal((await auth.getUser(uid)).disabled,true);
  await personalReview.update({paths:[ownPath,extraPath]});
  // Resume by rechecking the existing bounded stages, not by deleting the identity.
  await removeOwnedFirestoreData({db,auth,uid});await revokeDeletionRelay(args);
  assert.equal((await removeReviewedPersonalMedia(args)).count,2);
  assert.equal((await removeReviewedFirebaseProfiles(fbArgs)).count,1);
  assert.equal((await files("avatars",uid)).length,0);assert.equal((await files("covers",uid)).length,0);
  assert.equal((await own.exists())[0],false);assert.equal((await active(uid)).count,0);
  assert.equal((await removeReviewedPersonalMedia(args)).count,0);
  assert.equal((await removeReviewedFirebaseProfiles(fbArgs)).count,0);
  assert.equal((await auth.getUser(uid)).disabled,true);
  assert.equal((await auth.getUser(other)).disabled,false);
  assert.equal((await db.doc("users/"+other).get()).exists,true);
  assert.equal((await keep.exists())[0],true);
  assert.equal((await files("avatars",other)).length,1);
  assert.equal((await active(other)).count,1);
  assert.equal((await claim(other)).key_id,"signed_curve25519:one");
  assert.equal((await request.get()).data().status,"processing");
  console.log("KLK_CROSS_SERVICE_REHEARSAL: bounded cleanup verified; identity retained disabled; other owner preserved.");
 } finally {
  // No administrative finalization: disposable runner and emulator teardown remove all synthetic fixtures.
  await db.terminate();await deleteApp(app);
 }
});
