import {openRoomRecovery,createRoomRecoveryVault,RECOVERY_LIMITS} from "./klk-room-recovery.mjs";
let currentClose=null,currentValidate=null,vault=null;
const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
function button(text){const b=el("button",text);b.type="button";return b;}

export function openRecoveredHistory({owner,cid,scopeValid,liveMessage=null}){
 currentClose?.();
 if(!scopeValid())return;
 const dialog=el("dialog"),title=el("h2",liveMessage?"Recuperar mensaje":"Historial recuperado"),note=el("p",liveMessage?"Solo se muestra el mensaje que coincide con el original autorizado. La copia no modifica el historial ni envía confirmaciones.":"Copia privada de este chat, separada de los mensajes activos. No envía mensajes ni modifica el historial del servidor.");
 dialog.className="klkRoomFinder";dialog.setAttribute("aria-label",liveMessage?"Recuperar mensaje":"Historial recuperado");
 const input=el("input");input.type="file";input.accept=".json,application/json";input.setAttribute("aria-label","Archivo de respaldo cifrado");
 const saved=el("select");saved.setAttribute("aria-label","Copias locales");const initial=el("option","Selecciona una copia local");initial.value="";saved.append(initial);
 const password=el("input");password.type="password";password.autocomplete="off";password.minLength=16;password.maxLength=256;password.placeholder="Frase de recuperación";password.setAttribute("aria-label","Frase de recuperación");
 const label=el("label");const keep=el("input");keep.type="checkbox";keep.style.width="auto";label.append(keep,document.createTextNode(" Conservar una copia cifrada en este dispositivo"));
 const hint=el("p","Se conserva el historial cifrado, incluso si incluye otros chats de tu cuenta. Las claves del respaldo único no se guardan aquí. Conserva el archivo externo: desinstalar KLK puede borrar el almacenamiento local.");
 hint.className="hint";
 const open=button("Abrir copia"),remove=button("Quitar copia local"),exit=button("Cerrar"),status=el("p"),results=el("div");status.className="hint";status.setAttribute("role","status");results.className="klkRoomFinderResults";
 dialog.append(title,note,input,saved,password,label,hint,open,remove,status,results,exit);
 let closed=false,busy=false,shown=false;
 const valid=()=>!closed&&scopeValid()&&!document.hidden;
 const assertValid=()=>{if(!valid())throw Error("La conversación o la sesión cambiaron.");};
 const report=s=>{if(valid())status.textContent=s;};
 const clear=()=>{results.replaceChildren();shown=false;password.value="";};
 const sync=()=>{for(const n of [input,saved,password,keep,open,remove])n.disabled=busy;remove.disabled=busy||!saved.value;};
 const observer=new MutationObserver(()=>{if(!scopeValid())close();});
 const close=()=>{
  if(closed)return;closed=true;clear();input.value="";saved.replaceChildren();observer.disconnect();
  document.removeEventListener("visibilitychange",visibility);window.removeEventListener("offline",offline);
  dialog.close();dialog.remove();
  if(currentClose===close){currentClose=null;currentValidate=null;}
 };
 const visibility=()=>{if(document.hidden){if(busy||shown||password.value)close();else password.value="";}};
 const offline=()=>{if(liveMessage)close();};window.addEventListener("offline",offline);
 currentClose=close;currentValidate=()=>{if(!scopeValid())close();};
 dialog.addEventListener("cancel",event=>{event.preventDefault();close();});
 document.addEventListener("visibilitychange",visibility);
 for(const id of ["chat","biometricLock"]){const node=document.getElementById(id);if(node)observer.observe(node,{attributes:true,attributeFilter:["style","class"]});}
 const chatTitle=document.getElementById("chatTitle");if(chatTitle)observer.observe(chatTitle,{childList:true,subtree:true,characterData:true});
 exit.onclick=close;
 input.onclick=()=>{clear();saved.value="";sync();};
 input.onchange=()=>{saved.value="";sync();};
 saved.onchange=()=>{clear();input.value="";sync();};
 async function refresh(){
  vault ||= createRoomRecoveryVault();
  const rows=await vault.list(owner);assertValid();
  saved.replaceChildren();const option=el("option","Selecciona una copia local");option.value="";saved.append(option);
  for(const row of rows){const item=el("option",new Date(row.storedAt).toLocaleString()+" · "+(row.bytes/(1024*1024)).toFixed(1)+" MB");item.value=row.id;saved.append(item);}
  sync();
 }
 async function saveAttachment(message){
  if(!valid()||!confirm("El archivo se guardará descifrado fuera de KLK. ¿Continuar?"))return;
  try{
   assertValid();
   const name=String(message.name||"archivo").replace(/[\\/\x00-\x1f\x7f]/g,"_").slice(0,180)||"archivo";
   const cap=window.Capacitor;
   if(cap?.isNativePlatform?.()){
    const plugin=cap.registerPlugin?cap.registerPlugin("KlkScreenProtection"):cap.Plugins?.KlkScreenProtection;
    const result=await plugin.saveArchivedAttachment({name,base64:message.data});
    report(result.saved?"Archivo guardado.":"Guardado cancelado.");
   }else{
    const data=atob(message.data),bytes=Uint8Array.from(data,c=>c.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([bytes],{type:"application/octet-stream"}));bytes.fill(0);
    try{assertValid();const link=el("a");link.href=url;link.download=name;document.body.append(link);link.click();link.remove();}
    finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
   }
  }catch(error){report(error.message||"No se pudo guardar el archivo.");}
 }
 function paint(archive){
  assertValid();results.replaceChildren();
  for(const message of [...archive.messages].sort((a,b)=>a.at-b.at||a.sourceId.localeCompare(b.sourceId))){
   const row=el("div"),time=el("small",(message.mine?"Tú":"Contacto")+" · "+new Date(message.at).toLocaleString());
   row.style.cssText="padding:10px;border:1px solid var(--klk-line,#ddd);border-radius:12px;margin:6px 0;overflow-wrap:anywhere";
   const content=el("p",message.type==="attachment"?message.name:message.type==="location"?"Ubicación: "+message.latitude+", "+message.longitude:message.text);
   content.style.whiteSpace="pre-wrap";row.append(time,content);
   if(message.type==="attachment"){const download=button("Guardar archivo");download.onclick=()=>void saveAttachment(message);row.append(download);}
   results.append(row);
  }
  if(!archive.messages.length)results.append(el("p","Esta copia no contiene mensajes recuperables para este chat."));
  shown=true;
  if(liveMessage)return "Mensaje vinculado a su origen actual y recuperado de la copia.";
  const r=archive.report;return (r.backupMode==="incremental"?"Copia incremental · solo este tramo. ":"")+archive.messages.length+" mensajes · "+r.attachments+" adjuntos · "+r.omitted+" omitidos · "+r.failed+" no recuperables"+(r.omitted||r.failed?" · Copia parcial.":".");
 }
 open.onclick=async()=>{
  if(busy||!valid())return;
  const file=input.files?.[0],id=saved.value,phrase=password.value,saveLocal=keep.checked&&!!file;
  clear();busy=true;sync();report("Verificando copia cifrada…");
  try{
   if(phrase.length<16||phrase.length>256)throw Error("Introduce la frase de recuperación.");
   if(!file&&!id)throw Error("Elige un archivo o una copia local.");
   if(file&&file.size>RECOVERY_LIMITS.maxInputBytes)throw Error("Copia superior a 30 MiB.");
   let raw=file?await file.text():await (vault ||= createRoomRecoveryVault()).read(owner,id);assertValid();
   const verified=await openRoomRecovery({raw,uid:owner,cid,password:phrase,guard:valid,...(liveMessage?{liveMessage}:{})});raw=null;assertValid();
   let message=paint(verified.archive);
   if(saveLocal){
    try{
     const result=await (vault ||= createRoomRecoveryVault()).save(owner,verified.record,valid);assertValid();
     message+=result.duplicate?" Ya estaba guardada en este dispositivo.":" Copia cifrada guardada en este dispositivo.";
     await refresh();
    }catch(error){assertValid();message+=" No se guardó localmente: "+error.message;}
   }
   report(message);
  }catch(error){if(valid())report(error.message||"No se pudo recuperar la copia.");}
  finally{busy=false;if(!closed){password.value="";sync();}}
 };
 remove.onclick=async()=>{
  const id=saved.value;if(busy||!valid()||!id||!confirm("¿Quitar únicamente esta copia cifrada local? No se borrarán mensajes ni archivos externos."))return;
  clear();busy=true;sync();
  try{await (vault ||= createRoomRecoveryVault()).remove(owner,id,valid);assertValid();await refresh();report("Copia local retirada.");}
  catch(error){report(error.message);}finally{busy=false;if(!closed)sync();}
 };
 document.body.append(dialog);dialog.showModal();sync();
 void refresh().catch(error=>report(error.message));
 return close;
}
export function closeRecoveredHistory(){currentClose?.();}

export function validateRecoveredHistory(){currentValidate?.();}
