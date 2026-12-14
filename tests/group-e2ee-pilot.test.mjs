import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto,createHash} from "node:crypto";
import {createGroupE2EEPilot} from "../group-e2ee-pilot.mjs";
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const expectedCode="A".repeat(32);
const room=id=>"!klk_"+createHash("sha256").update("klk-e2ee-room-v1|group|"+id).digest("hex")+":klk.local";
function fixture(){
 let session={uid:"a"},data={encryptionVersion:1,members:["a","b","c"]},currentCode=expectedCode;
 const calls=[];
 const envelope={protocol:"klk-e2ee-v1",room_id:room("g"),event_type:"m.room.encrypted",content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"opaque",sender_key:"key",session_id:"session"}};
 const engine={deviceId:"device",getConversationVerificationCode:async()=>currentCode,encryptRoomContent:async args=>{calls.push(args);return structuredClone(envelope);},decryptRoomContent:async args=>{calls.push(args);return {eventType:"com.klk.group.text.v1",senderDevice:"device",payload:{text:"hello"}};}};
 const api=createGroupE2EEPilot({currentSession:()=>session,loadGroupFromServer:async()=>data,getEngine:async()=>engine});
 return {api,engine,calls,envelope,setSession:s=>session=s,setGroup:g=>data=g,setCode:c=>currentCode=c};
}
const input={groupId:"g",text:"hello",expectedCode};
test("prepares only a ciphertext envelope using group scope and rotated engine session",async()=>{
 const f=fixture();const result=await f.api.prepareText(input);
 assert.deepEqual(Object.keys(result).sort(),["deviceId","encryptedContent","encryptionVersion","type","uid"]);
 assert.equal(result.encryptedContent.content.ciphertext,"opaque");assert.equal(JSON.stringify(result).includes("hello"),false);
 assert.deepEqual(f.calls[0].scope,{scopeType:"group",scopeId:"g"});assert.equal(f.calls[0].rotate,true);assert.equal(f.calls[0].expectedGroupCode,expectedCode);
});
test("refuses legacy groups, outsiders and mismatched device codes without encryption",async()=>{
 const f=fixture();f.setGroup({members:["a","b"]});await assert.rejects(f.api.prepareText(input));
 f.setGroup({encryptionVersion:1,members:["b","c"]});await assert.rejects(f.api.prepareText(input));
 f.setGroup({encryptionVersion:1,members:["a","b"]});f.setCode("B".repeat(32));await assert.rejects(f.api.prepareText(input));
 assert.equal(f.calls.length,0);
});
test("refuses result after re-login, membership change, code change or crypto failure",async()=>{
 for(const mode of ["session","members","code","error"]){
  const f=fixture();f.engine.encryptRoomContent=async()=>{if(mode==="session")f.setSession({uid:"a"});if(mode==="members")f.setGroup({encryptionVersion:1,members:["a","c"]});if(mode==="code")f.setCode("B".repeat(32));if(mode==="error")throw Error("offline");return f.envelope;};
  await assert.rejects(f.api.prepareText(input));
 }
});
test("rejects plaintext or wrong-room envelopes from engine",async()=>{
 const f=fixture();f.engine.encryptRoomContent=async()=>({...f.envelope,text:"leak"});await assert.rejects(f.api.prepareText(input));
 f.engine.encryptRoomContent=async()=>({...f.envelope,room_id:room("other")});await assert.rejects(f.api.prepareText(input));
});
test("decrypts authenticated group event and rejects wrong room, sender and payload",async()=>{
 const f=fixture();const message=await f.api.prepareText(input);const args={groupId:"g",message,eventId:"id",originServerTs:1};
 assert.equal(await f.api.decryptText(args),"hello");
 await assert.rejects(f.api.decryptText({...args,groupId:"other"}));
 await assert.rejects(f.api.decryptText({...args,message:{...message,uid:"outsider"}}));
 f.engine.decryptRoomContent=async()=>({eventType:"com.klk.group.text.v1",senderDevice:"different",payload:{text:"hello"}});await assert.rejects(f.api.decryptText(args));
 f.engine.decryptRoomContent=async()=>({eventType:"com.klk.group.text.v1",senderDevice:"device",payload:{text:"hello",extra:1}});await assert.rejects(f.api.decryptText(args));
});
