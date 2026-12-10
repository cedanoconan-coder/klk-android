import {test} from "node:test";
import assert from "node:assert/strict";
import {encryptedOutboxRecord,outboxRecordKey,createEncryptedMediaOutbox} from "../encrypted-media-outbox.mjs";
const valid=()=>({uid:"a",conversationId:"a__b",messageId:"m1",deviceId:"d1",blob:new Blob([new Uint8Array(32)],{type:"application/octet-stream"}),encryptedContent:{protocol:"klk-e2ee-v1",room_id:"!x:klk",event_type:"m.room.encrypted",content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"abc",sender_key:"key",session_id:"session"}},createdAt:1});
test("encrypted record contains only scoped metadata and encrypted payload",()=>{const v=valid(),r=encryptedOutboxRecord(v);assert.equal(r.uploadedPath,null);assert.equal(r.blob,v.blob);assert.equal(r.key,outboxRecordKey(v.uid,v.conversationId,v.messageId));});
test("reject raw audio, plaintext metadata, tokens, one-time paths and signed URLs",()=>{
 const v=valid();
 for(const bad of [{...v,fileName:"secret"},{...v,token:"secret"},{...v,blob:new Blob(["clear"],{type:"audio/webm"})},{...v,uploadedPath:"once/a/b/m"},{...v,encryptedContent:{...v.encryptedContent,content:{...v.encryptedContent.content,key:"secret"}}},{...v,uid:"a/b"},{...v,uploadedPath:"https://example.com/file?token=abc"}])assert.throws(()=>encryptedOutboxRecord(bad),TypeError);
});
test("scope keys cannot collide across account and chat boundaries",()=>assert.notEqual(outboxRecordKey("a","b__c","x"),outboxRecordKey("a__b","c","x")));
test("unavailable IndexedDB rejects instead of falsely confirming persistence",async()=>await assert.rejects(createEncryptedMediaOutbox(null).list("a","a__b","d1")));
