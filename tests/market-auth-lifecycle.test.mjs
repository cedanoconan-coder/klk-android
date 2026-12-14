import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import {initializeApp,deleteApp} from "firebase/app";
import {getAuth,connectAuthEmulator,createUserWithEmailAndPassword,sendEmailVerification,applyActionCode,reload,getIdToken,sendPasswordResetEmail,confirmPasswordReset,signInWithEmailAndPassword,signOut} from "firebase/auth";
import {getFirestore,connectFirestoreEmulator,doc,setDoc,getDoc,writeBatch,serverTimestamp,Timestamp,terminate} from "firebase/firestore";

const local=key=>{const host=process.env[key]||"";assert.match(host,/^(localhost|127\.0\.0\.1):\d+$/,"Se exige "+key+" local");return host;};
const authHost=local("FIREBASE_AUTH_EMULATOR_HOST"),fireHost=local("FIRESTORE_EMULATOR_HOST");
const projectId="demo-klk";
async function oob(email,type){
 const r=await fetch("http://"+authHost+"/emulator/v1/projects/"+projectId+"/oobCodes");assert.ok(r.ok,"No se consultó código de prueba");
 const result=await r.json();const row=result.oobCodes.filter(x=>x.email===email&&x.requestType===type).at(-1);assert.ok(row?.oobCode,"Falta código "+type);return row.oobCode;
}
test("registro y recuperación con Authentication y Firestore reales en emulador", {timeout:120000},async()=>{
 const env=await initializeTestEnvironment({projectId,firestore:{rules:readFileSync("firestore.rules","utf8")}});
 const clients=[];
 function client(){
  const app=initializeApp({apiKey:"demo-api-key",projectId,authDomain:"demo-klk.firebaseapp.com"},randomUUID());
  const auth=getAuth(app);connectAuthEmulator(auth,"http://"+authHost,{disableWarnings:true});
  const db=getFirestore(app);const [hostname,port]=fireHost.split(":");connectFirestoreEmulator(db,hostname,Number(port));
  clients.push({app,db,auth});return {db,auth};
 }
 try{
  await env.clearFirestore();
  const email="market-"+randomUUID()+"@example.test",password="Synthetic-Password-1!",newPassword="Synthetic-Password-2!";
  const first=client(),second=client();
  const uid=(await createUserWithEmailAndPassword(first.auth,email,password)).user.uid;
  const owner="fixture-owner",code="INVITEAUTH01";
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   await setDoc(doc(db,"users",owner),{uid:owner,displayName:"Invitador",updatedAt:Timestamp.now()});
   await setDoc(doc(db,"invitations",code),{createdBy:owner,createdAt:Timestamp.now(),maxUses:1,uses:0,revoked:false});
   await setDoc(doc(db,"publicProfiles",owner),{uid:owner,displayName:"Invitador",directoryVisible:true,updatedAt:Timestamp.now()});
  });
  const redeem=()=>{
   const b=writeBatch(first.db);
   b.update(doc(first.db,"invitations",code),{uses:1});
   b.set(doc(first.db,"users",uid),{uid,email,displayName:"Prueba KLK",inviteCode:code,invitedBy:owner,updatedAt:serverTimestamp()});
   b.set(doc(first.db,"invitations",code,"registrations",uid),{displayName:"Prueba KLK",registeredAt:serverTimestamp()});
   return b.commit();
  };
  await assertFails(redeem());
  await assertFails(getDoc(doc(first.db,"publicProfiles",owner)));
  await sendEmailVerification(first.auth.currentUser);
  await applyActionCode(first.auth,await oob(email,"VERIFY_EMAIL"));
  await reload(first.auth.currentUser);await getIdToken(first.auth.currentUser,true);
  assert.equal(first.auth.currentUser.emailVerified,true);
  await redeem();
  assert.equal((await getDoc(doc(first.db,"users",uid))).data().inviteCode,code);
  await assertFails(redeem());
  assert.ok((await getDoc(doc(first.db,"publicProfiles",owner))).exists());
  await signOut(first.auth);
  await sendPasswordResetEmail(second.auth,email);
  await confirmPasswordReset(second.auth,await oob(email,"PASSWORD_RESET"),newPassword);
  await assert.rejects(signInWithEmailAndPassword(second.auth,email,password));
  const restored=(await signInWithEmailAndPassword(second.auth,email,newPassword)).user;
  assert.equal(restored.uid,uid);assert.equal(restored.emailVerified,true);
  assert.equal((await getDoc(doc(second.db,"users",uid))).data().displayName,"Prueba KLK");
  await env.withSecurityRulesDisabled(async ctx=>assert.equal((await getDoc(doc(ctx.firestore(),"invitations",code))).data().uses,1));
  console.log("KLK_AUTH_LIFECYCLE: verificación, invitación única, recuperación y UID conservado aprobados.");
 }finally{
  for(const c of clients){await signOut(c.auth).catch(()=>{});await terminate(c.db).catch(()=>{});await deleteApp(c.app).catch(()=>{});}
  await env.cleanup();
 }
});
