import {test} from "node:test";
import assert from "node:assert/strict";
import {revokeDeletionRelay} from "../functions/account-deletion-relay.mjs";
const uid="synthetic-owner";
function fixture(o={}){
 const docs={"accountDeletionConfig/current":{enabled:true,executionEnabled:true,...o.config},["accountDeletionRequests/"+uid]:{uid,status:"processing",stage:"owned-data-removed",...o.request},["accountDeletionRelayReviews/"+uid]:{uid,approved:true,accessFenceVerified:true,...o.review}};
 const rows=[{user_id:uid,device_id:"one",revoked_at:null},{user_id:uid,device_id:"two",revoked_at:"previous"},{user_id:uid+"2",device_id:"one",revoked_at:null}];
 const writes=[];
 const db={doc:p=>({get:async()=>({data:()=>docs[p]})})};
 const auth={getUser:async()=>({disabled:o.disabled??true})};
 const relay={from:table=>{
  assert.equal(table,"e2ee_devices");
  let value,selected=rows;
  const q={update:v=>{value=v;return q;},select:()=>q,eq:(k,v)=>{selected=selected.filter(x=>x[k]===v);return q;},is:(k,v)=>{selected=selected.filter(x=>x[k]===v);return q;},
   then(resolve,reject){return Promise.resolve().then(()=>{
    if(value){writes.push(selected.map(x=>x.user_id));if(!o.error&&!o.sticky)for(const x of selected)Object.assign(x,value);return {error:o.error??null};}
    return {count:selected.length,error:null};
   }).then(resolve,reject);}
  };return q;
 }};
 return {rows,writes,args:{db,auth,relay,uid,now:200000000}};
}
test("revokes only the requested owner's active devices and can repeat",async()=>{
 const f=fixture();
 assert.deepEqual(await revokeDeletionRelay(f.args),{stage:"relay-devices-revoked",identityDeleted:false});
 assert.equal(f.rows[1].revoked_at,"previous");
 assert.equal(f.rows[2].revoked_at,null);
 assert.ok(f.rows[0].revoked_at);
 await revokeDeletionRelay(f.args);
 assert.deepEqual(f.writes,[[uid],[]]);
});
test("fails closed before mutations for missing permission and active accounts",async()=>{
 for(const o of [{config:{executionEnabled:false}},{request:{uid:"other"}},{request:{status:"pending"}},{review:{approved:false}},{review:{accessFenceVerified:false}},{disabled:false}]){
  const f=fixture(o);await assert.rejects(revokeDeletionRelay(f.args));assert.deepEqual(f.writes,[]);
 }
 for(const o of [{error:{}},{sticky:true}])await assert.rejects(revokeDeletionRelay(fixture(o).args));
});
