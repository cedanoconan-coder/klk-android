// This integration test is deliberately restricted to local emulators and synthetic users.
import {test} from "node:test";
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
  await db.doc("accountDeletionRequests/"+uid).set({uid,status:"pending"});
  await a.revokeRefreshTokens(uid);
  await a.updateUser(uid,{disabled:true});
  assert.equal((await a.getUser(uid)).disabled,true);
  await signOut(auth);
  await assert.rejects(signInWithEmailAndPassword(auth,email,password));
  // This is a bounded rehearsal, not the full production deletion process.
  for(const path of ["users/"+uid,"abuseGuards/"+uid]){
   await db.recursiveDelete(db.doc(path));
  }
  for(const path of ["publicProfiles/"+uid,"contactPrivacy/"+uid]){
   await db.doc(path).delete();
  }
  for(const path of ["users/"+uid,"users/"+uid+"/pushTokens/test","users/"+uid+"/privateData/declaredPhone","publicProfiles/"+uid,"contactPrivacy/"+uid,"abuseGuards/"+uid+"/actions/invite"]){
   assert.equal((await db.doc(path).get()).exists,false,path);
  }
  assert.equal((await db.doc("users/"+other).get()).exists,true);
  await a.deleteUser(uid);
  await assert.rejects(a.getUser(uid),e=>e.code==="auth/user-not-found");
  await db.doc("accountDeletionRequests/"+uid).delete();
  assert.equal((await db.doc("accountDeletionRequests/"+uid).get()).exists,false);
  console.log("KLK_DELETION_REHEARSAL: synthetic account and owned fixtures removed; other profile preserved.");
 }finally{
  if(uid){
   await a.deleteUser(uid).catch(()=>{});
   for(const path of ["users/"+uid,"abuseGuards/"+uid])await db.recursiveDelete(db.doc(path)).catch(()=>{});
   for(const path of ["publicProfiles/"+uid,"contactPrivacy/"+uid,"accountDeletionRequests/"+uid])await db.doc(path).delete().catch(()=>{});
  }
  await db.doc("users/"+other).delete().catch(()=>{});
  await signOut(auth).catch(()=>{});
  await deleteApp(client);
  await db.terminate();
  await adminDelete(admin);
 }
});
