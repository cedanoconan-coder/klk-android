// Isolated pilot adapter. Not imported by the production UI.
// Uses the existing Matrix Rust engine; does not implement cryptography itself.
const EVENT="com.klk.group.text.v1";
const fail=(condition,message)=>{if(!condition)throw new Error(message);};
const keys=(object,required,optional=[])=>object&&typeof object==="object"&&!Array.isArray(object)&&required.every(k=>Object.hasOwn(object,k))&&Object.keys(object).every(k=>required.includes(k)||optional.includes(k));
const bounded=(s,n)=>typeof s==="string"&&s.length>0&&s.length<=n;
const code=s=>typeof s==="string"?s.replace(/\s/g,"").toUpperCase():"";
const memberKey=members=>JSON.stringify([...members].sort());
async function roomId(id){
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("klk-e2ee-room-v1|group|"+id));
 return "!klk_"+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")+":klk.local";
}
function validateEnvelope(e,device,room){
 fail(keys(e,["protocol","room_id","event_type","content"])&&e.protocol==="klk-e2ee-v1"&&e.event_type==="m.room.encrypted"&&e.room_id===room,"Sobre de grupo inválido.");
 const c=e.content;
 fail(keys(c,["algorithm","ciphertext","sender_key","session_id"],["device_id"])&&c.algorithm==="m.megolm.v1.aes-sha2"&&bounded(c.ciphertext,32768)&&bounded(c.sender_key,128)&&bounded(c.session_id,128)&&(!Object.hasOwn(c,"device_id")||c.device_id===device),"Contenido cifrado inválido.");
}
export function createGroupE2EEPilot({currentSession,loadGroupFromServer,getEngine}){
 // currentSession must return a fresh identity object for each login, including
 // re-login of the same UID. Caller supplies authoritative server-only loader.
 const begin=()=>{
  const session=currentSession();
  fail(session&&bounded(session.uid,128),"Inicia sesión.");
  return session;
 };
 const check=session=>fail(currentSession()===session,"La sesión cambió.");
 async function group(id,session){
  fail(typeof id==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(id),"Grupo inválido.");
  check(session);
  const data=await loadGroupFromServer(id);
  check(session);
  fail(data?.encryptionVersion===1&&Array.isArray(data.members)&&data.members.length>=2&&data.members.length<=5&&new Set(data.members).size===data.members.length&&data.members.every(x=>bounded(x,128))&&data.members.includes(session.uid),"Grupo piloto o membresía inválida.");
  return [...data.members].sort();
 }
 async function prepareText({groupId,text,expectedCode}){
  const session=begin();
  fail(typeof text==="string"&&text.trim().length>0&&text.length<=2000,"Mensaje inválido.");
  fail(/^[A-F0-9]{32}$/.test(code(expectedCode)),"Compara primero el código de seguridad de los dispositivos.");
  const scope={scopeType:"group",scopeId:groupId};
  const members=await group(groupId,session);
  const engine=await getEngine(session);check(session);
  fail(bounded(engine.deviceId,128),"Dispositivo no disponible.");
  // Comparison is necessary for this pilot, not proof of an atomic trust
  // snapshot. Engine-level trust/race review remains required before activation.
  const verified=await engine.getConversationVerificationCode({scope,memberUids:members});check(session);
  fail(code(verified)===code(expectedCode),"El conjunto de dispositivos cambió.");
  const envelope=await engine.encryptRoomContent({scope,memberUids:members,eventType:EVENT,content:{text},rotate:true,expectedGroupCode:code(expectedCode)});check(session);
  const room=await roomId(groupId);check(session);
  validateEnvelope(envelope,engine.deviceId,room);
  const after=await engine.getConversationVerificationCode({scope,memberUids:members});check(session);
  fail(code(after)===code(expectedCode),"Cambió el conjunto de dispositivos durante el cifrado.");
  fail(memberKey(await group(groupId,session))===memberKey(members),"Cambió la membresía.");
  check(session);
  // Deliberately no Firestore write. Caller must use serverTimestamp and recheck
  // session when writing; never fall back to legacy text on an error.
  return {uid:session.uid,type:"encrypted",encryptionVersion:1,deviceId:engine.deviceId,encryptedContent:envelope};
 }
 async function decryptText({groupId,message,eventId,originServerTs}){
  const session=begin();
  const members=await group(groupId,session);
  fail(keys(message,["uid","type","encryptionVersion","deviceId","encryptedContent"],["createdAt"])&&message.type==="encrypted"&&message.encryptionVersion===1&&members.includes(message.uid)&&bounded(message.deviceId,128),"Mensaje de grupo inválido.");
  fail(typeof eventId==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(eventId)&&Number.isSafeInteger(originServerTs)&&originServerTs>=0,"Identidad del evento inválida.");
  const room=await roomId(groupId);check(session);
  validateEnvelope(message.encryptedContent,message.deviceId,room);
  const engine=await getEngine(session);check(session);
  const scope={scopeType:"group",scopeId:groupId};
  const result=await engine.decryptRoomContent({scope,senderUid:message.uid,encryptedContent:message.encryptedContent.content,eventId,originServerTs});check(session);
  fail(result?.eventType===EVENT&&result.senderDevice===message.deviceId&&keys(result.payload,["text"])&&typeof result.payload.text==="string"&&result.payload.text.trim().length>0&&result.payload.text.length<=2000,"Contenido o remitente descifrado inválido.");
  return result.payload.text;
 }
 return Object.freeze({prepareText,decryptText});
}
