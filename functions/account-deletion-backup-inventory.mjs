// Offline review-only backup inventory. No Drive credentials, APIs, deletion or file contents.
// Only account-tagged recovery backups can be associated by the existing namespace scheme.
// An authenticated owner must explicitly authorize any eventual remote operation.
import {createHash} from "node:crypto";
export function backupNamespace(uid){
 if(typeof uid!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(uid))throw Error("Invalid identity");
 return createHash("sha256").update("klk-recovery-v1:"+uid,"utf8").digest("hex");
}
export function assessBackupInventory({uid,pages}={}){
 const account=backupNamespace(uid);
 if(!Array.isArray(pages)||!pages.length||pages.length>100)throw Error("Incomplete inventory");
 const ids=new Set(),tokens=new Set(),counts={ownRecovery:0,otherRecovery:0,unscopedSettings:0,unrecognized:0};
 let expected=null;
 for(let i=0;i<pages.length;i++){
  const page=pages[i];
  if(!page||page.cursor!==expected||!Array.isArray(page.files)||page.files.length>100||!("nextCursor" in page))throw Error("Incomplete inventory");
  for(const f of page.files){
   if(!f||typeof f.id!=="string"||!f.id||ids.has(f.id)||ids.size>=10000)throw Error("Invalid inventory entry");
   ids.add(f.id);
   const props=f.appProperties;
   if(props?.klkKind==="room-keys-v1"&&props.klkAccount===account)counts.ownRecovery++;
   else if(props?.klkKind==="room-keys-v1"&&typeof props.klkAccount==="string"&&/^[a-f0-9]{64}$/.test(props.klkAccount))counts.otherRecovery++;
   else if(f.name==="klk-settings-backup.json"&&!props?.klkAccount)counts.unscopedSettings++;
   else counts.unrecognized++;
  }
  expected=page.nextCursor;
  if(expected===null){if(i!==pages.length-1)throw Error("Unexpected additional page");}
  else {if(typeof expected!=="string"||!expected||tokens.has(expected))throw Error("Invalid pagination");tokens.add(expected);}
 }
 if(expected!==null)throw Error("Incomplete inventory");
 // A complete snapshot from one Drive does not cover local exports, other devices,
 // independent user copies, or a different Google account. No automatic deletion.
 return {mode:"review-only",counts,remoteDeletionVerified:false,backupsResolved:false};
}
