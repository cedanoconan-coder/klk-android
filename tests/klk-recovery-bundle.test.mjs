import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {sealRecoveryBundle,openRecoveryBundle,BUNDLE_MAX_BYTES,BUNDLE_FORMAT} from "../klk-recovery-bundle.mjs";
import {prepareRecoverySelection,backupKind} from "../klk-backup-simple.mjs";
import {openRoomRecovery} from "../klk-room-recovery.mjs";
import {sealFullBackup} from "../klk-full-backup-format.mjs";
import {chatArchiveToFullBackupItems} from "../klk-full-backup-chat-items.mjs";
const uid="fixture-account",cid="fixture-room",password="synthetic-long-recovery-password",message={sourceId:"m1",at:1700000000000,mine:false,type:"text",text:"PRIVATE-FIXTURE-MESSAGE"};
const keys=JSON.stringify({format:"klk-e2ee-recovery-v1",cipher:"AES-256-GCM",kdf:"PBKDF2-SHA-256",iterations:600000,salt:"fixture-salt",iv:"fixture-iv",ciphertext:"encrypted-fixture-keys"});
const file=raw=>({size:new TextEncoder().encode(raw).length,text:async()=>raw});
async function fixture(owner=uid,phrase=password){
 const items=chatArchiveToFullBackupItems({conversationId:cid,chat:{chatName:"fixture",messages:[message]}});
 const history=JSON.stringify(await sealFullBackup({uid:owner,password:phrase,items}));
 return {history,raw:await sealRecoveryBundle({uid:owner,password:phrase,keys,history})};
}
test("one encrypted bundle opens exact original child envelopes and keeps chat plaintext out",async()=>{
 const {raw,history}=await fixture();
 assert.equal(backupKind(raw,file(raw).size),"bundle");
 assert.equal(JSON.parse(raw).format,BUNDLE_FORMAT);
 assert.ok(!raw.includes(message.text)&&!raw.includes(password));
 assert.deepEqual(await openRecoveryBundle({raw,uid,password}),{keys,history});
 assert.deepEqual(await prepareRecoverySelection({files:[file(raw)],uid,password}),{keys,history});
});
test("wrong phrase, other account, tampered manifest and substituted child envelopes fail closed",async()=>{
 const {raw,history}=await fixture();const parsed=JSON.parse(raw);
 for(const opts of [{uid:"different-user"},{password:"other-long-password"},{raw:JSON.stringify({...parsed,ciphertext:(parsed.ciphertext[0]==="A"?"B":"A")+parsed.ciphertext.slice(1)})},{raw:JSON.stringify({...parsed,keys:keys.replace("fixture-keys","changed-keys")})},{raw:JSON.stringify({...parsed,history:(await fixture()).history})}]){
  await assert.rejects(openRecoveryBundle({raw,uid,password,...opts}));
 }
 await assert.rejects(prepareRecoverySelection({files:[file(raw),file(keys)],uid,password}),/sin otros archivos/);
 const swapped=JSON.stringify({...parsed,history:history.replace("AES-256-GCM","incorrect")});
 await assert.rejects(prepareRecoverySelection({files:[file(swapped)],uid,password}));
});
test("per-chat viewer extracts authenticated history without storing keys; older history remains supported",async()=>{
 const {raw,history}=await fixture();
 const bundle=await openRoomRecovery({raw,uid,cid,password}),old=await openRoomRecovery({raw:history,uid,cid,password});
 assert.deepEqual(bundle.archive.messages,[message]);
 assert.equal(bundle.record.id,old.record.id);
 assert.equal(bundle.record.raw,old.record.raw);
 assert.ok(!bundle.record.raw.includes("encrypted-fixture-keys"));
 await assert.rejects(openRoomRecovery({raw,uid,cid:"wrong",password}));
});
test("bounded and malformed wrappers are rejected before write",async()=>{
 await assert.rejects(sealRecoveryBundle({uid,password,keys:"x".repeat(BUNDLE_MAX_BYTES),history:"x"}),/30 MB/);
 await assert.rejects(sealRecoveryBundle({uid,password,keys:"{}",history:"{}"}));
 await assert.rejects(openRecoveryBundle({uid,password,raw:"x".repeat(BUNDLE_MAX_BYTES+1)}),/30 MB/);
});
test("new Android schedule writes one authenticated bundle only for chat copies; key-only remains independent",()=>{
 const s=readFileSync(new URL("../klk-backup-schedule.js",import.meta.url),"utf8");
 assert.match(s,/if\(fullBackup\)\{\s*const \{sealRecoveryBundle,openRecoveryBundle\}/);
 assert.equal((s.match(/await writeVerified\("klk-respaldo-/g)||[]).length,1);
 assert.equal((s.match(/await writeVerified\("klk-claves-/g)||[]).length,1);
 assert.doesNotMatch(s,/await writeVerified\("klk-full-backup-/);
 const java=readFileSync(new URL("../android-plugin/com/klk/familia/ScreenProtectionPlugin.java",import.meta.url),"utf8");
 assert.match(java,/"klk-recovery-bundle-v1"\.equals\(format\)/);
 assert.match(java,/isEncryptedBackupEnvelope\(keyEnvelope\) && isEncryptedBackupEnvelope\(historyEnvelope\)/);
});
