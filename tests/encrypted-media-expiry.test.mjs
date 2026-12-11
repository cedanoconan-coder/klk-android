import {test} from "node:test";
import assert from "node:assert/strict";
import {mediaDisappearingDuration,mediaExpiryFields,publishEncryptedMedia} from "../encrypted-media-expiry.mjs";
const snap=hours=>({exists:hours!==null,data:()=>({durationHours:hours})});
test("expiry supports only the four permitted chat settings",()=>{
 assert.equal(mediaDisappearingDuration(snap(null)),0);
 for(const h of [0,24,168,2160])assert.equal(mediaDisappearingDuration(snap(h)),h);
 assert.throws(()=>mediaDisappearingDuration(snap(48)));
 assert.throws(()=>mediaDisappearingDuration(snap("24")));
});
test("expiry timestamps follow the configured duration",()=>{
 assert.deepEqual(mediaExpiryFields(0,x=>x,100),{});
 for(const h of [24,168,2160])assert.deepEqual(mediaExpiryFields(h,x=>x,100),{expiresAt:100+h*3600000});
});
function setup(hours,initialHours=0,exists=false){
 const messageRef={},settingsRef={},writes=[];
 const db={runTransaction:fn=>fn({get:async ref=>ref===messageRef?{exists}:snap(hours),set:(ref,data)=>writes.push({ref,data})})};
 const args={db,messageRef,settingsRef,initialHours,fields:{type:"encrypted"},check:()=>{},serverTimestamp:()=>123,timestampFromMillis:x=>x};
 return {args,writes};
}
test("publication reads current settings and writes expiry",async()=>{
 const h=setup(168);const now=Date.now();assert.equal(await publishEncryptedMedia(h.args),true);
 assert.ok(h.writes[0].data.expiresAt>=now+168*3600000);assert.equal(h.writes[0].data.createdAt,123);
});
test("cannot silently remove or extend a temporary setting",async()=>{
 for(const hours of [0,168,2160]){const h=setup(hours,24);await assert.rejects(publishEncryptedMedia(h.args));assert.equal(h.writes.length,0);}
});
test("a shorter current setting is respected",async()=>{
 const h=setup(24,168);assert.equal(await publishEncryptedMedia(h.args),true);assert.equal(h.writes.length,1);
});
test("existing message never gets overwritten",async()=>{
 const h=setup(24,0,true);assert.equal(await publishEncryptedMedia(h.args),false);assert.equal(h.writes.length,0);
});
test("session change prevents writing",async()=>{
 const h=setup(24);let checks=0;h.args.check=()=>{if(++checks===3)throw Error("Sesión cambió");};await assert.rejects(publishEncryptedMedia(h.args));assert.equal(h.writes.length,0);
});
