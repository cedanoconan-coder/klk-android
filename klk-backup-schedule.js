
(()=>{
 const $=id=>document.getElementById(id),host=$("klkBackupSchedule");if(!host)return;
 const frequency=$("klkBackupFrequency"),scope=$("klkBackupScope"),setup=$("klkBackupSetup"),authorize=$("klkBackupAuthorizeDrive"),consent=$("klkBackupConsent"),save=$("klkBackupScheduleSave"),now=$("klkBackupScheduleNow"),secret=$("klkBackupPhrase"),repeat=$("klkBackupPhraseConfirm"),incremental=$("klkBackupIncremental"),fullNow=$("klkBackupFullNow");
 const cap=window.Capacitor,isNative=!!cap?.isNativePlatform?.(),native=()=>cap.registerPlugin?cap.registerPlugin("KlkScreenProtection"):cap.Plugins?.KlkScreenProtection;
 const cloud=()=>cap.registerPlugin?cap.registerPlugin("KlkDriveBackup"):cap.Plugins?.KlkDriveBackup,disconnect=$("klkBackupDisconnectDrive");
 $("klkBackupScheduleNative").hidden=!isNative;authorize.hidden=false;scope.disabled=!isNative;$("klkCloudDisclosure").hidden=!isNative;
 $("klkCloudStatus").hidden=$("klkCloudDetail").hidden=!isNative;
 if(isNative){
  const withoutFiles=document.createElement("option");
  withoutFiles.value="messages";
  withoutFiles.textContent="Claves y chats directos, sin archivos";
  scope.add(withoutFiles,1);
 }
 if(isNative)$("klkBackupScopeNote").textContent="Un archivo cifrado con claves y hasta 250 chats directos. Se aplican límites de tamaño y de 10.000 elementos por copia, incluidos mensajes y partes de archivos. No incluye grupos ni mensajes temporales.";
 if(!isNative)$("klkBackupScopeNote").textContent="En el navegador, las copias de Drive respaldan solo las claves; no incluyen las conversaciones ni los archivos."
 const owner=()=>window.auth?.currentUser?.uid||"",unlocked=()=>getComputedStyle($("biometricLock")).display==="none";
 const scheduleStatus=$("klkBackupScheduleStatus");
 const saveStatus=document.createElement("p");
 saveStatus.className="hint";
 saveStatus.hidden=true;
 saveStatus.setAttribute("aria-hidden","true");
 save.after(saveStatus);
 let showSaveStatus=false;
 const status=message=>{
  scheduleStatus.textContent=message;
  saveStatus.textContent=showSaveStatus?message:"";
  saveStatus.hidden=!saveStatus.textContent;
 };
 frequency.addEventListener("change",sync);
 scope.addEventListener("change",()=>{sync();if(scope.value==="single"&&isNative){$("klkBackupRestorePanel").open=true;$("klkBackupAdvanced").open=true;$("klkArchiveSection").open=true;status("Selecciona el chat en Opciones avanzadas antes de guardar.");}});
 const ready=uid=>!!uid&&owner()===uid&&unlocked()&&!document.hidden&&navigator.onLine&&window.klkShareProfileReady===uid;
 const AUTO_BACKUP_FOLDER="klk-auto-downloads-v1";
 let databasePromise,active=null,epoch=0,authGeneration=0,busy=false,retryAfter=0,loadedUid="",cloudAccount="",cloudLoading=isNative,cloudError=false,cloudEpoch=0;
 const mod=()=>import("./klk-backup-schedule.mjs");
 function database(){
  if(!databasePromise)databasePromise=new Promise((resolve,reject)=>{
   const r=indexedDB.open("klk-backup-schedule-v1",1);
   r.onupgradeneeded=()=>{r.result.createObjectStore("schedule");};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error("No se pudo abrir el almacén protegido."));r.onblocked=()=>reject(Error("Cierra otras pestañas de KLK."));
  }).catch(e=>{databasePromise=null;throw e;});return databasePromise;
 }
 async function get(uid){const db=await database();return new Promise((res,rej)=>{const r=db.transaction("schedule","readonly").objectStore("schedule").get(uid);r.onsuccess=()=>res(r.result||null);r.onerror=()=>rej(r.error);});}
 async function put(uid,value){const db=await database();return new Promise((res,rej)=>{const tx=db.transaction("schedule","readwrite"),store=tx.objectStore("schedule");if(value)store.put(value,uid);else store.delete(uid);tx.oncomplete=res;tx.onabort=tx.onerror=()=>rej(Error("No se pudo guardar la programación."));});}
 async function markSuccess(uid,record,last,outcome,nextCheckpoints){
  const db=await database();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction("schedule","readwrite"),store=tx.objectStore("schedule"),r=store.get(uid);let updated=null;
   r.onsuccess=()=>{const latest=r.result;if(!latest||latest.id!==record.id)return;if((latest.last||0)>last){updated=latest;return;}updated={...latest,last,lastOutcome:outcome,verifiedConfigId:record.id,lastAttemptFailed:false,folder:isNative?AUTO_BACKUP_FOLDER:latest.folder};if(outcome.cloud?.state==="verified")updated.lastCloud={account:outcome.cloud.account,at:last,sizeBytes:outcome.cloud.sizeBytes,configId:record.id};
   if(outcome.cloud)updated.checkpoints=null;
   else if(nextCheckpoints!==undefined)updated.checkpoints=nextCheckpoints;else if(isNative&&latest.folder!==AUTO_BACKUP_FOLDER)updated.checkpoints=null;if(outcome.scope!=="keys-only"&&!outcome.partial&&outcome.backupMode!=="incremental")updated.lastNoOmissions=last;store.put(updated,uid);};
   tx.oncomplete=()=>resolve(updated);tx.onerror=tx.onabort=()=>reject(Error("No se pudo actualizar la fecha de respaldo."));
  });
 }
 async function markFailure(uid,record){
  const db=await database();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction("schedule","readwrite"),store=tx.objectStore("schedule"),r=store.get(uid);let updated=null;
   r.onsuccess=()=>{const latest=r.result;if(!latest||latest.id!==record.id||(latest.last||0)>(record.last||0))return;updated={...latest,lastAttemptFailed:true};store.put(updated,uid);};
   tx.oncomplete=()=>resolve(updated);tx.onerror=tx.onabort=()=>reject(Error("No se pudo guardar el estado del respaldo."));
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
 async function refreshCloud(uid=owner()){
  if(!isNative||!uid||owner()!==uid)return;
  const generation=++cloudEpoch;cloudLoading=true;sync();
  try{const result=await cloud().getLink({uid});if(owner()!==uid||generation!==cloudEpoch)return;cloudAccount=typeof result.account==="string"?result.account:"";cloudError=false;}
  catch{if(owner()!==uid||generation!==cloudEpoch)return;cloudAccount="";cloudError=true;}
  finally{if(owner()===uid&&generation===cloudEpoch){cloudLoading=false;sync();}}
 }
 window.addEventListener("klkDriveLinkChanged",()=>{if(isNative)void refreshCloud();});
 function ui(){
  frequency.value=active?.frequency||"manual";consent.checked=!!active?.vault;scope.value=isNative?(active?(active.chat?.mode==="all"?(active.chat.withMedia===false?"messages":"all"):active.chat?"single":"keys"):"all"):"keys";
  incremental.checked=!!active?.incremental;setup.open=false;$("klkBackupTechnical").open=false;
  $("klkBackupPhraseHint").textContent=active?.vault?"Ya tienes una frase protegida. Deja los campos vacíos para conservarla.":"Guarda la frase fuera del teléfono. KLK no puede recuperarla si la pierdes.";
  $("klkBackupFolderStatus").textContent=isNative?"Destino automático: Descargas / KLK Respaldos.":"Google Drive requiere autorización vigente.";
  const fLabels={manual:"Manual",day:"Diaria",week:"Semanal",month:"Mensual"};
  $("klkBackupConfigSummary").textContent=active?(fLabels[active.frequency]||"Manual")+" · "+(isNative?"KLK Respaldos":"Google Drive"):"Sin configurar";
  showLast();sync();
 }
 function renderActivation(){
  void mod().then(m=>{
   const state=m.backupActivationState(active,{loading:!!owner()&&loadedUid!==owner(),native:isNative,authorized:isNative||!!window.klkScheduledRecovery?.hasToken(owner())});
   const badge=$("klkBackupActivation");badge.textContent=state.label;badge.dataset.state=state.state;
   $("klkBackupActivationDetail").textContent=state.detail;
   if(isNative){const state=m.cloudBackupState(active,{account:cloudAccount,loading:cloudLoading,error:cloudError});const badge=$("klkCloudStatus");badge.textContent=state.label;badge.dataset.state=state.state;$("klkCloudDetail").textContent=state.detail;}
  });
 }
 function sync(){renderActivation();const loading=!!owner()&&loadedUid!==owner();for(const b of [authorize,save,now,frequency,consent,secret,repeat])b.disabled=busy||loading;scope.disabled=busy||loading||!isNative;incremental.disabled=busy||loading||!isNative||!["all","messages"].includes(scope.value)||!!cloudAccount;$("klkBackupIncrementalOption").hidden=!isNative||!["all","messages"].includes(scope.value)||!!cloudAccount;fullNow.hidden=!active?.incremental||!!cloudAccount;fullNow.disabled=busy||loading;if(isNative){authorize.disabled=busy||loading||cloudLoading;authorize.textContent=cloudAccount?"Cambiar cuenta de Google Drive":"Conectar Google Drive";disconnect.hidden=!cloudAccount;disconnect.disabled=busy||loading||cloudLoading;}
 now.textContent="Guardar copia ahora";save.textContent=frequency.value==="off"?"Desactivar copias":"Guardar y crear copia";}
 // Expose only the active account's non-secret, locally recorded backup metadata.
 window.klkBackupScheduleSummary=uid=>{
  if(!uid||owner()!==uid||loadedUid!==uid||!active)return null;
  const outcome=active.lastOutcome||{};
  return {last:Number.isFinite(active.last)&&active.last>0?active.last:null,
   scope:outcome.scope==="keys-only"?"keys-only":outcome.scope==="direct-chats"?"direct-chats":outcome.scope==="selected-chat"?"selected-chat":null,
   partial:typeof outcome.partial==="boolean"?outcome.partial:null,
   backupMode:outcome.backupMode==="incremental"?"incremental":outcome.backupMode==="full"?"full":null,
   sizeBytes:Number.isSafeInteger(outcome.sizeBytes)&&outcome.sizeBytes>0?outcome.sizeBytes:null,
   destination:outcome.destination==="folder"||outcome.destination==="drive"?outcome.destination:null,
   lastNoOmissions:Number.isFinite(active.lastNoOmissions)&&active.lastNoOmissions>0?active.lastNoOmissions:null};
 };
 function showLast(){
  const el=$("klkBackupScheduleLast"),coverage=$("klkBackupCoverage"),detail=$("klkBackupOutcomeDetail");
  const offered=isNative?"Chats directos y archivos disponibles. No incluye grupos.":"En el navegador se respaldan solo las claves.";
  if(!active?.last){el.textContent="Sin copia registrada en este dispositivo.";coverage.textContent=active?(active.chat?.mode==="single"?"Chat seleccionado.":active.chat?offered:"Solo claves; no incluye conversaciones."):offered;detail.textContent="";window.dispatchEvent(new Event("klkBackupStatusChanged"));return;}
  const snapshot=active;
  void mod().then(m=>{if(active!==snapshot)return;const next=m.nextDue(snapshot.last||0,snapshot.frequency),outcome=snapshot.lastOutcome,bytes=outcome?.sizeBytes;
   el.textContent="Última copia guardada: "+new Date(snapshot.last).toLocaleString()+(Number.isSafeInteger(bytes)&&bytes>0?" · "+(bytes/1048576).toLocaleString(undefined,{maximumFractionDigits:2,minimumFractionDigits:bytes<1048576?2:0})+" MB":"");
   coverage.textContent=!outcome?"Cobertura no registrada.":outcome.scope==="keys-only"?"Solo claves; no incluye conversaciones.":(outcome.partial?"Copia parcial. ": "")+(outcome.backupMode==="incremental"?"Copia incremental; conserva la base. ": "")+(outcome.scope==="selected-chat"?"Chat seleccionado.":"Chats directos y archivos disponibles.")+" No incluye grupos.";
   detail.textContent=m.describeBackupOutcome(outcome)+(snapshot.lastNoOmissions?" · Último respaldo de chats sin omisiones registradas: "+new Date(snapshot.lastNoOmissions).toLocaleString():"")+(snapshot.frequency==="manual"?" · Frecuencia: manual":" · Próxima: "+(next>0&&Number.isFinite(next)?new Date(next).toLocaleString():"pendiente"));
   window.dispatchEvent(new Event("klkBackupStatusChanged"));
  });
 }
 $("klkRecoverySettings").addEventListener("toggle",()=>{if(!$("klkRecoverySettings").open){setup.open=false;$("klkBackupTechnical").open=false;$("klkBackupRestorePanel").open=false;secret.value=repeat.value="";}});
 setup.addEventListener("toggle",()=>{if(!setup.open){$("klkBackupTechnical").open=false;secret.value=repeat.value="";}});
 window.auth?.onAuthStateChanged(async user=>{
  epoch++;const generation=++authGeneration;active=null;loadedUid="";retryAfter=0;cloudEpoch++;cloudAccount="";cloudError=false;cloudLoading=isNative&&!!user;secret.value=repeat.value="";status("");ui();
  if(!user)return;
  try{const result=await get(user.uid);if(authGeneration!==generation||owner()!==user.uid)return;active=result;loadedUid=user.uid;ui();if(isNative)await refreshCloud(user.uid);void tick();}catch{status("No se pudo cargar la programación.");}
 });
 new MutationObserver(()=>{if(!unlocked()){epoch++;secret.value=repeat.value="";}}).observe($("biometricLock"),{attributes:true,attributeFilter:["style","class"]});
 authorize.onclick=async()=>{
  const uid=owner();if(busy||!uid||!unlocked())return;
  busy=true;sync();
  try{
   if(isNative){const result=await cloud().connect({uid});if(owner()===uid){cloudAccount=result.account||"";cloudLoading=false;cloudError=false;retryAfter=0;status("Google Drive conectado. Guarda una copia para confirmar la sincronización.");window.dispatchEvent(new Event("klkDriveLinkChanged"));}}
   else{await window.klkScheduledRecovery.authorize(uid);if(owner()===uid){retryAfter=0;status("Drive autorizado para esta sesión.");}}
  }catch(e){if(owner()===uid)status(e.message||"No se pudo conectar Google Drive.");}
  finally{busy=false;sync();if(!isNative)void tick();}
 };
 disconnect.onclick=async()=>{
  const uid=owner();if(!isNative||busy||!uid||!unlocked()||!cloudAccount)return;
  if(!window.confirm("¿Desconectar Google Drive? Las copias de Drive y del teléfono se conservarán. Las nuevas copias serán locales."))return;
  busy=true;sync();try{await cloud().disconnect({uid});if(owner()===uid){cloudAccount="";cloudError=false;status("Drive desconectado. Las copias anteriores se conservan.");window.dispatchEvent(new Event("klkDriveLinkChanged"));}}
  catch(e){if(owner()===uid)status(e.message||"No se pudo desconectar Drive.");}finally{busy=false;sync();}
 };
 save.onclick=async()=>{
  if(busy)return;showSaveStatus=true;const uid=owner(),e=epoch;if(!uid||loadedUid!==uid||!unlocked()){status("Inicia sesión, desbloquea KLK y espera que se cargue la configuración.");return;}
  busy=true;sync();status("Guardando configuración…");let create=false;try{
   const f=frequency.value;
   if(f==="off"){await put(uid,null);if(owner()===uid){active=null;ui();status("Programación desactivada. Frase local eliminada; tus copias anteriores se conservan.");}return;}
   if(!["manual","day","week","month"].includes(f)||!consent.checked)throw Error("Confirma la protección local de la frase para guardar copias.");
   if(!ready(uid))throw Error("Abre KLK, desbloquéala y conéctate a internet para guardar la primera copia.");
   if(!isNative&&!window.klkScheduledRecovery.hasToken(uid))throw Error("Conecta Google Drive antes de guardar.");
   const selection=isNative?(["all","messages"].includes(scope.value)?{mode:"all",withMedia:scope.value==="all",date:""}:scope.value==="single"?{...window.klkScheduledArchive.selection(),mode:"single"}:null):null;
   if(selection?.mode==="single"&&(!selection.cid||!selection.name))throw Error("Selecciona un chat en Archivo cifrado de un chat antes de activar esta opción.");
   let vault=active?.vault;
   if(secret.value||!vault){const p=secret.value;if(p.length<16||p.length>256)throw Error("Escribe una frase de recuperación de 16 a 256 caracteres.");if(p!==repeat.value)throw Error("Las frases no coinciden. Escribe la misma frase en los dos campos.");vault=await protect(uid,p);}
   if(owner()!==uid||e!==epoch||!unlocked())throw Error("La sesión cambió.");
   const incrementalEnabled=isNative&&!cloudAccount&&selection?.mode==="all"&&incremental.checked;
   const keepCheckpoints=incrementalEnabled&&active?.incremental&&active.folder===AUTO_BACKUP_FOLDER&&active.vault===vault&&active.chat?.withMedia===selection?.withMedia;
   const record={id:crypto.randomUUID(),frequency:f,vault,folder:isNative?AUTO_BACKUP_FOLDER:"",verifiedConfigId:null,lastAttemptFailed:false,chat:selection,incremental:incrementalEnabled,checkpoints:keepCheckpoints?active.checkpoints??null:null,last:active?.last||0,lastOutcome:active?.lastOutcome||null,lastNoOmissions:active?.lastNoOmissions||0,lastCloud:active?.lastCloud||null};
   await put(uid,record);if(owner()===uid&&e===epoch){active=record;retryAfter=0;ui();create=true;status("Configuración guardada. Preparando copia…");}
  }catch(err){if(owner()===uid)status(err?.message||"No se pudo guardar la configuración del respaldo.");}finally{secret.value=repeat.value="";busy=false;sync();if(create){if(ready(uid))void tick(true);else status("Configuración guardada. Abre KLK, desbloquéala y conéctate a internet para crear la copia.");}}
 };
 async function perform(uid,e,record,forceFull=false){
  guard(uid,e);
  if(isNative){await refreshCloud(uid);guard(uid,e);}
  const driveAccount=isNative?cloudAccount:"",driveUnavailable=isNative&&cloudError;
  if(!isNative&&!window.klkScheduledRecovery.hasToken(uid))throw Error("Autoriza Google Drive para continuar las copias.");
  const password=await reveal(uid,record.vault);guard(uid,e);
  let chat=null,fullBackup=null,outcome={scope:"keys-only",partial:false},nextCheckpoints;
  if(record.chat){
   const [{chatArchiveToFullBackupItems,chatsToFullBackupItems,summarizeChatBackup},{sealFullBackup,openFullBackup}]=await Promise.all([
    import("./klk-full-backup-chat-items.mjs"),
    import("./klk-full-backup-format.mjs")
   ]);
   guard(uid,e);
   let items;
   if(record.chat.mode==="all"){
    const {checkpointMap}=await import("./klk-backup-incremental.mjs");guard(uid,e);
    const useIncremental=!!(record.incremental&&!forceFull&&(!isNative||record.folder===AUTO_BACKUP_FOLDER)&&checkpointMap(record.checkpoints)&&!driveAccount&&!driveUnavailable);
    const result=await window.klkScheduledArchive.buildAll(uid,password,{...record.chat,checkpoints:useIncremental?record.checkpoints:null},()=>guard(uid,e));guard(uid,e);
    items=chatsToFullBackupItems({chats:result.chats,backupMode:useIncremental?"incremental":"full"});
    if(record.incremental&&!driveAccount&&!driveUnavailable&&result.checkpointReady&&checkpointMap(result.checkpoints))nextCheckpoints=result.checkpoints;
   }else{
    chat=await window.klkScheduledArchive.build(uid,password,record.chat,()=>guard(uid,e));guard(uid,e);
    items=chatArchiveToFullBackupItems({conversationId:record.chat.cid,chat,omitted:chat.omitted,failed:chat.failed});
   }
   const envelope=await sealFullBackup({uid,password,items});guard(uid,e);
   fullBackup=JSON.stringify(envelope);
   const opened=await openFullBackup({envelope,uid,password});guard(uid,e);
   outcome=summarizeChatBackup(opened.items,uid);guard(uid,e);
  }
  // Capture keys after decrypting the archive, in case preparation imported additional keys.
  const raw=await window.klkScheduledRecovery.export(uid,password);guard(uid,e);
  const stamp=new Date().toISOString().replace(/[:.]/g,"-")+"-"+crypto.randomUUID();
  if(isNative){
   const writeVerified=async(name,content)=>{
    guard(uid,e);
    const result=await native().writeScheduledBackup({uid,folder:AUTO_BACKUP_FOLDER,name,content});
    guard(uid,e);
    if(result?.saved!==true||result.verified!==true||result.folder!==AUTO_BACKUP_FOLDER)throw Error("No se pudo comprobar la copia en KLK Respaldos. Revisa la versión y el espacio del teléfono.");
    outcome={...outcome,destination:"folder",sizeBytes:Number.isSafeInteger(result.sizeBytes)&&result.sizeBytes>0?result.sizeBytes:null};
    if(driveAccount){
     try{
      status("Copia local verificada. Sincronizando Google Drive…");
      const remote=await cloud().upload({uid,account:driveAccount,name,content});
      guard(uid,e);
      if(remote?.verified!==true||remote.account!==driveAccount||!Number.isSafeInteger(remote.sizeBytes)||remote.sizeBytes!==new TextEncoder().encode(content).byteLength||!remote.id)throw Error("Drive no confirmó el archivo.");
      outcome={...outcome,cloud:{state:"verified",account:driveAccount,sizeBytes:remote.sizeBytes}};
     }catch(error){guard(uid,e);outcome={...outcome,cloud:{state:"failed",account:driveAccount}};}
    }else if(driveUnavailable)outcome={...outcome,cloud:{state:"failed",account:""}};
   };
   if(fullBackup){
    const {sealRecoveryBundle,openRecoveryBundle}=await import("./klk-recovery-bundle.mjs");guard(uid,e);
    const bundle=await sealRecoveryBundle({uid,password,keys:raw,history:fullBackup});guard(uid,e);
    const checked=await openRecoveryBundle({raw:bundle,uid,password});guard(uid,e);
    if(checked.keys!==raw||checked.history!==fullBackup)throw Error("No se pudo verificar el respaldo único.");
    await writeVerified("klk-respaldo-"+(outcome.partial?"partial-":"")+(outcome.backupMode==="incremental"?"incremental-":"")+stamp+".json",bundle);
   }else await writeVerified("klk-claves-"+stamp+".json",raw);
  }else {const result=await window.klkScheduledRecovery.upload(uid,raw);outcome={...outcome,destination:"drive",sizeBytes:Number.isSafeInteger(result?.sizeBytes)&&result.sizeBytes>0?result.sizeBytes:null};}
  guard(uid,e);
  const updated=await markSuccess(uid,record,Date.now(),outcome,nextCheckpoints);guard(uid,e);
  if(!updated){active=await get(uid);guard(uid,e);ui();status("La programación cambió; la copia creada se conserva.");return;}
  active=updated;showLast();guard(uid,e);status((outcome.partial?"Copia parcial guardada y verificada.":"Copia guardada y verificada.")+(outcome.cloud?.state==="verified"?" Google Drive sincronizado.":outcome.cloud?.state==="failed"?" Copia local segura; Google Drive no confirmó la sincronización. Vuelve a conectar o pulsa Guardar copia ahora.":"")+(record.incremental&&!driveAccount&&!driveUnavailable&&nextCheckpoints===undefined?" No se avanzó el respaldo incremental; se reintentará desde la base anterior.":"")+" Se conservaron las copias anteriores.");
 }
 async function tick(force=false,forceFull=false){
  const uid=owner(),e=epoch,record=active;if(busy||!record||loadedUid!==uid||!ready(uid)||(!force&&Date.now()<retryAfter))return;
  const m=await mod();if(!force&&!m.due(record.last,record.frequency))return;
  if(busy||record!==active||!ready(uid)||epoch!==e)return;
  let attempted=null;busy=true;sync();status("Actualizando respaldo cifrado…");
  try{
   if(navigator.locks?.request)await navigator.locks.request("klk-backup-"+uid,{ifAvailable:true},async lock=>{if(!lock){if(force)status("Ya hay otra copia en curso. Espera a que termine.");return;}const latest=await get(uid);guard(uid,e);if(!latest)return;if(!force&&!m.due(latest.last,latest.frequency)){active=latest;showLast();return;}attempted=latest;await perform(uid,e,latest,forceFull);});
   else {const latest=await get(uid);guard(uid,e);if(!latest){active=null;ui();return;}if(force||m.due(latest.last,latest.frequency)){attempted=latest;await perform(uid,e,latest,forceFull);}else {active=latest;showLast();}}
   retryAfter=0;
  }catch(err){
   retryAfter=Date.now()+15*60*1000;
   if(owner()===uid&&epoch===e){
    if(attempted)try{const failed=await markFailure(uid,attempted);if(failed&&owner()===uid&&epoch===e)active=failed;}catch(_){}
    if(owner()===uid&&epoch===e)status(err.message+(active?.last?" La última copia válida se conserva.":" Aún no hay una copia verificada."));
   }
  }
  finally{busy=false;sync();}
 }
 now.onclick=()=>{if(!active){setup.open=true;status(isNative?"Configura la frecuencia y la frase para guardar la primera copia. KLK creará su carpeta.":"Conecta Drive y configura la frase.");frequency.focus();return;}if(!ready(owner())){status("Abre KLK, desbloquéala y conéctate a internet para guardar la copia.");return;}void tick(true);};
 fullNow.onclick=()=>{if(!active?.incremental||!ready(owner())){status("Abre KLK, desbloquéala y conéctate a internet para guardar la copia.");return;}void tick(true,true);};
 document.addEventListener("visibilitychange",()=>{renderActivation();if(!document.hidden){if(isNative&&!busy)void refreshCloud();void tick();}});
 window.addEventListener("online",()=>{renderActivation();void tick();});
 setInterval(()=>{renderActivation();if(isNative&&cloudError&&!busy&&ready(owner()))void refreshCloud();void tick();},60000);
 sync();
})();
