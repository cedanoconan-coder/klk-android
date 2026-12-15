// Local emulator integration only. No production credentials, URLs or real users.
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {removeOwnedFirestoreData} from "../functions/account-deletion-owned-data.mjs";
import {removeReviewedFirebaseProfiles,inventoryFirebaseProfiles} from "../functions/account-deletion-firebase-profiles.mjs";
const requireAdmin=createRequire(new URL("../functions/package.json",import.meta.url));
const local=k=>{const host=process.env[k]||"";assert.match(host,/^(127\.0\.0\.1|localhost):\d+$/,k+" must be local");return host;};
local("FIREBASE_AUTH_EMULATOR_HOST");
local("FIRESTORE_EMULATOR_HOST");
const storageHost=local("FIREBASE_STORAGE_EMULATOR_HOST");
if(process.env.STORAGE_EMULATOR_HOST)assert.equal(process.env.STORAGE_EMULATOR_HOST,"http://"+storageHost);
process.env.STORAGE_EMULATOR_HOST="http://"+storageHost;
const {initializeApp,deleteApp}=requireAdmin("firebase-admin/app");
const {getAuth}=requireAdmin("firebase-admin/auth");
const {getFirestore,Timestamp}=requireAdmin("firebase-admin/firestore");
const {getStorage}=requireAdmin("firebase-admin/storage");
test("combined administrative cleanup and reviewed profile objects against actual local emulators", {timeout:120000},async()=>{
 const projectId="demo-klk",bucketName="demo-klk.appspot.com";
 const app=initializeApp({projectId,storageBucket:bucketName},"profile-"+randomUUID());
 const auth=getAuth(app),db=getFirestore(app),bucket=getStorage(app).bucket(bucketName);
 const uid="synthetic-"+randomUUID(),other=uid+"-other";
 const ownPath="users/"+uid+"/profile/photo.png",otherPath="users/"+other+"/profile/photo.png";
 const config=db.doc("accountDeletionConfig/current"),request=db.doc("accountDeletionRequests/"+uid),review=db.doc("accountDeletionFirebaseReviews/"+uid);
 const own=bucket.file(ownPath),keep=bucket.file(otherPath);
 const now=Date.now();
 try {
  await auth.createUser({uid});await auth.createUser({uid:other});
  await db.doc("users/"+uid).set({uid,synthetic:true});await db.doc("users/"+other).set({uid:other,synthetic:true});
  await own.save(Buffer.from("synthetic-profile"),{resumable:false,metadata:{contentType:"image/png"}});
  await keep.save(Buffer.from("synthetic-other"),{resumable:false,metadata:{contentType:"image/png"}});
  const initial=await inventoryFirebaseProfiles(bucket,uid);
  assert.deepEqual([...initial.keys()],[ownPath]);
  const generation=initial.get(ownPath);assert.match(generation,/^[1-9][0-9]*$/);
  await config.set({enabled:true,executionEnabled:true});
  await request.set({uid,status:"pending"});
  await assert.rejects(removeReviewedFirebaseProfiles({db,auth,bucket,uid,now}),/Invalid stage/);
  assert.equal((await own.exists())[0],true);
  await removeOwnedFirestoreData({db,auth,uid});
  assert.equal((await auth.getUser(uid)).disabled,true);
  assert.equal((await auth.getUser(other)).disabled,false);
  await assert.rejects(removeReviewedFirebaseProfiles({db,auth,bucket,uid,now}),/Profile review required/);
  assert.equal((await own.exists())[0],true);
  const approved={uid,approved:true,accessFenceVerified:true,sharedReferencesReviewed:true,bucket:bucketName,
   fencedAt:Timestamp.fromMillis(now-8*86400000),objects:[{path:ownPath,generation}]};
  // Simulated time/approval evidence only; this does not prove a deployed access fence.
  await review.set({...approved,objects:[{path:ownPath,generation:generation+"1"}]});
  await assert.rejects(removeReviewedFirebaseProfiles({db,auth,bucket,uid,now}),/Inventory changed/);
  assert.equal((await own.exists())[0],true);
  await review.set(approved);
  assert.deepEqual(await removeReviewedFirebaseProfiles({db,auth,bucket,uid,now}),{stage:"live-firebase-profile-verified-empty",count:1,identityDeleted:false});
  assert.equal((await own.exists())[0],false);
  assert.equal((await keep.exists())[0],true);
  assert.equal((await db.doc("users/"+other).get()).exists,true);
  assert.equal((await auth.getUser(uid)).disabled,true);
  assert.equal((await removeReviewedFirebaseProfiles({db,auth,bucket,uid,now})).count,0);
  console.log("KLK_PROFILE_INTEGRATION: reviewed synthetic object removed; other profile and disabled identity preserved.");
 } finally {
  // Only local emulator fixtures. Never remove an entire bucket or real account.
  for(const file of [own,keep])await file.delete({ignoreNotFound:true}).catch(()=>{});
  for(const id of [uid,other])await auth.deleteUser(id).catch(()=>{});
  for(const d of [config,request,review,db.doc("users/"+uid),db.doc("users/"+other)])await d.delete().catch(()=>{});
  await db.terminate();await deleteApp(app);
 }
});
