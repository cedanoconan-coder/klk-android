import test from "node:test";
import assert from "node:assert/strict";
import {preflightGroupKeyShares} from "../group-e2ee-share-preflight.mjs";
const k=x=>x.repeat(43);
function fixture(){
 const approvedDevices=[{uid:"a",deviceId:"A",curve25519:k("A"),ed25519:k("D")},{uid:"b",deviceId:"B",curve25519:k("B"),ed25519:k("E")},{uid:"c",deviceId:"C",curve25519:k("C"),ed25519:k("F")}];
 const wrap=key=>({algorithm:"m.olm.v1.curve25519-aes-sha2",sender_key:k("A"),ciphertext:{[key]:{type:0,body:"opaque"}}});
 return {approvedDevices,memberUids:["a","b","c"],senderUid:"a",senderDeviceId:"A",requests:[{eventType:"m.room.encrypted",transactionId:"txn",messages:{"@klk_62:klk.local":{B:wrap(k("B"))},"@klk_63:klk.local":{C:wrap(k("C"))}}}]};
}
test("validates all approved recipients and returns independent copies",()=>{
 const f=fixture(),out=preflightGroupKeyShares(f);
 assert.equal(out.length,2);assert.deepEqual(out.map(x=>x.recipientUid),["b","c"]);
 f.requests[0].messages["@klk_62:klk.local"].B.ciphertext[k("B")].body="changed";
 assert.equal(out[0].encryptedContent.ciphertext[k("B")].body,"opaque");
});
test("rejects new devices, substituted keys, foreign recipients and duplicates",()=>{
 for(const mode of ["device","key","foreign","duplicate"]){
  const f=fixture(),m=f.requests[0].messages;
  if(mode==="device")m["@klk_62:klk.local"].NEW=m["@klk_62:klk.local"].B;
  if(mode==="key")m["@klk_62:klk.local"].B.ciphertext={[k("Z")]:{type:0,body:"opaque"}};
  if(mode==="foreign")m["@klk_78:klk.local"]={X:m["@klk_62:klk.local"].B};
  if(mode==="duplicate")f.requests.push(structuredClone(f.requests[0]));
  assert.throws(()=>preflightGroupKeyShares(f));
 }
});
test("rejects missing recipients, wrong sender, unencrypted requests and extra ciphertext targets",()=>{
 for(const mode of ["missing","sender","plain","extra"]){
  const f=fixture(),m=f.requests[0].messages;
  if(mode==="missing")delete m["@klk_63:klk.local"];
  if(mode==="sender")m["@klk_62:klk.local"].B.sender_key=k("Z");
  if(mode==="plain")f.requests[0].eventType="m.room_key";
  if(mode==="extra")m["@klk_62:klk.local"].B.ciphertext[k("Z")]={type:0,body:"opaque"};
  assert.throws(()=>preflightGroupKeyShares(f));
 }
});
