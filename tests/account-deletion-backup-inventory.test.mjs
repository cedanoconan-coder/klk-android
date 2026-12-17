import {test} from "node:test";
import assert from "node:assert/strict";
import {backupNamespace,assessBackupInventory} from "../functions/account-deletion-backup-inventory.mjs";
const uid="synthetic-owner";
const own={id:"1",appProperties:{klkKind:"room-keys-v1",klkAccount:backupNamespace(uid)}};
const foreign={id:"2",appProperties:{klkKind:"room-keys-v1",klkAccount:backupNamespace("synthetic-other")}};
const settings={id:"3",name:"klk-settings-backup.json"};
const unknown={id:"4",name:"other"};
const page=(files,cursor=null,nextCursor=null)=>({files,cursor,nextCursor});
test("identifies account-scoped backups but never claims remote removal",()=>{
 const result=assessBackupInventory({uid,pages:[page([own,foreign],null,"p2"),page([settings,unknown],"p2")]});
 assert.deepEqual(result,{mode:"review-only",counts:{ownRecovery:1,otherRecovery:1,unscopedSettings:1,unrecognized:1},remoteDeletionVerified:false,backupsResolved:false});
 assert.equal(assessBackupInventory({uid,pages:[page([])]}).backupsResolved,false);
});
test("rejects incomplete, duplicated or inconsistent pagination",()=>{
 for(const pages of [[],[page([own],null,"p2")],[page([own],null,"p2"),page([own],"p2")],[page([],"wrong")],[page([],null,"p2"),page([],"p2","p2")],[page([]),page([])],[{files:[],cursor:null}]]){
  assert.throws(()=>assessBackupInventory({uid,pages}));
 }
 assert.throws(()=>backupNamespace("../other"));
});
test("names alone and malformed namespaces never establish account ownership",()=>{
 const result=assessBackupInventory({uid,pages:[page([{id:"5",name:"klk-recovery.json"},{id:"6",appProperties:{klkKind:"room-keys-v1",klkAccount:"bad"}},{id:"7",name:"klk-settings-backup.json",appProperties:{klkAccount:backupNamespace(uid)}}])]});
 assert.equal(result.counts.ownRecovery,0);
 assert.equal(result.counts.unrecognized,3);
});
