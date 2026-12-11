import {createEncryptedMediaOutbox,encryptedOutboxRecord,outboxRecordKey} from "./encrypted-media-outbox.mjs";
import {recoverEncryptedMedia} from "./encrypted-media-recovery.mjs";
export function createMediaRecoveryController({store=createEncryptedMediaOutbox(),locks=globalThis.navigator?.locks,session,readMessage,upload,publish,onConfirmed=()=>{}}){
 if(typeof session!=="function")throw TypeError("Falta la sesión de recuperación.");
 const supported=()=>typeof locks?.request==="function";
 const scoped=(r,s)=>!!s&&!!r.uid&&!!r.conversationId&&!!r.deviceId&&s.unlocked===true&&s.visible===true&&s.uid===r.uid&&s.conversationId===r.conversationId&&s.deviceId===r.deviceId;
 const valid=(r,s)=>scoped(r,s)&&s.online===true;
 const identical=(a,b)=>!!a&&!!b&&a.uid===b.uid&&a.conversationId===b.conversationId&&a.deviceId===b.deviceId&&a.epoch===b.epoch;
 const exclusive=(key,fn)=>{if(!supported())throw Error("Este dispositivo no admite recuperación exclusiva.");return locks.request("klk-media-outbox:"+key,{mode:"exclusive"},fn);};
 async function recover(r){
  const initial=session();
  if(!supported()||!valid(r,initial))return {status:"unavailable"};
  const isCurrent=x=>{const s=session();return identical(initial,s)&&valid(x,s);};
  const ensure=x=>{if(!isCurrent(x))throw Error("La sesión o el chat cambió.");};
  const result=await recoverEncryptedMedia(r,{
   isCurrent,exclusive,
   load:(...ids)=>store.get(...ids),remove:(...ids)=>store.remove(...ids),
   markUploaded:(...ids)=>store.markUploaded(...ids),markPublishing:(...ids)=>store.markPublishing(...ids),
   readMessage:async x=>{ensure(x);return readMessage(x,()=>ensure(x));},
   upload:async x=>{ensure(x);return upload(x,()=>ensure(x));},
   publish:async x=>{ensure(x);return publish(x,()=>ensure(x));}
  });
  if(result.status==="confirmed"&&isCurrent(r)){
   try{await onConfirmed(r);}catch(error){console.warn("KLK: no se pudo actualizar la vista de un envío confirmado.",error);}
  }
  return result;
 }
 return {
  supported,
  async enqueue(input){
   const r=encryptedOutboxRecord(input),initial=session();
   if(!supported()||!scoped(r,initial))throw Error("No se puede guardar un envío en esta sesión.");
   await exclusive(r.key,async()=>{
    const now=session();
    if(!identical(initial,now)||!scoped(r,now))throw Error("La sesión o el chat cambió.");
    await store.put(input);
   });
   return r.key;
  },
  async listCurrent(){
   const initial=session();
   if(!supported()||!initial||!scoped(initial,initial))return [];
   const rows=await store.list(initial.uid,initial.conversationId,initial.deviceId);
   const now=session();if(!identical(initial,now)||!scoped(initial,now))return [];
   return rows.map(r=>({uid:r.uid,conversationId:r.conversationId,messageId:r.messageId,deviceId:r.deviceId,createdAt:r.createdAt,publishing:r.publishing===true}));
  },
  async retryCurrent(){
   const initial=session();
   if(!supported()||!initial||!valid(initial,initial))return [];
   const rows=await store.list(initial.uid,initial.conversationId,initial.deviceId);
   const results=[];
   for(const r of rows){
    const now=session();if(!identical(initial,now)||!valid(r,now))break;
    try{results.push({messageId:r.messageId,...await recover(r)});}
    catch(error){results.push({messageId:r.messageId,status:"pending",error:error.message||"Envío pendiente."});break;}
   }
   return results;
  },
  async retryOne(uid,conversationId,messageId,deviceId){
   const initial=session();const scope={uid,conversationId,deviceId};
   if(!supported()||!valid(scope,initial))return {status:"unavailable"};
   const r=await store.get(uid,conversationId,messageId,deviceId);
   if(!identical(initial,session()))return {status:"unavailable"};
   return r?recover(r):{status:"not-pending"};
  },
  async discard(uid,conversationId,messageId,deviceId){
   const initial=session(),scope={uid,conversationId,deviceId};
   if(!supported()||!scoped(scope,initial))return false;
   return exclusive(outboxRecordKey(uid,conversationId,messageId),async()=>{
    const now=session();if(!identical(initial,now)||!scoped(scope,now))return false;
    // Remove only the local pending record; never delete a remote message.
    return store.remove(uid,conversationId,messageId,deviceId);
   });
  }
 };
}
