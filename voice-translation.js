/* Subtítulos traducidos gratuitos: Whisper y ML Kit trabajan localmente en Android. */
(function(){
 "use strict";
 let callRef=null,ownUid=null,peerUid=null,localTrack=null,consentUnsub=null;
 let panel=null,statusNode=null,captions=null,sourceCaption=null,targetCaption=null,targetSelect=null,sourceSelect=null;
 let acceptButton=null,startButton=null,stopButton=null,revokeButton=null;
 let consentState={},active=false,loading=false,notice="",failureMessage="",audioContext=null,audioSource=null,processor=null,silenceGain=null;
 let bridge=null,bridgeListener=null,processing=false,sampleBuffer=[],sourceTag=null,targetTag=null,voiceEnrolled=false,sessionId=0;
 const CALL_LANGUAGES={es:"Español",en:"English",fr:"Français",de:"Deutsch",it:"Italiano",pl:"Polski"};
 const supportedTargets=new Set(Object.keys(CALL_LANGUAGES));
 const copy={
  es:{title:"🌐 Subtítulos traducidos gratis",privacy:"Elige manualmente el idioma hablado. El modelo multilingüe se descarga una sola vez; el audio se procesa en este teléfono y no se envía a OpenAI. Ambas personas deben aceptar. Puedes poner el mismo idioma como entrada y salida para ver solo la transcripción.",target:"Mostrar subtítulos en",source:"Idioma hablado",accept:"Aceptar subtítulos locales",accepted:"✓ Aceptaste",start:"Iniciar subtítulos gratis",stop:"Detener subtítulos",revoke:"Retirar mi consentimiento",close:"Cerrar",statusIdle:"La llamada sigue normal. Para ver subtítulos, ambas personas deben aceptar.",statusOwn:"Aceptaste. Falta que la otra persona acepte.",statusPeer:"La otra persona aceptó. Acepta para continuar.",statusBoth:"Ambas personas aceptaron. Inicia los subtítulos cuando quieras.",statusTrack:"Esperando tu micrófono…",enrollVoice:"Habla tú solo durante cuatro segundos en un lugar tranquilo.",voiceReady:"Muestra lista. Habla para ver tus subtítulos.",enrollRetry:"No se pudo registrar tu voz. Habla tú solo cerca del micrófono.",statusActive:"Subtítulos locales activos",statusStopped:"Subtítulos detenidos.",statusRevoked:"Subtítulos detenidos y consentimiento retirado.",statusConsentLost:"El consentimiento dejó de estar activo. Subtítulos detenidos.",statusStarting:"Preparando modelos gratuitos en este teléfono…",statusPreparingModel:"Descarga completa; preparando el modelo en este teléfono…",captionListening:"Escuchando el audio de la llamada…",captionWaiting:"La traducción aparecerá aquí.",audioDetected:"Audio recibido; convirtiendo voz a texto…",audioSilent:"No detecto audio de la otra persona. Comprueba que esté hablando y que no esté silenciada.",translationUnknown:"No pude detectar el idioma; aquí aparece la transcripción original:",translationFallback:"Traducción no disponible; transcripción original:",captionNoSpeech:"Todavía no reconozco palabras. Habla con claridad y continúa unos segundos.",statusDownload:"Descargando el modelo gratuito: ",sourceCaption:"Original",transcriptCaption:"Transcripción",targetCaption:"Traducción",errorConsent:"No se pudo registrar el consentimiento: ",errorRead:"No se pudo leer el consentimiento: ",errorStart:"No se pudieron iniciar los subtítulos locales: ",errorBridge:"No se encontró el motor nativo de subtítulos. Actualiza a la APK Android más reciente; en la versión web no se procesa audio.",errorModel:"No se pudo preparar el modelo. Conéctate a Internet para descargarlo una vez y vuelve a intentar.",errorAudio:"No se pudo leer tu micrófono."},
  en:{title:"🌐 Free translated captions",privacy:"Choose the spoken language manually. The multilingual model downloads once; audio is processed on this phone and is not sent to OpenAI. Both people must accept. Select the same input and output language to show only the transcript.",target:"Show captions in",source:"Spoken language",accept:"Accept on-device captions",accepted:"✓ You accepted",start:"Start free captions",stop:"Stop captions",revoke:"Withdraw my consent",close:"Close",statusIdle:"The call continues normally. Both people must accept to show captions.",statusOwn:"You accepted. Waiting for the other person.",statusPeer:"The other person accepted. Accept to continue.",statusBoth:"Both people accepted. Start captions when ready.",statusTrack:"Waiting for your microphone…",enrollVoice:"Speak alone for four seconds in a quiet place.",voiceReady:"Voice sample ready. Speak to see your captions.",enrollRetry:"Could not register your voice. Speak alone near the microphone.",statusActive:"On-device captions active",statusStopped:"Captions stopped.",statusRevoked:"Captions stopped and consent withdrawn.",statusConsentLost:"Consent is no longer active. Captions stopped.",statusStarting:"Preparing free models on this phone…",statusPreparingModel:"Download complete; preparing the model on this phone…",captionListening:"Listening to call audio…",captionWaiting:"The translation will appear here.",audioDetected:"Audio received; converting speech to text…",audioSilent:"No incoming audio detected. Check that the other person is speaking and not muted.",translationUnknown:"Could not detect the language; showing the original transcript:",translationFallback:"Translation unavailable; original transcript:",captionNoSpeech:"No words recognized yet. Speak clearly for a few seconds.",statusDownload:"Downloading the free model: ",sourceCaption:"Original",transcriptCaption:"Transcript",targetCaption:"Translation",errorConsent:"Could not record consent: ",errorRead:"Could not read consent: ",errorStart:"Could not start on-device captions: ",errorBridge:"The native captions engine was not found. Update to the latest Android APK; audio is not processed in the web version.",errorModel:"Could not prepare the model. Connect to the Internet to download it once, then retry.",errorAudio:"Could not read your microphone."},
  fr:{title:"🌐 Sous-titres traduits gratuits",privacy:"Choisissez manuellement la langue parlée. Le modèle multilingue se télécharge une seule fois ; l’audio est traité sur ce téléphone et n’est pas envoyé à OpenAI. Les deux personnes doivent accepter. Choisissez la même langue en entrée et en sortie pour afficher uniquement la transcription.",target:"Afficher les sous-titres en",source:"Langue parlée",accept:"Accepter les sous-titres locaux",accepted:"✓ Vous avez accepté",start:"Démarrer les sous-titres gratuits",stop:"Arrêter les sous-titres",revoke:"Retirer mon consentement",close:"Fermer",statusIdle:"L’appel continue normalement. Les deux personnes doivent accepter pour afficher les sous-titres.",statusOwn:"Vous avez accepté. En attente de l’autre personne.",statusPeer:"L’autre personne a accepté. Acceptez pour continuer.",statusBoth:"Les deux personnes ont accepté. Démarrez quand vous voulez.",statusTrack:"En attente de votre microphone…",enrollVoice:"Parlez seul pendant quatre secondes dans un endroit calme.",voiceReady:"Échantillon prêt. Parlez pour voir vos sous-titres.",enrollRetry:"Impossible d’enregistrer votre voix. Parlez seul près du microphone.",statusActive:"Sous-titres locaux actifs",statusStopped:"Sous-titres arrêtés.",statusRevoked:"Sous-titres arrêtés et consentement retiré.",statusConsentLost:"Le consentement n’est plus actif. Sous-titres arrêtés.",statusStarting:"Préparation des modèles gratuits sur ce téléphone…",statusPreparingModel:"Téléchargement terminé ; préparation du modèle sur ce téléphone…",captionListening:"Écoute de l’audio de l’appel…",captionWaiting:"La traduction apparaîtra ici.",audioDetected:"Audio reçu ; transcription en cours…",audioSilent:"Aucun audio distant détecté. Vérifiez que l’autre personne parle et n’est pas en sourdine.",translationUnknown:"Langue non détectée ; transcription originale affichée :",translationFallback:"Traduction indisponible ; transcription originale :",captionNoSpeech:"Aucun mot reconnu. Parlez clairement pendant quelques secondes.",statusDownload:"Téléchargement du modèle gratuit : ",sourceCaption:"Original",transcriptCaption:"Transcription",targetCaption:"Traduction",errorConsent:"Impossible d’enregistrer le consentement : ",errorRead:"Impossible de lire le consentement : ",errorStart:"Impossible de démarrer les sous-titres locaux : ",errorBridge:"Le moteur natif de sous-titrage est introuvable. Installez la dernière APK Android ; l’audio n’est pas traité dans la version web.",errorModel:"Impossible de préparer le modèle. Connectez-vous à Internet pour le télécharger une fois, puis réessayez.",errorAudio:"Impossible de lire l’audio entrant de l’appel."}
 };
 function uiLanguage(){const select=document.getElementById("settingLanguage");const candidate=select?.value||(()=>{try{return JSON.parse(localStorage.getItem("klk-settings")||"{}").language||localStorage.getItem("klk-language")}catch(_){return"es"}})();return copy[candidate]?candidate:"es";}
 function strings(){return copy[uiLanguage()];}
 function preferredTarget(){let saved="";try{saved=localStorage.getItem("klk-call-target-language")||""}catch(_){}return supportedTargets.has(saved)?saved:uiLanguage();}
 function preferredSource(){let saved="";try{saved=localStorage.getItem("klk-call-source-language")||""}catch(_){}return supportedTargets.has(saved)?saved:uiLanguage();}
 function saveSource(value){try{localStorage.setItem("klk-call-source-language",value)}catch(_){} }
 function languageName(value){return CALL_LANGUAGES[value]||CALL_LANGUAGES.es;}
 function saveTarget(value){try{localStorage.setItem("klk-call-target-language",value)}catch(_){} }
 function bothAccepted(){return !!ownUid&&!!peerUid&&consentState[ownUid]?.status==="accepted"&&consentState[peerUid]?.status==="accepted";}
 function status(text){if(statusNode)statusNode.textContent=text||"";}
 function positionCaptions(){if(!captions||!panel)return;if(panel.classList.contains("open")&&active){const overlay=document.getElementById("callOverlay");if(!overlay)return;const top=panel.getBoundingClientRect().top-overlay.getBoundingClientRect().top;captions.style.bottom=Math.max(110,overlay.clientHeight-top+10)+"px";}else captions.style.bottom="";}
 function updateStatus(){if(!panel)return;const t=strings(),own=consentState[ownUid]?.status,other=consentState[peerUid]?.status;if(loading){status(t.statusStarting);return;}if(failureMessage){status(failureMessage);return;}if(notice==="revoked"){status(t.statusRevoked);notice="";return;}if(notice==="stopped"){status(t.statusStopped);return;}if(notice==="consent-lost"){status(t.statusConsentLost);notice="";return;}if(active){status(t.statusActive+" · "+languageName(sourceSelect?.value));return;}if(own==="accepted"&&other==="accepted")status(localTrack?.readyState==="live"?t.statusBoth:t.statusTrack);else if(own==="accepted")status(t.statusOwn);else if(other==="accepted")status(t.statusPeer);else status(t.statusIdle);}
 function render(){
  if(!panel)return;const t=strings(),own=consentState[ownUid]?.status;
  panel.querySelector("#klkVoiceTitle").textContent=t.title;panel.querySelector("#klkVoicePrivacy").textContent=t.privacy;
  panel.querySelector("#klkVoiceTargetLabel").textContent=t.target;panel.querySelector("#klkVoiceSourceLabel").textContent=t.source;
  sourceTag.textContent=t.sourceCaption+" · "+languageName(sourceSelect?.value||preferredSource());targetTag.textContent=sourceSelect?.value===targetSelect?.value?t.transcriptCaption:t.targetCaption;
  acceptButton.textContent=own==="accepted"?t.accepted:t.accept;acceptButton.disabled=loading;
  startButton.textContent=t.start;startButton.hidden=!bothAccepted()||active;startButton.disabled=loading||localTrack?.readyState!=="live";
  stopButton.textContent=t.stop;stopButton.hidden=!active;revokeButton.textContent=t.revoke;revokeButton.hidden=own!=="accepted";revokeButton.disabled=loading;
  targetSelect.disabled=loading;sourceSelect.disabled=loading||active;panel.querySelector("#klkVoiceClose").textContent=t.close;updateStatus();
 }
 function ensurePanel(){
  if(panel)return;
  const style=document.createElement("style");style.textContent="#klkVoiceTranslation{display:none;position:absolute;z-index:45;left:12px;right:12px;bottom:calc(102px + env(safe-area-inset-bottom));max-height:min(68vh,520px);overflow:auto;padding:16px;border:1px solid #ffffff44;border-radius:20px;background:#111827f5;color:#fff;box-shadow:0 12px 36px #0008;font:14px/1.45 system-ui}#klkVoiceTranslation.open{display:block}#klkVoiceTranslation h3{margin:0 0 8px;font-size:17px}#klkVoiceTranslation p{margin:6px 0 10px;color:#e5e7eb}#klkVoiceTranslation .klkVoiceActions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}#klkVoiceTranslation button,#klkVoiceTranslation select{border:1px solid #ffffff44;border-radius:12px;padding:10px 12px;background:#5b21b6;color:#fff;font:600 14px system-ui}#klkVoiceTranslation button:disabled{opacity:.55}#klkVoiceTranslation select{background:#252033}#klkVoiceTranslation [role=status]{position:sticky;top:-16px;z-index:2;min-height:24px;margin:10px -4px;padding:10px 12px;border:1px solid #a78bfa66;border-radius:12px;background:#171329;color:#f3e8ff;font-weight:700;box-shadow:0 4px 14px #0005}#klkVoiceCaptions{display:none;visibility:visible!important;opacity:1!important;position:fixed!important;left:max(12px,env(safe-area-inset-left))!important;right:max(12px,env(safe-area-inset-right))!important;bottom:calc(122px + env(safe-area-inset-bottom))!important;z-index:2147483647!important;max-height:min(30vh,320px);overflow-y:auto;overscroll-behavior:contain;padding:12px 16px;border:1px solid #ffffff42;border-radius:16px;background:#080b16f2;color:#fff;text-align:left;font:700 clamp(15px,4vw,19px)/1.4 system-ui;pointer-events:auto;touch-action:pan-y;text-shadow:0 1px 2px #000;box-shadow:0 6px 24px #0008;overflow-wrap:anywhere}#klkVoiceCaptions.visible{display:block}#klkVoiceCaptions .captionLabel{display:block;margin:0 0 3px;color:#d8b4fe;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}#klkVoiceCaptions .captionLine{display:block;min-height:1.2em}#klkVoiceCaptions .translatedLine{color:#fff}#klkVoiceOpen{width:auto!important;min-width:56px!important;padding:7px 10px!important;font-size:14px!important;font-weight:850!important;letter-spacing:.03em}#callOverlay.visible #callControls #klkVoiceOpen:not([hidden]){background:#6d28d9!important;border:2px solid #ddd6fe!important;box-shadow:0 0 14px #8b5cf6aa!important}#callOverlay.visible #callControls #klkVoiceOpen::before{content:'CC';font:850 14px/1 system-ui!important;letter-spacing:.03em!important;color:#fff}";document.head.append(style);
  const open=document.createElement("button");open.id="klkVoiceOpen";open.type="button";open.textContent="CC";open.title="Subtítulos de llamada";open.setAttribute("aria-label","Abrir subtítulos de llamada");open.hidden=true;document.getElementById("callControls")?.append(open);
  panel=document.createElement("section");panel.id="klkVoiceTranslation";panel.setAttribute("aria-label","Subtítulos de llamada");panel.innerHTML='<h3 id="klkVoiceTitle"></h3><p id="klkVoicePrivacy"></p><label id="klkVoiceSourceLabel" for="klkVoiceSource"></label> <select id="klkVoiceSource"></select><br><label id="klkVoiceTargetLabel" for="klkVoiceTarget"></label> <select id="klkVoiceTarget"></select><p id="klkVoiceStatus" role="status" aria-live="polite"></p><div class="klkVoiceActions"><button type="button" id="klkVoiceAccept"></button><button type="button" id="klkVoiceStart" hidden></button><button type="button" id="klkVoiceStop" hidden></button><button type="button" id="klkVoiceRevoke" hidden></button><button type="button" id="klkVoiceClose"></button></div>';document.getElementById("callOverlay")?.append(panel);
  captions=document.createElement("div");captions.id="klkVoiceCaptions";captions.setAttribute("role","status");captions.setAttribute("aria-live","polite");sourceTag=document.createElement("span");sourceTag.className="captionLabel";targetTag=document.createElement("span");targetTag.className="captionLabel";targetCaption=document.createElement("span");targetCaption.className="captionLine translatedLine";sourceCaption=document.createElement("span");sourceCaption.className="captionLine";captions.append(sourceTag,sourceCaption,targetTag,targetCaption);document.body.append(captions);
  statusNode=panel.querySelector("#klkVoiceStatus");targetSelect=panel.querySelector("#klkVoiceTarget");sourceSelect=panel.querySelector("#klkVoiceSource");for(const [code,name] of Object.entries(CALL_LANGUAGES)){sourceSelect.add(new Option(name,code));targetSelect.add(new Option(name,code));}sourceSelect.value=preferredSource();sourceSelect.addEventListener("change",()=>{if(!supportedTargets.has(sourceSelect.value))return;saveSource(sourceSelect.value);targetSelect.value=sourceSelect.value;saveTarget(targetSelect.value);render();if(consentState[ownUid]?.status==="accepted")changeTarget()});acceptButton=panel.querySelector("#klkVoiceAccept");startButton=panel.querySelector("#klkVoiceStart");stopButton=panel.querySelector("#klkVoiceStop");revokeButton=panel.querySelector("#klkVoiceRevoke");targetSelect.value=preferredTarget();targetSelect.addEventListener("change",changeTarget);
  open.addEventListener("click",()=>{panel.classList.toggle("open");positionCaptions()});panel.querySelector("#klkVoiceClose").addEventListener("click",()=>{panel.classList.remove("open");positionCaptions()});window.addEventListener("resize",positionCaptions);
  acceptButton.addEventListener("click",accept);startButton.addEventListener("click",start);stopButton.addEventListener("click",()=>{failureMessage="";stopTranslation();notice="stopped";render()});revokeButton.addEventListener("click",revoke);
  document.getElementById("settingLanguage")?.addEventListener("change",()=>{if(!localStorage.getItem("klk-call-target-language"))targetSelect.value=uiLanguage();render()});render();
 }
 async function changeTarget(){if(!supportedTargets.has(targetSelect.value))return;failureMessage="";saveTarget(targetSelect.value);if(consentState[ownUid]?.status!=="accepted"||!callRef)return;loading=true;render();try{await callRef.collection("translationConsents").doc(ownUid).set({status:"accepted",targetLanguage:targetSelect.value,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});}catch(error){failureMessage=strings().errorConsent+(error.message||"error");}finally{loading=false;render();}}
 async function accept(){if(!callRef||!ownUid||!supportedTargets.has(targetSelect.value))return;failureMessage="";loading=true;notice="";render();try{await callRef.collection("translationConsents").doc(ownUid).set({status:"accepted",targetLanguage:targetSelect.value,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});}catch(error){failureMessage=strings().errorConsent+(error.message||"error");}finally{loading=false;render();}}
 async function revoke(){if(!callRef||!ownUid)return;failureMessage="";loading=true;stopTranslation();render();try{await callRef.collection("translationConsents").doc(ownUid).set({status:"revoked",targetLanguage:targetSelect.value,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});notice="revoked";}catch(error){failureMessage=strings().errorConsent+(error.message||"error");}finally{loading=false;render();}}
 function watchConsent(){if(consentUnsub)consentUnsub();consentUnsub=callRef.collection("translationConsents").onSnapshot(snapshot=>{consentState={};snapshot.forEach(doc=>{consentState[doc.id]=doc.data()||{}});if(ownUid&&supportedTargets.has(consentState[ownUid]?.targetLanguage)&&consentState[ownUid].targetLanguage!==targetSelect.value){targetSelect.value=consentState[ownUid].targetLanguage;saveTarget(targetSelect.value)}if(!bothAccepted()&&(active||audioContext)){stopTranslation();notice="consent-lost";}render();},error=>{stopTranslation();failureMessage=strings().errorRead+(error.message||"error");render();});}
 function resolveBridge(){const capacitor=window.Capacitor;const legacy=capacitor?.Plugins?.KlkOfflineCaptions;if(legacy)return legacy;const register=capacitor?.registerPlugin||window.registerPlugin;if(typeof register==="function"){try{return register.call(capacitor||window,"KlkOfflineCaptions")}catch(error){console.warn("No se pudo registrar el puente nativo de subtítulos:",error);}}if(typeof capacitor?.toNative==="function"&&capacitor?.isNativePlatform?.()){const invoke=(method,options={})=>new Promise((resolve,reject)=>{const callbackId=capacitor.toNative("KlkOfflineCaptions",method,options,{resolve,reject});if(callbackId==null)reject(new Error("No se pudo enviar la solicitud al motor nativo."));});return{start:options=>invoke("start",options),appendAudio:options=>invoke("appendAudio",options),stop:options=>invoke("stop",options)};}return null;}
 function pcmToBase64(samples){const bytes=new Uint8Array(samples.length*2);for(let i=0;i<samples.length;i++){const v=Math.max(-1,Math.min(1,samples[i]));const n=v<0?v*32768:v*32767;const s=n|0;bytes[i*2]=s&255;bytes[i*2+1]=(s>>8)&255;}let binary="";for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));return btoa(binary);}
 function appendSamples(input){
  const ratio=audioContext.sampleRate/16000;
  const count=Math.floor(input.length/ratio);
  for(let i=0;i<count;i++){
   const pos=i*ratio,lo=Math.floor(pos),hi=Math.min(input.length-1,lo+1);
   sampleBuffer.push(input[lo]+(input[hi]-input[lo])*(pos-lo));
  }
  const chunkSize=64000;
  if(sampleBuffer.length>chunkSize*2)sampleBuffer=sampleBuffer.slice(-chunkSize*2);
  if(sampleBuffer.length<chunkSize||processing)return;
  const chunk=sampleBuffer.splice(0,chunkSize), processingSession=sessionId, enrollVoice=!voiceEnrolled;
  if(!enrollVoice)sampleBuffer=chunk.slice(-16000).concat(sampleBuffer);
  processing=true;
  bridge.appendAudio({pcm16le:pcmToBase64(chunk),sourceLanguage:sourceSelect.value,targetLanguage:targetSelect.value,enrollVoice}).then(result=>{
   if(processingSession!==sessionId||!active||!bothAccepted()||!localTrack?.enabled)return;
   const t=strings();
   if(enrollVoice){
    voiceEnrolled=result?.voiceEnrolled===true;
    sampleBuffer=[];
    sourceCaption.textContent=voiceEnrolled?t.voiceReady:t.enrollRetry;
    return;
   }
   if(result?.source){
    const source=String(result.source).trim();
    sourceCaption.textContent=source.slice(-420);
    targetCaption.textContent=result.translationFailed?t.translationFallback+" "+source:
      result.languageDetected===false?t.translationUnknown+" "+source:String(result.translated||source).trim().slice(-420);
   }
  }).catch(error=>{
   if(processingSession!==sessionId)return;
   targetCaption.textContent=strings().errorStart+(error.message||"error");
  }).finally(()=>{if(processingSession===sessionId)processing=false;});
 }
 async function attachAudioCapture(){
  const track=localTrack;
  if(track?.readyState!=="live")throw new Error(strings().errorAudio);
  const Ctx=window.AudioContext||window.webkitAudioContext;
  if(!Ctx)throw new Error(strings().errorAudio);
  const context=new Ctx();
  audioContext=context;
  await context.resume();
  if(context!==audioContext)return;
  audioSource=context.createMediaStreamSource(new MediaStream([track]));
  processor=context.createScriptProcessor(4096,1,1);
  silenceGain=context.createGain();
  silenceGain.gain.value=0;
  processor.onaudioprocess=event=>{
   if(!active||!bothAccepted()||!track.enabled||track.muted||track.readyState!=="live"){
    sampleBuffer=[];
    return;
   }
   appendSamples(event.inputBuffer.getChannelData(0));
  };
  audioSource.connect(processor);
  processor.connect(silenceGain);
  silenceGain.connect(context.destination);
 }
 async function start(){
  if(!callRef||!bothAccepted()||localTrack?.readyState!=="live"||active||loading)return;
  const id=++sessionId;
  failureMessage="";loading=true;notice="";render();
  try{
   bridge=resolveBridge();
   if(!bridge)throw new Error(strings().errorBridge);
   await attachAudioCapture();
   if(id!==sessionId)return;
   const listener=await bridge.addListener?.("modelProgress",event=>{
    if(id===sessionId)status(event.phase==="prepare"?strings().statusPreparingModel:strings().statusDownload+Math.round(event.percent||0)+"%");
   });
   if(id!==sessionId){listener?.remove();return;}
   bridgeListener=listener;
   const engine=await bridge.start({sourceLanguage:sourceSelect.value,targetLanguage:targetSelect.value});
   if(id!==sessionId)return;
   if(!engine?.speakerVerification)throw new Error(strings().errorBridge);
   bridgeListener?.remove();bridgeListener=null;
   active=true;sampleBuffer=[];voiceEnrolled=false;
   sourceCaption.textContent=strings().enrollVoice;
   targetCaption.textContent=strings().captionWaiting;
   captions.classList.add("visible");
   loading=false;render();panel.classList.remove("open");positionCaptions();
  }catch(error){
   if(id!==sessionId)return;
   stopTranslation();failureMessage=strings().errorStart+(error.message||"error");render();
  }
 }
 function stopTranslation(){sessionId++;active=false;loading=false;processing=false;voiceEnrolled=false;sampleBuffer=[];if(processor){processor.onaudioprocess=null;try{processor.disconnect()}catch(_){}processor=null;}if(audioSource){try{audioSource.disconnect()}catch(_){}audioSource=null;}if(silenceGain){try{silenceGain.disconnect()}catch(_){}silenceGain=null;}if(audioContext){audioContext.close().catch(()=>{});audioContext=null;}if(bridgeListener){bridgeListener.remove();bridgeListener=null;}if(bridge?.stop)bridge.stop().catch(()=>{});if(captions){captions.classList.remove("visible");if(sourceCaption)sourceCaption.textContent="";if(targetCaption)targetCaption.textContent="";}}
 function attach(ref,uid,otherUid){ensurePanel();if(callRef&&callRef.id!==ref?.id)detach();callRef=ref;ownUid=uid;peerUid=otherUid;const open=document.getElementById("klkVoiceOpen");if(open)open.hidden=false;watchConsent();render();}
 function setLocalTrack(track){
  const next=track?.kind==="audio"?track:null;
  if(localTrack===next)return;
  if(audioContext)stopTranslation();
  localTrack=next;render();
 }
 function detach(){stopTranslation();if(consentUnsub){consentUnsub();consentUnsub=null;}callRef=null;ownUid=null;peerUid=null;localTrack=null;consentState={};notice="";panel?.classList.remove("open");const open=document.getElementById("klkVoiceOpen");if(open)open.hidden=true;render();}
 window.KlkVoiceTranslation={attach,setLocalTrack,stop:detach};
})();
