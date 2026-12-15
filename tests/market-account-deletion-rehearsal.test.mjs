// This integration test is deliberately restricted to local emulators and synthetic users.
import {test} from "node:test";
import {removeOwnedFirestoreData} from "../functions/account-deletion-owned-data.mjs";
import {inventoryDeletionReferences} from "../functions/account-deletion-reference-review.mjs";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {initializeApp,deleteApp} from "firebase/app";
import {getAuth,connectAuthEmulator,createUserWithEmailAndPassword,signInWithEmailAndPassword,signOut} from "firebase/auth";
const requireAdmin=createRequire(new URL("../functions/package.json",import.meta.url));
const local=key=>{const host=process.env[key]||"";assert.match(host,/^(localhost|127\.0\.0\.1):\d+$/,"Local emulator required: "+key);return host;};
const authHost=local("FIREBASE_AUTH_EMULATOR_HOST");
local("FIRESTORE_EMULATOR_HOST");
const {initializeApp:adminInit,deleteApp:adminDelete}=requireAdmin("firebase-admin/app");
const {getAuth:adminAuth}=requireAdmin("firebase-admin/auth");
const {getFirestore}=requireAdmin("firebase-admin/firestore");
const projectId="demo-klk";

test("administrative deletion rehearsal: revoke, disable, remove owned records, delete identity last", {timeout:120000},async()=>{
 const admin=adminInit({projectId},"deletion-"+randomUUID());
 const a=adminAuth(admin), db=getFirestore(admin);
 const client=initializeApp({projectId,apiKey:"demo-key",authDomain:"demo-klk.firebaseapp.com"},randomUUID());
 const auth=getAuth(client);connectAuthEmulator(auth,"http://"+authHost,{disableWarnings:true});
 const email="deletion-"+randomUUID()+"@example.test", password="Synthetic-Password-123!";
 const other="fixture-"+randomUUID();
 let uid;
 try{
  uid=(await createUserWithEmailAndPassword(auth,email,password)).user.uid;
  await db.doc("users/"+uid).set({uid,displayName:"Synthetic"});
  await db.doc("users/"+uid+"/pushTokens/test").set({synthetic:true});
  await db.doc("users/"+uid+"/privateData/declaredPhone").set({synthetic:true});
  await db.doc("publicProfiles/"+uid).set({uid,directoryVisible:true});
  await db.doc("contactPrivacy/"+uid).set({synthetic:true});
  await db.doc("abuseGuards/"+uid+"/actions/invite").set({synthetic:true});
  await db.doc("users/"+other).set({uid:other,synthetic:true});
  await db.doc("qrContacts/"+uid+"/members/"+other).set({uid:other});
  await db.doc("qrContacts/"+other+"/members/"+uid).set({uid});
  await db.doc("userBlocks/"+uid+"/blocked/"+other).set({blockedUid:other});
  await db.doc("klkStories/"+uid+"/posts/test").set({authorUid:uid,text:"Synthetic"});
  await db.doc("klkStories/"+uid+"/posts/test/reactions/"+other).set({synthetic:true});
  await db.doc("klkStories/"+other+"/posts/keep").set({authorUid:other,text:"Keep"});
  await db.doc("userBlocks/"+other+"/blocked/"+uid).set({blockedUid:uid});
  await db.doc("accountDeletionRequests/"+uid).set({uid,status:"pending"});
  // Exercise the actual administrative module, not a duplicate cleanup algorithm.
  await assert.rejects(removeOwnedFirestoreData({auth:a,db,uid}),/execution disabled/);
  assert.equal((await a.getUser(uid)).disabled,false);
  await db.doc("accountDeletionConfig/current").set({enabled:true,executionEnabled:true});
  await assert.rejects(removeOwnedFirestoreData({auth:a,db,uid:other}),/No authorized deletion request/);
  assert.equal((await db.doc("users/"+other).get()).exists,true);
  assert.deepEqual(await removeOwnedFirestoreData({auth:a,db,uid}),{stage:"owned-data-removed",identityDeleted:false});
  assert.equal((await a.getUser(uid)).disabled,true);
  assert.equal((await db.doc("accountDeletionRequests/"+uid).get()).data().stage,"owned-data-removed");
  await signOut(auth);
  await assert.rejects(signInWithEmailAndPassword(auth,email,password));
  for(const path of ["users/"+uid,"users/"+uid+"/pushTokens/test","users/"+uid+"/privateData/declaredPhone","publicProfiles/"+uid,"contactPrivacy/"+uid,"abuseGuards/"+uid+"/actions/invite"]){
   assert.equal((await db.doc(path).get()).exists,false,path);
  }
  for(const path of ["qrContacts/"+uid+"/members/"+other,"userBlocks/"+uid+"/blocked/"+other,"klkStories/"+uid+"/posts/test","klkStories/"+uid+"/posts/test/reactions/"+other]){
   assert.equal((await db.doc(path).get()).exists,false,path);
  }
  // A repeated cleanup of the same owned paths must be harmless.
  assert.deepEqual(await removeOwnedFirestoreData({auth:a,db,uid}),{stage:"owned-data-removed",identityDeleted:false});
  // Other users' records and shared references are not removed by this bounded test.
  for(const path of ["users/"+other,"qrContacts/"+other+"/members/"+uid,"userBlocks/"+other+"/blocked/"+uid,"klkStories/"+other+"/posts/keep"]){
   assert.equal((await db.doc(path).get()).exists,true,path);
  }
  await a.deleteUser(uid);
  await assert.rejects(a.getUser(uid),e=>e.code==="auth/user-not-found");
  await db.doc("accountDeletionRequests/"+uid).delete();
  assert.equal((await db.doc("accountDeletionRequests/"+uid).get()).exists,false);
  console.log("KLK_DELETION_REHEARSAL: synthetic account and owned fixtures removed; other profile preserved.");
 }finally{
  await db.doc("accountDeletionConfig/current").delete().catch(()=>{});
  if(uid){
   await a.deleteUser(uid).catch(()=>{});
   for(const path of ["users/"+uid,"abuseGuards/"+uid,"qrContacts/"+uid,"userBlocks/"+uid,"klkStories/"+uid])await db.recursiveDelete(db.doc(path)).catch(()=>{});
   for(const path of ["publicProfiles/"+uid,"contactPrivacy/"+uid,"accountDeletionRequests/"+uid])await db.doc(path).delete().catch(()=>{});
  }
  for(const path of ["users/"+other,"qrContacts/"+other,"userBlocks/"+other,"klkStories/"+other])await db.recursiveDelete(db.doc(path)).catch(()=>{});
  await signOut(auth).catch(()=>{});
  await deleteApp(client);
  await db.terminate();
  await adminDelete(admin);
 }
});

