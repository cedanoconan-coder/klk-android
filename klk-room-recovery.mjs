import {openFullBackup} from "./klk-full-backup-format.mjs";
import {fullBackupItemsToChatArchive,fullBackupItemsToChatArchives} from "./klk-full-backup-chat-items.mjs";
import {recoveredRecordMatches} from "./klk-backup-source-proof.mjs";
import {BUNDLE_FORMAT,BUNDLE_MAX_BYTES,openRecoveryBundle} from "./klk-recovery-bundle.mjs";

export const RECOVERY_LIMITS=Object.freeze({maxFileBytes:24*1024*1024,maxInputBytes:BUNDLE_MAX_BYTES,maxLocalCopies:3,maxLocalBytes:60*1024*1024});
const FORMAT="klk-full-backup-v1", enc=new TextEncoder(), HEX=/^[a-f0-9]{64}$/;
const verifiedRecords=new WeakSet();
const ownerOk=uid=>typeof uid==="string"&&uid.length>0&&uid.length<=256;
const checkScope=guard=>{if(!guard())throw Error("La conversación o la sesión cambiaron.");};

function canonicalEnvelope(raw){
 if(typeof raw!=="string"||raw.length>RECOVERY_LIMITS.maxFileBytes||enc.encode(raw).length>RECOVERY_LIMITS.maxFileBytes)throw Error("Copia superior a 24 MiB.");
 const e=JSON.parse(raw);
 if(e?.format!==FORMAT||e.version!==1||e.kdf!=="PBKDF2-SHA-256"||e.iterations!==600000||e.cipher!=="AES-256-GCM"||typeof e.salt!=="string"||!Array.isArray(e.blocks)||e.blocks.length<1||e.blocks.length>257||
    typeof e.backupId!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(e.backupId))
  throw Error("Selecciona un respaldo cifrado por bloques de KLK. Los archivos antiguos se pueden consultar en Perfil.");
 if(e.manifestIndex!==e.blocks.length-1||!e.blocks.every((b,i)=>b?.index===i&&typeof b.iv==="string"&&/^[A-Za-z0-9+/]{16}$/.test(b.iv)&&typeof b.ciphertext==="string"&&/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b.ciphertext)))throw Error("Bloques cifrados inválidos.");
 // Retain only format fields. Never persist file names, chat names, extra plaintext fields or the password.
 return {format:e.format,version:e.version,kdf:e.kdf,iterations:e.iterations,cipher:e.cipher,salt:e.salt,backupId:e.backupId,
  manifestIndex:e.manifestIndex,blocks:e.blocks.map(b=>({index:b?.index,iv:b?.iv,ciphertext:b?.ciphertext}))};
}

export async function openRoomRecovery({raw,uid,cid,password,guard=()=>true,liveMessage=null}){
 if(!ownerOk(uid)||typeof cid!=="string"||!cid)throw Error("No hay una conversación seleccionada.");
 checkScope(guard);
 if(typeof raw!=="string"||!raw||raw.length>RECOVERY_LIMITS.maxInputBytes||enc.encode(raw).length>RECOVERY_LIMITS.maxInputBytes)throw Error("Copia superior a 30 MiB.");
 const inputFormat=JSON.parse(raw)?.format;
 if(inputFormat===BUNDLE_FORMAT){const bundle=await openRecoveryBundle({raw,uid,password});checkScope(guard);raw=bundle.history;}
 const envelope=canonicalEnvelope(raw);
 const restored=await openFullBackup({envelope,uid,password});checkScope(guard);
 const multi=restored.items.some(item=>item?.kind==="backup-index");
 let selected;
 if(multi){
  selected=fullBackupItemsToChatArchives(restored.items,uid).find(chat=>chat.conversationId===cid);
 }else{
  const archive=fullBackupItemsToChatArchive(restored.items,uid);
  const conversations=restored.items.filter(item=>item?.kind==="conversation");
  if(conversations.length===1&&conversations[0].data.conversationId===cid)selected=archive;
 }
 if(!selected)throw Error("Este respaldo no contiene la conversación actual.");
 const report=restored.items.find(item=>item?.kind==="backup-report"&&item.id==="backup-report:"+cid)?.data;
 if(!report)throw Error("El informe de esta conversación no está disponible.");
 // Only one copy is viewed at once; stable source IDs cannot produce duplicate entries.
 const ids=new Set();
 for(const message of selected.messages){
  if(typeof message.sourceId!=="string"||!message.sourceId||ids.has(message.sourceId))throw Error("La copia contiene mensajes duplicados o sin identificador.");
  ids.add(message.sourceId);
 }
 if(liveMessage){
  const match=selected.messages.find(message=>message.sourceId===liveMessage.id);
  if(!match||!await recoveredRecordMatches({record:match,owner:uid,cid,id:liveMessage.id,data:liveMessage.data,at:liveMessage.at}))throw Error("No se pudo vincular este mensaje con su origen actual. Abre las copias antiguas desde Historial recuperado.");
  checkScope(guard);selected={...selected,messages:[match]};
 }
 const serialized=JSON.stringify(envelope), bytes=enc.encode(serialized);
 if(bytes.length>RECOVERY_LIMITS.maxFileBytes)throw Error("Copia superior a 24 MiB.");
 const id=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 checkScope(guard);
 const record=Object.freeze({owner:uid,id,raw:serialized,bytes:bytes.length});verifiedRecords.add(record);
 return {archive:{conversationId:cid,messages:selected.messages,report:{omitted:report.omittedCount,failed:report.failedCount,attachments:report.attachmentCount,...(multi&&restored.items.find(item=>item.kind==="backup-index").data.backupMode==="incremental"?{backupMode:"incremental"}:{})}},record};
}

