// This integration test is deliberately restricted to local emulators and synthetic users.
import {test} from "node:test";
import {removeOwnedFirestoreData} from "../functions/account-deletion-owned-data.mjs";
import {inventoryKnownReferences} from "../functions/account-deletion-reference-inventory.mjs";
import {rehearseGroupTransfer} from "../functions/account-deletion-group-transfer-rehearsal.mjs";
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
  await db.doc("qrContactRequests/"+uid+"_"+other).set({from:uid,to:other});
  await db.doc("qrContactRequests/"+other+"_"+uid).set({from:other,to:uid});
  await db.doc("restrictedStatuses/synthetic-"+uid).set({uid:other,audienceUids:[uid]});
  const chat="synthetic-"+uid,group="synthetic-"+uid;
  await db.doc("conversations/"+chat).set({members:[uid,other]});
  await db.doc("conversations/"+chat+"/messages/keep").set({uid:other,text:"Synthetic"});
  await db.doc("klkGroups/"+group).set({members:[uid,other],admin:uid});
  await db.doc("klkGroups/"+group+"/messages/keep").set({uid:other,text:"Synthetic"});
  await db.doc("klkGroups/other-"+uid).set({members:[other,"unrelated"],admin:other});
  const references=await inventoryKnownReferences({db,uid});
  const count=(c,f)=>references.results.find(x=>x.collection===c&&x.field===f).count;
  assert.equal(count("qrContactRequests","from"),1);
  assert.equal(count("qrContactRequests","to"),1);
  assert.equal(count("restrictedStatuses","audienceUids"),1);
  assert.equal(count("conversations","members"),1);
  assert.equal(count("klkGroups","members"),1);
  assert.equal(count("klkGroups","admin"),1);
  assert.equal(references.complete,false);
  assert.equal((await db.doc("restrictedStatuses/synthetic-"+uid).get()).exists,true);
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
  for(const path of ["conversations/"+chat,"conversations/"+chat+"/messages/keep","klkGroups/"+group,"klkGroups/"+group+"/messages/keep","klkGroups/other-"+uid])assert.equal((await db.doc(path).get()).exists,true,path);
  await a.deleteUser(uid);
  await assert.rejects(a.getUser(uid),e=>e.code==="auth/user-not-found");
  await db.doc("accountDeletionRequests/"+uid).delete();
  assert.equal((await db.doc("accountDeletionRequests/"+uid).get()).exists,false);
  console.log("KLK_DELETION_REHEARSAL: synthetic account and owned fixtures removed; other profile preserved.");
 }finally{
  await db.doc("accountDeletionConfig/current").delete().catch(()=>{});
  if(uid){
   for(const path of ["conversations/synthetic-"+uid,"klkGroups/synthetic-"+uid,"klkGroups/other-"+uid])await db.recursiveDelete(db.doc(path)).catch(()=>{});
   for(const path of ["qrContactRequests/"+uid+"_"+other,"qrContactRequests/"+other+"_"+uid,"restrictedStatuses/synthetic-"+uid])await db.doc(path).delete().catch(()=>{});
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

test("group transfer is atomic, preserves history, rejects expired consent and encrypted groups",{timeout:60000},async()=>{
 const admin=adminInit({projectId},"group-transfer-"+randomUUID()),db=getFirestore(admin);
 const uid="departing-"+randomUUID(),candidate="successor-"+randomUUID(),other="member-"+randomUUID(),groupId="group-"+randomUUID();
 const group=db.doc("klkGroups/"+groupId),offer=db.doc("accountDeletionGroupSuccession/"+groupId),request=db.doc("accountDeletionRequests/"+uid),profile=db.doc("users/"+candidate),candidateRequest=db.doc("accountDeletionRequests/"+candidate),cfg=db.doc("accountDeletionConfig/current"),message=group.collection("messages").doc("keep");
 const now=Date.now(),data={members:[uid,candidate,other],admin:uid,name:"Synthetic"},consent={groupId,departingUid:uid,candidateUid:candidate,status:"accepted",acceptedAt:new Date(now-1000),expiresAt:new Date(now+60000)};
 const run=()=>rehearseGroupTransfer({db,uid,groupId,now});
 try{
  await cfg.set({enabled:true,executionEnabled:true});
  await request.set({uid,status:"processing",stage:"owned-data-removed"});
  await profile.set({uid:candidate});
  await group.set(data);await message.set({uid:other,text:"Preserve"});
  await offer.set({...consent,status:"pending"});
  await assert.rejects(run(),/Consent/);
  await offer.set({...consent,expiresAt:new Date(now-1)});
  await assert.rejects(run(),/Consent/);
  await offer.set(consent);
  await cfg.set({enabled:true,executionEnabled:false});
  await assert.rejects(run(),/Execution disabled/);
  await cfg.set({enabled:true,executionEnabled:true});
  await db.doc("users/"+uid).set({uid});
  await assert.rejects(run(),/Departure not ready/);
  await db.doc("users/"+uid).delete();
  await candidateRequest.set({uid:candidate,status:"pending"});
  await assert.rejects(run(),/eligible/);await candidateRequest.delete();
  await group.set({...data,encryptionVersion:1});await assert.rejects(run(),/Encrypted/);
  await group.set(data);
  assert.equal((await offer.get()).data().status,"accepted");
  assert.equal((await group.get()).data().admin,uid);
  const outcomes=await Promise.all([run(),run()]);
  assert.deepEqual(outcomes.map(x=>x.stage).sort(),["already-applied","group-transferred"]);
  assert.ok(outcomes.every(x=>x.identityDeleted===false));
  assert.deepEqual((await group.get()).data(),{...data,members:[candidate,other],admin:candidate});
  assert.equal((await offer.get()).data().status,"applied");
  assert.equal((await message.get()).data().text,"Preserve");
  assert.deepEqual(await run(),{stage:"already-applied",identityDeleted:false});
 }finally{
  await db.recursiveDelete(group);for(const ref of [offer,request,profile,candidateRequest,cfg,db.doc("users/"+uid)])await ref.delete();
  await db.terminate();await adminDelete(admin);
 }
});
