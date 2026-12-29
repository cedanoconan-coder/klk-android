import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const isolation = require('../functions/account-environment.js');
const {resolveAccountMediaEndpoint, assertAccountMutationEnvironment, validAccountUid} = isolation;
const production = 'https://nrnqzzhhvjramxkahkqs.supabase.co/functions/v1/media';
const staging = 'https://testprojectonly.supabase.co/functions/v1/media';
const loopback = 'http://127.0.0.1:54321/functions/v1/media';
const env = {FUNCTIONS_EMULATOR:'true', FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099', FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080', FIREBASE_STORAGE_EMULATOR_HOST:'127.0.0.1:9199'};
const config = (projectId, configuredEndpoint, localEnv={})=>({projectId,configuredEndpoint,env:localEnv});

test('production retains existing endpoint and refuses credential forwarding',()=>{
  assert.equal(resolveAccountMediaEndpoint(config('klk-familia','')),production);
  assert.equal(resolveAccountMediaEndpoint(config('klk-familia',production)),production);
  assert.throws(()=>resolveAccountMediaEndpoint(config('klk-familia',staging)));
  assert.throws(()=>resolveAccountMediaEndpoint(config('',production)));
});
test('staging requires its own explicit HTTPS Supabase origin and exact media path',()=>{
  assert.equal(resolveAccountMediaEndpoint(config('klk-staging',staging)),staging);
  for (const endpoint of ['',production,'https://example.test/functions/v1/media',staging+'?foo=bar',
    staging+'/other','https://user:pass@testprojectonly.supabase.co/functions/v1/media',
    'http://testprojectonly.supabase.co/functions/v1/media', 'https://testprojectonly.supabase.co:999/functions/v1/media']) {
    assert.throws(()=>resolveAccountMediaEndpoint(config('klk-staging',endpoint)));
  }
});
test('emulator accepts demo project with entirely loopback services only',()=>{
  assert.equal(resolveAccountMediaEndpoint(config('demo-klk',loopback,env)),loopback);
  assert.throws(()=>resolveAccountMediaEndpoint(config('klk-familia',loopback,env)));
  assert.throws(()=>resolveAccountMediaEndpoint(config('demo-klk',production,env)));
  assert.throws(()=>resolveAccountMediaEndpoint(config('demo-klk',loopback,{})));
  assert.throws(()=>resolveAccountMediaEndpoint(config('demo-klk',loopback,{...env,FIRESTORE_EMULATOR_HOST:''})));
  assert.throws(()=>resolveAccountMediaEndpoint(config('demo-klk',loopback,{...env,FIREBASE_AUTH_EMULATOR_HOST:'example.test:9099'})));
  assert.throws(()=>resolveAccountMediaEndpoint(config('demo-klk',loopback,{...env,STORAGE_EMULATOR_HOST:'http://example.test:9199'})));
  assert.throws(()=>resolveAccountMediaEndpoint(config('demo-klk','http://127.0.0.1:0/functions/v1/media',env)));
  assert.throws(()=>assertAccountMutationEnvironment('klk-familia',{FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'}));
});
test('account IDs must be canonical path segments',()=>{
  assert.equal(validAccountUid('synthetic_A-01'),true);
  for(const uid of ['',null,42,'../../users/another','a/b',' a ','a?b','x'.repeat(129)]) assert.equal(validAccountUid(uid),false);
});

// Execute actual callable implementations with strict in-memory test doubles;
// no network, Firebase credentials, or real deletion operations are possible.
const source = readFileSync(new URL('../functions/index.js',import.meta.url),'utf8');
const adminUid = source.match(/const ADMIN_UID = "([^"]+)"/)[1];
const userUid = 'synthetic_A';
const roots = ['users','publicProfiles','userBlocks','contactPrivacy','qrContacts','activity','klkStories'];
class HttpsError extends Error {constructor(code,message){super(message);this.code=code;}}
function harness({projectId='demo-klk',endpoint=loopback,environment=env,mediaOK=true,revoked=false,failDb=false}={}){
  const calls=[];const exports={};
  const auth={
    deleteUser:async uid=>calls.push(['auth-delete',uid]),
    updateUser:async (uid,changes)=>calls.push(['auth-update',uid,changes.disabled]),
    revokeRefreshTokens:async uid=>calls.push(['auth-revoke',uid])
  };
  const db={
    collection:name=>({doc:uid=>name+'/'+uid,add:async row=>calls.push(['audit',row.action,row.outcome])}),
    recursiveDelete:async ref=>{if(failDb)throw Error('fake failure');calls.push(['db-delete',ref]);}
  };
  const storage={bucket:()=>({getFiles:async ({prefix})=>{calls.push(['storage-prefix',prefix]);return [[{delete:async()=>calls.push(['storage-delete',prefix])}]];}})};
  const modules={
    'firebase-functions/v2/firestore':{onDocumentCreated:(_name,handler)=>handler},
    'firebase-admin/app':{initializeApp:()=>{},getApp:()=>({options:{projectId}})},
    'firebase-admin/firestore':{getFirestore:()=>db,FieldValue:{serverTimestamp:()=>0}},
    'firebase-admin/messaging':{getMessaging:()=>{throw Error('unexpected messaging');}},
    'firebase-admin/storage':{getStorage:()=>storage},
    'firebase-functions/v2/https':{onCall:(_options,handler)=>handler,HttpsError},
    'firebase-admin/auth':{getAuth:()=>auth},
    'firebase-functions/params':{defineBoolean:()=>({value:()=>false}),defineString:()=>({value:()=>endpoint})},
    './account-security':{requireLiveIdentity:async request=>{calls.push(['verify',request.auth?.uid]);if(revoked)throw new HttpsError('unauthenticated','synthetic revoked');return request.auth.uid;}},
    './account-environment':isolation
  };
  vm.runInNewContext(source,{exports,require:name=>{assert.ok(Object.hasOwn(modules,name),name);return modules[name];},process:{env:environment},console:{error:()=>{},info:()=>{}},
    fetch:async (url,opts)=>{assert.equal(opts.redirect,'error');calls.push(['media',url,JSON.parse(opts.body)]);return {ok:mediaOK,status:mediaOK?200:503,json:async()=>mediaOK?{success:true,removed:2}:{success:false}};}})
  return {calls,exports};
}
const req=(uid,data)=>({auth:{uid},rawRequest:{headers:{authorization:'Bearer synthetic-token'}},data});
test('self-deletion clears only owned records and profile prefix before identity',async()=>{
  const {exports,calls}=harness();
  const result=await exports.deleteOwnKlkAccount(req(userUid,{confirmation:'ELIMINAR'}));
  assert.equal(result.success,true);assert.equal(result.supabaseMediaRemoved,2);
  assert.deepEqual(calls.filter(c=>c[0]==='db-delete').map(c=>c[1]),roots.map(r=>r+'/'+userUid));
  assert.deepEqual(calls.filter(c=>c[0]==='storage-prefix'),[['storage-prefix','users/'+userUid+'/profile/']]);
  assert.deepEqual(calls.find(c=>c[0]==='media'),['media',loopback,{action:'delete-own-account-media'}]);
  assert.ok(calls.findIndex(c=>c[0]==='auth-delete')>calls.findLastIndex(c=>c[0]==='db-delete'));
  assert.equal(calls.at(-1)[2],'completed');
});
test('media failure cannot proceed to Firebase profile/auth deletion',async()=>{
  const {exports,calls}=harness({mediaOK:false});
  await assert.rejects(exports.deleteOwnKlkAccount(req(userUid,{confirmation:'ELIMINAR'})),{code:'internal'});
  assert.equal(calls.some(c=>['db-delete','auth-delete','storage-delete'].includes(c[0])),false);
  assert.equal(calls.at(-1)[2],'failed');
});
test('partial Firebase cleanup failure preserves the identity for intervention',async()=>{
  const {exports,calls}=harness({failDb:true});
  await assert.rejects(exports.deleteOwnKlkAccount(req(userUid,{confirmation:'ELIMINAR'})),{code:'internal'});
  assert.equal(calls.some(c=>c[0]==='auth-delete'),false);
  assert.equal(calls.at(-1)[2],'failed');
});
test('revoked self, wrong confirmation, protected admin and malformed target cannot delete',async()=>{
  const a=harness({revoked:true});await assert.rejects(a.exports.deleteOwnKlkAccount(req(userUid,{confirmation:'ELIMINAR'})),{code:'unauthenticated'});
  const b=harness();await assert.rejects(b.exports.deleteOwnKlkAccount(req(userUid,{confirmation:'NO'})),{code:'invalid-argument'});
  await assert.rejects(b.exports.deleteOwnKlkAccount(req(adminUid,{confirmation:'ELIMINAR'})),{code:'failed-precondition'});
  await assert.rejects(b.exports.manageKlkAccount(req(adminUid,{action:'delete',targetUid:'a/b'})),{code:'invalid-argument'});
  await assert.rejects(b.exports.manageKlkAccount(req(userUid,{action:'delete',targetUid:'some_other'})),{code:'permission-denied'});
  await assert.rejects(b.exports.manageKlkAccount(req(adminUid,{action:'delete',targetUid:adminUid})),{code:'failed-precondition'});
  assert.equal([...a.calls,...b.calls].some(c=>c[0]==='media'||c[0].includes('delete')),false);
});
test('unsafe environment prevents login verification, remote mutation and auditing',async()=>{
  const a=harness({projectId:'klk-familia'});
  await assert.rejects(a.exports.deleteOwnKlkAccount(req(userUid,{confirmation:'ELIMINAR'})),{code:'failed-precondition'});
  await assert.rejects(a.exports.manageKlkAccount(req(adminUid,{action:'suspend',targetUid:userUid})),{code:'failed-precondition'});
  assert.deepEqual(a.calls,[]);
  const b=harness({endpoint:production});
  await assert.rejects(b.exports.deleteOwnKlkAccount(req(userUid,{confirmation:'ELIMINAR'})),{code:'failed-precondition'});
  assert.deepEqual(b.calls,[['verify',userUid]]);
});
test('admin deletion targets only selected synthetic user; suspension revokes tokens',async()=>{
  const {exports,calls}=harness();
  await exports.manageKlkAccount(req(adminUid,{action:'delete',targetUid:userUid}));
  assert.deepEqual(calls.find(c=>c[0]==='media'),['media',loopback,{action:'delete-account-media-admin',targetUid:userUid}]);
  assert.deepEqual(calls.filter(c=>c[0]==='auth-delete'),[['auth-delete',userUid]]);
  await exports.manageKlkAccount(req(adminUid,{action:'suspend',targetUid:'synthetic_B'}));
  assert.deepEqual(calls.slice(-3),[['auth-update','synthetic_B',true],['auth-revoke','synthetic_B'],['audit','suspend','completed']]);
});
