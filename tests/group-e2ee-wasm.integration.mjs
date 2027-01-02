import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createE2EEOperationQueue} from '../e2ee-operation-queue.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const vendor=process.env.KLK_CRYPTO_NODE_ENTRY||resolve('e2ee-prototype/matrix-sdk-crypto-wasm/node.mjs');
const sdk=await import(pathToFileURL(vendor));
const source=readFileSync(new URL('../e2ee-crypto-engine.js',import.meta.url),'utf8');
const members=['alice','bob','carol'],scope={scopeType:'group',scopeId:'isolation-pilot'};
const directory=new Map(),oneTime=new Map(),fallback=new Map(),inbox=new Map();
const scoped=(uid,id)=>uid+'|'+id;
const active=()=>Object.fromEntries(members.map(uid=>[uid,Object.fromEntries([...directory].filter(([k])=>k.startsWith(uid+'|')).map(([k,v])=>[k.split('|')[1],v]))]));
const counts=(uid,deviceId)=>({one_time_key_counts:{signed_curve25519:oneTime.get(scoped(uid,deviceId))?.size||0},unused_fallback_key_types:fallback.has(scoped(uid,deviceId))?['signed_curve25519']:[]});
function transport(uid){return {
 registerDevice:async({deviceId,deviceKeys})=>directory.set(scoped(uid,deviceId),deviceKeys),
 uploadOneTimeKeys:async({deviceId,oneTimeKeys})=>{let k=scoped(uid,deviceId);if(!oneTime.has(k))oneTime.set(k,new Map());for(const [id,value] of Object.entries(oneTimeKeys))oneTime.get(k).set(id,value);},
 uploadFallbackKey:async({deviceId,keyId,keyData})=>fallback.set(scoped(uid,deviceId),[keyId,keyData]),
 getKeyCounts:async({deviceId})=>counts(uid,deviceId),listDeviceKeys:async()=>({member_uids:members,device_keys:active()}),
 claimOneTimeKey:async({ownerUid,deviceId})=>{const k=scoped(ownerUid,deviceId),entries=oneTime.get(k);const first=entries?.entries().next().value;if(first)entries.delete(first[0]);const pair=first||fallback.get(k);return pair?{one_time_key:{key_id:pair[0],key_data:pair[1]}}:{};},
 sendToDevice:async args=>{assert.ok(members.includes(args.recipientUid));const k=scoped(args.recipientUid,args.recipientDeviceId);if(!inbox.has(k))inbox.set(k,[]);inbox.get(k).push({id:crypto.randomUUID(),scope_type:args.scopeType,scope_id:args.scopeId,sender_uid:uid,sender_device_id:args.senderDeviceId,event_type:'m.room.encrypted',encrypted_content:args.encryptedContent});},
 pollInbox:async({deviceId})=>({events:[...(inbox.get(scoped(uid,deviceId))||[])]}),
 acknowledgeInbox:async({deviceId,ids})=>{const k=scoped(uid,deviceId);inbox.set(k,(inbox.get(k)||[]).filter(row=>!ids.includes(row.id)));}
};}
async function open(uid,deviceId){
 const memory=new Map(),env={...sdk,createE2EEOperationQueue,localStorage:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
 OlmMachine:{initialize:(u,d)=>sdk.OlmMachine.initialize(u,d)}};
 const create=new Function(...Object.keys(env),source.slice(source.indexOf('const STORE_PREFIX')).replace('export async function','async function')+';return createKlkE2EECryptoEngine;')(...Object.values(env));
 return create({firebaseUid:uid,deviceId,storePassphrase:'isolated-fixture-passphrase',keyTransport:transport(uid)});
}
test('Matrix WASM: three verified group devices decrypt actual AES-GCM attachments and reject tampering or a changed device list',async()=>{
 const engines=await Promise.all(members.map(uid=>open(uid,uid+'-one')));
 try{
  await Promise.all(engines.map(e=>e.publishInitialKeys()));
  const codes=await Promise.all(engines.map(e=>e.getConversationVerificationCode({scope,memberUids:members})));
  assert.equal(new Set(codes).size,1);
  await Promise.all(engines.slice(0,2).map((e,i)=>e.verifyConversationDevices({scope,memberUids:members,expectedCode:codes[i]})));
  const file=new File([new Uint8Array([1,5,10,20,255])],'fixture.bin',{type:'application/octet-stream'});
  const enc=await engines[0].encryptAttachment({scope,memberUids:members,file,metadata:{name:file.name,mimeType:file.type},approvedDeviceCode:codes[0]});
  assert.notEqual(enc.encryptedContent.content.ciphertext,'mock-megolm');
  assert.equal(enc.blob.size,file.size+16);
  for(let i=1;i<engines.length;i++){
   await engines[i].processToDeviceInbox({scope});
   const args={scope,senderUid:'alice',encryptedContent:enc.encryptedContent.content,ciphertext:enc.blob,eventId:'one',originServerTs:1};
   if(i===2){
    await assert.rejects(engines[i].decryptAttachment(args),/no fue verificado para este grupo/);
    await engines[i].verifyConversationDevices({scope,memberUids:members,expectedCode:codes[i]});
   }
   const message=await engines[i].decryptAttachment(args);
   assert.equal(message.metadata.name,'fixture.bin');assert.deepEqual(new Uint8Array(await message.blob.arrayBuffer()),new Uint8Array(await file.arrayBuffer()));
   const tamper=new Uint8Array(await enc.blob.arrayBuffer());tamper[0]^=1;
   await assert.rejects(engines[i].decryptAttachment({...args,ciphertext:new Blob([tamper])}),/autenticar|descifrar/);
  }
  const newPhone=await open('bob','bob-two');
  try{await newPhone.publishInitialKeys();await assert.rejects(engines[0].encryptAttachment({scope,memberUids:members,file,approvedDeviceCode:codes[0]}),/Cambió la lista|directorio|verificado/);}
  finally{await newPhone.close();}
 }finally{await Promise.all(engines.map(e=>e.close()));}
});
