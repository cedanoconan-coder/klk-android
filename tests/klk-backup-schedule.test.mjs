
import test from "node:test";
import assert from "node:assert/strict";
import {nextDue,due,backupActivationState,AUTO_BACKUP_FOLDER} from "../klk-backup-schedule.mjs";
test("daily weekly monthly and manual",()=>{
 const last=new Date(2026,0,31,12).getTime();
 assert.equal(nextDue(last,"day"),new Date(2026,1,1,12).getTime());
 assert.equal(nextDue(last,"week"),new Date(2026,1,7,12).getTime());
 assert.equal(nextDue(last,"month"),new Date(2026,1,28,12).getTime());
 assert.equal(nextDue(last,"off"),Infinity);
 assert(!due(last,"day",last));assert(due(last,"day",nextDue(last,"day")));assert(due(0,"week",last));assert(!due(0,"off",last));
});

test("activation confirms only current, successfully verified settings and differentiates manual from automatic",()=>{
 const r={id:"config",vault:{},frequency:"day",folder:AUTO_BACKUP_FOLDER,last:1,verifiedConfigId:"config"};
 assert.equal(backupActivationState(null).state,"inactive");
 assert.equal(backupActivationState(r,{loading:true}).state,"pending");
 assert.equal(backupActivationState({...r,verifiedConfigId:null}).state,"pending");
 assert.equal(backupActivationState({...r,lastAttemptFailed:true}).state,"pending");
 assert.equal(backupActivationState({...r,folder:"content://old"}).state,"pending");
 assert.equal(backupActivationState(r).label,"Copias automáticas activas");
 assert.match(backupActivationState(r).detail,/KLK abierta, desbloqueada y conectada/);
 assert.equal(backupActivationState({...r,frequency:"manual"}).label,"Respaldo manual activo");
 assert.equal(backupActivationState({...r,frequency:"off"}).state,"inactive");
 assert.equal(backupActivationState(r,{native:false,authorized:false}).state,"pending");
});
