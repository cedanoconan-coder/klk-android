// Local storage diagnostics only. No cloud quota guesses, message scans, or account-data deletion.
const bytes=value=>Number.isSafeInteger(value)&&value>=0?value:null;
export function formatBytes(value){
 if(bytes(value)===null)return "No disponible";
 if(value===0)return "0 B";
 const units=["B","KiB","MiB","GiB","TiB"];
 const place=Math.min(units.length-1,Math.floor(Math.log(value)/Math.log(1024)));
 return new Intl.NumberFormat("es-DO",{maximumFractionDigits:place===0?0:1}).format(value/1024**place)+" "+units[place];
}
export function normalizeEstimate(estimate){
 const usage=bytes(estimate?.usage),quota=bytes(estimate?.quota);
 const cache=bytes(estimate?.usageDetails?.caches);
 return {usage,quota,cache:usage!==null&&cache!==null&&cache<=usage?cache:null};
}
export function normalizeDevice(report){
 const total=bytes(report?.totalBytes),available=bytes(report?.availableBytes);
 return total!==null&&available!==null&&available<=total?{total,available}:null;
}
export function normalizeThumbnails(report){
 const size=bytes(report?.sizeBytes),count=bytes(report?.count);
 const removed=bytes(report?.removed),removedBytes=bytes(report?.removedBytes);
 return size!==null&&count!==null?{size,count,removed:removed!==null&&removed<=count?removed:null,removedBytes:removedBytes!==null&&removedBytes<=size?removedBytes:null}:null;
}
async function bounded(task,env,ms=1800){
 let timer;
 try{return await Promise.race([Promise.resolve().then(task),new Promise(resolve=>{timer=env.setTimeout(()=>resolve(null),ms);})]);}
 catch(_){return null;}finally{if(timer!==undefined)env.clearTimeout(timer);}
}
export async function collectStorageReport(env,uid,ms=1800){
 const storage=env.navigator?.storage,plugins=env.Capacitor?.Plugins;
 const [estimate,device,thumbnails,registration]=await Promise.all([
  typeof storage?.estimate==="function"?bounded(()=>storage.estimate(),env,ms):null,
  typeof plugins?.KlkScreenProtection?.localStorageInfo==="function"?bounded(()=>plugins.KlkScreenProtection.localStorageInfo(),env,ms):null,
  uid&&typeof plugins?.KlkIncomingCall?.storageAvatarCache==="function"?bounded(()=>plugins.KlkIncomingCall.storageAvatarCache({uid,clear:false}),env,ms):null,
  typeof env.navigator?.serviceWorker?.getRegistration==="function"?bounded(()=>env.navigator.serviceWorker.getRegistration(),env,ms):null
 ]);
 return {origin:normalizeEstimate(estimate),device:normalizeDevice(device),thumbnails:normalizeThumbnails(thumbnails),webCleanup:!!registration?.active};
}
export function describeRecordedBackup(summary){
 if(!summary?.last||!Number.isFinite(summary.last))return "Sin copia registrada en este dispositivo.";
 const scope=summary.scope==="keys-only"?"Solo claves":summary.scope==="direct-chats"?"Chats directos":summary.scope==="selected-chat"?"Chat seleccionado":"Alcance no registrado";
 const mode=summary.backupMode==="incremental"?" (tramo incremental)":"";
 const state=summary.scope==="keys-only"?"":summary.partial===true?" · Parcial":summary.partial===false?" · Sin omisiones registradas":"";
 const destination=summary.destination==="folder"?"Carpeta autorizada":summary.destination==="drive"?"Google Drive":"No registrado";
 return "Última copia: "+new Date(summary.last).toLocaleString("es-DO")+" · "+scope+mode+state+
  " · Tamaño: "+formatBytes(summary.sizeBytes)+" · Destino: "+destination+".";
}
export async function clearObsoleteWebShells(env){
 const registration=await bounded(()=>env.navigator.serviceWorker.getRegistration(),env);
 if(!registration?.active||typeof env.MessageChannel!=="function")return null;
 return new Promise(resolve=>{
  const channel=new env.MessageChannel();let done=false;
  const finish=value=>{if(done)return;done=true;env.clearTimeout(timer);channel.port1.close();resolve(bytes(value));};
  const timer=env.setTimeout(()=>finish(null),5000);
  channel.port1.onmessage=event=>finish(event.data?.type==="klk_storage_cleanup_v1"?event.data.removed:null);
  try{registration.active.postMessage({type:"klk_storage_cleanup_v1"},[channel.port2]);}catch(_){finish(null);}
 });
}
export function mountStorageCenter(env=globalThis){
 const doc=env.document,by=id=>doc?.getElementById(id);
 const panel=by("klkStorageSettings"),refresh=by("klkStorageRefresh"),clearThumb=by("klkStorageClearThumbs"),clearWeb=by("klkStorageClearWeb"),status=by("klkStorageStatus");
 if(!panel||!refresh||!clearThumb||!clearWeb||!status)return;
 let generation=0,busy=false;
 const owner=()=>env.auth?.currentUser?.uid||null;
 const valid=(uid,e)=>owner()===uid&&generation===e;
 function showBackup(){
  const uid=owner();
  by("klkStorageBackup").textContent=uid?describeRecordedBackup(env.klkBackupScheduleSummary?.(uid)):"Inicia sesión para consultar tu copia.";
 }
 function reset(){
  by("klkStorageDevice").textContent="Sin medición.";
  by("klkStorageOrigin").textContent="Sin medición.";
  by("klkStorageCache").textContent="Sin medición.";
  by("klkStorageThumb").textContent="Sin medición.";
  status.textContent="";clearThumb.hidden=true;clearWeb.hidden=true;refresh.disabled=false;
  showBackup();
 }
 async function measure(){
  if(busy)return;
  const uid=owner(),e=generation;
  if(!uid){reset();return;}
  busy=true;refresh.disabled=true;clearThumb.disabled=true;clearWeb.disabled=true;status.textContent="Consultando el dispositivo…";
  try{
   const report=await collectStorageReport(env,uid);
   if(!valid(uid,e))return;
   by("klkStorageDevice").textContent=report.device?formatBytes(report.device.available)+" libres de "+formatBytes(report.device.total)+" en la partición de la app.":"No disponible en este dispositivo.";
   by("klkStorageOrigin").textContent=report.origin.usage!==null?formatBytes(report.origin.usage)+" usados"+(report.origin.quota!==null?" · límite estimado "+formatBytes(report.origin.quota):"")+".":"No disponible en este navegador o WebView.";
   by("klkStorageCache").textContent=report.origin.cache!==null?formatBytes(report.origin.cache)+" (incluidos en el uso local).":"El navegador no informa este desglose.";
   by("klkStorageThumb").textContent=report.thumbnails?formatBytes(report.thumbnails.size)+" · "+report.thumbnails.count+" miniaturas.":"No disponible en este dispositivo.";
   clearThumb.hidden=!report.thumbnails;clearWeb.hidden=!report.webCleanup;
   status.textContent="Medición local actualizada. No representa el consumo de la nube.";
   showBackup();
  }catch(_){if(valid(uid,e))status.textContent="No se pudo completar la medición.";}
  finally{if(valid(uid,e)){busy=false;refresh.disabled=false;clearThumb.disabled=false;clearWeb.disabled=false;}}
 }
 async function clean(kind){
  const uid=owner(),e=generation;if(!uid||busy)return;
  const message=kind==="thumbs"?"¿Liberar solo miniaturas de llamadas? Se volverán a generar; no se borrarán mensajes, claves, adjuntos ni copias.":"¿Borrar solo cachés antiguas de la interfaz? La versión activa, los chats, las claves y las copias se conservan.";
  if(!env.confirm(message)||!valid(uid,e))return;
  busy=true;refresh.disabled=true;clearThumb.disabled=true;clearWeb.disabled=true;status.textContent="Liberando caché desechable…";
  let feedback;
  try{
   if(kind==="thumbs"){
    const report=normalizeThumbnails(await bounded(()=>env.Capacitor.Plugins.KlkIncomingCall.storageAvatarCache({uid,clear:true}),env,5000));
    feedback=report?.removed!==null&&report?.removed!==undefined&&report.removedBytes!==null?"Miniaturas eliminadas: "+report.removed+" · "+formatBytes(report.removedBytes)+".":"No se pudo confirmar la limpieza.";
   }else{
    const count=await clearObsoleteWebShells(env);
    feedback=count===null?"No se pudo confirmar la limpieza.":count===0?"No había cachés antiguas.":"Cachés antiguas eliminadas: "+count+".";
   }
  }catch(_){feedback="No se pudo confirmar la limpieza.";}
  finally{if(valid(uid,e)){busy=false;refresh.disabled=false;clearThumb.disabled=false;clearWeb.disabled=false;}}
  if(valid(uid,e)){await measure();if(valid(uid,e))status.textContent=feedback;}
 }
 refresh.addEventListener("click",()=>void measure());
 clearThumb.addEventListener("click",()=>void clean("thumbs"));
 clearWeb.addEventListener("click",()=>void clean("web"));
 panel.addEventListener("toggle",()=>{if(panel.open){showBackup();void measure();}});
 env.addEventListener?.("klkBackupStatusChanged",showBackup);
 env.auth?.onAuthStateChanged(()=>{generation++;busy=false;reset();if(panel.open&&owner())void measure();});
 reset();
}
if(typeof window!=="undefined"&&window.document)mountStorageCenter(window);
