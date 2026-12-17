import {test} from "node:test";
import assert from "node:assert/strict";
import {assessUploadDrain} from "../functions/account-deletion-upload-drain.mjs";
const uid="synthetic-owner",providers=["firebase-storage","supabase-storage","drive-backup"];
const fixture=()=>({uid,now:1000,evidence:Object.fromEntries(providers.map(p=>[p,{uid,fenceVerified:true,oldClientsReviewed:true,retentionReviewed:true,inFlightVerified:true,pendingCount:0,inventoryComplete:true,fencedAt:10,safeAfter:100,inventoryAt:200,reference:"synthetic:"+p}]))});
test("all three providers require fresh independently reviewed evidence",()=>{
 assert.deepEqual(assessUploadDrain(fixture()),{readyForReview:true,pending:[],identityDeleted:false});
 for(const p of providers){const f=fixture();delete f.evidence[p];assert.deepEqual(assessUploadDrain(f).pending,[p]);}
});
test("pending uploads, stale inventory, mismatched uid and absent fence prevent closure",()=>{
 for(const patch of [{pendingCount:1},{uid:"other"},{fenceVerified:false},{oldClientsReviewed:false},{retentionReviewed:false},{inFlightVerified:false},{inventoryComplete:false},{inventoryAt:99},{safeAfter:1001},{inventoryAt:1001},{reference:""}]){
 const f=fixture();Object.assign(f.evidence["supabase-storage"],patch);assert.equal(assessUploadDrain(f).readyForReview,false);
 }
});
