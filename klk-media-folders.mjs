// Shared Android folders for ordinary chat attachments.
export const KLK_MEDIA_MAX=20*1024*1024;
export const KLK_MEDIA_FOLDERS=["Fotos","Videos","Audios","Documentos","Stickers"];
export function mediaBridge(env=globalThis){
 const cap=env.Capacitor;
 return cap?.isNativePlatform?.()&&cap.getPlatform?.()==="android"?cap.Plugins?.KlkScreenProtection:null;
}
const safeCount=n=>Number.isSafeInteger(n)&&n>=0?n:null;
export function normalizeFolders(result){
 if(result?.supported!==true||!Array.isArray(result.folders))return null;
 return KLK_MEDIA_FOLDERS.map(name=>{
  const found=result.folders.find(x=>x?.name===name);
  return {name,count:safeCount(found?.count),bytes:safeCount(found?.sizeBytes)};
 });
}
export async function getFolders(env,uid){
 const bridge=mediaBridge(env);
 if(!uid||!bridge)return null;
 let timer;
 try{
  const details=await Promise.race([bridge.mediaFoldersInfo({uid}),new Promise(resolve=>{timer=env.setTimeout(()=>resolve(null),5000);})]);
  return normalizeFolders(details);
 }catch(_){return null;}finally{if(timer!==undefined)env.clearTimeout(timer);}
}
export function categoryFor(data){
 const mime=String(data?.mimeType||"").toLowerCase();
 if(data?.isSticker&&(mime.startsWith("image/")||mime==="application/vnd.klk.sound-sticker")||mime==="application/vnd.klk.sound-sticker")return "Stickers";
 return mime.startsWith("image/")?"Fotos":mime.startsWith("video/")?"Videos":mime.startsWith("audio/")?"Audios":"Documentos";
}
function ensureCurrent(guard){if(!guard())throw Error("La cuenta o la conversación cambió.");}
export async function readExportBytes(env,url,guard,max=KLK_MEDIA_MAX,timeout=45000){
 ensureCurrent(guard);
 const parsed=new URL(url);
 if(parsed.protocol!=="blob:"&&parsed.protocol!=="https:")throw Error("Origen del archivo no admitido.");
 const controller=new AbortController(),timer=env.setTimeout(()=>controller.abort(),timeout);
 let reader;
 try{
  const response=await env.fetch(parsed.href,{credentials:"omit",redirect:"error",signal:controller.signal});
  ensureCurrent(guard);
  if(!response.ok)throw Error("No se pudo leer el archivo.");
  const length=Number(response.headers?.get("content-length"));
  if(Number.isFinite(length)&&length>max)throw Error("El archivo supera 20 MiB.");
  if(!response.body?.getReader)throw Error("La lectura segura no está disponible.");
  reader=response.body.getReader();
  const chunks=[];let total=0;
  while(true){
   const {done,value}=await reader.read();ensureCurrent(guard);if(done)break;
   if(!(value instanceof Uint8Array)||value.length>max-total)throw Error("El archivo supera 20 MiB.");
   chunks.push(value);total+=value.length;
  }
  if(!total)throw Error("El archivo está vacío.");
  const bytes=new Uint8Array(total);let at=0;
  for(const part of chunks){bytes.set(part,at);at+=part.length;}
  return {bytes,mime:response.headers?.get("content-type")?.split(";")[0]||""};
 }catch(error){try{void reader?.cancel().catch(()=>{});}catch(_){}throw error;}
 finally{env.clearTimeout(timer);try{reader?.releaseLock();}catch(_){}}
}
export function encodeBase64(bytes){
 const parts=[],block=12288;
 for(let i=0;i<bytes.length;i+=block)parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+block))));
 return parts.join("");
}
export async function saveExport(env,{uid,data,url,guard}){
 const native=mediaBridge(env);
 if(!native||!uid)throw Error("KLK Media requiere una APK compatible.");
 ensureCurrent(guard);
 // A caller must provide a live ordinary attachment, never a backup, key or pending/private message.
 if(!data||data.viewOnce||data.viewOnceOpenedAt||data.expiresAt||String(data.attachmentStoragePath||data.storagePath||"").startsWith("once/"))throw Error("Este contenido no se puede exportar.");
 const size=data.size;if(Number.isSafeInteger(size)&&size>KLK_MEDIA_MAX)throw Error("El archivo supera 20 MiB.");
 const {bytes,mime}=await readExportBytes(env,url,guard);
 try{
  ensureCurrent(guard);
  const mimeType=String(data.mimeType||mime||"application/octet-stream").toLowerCase();
  const category=categoryFor({...data,mimeType});
  const result=await native.exportKlkMedia({uid,name:String(data.fileName||"archivo-klk"),mimeType,sticker:category==="Stickers",sizeBytes:bytes.length,base64:encodeBase64(bytes)});
  ensureCurrent(guard);
  if(result?.saved!==true||result.verified!==true||result.sizeBytes!==bytes.length||result.folder!==category)throw Error("No se pudo verificar el archivo guardado.");
  env.dispatchEvent?.(new Event("klkMediaFoldersChanged"));
  return result;
 }finally{bytes.fill(0);}
}
// Serialize automatic copies so concurrent attachment loads do not pile up bridge writes.
const pendingAutomaticCopies = new Set();
let automaticCopyQueue = Promise.resolve();
export function saveAutomatically(env, {uid, conversationId, messageId, data, url, guard}){
 if(!mediaBridge(env)||!uid||!conversationId||!messageId||!url?.startsWith("blob:")||!guard())return;
 if(data?.viewOnce||data?.viewOnceOpenedAt||data?.expiresAt||data?.deletedFor?.includes(uid))return;
 const id=JSON.stringify([uid,conversationId,messageId,data.attachmentStoragePath||data.storagePath]);
 if(pendingAutomaticCopies.has(id))return;
 pendingAutomaticCopies.add(id);
 automaticCopyQueue=automaticCopyQueue.then(async()=>{
  if(!guard())return;
  const digest=await env.crypto.subtle.digest("SHA-256",new TextEncoder().encode(id));
  const key="klk-media-saved:"+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
  if(env.localStorage.getItem(key))return;
  await saveExport(env,{uid,data,url,guard});
  env.localStorage.setItem(key,"1");
 }).catch(()=>{}).finally(()=>pendingAutomaticCopies.delete(id));
 return automaticCopyQueue;
}
function formatBytes(n){if(n===null)return "tamaño no disponible";return n<1024?n+" B":n<1048576?Math.round(n/1024)+" KiB":(n/1048576).toLocaleString("es-DO",{maximumFractionDigits:1})+" MiB";}
export function mountFolders(env=globalThis){
 const by=id=>env.document?.getElementById(id),panel=by("klkMediaFoldersPanel"),list=by("klkMediaFoldersList"),status=by("klkMediaFoldersStatus"),refresh=by("klkMediaFoldersRefresh"),open=by("klkMediaFoldersOpen");
 if(!panel||!list||!status||!refresh||!open)return;
 let epoch=0, active=null, refreshPending=false;
 const uid=()=>env.auth?.currentUser?.uid||null;
 function reset(message){list.replaceChildren();status.textContent=message;open.hidden=true;refresh.disabled=false;}
 async function measure({afterChange=false}={}){
  const owner=uid();
  if(active?.owner===owner){
   if(afterChange)refreshPending=true;
   return;
  }
  const request=++epoch;
  if(!owner){reset("Inicia sesión para consultar KLK Media.");return;}
  if(!mediaBridge(env)){reset("Las carpetas del dispositivo están disponibles en Android. En la web usa las descargas del navegador.");return;}
  active={owner};
  refresh.disabled=true;status.textContent="Consultando carpetas…";
  const report=await getFolders(env,owner);
  if(request!==epoch)return;
  active=null;
  const needsRefresh=refreshPending;
  refreshPending=false;
  if(uid()!==owner)return;
  if(!report){
   reset("No se pudieron consultar las carpetas. Comprueba la sesión, la versión de la APK y vuelve a intentarlo.");
   if(needsRefresh&&panel.open)void measure();
   return;
  }
  list.replaceChildren();
  for(const row of report){
   const item=env.document.createElement("div");item.className="settingRow";
   const name=env.document.createElement("span");name.textContent=row.name;
   const info=env.document.createElement("strong");info.textContent=row.count===null?"Sin medición":row.count+" archivo(s) · "+formatBytes(row.bytes);
   item.append(name,info);list.append(item);
  }
  status.textContent="Descargas / KLK Media. Solo incluye exportaciones que Android reconoce como propias de esta instalación; las carpetas aparecen al guardar el primer archivo.";
  refresh.disabled=false;open.hidden=false;
  if(needsRefresh&&panel.open)void measure();
 }
 refresh.addEventListener("click",()=>void measure());
 open.addEventListener("click",async()=>{
  const owner=uid(), request=epoch, bridge=mediaBridge(env);
  if(!owner||!bridge)return;
  try{if((await bridge.openKlkMediaDownloads({uid:owner}))?.opened===true)return;}
  catch(_){}
  if(uid()===owner&&request===epoch)status.textContent="Abre Archivos > Descargas > KLK Media.";
 });
 panel.addEventListener("toggle",()=>{if(panel.open)void measure();});
 env.addEventListener?.("klkMediaFoldersChanged",()=>{if(panel.open)void measure({afterChange:true});});
 env.auth?.onAuthStateChanged(()=>{epoch++;active=null;refreshPending=false;reset("Consulta las carpetas de este dispositivo.");if(panel.open)void measure();});
 reset("Consulta las carpetas de este dispositivo.");
}
if(typeof window!=="undefined"&&window.document){window.klkMediaFolders={getFolders:uid=>getFolders(window,uid),save:args=>saveExport(window,args),saveAutomatically:args=>saveAutomatically(window,args)};mountFolders(window);}
