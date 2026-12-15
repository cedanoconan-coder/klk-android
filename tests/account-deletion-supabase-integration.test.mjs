// Only an ephemeral local Supabase stack; never connect to hosted projects.
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {removeReviewedPersonalMedia} from "../functions/account-deletion-reviewed-media.mjs";
import {revokeDeletionRelay} from "../functions/account-deletion-relay.mjs";
import {api,bucket,storage,relay} from "./helpers/local-supabase-deletion.mjs";
test("actual local storage and relay: review, revoke, remove, preserve another owner, retry",{timeout:120000},async()=>{
 const uid="synthetic-"+randomUUID(),other=uid+"-other",now=Date.now();
 const own="avatars/"+uid+"/photo.png",keep="avatars/"+other+"/photo.png";
 // Approval and Firebase state are deliberately simulated in this Supabase-only test.
 const records={"accountDeletionConfig/current":{enabled:true,executionEnabled:true},["accountDeletionRequests/"+uid]:{uid,status:"processing",stage:"owned-data-removed"},["accountDeletionMediaReviews/"+uid]:{uid,approved:true,uploadFenceVerified:true,sharedReferencesReviewed:true,fencedAt:{toMillis:()=>now-86400001},paths:[own]},["accountDeletionRelayReviews/"+uid]:{uid,approved:true,accessFenceVerified:true}};
 const db={doc:p=>({get:async()=>({data:()=>records[p]})})},auth={getUser:async id=>({disabled:id===uid})};
 const args={db,auth,storage,relay,uid,now};
 await api("/storage/v1/bucket",{method:"POST",body:{id:bucket,name:bucket,public:false}});
 for(const p of [own,keep])await api("/storage/v1/object/"+bucket+"/"+p,{method:"POST",body:"synthetic"});
 for(const id of [uid,other]){
  await api("/rest/v1/e2ee_devices",{method:"POST",body:{user_id:id,device_id:"device",device_keys:{},curve25519_key:"synthetic-curve",ed25519_key:"synthetic-ed"}});
  await api("/rest/v1/e2ee_one_time_keys",{method:"POST",body:{user_id:id,device_id:"device",key_id:"signed_curve25519:one",key_data:{key:"synthetic"}}});
 }
 const active=id=>relay.from("e2ee_devices").select("device_id",{count:"exact",head:true}).eq("user_id",id).is("revoked_at",null);
 const files=async id=>(await storage.from(bucket).list("avatars/"+id,{limit:100,offset:0})).data;
 const claim=async id=>(await api("/rest/v1/rpc/claim_e2ee_one_time_key",{method:"POST",body:{p_owner_uid:id,p_device_id:"device",p_claiming_uid:"synthetic-caller",p_claiming_device_id:"caller"}})).data;
 assert.equal((await active(uid)).count,1);assert.equal((await files(uid)).length,1);
 records["accountDeletionConfig/current"].executionEnabled=false;
 await assert.rejects(revokeDeletionRelay(args),/Execution disabled/);await assert.rejects(removeReviewedPersonalMedia(args),/Execution disabled/);
 assert.equal((await active(uid)).count,1);assert.equal((await files(uid)).length,1);
 records["accountDeletionConfig/current"].executionEnabled=true;
 assert.equal((await revokeDeletionRelay(args)).stage,"relay-devices-revoked");
 assert.equal((await active(uid)).count,0);assert.equal(await claim(uid),null);
 assert.equal((await removeReviewedPersonalMedia(args)).count,1);assert.equal((await files(uid)).length,0);
 assert.equal((await files(other)).length,1);assert.equal((await active(other)).count,1);
 assert.equal((await claim(other)).key_id,"signed_curve25519:one");
 assert.equal((await removeReviewedPersonalMedia(args)).count,0);await revokeDeletionRelay(args);
 console.log("KLK_LOCAL_SUPABASE_DELETION: personal media removed, device revoked, other account preserved.");
 // Whole stack is disposable and stopped by CI; no hosted cleanup.
});