test("reference inventory queries real local Firestore without mutating shared data", {timeout:120000},async()=>{
 const admin=adminInit({projectId},"reference-review-"+randomUUID());
 const auth=adminAuth(admin),db=getFirestore(admin);
 const uid="review-"+randomUUID(),other="other-"+randomUUID(),third="third-"+randomUUID();
 const tag=randomUUID(),config=db.doc("accountDeletionConfig/current"),request=db.doc("accountDeletionRequests/"+uid);
 const fixtures=[
  ["conversations/"+tag+"-1",{members:[uid,other]}],
  ["conversations/"+tag+"-2",{members:[uid,third]}],
  ["conversations/"+tag+"-3",{members:[other,third]}],
  ["klkGroups/"+tag,{members:[uid,other],admin:other}],
  ["qrContactRequests/"+tag,{from:other,to:uid}],
  ["statuses/"+tag,{uid:other,text:"Synthetic other owner"}],
  ["restrictedStatuses/"+tag,{uid:other,audienceUids:[uid]}],
  ["calls/"+tag,{callerUid:other,calleeUid:uid}],
  ["groupCalls/"+tag,{hostUid:other,memberUids:[uid,other]}],
  ["invitations/"+tag,{createdBy:other,redeemedBy:uid}],
  ["supportTickets/"+uid,{message:"Synthetic ticket"}]
 ];
 const args={db,auth,uid,limit:1};
 try{
  await auth.createUser({uid});
  await auth.createUser({uid:other});
  await config.set({enabled:true,executionEnabled:true});
  await request.set({uid,status:"processing",stage:"owned-data-removed"});
  for(const [path,data] of fixtures)await db.doc(path).set(data);
  await assert.rejects(inventoryDeletionReferences(args),/Account still active/);
  await auth.updateUser(uid,{disabled:true});
  const result=await inventoryDeletionReferences(args);
  const counts=Object.fromEntries(result.results.map(x=>[x.category,x]));
  assert.deepEqual(counts["conversations.members"],{category:"conversations.members",count:1,truncated:true});
  for(const category of ["klkGroups.members","qrContactRequests.to","restrictedStatuses.audienceUids","calls.calleeUid","groupCalls.memberUids","invitations.redeemedBy","supportTickets"])assert.equal(counts[category].count,1,category);
  for(const category of ["klkGroups.admin","statuses.uid","calls.callerUid","groupCalls.hostUid","invitations.createdBy"])assert.equal(counts[category].count,0,category);
  assert.equal(result.identityDeletionAuthorized,false);
  assert.equal(result.requiresFurtherReview,true);
  assert.equal(JSON.stringify(result).includes(uid),false);
  assert.equal(JSON.stringify(result).includes("Synthetic ticket"),false);
  const second=await inventoryDeletionReferences({...args,limit:10});
  assert.equal(second.results[0].count,2);
  assert.equal(second.results[0].truncated,false);
  for(const [path,data] of fixtures)assert.deepEqual((await db.doc(path).get()).data(),data,path);
  assert.equal((await auth.getUser(other)).disabled,false);
  assert.equal((await auth.getUser(uid)).disabled,true);
  await config.update({executionEnabled:false});
  await assert.rejects(inventoryDeletionReferences(args),/Review not authorized/);
  console.log("KLK_REFERENCE_REVIEW: local queries, ownership isolation, read-only output and truncation verified.");
 }finally{
  for(const [path] of fixtures)await db.doc(path).delete().catch(()=>{});
  await request.delete().catch(()=>{});
  await config.delete().catch(()=>{});
  for(const id of [uid,other])await auth.deleteUser(id).catch(()=>{});
  await db.terminate();await adminDelete(admin);
 }
});
