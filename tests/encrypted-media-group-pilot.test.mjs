import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createE2EEOperationQueue} from '../e2ee-operation-queue.mjs';

// Exact production engine with an isolated relay and a WASM-shaped test machine.
// AES-GCM in encryptAttachment remains real WebCrypto, but this fixture doesn't
// claim to reproduce the Matrix cryptographic protocol.
const source=readFileSync(new URL('../e2ee-crypto-engine.js',import.meta.url),'utf8');
const members=['a','b','c'],scope={scopeType:'group',scopeId:'pilot'};
const matrix=uid=>'@klk_'+Buffer.from(uid).toString('hex')+':klk.local';
class Handle{constructor(v){this.v=v;}toString(){return this.v;}free(){}}
const mkKey=value=>({toBase64:()=>value,free(){}});
function createFixture(){
 const records=members.map(uid=>({uid,id:uid==='a'?'own':'dev-'+uid,curve:'curve-'+uid,ed:'ed-'+uid,trusted:false}));
 const calls=[],memory=new Map();let injectedRecipient=null;
 const wrap=r=>({isDeleted:()=>false,get deviceId(){return new Handle(r.id);},get curve25519Key(){return mkKey(r.curve);},get ed25519Key(){return mkKey(r.ed);},isLocallyTrusted:()=>r.trusted,isCrossSigningTrusted:()=>false,setLocalTrust:async()=>{r.trusted=true;},free(){}});
 const sdk={createE2EEOperationQueue,localStorage:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},initAsync:async()=>{},
  UserId:Handle,RoomId:Handle,DeviceId:Handle,DeviceLists:Handle,EncryptionSettings:Handle,
  CollectStrategy:{allDevices:()=>{calls.push('all');return {};},onlyTrustedDevices:()=>{calls.push('trusted');return {};}},LocalTrust:{Verified:1},EncryptionAlgorithm:{MegolmV1AesSha2:1},RequestType:{KeysQuery:1,KeysClaim:2,ToDevice:3},
  OlmMachine:{initialize:async()=>({deviceId:new Handle('own'),close(){},outgoingRequests:()=>[],updateTrackedUsers(){},queryKeysForUsers:()=>({type:1,body:JSON.stringify({device_keys:Object.fromEntries(members.map(uid=>[matrix(uid),[]]))})}),
   getMissingSessions:()=>null,markRequestAsSent(){},getUserDevices:u=>({devices:()=>records.filter(r=>matrix(r.uid)===String(u)).map(wrap),free(){}}),
   getDevice:(u,id)=>{const r=records.find(r=>matrix(r.uid)===String(u)&&r.id===String(id));return r?wrap(r):undefined;},invalidateGroupSession(){calls.push('rotate');},
   shareRoomKey:()=>{calls.push('share');let targets=records.filter(r=>r.uid!=='a');if(injectedRecipient)targets=targets.concat(injectedRecipient);return [{type:3,id:'share',event_type:'m.room.encrypted',body:JSON.stringify({messages:Object.fromEntries(targets.map(r=>[matrix(r.uid),{[r.id]:{}}]))})}];},
   encryptRoomEvent:async()=>JSON.stringify({algorithm:'m.megolm.v1.aes-sha2',ciphertext:'mock-megolm'})})}};
 const create=new Function(...Object.keys(sdk),source.slice(source.indexOf('const STORE_PREFIX')).replace('export async function','async function')+';return createKlkE2EECryptoEngine;')(...Object.values(sdk));
 const keyTransport={registerDevice(){},listDeviceKeys:async()=>({member_uids:members,device_keys:Object.fromEntries(members.map(uid=>[uid,Object.fromEntries(records.filter(r=>r.uid===uid).map(r=>[r.id,{keys:{['curve25519:'+r.id]:r.curve,['ed25519:'+r.id]:r.ed}}]))]))}),sendToDevice:async x=>calls.push('relay:'+x.recipientUid+':'+x.recipientDeviceId)};
 return {open:()=>create({firebaseUid:'a',deviceId:'own',storePassphrase:'test-only-secret',keyTransport}),calls,records,inject:r=>{injectedRecipient=r;},memory};
}
const encrypt=(engine,approvedDeviceCode)=>engine.encryptRoomContent({scope,memberUids:members,content:{text:'secret'},approvedDeviceCode});
const verify=async engine=>{const code=await engine.getConversationVerificationCode({scope,memberUids:members});await engine.verifyConversationDevices({scope,memberUids:members,expectedCode:code});return code;};

test('group send fails closed without an explicitly verified device code',async()=>{
 const fx=createFixture(),e=await fx.open();const code=await e.getConversationVerificationCode({scope,memberUids:members});
 await assert.rejects(encrypt(e,code),/verifica el código/);await assert.rejects(encrypt(e,undefined),/verifica el código/);assert.ok(!fx.calls.includes('share'));assert.ok(!fx.calls.includes('all'));
});
test('group verifies exact keys, rotates, shares only with locally trusted participants and encrypts file bytes',async()=>{
 const fx=createFixture(),e=await fx.open();const code=await verify(e);assert.ok(fx.records.slice(1).every(x=>x.trusted));
 const envelope=await encrypt(e,code);assert.equal(envelope.protocol,'klk-e2ee-v1');assert.equal(envelope.content.ciphertext,'mock-megolm');
 const file=new File(['hello secret group'], 'test.txt',{type:'text/plain'});const result=await e.encryptAttachment({scope,memberUids:members,file,metadata:{name:file.name,mimeType:file.type},approvedDeviceCode:code});
 assert.equal(result.blob.size,file.size+16);assert.equal(result.blob.type,'application/octet-stream');assert.notEqual(await result.blob.text(),await file.text());
 assert.equal(fx.calls.filter(x=>x==='rotate').length,2);assert.equal(fx.calls.filter(x=>x==='trusted').length,2);assert.ok(!fx.calls.includes('all'));
});
test('new or substituted devices block the next send; no share until verified again',async()=>{
 const fx=createFixture(),e=await fx.open(),code=await verify(e);fx.records.push({uid:'b',id:'new',curve:'new-curve',ed:'new-ed',trusted:false});
 await assert.rejects(encrypt(e,code),/Cambió la lista/);assert.ok(!fx.calls.includes('share'));fx.records.pop();fx.records[1].curve='substituted';
 await assert.rejects(encrypt(e,code),/Cambió la lista/);assert.ok(!fx.calls.includes('share'));
});
test('unexpected recipients in raw SDK share are rejected before any relay delivery',async()=>{
 const fx=createFixture(),e=await fx.open(),code=await verify(e);fx.inject({uid:'outsider',id:'rogue'});
 await assert.rejects(encrypt(e,code),/dispositivo de grupo no verificado/);assert.ok(!fx.calls.some(x=>x.startsWith('relay:')));
});
test('group key verification cannot be reused across groups',async()=>{
 const fx=createFixture(),e=await fx.open(),code=await verify(e);
 assert.notEqual(await e.getConversationVerificationCode({scope:{...scope,scopeId:'another'},memberUids:members}),code);
 await assert.rejects(e.encryptRoomContent({scope:{...scope,scopeId:'another'},memberUids:members,content:{text:'secret'},approvedDeviceCode:code}),/verifica el código/);
 assert.ok(!fx.calls.includes('share'));
});
