import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {initializeApp,deleteApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,createUserWithEmailAndPassword,signInWithEmailAndPassword,signOut} from 'firebase/auth';

// Intentionally outside the ordinary test glob; only run in the local Auth
// emulator. Refuse all non-loopback hosts before making any request.
const host=process.env.FIREBASE_AUTH_EMULATOR_HOST||'';
assert.match(host,/^(127\.0\.0\.1|localhost):\d+$/);
const projectId='demo-klk';
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp:initializeAdmin,deleteApp:deleteAdmin}=require('firebase-admin/app');
const {getAuth:getAdminAuth}=require('firebase-admin/auth');
const {requireLiveIdentity}=require('./account-security');

test('Firebase Auth emulator rejects disabled and revoked token holders in privileged guard', {timeout:30000},async()=>{
 const name=randomUUID(),email=name+'@example.test',password='Synthetic-Password-1!';
 const client=initializeApp({projectId,apiKey:'demo-api-key',authDomain:'demo-klk.firebaseapp.com'},name);
 const admin=initializeAdmin({projectId},name);
 const auth=getAuth(client);connectAuthEmulator(auth,'http://'+host,{disableWarnings:true});
 const server=getAdminAuth(admin);let uid;
 try{
  const user=(await createUserWithEmailAndPassword(auth,email,password)).user;
  uid=user.uid;
  const token=await user.getIdToken();
  const req=(idToken)=>({auth:{uid},rawRequest:{headers:{authorization:'Bearer '+idToken}}});
  assert.equal(await requireLiveIdentity(req(token),server,{recent:true}),uid);
  await server.updateUser(uid,{disabled:true});
  await assert.rejects(requireLiveIdentity(req(token),server),{code:'unauthenticated'});
  await server.updateUser(uid,{disabled:false});
  // Revocation uses whole seconds; ensure the cutoff exceeds auth_time.
  await new Promise(resolve=>setTimeout(resolve,1200));
  await server.revokeRefreshTokens(uid);
  await assert.rejects(requireLiveIdentity(req(token),server),{code:'unauthenticated'});
  await signOut(auth);
  const restored=(await signInWithEmailAndPassword(auth,email,password)).user;
  assert.equal(restored.uid,uid);
  assert.equal(await requireLiveIdentity(req(await restored.getIdToken()),server,{recent:true}),uid);
 }finally{
  if(uid)await server.deleteUser(uid).catch(()=>{});
  await deleteApp(client);await deleteAdmin(admin);
 }
});
