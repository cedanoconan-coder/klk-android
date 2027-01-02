import {readFileSync} from "node:fs";
import {before,after,beforeEach,test} from "node:test";
import {initializeTestEnvironment,assertFails,assertSucceeds} from "@firebase/rules-unit-testing";
import {doc,setDoc,getDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp} from "firebase/firestore";
let env;
const members=["alice","bob","carol","dave","eve"],root="klkGroups/pilot-v2",code="A".repeat(32);
const db=uid=>env.authenticatedContext(uid).firestore();
const consent=(client,uid)=>doc(client,root+"/pilotConsents/"+uid);
const marker=client=>doc(client,root+"/pilotAccess/ready");
const message=(client,id)=>doc(client,root+"/messages/"+id);
const consentData=(uid,value=code)=>({deviceId:uid+"-device",deviceSetCode:value,consentedAt:serverTimestamp()});
const encrypted=(uid,id)=>({uid,createdAt:serverTimestamp(),type:"encrypted",encryptionVersion:1,deviceId:uid+"-device",encryptedContent:{protocol:"klk-e2ee-v1",event_type:"m.room.encrypted",room_id:"!klk_"+"a".repeat(64)+":klk.local",content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"fixture",sender_key:"sender",session_id:"session",device_id:uid+"-device"}},attachmentStoragePath:"group-e2ee/pilot-v2/"+uid+"/"+id+".bin"});
before(async()=>{env=await initializeTestEnvironment({projectId:"demo-klk",firestore:{rules:readFileSync("firestore.rules","utf8")}});});
after(async()=>{await env?.cleanup();});
beforeEach(async()=>{await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{
 const admin=ctx.firestore(),g={name:"Closed test",members,admin:"alice",createdAt:Timestamp.now()};
 for(const uid of [...members,"outsider"])await setDoc(doc(admin,"users/"+uid),{uid,displayName:uid});
 await setDoc(doc(admin,root),{...g,encryptionVersion:2});
 await setDoc(doc(admin,"securityConfig/groupE2EE"),{enabled:true,allowedMembers:members});
 await setDoc(marker(admin),{ready:true});
 await setDoc(doc(admin,"klkGroups/legacy"),g);
});});
async function approveAll(){for(const uid of members)await assertSucceeds(setDoc(consent(db(uid),uid),consentData(uid)));}
test("only admin-provisioned v2, private consent and matching approval of all five members permit marker and attachment",async()=>{
 const alice=db("alice"),bob=db("bob"),outsider=db("outsider");
 await assertFails(setDoc(doc(alice,"klkGroups/client-created"),{name:"no",admin:"alice",members:["alice","bob"],createdAt:serverTimestamp(),encryptionVersion:2}));
 await assertFails(setDoc(marker(alice),{ready:true}));
 await assertFails(setDoc(consent(alice,"bob"),consentData("bob")));
 await assertFails(setDoc(consent(outsider,"outsider"),consentData("outsider")));
 await assertFails(getDoc(marker(alice)));
 await assertFails(setDoc(message(alice,"a"),encrypted("alice","a")));
 await approveAll();
 await assertSucceeds(getDoc(marker(alice)));await assertFails(getDoc(marker(outsider)));await assertFails(getDoc(consent(bob,"alice")));
 await assertSucceeds(setDoc(message(alice,"a"),encrypted("alice","a")));
 await assertFails(setDoc(message(alice,"b"),{...encrypted("alice","b"),fileName:"secret.txt"}));
 await assertFails(setDoc(message(alice,"b"),{...encrypted("alice","b"),attachmentStoragePath:"groups/pilot-v2/alice/b.bin"}));
 await assertFails(setDoc(message(alice,"b"),{uid:"alice",text:"plain",createdAt:serverTimestamp()}));
 await assertFails(setDoc(message(outsider,"b"),encrypted("outsider","b")));
});
test("mismatch, revocation, disabled pilot and same-batch revocation fail closed",async()=>{
 const alice=db("alice"),bob=db("bob");await approveAll();
 await assertSucceeds(setDoc(consent(bob,"bob"),consentData("bob","B".repeat(32))));await assertFails(getDoc(marker(alice)));await assertFails(setDoc(message(alice,"a"),encrypted("alice","a")));
 await assertSucceeds(setDoc(consent(bob,"bob"),consentData("bob")));
 const batch=writeBatch(alice);batch.delete(consent(alice,"alice"));batch.set(message(alice,"b"),encrypted("alice","b"));await assertFails(batch.commit());
 await assertSucceeds(deleteDoc(consent(bob,"bob")));await assertFails(getDoc(marker(alice)));await assertFails(setDoc(message(alice,"a"),encrypted("alice","a")));
 await assertSucceeds(setDoc(consent(bob,"bob"),consentData("bob")));
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"securityConfig/groupE2EE"),{enabled:false,allowedMembers:members}));
 await assertFails(getDoc(marker(alice)));await assertFails(setDoc(message(alice,"a"),encrypted("alice","a")));
});
