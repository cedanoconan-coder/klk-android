import test from 'node:test';
import assert from 'node:assert/strict';
test('privileged callables check revoked, disabled, stale and wrong-user sessions', async()=>{
 const {requireLiveIdentity}=await import('../functions/account-security.js');
 const req={auth:{uid:'a'},rawRequest:{headers:{authorization:'Bearer demo-token'}}};
 const now=1000;
 const auth={verifyIdToken:async(token,revoked)=>{assert.equal(token,'demo-token');assert.equal(revoked,true);return {uid:'a',auth_time:900,firebase:{sign_in_second_factor:'totp'}};}};
 assert.equal(await requireLiveIdentity(req,auth,{recent:true,mfa:true,now}),'a');
 for(const code of ['auth/id-token-revoked','auth/user-disabled','auth/id-token-expired','auth/user-not-found']){
   await assert.rejects(requireLiveIdentity(req,{verifyIdToken:async()=>{throw Object.assign(Error(),{code});}}),{code:'unauthenticated'});
 }
 await assert.rejects(requireLiveIdentity(req,{verifyIdToken:async()=>{throw Error('network');}}),{code:'unavailable'});
 await assert.rejects(requireLiveIdentity(req,{verifyIdToken:async()=>({uid:'b',auth_time:900})}),{code:'unauthenticated'});
 await assert.rejects(requireLiveIdentity(req,{verifyIdToken:async()=>({uid:'a',auth_time:699})},{recent:true,now}),{code:'failed-precondition'});
 await assert.rejects(requireLiveIdentity(req,{verifyIdToken:async()=>({uid:'a',auth_time:900})},{mfa:true,now}),{code:'permission-denied'});
 await assert.rejects(requireLiveIdentity({auth:{uid:'a'}},auth),{code:'unauthenticated'});
});
