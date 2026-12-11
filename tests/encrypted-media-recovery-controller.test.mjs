import {test} from "node:test";
import assert from "node:assert/strict";
import {encryptedOutboxRecord} from "../encrypted-media-outbox.mjs";
import {createMediaRecoveryController} from "../encrypted-media-recovery-controller.mjs";
const path="dm/a__b/a/12345678-1234-1234-1234-123456789abc.octetstr";
const input=()=>({uid:"a",conversationId:"a__b",messageId:"m1",deviceId:"d1",blob:new Blob([new Uint8Array(32)],{type:"application/octet-stream"}),encryptedContent:{protocol:"klk-e2ee-v1",room_id:"!x:klk",event_type:"m.room.encrypted",content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"abc",sender_key:"key",session_id:"session"}},createdAt:1});
function setup({noLocks=false}={}){
 let row=null,doc=null,tail=Promise.resolve(),state={uid:"a",conversationId:"a__b",deviceId:"d1",unlocked:true,visible:true,online:true,epoch:1};
 const calls=[];
 const locks=noLocks?null:{request:(name,opts,fn)=>{assert.equal(opts.mode,"exclusive");const p=tail.then(fn);tail=p.catch(()=>{});return p;}};
 const store={put:async v=>{row=encryptedOutboxRecord(v);},get:async()=>row,list:async()=>row?[row]:[],markUploaded:async(...args)=>{row={...row,uploadedPath:args[4]};return true;},markPublishing:async()=>{row={...row,publishing:true};return true;},remove:async()=>{row=null;return true;}};
 const options={store,locks,session:()=>({...state}),readMessage:async()=>doc,upload:async(r,check)=>{check();calls.push("upload");return path;},publish:async(r,check)=>{check();calls.push("publish");doc={uid:r.uid,deviceId:r.deviceId,type:"encrypted",encryptionVersion:1,attachmentStoragePath:r.uploadedPath,encryptedContent:r.encryptedContent};},onConfirmed:()=>calls.push("confirmed")};
 return {options,calls,change:v=>{state={...state,...v};},get row(){return row;},get doc(){return doc;}};
}
test("offline storage is allowed but upload waits until reconnection",async()=>{
 const h=setup(),c=createMediaRecoveryController(h.options);h.change({online:false});await c.enqueue(input());assert.ok(h.row);assert.deepEqual(await c.retryCurrent(),[]);h.change({online:true});assert.equal((await c.retryCurrent())[0].status,"confirmed");assert.deepEqual(h.calls,["upload","publish","confirmed"]);
});
test("two controllers sharing a lock cannot upload or publish twice",async()=>{
 const h=setup(),a=createMediaRecoveryController(h.options),b=createMediaRecoveryController(h.options);await a.enqueue(input());await Promise.all([a.retryCurrent(),b.retryCurrent()]);assert.equal(h.calls.filter(x=>x==="publish").length,1);assert.equal(h.calls.filter(x=>x==="upload").length,1);
});
test("locked, hidden, wrong account or wrong chat cannot recover",async()=>{
 const h=setup(),c=createMediaRecoveryController(h.options);await c.enqueue(input());for(const v of [{unlocked:false},{unlocked:true,visible:false},{visible:true,uid:"b"},{uid:"a",conversationId:"a__c"}]){h.change(v);assert.equal((await c.retryOne("a","a__b","m1","d1")).status,"unavailable");}assert.deepEqual(h.calls,[]);
});
test("no cross-tab lock means no enqueue or recovery",async()=>{
 const h=setup({noLocks:true}),c=createMediaRecoveryController(h.options);assert.equal(c.supported(),false);await assert.rejects(c.enqueue(input()));assert.deepEqual(await c.retryCurrent(),[]);assert.deepEqual(h.calls,[]);
});
test("changed session during upload stops publication",async()=>{
 const h=setup(),upload=h.options.upload;h.options.upload=async(r,check)=>{const p=await upload(r,check);h.change({epoch:2});return p;};const c=createMediaRecoveryController(h.options);await c.enqueue(input());assert.equal((await c.retryCurrent())[0].status,"pending");assert.deepEqual(h.calls,["upload"]);assert.ok(h.row);
});
test("discard only clears local pending record, even offline",async()=>{
 const h=setup(),c=createMediaRecoveryController(h.options);await c.enqueue(input());h.change({online:false});assert.equal(await c.discard("a","a__b","m1","d1"),true);assert.equal(h.row,null);assert.equal(h.doc,null);assert.deepEqual(h.calls,[]);
});

test("pending list exposes only scoped summaries, even offline",async()=>{
 const h=setup(),c=createMediaRecoveryController(h.options);await c.enqueue(input());h.change({online:false});
 const rows=await c.listCurrent();assert.equal(rows.length,1);assert.equal(rows[0].messageId,"m1");assert.equal("blob" in rows[0],false);assert.equal("encryptedContent" in rows[0],false);
 h.change({unlocked:false});assert.deepEqual(await c.listCurrent(),[]);
});
