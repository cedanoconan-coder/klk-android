/* Traducción de voz con consentimiento bilateral y subtítulos locales. */
(function(){
 "use strict";
 const speechSdkUrl="https://cdn.jsdelivr.net/npm/microsoft-cognitiveservices-speech-sdk@1.53.0/distrib/browser/microsoft.cognitiveservices.speech.sdk.bundle-min.js";
 let callRef=null,ownUid=null,peerUid=null,remoteTrack=null,unsub=null,consentUnsub=null;
 let panel=null,statusNode=null,captions=null,targetSelect=null,acceptButton=null,startButton=null,revokeButton=null;
 let consentState={},recognizer=null,recognitionStream=null,refreshTimer=null,active=false,loading=false;
 const languages={es:"Español",en:"English",fr:"Français"};
 function status(text){if(statusNode)statusNode.textContent=text||"";}
 function bothAccepted(){return consentState[ownUid]?.status==="accepted"&&consentState[peerUid]?.status==="accepted";}
 function render(){
  if(!panel)return;
  const own=consentState[ownUid]?.status;
  const peer=consentState[peerUid]?.status;
  acceptButton.textContent=own==="accepted"?"✓ Aceptaste el procesamiento":"Aceptar y solicitar subtítulos";
  acceptButton.disabled=loading;
  startButton.hidden=!bothAccepted()||active;
  startButton.disabled=loading||!remoteTrack||!remoteTrack.readyState||remoteTrack.readyState!=="live";
  revokeButton.hidden=own!=="accepted"&&!active;
  if(active)status("Subtítulos activos · audio procesado por Azure Speech");
  else if(own==="accepted"&&peer==="accepted")status(remoteTrack?"Ambos aceptaron. Pulsa «Iniciar subtítulos» cuando quieras.":"Ambos aceptaron. Esperando el audio remoto de la llamada…");
  else if(own==="accepted")status("Tu consentimiento está registrado. Esperando que la otra persona acepte.");
  else if(peer==="accepted")status("La otra persona aceptó. Acepta para habilitar la traducción.");
  else status("Nadie ha aceptado todavía. El audio permanece en la llamada normal.");
 }
 function ensurePanel(){
  if(panel)return;
  const style=document.createElement("style");
  style.textContent="#klkVoiceTranslation{display:none;position:absolute;z-index:45;left:12px;right:12px;bottom:calc(102px + env(safe-area-inset-bottom));max-height:min(65vh,470px);overflow:auto;padding:16px;border:1px solid #ffffff44;border-radius:20px;background:#111827f2;color:#fff;box-shadow:0 12px 36px #0008;font:14px/1.45 system-ui}#klkVoiceTranslation.open{display:block}#klkVoiceTranslation h3{margin:0 0 8px;font-size:17px}#klkVoiceTranslation p{margin:6px 0 10px;color:#e5e7eb}#klkVoiceTranslation .klkVoiceActions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}#klkVoiceTranslation button,#klkVoiceTranslation select{border:1px solid #ffffff44;border-radius:12px;padding:10px 12px;background:#5b21b6;color:#fff;font:600 14px system-ui}#klkVoiceTranslation button:disabled{opacity:.55}#klkVoiceTranslation select{background:#252033}#klkVoiceTranslation [role=status]{min-height:20px;color:#ddd6fe}#klkVoiceCaptions{display:none;position:absolute;left:10px;right:10px;bottom:calc(110px + env(safe-area-inset-bottom));z-index:18;padding:10px 14px;border-radius:14px;background:#080b16d9;color:white;text-align:center;font:600 clamp(15px,4vw,20px)/1.35 system-ui;pointer-events:none;text-shadow:0 1px 2px #000}#klkVoiceCaptions.visible{display:block}#klkVoiceOpen{width:auto!important;min-width:44px;padding:7px 10px!important;font-size:14px!important}";
  document.head.append(style);
  const open=document.createElement("button");open.id="klkVoiceOpen";open.type="button";open.textContent="🌐";open.title="Subtítulos traducidos";open.setAttribute("aria-label","Abrir subtítulos traducidos");open.hidden=true;
  const controls=document.getElementById("callControls");controls?.append(open);
  panel=document.createElement("section");panel.id="klkVoiceTranslation";panel.setAttribute("aria-label","Traducción de voz");
  panel.innerHTML='<h3>🌐 Subtítulos traducidos</h3><p>Al aceptar, autorizas el procesamiento externo del audio hablado para traducirlo. Se necesita la aceptación de ambas personas. Azure Speech de Microsoft procesa el audio. KLK no guardará grabaciones ni transcripciones; los subtítulos solo aparecen en este dispositivo.</p><label for="klkVoiceTarget">Traducir al idioma</label> <select id="klkVoiceTarget"><option value="es">Español</option><option value="en">English</option><option value="fr">Français</option></select><div class="klkVoiceActions"><button type="button" id="klkVoiceAccept">Aceptar y solicitar subtítulos</button><button type="button" id="klkVoiceStart" hidden>Iniciar subtítulos</button><button type="button" id="klkVoiceRevoke" hidden>Detener y retirar consentimiento</button><button type="button" id="klkVoiceClose" class="secondary">Cerrar</button></div><p id="klkVoiceStatus" role="status" aria-live="polite"></p>';
  const overlay=document.getElementById("callOverlay");overlay?.append(panel);
  captions=document.createElement("div");captions.id="klkVoiceCaptions";captions.setAttribute("role","status");captions.setAttribute("aria-live","polite");overlay?.append(captions);
  statusNode=panel.querySelector("#klkVoiceStatus");targetSelect=panel.querySelector("#klkVoiceTarget");acceptButton=panel.querySelector("#klkVoiceAccept");startButton=panel.querySelector("#klkVoiceStart");revokeButton=panel.querySelector("#klkVoiceRevoke");
  open.addEventListener("click",()=>panel.classList.toggle("open"));
  panel.querySelector("#klkVoiceClose").addEventListener("click",()=>panel.classList.remove("open"));
  acceptButton.addEventListener("click",accept);
  startButton.addEventListener("click",start);
  revokeButton.addEventListener("click",revoke);
 }
 async function accept(){
  if(!callRef||!ownUid)return;
  loading=true;render();
  try{
   await callRef.collection("translationConsents").doc(ownUid).set({status:"accepted",targetLanguage:targetSelect.value,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});
   status("Consentimiento registrado. La traducción no empieza hasta que pulses «Iniciar subtítulos».");
  }catch(error){status("No se pudo registrar el consentimiento: "+(error.message||"error"));}
  finally{loading=false;render();}
 }
 async function revoke(){
  loading=true;stopRecognition();render();
  try{if(callRef&&ownUid)await callRef.collection("translationConsents").doc(ownUid).set({status:"revoked",targetLanguage:targetSelect.value,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});status("Traducción detenida y consentimiento retirado.");}
  catch(error){status("La traducción se detuvo, pero no se pudo guardar el cambio: "+(error.message||"error"));}
  finally{loading=false;render();}
 }
 function watchConsent(){
  if(unsub)unsub();
  unsub=callRef.collection("translationConsents").onSnapshot(snapshot=>{
   consentState={};snapshot.forEach(doc=>{consentState[doc.id]=doc.data()||{}});
   if(!bothAccepted()&&active){stopRecognition();status("El consentimiento cambió. Los subtítulos se detuvieron.");}
   render();
  },error=>{status("No se pudo leer el consentimiento: "+(error.message||"error"));stopRecognition();});
 }
 function loadScript(url,globalName){
  if(window[globalName])return Promise.resolve(window[globalName]);
  return new Promise((resolve,reject)=>{
   const script=document.createElement("script");script.src=url;script.async=true;script.crossOrigin="anonymous";
   script.onload=()=>window[globalName]?resolve(window[globalName]):reject(new Error("El SDK de traducción no se inicializó"));
   script.onerror=()=>reject(new Error("No se pudo cargar el SDK de traducción"));
   document.head.append(script);
  });
 }
 async function getToken(){
  await loadScript("https://www.gstatic.com/firebasejs/12.19.0/firebase-functions-compat.js","firebase");
  if(!window.firebase?.functions)throw new Error("Firebase Functions no está disponible");
  const result=await window.firebase.functions().httpsCallable("issueSpeechTranslationToken")({callId:callRef.id});
  if(!result.data?.authorizationToken||!result.data?.region)throw new Error("El servidor no entregó una credencial temporal");
  return result.data;
 }
 async function start(){
  if(!callRef||!bothAccepted()||!remoteTrack||remoteTrack.readyState!=="live"||active||loading)return;
  loading=true;render();status("Preparando subtítulos…");
  try{
   const [SpeechSDK,credential]=await Promise.all([loadScript(speechSdkUrl,"SpeechSDK"),getToken()]);
   if(!bothAccepted())throw new Error("El consentimiento dejó de estar activo");
   const config=SpeechSDK.SpeechTranslationConfig.fromAuthorizationToken(credential.authorizationToken,credential.region);
   const target=targetSelect.value;config.addTargetLanguage(target);
   const autoDetect=SpeechSDK.AutoDetectSourceLanguageConfig.fromOpenRange();
   recognitionStream=new MediaStream([remoteTrack]);
   const audio=SpeechSDK.AudioConfig.fromStreamInput(recognitionStream);
   recognizer=new SpeechSDK.TranslationRecognizer(config,autoDetect,audio);
   const show=result=>{
    const translated=result?.translations?.get(target);
    if(translated&&captions){captions.textContent=translated;captions.classList.add("visible");}
   };
   recognizer.recognizing=(_sender,event)=>show(event.result);
   recognizer.recognized=(_sender,event)=>show(event.result);
   recognizer.canceled=(_sender,event)=>{if(active){status("La traducción se detuvo: "+(event.errorDetails||event.reason||"servicio no disponible"));stopRecognition();}};
   recognizer.startContinuousRecognitionAsync(()=>{active=true;loading=false;render();},error=>{loading=false;stopRecognition();status("No se pudieron iniciar los subtítulos: "+(error?.message||error));render();});
   refreshTimer=setInterval(async()=>{
    try{const renewed=await getToken();if(recognizer)recognizer.authorizationToken=renewed.authorizationToken;}
    catch(error){status("No se pudo renovar la sesión de traducción. Se detuvo por seguridad.");stopRecognition();}
   },8*60*1000);
  }catch(error){loading=false;stopRecognition();status("No se pudo iniciar la traducción: "+(error.message||"error"));render();}
 }
 function stopRecognition(){
  if(refreshTimer){clearInterval(refreshTimer);refreshTimer=null;}
  active=false;
  const old=recognizer;recognizer=null;
  if(old){try{old.stopContinuousRecognitionAsync(()=>old.close(),()=>old.close());}catch(error){try{old.close()}catch(_){}}}
  recognitionStream=null;
  if(captions){captions.classList.remove("visible");captions.textContent="";}
 }
 function attach(ref,uid,otherUid){
  ensurePanel();
  if(callRef&&callRef.id!==ref?.id)detach();
  callRef=ref;ownUid=uid;peerUid=otherUid;
  const open=document.getElementById("klkVoiceOpen");if(open)open.hidden=false;
  if(!consentUnsub)watchConsent();
  render();
 }
 function setRemoteTrack(track){remoteTrack=track||null;render();}
 function detach(){
  stopRecognition();if(unsub){unsub();unsub=null;}if(consentUnsub){consentUnsub();consentUnsub=null;}
  callRef=null;ownUid=null;peerUid=null;remoteTrack=null;consentState={};panel?.classList.remove("open");
  const open=document.getElementById("klkVoiceOpen");if(open)open.hidden=true;
  render();
 }
 window.KlkVoiceTranslation={attach,setRemoteTrack,stop:detach};
})();