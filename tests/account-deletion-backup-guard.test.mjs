import {test} from "node:test";
import assert from "node:assert/strict";
import {assertBackupAllowed} from "../klk-backup-deletion-guard.mjs";
const uid="synthetic-a";
const snap=(exists=false,metadata={fromCache:false,hasPendingWrites:false})=>({exists,metadata});
test("fresh absence allows backup, only one lookup for the operation",async()=>{
 let calls=0;await assertBackupAllowed({uid,currentUid:()=>uid,readRequest:async id=>{assert.equal(id,uid);calls++;return snap();}});assert.equal(calls,1);
});
test("any existing request, offline, cached or pending result blocks",async()=>{
 for(const readRequest of [async()=>snap(true),async()=>snap(false,{fromCache:true,hasPendingWrites:false}),async()=>snap(false,{fromCache:false,hasPendingWrites:true}),async()=>null,async()=>{throw Error("offline");}]){
  await assert.rejects(assertBackupAllowed({uid,currentUid:()=>uid,readRequest}));
 }
});
test("session changes cannot authorize backup of another account",async()=>{
 let current=uid;
 await assert.rejects(assertBackupAllowed({uid,currentUid:()=>current,readRequest:async()=>{current="synthetic-b";return snap();}}),/sesión/);
 await assert.rejects(assertBackupAllowed({uid,currentUid:()=>current,readRequest:async()=>{assert.fail("no read for wrong uid");}}),/sesión/);
});
