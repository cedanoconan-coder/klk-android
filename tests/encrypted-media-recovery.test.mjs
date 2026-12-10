import {test} from "node:test";
import assert from "node:assert/strict";
import {encryptedOutboxRecord} from "../encrypted-media-outbox.mjs";
import {recoverEncryptedMedia} from "../encrypted-media-recovery.mjs";
const path="dm/a__b/a/12345678-1234-1234-1234-123456789abc.octetstr";
const fixture=()=>encryptedOutboxRecord({uid:"a",conversationId:"a__b",messageId:"m1",deviceId:"d1",blob:new Blob([new Uint8Array(32)],{type:"application/octet-stream"}),encryptedContent:{protocol:"klk-e2ee-v1",room_id:"!x:klk",event_type:"m.room.encrypted",content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"abc",sender_key:"key",session_id:"session"}},createdAt:1});
function setup(){
 let stored=fixture(),server=null,current=true;const calls=[];
 const ops={isCurrent:()=>current,exclusive:async(_,fn)=>fn(),load:async()=>stored,readMessage:async()=>server,
  upload:async()=>{calls.push("upload");return path;},
  markUploaded:async(...args)=>{calls.push("markUploaded");stored={...stored,uploadedPath:args[4]};return true;},
  markPublishing:async()=>{calls.push("markPublishing");stored={...stored,publishing:true};return true;},
  publish:async r=>{calls.push("publish");server={uid:r.uid,deviceId:r.deviceId,type:"encrypted",encryptionVersion:1,attachmentStoragePath:r.uploadedPath,encryptedContent:r.encryptedContent};},
  remove:async()=>{calls.push("remove");stored=null;return true;}};
 return {ops,calls,get record(){return stored;},get server(){return server;},clearServer(){server=null;},changeSession(){current=false;}};
}
test("normal recovery persists the uploaded path before publishing, then confirms",async()=>{
 const h=setup();assert.deepEqual(await recoverEncryptedMedia(h.record,h.ops),{status:"confirmed"});assert.deepEqual(h.calls,["upload","markUploaded","markPublishing","publish","remove"]);assert.equal(h.record,null);
});
test("lost response after successful publication does not duplicate the message",async()=>{
 const h=setup(),publish=h.ops.publish;h.ops.publish=async r=>{await publish(r);throw Error("connection lost");};
 await assert.rejects(recoverEncryptedMedia(h.record,h.ops));assert.equal(h.record.publishing,true);
 assert.deepEqual(await recoverEncryptedMedia(h.record,h.ops),{status:"confirmed"});assert.equal(h.calls.filter(x=>x==="publish").length,1);
});
test("ambiguous publication cannot resurrect a message deleted after delivery",async()=>{
 const h=setup(),publish=h.ops.publish;h.ops.publish=async r=>{await publish(r);throw Error("connection lost");};
 await assert.rejects(recoverEncryptedMedia(h.record,h.ops));h.clearServer();
 assert.deepEqual(await recoverEncryptedMedia(h.record,h.ops),{status:"needs-review"});assert.equal(h.calls.filter(x=>x==="publish").length,1);
});
test("failure before publication reuses previously uploaded path",async()=>{
 const h=setup(),mark=h.ops.markPublishing;h.ops.markPublishing=async()=>{throw Error("local storage failure");};
 await assert.rejects(recoverEncryptedMedia(h.record,h.ops));assert.equal(h.record.uploadedPath,path);
 h.ops.markPublishing=mark;assert.equal((await recoverEncryptedMedia(h.record,h.ops)).status,"confirmed");assert.equal(h.calls.filter(x=>x==="upload").length,1);
});
test("session switch after upload cannot publish in the other session",async()=>{
 const h=setup(),upload=h.ops.upload;h.ops.upload=async()=>{const p=await upload();h.changeSession();return p;};
 await assert.rejects(recoverEncryptedMedia(h.record,h.ops),/sesión/);assert.deepEqual(h.calls,["upload"]);
});
test("reject another owner's storage path",()=>{
 const {key,scope,...r}=fixture();assert.throws(()=>encryptedOutboxRecord({...r,uploadedPath:path.replace("/a/","/b/")}),TypeError);
});
