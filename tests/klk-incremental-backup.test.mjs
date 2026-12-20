import {test} from "node:test";
import assert from "node:assert/strict";
import {checkpointMap,checkpointForScan,alreadyBackedUp,backupTimestampMs} from "../klk-backup-incremental.mjs";
import {chatsToFullBackupItems,summarizeChatBackup} from "../klk-full-backup-chat-items.mjs";
import {sealFullBackup,openFullBackup} from "../klk-full-backup-format.mjs";
import {describeBackupOutcome} from "../klk-backup-schedule.mjs";
const doc=(id,ms,metadata={})=>({id,metadata,data:()=>({createdAt:{toMillis:()=>ms}})});
const prior={cid:"chat",ms:1000,ids:["a"]};
test("server timestamps are canonical integer milliseconds",()=>{
 assert.equal(backupTimestampMs(doc("a",1000.75).data()),1000);
 assert.equal(backupTimestampMs({createdAt:{toMillis:()=>NaN}}),null);
 assert.equal(backupTimestampMs({}),null);
});
test("incremental checkpoint includes unseen events in the same millisecond",()=>{
 assert.ok(alreadyBackedUp(prior,"a",1000));assert.ok(!alreadyBackedUp(prior,"b",1000));assert.ok(!alreadyBackedUp(prior,"a",1001));
 const next=checkpointForScan("chat",[doc("b",1000.9)],prior,true);
 assert.deepEqual(next,{ready:true,checkpoint:{cid:"chat",ms:1000,ids:["a","b"]}});
 assert.deepEqual(checkpointForScan("chat",[doc("b",1000.9),doc("c",1001.5)],prior,true),{ready:true,checkpoint:{cid:"chat",ms:1001,ids:["c"]}});
});
test("failed, pending or cached scans cannot advance an existing checkpoint",()=>{
 for(const [docs,complete] of [[[doc("c",1001)],false],[[doc("c",1001,{hasPendingWrites:true})],true],[[doc("c",1001,{fromCache:true})],true],[[doc("c",NaN)],true]])
  assert.deepEqual(checkpointForScan("chat",docs,prior,complete),{ready:false,checkpoint:prior});
 assert.deepEqual(checkpointForScan("chat",[],prior,true),{ready:true,checkpoint:prior});
 assert.deepEqual(checkpointForScan("chat",[],null,true),{ready:true,checkpoint:null});
});
test("checkpoint records reject malformed and duplicate data",()=>{
 assert.equal(checkpointMap(null),null);assert.equal(checkpointMap([prior,prior]),null);
 assert.equal(checkpointMap([{...prior,ids:["a","a"]}]),null);
 assert.equal(checkpointMap([{...prior,ms:1.5}]),null);
 assert.equal(checkpointMap([]).size,0);assert.deepEqual(checkpointMap([prior]).get("chat"),prior);
});
test("encrypted incremental index labels the scope and remains compatible with full backups",async()=>{
 const uid="fixture",password="fixture-long-phrase",chats=[{conversationId:"chat",chat:{chatName:"Fixture",messages:[]}}];
 const full=chatsToFullBackupItems({chats});
 assert.equal(summarizeChatBackup(full,uid).backupMode,undefined);
 const items=chatsToFullBackupItems({chats,backupMode:"incremental"});
 const decrypted=await openFullBackup({envelope:await sealFullBackup({uid,password,items}),uid,password});
 const summary=summarizeChatBackup(decrypted.items,uid);
 assert.equal(summary.backupMode,"incremental");assert.match(describeBackupOutcome(summary),/incremental/);
 items[0].data.backupMode="unknown";assert.throws(()=>summarizeChatBackup(items,uid));
});
