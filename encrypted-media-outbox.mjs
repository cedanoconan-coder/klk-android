// Local encrypted attachment outbox. No plaintext, auth tokens or signed URLs.
// Deliberately not wired into the live sender until its retry lifecycle is validated.
const MAX_BYTES=20*1024*1024;
const MAX_TOTAL_BYTES=100*1024*1024;
const MAX_RECORDS=50;
const STORE="pending";
const DB_NAME="klk-encrypted-media-outbox-v1";
function requireValid(value,message){if(!value)throw new TypeError(message);}
function id(value,max=256){return typeof value==="string"&&value.length>0&&value.length<=max&&!/[\/\u0000-\u001f]/.test(value);}
function text(value,max){return typeof value==="string"&&value.length>0&&value.length<=max;}
function exactKeys(value,allowed){
 return value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).every(k=>allowed.includes(k));
}
export function outboxScopeKey(uid,conversationId){
 requireValid(id(uid)&&id(conversationId,512),"Identidad o conversación inválida.");
 return JSON.stringify([uid,conversationId]);
}
export function outboxRecordKey(uid,conversationId,messageId){
 outboxScopeKey(uid,conversationId);
 requireValid(id(messageId,128),"Identificador de mensaje inválido.");
 return JSON.stringify([uid,conversationId,messageId]);
}
export function encryptedOutboxRecord(value){
 requireValid(exactKeys(value,["uid","conversationId","messageId","deviceId","blob","encryptedContent","createdAt","uploadedPath","publishing"]),"Campos no admitidos en la cola cifrada.");
 const {uid,conversationId,messageId,deviceId,blob,encryptedContent,createdAt,uploadedPath=null,publishing=false}=value;
 const key=outboxRecordKey(uid,conversationId,messageId),scope=outboxScopeKey(uid,conversationId);
 requireValid(id(deviceId,128),"Dispositivo inválido.");
 requireValid(blob instanceof Blob&&blob.type==="application/octet-stream"&&blob.size>=17&&blob.size<=MAX_BYTES,"Adjunto cifrado inválido.");
 requireValid(Number.isSafeInteger(createdAt)&&createdAt>0,"Fecha inválida.");
 requireValid(exactKeys(encryptedContent,["protocol","room_id","event_type","content"])&&encryptedContent.protocol==="klk-e2ee-v1"&&encryptedContent.event_type==="m.room.encrypted"&&text(encryptedContent.room_id,512),"Sobre cifrado inválido.");
 const c=encryptedContent.content;
 requireValid(exactKeys(c,["algorithm","ciphertext","sender_key","session_id","device_id"])&&c.algorithm==="m.megolm.v1.aes-sha2"&&text(c.ciphertext,12000)&&text(c.sender_key,512)&&text(c.session_id,512)&&(!("device_id" in c)||text(c.device_id,128)),"Contenido Megolm inválido.");
 requireValid(uploadedPath===null||(text(uploadedPath,512)&&uploadedPath.startsWith("dm/"+conversationId+"/"+uid+"/")&&/^[A-Za-z0-9-]{16,64}\.[a-z0-9]{1,8}$/i.test(uploadedPath.split("/")[3]||"")&&uploadedPath.split("/").length===4),"Ruta no admitida en la cola normal.");
 requireValid(typeof publishing==="boolean"&&(!publishing||uploadedPath!==null),"Estado de publicación inválido.");
 // Explicit construction, never copy arbitrary metadata. This validates the shape,
 // not cryptographic authenticity: only call with the trusted encryption engine output.
 return {key,scope,uid,conversationId,messageId,deviceId,blob,
  encryptedContent:{protocol:encryptedContent.protocol,room_id:encryptedContent.room_id,event_type:encryptedContent.event_type,content:{algorithm:c.algorithm,ciphertext:c.ciphertext,sender_key:c.sender_key,session_id:c.session_id,...("device_id" in c?{device_id:c.device_id}:{})}},
  createdAt,uploadedPath,publishing};
}
function requestResult(request){
 return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||Error("No se pudo acceder a la cola local."));});
}
function transactionDone(tx){
 return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error("No se guardó la cola local."));tx.onerror=()=>reject(tx.error||Error("Error de almacenamiento local."));});
}
export function createEncryptedMediaOutbox(indexedDB=globalThis.indexedDB){
 let opening=null;
 function open(){
  if(!indexedDB)return Promise.reject(Error("El dispositivo no permite guardar envíos cifrados."));
  if(!opening)opening=new Promise((resolve,reject)=>{
   const request=indexedDB.open(DB_NAME,1);
   request.onupgradeneeded=()=>{
    const db=request.result;
    if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:"key"}).createIndex("scope","scope",{unique:false});
   };
   request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();opening=null;};resolve(db);};
   request.onerror=()=>{opening=null;reject(request.error||Error("No se pudo abrir la cola local."));};
  });
  return opening;
 }
 async function transact(mode,work){
  const db=await open(),tx=db.transaction(STORE,mode),done=transactionDone(tx);
  // Prevent an early transaction rejection becoming unhandled while work runs.
  done.catch(()=>{});
  try{const value=await work(tx.objectStore(STORE));await done;return value;}
  catch(error){try{tx.abort();}catch{}await done.catch(()=>{});throw error;}
 }
 return {
  async put(value){
   const record=encryptedOutboxRecord(value);
   return transact("readwrite",async store=>{
    const records=await requestResult(store.getAll());
    const previous=records.find(r=>r.key===record.key);
    // Never replace an already-persisted ciphertext with a new encryption of the same message.
    if(previous)throw Error("El mensaje ya tiene un envío cifrado pendiente.");
    if(records.length>=MAX_RECORDS||records.reduce((n,r)=>n+r.blob.size,0)+record.blob.size>MAX_TOTAL_BYTES)throw Error("La cola local está llena.");
    await requestResult(store.add(record));return record.key;
   });
  },
  async get(uid,conversationId,messageId,deviceId){
   const key=outboxRecordKey(uid,conversationId,messageId);
   requireValid(id(deviceId,128),"Dispositivo inválido.");
   return transact("readonly",async store=>{
    const row=await requestResult(store.get(key));
    return row&&row.uid===uid&&row.conversationId===conversationId&&row.messageId===messageId&&row.deviceId===deviceId?row:null;
   });
  },
  async list(uid,conversationId,deviceId){
   const scope=outboxScopeKey(uid,conversationId);requireValid(id(deviceId,128),"Dispositivo inválido.");
   return transact("readonly",async store=>{
    const rows=await requestResult(store.index("scope").getAll(scope));
    return rows.filter(r=>r.uid===uid&&r.conversationId===conversationId&&r.deviceId===deviceId).sort((a,b)=>a.createdAt-b.createdAt);
   });
  },
  async markUploaded(uid,conversationId,messageId,deviceId,path){
   const key=outboxRecordKey(uid,conversationId,messageId);
   return transact("readwrite",async store=>{
    const r=await requestResult(store.get(key));
    if(!r||r.deviceId!==deviceId)return false;
    if(r.uploadedPath!==null&&r.uploadedPath!==path)throw Error("La ruta cifrada ya fue registrada.");
    const {key:_,scope:__,...value}=r;
    const next=encryptedOutboxRecord({...value,uploadedPath:path});
    requireValid(next.uploadedPath!==null,"Falta la ruta del archivo subido.");
    await requestResult(store.put(next));return true;
   });
  },
  async markPublishing(uid,conversationId,messageId,deviceId){
   const key=outboxRecordKey(uid,conversationId,messageId);
   return transact("readwrite",async store=>{
    const r=await requestResult(store.get(key));
    if(!r||r.deviceId!==deviceId||!r.uploadedPath||r.publishing)return false;
    const {key:_,scope:__,...value}=r;
    const next=encryptedOutboxRecord({...value,publishing:true});
    await requestResult(store.put(next));return true;
   });
  },
  async remove(uid,conversationId,messageId,deviceId){
   const key=outboxRecordKey(uid,conversationId,messageId);
   return transact("readwrite",async store=>{
    const r=await requestResult(store.get(key));
    if(!r||r.deviceId!==deviceId)return false;
    await requestResult(store.delete(key));return true;
   });
  }
 };
}
