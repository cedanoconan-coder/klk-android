import {encryptedOutboxRecord} from "./encrypted-media-outbox.mjs";
import {createMediaRecoveryController} from "./encrypted-media-recovery-controller.mjs";
// Adapter for the existing KLK private-chat E2EE protocol. Pass live session
// snapshots including an epoch that changes on auth, room and lock transitions.
export function createKlkMediaRecovery({store,locks,session,auth,db,serverTimestamp,supabaseClient,mediaUrl,publishableKey,fetchImpl=globalThis.fetch,onConfirmed,onPublished=()=>{},onUploaded=()=>{}}){
 const ref=r=>db.collection("conversations").doc(r.conversationId).collection("messages").doc(r.messageId);
 const assertOwner=r=>{if(auth.currentUser?.uid!==r.uid)throw Error("La cuenta cambió.");};
 const readMessage=async(r,check)=>{
  check();assertOwner(r);
  const snap=await ref(r).get({source:"server"});
  check();assertOwner(r);
  return snap.exists?snap.data():null;
 };
 const upload=async(r,check)=>{
  check();assertOwner(r);
  const user=auth.currentUser;
  const token=await user.getIdToken();
  check();assertOwner(r);
  const response=await fetchImpl(mediaUrl,{method:"POST",headers:{"Content-Type":"application/json",apikey:publishableKey,Authorization:"Bearer "+token},body:JSON.stringify({action:"create-upload",type:"file",size:r.blob.size,mimeType:"application/octet-stream",conversationId:r.conversationId,encrypted:true})});
  check();assertOwner(r);
  const signed=await response.json();
  check();assertOwner(r);
  if(!response.ok||typeof signed.token!=="string"||!signed.token||typeof signed.path!=="string")throw Error("No se pudo preparar la carga cifrada.");
  const {key,scope,...record}=r;
  // Reject wrong owner, unexpected prefix or one-time path before sending any bytes.
  encryptedOutboxRecord({...record,uploadedPath:signed.path});
  const {error}=await supabaseClient().storage.from("Chat-media").uploadToSignedUrl(signed.path,signed.token,r.blob,{contentType:"application/octet-stream"});
  check();assertOwner(r);
  if(error)throw Error("No se pudo subir el archivo cifrado.");
  try{await onUploaded(r);}catch(error){console.warn("KLK: no se pudo registrar el uso de datos.",error);}
  return signed.path;
 };
 const publish=async(r,check)=>{
  check();assertOwner(r);
  const messageRef=ref(r);
  const created=await db.runTransaction(async tx=>{
   check();assertOwner(r);
   const existing=await tx.get(messageRef);
   check();assertOwner(r);
   if(existing.exists)return false; // Recovery validates the existing envelope; never overwrite.
   tx.set(messageRef,{type:"encrypted",uid:r.uid,encryptionVersion:1,encryptedContent:r.encryptedContent,deviceId:r.deviceId,attachmentStoragePath:r.uploadedPath,createdAt:serverTimestamp()});
   return true;
  });
  check();assertOwner(r);
  if(created){try{await onPublished(r);}catch(error){console.warn("KLK: notificación del envío recuperado no disponible.",error);}}
 };
 return createMediaRecoveryController({store,locks,session,readMessage,upload,publish,onConfirmed});
}
