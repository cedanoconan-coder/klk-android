import {test} from "node:test";
import assert from "node:assert/strict";
import {inventoryDeletionReferences} from "../functions/account-deletion-reference-review.mjs";
function fixture({enabled=true,disabled=true,fail=false,size=0,owner="synthetic-user",revokeDuringScan=false,reactivateDuringScan=false,changeOwnerDuringScan=false}={}){
 const reads=[];
 let scanStarted=false;
 const db={doc(path){return {async get(){
  reads.push(path);
  if(path==="accountDeletionConfig/current")return {data:()=>({enabled,executionEnabled:enabled&&!(revokeDuringScan&&scanStarted)})};
  if(path.startsWith("accountDeletionRequests/"))return {data:()=>({uid:changeOwnerDuringScan&&scanStarted?"other":owner,status:"processing",stage:"owned-data-removed"})};
  if(path==="supportTickets/synthetic-user")return {exists:true};
  throw Error("Unexpected document read");
 }}},collection(name){return {where(field,op,uid){
  assert.equal(uid,"synthetic-user");reads.push([name,field,op]);
  return {select(){return {limit(n){assert.equal(n,3);return {async get(){scanStarted=true;if(fail)throw Error("Unavailable");return {size};}};}};}};
 }}}};
 const auth={async getUser(uid){assert.equal(uid,"synthetic-user");return {disabled:disabled&&!(reactivateDuringScan&&scanStarted)};}};
 return {db,auth,uid:"synthetic-user",limit:2,reads};
}
test("bounded review is read-only and never authorizes deletion",async()=>{
 const args=fixture({size:3});const result=await inventoryDeletionReferences(args);
 assert.equal(result.mode,"review-only");assert.equal(result.identityDeletionAuthorized,false);
 assert.equal(result.requiresFurtherReview,true);assert.equal(result.results.length,15);
 assert.equal(result.results[0].count,2);assert.equal(result.results[0].truncated,true);
 assert.ok(result.outstanding.length>0);
 assert.ok(args.reads.some(x=>Array.isArray(x)&&x[0]==="conversations"&&x[1]==="members"));
 assert.equal(result.results.at(-1).count,1);
 assert.equal(JSON.stringify(result).includes("synthetic-user"),false);
});
test("disabled execution, wrong owner and active identity block review",async()=>{
 for(const opts of [{enabled:false},{disabled:false},{owner:"other"}]){
  const args=fixture(opts);await assert.rejects(inventoryDeletionReferences(args),/not authorized|still active/);
  assert.equal(args.reads.some(Array.isArray),false);
 }
});
test("failure or invalid size never yields a successful report",async()=>{
 await assert.rejects(inventoryDeletionReferences(fixture({fail:true})),/Unavailable/);
 await assert.rejects(inventoryDeletionReferences(fixture({size:4})),/Incomplete/);
 await assert.rejects(inventoryDeletionReferences({...fixture(),limit:501}),/Invalid/);
});
test("zero query results still do not certify complete deletion",async()=>{
 const result=await inventoryDeletionReferences(fixture());
 assert.equal(result.identityDeletionAuthorized,false);
 assert.equal(result.requiresFurtherReview,true);
});

test("authorization revoked during the scan prevents a report",async()=>{
 for(const opts of [{revokeDuringScan:true},{reactivateDuringScan:true},{changeOwnerDuringScan:true}]){
  const args=fixture(opts);
  await assert.rejects(inventoryDeletionReferences(args),/not authorized|still active/);
  assert.ok(args.reads.some(Array.isArray),"scan must have started");
 }
});
