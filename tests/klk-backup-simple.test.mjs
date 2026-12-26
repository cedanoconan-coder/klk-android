import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {backupKind} from "../klk-backup-simple.mjs";
import {due,nextDue} from "../klk-backup-schedule.mjs";
test("manual backups never run automatically",()=>{
 assert.equal(nextDue(0,"manual"),Infinity);
 assert.equal(due(0,"manual",Date.now()),false);
 assert.equal(due(Date.now()-10**9,"manual",Date.now()),false);
 assert.equal(due(0,"day"),true);
});
test("single picker recognizes only existing encrypted formats",()=>{
 for(const [format,kind] of [["klk-e2ee-recovery-v1","keys"],["klk-chat-archive-v1","history"],["klk-full-backup-v1","history"]]){
  const raw=JSON.stringify({format,ciphertext:"synthetic"});
  assert.equal(backupKind(raw,raw.length),kind);
 }
 for(const raw of ["not json","{}","null",'{"format":"preferences"}'])assert.throws(()=>backupKind(raw,raw.length));
 assert.throws(()=>backupKind('{"format":"klk-full-backup-v1"}',30*1024*1024),/24 MB/);
});
test("saved configuration triggers one explicit backup and existing record remains one click",()=>{
 const s=readFileSync(new URL("../klk-backup-schedule.js",import.meta.url),"utf8");
 assert.match(s,/if\(create\)void tick\(true\)/);
 assert.match(s,/now\.onclick=.*void tick\(true\)/);
 assert.match(s,/scope\.value=isNative\?/);
 assert.match(s,/active\?\.vault/);
 assert.match(s,/secret\.value=repeat\.value=""/);
});
test("unified picker delegates account-bound recovery or read-only archive, never writes live messages",()=>{
 const s=readFileSync(new URL("../klk-recovery-backup.js",import.meta.url),"utf8");
 assert.match(s,/await prepareRecoverySelection\(\{files:selected,uid,password,guard:valid\}\)/);
 assert.match(s,/if\(plan.keys\).*await importKeys\(uid,password,plan.keys,check\)/);
 assert.match(s,/await window\.klkOpenPrivateBackupArchive\(uid,plan.history,password,valid\)/);
 const a=readFileSync(new URL("../klk-chat-archive.js",import.meta.url),"utf8");
 const route=a.slice(a.indexOf("window.klkOpenPrivateBackupArchive="));
 assert.match(route,/uid!==owner\(\)\|\|!unlocked\(\)\|\|document.hidden/);
 assert.doesNotMatch(route,/\.set\(|\.update\(|\.delete\(/);
});

test("no preference backups; unified encrypted recovery and Drive configuration remain",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 for(const id of ["exportSettings","importSettings","settingsBackupFile","klkDriveSave","klkDriveRestore"]) assert.doesNotMatch(html,new RegExp('id="'+id+'"'));
 for(const id of ["klkBackupScheduleNow","klkBackupSetup","klkRecoveryImportFile","klkRecoveryRestore","klkDriveClientId","klkStorageSettings"]) assert.match(html,new RegExp('id="'+id+'"'));
 assert.doesNotMatch(html,/>Guardar preferencias<\/button>/);
 assert.match(html,/data-settings-id="klkChatAppearanceSettings">Configurar chats/);
 const drive=readFileSync(new URL("../klk-drive-backup.js",import.meta.url),"utf8");assert.doesNotMatch(drive,/settings-backup|klk-settings/);
});
