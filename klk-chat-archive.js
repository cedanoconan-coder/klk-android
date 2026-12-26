
(()=>{
 const $=id=>document.getElementById(id),section=$("klkArchiveSection");if(!section)return;
 const select=$("klkArchiveChat"),file=$("klkArchiveFile"),view=$("klkArchiveView"),close=$("klkArchiveClose"),secret=$("klkRecoverySecret"),repeat=$("klkRecoveryConfirm");
 const cap=window.Capacitor,native=()=>cap.registerPlugin?cap.registerPlugin("KlkScreenProtection"):cap.Plugins?.KlkScreenProtection;
 const buttons=["klkArchiveLoad","klkArchiveSave","klkArchiveOpen"].map($);
 const status=s=>{$("klkArchiveStatus").textContent=s;};
 const owner=()=>window.auth?.currentUser?.uid||"",unlocked=()=>getComputedStyle($("biometricLock")).display==="none";
 let epoch=0,sessionEpoch=0,busy=false,opening=false,opened=null,contacts=new Map();
 function clear(){opened=null;view.replaceChildren();view.hidden=true;close.hidden=true;}
 function guard(uid,e){if(!uid||owner()!==uid||epoch!==e||!unlocked())throw Error("Sesión cambiada o KLK bloqueado.");}
 function guardScheduled(uid,e){if(!uid||owner()!==uid||sessionEpoch!==e||!unlocked())throw Error("Sesión cambiada o KLK bloqueado.");}
 function reset(){sessionEpoch++;epoch++;clear();contacts.clear();select.replaceChildren(new Option("Selecciona un chat",""));file.value="";secret.value=repeat.value="";status("");}
 window.auth?.onAuthStateChanged(reset);
 new MutationObserver(()=>{if(!unlocked()){sessionEpoch++;epoch++;clear();secret.value=repeat.value="";}}).observe($("biometricLock"),{attributes:true,attributeFilter:["style","class"]});
 section.addEventListener("toggle",()=>{if(!section.open){epoch++;clear();}});
 for(const id of ["klkBackupAdvanced","klkBackupRestorePanel","klkRecoverySettings"])$(id)?.addEventListener("toggle",()=>{if(!$(id).open){epoch++;clear();}});
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&(opened||opening)){epoch++;clear();file.value="";secret.value=repeat.value="";status("Archivo privado cerrado por seguridad.");}});
 close.onclick=()=>{epoch++;clear();status("Archivo cerrado.");};
 const mod=()=>import("./klk-chat-archive.mjs");
 function pass(create){const p=secret.value;if(p.length<16||p.length>256)throw Error("Frase de 16 a 256 caracteres.");if(create&&p!==repeat.value)throw Error("Confirma la frase de recuperación.");return p;}
 function run(task,keep=false){return async()=>{if(busy)return;busy=true;buttons.forEach(b=>b.disabled=true);const uid=owner(),e=epoch;
  try{guard(uid,e);await task(uid,e);}catch(err){if(uid===owner()&&epoch===e)status(err.message||"No se pudo completar.");}
  finally{if(!keep)secret.value=repeat.value="";busy=false;buttons.forEach(b=>b.disabled=false);}};}
 function safeName(n){return String(n||"archivo").replace(/[\/\\\x00-\x1f\x7f]/g,"_").slice(0,180)||"archivo";}
 function browserSave(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function saveEnvelope(raw){const name="klk-chat-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";if(cap?.isNativePlatform?.())return (await native().saveRecoveryBackup({name,content:raw})).saved===true;browserSave(new Blob([raw],{type:"application/json"}),name);return true;}
 $("klkArchiveLoad").onclick=run(async(uid,e)=>{
  status("Buscando chats…");const snap=await db.collection("conversations").where("members","array-contains",uid).limit(250).get({source:"server"});guard(uid,e);
  contacts.clear();select.replaceChildren(new Option("Selecciona un chat",""));
  for(const doc of snap.docs){const members=doc.data().members;if(!Array.isArray(members)||members.length!==2||!members.includes(uid))continue;
   const p=peopleCache.get(members.find(x=>x!==uid)),name=p?.displayName||p?.name||"Contacto KLK";contacts.set(doc.id,name);select.add(new Option(name,doc.id));}
  status(contacts.size?"Selecciona una conversación.":"No hay chats individuales.");
 },true);
 async function buildArchive(uid,e,{cid,name,password,withMedia,date,strict=false,check=()=>{},checkpoint=null}){
  const assertCurrent=strict?guardScheduled:guard;
  const [m,{sourceBinding,proofForBinding},{backupTimestampMs,alreadyBackedUp,checkpointForScan}]=await Promise.all([mod(),import("./klk-backup-source-proof.mjs"),import("./klk-backup-incremental.mjs")]);assertCurrent(uid,e);check();
  let query=db.collection("conversations").doc(cid).collection("messages");if(date)query=query.where("createdAt",">=",firebase.firestore.Timestamp.fromDate(new Date(date+"T00:00:00")));
  if(checkpoint)query=query.where("createdAt",">=",firebase.firestore.Timestamp.fromMillis(checkpoint.ms));
  const docs=[];
  let verifiedScan=true;
  const ordered=query.orderBy("createdAt","desc");
  if(strict){
   const pageSize=500;
   const maxDocuments=10000;
   let cursor=null;
   while(true){
    const page=await (cursor?ordered.startAfter(cursor):ordered).limit(pageSize).get({source:"server"});
    assertCurrent(uid,e);check();
    verifiedScan=verifiedScan&&!page.metadata?.fromCache&&!page.metadata?.hasPendingWrites;
    if(docs.length+page.size>maxDocuments)throw Error("El chat supera el límite de 10.000 documentos del respaldo. No se guardó una copia parcial.");
    docs.push(...page.docs);
    if(page.size<pageSize)break;
    cursor=page.docs[page.docs.length-1];
   }
  }else{
   const snap=await ordered.limit(501).get({source:"server"});assertCurrent(uid,e);check();
   if(snap.size>500)throw Error("Más de 500 mensajes. Elige una fecha de inicio más reciente.");
   docs.push(...snap.docs);
   verifiedScan=!snap.metadata?.fromCache&&!snap.metadata?.hasPendingWrites;
  }
  let engine=null;
  // Empty chats (or only excluded messages) need no decryption engine.
  const candidate=d=>m.eligible(d,uid,cid)&&backupTimestampMs(d)!==null&&(withMedia||!d.attachmentStoragePath);
  if(docs.some(doc=>candidate(doc.data())&&!alreadyBackedUp(checkpoint,doc.id,backupTimestampMs(doc.data())))){
   try{({engine}=await klkPrepareDmE2EE(cid,{allowInboxFailure:true}));assertCurrent(uid,e);check();}
   catch(err){assertCurrent(uid,e);check();if(!strict)throw err;}
  }
  const messages=[];let omitted=0,failed=0,used=0;
  for(const doc of [...docs].reverse()){
   assertCurrent(uid,e);check();const d=doc.data();
   const at=backupTimestampMs(d);
   if(at===null||doc.metadata.fromCache||doc.metadata.hasPendingWrites){failed++;continue;}
   if(alreadyBackedUp(checkpoint,doc.id,at))continue;
   if(!candidate(d)){omitted++;continue;}
   if(!engine){failed++;continue;}
   status("Preparando "+(messages.length+omitted+failed+1)+" / "+docs.length);
   const params={scope:{scopeType:"dm",scopeId:cid},senderUid:d.uid,encryptedContent:d.encryptedContent.content,eventId:doc.id,originServerTs:at};
   const binding=sourceBinding({owner:uid,cid,id:doc.id,data:d,at:params.originServerTs});
   if(!binding){failed++;continue;}
   let entry;
   try{
    const decoded=await engine.decryptRoomContent(params);assertCurrent(uid,e);if(String(decoded.senderDevice)!==d.deviceId)throw Error("Identidad no válida.");
    const p=decoded.payload,meta={sourceId:doc.id,mine:d.uid===uid,at:params.originServerTs};
    if(decoded.eventType==="com.klk.message"&&["text","sticker"].includes(p.type)&&typeof p.text==="string"&&p.text.length<=2000)entry={...meta,type:p.type,text:p.text};
    else if(decoded.eventType==="com.klk.message"&&p.type==="location"&&Number.isFinite(p.latitude)&&Math.abs(p.latitude)<=90&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180)entry={...meta,type:"location",latitude:p.latitude,longitude:p.longitude};
    else if(decoded.eventType==="com.klk.attachment"&&withMedia&&d.attachmentStoragePath){
     if(!Number.isSafeInteger(p.size)||p.size<=0||Math.ceil(p.size/3)*4>m.MAX-used)throw Object.assign(Error("Límite de 15 MB. Reduce el intervalo o excluye archivos."),{limit:true});
     const url=await getMediaUrl(d.attachmentStoragePath,cid);assertCurrent(uid,e);
     const response=await fetch(url,{credentials:"omit",signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error("Archivo no disponible.");
     const ciphertext=await response.blob();assertCurrent(uid,e);
     const a=await engine.decryptAttachment({...params,ciphertext});assertCurrent(uid,e);if(String(a.senderDevice)!==d.deviceId)throw Error("Identidad no válida.");
     const bytes=new Uint8Array(await a.blob.arrayBuffer());try{entry={...meta,type:"attachment",name:safeName(a.metadata.name),data:m.b64(bytes)};}finally{bytes.fill(0);}
    }else{omitted++;continue;}
    const latest=await doc.ref.get({source:"server"});assertCurrent(uid,e);
    if(!latest.exists||latest.metadata.fromCache||latest.metadata.hasPendingWrites||!m.eligible(latest.data(),uid,cid)||sourceBinding({owner:uid,cid,id:doc.id,data:latest.data(),at:backupTimestampMs(latest.data())})!==binding){failed++;continue;}
    const sourceProof=await proofForBinding(binding);assertCurrent(uid,e);check();entry.sourceProof=sourceProof;
   }catch(err){assertCurrent(uid,e);if(err.limit)throw err;failed++;continue;}
   used+=new TextEncoder().encode(JSON.stringify(entry)).length+1;if(used>m.MAX-4096)throw Error("Límite de 15 MB. Reduce el intervalo.");messages.push(entry);
  }
  if(!messages.length&&!strict)throw Error("No hay mensajes permanentes recuperables.");
  assertCurrent(uid,e);check();
  // Scheduled copies retain recoverable data and the authenticated coverage report.
  if(!strict&&!confirm("Incluidos: "+messages.length+". Omitidos: "+omitted+". No recuperables: "+failed+". Las copias no se borran al eliminar un mensaje después. ¿Guardar?"))return null;
  const raw=strict?null:await m.seal({format:"klk-chat-content-v1",uid,conversationId:cid,chatName:name,messages},password);assertCurrent(uid,e);check();
  const cursor=checkpointForScan(cid,docs,checkpoint,failed===0&&verifiedScan);
  return {raw,count:messages.length,omitted,failed,messages,chatName:name,checkpoint:cursor.checkpoint,checkpointReady:cursor.ready};
 }
 $("klkArchiveSave").onclick=run(async(uid,e)=>{
  const cid=select.value,name=contacts.get(cid);if(!name)throw Error("Selecciona un chat.");
  const result=await buildArchive(uid,e,{cid,name,password:pass(true),withMedia:$("klkArchiveMedia").checked,date:$("klkArchiveDate").value});
  if(!result){status("Cancelado.");return;}
  const saved=await saveEnvelope(result.raw);guard(uid,e);status(saved?"Copia cifrada: "+result.count+" elementos. Omitidos: "+result.omitted+". No recuperables: "+result.failed+".":"Guardado cancelado.");
 });
 window.klkScheduledArchive={
  inventory:async(uid)=>{
   if(busy)throw Error("Otro respaldo de chat está en curso.");
   if(uid!==owner())throw Error("La cuenta de inventario cambió.");
   busy=true;buttons.forEach(b=>b.disabled=true);const e=epoch;
   try{
    const {inventoryDirectConversations}=await import("./klk-full-backup-inventory.mjs");guard(uid,e);
    let cursorDoc=null;
    const result=await inventoryDirectConversations({
     uid,pageSize:50,maxConversations:250,
     fetchPage:async({uid:account,afterId,limit})=>{
      guard(uid,e);if(account!==uid)throw Error("Cuenta de inventario incorrecta.");
      let query=db.collection("conversations")
       .where("members","array-contains",uid)
       .orderBy(firebase.firestore.FieldPath.documentId());
      if(cursorDoc){
       if(cursorDoc.id!==afterId)throw Error("Cursor de Firestore no coincide.");
       query=query.startAfter(cursorDoc);
      }else if(afterId!==null)throw Error("Cursor inicial inválido.");
      const snap=await query.limit(limit).get({source:"server"});guard(uid,e);
      if(snap.docs.length)cursorDoc=snap.docs[snap.docs.length-1];
      return {docs:snap.docs.map(doc=>({id:doc.id,data:doc.data()})),
       nextCursor:cursorDoc?.id??null,hasMore:snap.size===limit};
     }
    });
    guard(uid,e);
    status("Inventario: "+result.conversations.length+" chats directos. "+(result.truncated?"Cobertura parcial: límite alcanzado.":"Listado terminado.")+" No incluye grupos.");
    return result;
   }finally{busy=false;buttons.forEach(b=>b.disabled=false);}
  },
  inventoryMessages:async(uid,conversationId)=>{
   if(busy)throw Error("Otro respaldo de chat está en curso.");
   if(uid!==owner())throw Error("La cuenta de mensajes cambió.");
   if(typeof conversationId!=="string"||!conversationId)throw Error("Selecciona una conversación.");
   busy=true;buttons.forEach(b=>b.disabled=true);const e=epoch;
   try{
    const {inventoryConversationMessages}=await import("./klk-full-backup-message-inventory.mjs");guard(uid,e);
    const conversation=await db.collection("conversations").doc(conversationId).get({source:"server"});guard(uid,e);
    const members=conversation.exists?conversation.data()?.members:null;
    if(!Array.isArray(members)||members.length!==2||!members.includes(uid))throw Error("La conversación no pertenece a esta cuenta o no es un chat directo.");
    let cursorDoc=null;
    const result=await inventoryConversationMessages({
     uid,conversationId,pageSize:100,maxMessages:500,
     fetchPage:async({uid:account,conversationId:cid,afterId,limit})=>{
      guard(uid,e);if(account!==uid||cid!==conversationId)throw Error("Cuenta o conversación incorrecta.");
      let query=db.collection("conversations").doc(conversationId).collection("messages")
       .orderBy(firebase.firestore.FieldPath.documentId());
      if(cursorDoc){
       if(cursorDoc.id!==afterId)throw Error("Cursor de Firestore no coincide.");
       query=query.startAfter(cursorDoc);
      }else if(afterId!==null)throw Error("Cursor inicial inválido.");
      const snap=await query.limit(limit).get({source:"server"});guard(uid,e);
      if(snap.docs.length)cursorDoc=snap.docs[snap.docs.length-1];
      return {docs:snap.docs.map(doc=>({id:doc.id,data:doc.data()})),
       nextCursor:cursorDoc?.id??null,hasMore:snap.size===limit};
     }
    });
    guard(uid,e);
    status("Mensajes enumerados: "+result.messageIds.length+". Omitidos: "+result.skipped+". "+(result.truncated?"Cobertura parcial: límite de 500 mensajes.":"Paginación terminada.")+" Aún no se ha creado una copia.");
    return result;
   }finally{busy=false;buttons.forEach(b=>b.disabled=false);}
  },
  selection:()=>({cid:select.value,name:contacts.get(select.value)||"",withMedia:$("klkArchiveMedia").checked,date:$("klkArchiveDate").value}),
  build:async(uid,password,selection,check)=>{
   if(busy)throw Error("Otro respaldo de chat está en curso.");
   busy=true;buttons.forEach(b=>b.disabled=true);const e=sessionEpoch;
   try{return await buildArchive(uid,e,{...selection,password,strict:true,check});}
   finally{busy=false;buttons.forEach(b=>b.disabled=false);}
  },
  buildAll:async(uid,password,selection,check)=>{
   if(busy)throw Error("Otro respaldo de chat está en curso.");
   if(uid!==owner())throw Error("La cuenta del respaldo cambió.");
   busy=true;buttons.forEach(b=>b.disabled=true);const e=sessionEpoch;
   try{
    const {inventoryDirectConversations}=await import("./klk-full-backup-inventory.mjs");guardScheduled(uid,e);check();
    let cursorDoc=null;
    const inventory=await inventoryDirectConversations({uid,pageSize:50,maxConversations:250,maxScannedDocuments:5000,
     fetchPage:async({uid:account,afterId,limit})=>{
      guardScheduled(uid,e);check();if(account!==uid)throw Error("Cuenta de inventario incorrecta.");
      let query=db.collection("conversations").where("members","array-contains",uid).orderBy(firebase.firestore.FieldPath.documentId());
      if(cursorDoc){if(cursorDoc.id!==afterId)throw Error("Cursor de Firestore no coincide.");query=query.startAfter(cursorDoc);}
      else if(afterId!==null)throw Error("Cursor inicial inválido.");
      const snap=await query.limit(limit).get({source:"server"});guardScheduled(uid,e);check();
      if(snap.docs.length)cursorDoc=snap.docs[snap.docs.length-1];
      return {docs:snap.docs.map(doc=>({id:doc.id,data:doc.data()})),nextCursor:cursorDoc?.id??null,hasMore:snap.size===limit};
     }
    });
    guardScheduled(uid,e);check();
    if(inventory.truncated||!inventory.conversations.length)throw Error(inventory.truncated?"El inventario de chats quedó incompleto; no se creó una copia parcial.":"No hay chats directos para respaldar.");
    const {checkpointMap}=await import("./klk-backup-incremental.mjs");guardScheduled(uid,e);check();
    const previous=checkpointMap(selection.checkpoints),checkpoints=[];
    if(selection.checkpoints!=null&&!previous)throw Error("El registro incremental no es válido. Crea una copia completa.");
    const chats=[];let totalBytes=0,totalItems=1,checkpointReady=true;
    for(let i=0;i<inventory.conversations.length;i++){
     guardScheduled(uid,e);check();const conversation=inventory.conversations[i];
     const person=peopleCache.get(conversation.peerUid);
     const name=person?.displayName||person?.name||"Contacto KLK";
     status("Respaldando chat "+(i+1)+" de "+inventory.conversations.length+"…");
     const result=await buildArchive(uid,e,{cid:conversation.id,name,password,withMedia:selection.withMedia!==false,date:selection.date||"",strict:true,check,checkpoint:previous?.get(conversation.id)||null});
     guardScheduled(uid,e);check();
     if(!result?.checkpointReady)checkpointReady=false;
     if(result?.checkpoint)checkpoints.push(result.checkpoint);
     if(!result)throw Error("Un chat no pudo completarse; se canceló la copia total.");
     const messageBytes=new TextEncoder().encode(JSON.stringify(result.messages)).length;
     const attachmentParts=result.messages.filter(message=>message.type==="attachment").reduce((sum,message)=>sum+Math.ceil(message.data.length/1_300_000),0);
     totalBytes+=messageBytes;totalItems+=result.messages.length+attachmentParts+2;
     if(totalBytes>15*1024*1024||totalItems>10000)throw Error("El conjunto supera los límites seguros del respaldo completo (15 MB de contenido o 10,000 elementos). No se guardó una copia parcial.");
     chats.push({conversationId:conversation.id,chat:{chatName:result.chatName,messages:result.messages},omitted:result.omitted,failed:result.failed});
    }
    return {chats,conversationCount:chats.length,checkpoints,checkpointReady};
   }finally{busy=false;buttons.forEach(b=>b.disabled=false);}
  }
 };
 async function saveAttachment(item,uid,e){
  try{guard(uid,e);const m=await mod();guard(uid,e);if(cap?.isNativePlatform?.()){const r=await native().saveArchivedAttachment({name:safeName(item.name),base64:item.data});if(owner()===uid)status(r.saved?"Archivo descifrado guardado.":"Cancelado.");}
   else{const bytes=m.un64(item.data,m.MAX);browserSave(new Blob([bytes],{type:"application/octet-stream"}),safeName(item.name));bytes.fill(0);}}
  catch(err){if(owner()===uid&&epoch===e)status(err.message||"No se pudo guardar.");}
 }
 window.klkSaveRestoredChatAttachment=async(item,valid)=>{
  const m=await mod();
  if(!valid())return;
  if(cap?.isNativePlatform?.()){
   await native().saveArchivedAttachment({name:safeName(item.name),base64:item.data});
   return;
  }
  const bytes=m.un64(item.data,m.MAX);
  try{browserSave(new Blob([bytes],{type:"application/octet-stream"}),safeName(item.name));}
  finally{bytes.fill(0);}
 };
 async function openRawArchive(uid,e,raw,password,{restore=false,restoreActive=()=>true}={}){
  if(document.hidden)throw Error("Abre KLK para consultar tu archivo privado.");
  opening=true;
  try{
  const m=await mod();guard(uid,e);if(typeof raw!=="string"||new TextEncoder().encode(raw).length>30*1024*1024)throw Error("Selecciona una copia cifrada de hasta 30 MB.");
  let envelope=JSON.parse(raw);
  if(envelope?.format==="klk-recovery-bundle-v1"){
   const {openRecoveryBundle}=await import("./klk-recovery-bundle.mjs");guard(uid,e);
   const bundle=await openRecoveryBundle({raw,uid,password});guard(uid,e);raw=bundle.history;envelope=JSON.parse(raw);
  }
  if(new TextEncoder().encode(raw).length>m.MAX_FILE)throw Error("El historial separado supera 24 MB.");
  clear();let data,summary=null;
  if(envelope?.format==="klk-full-backup-v1"){
   const [{openFullBackup},{fullBackupItemsToChatArchive,fullBackupItemsToChatArchives,summarizeChatBackup}]=await Promise.all([
    import("./klk-full-backup-format.mjs"),
    import("./klk-full-backup-chat-items.mjs")
   ]);
   guard(uid,e);
   const restored=await openFullBackup({envelope,uid,password});guard(uid,e);
   summary=summarizeChatBackup(restored.items,uid);
    const multi=restored.items.some(item=>item?.kind==="backup-index");
   data=multi
    ?{format:"klk-chat-content-v1",chats:fullBackupItemsToChatArchives(restored.items,uid)}
    :fullBackupItemsToChatArchive(restored.items,uid);
  }else data=await m.unseal(raw,password,uid);
  guard(uid,e);if(document.hidden)throw Error("Archivo privado cerrado por seguridad.");opened=data;
  const archives=Array.isArray(data.chats)?data.chats:[data];
  if(restore&&archives.some(archive=>archive.conversationId&&archive.messages.length)){
   const valid=()=>restoreActive()&&owner()===uid&&epoch===e&&unlocked()&&!document.hidden;
   const result=await window.klkRestoreChatsFromBackup(uid,archives,valid);
   guard(uid,e);
   clear();
   return result+(summary?.partial?" Copia parcial. Omitidos: "+summary.omitted+". No recuperables: "+summary.failed+".":"");
  }
  for(const archive of archives){
   const title=document.createElement("h3");title.textContent=archive.chatName;view.append(title);
   for(const item of archive.messages){const row=document.createElement("div"),label=document.createElement("small"),p=document.createElement("p");
    row.style.cssText="padding:10px;border:1px solid #ddd;border-radius:10px;margin:5px 0;overflow-wrap:anywhere";p.style.whiteSpace="pre-wrap";
    label.textContent=(item.mine?"Tú":"Contacto")+" · "+new Date(item.at).toLocaleString();
    p.textContent=item.type==="attachment"?item.name:item.type==="location"?"Ubicación: "+item.latitude+", "+item.longitude:item.text;row.append(label,p);
    if(item.type==="attachment"){const b=document.createElement("button");b.type="button";b.textContent="Guardar archivo";b.onclick=()=>{if(opened===data&&confirm("El archivo fuera de KLK estará descifrado. ¿Guardar?"))void saveAttachment(item,uid,e);};row.append(b);}view.append(row);}
  }
  view.hidden=false;close.hidden=false;file.value="";status(summary?(summary.backupMode==="incremental"?"Copia incremental: solo los mensajes nuevos de este tramo. Conserva la base y las demás copias. ":"")+(summary.partial?"Copia parcial. ":"Copia verificada del alcance indicado. ")+summary.chats+" chat(s), "+summary.messages+" mensajes, "+summary.attachments+" adjuntos, "+summary.omitted+" omitidos y "+summary.failed+" no recuperables. Solo lectura; no incluye grupos.":"Archivo privado de solo lectura. Cobertura no registrada en este formato. Ciérralo al terminar.");
  return "Copia abierta. Este archivo no identifica conversaciones con mensajes para restaurar.";
  }finally{opening=false;}
 }
 $("klkArchiveOpen").onclick=run(async(uid,e)=>{
  const chosen=file.files?.[0],password=pass(false),m=await mod();guard(uid,e);if(!chosen||chosen.size>30*1024*1024)throw Error("Selecciona una copia cifrada de hasta 30 MB.");
  const raw=await chosen.text();guard(uid,e);await openRawArchive(uid,e,raw,password);
 });
 // Entry point for the single recovery file picker; never writes messages to the server.
 window.klkOpenPrivateBackupArchive=async(uid,raw,password,restoreActive)=>{
  if(busy)throw Error("Ya hay otra operación de respaldo en curso.");
  if(uid!==owner()||!unlocked()||document.hidden)throw Error("Sesión cambiada o KLK bloqueado.");
  $("klkRecoverySettings").open=true;$("klkBackupRestorePanel").open=true;$("klkBackupAdvanced").open=true;section.open=true;
  busy=true;buttons.forEach(b=>b.disabled=true);const e=epoch;
  try{const outcome=await openRawArchive(uid,e,raw,password,{restore:true,restoreActive});guard(uid,e);if(!section.open||!$("klkBackupAdvanced").open||!$("klkBackupRestorePanel").open||!$("klkRecoverySettings").open){clear();throw Error("Abre KLK para consultar tu archivo privado.");}if(!view.hidden)view.scrollIntoView?.({block:"start"});return outcome;}
  finally{busy=false;buttons.forEach(b=>b.disabled=false);}
 };
})();
