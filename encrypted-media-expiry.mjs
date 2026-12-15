const DURATIONS=new Set([0,24,168,2160]);
export function mediaDisappearingDuration(snapshot){
 if(!snapshot.exists)return 0;
 const hours=snapshot.data()?.durationHours;
 if(!DURATIONS.has(hours))throw Error("La configuración de mensajes temporales no es válida.");
 return hours;
}
export function mediaExpiryFields(hours,timestampFromMillis,now=Date.now()){
 if(!DURATIONS.has(hours)||!Number.isSafeInteger(now)||now<=0)throw Error("No se pudo calcular el vencimiento.");
 return hours?{expiresAt:timestampFromMillis(now+hours*3600000)}:{};
}
// Read the authoritative chat setting in the same transaction as publication.
// Never silently relax a privacy setting selected before the upload.
export async function publishEncryptedMedia({db,messageRef,settingsRef,fields,check,serverTimestamp,timestampFromMillis,initialHours=0}){
 if(!DURATIONS.has(initialHours))throw Error("La privacidad inicial no es válida.");
 return db.runTransaction(async tx=>{
  check();
  const [existing,settings]=await Promise.all([tx.get(messageRef),tx.get(settingsRef)]);
  check();
  if(existing.exists)return false;
  check();
  const hours=mediaDisappearingDuration(settings);
  if(initialHours>0&&(hours===0||hours>initialHours))throw Error("La duración de los mensajes cambió. Revisa la privacidad antes de reenviar.");
  tx.set(messageRef,{...fields,createdAt:serverTimestamp(),...mediaExpiryFields(hours,timestampFromMillis)});
  return true;
 });
}
