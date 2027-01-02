import test from "node:test";
import assert from "node:assert/strict";
import {createGroupE2EEPilot} from "../group-e2ee-pilot.mjs";
const code="A".repeat(32),members=["alice","bob","carol"];
const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("klk-e2ee-room-v1|group|group")));
const envelope={protocol:"klk-e2ee-v1",event_type:"m.room.encrypted",room_id:"!klk_"+Buffer.from(digest).toString("hex")+":klk.local",content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"fixture"}};
function fixture(){
 const writes=[],requests=[],uploads=[];let live=true,ready=true,own=null,changed=false,wrongPath=false,failUpload=false,sourceDevice="bob-device";
 const engine={groupVerificationVersion:1,deviceId:"alice-device",getConversationVerificationCode:async()=>changed?"B".repeat(32):code,verifyConversationDevices:async({expectedCode})=>{if(expectedCode!==code)throw Error("mismatch");return{verifiedCount:3,code};},
 encryptRoomContent:async()=>envelope,encryptAttachment:async({file})=>({encryptedContent:envelope,blob:new Blob([new Uint8Array(file.size+16)],{type:"application/octet-stream"})}),
 processToDeviceInbox:async()=>{},decryptRoomContent:async()=>({senderDevice:sourceDevice,eventType:"com.klk.message",payload:{text:"hello"}}),
 decryptAttachment:async()=>({senderDevice:sourceDevice,metadata:{name:"file.txt",mimeType:"text/plain",size:4},blob:new Blob(["file"])})};
 const snapshot=data=>({exists:!!data,data:()=>data});
 const groupRef={get:async()=>snapshot({encryptionVersion:2,members}),collection:name=>({doc:()=> name==="pilotConsents"?{get:async()=>snapshot(own),set:async d=>{own=d;},delete:async()=>{own=null;}}:name==="pilotAccess"?{get:async()=>snapshot(ready&&{})}:{id:"message",set:async d=>writes.push(d)}})};
 const api={groupId:"group",uid:"alice",members,version:2,active:()=>live,getEngine:async()=>engine,groupRef,serverTimestamp:()=>123,requestMedia:async body=>{requests.push(body);return body.action.includes("upload")?{path:wrongPath?"elsewhere":"group-e2ee/group/alice/message.bin",token:"token"}:{signedUrl:"https://example.test/file"};},uploadCiphertext:async(path,token,blob)=>{if(failUpload)throw Error("network");uploads.push({path,blob});},readCiphertext:async()=>new Blob([new Uint8Array(20)])};
 return {controller:createGroupE2EEPilot(api),api,writes,requests,uploads,engine, stop:()=>live=false,pause:()=>ready=false,change:()=>changed=true,wrong:()=>wrongPath=true,fail:()=>failUpload=true,spoof:()=>sourceDevice="other"};
}
const file=new File(["file"],"private.txt",{type:"text/plain"});
test("pilot client requires manual approval and all consents, and never writes plaintext",async()=>{
 const f=fixture();await assert.rejects(f.controller.sendFile(file),/Verifica/);await assert.rejects(f.controller.verify("B".repeat(32)),/mismatch/);
 await f.controller.verify(code);f.pause();await assert.rejects(f.controller.sendFile(file),/Faltan/);assert.equal(f.writes.length,0);assert.equal(f.requests.length,0);
 assert.throws(()=>createGroupE2EEPilot({...f.api,version:1}),/no compatible/);
});
test("pilot sends encrypted file bytes only, with no filename, plaintext or MIME in Firestore",async()=>{
 const f=fixture();await f.controller.verify(code);assert.equal(await f.controller.sendFile(file),"message");
 const record=f.writes[0];assert.deepEqual(Object.keys(record).sort(),["uid","type","encryptionVersion","deviceId","encryptedContent","createdAt","attachmentStoragePath"].sort());assert.equal(record.attachmentStoragePath,"group-e2ee/group/alice/message.bin");assert.equal(f.uploads[0].blob.size,file.size+16);assert.equal(f.requests[0].size,file.size+16);
 assert.equal(JSON.stringify(f.requests).includes(file.name),false);assert.equal(JSON.stringify(f.writes).includes(file.name),false);
 await f.controller.sendText("private-message");assert.equal(JSON.stringify(f.writes).includes("private-message"),false);
});
test("pilot rejects wrong ticket, lost scope, changed device list and failed upload without publishing",async()=>{
 for(const [action,pattern] of [["wrong",/incorrecta/],["stop",/sesión/],["change",/Cambió/],["fail",/network/]]){
  const f=fixture();await f.controller.verify(code);f[action]();await assert.rejects(f.controller.sendFile(file),pattern);assert.equal(f.writes.length,0);
 }
});
test("pilot reads authenticated messages and attachments, rejects cross-group paths and sender mismatch",async()=>{
 const f=fixture();await f.controller.verify(code);
 const msg={type:"encrypted",encryptionVersion:1,uid:"bob",deviceId:"bob-device",encryptedContent:envelope};
 assert.equal(await f.controller.openText(msg,"message"),"hello");
 const withFile={...msg,attachmentStoragePath:"group-e2ee/group/bob/message.bin"};assert.equal((await f.controller.openFile(withFile,"message")).metadata.name,"file.txt");
 await assert.rejects(f.controller.openFile({...withFile,attachmentStoragePath:"groups/group/bob/message.bin"},"message"),/Ruta/);
 await assert.rejects(f.controller.openText({...msg,encryptedContent:{...envelope,room_id:"!else:klk.local"}},"message"),/Sobre/);
 f.spoof();await assert.rejects(f.controller.openFile(withFile,"message"),/emisor/);
 await f.controller.revoke();await assert.rejects(f.controller.sendText("again"),/Verifica/);
});
