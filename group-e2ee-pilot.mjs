// Admin-provisioned version 2 groups only. No production configuration or
// plaintext fallback. Dependencies allow local tests without any live account.
const MAX_CIPHERTEXT = 20 * 1024 * 1024;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const DEVICE = /^[A-Za-z0-9._=:-]{1,128}$/;
const codeOf = code => typeof code === "string" ? code.replace(/ /g,"").toUpperCase() : "";
const must = (condition,message) => { if(!condition) throw Error(message); };
const expectedRoom = async id => {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("klk-e2ee-room-v1|group|"+id)));
  return "!klk_"+Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("")+":klk.local";
};

export function createGroupE2EEPilot({groupId,uid,members,version,active,getEngine,groupRef,serverTimestamp,requestMedia,uploadCiphertext,readCiphertext}) {
  must(version===2 && ID.test(groupId) && ID.test(uid) && Array.isArray(members) &&
    members.length>=2 && members.length<=5 && members.every(x=>ID.test(x)) &&
    new Set(members).size===members.length && members.includes(uid),"Grupo piloto no compatible.");
  const memberUids=[...members].sort(),scope={scopeType:"group",scopeId:groupId};
  const consent=groupRef.collection("pilotConsents").doc(uid),marker=groupRef.collection("pilotAccess").doc("ready");
  let approved=null,approvedEngine=null,busy=false;
  const guard=()=>must(active(),"La sesión o el grupo cambió.");
  async function liveGroup(){
    guard();const snapshot=await groupRef.get({source:"server"});guard();
    const g=snapshot.exists&&snapshot.data();
    must(g&&g.encryptionVersion===2&&g.closed!==true&&Array.isArray(g.members)&&JSON.stringify([...g.members].sort())===JSON.stringify(memberUids),"El grupo piloto cambió.");return g;
  }
  async function engine(){
    await liveGroup();const value=await getEngine();guard();
    must(value?.groupVerificationVersion===1&&DEVICE.test(value.deviceId),"Actualiza KLK: falta el motor de verificación de grupos.");return value;
  }
  async function ready(){
    guard();must(approved&&approvedEngine,"Verifica primero el código del grupo.");
    const value=await engine();must(value===approvedEngine,"Cambió el dispositivo. Verifica de nuevo.");
    const own=await consent.get({source:"server"});guard();
    must(own.exists&&own.data()?.deviceId===value.deviceId&&own.data()?.deviceSetCode===approved,"No hay consentimiento vigente.");
    const gate=await marker.get({source:"server"});guard();must(gate.exists,"Faltan verificaciones de los participantes.");
    const current=codeOf(await value.getConversationVerificationCode({scope,memberUids}));guard();
    must(current===approved,"Cambió la lista de dispositivos. Verifica el nuevo código.");
    return value;
  }
  async function exclusive(run){guard();must(!busy,"Espera el envío anterior.");busy=true;try{return await run();}finally{busy=false;}}
  async function verify(typed){
    return exclusive(async()=>{
      approved=null;approvedEngine=null;const value=await engine();
      const entered=codeOf(typed);must(/^[A-F0-9]{32}$/.test(entered),"Introduce el código comparado con los participantes.");
      // No autosubstitution of displayed code; user must enter the independent comparison.
      const result=await value.verifyConversationDevices({scope,memberUids,expectedCode:entered});guard();
      must(result.verifiedCount===memberUids.length&&codeOf(result.code)===entered,"El piloto admite exactamente un dispositivo activo por cuenta.");
      await consent.set({deviceId:value.deviceId,deviceSetCode:entered,consentedAt:serverTimestamp()});guard();
      approved=entered;approvedEngine=value;
    });
  }
  async function header(envelope){
    must(envelope?.protocol==="klk-e2ee-v1"&&envelope.event_type==="m.room.encrypted"&&envelope.room_id===await expectedRoom(groupId)&&envelope.content?.algorithm==="m.megolm.v1.aes-sha2","Sobre cifrado no válido para este grupo.");
    guard();return envelope;
  }
  function messageFields(value,envelope){
    return {uid,type:"encrypted",encryptionVersion:1,deviceId:value.deviceId,encryptedContent:envelope,createdAt:serverTimestamp()};
  }
  async function sendText(text){
    return exclusive(async()=>{
      const trimmed=typeof text==="string"?text.trim():"";must(trimmed.length>0&&trimmed.length<=2000,"Mensaje no válido.");
      const value=await ready(),message=groupRef.collection("messages").doc();
      const encrypted=await value.encryptRoomContent({scope,memberUids,approvedDeviceCode:approved,eventType:"com.klk.message",content:{text:trimmed}});guard();
      await header(encrypted);await ready();guard();await message.set(messageFields(value,encrypted));return message.id;
    });
  }
  async function sendFile(file){
    return exclusive(async()=>{
      must(file&&Number.isSafeInteger(file.size)&&file.size>0&&file.size<=MAX_CIPHERTEXT-16,"Archivo demasiado grande para el piloto.");
      const value=await ready(),message=groupRef.collection("messages").doc();must(ID.test(message.id),"Identificador inválido.");
      const metadata={name:String(file.name||"archivo").replace(/[\\/\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,"_").slice(0,200),mimeType:String(file.type||"application/octet-stream").slice(0,128)};
      const encrypted=await value.encryptAttachment({scope,memberUids,file,metadata,approvedDeviceCode:approved});guard();await header(encrypted.encryptedContent);
      must(encrypted.blob?.type==="application/octet-stream"&&encrypted.blob.size===file.size+16,"El motor no confirmó los bytes cifrados.");
      const path="group-e2ee/"+groupId+"/"+uid+"/"+message.id+".bin";
      const ticket=await requestMedia({action:"create-encrypted-group-upload",messageId:message.id,deviceId:value.deviceId,size:encrypted.blob.size});guard();
      must(ticket?.path===path&&typeof ticket.token==="string"&&ticket.token,"Autorización de carga incorrecta.");
      await uploadCiphertext(path,ticket.token,encrypted.blob);guard();
      await ready();guard();await message.set({...messageFields(value,encrypted.encryptedContent),attachmentStoragePath:path});return message.id;
    });
  }
  async function source(message,id){
    must(ID.test(id)&&message?.type==="encrypted"&&message.encryptionVersion===1&&memberUids.includes(message.uid)&&DEVICE.test(message.deviceId),"Mensaje no compatible.");
    const envelope=await header(message.encryptedContent);
    const value=await ready();await value.processToDeviceInbox({scope});guard();
    return {value,args:{scope,senderUid:message.uid,encryptedContent:envelope.content,eventId:id,originServerTs:message.createdAt?.toMillis?.()||0}};
  }
  async function openText(message,id){
    must(!message.attachmentStoragePath,"No es un mensaje de texto.");
    const {value,args}=await source(message,id),result=await value.decryptRoomContent(args);guard();
    must(result.senderDevice===message.deviceId&&result.eventType==="com.klk.message"&&typeof result.payload?.text==="string"&&result.payload.text.length<=2000,"Mensaje cifrado no válido.");
    return result.payload.text;
  }
  async function openFile(message,id){
    must(message&&message.attachmentStoragePath==="group-e2ee/"+groupId+"/"+message.uid+"/"+id+".bin","Ruta de archivo incorrecta.");
    const {value,args}=await source(message,id);
    const ticket=await requestMedia({action:"create-encrypted-group-download-url",messageId:id});guard();
    must(typeof ticket?.signedUrl==="string","Archivo no disponible.");
    const ciphertext=await readCiphertext(ticket.signedUrl);guard();
    const result=await value.decryptAttachment({...args,ciphertext});guard();
    must(result.senderDevice===message.deviceId&&result.blob?.size===result.metadata?.size,"El emisor o archivo no coincide.");
    return result;
  }
  return Object.freeze({
    async getCode(){const e=await engine();await consent.get({source:"server"});guard();const code=await e.getConversationVerificationCode({scope,memberUids});guard();return code;},
    verify,sendText,sendFile,openText,openFile,
    async revoke(){approved=null;approvedEngine=null;guard();await consent.delete();guard();}
  });
}
