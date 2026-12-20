
(()=>{
 const $=id=>document.getElementById(id),host=$("klkBackupSchedule");if(!host)return;
 const frequency=$("klkBackupFrequency"),allChats=$("klkBackupAllChats"),choose=$("klkBackupChooseFolder"),authorize=$("klkBackupAuthorizeDrive"),include=$("klkBackupIncludeChat"),consent=$("klkBackupConsent"),save=$("klkBackupScheduleSave"),now=$("klkBackupScheduleNow"),secret=$("klkRecoverySecret"),repeat=$("klkRecoveryConfirm");
 const cap=window.Capacitor,isNative=!!cap?.isNativePlatform?.(),native=()=>cap.registerPlugin?cap.registerPlugin("KlkScreenProtection"):cap.Plugins?.KlkScreenProtection;
 $("klkBackupScheduleNative").hidden=!isNative;choose.hidden=!isNative;authorize.hidden=isNative;include.disabled=!isNative;$("klkBackupDriveConfig").hidden=isNative;
 const owner=()=>window.auth?.currentUser?.uid||"",unlocked=()=>getComputedStyle($("biometricLock")).display==="none";
 const status=s=>{$("klkBackupScheduleStatus").textContent=s;};
 include.addEventListener("change",sync);
 const ready=uid=>!!uid&&owner()===uid&&unlocked()&&!document.hidden&&navigator.onLine&&window.klkShareProfileReady===uid;
 let databasePromise,active=null,epoch=0,authGeneration=0,busy=false,retryAfter=0,folderDraft="",loadedUid="";
 const mod=()=>import("./klk-backup-schedule.mjs");
 function database(){
  if(!databasePromise)databasePromise=new Promise((resolve,reject)=>{
   const r=indexedDB.open("klk-backup-schedule-v1",1);
   r.onupgradeneeded=()=>{r.result.createObjectStore("schedule");};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error("No se pudo abrir el almacén protegido."));r.onblocked=()=>reject(Error("Cierra otras pestañas de KLK."));
  }).catch(e=>{databasePromise=null;throw e;});return databasePromise;
 }
 async function get(uid){const db=await database();return new Promise((res,rej)=>{const r=db.transaction("schedule","readonly").objectStore("schedule").get(uid);r.onsuccess=()=>res(r.result||null);r.onerror=()=>rej(r.error);});}
 async function put(uid,value){const db=await database();return new Promise((res,rej)=>{const tx=db.transaction("schedule","readwrite"),store=tx.objectStore("schedule");if(value)store.put(value,uid);else store.delete(uid);tx.oncomplete=res;tx.onabort=tx.onerror=()=>rej(Error("No se pudo guardar la programación."));});}
 async function markSuccess(uid,record,last){
  const db=await database();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction("schedule","readwrite"),store=tx.objectStore("schedule"),r=store.get(uid);let updated=null;
   r.onsuccess=()=>{const latest=r.result;if(!latest||latest.id!==record.id)return;updated={...latest,last:Math.max(latest.last||0,last)};store.put(updated,uid);};
   tx.oncomplete=()=>resolve(updated);tx.onerror=tx.onabort=()=>reject(Error("No se pudo actualizar la fecha de respaldo."));
  });
 }
 async function protect(uid,password){
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]),iv=crypto.getRandomValues(new Uint8Array(12)),plain=new TextEncoder().encode(password);
  try{return {key,iv,ciphertext:await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode(uid)},key,plain)};}finally{plain.fill(0);}
 }
 async function reveal(uid,record){
  const plain=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:record.iv,additionalData:new TextEncoder().encode(uid)},record.key,record.ciphertext));try{return new TextDecoder().decode(plain);}finally{plain.fill(0);}
 }
 function guard(uid,e){if(!ready(uid)||epoch!==e)throw Error("La copia se pausó por cambio de sesión, bloqueo o conexión.");}
 function ui(){
  frequency.value=active?.frequency||"off";consent.checked=!!active?.vault;include.checked=isNative&&(active?!!active.chat:true);allChats.checked=isNative&&(active?active.chat?.mode==="all":true);
  folderDraft=active?.folder||"";
  $("klkBackupFolderStatus").textContent=isNative?(folderDraft?"Carpeta autorizada.":"Selecciona una carpeta."):"Google Drive requiere autorización vigente.";
  showLast();sync();
 }
 function sync(){for(const b of [choose,authorize,save,now,frequency,consent])b.disabled=busy;now.disabled=busy||!owner()||loadedUid!==owner();include.disabled=busy||!isNative;allChats.disabled=busy||!isNative||!include.checked;}
 function showLast(){
  const el=$("klkBackupScheduleLast");
  if(!active){el.textContent="Última copia: ninguna registrada en esta programación.";return;}
  const snapshot=active;
  void mod().then(m=>{if(active!==snapshot)return;const next=m.nextDue(snapshot.last||0,snapshot.frequency);el.textContent="Última copia: "+(snapshot.last?new Date(snapshot.last).toLocaleString():"ninguna")+(snapshot.frequency==="manual"?" · Solo manual":" · Próxima: "+(next>0?new Date(next).toLocaleString():"pendiente"));});
 }
 window.auth?.onAuthStateChanged(async user=>{
  epoch++;const generation=++authGeneration;active=null;loadedUid="";folderDraft="";retryAfter=0;ui();
  if(!user)return;
  try{const result=await get(user.uid);if(authGeneration!==generation||owner()!==user.uid)return;active=result;loadedUid=user.uid;ui();void tick();}catch{status("No se pudo cargar la programación.");}
 });
 new MutationObserver(()=>{if(!unlocked())epoch++;}).observe($("biometricLock"),{attributes:true,attributeFilter:["style","class"]});
 choose.onclick=async()=>{if(busy)return;const uid=owner();if(!uid||!unlocked())return;busy=true;sync();try{const r=await native().chooseBackupFolder();if(owner()===uid&&unlocked()&&r.selected){folderDraft=r.uri;$("klkBackupFolderStatus").textContent="Carpeta seleccionada. Guarda la frecuencia para activarla.";}}catch(e){status(e.message);}finally{busy=false;sync();}};
 authorize.onclick=async()=>{const uid=owner();if(busy||!uid||!unlocked())return;busy=true;sync();try{await window.klkScheduledRecovery.authorize(uid);if(owner()===uid){retryAfter=0;status("Drive autorizado para esta sesión.");}}catch(e){status(e.message);}finally{busy=false;sync();void tick();}};
 save.onclick=async()=>{
  if(busy)return;const uid=owner(),e=epoch;if(!uid||loadedUid!==uid||!unlocked())return;
  busy=true;sync();try{
   const f=frequency.value;
   if(f==="off"){await put(uid,null);if(owner()===uid){active=null;ui();status("Programación desactivada. Frase local eliminada; tus copias anteriores se conservan.");}return;}
   if(!["manual","day","week","month"].includes(f)||!consent.checked)throw Error("Selecciona una frecuencia y autoriza la protección local de la frase.");
   if(isNative&&!folderDraft)throw Error("Elige un destino para las copias.");
   const selection=include.checked&&isNative?(allChats.checked?{mode:"all",withMedia:true,date:""}:{...window.klkScheduledArchive.selection(),mode:"single"}):null;
   if(selection?.mode==="single"&&(!selection.cid||!selection.name))throw Error("Selecciona un chat en Archivo cifrado de un chat antes de activar esta opción.");
   let vault=active?.vault;
   if(secret.value||!vault){const p=secret.value;if(p.length<16||p.length>256||p!==repeat.value)throw Error("Escribe y confirma la frase de recuperación de arriba.");vault=await protect(uid,p);}
   if(owner()!==uid||e!==epoch||!unlocked())throw Error("La sesión cambió.");
   const record={id:crypto.randomUUID(),frequency:f,vault,folder:folderDraft,chat:selection,last:0};
   await put(uid,record);if(owner()===uid&&e===epoch){active=record;retryAfter=0;ui();host.open=false;$("klkBackupProtection").open=false;status("Configuración guardada. Pulsa Guardar copia cuando quieras crear un respaldo.");}
  }catch(err){if(owner()===uid)status(err.message);}finally{secret.value=repeat.value="";busy=false;sync();void tick();}
 };
 async function perform(uid,e,record){
  guard(uid,e);
  if(!isNative&&!window.klkScheduledRecovery.hasToken(uid))throw Error("Autoriza Google Drive para continuar las copias.");
  const password=await reveal(uid,record.vault);guard(uid,e);
  const raw=await window.klkScheduledRecovery.export(uid,password);guard(uid,e);
  let chat=null,fullBackup=null;
  if(record.chat){
   const [{chatArchiveToFullBackupItems,chatsToFullBackupItems},{sealFullBackup}]=await Promise.all([
    import("./klk-full-backup-chat-items.mjs"),
    import("./klk-full-backup-format.mjs")
   ]);
   guard(uid,e);
   let items;
   if(record.chat.mode==="all"){
    const result=await window.klkScheduledArchive.buildAll(uid,password,record.chat,()=>guard(uid,e));guard(uid,e);
    items=chatsToFullBackupItems({chats:result.chats});
   }else{
    chat=await window.klkScheduledArchive.build(uid,password,record.chat,()=>guard(uid,e));guard(uid,e);
    items=chatArchiveToFullBackupItems({conversationId:record.chat.cid,chat,omitted:chat.omitted,failed:chat.failed});
   }
   const envelope=await sealFullBackup({uid,password,items});guard(uid,e);
   fullBackup=JSON.stringify(envelope);
  }
  const stamp=new Date().toISOString().replace(/[:.]/g,"-")+"-"+crypto.randomUUID();
  if(isNative){
   if(fullBackup){
    if(chat)await native().writeScheduledBackup({folder:record.folder,name:"klk-chat-"+stamp+".json",content:chat.raw});
    await native().writeScheduledBackup({folder:record.folder,name:"klk-full-backup-"+stamp+".json",content:fullBackup});guard(uid,e);
   }
   await native().writeScheduledBackup({folder:record.folder,name:"klk-claves-"+stamp+".json",content:raw});
  }else await window.klkScheduledRecovery.upload(uid,raw);
  guard(uid,e);
  const updated=await markSuccess(uid,record,Date.now());guard(uid,e);
  if(!updated){active=await get(uid);guard(uid,e);ui();status("La programación cambió; la copia creada se conserva.");return;}
  active=updated;showLast();status("Copia cifrada guardada. Se conservaron las copias anteriores.");
 }
 async function tick(force=false){
  const uid=owner(),e=epoch,record=active;if(busy||!record||loadedUid!==uid||!ready(uid)||(!force&&Date.now()<retryAfter))return;
  const m=await mod();if(!force&&!m.due(record.last,record.frequency))return;
  if(busy||record!==active||!ready(uid)||epoch!==e)return;
  busy=true;sync();status("Actualizando respaldo cifrado…");
  try{
   if(navigator.locks?.request)await navigator.locks.request("klk-backup-"+uid,{ifAvailable:true},async lock=>{if(!lock)return;const latest=await get(uid);guard(uid,e);if(!latest)return;if(!force&&!m.due(latest.last,latest.frequency)){active=latest;showLast();return;}await perform(uid,e,latest);});
   else {const latest=await get(uid);guard(uid,e);if(!latest){active=null;ui();return;}if(force||m.due(latest.last,latest.frequency))await perform(uid,e,latest);else {active=latest;showLast();}}
   retryAfter=0;
  }catch(err){retryAfter=Date.now()+15*60*1000;if(owner()===uid)status(err.message+" La última copia válida se conserva.");}
  finally{busy=false;sync();}
 }
 now.onclick=()=>{
  if(busy)return;
  if(!active){
   host.open=true;$("klkBackupProtection").open=true;
   if(frequency.value==="off")frequency.value="manual";
   status("Configura el destino y la frase de recuperación una sola vez; después pulsa Guardar copia.");
   return;
  }
  if(!isNative&&!window.klkScheduledRecovery.hasToken(owner())){host.open=true;status("Autoriza Google Drive para guardar la copia.");return;}
  if(!ready(owner())){status("Abre y desbloquea KLK con conexión para guardar una copia.");return;}
  void tick(true);
 };
 $("klkBackupRestoreOptions").addEventListener("toggle",()=>{if($("klkBackupRestoreOptions").open){$("klkBackupProtection").open=true;}else{$("klkArchiveSection").open=false;}});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)void tick();});
 window.addEventListener("online",()=>void tick());
 setInterval(()=>void tick(),60000);
 sync();
})();
