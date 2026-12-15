// Experimental, offline preflight for a rotated group key distribution.
// Not imported by production or connected to the relay.
const requireValue=(ok,msg)=>{if(!ok)throw Error(msg);};
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const key=x=>typeof x==="string"&&/^[A-Za-z0-9+/]{43}$/.test(x);
const uid=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
const device=x=>typeof x==="string"&&/^[A-Za-z0-9._=:-]{1,128}$/.test(x);
const matrixId=x=>"@klk_"+Array.from(new TextEncoder().encode(x),b=>b.toString(16).padStart(2,"0")).join("")+":klk.local";
const index=(u,d)=>JSON.stringify([u,d]);
export function preflightGroupKeyShares({approvedDevices,memberUids,senderUid,senderDeviceId,requests}){
 requireValue(Array.isArray(memberUids)&&memberUids.length>=2&&memberUids.length<=5&&memberUids.every(uid)&&new Set(memberUids).size===memberUids.length&&memberUids.includes(senderUid)&&device(senderDeviceId),"Membresía inválida.");
 requireValue(Array.isArray(approvedDevices)&&approvedDevices.length>0&&approvedDevices.length<=100,"Dispositivos aprobados inválidos.");
 const approved=new Map(),seenKeys=new Set(),identities=new Map(memberUids.map(u=>[matrixId(u),u]));
 for(const d of approvedDevices){
  requireValue(obj(d)&&memberUids.includes(d.uid)&&device(d.deviceId)&&key(d.curve25519)&&key(d.ed25519),"Identidad de dispositivo inválida.");
  const k=index(d.uid,d.deviceId);
  requireValue(!approved.has(k)&&!seenKeys.has(d.curve25519),"Identidad duplicada.");
  approved.set(k,d.curve25519);seenKeys.add(d.curve25519);
 }
 const sender=index(senderUid,senderDeviceId);
 requireValue(memberUids.every(u=>approvedDevices.some(d=>d.uid===u))&&approved.has(sender),"Faltan dispositivos aprobados.");
 requireValue(Array.isArray(requests)&&requests.length<=100,"Lote inválido.");
 const recipients=new Set(),out=[];
 for(const request of requests){
  requireValue(obj(request)&&request.eventType==="m.room.encrypted"&&device(request.transactionId)&&obj(request.messages),"Solicitud de clave inválida.");
  for(const [matrix,devices] of Object.entries(request.messages)){
   const recipientUid=identities.get(matrix);
   requireValue(recipientUid&&obj(devices),"Destinatario no aprobado.");
   for(const [recipientDeviceId,encryptedContent] of Object.entries(devices)){
    const k=index(recipientUid,recipientDeviceId),expected=approved.get(k);
    requireValue(expected&&!recipients.has(k)&&k!==sender,"Dispositivo no aprobado o duplicado.");
    requireValue(obj(encryptedContent)&&encryptedContent.algorithm==="m.olm.v1.curve25519-aes-sha2"&&encryptedContent.sender_key===approved.get(sender)&&obj(encryptedContent.ciphertext),"Sobre Olm inválido.");
    const targets=Object.keys(encryptedContent.ciphertext);
    requireValue(targets.length===1&&targets[0]===expected,"Clave no cifrada para la identidad aprobada.");
    const entry=encryptedContent.ciphertext[expected];
    requireValue(obj(entry)&&[0,1].includes(entry.type)&&typeof entry.body==="string"&&entry.body.length>0&&entry.body.length<=65536,"Contenido Olm inválido.");
    recipients.add(k);
    out.push({recipientUid,recipientDeviceId,transactionId:request.transactionId,encryptedContent:{algorithm:encryptedContent.algorithm,sender_key:encryptedContent.sender_key,ciphertext:{[expected]:{type:entry.type,body:entry.body}}}});
   }
  }
 }
 requireValue(recipients.size===approved.size-1,"Distribución incompleta.");
 return out;
}
