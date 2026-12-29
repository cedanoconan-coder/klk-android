import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {collection,doc,getDoc,getDocs,setDoc,updateDoc,deleteDoc,Timestamp} from 'firebase/firestore';

// This suite is intended for the existing demo-klk loopback emulator CI.
const host=process.env.FIRESTORE_EMULATOR_HOST??'';
assert.match(host,/^(127\.0\.0\.1|localhost):\d+$/);

test('FCM direct reservation cannot be read, forged, replaced or removed by a client',async()=>{
  const testEnv=await initializeTestEnvironment({projectId:'demo-klk',firestore:{rules:readFileSync('firestore.rules','utf8')}});
  try{
    await testEnv.clearFirestore();
    const path='klkDirectPushDispatch/synthetic-marker';
    const fields={createdAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()+172800000)};
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      await assertSucceeds(setDoc(doc(ctx.firestore(),path),fields));
      await assertSucceeds(getDoc(doc(ctx.firestore(),path)));
      await setDoc(doc(ctx.firestore(),'users/synthetic_member'),{uid:'synthetic_member'});
    });
    for(const ctx of [testEnv.unauthenticatedContext(),testEnv.authenticatedContext('synthetic_member'),testEnv.authenticatedContext('synthetic_admin',{admin:true})]){
      const db=ctx.firestore();
      await assertFails(getDoc(doc(db,path)));
      await assertFails(getDocs(collection(db,'klkDirectPushDispatch')));
      await assertFails(setDoc(doc(db,'klkDirectPushDispatch/forged'),fields));
      await assertFails(updateDoc(doc(db,path),{expiresAt:Timestamp.now()}));
      await assertFails(deleteDoc(doc(db,path)));
    }
  }finally{await testEnv.cleanup();}
});
