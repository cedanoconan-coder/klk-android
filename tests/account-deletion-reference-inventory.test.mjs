import {test} from "node:test";
import assert from "node:assert/strict";
import {inventoryKnownReferences,REFERENCE_QUERIES} from "../functions/account-deletion-reference-inventory.mjs";
const uid="synthetic-owner";
function fixture(size=1){
 const calls=[];
 const db={collection:c=>({where:(f,o,u)=>{assert.equal(u,uid);calls.push([c,f,o]);return {select:(...fields)=>{assert.equal(fields.length,0);return {limit:n=>{assert.equal(n,501);return {get:async()=>({size})};}};}};}})};
 return {db,calls};
}
test("exact UID filters, metadata only, no mutation and no completeness claim",async()=>{
 const f=fixture();const result=await inventoryKnownReferences({uid,db:f.db});
 assert.deepEqual(f.calls,REFERENCE_QUERIES);assert.equal(result.results.length,15);
 assert.ok(f.calls.some(x=>x.join("|")==="conversations|members|array-contains"));
 assert.ok(f.calls.some(x=>x.join("|")==="klkGroups|admin|=="));assert.equal(result.complete,false);assert.equal(result.identityDeleted,false);assert.ok(result.results.every(x=>x.count===1&&!x.truncated));
});
test("caps oversized results and refuses invalid identity or response",async()=>{
 const f=fixture(501);const result=await inventoryKnownReferences({uid,db:f.db});
 assert.ok(result.results.every(x=>x.count===500&&x.truncated));
 await assert.rejects(inventoryKnownReferences({uid:"../other",db:f.db}));
 await assert.rejects(inventoryKnownReferences({uid,db:fixture(502).db}));
});
