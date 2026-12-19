import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {sourceBinding,proofForBinding,recoveredRecordMatches} from "../klk-backup-source-proof.mjs";
import {chatArchiveToFullBackupItems,fullBackupItemsToChatArchive} from "../klk-full-backup-chat-items.mjs";
import {sealFullBackup} from "../klk-full-backup-format.mjs";
import {openRoomRecovery} from "../klk-room-recovery.mjs";
const owner="fixture-owner",cid="fixture-chat",id="fixture-event",at=1700000000000,password="synthetic-long-recovery-key";
const data={type:"encrypted",encryptionVersion:1,uid:"fixture-peer",deviceId:"device",encryptedContent:{room_id:"fixture",content:{algorithm:"test",ciphertext:"synthetic-ciphertext"}}};
const context={owner,cid,id,at,data};
const proof=async ctx=>proofForBinding(sourceBinding(ctx));
const record=async(ctx=context)=>({sourceId:id,at,mine:false,type:"text",text:"mensaje-fixture",sourceProof:await proof(ctx)});
test("canonical source proof is order-independent and ignores read receipts",async()=>{
 const reordered={...data,readBy:[owner],encryptedContent:{content:{ciphertext:"synthetic-ciphertext",algorithm:"test"},room_id:"fixture"}};
 assert.equal(await proof(context),await proof({...context,data:reordered}));
 assert.equal((await proof(context)).length,64);
});
test("deletion, expiry, one-time and unsafe paths cannot be bound",()=>{
 for(const change of [{deletedFor:[owner]},{expiresAt:null},{expiresAt:at+100},{viewOnce:true},{viewOnceOpenedAt:1},{attachmentStoragePath:"once/chat/file"},{attachmentStoragePath:"dm/other/file"},{attachmentStoragePath:"dm/"+cid+"/../file"}]){
  assert.equal(sourceBinding({...context,data:{...data,...change}}),null);
 }
});
test("changed ciphertext, sender, device, timestamp, id, or scope never matches old proof",async()=>{
 const entry=await record();
 for(const changed of [{owner:"other"},{cid:"other"},{id:"other"},{at:at+1},{data:{...data,uid:"other"}},{data:{...data,deviceId:"other"}},{data:{...data,encryptedContent:{content:{ciphertext:"different"}}}},{data:{...data,deletedFor:[owner]}}]){
  assert.equal(await recoveredRecordMatches({record:entry,...context,...changed}),false);
 }
 assert.equal(await recoveredRecordMatches({record:entry,...context}),true);
});
test("attachment proof cannot be used as text or a different path",async()=>{
 const a={...context,data:{...data,attachmentStoragePath:"dm/"+cid+"/owner/file.bin"}};
 const entry={sourceId:id,at,mine:false,type:"attachment",name:"f",data:"AQID",sourceProof:await proof(a)};
 assert.equal(await recoveredRecordMatches({record:entry,...a}),true);
 assert.equal(await recoveredRecordMatches({record:{...entry,type:"text"},...a}),false);
 assert.equal(await recoveredRecordMatches({record:entry,...a,data:{...a.data,attachmentStoragePath:"dm/"+cid+"/owner/other.bin"}}),false);
 const items=chatArchiveToFullBackupItems({conversationId:cid,chat:{chatName:"fixture",messages:[entry]}});
 assert.deepEqual(fullBackupItemsToChatArchive(items,owner).messages,[entry]);
});
test("encrypted archive targeted recovery reveals only a matching message; old archives still read separately",async()=>{
 const entry=await record(),second={...entry,sourceId:"other-message",text:"another"};
 const items=chatArchiveToFullBackupItems({conversationId:cid,chat:{chatName:"fixture",messages:[entry,second]}});
 const raw=JSON.stringify(await sealFullBackup({uid:owner,password,items}));
 const params={raw,uid:owner,cid,password};
 const all=await openRoomRecovery(params);
 assert.equal(all.archive.messages.length,2);
 const match=await openRoomRecovery({...params,liveMessage:{id,data,at}});
 assert.deepEqual(match.archive.messages,[entry]);
 await assert.rejects(openRoomRecovery({...params,liveMessage:{id,at,data:{...data,expiresAt:null}}}));
 const {sourceProof,...legacy}=entry;
 const oldItems=chatArchiveToFullBackupItems({conversationId:cid,chat:{chatName:"fixture",messages:[legacy]}});
 const old=JSON.stringify(await sealFullBackup({uid:owner,password,items:oldItems}));
 assert.equal((await openRoomRecovery({...params,raw:old})).archive.messages.length,1);
 await assert.rejects(openRoomRecovery({...params,raw:old,liveMessage:{id,data,at}}),/vincular/);
});
test("live pending recovery reads once from server only on user action and checks invalidation",()=>{
 const index=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const flow=index.slice(index.indexOf(" function makeBackupRecoveryButton("),index.indexOf(" function retryRoomAttachments("));
 assert.ok(flow.length>100);assert.match(flow,/btn\.onclick=async/);
 assert.equal((flow.match(/doc\.ref\.get\(\{source:"server"\}\)/g)||[]).length,1);
 assert.match(flow,/fresh\.metadata\.fromCache/);assert.match(flow,/lastRoomSnapshot\.metadata\.fromCache/);
 assert.doesNotMatch(flow,/\.set\(|\.update\(|\.delete\(/);
 assert.match(index,/lastRoomSnapshot=snapshot;window\.klkValidateRecoveredHistory/);
 const archive=readFileSync(new URL("../klk-chat-archive.js",import.meta.url),"utf8");
 assert.match(archive,/latest\.metadata\.fromCache\|\|latest\.metadata\.hasPendingWrites/);
 assert.match(archive,/sourceBinding\(\{owner:uid,cid,id:doc.id,data:latest.data\(\),at:latest.data\(\).createdAt\?\.toMillis\?\.\(\)\}\)!==binding/);
});
