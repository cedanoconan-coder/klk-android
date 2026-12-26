import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {prepareRecoverySelection} from "../klk-backup-simple.mjs";
import {sealFullBackup} from "../klk-full-backup-format.mjs";
import {chatArchiveToFullBackupItems} from "../klk-full-backup-chat-items.mjs";
const uid="fixture-account",password="long-synthetic-recovery-phrase";
const keyRaw=JSON.stringify({format:"klk-e2ee-recovery-v1",ciphertext:"fixture-not-a-real-key"});
const file=raw=>({size:new TextEncoder().encode(raw).length,text:async()=>raw});
async function history(owner=uid,phrase=password){
 const items=chatArchiveToFullBackupItems({conversationId:"fixture-chat",chat:{chatName:"Fixture",messages:[{sourceId:"fixture-msg",mine:true,at:1700000000000,type:"text",text:"synthetic message"}]}});
 return JSON.stringify(await sealFullBackup({uid:owner,password:phrase,items}));
}
test("paired files accepted in either order; history is authenticated before import plan returns",async()=>{
 const raw=await history();
 for(const files of [[file(raw),file(keyRaw)],[file(keyRaw),file(raw)]]){
  assert.deepEqual(await prepareRecoverySelection({files,uid,password}),{keys:keyRaw,history:raw});
 }
 assert.deepEqual(await prepareRecoverySelection({files:[file(keyRaw)],uid,password}),{keys:keyRaw,history:null});
 assert.deepEqual(await prepareRecoverySelection({files:[file(raw)],uid,password}),{keys:null,history:raw});
});
test("duplicate, unrelated, corrupted, cross-account and wrong-password histories cannot begin paired recovery",async()=>{
 const raw=await history(),bad=JSON.parse(raw);bad.blocks[0].ciphertext=(bad.blocks[0].ciphertext[0]==="A"?"B":"A")+bad.blocks[0].ciphertext.slice(1);
 for(const other of [raw,JSON.stringify(bad),await history("different-account"),await history(uid,"different-long-passphrase")]){
  if(other===raw){await assert.rejects(prepareRecoverySelection({files:[file(raw),file(raw)],uid,password}),/solo una/);continue;}
  await assert.rejects(prepareRecoverySelection({files:[file(keyRaw),file(other)],uid,password}));
 }
 await assert.rejects(prepareRecoverySelection({files:[file(keyRaw),file(keyRaw)],uid,password}),/solo una/);
 await assert.rejects(prepareRecoverySelection({files:[file(keyRaw),file(raw),file(raw)],uid,password}));
 await assert.rejects(prepareRecoverySelection({files:[file(keyRaw),file("{}")],uid,password}));
});
test("scope loss and oversized selection fail closed",async()=>{
 const raw=await history();let active=true;
 await assert.rejects(prepareRecoverySelection({files:[{...file(keyRaw),text:async()=>{active=false;return keyRaw;}},file(raw)],uid,password,guard:()=>active}),/sesión/);
 await assert.rejects(prepareRecoverySelection({files:[{size:31*1024*1024,text:async()=>{throw Error("must not read");}}],uid,password}),/límites/);
});
test("key import refreshes only an authorized visible active room; paired restore never writes history",()=>{
 const code=readFileSync(new URL("../klk-recovery-backup.js",import.meta.url),"utf8");
 assert.ok(code.indexOf("await prepareRecoverySelection")<code.indexOf("await importKeys(uid,password,plan.keys,check)"));
 assert.ok(code.indexOf("await importKeys(uid,password,plan.keys,check)")<code.indexOf("await window.klkOpenPrivateBackupArchive(uid,plan.history,password,valid)"));
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/id="klkRecoveryImportFile" type="file" multiple/);
 const refresh=html.slice(html.indexOf("window.klkRefreshRecoveredRoomKeys=uid=>"),html.indexOf("// Solicitar solo ubicación en primer plano",html.indexOf("window.klkRefreshRecoveredRoomKeys=uid=>")));
 assert.match(refresh,/auth.currentUser\?\.uid!==uid/);
 assert.match(refresh,/!klkRoomVisible\(activeConversationId\)/);
 assert.match(refresh,/!klkDurableUnlocked\(\)/);
 assert.match(refresh,/klkPrivateUnlocked\(\)/);
 assert.match(refresh,/loadMessages\(\);return true/);
 assert.doesNotMatch(refresh,/\.set\(|\.update\(|\.delete\(/);
});