export function createRoomRecoveryVault(idb=indexedDB){
 let dbPromise;
 function database(){
  if(!dbPromise)dbPromise=new Promise((res,rej)=>{
   const request=idb.open("klk-room-recovery-v1",1);
   request.onupgradeneeded=()=>{
    const db=request.result;
    const meta=db.createObjectStore("metadata",{keyPath:["owner","id"]});
    meta.createIndex("owner","owner");
    db.createObjectStore("encrypted",{keyPath:["owner","id"]});
   };
   request.onsuccess=()=>res(request.result);request.onerror=()=>rej(Error("No se pudo abrir el almacén privado."));request.onblocked=()=>rej(Error("Cierra otras ventanas de KLK."));
  }).catch(err=>{dbPromise=null;throw err;});
  return dbPromise;
 }
 function assertKey(owner,id){if(!ownerOk(owner)||(id!==undefined&&(!HEX.test(id)||typeof id!=="string")))throw Error("Identificador de respaldo inválido.");}
 async function list(owner){
  assertKey(owner);const db=await database();
  return new Promise((res,rej)=>{
   const tx=db.transaction("metadata","readonly"),req=tx.objectStore("metadata").index("owner").getAll(owner);
   req.onsuccess=()=>res(req.result.sort((a,b)=>b.storedAt-a.storedAt));req.onerror=()=>rej(req.error);
  });
 }
 async function read(owner,id){
  assertKey(owner,id);const db=await database();
  return new Promise((res,rej)=>{
   const req=db.transaction("encrypted","readonly").objectStore("encrypted").get([owner,id]);
   req.onsuccess=()=>req.result?.raw?res(req.result.raw):rej(Error("La copia ya no está en este dispositivo."));
   req.onerror=()=>rej(req.error);
  });
 }
 async function save(owner,record,guard=()=>true){
  assertKey(owner,record?.id);checkScope(guard);
  if(!verifiedRecords.has(record)||record?.owner!==owner||typeof record.raw!=="string"||!Number.isSafeInteger(record.bytes)||record.bytes<=0||record.bytes>RECOVERY_LIMITS.maxFileBytes)throw Error("Copia local inválida.");
  const canonical=JSON.stringify(canonicalEnvelope(record.raw)), bytes=enc.encode(canonical);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
  if(digest!==record.id||canonical!==record.raw||bytes.length!==record.bytes)throw Error("La copia cambió antes de guardarse.");
  checkScope(guard);const db=await database();checkScope(guard);
  return new Promise((res,rej)=>{
   const tx=db.transaction(["metadata","encrypted"],"readwrite"),meta=tx.objectStore("metadata"),payload=tx.objectStore("encrypted");
   const req=meta.index("owner").getAll(owner);let reason=null,result=null;
   req.onsuccess=()=>{
    try{
     checkScope(guard);
     const rows=req.result,existing=rows.find(row=>row.id===record.id);
     if(existing){result={duplicate:true};return;}
     if(rows.length>=RECOVERY_LIMITS.maxLocalCopies||rows.reduce((sum,row)=>sum+row.bytes,0)+record.bytes>RECOVERY_LIMITS.maxLocalBytes)
      throw Error("Límite local alcanzado. Elimina expresamente una copia local o conserva el archivo externo.");
     meta.put({owner,id:record.id,bytes:record.bytes,storedAt:Date.now()});
     payload.put({owner,id:record.id,raw:record.raw});
     result={duplicate:false};
    }catch(error){reason=error;tx.abort();}
   };
   tx.oncomplete=()=>res(result);tx.onabort=tx.onerror=()=>rej(reason||tx.error||Error("No se pudo guardar la copia local."));
  });
 }
 async function remove(owner,id,guard=()=>true){
  assertKey(owner,id);checkScope(guard);const db=await database();checkScope(guard);
  return new Promise((res,rej)=>{
   const tx=db.transaction(["metadata","encrypted"],"readwrite");
   tx.objectStore("metadata").delete([owner,id]);tx.objectStore("encrypted").delete([owner,id]);
   tx.oncomplete=()=>res(true);tx.onabort=tx.onerror=()=>rej(tx.error||Error("No se pudo quitar la copia local."));
  });
 }
 return {list,read,save,remove};
}
