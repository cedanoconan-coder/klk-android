/* Encrypted room-key recovery, independent of settings-only backup. */
(()=>{
 "use strict";
 const $=id=>document.getElementById(id);
 const secret=$("klkRecoverySecret"),repeat=$("klkRecoveryConfirm"),file=$("klkRecoveryImportFile"),feedback=$("klkRecoveryFeedback");
 if(!secret||!feedback)return;
 const save=$("klkRecoverySave"),restore=$("klkRecoveryRestore"),driveSave=$("klkRecoveryDriveSave"),driveList=$("klkRecoveryDriveList"),versions=$("klkRecoveryDriveVersion");
 const cap=window.Capacitor,isNative=!!cap?.isNativePlatform?.();
 const driveNative=()=>cap.registerPlugin?cap.registerPlugin("KlkDriveBackup"):cap.Plugins?.KlkDriveBackup;
 const nativeFind=$("klkNativeDriveFind"),nativeVersions=$("klkNativeDriveVersion");
 const localFind=$("klkNativeLocalFind");
 $("klkNativeLocalRecovery").hidden=!isNative;
 let localCopy=null;
 function selectLocal(copy){
  localCopy=copy;
  localFind.setAttribute("aria-pressed",String(!!copy));
 }
 $("klkNativeDriveRecovery").hidden=!isNative;
 let nativeListAccount="";
 $("klkRecoveryNativeHint").hidden=!isNative;$("klkRecoveryWebDrive").hidden=isNative;$("klkRecoveryWebDriveSearch").hidden=isNative;
 let busy=false,driveToken=null,driveOwner=null,driveExpires=0,gisPromise=null,recoveryEpoch=0;
 const MAX=30*1024*1024,scope="https://www.googleapis.com/auth/drive.appdata";
 const status=message=>{feedback.textContent=message;};
 const owner=()=>window.auth?.currentUser?.uid||"";
 const unlocked=()=>getComputedStyle($("biometricLock")).display==="none";
 const guard=uid=>{if(!uid||owner()!==uid||!unlocked())throw Error("La sesión cambió o KLK está bloqueado.");};
 const sync=()=>{for(const b of [save,restore,driveSave,driveList,nativeFind,localFind])b.disabled=busy;};
 const driveSelection=isNative?nativeVersions:versions;
 driveSelection.addEventListener("change",()=>{if(driveSelection.value){file.value="";selectLocal(null);}});
 file.addEventListener("change",()=>{if(file.files.length){driveSelection.value="";selectLocal(null);}});
 function clearNativeList(){nativeListAccount="";nativeVersions.replaceChildren(new Option("Busca tus copias",""));nativeVersions.disabled=true;sync();}
 window.addEventListener("klkDriveLinkChanged",clearNativeList);
 function clearDrive(){driveToken=null;driveOwner=null;driveExpires=0;versions.replaceChildren(new Option("Busca tus copias",""));versions.disabled=true;sync();}
 window.auth?.onAuthStateChanged(()=>{recoveryEpoch++;selectLocal(null);clearDrive();clearNativeList();secret.value="";repeat.value="";file.value="";});
 const restorePanel=$("klkBackupRestorePanel");
 const offer=$("klkRestoreOffer");
 if(isNative&&offer){
  const seen=new Set();
  const offerKey=uid=>"klk:restore-offer:"+uid;
  let offeredOwner="";
  const closeOffer=()=>{
   if(!offeredOwner||offeredOwner!==owner()||!unlocked())return false;
   seen.add(offeredOwner);
   try{localStorage.setItem(offerKey(offeredOwner),"1");}catch{}
   offer.hidden=true;
   return true;
  };
  window.klkOfferChatRestore=uid=>{
   if(owner()!==uid)return;
   offeredOwner=uid;
   let dismissed=seen.has(uid);
   try{dismissed=dismissed||localStorage.getItem(offerKey(uid))==="1";}catch{}
   offer.hidden=dismissed;
  };
  window.auth?.onAuthStateChanged(()=>{if(offeredOwner!==owner())offer.hidden=true;});
  $("klkRestoreOfferDismiss").onclick=closeOffer;
  $("klkRestoreOfferOpen").addEventListener("click",()=>{
   if(closeOffer())restorePanel.open=true;
  });
  if(window.klkShareProfileReady)window.klkOfferChatRestore(window.klkShareProfileReady);
 }
 restorePanel.addEventListener("toggle",()=>{
  if(!restorePanel.open){
   recoveryEpoch++;selectLocal(null);secret.value=repeat.value=file.value="";
   $("klkBackupAdvanced").open=false;
  }else if(isNative&&owner()&&unlocked()&&!document.hidden&&!file.files.length){
   void findLinkedCopy();
  }
 });
 new MutationObserver(()=>{if(!unlocked()){recoveryEpoch++;selectLocal(null);secret.value=repeat.value="";file.value="";}}).observe($("biometricLock"),{attributes:true,attributeFilter:["style","class"]});
 document.addEventListener("visibilitychange",()=>{if(document.hidden){recoveryEpoch++;selectLocal(null);if(busy)secret.value=repeat.value="";}});
 function loadGIS(){
  if(window.google?.accounts?.oauth2)return Promise.resolve();
  if(!gisPromise)gisPromise=new Promise((resolve,reject)=>{
   const script=document.createElement("script");script.src="https://accounts.google.com/gsi/client";script.async=true;
   script.onload=()=>window.google?.accounts?.oauth2?resolve():reject(Error("No se pudo iniciar Google."));
   script.onerror=()=>reject(Error("No se pudo cargar Google."));
   document.head.append(script);
  }).catch(e=>{gisPromise=null;throw e;});
  return gisPromise;
 }
 function pass(create){
  const value=secret.value;
  if(value.length<16||value.length>256)throw Error("Usa una frase de recuperación de 16 a 256 caracteres.");
  if(create&&value!==repeat.value)throw Error("Las dos frases deben coincidir.");
  return value;
 }
 function validateEnvelope(raw){
  if(typeof raw!=="string"||raw.length>MAX)throw Error("La copia supera 30 MB.");
  const data=JSON.parse(raw);
  if(data?.format!=="klk-e2ee-recovery-v1"||data.cipher!=="AES-256-GCM"||data.kdf!=="PBKDF2-SHA-256"||data.iterations!==600000||typeof data.ciphertext!=="string"||!data.ciphertext)throw Error("El archivo no es una copia cifrada de KLK.");
  return raw;
 }
 async function exportKeys(uid,password){
  guard(uid);const engine=await window.klkEnsureE2EEEngine();guard(uid);
  const raw=validateEnvelope(await engine.exportEncryptedRoomKeyBackup(password));guard(uid);return raw;
 }
 async function importKeys(uid,password,raw,check=()=>guard(uid)){
  check();const engine=await window.klkEnsureE2EEEngine();check();
  await engine.importEncryptedRoomKeyBackup(password,validateEnvelope(raw));check();
  window.klkDecryptedMessageCache?.clear();
  let refreshed=false;try{refreshed=window.klkRefreshRecoveredRoomKeys?.(uid)===true;}catch(error){console.warn("No se pudo recargar la conversación recuperada.",error);}
  status(refreshed?"Claves recuperadas. KLK está reintentando abrir los mensajes disponibles en este chat.":"Claves recuperadas. KLK usará las claves al abrir tus chats, sin reiniciar la aplicación. Solo se recupera contenido que aún exista y tenga una clave incluida.");
 }
 const filename=()=>"klk-claves-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";
 async function saveLocal(raw){
  if(isNative){
   const plugin=cap.registerPlugin?cap.registerPlugin("KlkScreenProtection"):cap.Plugins?.KlkScreenProtection;
   if(!plugin?.saveRecoveryBackup)throw Error("Actualiza la APK para guardar la copia.");
   return (await plugin.saveRecoveryBackup({content:raw,name:filename()})).saved===true;
  }
  const url=URL.createObjectURL(new Blob([raw],{type:"application/json"})),a=document.createElement("a");
  a.href=url;a.download=filename();document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
 }
 function accessToken(uid){
  guard(uid);
  if(driveToken&&driveOwner===uid&&Date.now()<driveExpires)return Promise.resolve(driveToken);
  const clientId=$("klkDriveClientId")?.value.trim();
  if(!clientId)throw Error("Configura el ID público de OAuth en Copia de seguridad → Opciones avanzadas.");
  // Load GIS first so the next real click opens OAuth with a user gesture.
  if(!window.google?.accounts?.oauth2)return loadGIS().then(()=>{throw Error("Google está listo. Pulsa el botón de nuevo para autorizar Drive.");});
  return new Promise((resolve,reject)=>{
   const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope,callback:r=>{
    try{guard(uid);if(r.error||!r.access_token)throw Error("No se autorizó Google Drive.");
     driveToken=r.access_token;driveOwner=uid;driveExpires=Date.now()+Math.max(0,Number(r.expires_in||0)-60)*1000;resolve(driveToken);
    }catch(e){reject(e);}
   },error_callback:()=>reject(Error("No se pudo abrir Google Drive. Permite la ventana de autorización."))});
   client.requestAccessToken({prompt:"consent"});
  });
 }
 async function api(url,token,options={}){
  const response=await fetch(url,{...options,headers:{Authorization:"Bearer "+token,...options.headers}});
  if(!response.ok){if(response.status===401)clearDrive();throw Error("Google Drive respondió "+response.status+".");}
  return response;
 }
 async function namespace(uid){
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("klk-recovery-v1:"+uid));
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
 }
 async function driveUpload(uid,token,raw){
  const account=await namespace(uid);guard(uid);
  const boundary="klk_"+crypto.randomUUID(),metadata={name:filename(),parents:["appDataFolder"],appProperties:{klkKind:"room-keys-v1",klkAccount:account}};
  const body=new Blob(["--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",JSON.stringify(metadata),"\r\n--"+boundary+"\r\nContent-Type: application/json\r\n\r\n",raw,"\r\n--"+boundary+"--"],{type:"multipart/related; boundary="+boundary});
  const response=await api("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size",token,{method:"POST",headers:{"Content-Type":body.type},body});
  const saved=await response.json();if(!saved.id)throw Error("Drive no confirmó el respaldo.");
  guard(uid);status("Nueva copia cifrada guardada en Google Drive. Se conservaron las versiones anteriores.");
  const bytes=Number(saved.size);return {sizeBytes:Number.isSafeInteger(bytes)&&bytes>0?bytes:null};
 }
 async function driveFind(uid,token){
  const account=await namespace(uid);guard(uid);
  const q="trashed=false and appProperties has { key='klkKind' and value='room-keys-v1' } and appProperties has { key='klkAccount' and value='"+account+"' }";
  const query=new URLSearchParams({spaces:"appDataFolder",q,fields:"nextPageToken,files(id,name,createdTime,size)",orderBy:"createdTime desc",pageSize:"100"});
  const data=await (await api("https://www.googleapis.com/drive/v3/files?"+query,token)).json();
  guard(uid);versions.replaceChildren(new Option("Selecciona una copia",""));
  for(const entry of data.files||[]){if(!entry.id||Number(entry.size)>MAX)continue;versions.add(new Option(new Date(entry.createdTime).toLocaleString()+" — "+entry.name,entry.id));}
  versions.disabled=versions.options.length<2;
  status(versions.disabled?"No se encontraron copias de esta cuenta de KLK.":"Selecciona la copia que deseas recuperar."+(data.nextPageToken?" Se muestran hasta 100 copias recientes.":""));
 }
 async function driveDownload(uid,token,id){
  guard(uid);const meta=await (await api("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"?fields=size,appProperties,trashed",token)).json();
  if(meta.trashed||meta.appProperties?.klkKind!=="room-keys-v1"||meta.appProperties?.klkAccount!==await namespace(uid)||Number(meta.size)>MAX)throw Error("Esta copia no pertenece a la cuenta o supera 30 MB.");
  const response=await api("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"?alt=media",token);
  const blob=await response.blob();if(blob.size>MAX)throw Error("La copia supera 30 MB.");guard(uid);return blob.text();
 }
 function run(task,{clear=true}={}){
  return async()=>{
   if(busy)return;busy=true;sync();const uid=owner();
   try{guard(uid);await task(uid);}catch(error){if(owner()===uid)status(error.message||"No se pudo completar la operación.");}
   finally{if(clear){secret.value="";repeat.value="";}busy=false;sync();}
  };
 }
 save.onclick=run(async uid=>{const password=pass(true);status("Protegiendo las claves de tus conversaciones…");const raw=await exportKeys(uid,password);const saved=await saveLocal(raw);guard(uid);status(saved?"Copia cifrada preparada. Conserva el archivo y la frase en lugares separados.":"Guardado cancelado.");});
 async function restoreSelection(uid,password,selected,e){
  const valid=()=>owner()===uid&&unlocked()&&recoveryEpoch===e&&!document.hidden;
  const check=()=>{if(!valid())throw Error("La sesión de recuperación cambió o KLK está bloqueado.");};
  check();status("Comprobando las copias…");
  const {prepareRecoverySelection}=await import("./klk-backup-simple.mjs");check();
  const plan=await prepareRecoverySelection({files:selected,uid,password,guard:valid});check();
  if(plan.history&&typeof window.klkOpenPrivateBackupArchive!=="function")throw Error("Actualiza KLK para abrir el historial recuperado.");
  let imported=false;
  if(plan.keys){status("Recuperando claves…");await importKeys(uid,password,plan.keys,check);imported=true;check();}
  if(plan.history){
   try{const outcome=await window.klkOpenPrivateBackupArchive(uid,plan.history,password,valid);check();status((imported?"Claves recuperadas. ":"")+outcome);}
   catch(error){check();if(imported)throw Error("Las claves ya se recuperaron, pero el historial no se pudo restaurar: "+(error.message||"inténtalo de nuevo."));throw error;}
  }
  file.value="";
 }
 localFind.onclick=run(async uid=>{
  selectLocal(null);
  file.value="";
  driveSelection.value="";
  const epoch=recoveryEpoch;
  const plugin=cap.registerPlugin?cap.registerPlugin("KlkScreenProtection"):cap.Plugins?.KlkScreenProtection;
  const result=await plugin.readLatestScheduledBackup({uid});
  guard(uid);
  if(epoch!==recoveryEpoch||document.hidden)return;
  if(!result.found){status("Abre Elegir archivo de Descargas y busca la copia en KLK Respaldos.");return;}
  if(typeof result.content!=="string"||!result.content||result.content.length>MAX)throw Error("La copia del teléfono no es válida.");
  selectLocal(new Blob([result.content],{type:"application/json"}));
  status("Copia del teléfono seleccionada. Escribe tu frase y pulsa Restaurar chats.");
 },{clear:false});
 restore.onclick=run(async uid=>{
  const files=localCopy?[localCopy]:Array.from(file.files||[]);
  const driveId=driveSelection.value;
  if(!files.length&&!driveId)throw Error(isNative?"Elige la copia del teléfono, un archivo de Descargas o Google Drive.":"Selecciona una copia de Google Drive o elige un archivo de respaldo.");
  const password=pass(false);
  const epoch=recoveryEpoch;
  if(files.length){
   await restoreSelection(uid,password,files,epoch);
   selectLocal(null);
  }else if(isNative){
   await restoreNativeDrive(uid,password,driveId,epoch);
  }else{
   const token=await accessToken(uid);
   await importKeys(uid,password,await driveDownload(uid,token,driveId));
  }
 });
 async function findNativeCopy(uid,allowConnect){
  if(!isNative)return;
  const epoch=recoveryEpoch;
  clearNativeList();
  let link=await driveNative().getLink({uid});guard(uid);
  if(epoch!==recoveryEpoch||document.hidden)return;
  if(!link?.account&&!allowConnect){
   status("Conecta la cuenta de Google donde guardaste tu copia.");
   return;
  }
  if(!link?.account){
   status("Selecciona la cuenta de Google donde se guardó la copia.");
   link=await driveNative().connect({uid});guard(uid);
   window.dispatchEvent(new Event("klkDriveLinkChanged"));
  }
  if(document.hidden)throw Error("Vuelve a KLK y pulsa Buscar en Google Drive.");
  if(!link?.account)throw Error("Conecta Google Drive para buscar tus copias.");
  status("Buscando respaldos cifrados en Google Drive…");
  const e=recoveryEpoch,result=await driveNative().list({uid,account:link.account});guard(uid);
  if(e!==recoveryEpoch||document.hidden||result.account!==link.account)throw Error("La sesión de recuperación cambió.");
  nativeListAccount=link.account;nativeVersions.replaceChildren(new Option("Selecciona una copia",""));
  let latestChats="";
  for(const item of result.files||[]){
   if(!item.id||!Number.isSafeInteger(Number(item.size))||Number(item.size)<=0||Number(item.size)>MAX)continue;
   const includesChats=item.appProperties?.klkKind==="bundle-v1";
   if(includesChats&&!latestChats)latestChats=item.id;
   nativeVersions.add(new Option(new Date(item.createdTime).toLocaleString()+" · "+(Number(item.size)/1048576).toLocaleString(undefined,{maximumFractionDigits:2})+" MB · "+(includesChats?"Chats y claves":"Solo claves"),item.id));
  }
  nativeVersions.disabled=nativeVersions.options.length<2;
  if(!localCopy&&!file.files.length)nativeVersions.value=latestChats||nativeVersions.options[1]?.value||"";
  status(nativeVersions.disabled?"No encontramos copias de esta cuenta de KLK en Google Drive.":"Escribe la frase de la copia y pulsa Restaurar chats."+(result.more?" Se muestran las 100 más recientes.":""));
 }
 const findLinkedCopy=run(uid=>findNativeCopy(uid,false),{clear:false});
 nativeFind.onclick=run(uid=>{selectLocal(null);return findNativeCopy(uid,true);},{clear:false});
 async function restoreNativeDrive(uid,password,id,e){
  const account=nativeListAccount;
  if(!account)throw Error("Vuelve a buscar las copias de Google Drive.");
  const check=()=>{guard(uid);if(e!==recoveryEpoch||document.hidden||nativeListAccount!==account)throw Error("La sesión de recuperación cambió.");};
  check();status("Descargando respaldo cifrado…");
  const result=await driveNative().download({uid,account,id});check();
  if(result.account!==account||typeof result.content!=="string"||!Number.isSafeInteger(result.sizeBytes)||result.sizeBytes<=0||result.sizeBytes>MAX)throw Error("Drive no devolvió una copia válida.");
  const blob=new Blob([result.content],{type:"application/json"});if(blob.size!==result.sizeBytes)throw Error("El respaldo descargado no está completo.");
  await restoreSelection(uid,password,[blob],e);
 }
 driveSave.onclick=run(async uid=>{const password=pass(true),token=await accessToken(uid);status("Cifrando y guardando en Drive…");await driveUpload(uid,token,await exportKeys(uid,password));});
 driveList.onclick=run(async uid=>{const token=await accessToken(uid);await driveFind(uid,token);},{clear:false});
 window.klkScheduledRecovery={authorize:accessToken,hasToken:uid=>!!driveToken&&driveOwner===uid&&Date.now()<driveExpires,export:exportKeys,upload:async(uid,raw)=>{if(!driveToken||driveOwner!==uid||Date.now()>=driveExpires)throw Error("Autoriza nuevamente Google Drive.");return await driveUpload(uid,driveToken,raw);}};
 sync();
})();
