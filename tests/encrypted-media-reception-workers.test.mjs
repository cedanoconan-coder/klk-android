import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const a=html.indexOf("function klkRoomHasAttachment("),b=html.indexOf("function klkCreateRoomMessageSlot(",a);
assert.ok(a>=0&&b>a);
const {klkRunRoomMediaWorkers,klkRoomTransferStillAuthorized}=new Function(html.slice(a,b)+";return {klkRunRoomMediaWorkers,klkRoomTransferStillAuthorized};")();
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve;});return {promise,release};};
test("a slow attachment does not block a later voice note or photo",async()=>{
 const slow=gate(),fast=gate(),done=[];let running=0,max=0;
 const work=klkRunRoomMediaWorkers(["slow","voice","photo","another"],async id=>{
  running++;max=Math.max(max,running);
  if(id==="slow")await slow.promise;
  else await fast.promise;
  done.push(id);running--;
 },()=>true,3);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(running,3);assert.deepEqual(done,[]);
 fast.release();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual([...done].sort(),["another","photo","voice"]);assert.equal(max,3);
 slow.release();await work;assert.equal(done.at(-1),"slow");
});
test("workers do not start another job once a room render is canceled",async()=>{
 const hold=gate(),started=[];let current=true;
 const work=klkRunRoomMediaWorkers([1,2,3,4],async id=>{started.push(id);await hold.promise;},()=>current,2);
 current=false;hold.release();await work;assert.deepEqual(started,[1,2]);
});
const message=(changes={},id="id")=>({id,data:()=>({attachmentStoragePath:"dm/room/id",uid:"sender",deviceId:"device",encryptionVersion:1,type:"encrypted",encryptedContent:{ciphertext:"original"},...changes})});
test("only the same authorized encrypted message survives an unrelated snapshot change",()=>{
 const original=message();
 assert.equal(klkRoomTransferStillAuthorized(original,message({readBy:["viewer"]}),"viewer",100),true);
 for(const latest of [null,message({deletedFor:["viewer"]}),message({expiresAt:{toMillis:()=>100}}),message({viewOnceOpenedAt:1}),message({encryptedContent:{ciphertext:"changed"}}),message({attachmentStoragePath:"dm/room/other"}),message({uid:"other"}),message({deviceId:"other"}),message({encryptionVersion:2}),message({},"other")]){
  assert.equal(klkRoomTransferStillAuthorized(original,latest,"viewer",100),false);
 }
});
test("shared network transfer never bypasses the current render before decryption",()=>{
 assert.match(html,/isCurrent:transferCurrent/);
 assert.match(html,/if\(!current\(\)\)return;\s*const ciphertext=transfer\.blob/);
 assert.match(html,/auth\.currentUser===roomOwner&&activeConversationId===conversationId&&loadEpoch===klkMessagesLoadEpoch/);
 assert.match(html,/await klkRunRoomMediaWorkers\(orderedDocs\.filter\(klkRoomHasAttachment\),renderOneRoomDoc,current\)/);
});
