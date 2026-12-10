
import test from "node:test";
import assert from "node:assert/strict";
import {seal,unseal,eligible,b64,un64} from "../klk-chat-archive.mjs";
const phrase="frase exclusiva muy larga",uid="a",cid="a__b";
test("round trip, wrong password/account, tampering",async()=>{
 const p={format:"klk-chat-content-v1",uid,chatName:"B",messages:[{type:"text",text:"secreto",mine:true,at:1},{type:"attachment",name:"f",data:"AQID",mine:false,at:2}]};
 const raw=await seal(p,phrase);assert(!raw.includes("secreto"));assert.deepEqual(await unseal(raw,phrase,uid),p);
 await assert.rejects(unseal(raw,"otra frase muy larga",uid));await assert.rejects(unseal(raw,phrase,"b"));
 const t=JSON.parse(raw),bytes=un64(t.ciphertext,10000);bytes[0]^=1;t.ciphertext=b64(bytes);await assert.rejects(unseal(JSON.stringify(t),phrase,uid));
});
test("excludes temporary, deleted, once, legacy, cross-room",()=>{
 const d={type:"encrypted",encryptionVersion:1,uid:"b",deviceId:"x",encryptedContent:{content:{}}};assert(eligible(d,uid,cid));
 for(const x of [{expiresAt:null},{expiresAt:123},{deletedFor:[uid]},{viewOnceOpenedAt:1},{attachmentStoragePath:"once/x"},{attachmentStoragePath:"dm/other/x"},{type:"text"}])assert(!eligible({...d,...x},uid,cid));
 assert(eligible({...d,attachmentStoragePath:"dm/"+cid+"/file"},uid,cid));
});
test("base64 chunk boundaries",()=>{const x=crypto.getRandomValues(new Uint8Array(49153));assert.deepEqual(un64(b64(x),x.length),x);});
