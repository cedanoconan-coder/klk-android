import {test} from "node:test";
import assert from "node:assert/strict";
import {openRoomRecovery,RECOVERY_LIMITS} from "../klk-room-recovery.mjs";
import {sealFullBackup} from "../klk-full-backup-format.mjs";
import {chatsToFullBackupItems,chatArchiveToFullBackupItems} from "../klk-full-backup-chat-items.mjs";
import {readFileSync} from "node:fs";

const uid="synthetic-owner",cid="dm-one",password="synthetic-long-recovery-phrase";
const chat={chatName:"Test",messages:[{sourceId:"one",mine:true,at:1700000000000,type:"text",text:"SYNTHETIC_PRIVATE_TEXT"}]};
const other={chatName:"Other",messages:[{sourceId:"two",mine:false,at:1700000000001,type:"text",text:"OTHER_PRIVATE_TEXT"}]};
const raw=async items=>JSON.stringify(await sealFullBackup({uid,password,items}));
test("authenticated multi-chat copy only reveals selected conversation",async()=>{
 const data=await raw(chatsToFullBackupItems({chats:[{conversationId:cid,chat,omitted:1},{conversationId:"dm-two",chat:other}]}));
 const result=await openRoomRecovery({raw:data,uid,cid,password});
 assert.deepEqual(result.archive.messages,chat.messages);assert.equal(result.archive.report.omitted,1);
 assert.ok(!JSON.stringify(result).includes("OTHER_PRIVATE_TEXT"));
 assert.ok(!result.record.raw.includes("SYNTHETIC_PRIVATE_TEXT"));
});
test("account, password and conversation are all required",async()=>{
 const data=await raw(chatArchiveToFullBackupItems({conversationId:cid,chat}));
 for(const override of [{uid:"different"},{cid:"wrong"},{password:"incorrect-long-phrase"},{guard:()=>false}]){
  await assert.rejects(openRoomRecovery({raw:data,uid,cid,password,...override}));
 }
});
test("canonical exact ciphertext identity prevents storing extra plaintext",async()=>{
 const data=await raw(chatArchiveToFullBackupItems({conversationId:cid,chat}));
 const changed=JSON.parse(data);changed.extra="UNAUTHENTICATED_PRIVATE";changed.blocks[0].extra="DIFFERENT_PRIVATE";
 const first=await openRoomRecovery({raw:data,uid,cid,password}),second=await openRoomRecovery({raw:JSON.stringify(changed),uid,cid,password});
 assert.equal(first.record.id,second.record.id);
 assert.equal(first.record.raw,second.record.raw);assert.ok(Object.isFrozen(first.record));
 assert.ok(!second.record.raw.includes("UNAUTHENTICATED_PRIVATE"));assert.ok(!second.record.raw.includes("DIFFERENT_PRIVATE"));
});
test("corrupt and oversized envelopes and legacy chat without authenticated ID are rejected",async()=>{
 const data=JSON.parse(await raw(chatArchiveToFullBackupItems({conversationId:cid,chat})));
 const block=data.blocks[0];block.ciphertext=(block.ciphertext[0]==="A"?"B":"A")+block.ciphertext.slice(1);
 for(const input of [JSON.stringify(data),JSON.stringify({format:"klk-chat-archive-v1"}),"x".repeat(RECOVERY_LIMITS.maxFileBytes+1)]){
  await assert.rejects(openRoomRecovery({raw:input,uid,cid,password}));
 }
});
test("duplicate source message identifiers are rejected even in authenticated records",async()=>{
 const records=chatArchiveToFullBackupItems({conversationId:cid,chat});
 const original=records.find(item=>item.kind==="direct-message");
 records.splice(2,0,{...structuredClone(original),id:original.id+"-duplicate"});
 records.find(item=>item.kind==="backup-report").data.messageCount=2;
 const data=await raw(records);
 await assert.rejects(openRoomRecovery({raw:data,uid,cid,password}),/duplicados/);
});
test("recovery view never uses live message write APIs and is guarded from room menu",()=>{
 const ui=readFileSync(new URL("../klk-room-recovery-ui.mjs",import.meta.url),"utf8");
 assert.doesNotMatch(ui,/innerHTML|\.collection\(|\.sendMessage\(/);
 assert.match(ui,/openRoomRecovery\(\{raw,uid:owner,cid,password:phrase,guard:valid\}\)/);
 assert.match(ui,/removeEventListener\("visibilitychange"/);
 assert.match(ui,/vault \|\|= createRoomRecoveryVault/);
 const index=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(index,/data-room-action="recovered"/);
 assert.match(index,/scopeValid:\(\)=>valid\(\)&&klkDurableUnlocked\(\)/);
 assert.match(index,/function klkPrivateLock\(closeRoom=false\)\{\s*window\.klkCloseRecoveredHistory/);
});
