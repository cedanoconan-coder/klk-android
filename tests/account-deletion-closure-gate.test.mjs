import {test} from "node:test";
import assert from "node:assert/strict";
import {assessDeletionClosure,REQUIRED_CHECKS} from "../functions/account-deletion-closure-gate.mjs";
const uid="synthetic-account";
const fixture=()=>({uid,request:{uid,status:"processing"},evidence:Object.fromEntries(REQUIRED_CHECKS.map(check=>[check,{uid,verified:true,reference:"synthetic:"+check}]))});
test("even full evidence only authorizes review, never claims deletion",()=>{
 assert.deepEqual(assessDeletionClosure(fixture()),{readyForReview:true,identityDeleted:false,missing:[]});
});
test("every missing stage blocks closure independently",()=>{
 for(const check of REQUIRED_CHECKS){
  const f=fixture();delete f.evidence[check];
  assert.deepEqual(assessDeletionClosure(f),{readyForReview:false,identityDeleted:false,missing:[check]});
 }
});
test("rejects foreign evidence, unverified or empty references, and unauthorized requests",()=>{
 for(const patch of [{uid:"another-account"},{verified:false},{reference:" "},{reference:null}]){
  const f=fixture();Object.assign(f.evidence.backupsResolved,patch);
  assert.equal(assessDeletionClosure(f).readyForReview,false);
 }
 for(const request of [null,{uid,status:"pending"},{uid:"other",status:"processing"},{uid,status:"completed"}]){
  const f=fixture();f.request=request;
  assert.equal(assessDeletionClosure(f).readyForReview,false);
 }
 assert.throws(()=>assessDeletionClosure({uid:"../other"}));
});
