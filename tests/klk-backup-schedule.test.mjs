
import test from "node:test";
import assert from "node:assert/strict";
import {nextDue,due} from "../klk-backup-schedule.mjs";
test("daily weekly monthly and manual",()=>{
 const last=new Date(2026,0,31,12).getTime();
 assert.equal(nextDue(last,"day"),new Date(2026,1,1,12).getTime());
 assert.equal(nextDue(last,"week"),new Date(2026,1,7,12).getTime());
 assert.equal(nextDue(last,"month"),new Date(2026,1,28,12).getTime());
 assert.equal(nextDue(last,"off"),Infinity);
 assert.equal(nextDue(last,"manual"),Infinity);assert(!due(0,"manual",last));
 assert(!due(last,"day",last));assert(due(last,"day",nextDue(last,"day")));assert(due(0,"week",last));assert(!due(0,"off",last));
});

import {readFileSync} from "node:fs";
test("copia simple, sin exportar preferencias y con recuperación disponible",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const schedule=readFileSync(new URL("../klk-backup-schedule.js",import.meta.url),"utf8");
 for(const id of ["klkBackupScheduleNow","klkBackupSchedule","klkBackupProtection","klkBackupRestoreOptions","klkRecoveryImportFile","klkDriveClientId"])assert.match(html,new RegExp('id="'+id+'"'));
 for(const id of ["exportSettings","importSettings","settingsBackupFile","klkDriveSave","klkDriveRestore"])assert.doesNotMatch(html,new RegExp('id="'+id+'"'));
 assert.match(schedule,/frequency.value="manual"/);assert.match(schedule,/tick\(true\)/);
 assert.match(html,/data-settings-group="5">Abrir copia de seguridad/);
});
