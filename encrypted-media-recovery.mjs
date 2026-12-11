import {encryptedOutboxRecord} from "./encrypted-media-outbox.mjs";
// Recovery must run under an exclusive lock shared across tabs, with a fresh
// account/device/session check at each awaited boundary. No background sender.
export async function recoverEncryptedMedia(record,ops){
 const {key,scope,...input}=record;
 let r=encryptedOutboxRecord(input);
 const check=()=>{if(!ops.isCurrent(r))throw Error("La sesión o el chat cambió.");};
 const ids=()=>[r.uid,r.conversationId,r.messageId,r.deviceId];
 const matches=doc=>doc.uid===r.uid&&doc.deviceId===r.deviceId&&doc.type==="encrypted"&&doc.encryptionVersion===1&&doc.attachmentStoragePath===r.uploadedPath&&doc.encryptedContent?.room_id===r.encryptedContent.room_id&&doc.encryptedContent?.content?.ciphertext===r.encryptedContent.content.ciphertext&&doc.encryptedContent?.content?.sender_key===r.encryptedContent.content.sender_key&&doc.encryptedContent?.content?.session_id===r.encryptedContent.content.session_id;
 check();
 return ops.exclusive(r.key,async()=>{
  check();
  // Reload inside the lock rather than replay a stale snapshot.
  const latest=await ops.load(...ids());check();
  if(!latest)return {status:"not-pending"};
  const {key:__,scope:___,...current}=latest;r=encryptedOutboxRecord(current);check();
  const existing=await ops.readMessage(r);check();
  if(existing){
   if(!matches(existing))throw Error("No coincide el mensaje publicado.");
   if(!await ops.remove(...ids()))throw Error("No se pudo confirmar la cola local.");
   return {status:"confirmed"};
  }
  // Once publication has begun, a missing document can mean it was deleted
  // after successful delivery. Never silently recreate it after a crash.
  if(r.publishing)return {status:"needs-review"};
  if(!r.uploadedPath){
   const path=await ops.upload(r);check();
   const next=encryptedOutboxRecord({...current,uploadedPath:path});
   if(!await ops.markUploaded(...ids(),next.uploadedPath))throw Error("No se pudo guardar la ruta cifrada.");
   r=next;check();
  }
  if(!await ops.markPublishing(...ids()))throw Error("No se pudo reservar la publicación.");
  r={...r,publishing:true};check();
  await ops.publish(r);check();
  const confirmed=await ops.readMessage(r);check();
  if(!confirmed||!matches(confirmed))return {status:"needs-review"};
  if(!await ops.remove(...ids()))throw Error("No se pudo confirmar la cola local.");
  return {status:"confirmed"};
 });
}
