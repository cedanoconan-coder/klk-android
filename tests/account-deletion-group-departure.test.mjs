import {test} from "node:test";
import assert from "node:assert/strict";
import {planGroupDeparture} from "../functions/account-deletion-group-departure.mjs";
const group={id:"synthetic-group",admin:"a",members:["a","b","c"]};
const plan=(extra={})=>planGroupDeparture({uid:"a",group,eligibleUids:["b","c"],...extra});
test("administrator departure requires explicit consent from an eligible remaining member",()=>{
 assert.equal(plan().reason,"successor-consent-required");
 for(const successorConsent of [{uid:"a",accepted:true,groupId:group.id},{uid:"outside",accepted:true,groupId:group.id},{uid:"b",accepted:false,groupId:group.id},{uid:"b",accepted:true,groupId:"other"}])assert.equal(plan({successorConsent}).proposedAdmin,null);
 const r=plan({successorConsent:{uid:"b",accepted:true,groupId:group.id}});
 assert.equal(r.proposedAdmin,"b");assert.deepEqual(r.remaining,["b","c"]);assert.equal(r.executionAuthorized,false);assert.equal(r.historyPreserved,true);
 assert.deepEqual(group.members,["a","b","c"]);
});
test("encrypted groups require key rotation; single member and unavailable admin require separate review",()=>{
 const r=plan({group:{...group,encryptionVersion:1},successorConsent:{uid:"b",accepted:true,groupId:group.id}});
 assert.equal(r.keyRotationRequired,true);assert.equal(r.reason,"key-rotation-required");
 assert.equal(plan({group:{...group,members:["a","b"]}}).reason,"archive-or-singleton-review");
 assert.equal(plan({uid:"b",eligibleUids:["a","c"]}).proposedAdmin,"a");
 assert.equal(plan({uid:"b",eligibleUids:["c"]}).reason,"remaining-admin-review");
 assert.throws(()=>plan({group:{...group,encryptionVersion:99}}));
 assert.throws(()=>plan({group:{...group,members:["a","a","b"]}}));
});
