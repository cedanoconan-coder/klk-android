import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {chatsToFullBackupItems,chatArchiveToFullBackupItems,summarizeChatBackup,fullBackupItemsToChatArchive} from "../klk-full-backup-chat-items.mjs";
import {sealFullBackup,openFullBackup} from "../klk-full-backup-format.mjs";
import {describeBackupOutcome} from "../klk-backup-schedule.mjs";

const uid="synthetic-owner", password="synthetic-long-recovery-phrase";
const message={sourceId:"message1",mine:true,at:1700000000000,type:"text",text:"Mensaje de prueba"};
const attachment={sourceId:"file1",mine:false,at:1700000000001,type:"attachment",name:"prueba.bin",data:"AQIDBA=="};
const good={conversationId:"first",chat:{chatName:"Familia",messages:[message,attachment]}};
const empty={conversationId:"empty",chat:{chatName:"Sin mensajes",messages:[]}};

test("empty conversation no longer blocks a multi-chat archive",async()=>{
 const items=chatsToFullBackupItems({chats:[good,empty]});
 const envelope=await sealFullBackup({uid,password,items});
 const restored=await openFullBackup({envelope,uid,password});
 assert.deepEqual(summarizeChatBackup(restored.items,uid),{scope:"direct-chats",chats:2,messages:2,attachments:1,omitted:0,failed:0,partial:false});
});
test("partial backup preserves recoverable messages and displays omissions after encryption",async()=>{
 const items=chatsToFullBackupItems({chats:[{...good,omitted:2},{...empty,failed:3}]});
 const envelope=await sealFullBackup({uid,password,items});
 const restored=await openFullBackup({envelope,uid,password});
 const status=summarizeChatBackup(restored.items,uid);
 assert.equal(status.messages,2);assert.equal(status.attachments,1);
 assert.equal(status.omitted,2);assert.equal(status.failed,3);assert.equal(status.partial,true);
 assert.match(describeBackupOutcome(status),/copia parcial/);
 assert.match(describeBackupOutcome(status),/3 no recuperables/);
});
test("inconsistent report and malformed base64 cannot be presented as a verified backup",()=>{
 const make=()=>chatArchiveToFullBackupItems(good);
 const mismatched=make();mismatched.find(item=>item.kind==="backup-report").data.messageCount=77;
 assert.throws(()=>summarizeChatBackup(mismatched,uid),/informe de cobertura/);
 const noReport=make().filter(item=>item.kind!=="backup-report");
 assert.throws(()=>summarizeChatBackup(noReport,uid),/Informe de cobertura/);
 const malformed=make();malformed.find(item=>item.kind==="attachment-chunk").data.base64="@!!!";
 assert.throws(()=>fullBackupItemsToChatArchive(malformed,uid),/Adjunto codificado inválido/);
});
test("old schedule records and keys-only uploads do not claim complete chat recovery",()=>{
 assert.match(describeBackupOutcome(undefined),/Cobertura no registrada/);
 assert.match(describeBackupOutcome({scope:"keys-only",partial:false}),/no incluye conversaciones/);
 const scoped=summarizeChatBackup(chatArchiveToFullBackupItems(good),uid);
 assert.match(describeBackupOutcome(scoped),/Chat seleccionado/);
});
test("scheduled Android full-backup filenames match only their correct encrypted format",()=>{
 const plugin=readFileSync(new URL("../android-plugin/com/klk/familia/ScreenProtectionPlugin.java",import.meta.url),"utf8");
 const rules=new Map([...plugin.matchAll(/if \("([^"]+)"\.equals\(format\)\) return name\.matches\(("(?:[^"\\]|\\.)*")\);/g)].map(m=>[m[1],new RegExp("^"+JSON.parse(m[2])+"$")]));
 assert.equal(rules.size,4);
 for(const [fmt,name] of [["klk-e2ee-recovery-v1","klk-claves-a-b.json"],["klk-chat-archive-v1","klk-chat-a-b.json"],["klk-full-backup-v1","klk-full-backup-a-b.json"],["klk-full-backup-v1","klk-full-backup-partial-a-b.json"],["klk-recovery-bundle-v1","klk-respaldo-a-b.json"],["klk-recovery-bundle-v1","klk-respaldo-partial-a-b.json"]]){
   assert.ok(rules.get(fmt).test(name),fmt+" "+name);
   for(const [other,regex] of rules)if(other!==fmt)assert.ok(!regex.test(name));
   assert.ok(!rules.get(fmt).test("../"+name));
 }
 assert.match(plugin,/isScheduledBackupFilename\(name, e\.optString\("format"\)\)/);
 assert.match(plugin,/permission\.isReadPermission\(\) && permission\.isWritePermission\(\)/);
 assert.match(plugin,/resolver\.openInputStream\(created\)/);
 assert.match(plugin,/MessageDigest\.isEqual\(expectedHash, stored\.digest\(\)\)/);
 assert.match(plugin,/response\.put\("verified", true\)/);
});
test("scheduler verifies envelope before write and never marks success without native readback",()=>{
 const scheduler=readFileSync(new URL("../klk-backup-schedule.js",import.meta.url),"utf8");
 assert.match(scheduler,/await openFullBackup\(\{envelope,uid,password\}\)/);
 assert.match(scheduler,/result\?\.saved!==true\|\|result\.verified!==true/);
 assert.match(scheduler,/klk-respaldo-"\+\(outcome.partial\?"partial-":""\)/);
 assert.match(scheduler,/await openRecoveryBundle\(\{raw:bundle,uid,password\}\)/);
 assert.ok(scheduler.indexOf("await openRecoveryBundle") < scheduler.indexOf("await writeVerified(\"klk-respaldo-"));
 assert.ok(scheduler.indexOf("await writeVerified(\"klk-respaldo-") < scheduler.indexOf("await markSuccess(uid,record,Date.now(),outcome,nextCheckpoints)"));
 assert.match(scheduler,/\}else await writeVerified\("klk-claves-/);
 const archive=readFileSync(new URL("../klk-chat-archive.js",import.meta.url),"utf8");
 assert.match(archive,/if\(!messages.length&&!strict\)/);
 assert.match(archive,/summary=summarizeChatBackup\(restored.items,uid\)/);
});

test("automatic local backup uses its own MediaStore Downloads folder, validates owner and publishes only verified ciphertext",()=>{
 const java=readFileSync(new URL("../android-plugin/com/klk/familia/ScreenProtectionPlugin.java",import.meta.url),"utf8");
 const section=java.slice(java.indexOf("private static final String AUTO_BACKUP_FOLDER"),java.indexOf("// KLK Media:"));
 assert.match(section,/DIRECTORY_DOWNLOADS \+ "\/KLK Respaldos\/"/);
 assert.match(section,/MediaStore\.Downloads\.getContentUri/);
 assert.match(section,/isEncryptedBackupEnvelope\(e\)/);
 assert.match(section,/mediaOwnerCurrent\(uid\)/);
 assert.match(section,/IS_PENDING, 1/);
 assert.ok(section.indexOf("MessageDigest.isEqual(expectedHash, stored.digest())")<section.indexOf("IS_PENDING, 0"));
 assert.match(section,/if \(automatic\) resolver.delete\(created, null, null\)/);
 const scheduler=readFileSync(new URL("../klk-backup-schedule.js",import.meta.url),"utf8");
 assert.match(scheduler,/writeScheduledBackup\(\{uid,folder:AUTO_BACKUP_FOLDER,name,content\}\)/);
 assert.doesNotMatch(scheduler,/chooseBackupFolder\(/);
 assert.match(scheduler,/record.folder===AUTO_BACKUP_FOLDER\)\&\&checkpointMap/);
});
