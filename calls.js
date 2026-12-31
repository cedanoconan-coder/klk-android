/* Módulo de subtítulos locales integrado; evita una petición JS independiente. */
/* Subtítulos traducidos gratuitos: Whisper y ML Kit trabajan localmente en Android. */
(function(){
 "use strict";
 let callRef=null,ownUid=null,peerUid=null,localTrack=null,consentUnsub=null;
 let panel=null,statusNode=null,captions=null,sourceCaption=null,targetCaption=null,targetSelect=null;
 let acceptButton=null,startButton=null,stopButton=null,revokeButton=null;
 let consentState={},active=false,loading=false,notice="",failureMessage="",audioContext=null,audioSource=null,processor=null,silenceGain=null;
 let bridge=null,bridgeListener=null,processing=false,sampleBuffer=[],sourceTag=null,targetTag=null,sessionId=0;
 const supportedTargets=new Set(["es","en","fr","pl","de","it"]);
 const copy={
  es:{title:"🌐 Subtítulos traducidos gratis",privacy:"La voz recibida de la otra persona se procesa en este teléfono con modelos gratuitos. No se envía a OpenAI ni se cobra por minuto. La primera descarga necesita Internet y espacio. Ambas personas deben aceptar. Esta función muestra subtítulos traducidos; la voz traducida llegará después.",target:"Idioma que tú hablas",source:"La traducción usará el idioma que eligió la otra persona",accept:"Aceptar subtítulos locales",accepted:"✓ Aceptaste",start:"Iniciar subtítulos gratis",stop:"Detener subtítulos",revoke:"Retirar mi consentimiento",close:"Cerrar",statusIdle:"La llamada sigue normal. Para ver subtítulos, ambas personas deben aceptar.",statusOwn:"Aceptaste. Falta que la otra persona acepte.",statusPeer:"La otra persona aceptó. Acepta para continuar.",statusBoth:"Ambas personas aceptaron. Inicia los subtítulos cuando quieras.",statusTrack:"Esperando el audio de la otra persona…",enrollVoice:"Audio remoto conectado. Escuchando la voz de la otra persona.",voiceReady:"Audio remoto conectado. Escuchando la voz de la otra persona.",enrollRetry:"Audio remoto conectado. Escuchando la voz de la otra persona.",statusActive:"Subtítulos activos · idioma indicado por la otra persona",statusStopped:"Subtítulos detenidos.",statusRevoked:"Subtítulos detenidos y consentimiento retirado.",statusConsentLost:"El consentimiento dejó de estar activo. Subtítulos detenidos.",statusStarting:"Preparando modelos gratuitos en este teléfono…",statusPreparingModel:"Descarga completa; preparando el modelo en este teléfono…",statusPreparingTranslation:"Descargando el modelo de traducción elegido…",captionListening:"Escuchando el audio de la llamada…",captionWaiting:"La traducción aparecerá aquí.",audioDetected:"Audio recibido; convirtiendo voz a texto…",audioSilent:"No detecto audio de la otra persona. Comprueba que esté hablando y que no esté silenciada.",translationUnknown:"No pude detectar el idioma; aquí aparece la transcripción original:",translationFallback:"Traducción no disponible; transcripción original:",captionNoSpeech:"Todavía no reconozco palabras. Habla con claridad y continúa unos segundos.",statusDownload:"Descargando el modelo gratuito: ",sourceCaption:"Voz de la otra persona",targetCaption:"Traducción",errorConsent:"No se pudo registrar el consentimiento: ",errorRead:"No se pudo leer el consentimiento: ",errorStart:"No se pudieron iniciar los subtítulos locales: ",errorBridge:"No se encontró el motor nativo de subtítulos. Actualiza a la APK Android más reciente; en la versión web no se procesa audio.",errorModel:"No se pudo preparar el modelo. Conéctate a Internet para descargarlo una vez y vuelve a intentar.",errorAudio:"No se pudo leer el audio recibido de la llamada."},
  en:{title:"🌐 Free translated captions",privacy:"The other person’s incoming voice is processed on this phone with free models. It is not sent to OpenAI and there is no per-minute charge. The first download needs Internet and storage. Both people must accept. This feature shows translated captions; translated speech will come later.",target:"Language you speak",source:"Translation uses the language selected by the other person",accept:"Accept on-device captions",accepted:"✓ You accepted",start:"Start free captions",stop:"Stop captions",revoke:"Withdraw my consent",close:"Close",statusIdle:"The call continues normally. Both people must accept to show captions.",statusOwn:"You accepted. Waiting for the other person.",statusPeer:"The other person accepted. Accept to continue.",statusBoth:"Both people accepted. Start captions when ready.",statusTrack:"Waiting for the other person’s audio…",enrollVoice:"Incoming call audio connected. Listening to the other person.",voiceReady:"Incoming call audio connected. Listening to the other person.",enrollRetry:"Incoming call audio connected. Listening to the other person.",statusActive:"Captions active · using the language selected by the other person",statusStopped:"Captions stopped.",statusRevoked:"Captions stopped and consent withdrawn.",statusConsentLost:"Consent is no longer active. Captions stopped.",statusStarting:"Preparing free models on this phone…",statusPreparingModel:"Download complete; preparing the model on this phone…",statusPreparingTranslation:"Downloading the selected translation model…",captionListening:"Listening to call audio…",captionWaiting:"The translation will appear here.",audioDetected:"Audio received; converting speech to text…",audioSilent:"No incoming audio detected. Check that the other person is speaking and not muted.",translationUnknown:"Could not detect the language; showing the original transcript:",translationFallback:"Translation unavailable; original transcript:",captionNoSpeech:"No words recognized yet. Speak clearly for a few seconds.",statusDownload:"Downloading the free model: ",sourceCaption:"Other person’s voice",targetCaption:"Translation",errorConsent:"Could not record consent: ",errorRead:"Could not read consent: ",errorStart:"Could not start on-device captions: ",errorBridge:"The native captions engine was not found. Update to the latest Android APK; audio is not processed in the web version.",errorModel:"Could not prepare the model. Connect to the Internet to download it once, then retry.",errorAudio:"Could not read incoming call audio."},
  fr:{title:"🌐 Sous-titres traduits gratuits",privacy:"La voix reçue de l’autre personne est traitée sur ce téléphone avec des modèles gratuits. Elle n’est pas envoyée à OpenAI et aucun tarif à la minute ne s’applique. Le premier téléchargement nécessite Internet et de l’espace. Les deux personnes doivent accepter. Cette fonction affiche des sous-titres traduits ; la voix traduite viendra ensuite.",target:"Langue que vous parlez",source:"La traduction utilise la langue choisie par l’autre personne",accept:"Accepter les sous-titres locaux",accepted:"✓ Vous avez accepté",start:"Démarrer les sous-titres gratuits",stop:"Arrêter les sous-titres",revoke:"Retirer mon consentement",close:"Fermer",statusIdle:"L’appel continue normalement. Les deux personnes doivent accepter pour afficher les sous-titres.",statusOwn:"Vous avez accepté. En attente de l’autre personne.",statusPeer:"L’autre personne a accepté. Acceptez pour continuer.",statusBoth:"Les deux personnes ont accepté. Démarrez quand vous voulez.",statusTrack:"En attente de l’audio de l’autre personne…",enrollVoice:"Audio distant connecté. Écoute de l’autre personne.",voiceReady:"Audio distant connecté. Écoute de l’autre personne.",enrollRetry:"Audio distant connecté. Écoute de l’autre personne.",statusActive:"Sous-titres actifs · langue choisie par l’autre personne",statusStopped:"Sous-titres arrêtés.",statusRevoked:"Sous-titres arrêtés et consentement retiré.",statusConsentLost:"Le consentement n’est plus actif. Sous-titres arrêtés.",statusStarting:"Préparation des modèles gratuits sur ce téléphone…",statusPreparingModel:"Téléchargement terminé ; préparation du modèle sur ce téléphone…",statusPreparingTranslation:"Téléchargement du modèle de traduction choisi…",captionListening:"Écoute de l’audio de l’appel…",captionWaiting:"La traduction apparaîtra ici.",audioDetected:"Audio reçu ; transcription en cours…",audioSilent:"Aucun audio distant détecté. Vérifiez que l’autre personne parle et n’est pas en sourdine.",translationUnknown:"Langue non détectée ; transcription originale affichée :",translationFallback:"Traduction indisponible ; transcription originale :",captionNoSpeech:"Aucun mot reconnu. Parlez clairement pendant quelques secondes.",statusDownload:"Téléchargement du modèle gratuit : ",sourceCaption:"Voix de l’autre personne",targetCaption:"Traduction",errorConsent:"Impossible d’enregistrer le consentement : ",errorRead:"Impossible de lire le consentement : ",errorStart:"Impossible de démarrer les sous-titres locaux : ",errorBridge:"Le moteur natif de sous-titrage est introuvable. Installez la dernière APK Android ; l’audio n’est pas traité dans la version web.",errorModel:"Impossible de préparer le modèle. Connectez-vous à Internet pour le télécharger une fois, puis réessayez.",errorAudio:"Impossible de lire l’audio reçu de l’appel."}
 };
 function uiLanguage(){const select=document.getElementById("settingLanguage");const candidate=select?.value||(()=>{try{return JSON.parse(localStorage.getItem("klk-settings")||"{}").language||localStorage.getItem("klk-language")}catch(_){return"es"}})();return copy[candidate]?candidate:"es";}
 function strings(){return copy[uiLanguage()];}
 function preferredTarget(){let saved="";try{saved=localStorage.getItem("klk-call-target-language")||""}catch(_){}return supportedTargets.has(saved)?saved:uiLanguage();}
 function saveTarget(value){try{localStorage.setItem("klk-call-target-language",value)}catch(_){} }
 function bothAccepted(){return !!ownUid&&!!peerUid&&consentState[ownUid]?.status==="accepted"&&consentState[peerUid]?.status==="accepted";}
 function status(text){if(statusNode)statusNode.textContent=text||"";}
 function positionCaptions(){if(!captions||!panel)return;const overlay=document.getElementById("callOverlay");if(!overlay)return;const controls=document.getElementById("callControls");const height=window.visualViewport?.height||window.innerHeight;const panelOpen=panel.classList.contains("open")&&active;const top=panelOpen?panel.getBoundingClientRect().top:controls?.getBoundingClientRect().top;const bottom=Number.isFinite(top)&&top>0?Math.max(12,height-top+10):122;const available=height-bottom-12;captions.style.setProperty("bottom",bottom+"px","important");captions.style.setProperty("max-height",Math.max(56,Math.min(320,height*.30,available))+"px","important");captions.style.setProperty("visibility",panelOpen&&available<80?"hidden":"visible","important");}
 function updateStatus(){if(!panel)return;const t=strings(),own=consentState[ownUid]?.status,other=consentState[peerUid]?.status;if(loading){status(t.statusStarting);return;}if(failureMessage){status(failureMessage);return;}if(notice==="revoked"){status(t.statusRevoked);notice="";return;}if(notice==="stopped"){status(t.statusStopped);return;}if(notice==="consent-lost"){status(t.statusConsentLost);notice="";return;}if(active){status(t.statusActive);return;}if(own==="accepted"&&other==="accepted")status(localTrack?.readyState==="live"?t.statusBoth:t.statusTrack);else if(own==="accepted")status(t.statusOwn);else if(other==="accepted")status(t.statusPeer);else status(t.statusIdle);}
 function render(){
  if(!panel)return;const t=strings(),own=consentState[ownUid]?.status;
  panel.querySelector("#klkVoiceTitle").textContent=t.title;panel.querySelector("#klkVoicePrivacy").textContent=t.privacy;
  panel.querySelector("#klkVoiceTargetLabel").textContent=t.target;panel.querySelector("#klkVoiceSourceLabel").textContent=t.source;
  sourceTag.textContent=t.sourceCaption;targetTag.textContent=t.targetCaption;
  acceptButton.textContent=own==="accepted"?t.accepted:t.accept;acceptButton.disabled=loading;
  startButton.textContent=t.start;startButton.hidden=!bothAccepted()||active;startButton.disabled=loading||localTrack?.readyState!=="live";
  stopButton.textContent=t.stop;stopButton.hidden=!active;revokeButton.textContent=t.revoke;revokeButton.hidden=own!=="accepted";revokeButton.disabled=loading;
  targetSelect.disabled=loading;panel.querySelector("#klkVoiceClose").textContent=t.close;updateStatus();
 }
 function ensurePanel(){
  if(panel)return;
  const style=document.createElement("style");style.textContent="#klkVoiceTranslation{display:none;position:absolute;z-index:45;left:12px;right:12px;bottom:calc(102px + env(safe-area-inset-bottom));max-height:min(68vh,520px);overflow:auto;padding:16px;border:1px solid #ffffff44;border-radius:20px;background:#111827f5;color:#fff;box-shadow:0 12px 36px #0008;font:14px/1.45 system-ui}#klkVoiceTranslation.open{display:block}#klkVoiceTranslation h3{margin:0 0 8px;font-size:17px}#klkVoiceTranslation p{margin:6px 0 10px;color:#e5e7eb}#klkVoiceTranslation .klkVoiceActions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}#klkVoiceTranslation button,#klkVoiceTranslation select{border:1px solid #ffffff44;border-radius:12px;padding:10px 12px;background:#5b21b6;color:#fff;font:600 14px system-ui}#klkVoiceTranslation button:disabled{opacity:.55}#klkVoiceTranslation select{background:#252033}#klkVoiceTranslation [role=status]{position:sticky;top:-16px;z-index:2;min-height:24px;margin:10px -4px;padding:10px 12px;border:1px solid #a78bfa66;border-radius:12px;background:#171329;color:#f3e8ff;font-weight:700;box-shadow:0 4px 14px #0005}#klkVoiceCaptions{display:none;visibility:visible!important;opacity:1!important;position:fixed!important;left:max(12px,env(safe-area-inset-left))!important;right:max(12px,env(safe-area-inset-right))!important;bottom:calc(122px + env(safe-area-inset-bottom))!important;z-index:2147483647!important;max-height:min(30vh,320px);overflow-y:auto;overscroll-behavior:contain;padding:12px 16px;border:1px solid #ffffff42;border-radius:16px;background:#080b16f2;color:#fff;text-align:left;font:700 clamp(15px,4vw,19px)/1.4 system-ui;pointer-events:auto;touch-action:pan-y;text-shadow:0 1px 2px #000;box-shadow:0 6px 24px #0008;overflow-wrap:anywhere}#klkVoiceCaptions.visible{display:block}#klkVoiceCaptions .captionLabel{display:block;margin:0 0 3px;color:#d8b4fe;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}#klkVoiceCaptions .captionLine{display:block;min-height:1.2em}#klkVoiceCaptions .translatedLine{color:#fff}#klkVoiceOpen{width:auto!important;min-width:56px!important;padding:7px 10px!important;font-size:14px!important;font-weight:850!important;letter-spacing:.03em}#callOverlay.visible #callControls #klkVoiceOpen:not([hidden]){background:#6d28d9!important;border:2px solid #ddd6fe!important;box-shadow:0 0 14px #8b5cf6aa!important}#callOverlay.visible #callControls #klkVoiceOpen::before{content:'CC';font:850 14px/1 system-ui!important;letter-spacing:.03em!important;color:#fff}";document.head.append(style);
  const open=document.createElement("button");open.id="klkVoiceOpen";open.type="button";open.textContent="CC";open.title="Subtítulos de llamada";open.setAttribute("aria-label","Abrir subtítulos de llamada");open.hidden=true;document.getElementById("callControls")?.append(open);
  panel=document.createElement("section");panel.id="klkVoiceTranslation";panel.setAttribute("aria-label","Subtítulos de llamada");panel.innerHTML='<h3 id="klkVoiceTitle"></h3><p id="klkVoicePrivacy"></p><label id="klkVoiceTargetLabel" for="klkVoiceTarget"></label> <select id="klkVoiceTarget"><option value="es">Español</option><option value="en">English</option><option value="fr">Français</option><option value="pl">Polski</option><option value="de">Deutsch</option><option value="it">Italiano</option></select><p id="klkVoiceSourceLabel"></p><p id="klkVoiceStatus" role="status" aria-live="polite"></p><div class="klkVoiceActions"><button type="button" id="klkVoiceAccept"></button><button type="button" id="klkVoiceStart" hidden></button><button type="button" id="klkVoiceStop" hidden></button><button type="button" id="klkVoiceRevoke" hidden></button><button type="button" id="klkVoiceClose"></button></div>';document.getElementById("callOverlay")?.append(panel);
  captions=document.createElement("div");captions.id="klkVoiceCaptions";captions.setAttribute("role","status");captions.setAttribute("aria-live","polite");sourceTag=document.createElement("span");sourceTag.className="captionLabel";targetTag=document.createElement("span");targetTag.className="captionLabel";targetCaption=document.createElement("span");targetCaption.className="captionLine translatedLine";sourceCaption=document.createElement("span");sourceCaption.className="captionLine";captions.append(sourceTag,sourceCaption,targetTag,targetCaption);document.body.append(captions);
  statusNode=panel.querySelector("#klkVoiceStatus");targetSelect=panel.querySelector("#klkVoiceTarget");acceptButton=panel.querySelector("#klkVoiceAccept");startButton=panel.querySelector("#klkVoiceStart");stopButton=panel.querySelector("#klkVoiceStop");revokeButton=panel.querySelector("#klkVoiceRevoke");targetSelect.value=preferredTarget();targetSelect.addEventListener("change",changeTarget);
  open.addEventListener("click",()=>{panel.classList.toggle("open");positionCaptions()});panel.querySelector("#klkVoiceClose").addEventListener("click",()=>{panel.classList.remove("open");positionCaptions()});window.addEventListener("resize",positionCaptions);window.visualViewport?.addEventListener("resize",positionCaptions);if(typeof ResizeObserver==="function"){const observer=new ResizeObserver(positionCaptions);observer.observe(panel);const controls=document.getElementById("callControls");if(controls)observer.observe(controls);}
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
  const chunk=sampleBuffer.splice(0,chunkSize), processingSession=sessionId;
  sampleBuffer=chunk.slice(-16000).concat(sampleBuffer);
  processing=true;
  bridge.appendAudio({pcm16le:pcmToBase64(chunk),sourceLanguage:consentState[peerUid]?.targetLanguage,targetLanguage:targetSelect.value}).then(result=>{
   if(processingSession!==sessionId||!active||!bothAccepted()||!localTrack?.enabled)return;
   const t=strings();
   if(result?.noSpeech){sourceCaption.textContent=t.captionNoSpeech;return;}
   if(result?.source){
    const source=String(result.source).trim();
    sourceCaption.textContent=source.slice(-420);
    targetCaption.textContent=result.translationFailed?t.translationFallback+" "+source:String(result.translated||source).trim().slice(-420);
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
    if(id===sessionId)status(event.phase==="prepare"?strings().statusPreparingModel:event.phase==="translation"?strings().statusPreparingTranslation:strings().statusDownload+Math.round(event.percent||0)+"%");
   });
   if(id!==sessionId){listener?.remove();return;}
   bridgeListener=listener;
   const engine=await bridge.start({sourceLanguage:consentState[peerUid]?.targetLanguage,targetLanguage:targetSelect.value});
   if(id!==sessionId)return;
   bridgeListener?.remove();bridgeListener=null;
   active=true;sampleBuffer=[];
   sourceCaption.textContent=strings().enrollVoice;
   targetCaption.textContent=strings().captionWaiting;
   captions.classList.add("visible");positionCaptions();
   loading=false;render();panel.classList.remove("open");positionCaptions();
  }catch(error){
   if(id!==sessionId)return;
   stopTranslation();failureMessage=strings().errorStart+(error.message||"error");render();
  }
 }
 function stopTranslation(){sessionId++;active=false;loading=false;processing=false;sampleBuffer=[];if(processor){processor.onaudioprocess=null;try{processor.disconnect()}catch(_){}processor=null;}if(audioSource){try{audioSource.disconnect()}catch(_){}audioSource=null;}if(silenceGain){try{silenceGain.disconnect()}catch(_){}silenceGain=null;}if(audioContext){audioContext.close().catch(()=>{});audioContext=null;}if(bridgeListener){bridgeListener.remove();bridgeListener=null;}if(bridge?.stop)bridge.stop().catch(()=>{});if(captions){captions.classList.remove("visible");if(sourceCaption)sourceCaption.textContent="";if(targetCaption)targetCaption.textContent="";}}
 function attach(ref,uid,otherUid){ensurePanel();if(callRef&&callRef.id!==ref?.id)detach();callRef=ref;ownUid=uid;peerUid=otherUid;const open=document.getElementById("klkVoiceOpen");if(open)open.hidden=false;watchConsent();render();}
 function setIncomingTrack(track){
  const next=track?.kind==="audio"?track:null;
  if(localTrack===next)return;
  if(audioContext)stopTranslation();
  localTrack=next;render();
 }
 function detach(){stopTranslation();if(consentUnsub){consentUnsub();consentUnsub=null;}callRef=null;ownUid=null;peerUid=null;localTrack=null;consentState={};notice="";panel?.classList.remove("open");const open=document.getElementById("klkVoiceOpen");if(open)open.hidden=true;render();}
 window.KlkVoiceTranslation={attach,setIncomingTrack,stop:detach};
})();

/* klk: llamadas privadas WebRTC con señalización Firestore */
(function(){
 const $=id=>document.getElementById(id);
 const configuredTurn=Array.isArray(window.KLK_TURN_SERVERS)?window.KLK_TURN_SERVERS:[];
 const ICE_CONFIG={iceServers:[{urls:["stun:stun.l.google.com:19302","stun:stun1.l.google.com:19302"]},...configuredTurn]};
 let currentUid=null, incomingUnsub=null, activeCallUnsub=null, localStream=null, remoteAudioTrack=null, peer=null, callRef=null;
 let callPeople=new Map(), callDirectoryPeople=new Map(), callConversationPeople=new Map();
 let callProfileEpoch=0;
 const callProfileReads=new Map();
 const CALL_PROFILE_TTL=300000;
 let callRole=null, callMode="audio", callState=null, callStarting=false, remoteCandidatesUnsub=null, localCandidatesUnsub=null, queuedCandidates=[];
 let cameraSwitchOperation=null;
 let incomingCall=null, incomingDocUnsub=null, ringTimeout=null, muted=false, cameraOff=false, cameraFacingMode="user", ending=false, pendingLocalCandidates=[];
 const overlay=$("callOverlay");
 let klkVoiceAttachedCallId=null;
 function klkVoiceAttach(){
  if(!window.KlkVoiceTranslation||!callRef||callState!=="active")return;
  if(klkVoiceAttachedCallId!==callRef.id){window.KlkVoiceTranslation.attach(callRef,currentUid,klkPeerUid);klkVoiceAttachedCallId=callRef.id;}
  window.KlkVoiceTranslation.setIncomingTrack(remoteAudioTrack);
 }
 // Keep the visual theme separate from call signaling and media handling.
 if(!document.getElementById("klkPurpleCallTheme")){
  const theme=document.createElement("link");
  theme.id="klkPurpleCallTheme";
  theme.rel="stylesheet";
  theme.href="./klk-call-theme.css?v=4";
  document.head.appendChild(theme);
 }

 // Prevent Android's native Copy/Select all toolbar inside the active call screen.
 // Scoped to the call overlay so chat message selection remains available.
 const klkCallSelectionStyle=document.createElement("style");
 klkCallSelectionStyle.textContent="#callOverlay,#callOverlay *{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}#callOverlay input,#callOverlay textarea{user-select:text!important;-webkit-user-select:text!important}";
 document.head.appendChild(klkCallSelectionStyle);
 overlay?.addEventListener("contextmenu",event=>{if(overlay.classList.contains("visible"))event.preventDefault()});
 overlay?.addEventListener("selectstart",event=>{if(overlay.classList.contains("visible"))event.preventDefault()});
 overlay?.addEventListener("pointerdown",()=>{
  if(!overlay.classList.contains("visible"))return;
  const selection=window.getSelection?.();
  if(selection&&!selection.isCollapsed)selection.removeAllRanges();
 },{passive:true});

 // Gestos KLK: reactions travel privately over the existing WebRTC connection.
 let klkReactionChannel=null;
 const klkReactionChoices=["👍","❤️","😂","👏","🎉","😍","🥰","😘","😮","😢","🔥","💜","🙌","🤩","😎","💯"];
 const klkReactionBar=document.createElement("div");
 klkReactionBar.id="klkReactionBar";
 klkReactionBar.setAttribute("aria-label","Reacciones de videollamada");
 klkReactionBar.style.cssText="display:none;position:absolute;bottom:calc(115px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:min(94vw,480px);flex-direction:row;flex-wrap:nowrap;gap:7px;align-items:center;justify-content:flex-start;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;scroll-snap-type:x proximity;padding:8px 10px;z-index:30;box-sizing:border-box;scrollbar-width:none;-webkit-overflow-scrolling:touch;background:#151922bb;backdrop-filter:blur(12px);border:1px solid #ffffff33;border-radius:22px;box-shadow:0 6px 20px #0005;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none";
 const klkReactionLayer=document.createElement("div");
 klkReactionLayer.style.cssText="position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:15";
 const klkReactionStyle=document.createElement("style");
 klkReactionStyle.textContent=`#klkReactionBar[style*="display: flex"]{display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;grid-template-columns:none!important}#klkReactionBar,#klkReactionBar *{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}#klkReactionBar::-webkit-scrollbar{display:none}@keyframes klkReactionFloat{0%{transform:translate3d(0,20px,0) scale(.35) rotate(-15deg);opacity:0;filter:blur(3px)}15%{opacity:1;filter:blur(0);transform:translate3d(0,0,0) scale(1.22) rotate(8deg)}38%{transform:translate3d(18px,-75px,0) scale(1.05) rotate(-8deg)}70%{opacity:1;transform:translate3d(-12px,-175px,0) scale(1.35) rotate(9deg)}100%{transform:translate3d(16px,-275px,0) scale(1.65) rotate(-6deg);opacity:0}}@keyframes klkReactionSpark{0%{opacity:0;transform:translate(-50%,-50%) scale(.3)}30%{opacity:1}100%{opacity:0;transform:translate(-50%,-50%) scale(2.1)}}#klkReactionBar button{flex:0 0 47px;scroll-snap-align:center;width:47px;height:47px;border:1px solid #ffffff80;border-radius:18px;background:linear-gradient(145deg,#ffffff55,#ffffff18);box-shadow:0 4px 12px #0004,inset 0 1px 2px #fff8;font-size:27px;padding:0;touch-action:manipulation;transition:transform .16s ease,background .16s ease}#klkReactionBar button:active{transform:scale(1.18);background:#ffffff66}#klkReactionBar button:focus-visible{outline:3px solid #e8d5ff;outline-offset:2px}.klkReactionBubble{position:absolute;bottom:12%;font-size:clamp(65px,15vw,100px);line-height:1;filter:drop-shadow(0 8px 9px #0008);animation:klkReactionFloat 2.5s cubic-bezier(.2,.7,.25,1) forwards;will-change:transform,opacity;white-space:nowrap}.klkReactionSpark{position:absolute;left:50%;top:50%;width:80px;height:80px;border-radius:50%;border:3px solid #f4c7ff;box-shadow:0 0 24px #e3b4ff;animation:klkReactionSpark .8s ease-out forwards}@media(prefers-reduced-motion:reduce){.klkReactionBubble{animation-duration:.9s}.klkReactionSpark{display:none}#klkReactionBar button{transition:none}}`;
 document.head.append(klkReactionStyle);
 $("callVideoStage")?.append(klkReactionLayer);
 $("callControls")?.parentNode?.insertBefore(klkReactionBar,$("callControls"));
 function klkShowReaction(emoji,remote=false){
  if(!klkReactionChoices.includes(emoji)||callMode!=="video"||!overlay.classList.contains("visible"))return;
  const el=document.createElement("span");el.className="klkReactionBubble";el.textContent=emoji;el.setAttribute("aria-label",remote?"Reacción recibida":"Reacción enviada");
  el.style.left=(remote?58+Math.random()*19:12+Math.random()*20)+"%";
  const spark=document.createElement("span");spark.className="klkReactionSpark";spark.setAttribute("aria-hidden","true");el.append(spark);
  klkReactionLayer.append(el);setTimeout(()=>el.remove(),2600);
 }
 function klkAttachReactionChannel(channel){
  klkReactionChannel=channel;
  channel.addEventListener("open",()=>{klkLooksBroadcast()});
  channel.onmessage=event=>{try{const data=JSON.parse(event.data);if(data?.type==="klk-reaction"&&klkReactionChoices.includes(data.emoji))klkShowReaction(data.emoji,true);if(data?.type==="klk-look"&&["","😎","🧢","👩‍🦰","👑","🤠","🥸"].includes(data.emoji)){klkLookSetGraphic(klkLooksRemote,data.emoji);klkLooksRemote.style.display=data.emoji?"block":"none"}}catch(e){}};
  channel.onclose=()=>{if(klkReactionChannel===channel){klkReactionChannel=null;klkStopReactionRepeat()}};
 }
 // A held reaction repeats until the finger/mouse is released; keyboard activation sends once.
 let klkReactionRepeatTimer=null;
 let klkReactionHeldPointer=null;
 function klkStopReactionRepeat(){
  if(klkReactionRepeatTimer!==null){clearInterval(klkReactionRepeatTimer);klkReactionRepeatTimer=null;}
  klkReactionHeldPointer=null;
 }
 function klkSendReaction(emoji){
  if(klkReactionChannel?.readyState!=="open"||callMode!=="video"||!overlay.classList.contains("visible"))return false;
  klkShowReaction(emoji);
  try{klkReactionChannel.send(JSON.stringify({type:"klk-reaction",emoji}));return true;}
  catch(error){klkStopReactionRepeat();return false;}
 }
 for(const emoji of klkReactionChoices){
  const button=document.createElement("button");button.type="button";button.textContent=emoji;button.setAttribute("aria-label","Mantener presionado para enviar reacción "+emoji);
  button.style.touchAction="pan-x";button.draggable=false;button.addEventListener("contextmenu",event=>event.preventDefault());button.addEventListener("selectstart",event=>event.preventDefault());
  button.addEventListener("pointerdown",event=>{event.preventDefault();
   if(event.button!==0||klkReactionHeldPointer!==null)return;
   klkReactionHeldPointer=event.pointerId;
   if(!klkSendReaction(emoji)){klkStopReactionRepeat();return;}
   try{button.setPointerCapture(event.pointerId)}catch(error){}
   klkReactionRepeatTimer=setInterval(()=>{if(!klkSendReaction(emoji))klkStopReactionRepeat()},320);
  });
  const stop=event=>{if(klkReactionHeldPointer===event.pointerId)klkStopReactionRepeat()};
  button.addEventListener("pointerup",stop);
  button.addEventListener("pointercancel",stop);
  button.addEventListener("lostpointercapture",stop);
  button.addEventListener("click",event=>{if(event.detail===0)klkSendReaction(emoji)});
  klkReactionBar.append(button);
 }
 // KLK Looks: first-stage local accessory preview (no camera-track modification).
 const klkLooksButton=document.createElement("button");
 klkLooksButton.type="button";klkLooksButton.textContent="🎭 Efectos";
 klkLooksButton.setAttribute("aria-label","Abrir accesorios de cámara");
 klkLooksButton.style.cssText="display:none;border-radius:18px;padding:8px 12px;border:1px solid #ffffff55;background:#33244dcc;color:white;font-weight:600";
 const klkLooksTray=document.createElement("div");
 klkLooksTray.style.cssText="display:none;position:absolute;bottom:calc(175px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:min(92vw,360px);padding:10px;gap:8px;flex-wrap:wrap;justify-content:center;background:#181423dd;border-radius:18px;z-index:32;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none";
 klkLooksTray.setAttribute("aria-label","Accesorios virtuales de prueba");
 const klkLooksPreview=document.createElement("div");
 klkLooksPreview.setAttribute("aria-hidden","true");
 klkLooksPreview.style.cssText="position:absolute;top:8%;left:50%;transform:translateX(-50%);font-size:clamp(60px,18vw,110px);pointer-events:none;z-index:18;display:none;filter:drop-shadow(0 5px 8px #0008)";
 const klkLooksRemote=document.createElement("div");
 klkLooksRemote.setAttribute("aria-label","Accesorio de la otra persona");
 klkLooksRemote.style.cssText="display:none;position:absolute;top:10%;left:50%;transform:translateX(-50%);font-size:clamp(60px,18vw,110px);pointer-events:none;z-index:17;filter:drop-shadow(0 5px 8px #0008)";
 $("callVideoStage")?.append(klkLooksRemote);
 let klkLooksDetector=null,klkLooksTimer=null,klkLooksBusy=false,klkLooksFallbackLoading=null,klkLooksFallback=null,klkLooksFace=null;
 let klkLooksMesh=null,klkLooksMeshLoading=null,klkLooksLandmarks=null;
 function klkLooksLoadMesh(){
  if(klkLooksMeshLoading)return klkLooksMeshLoading;
  klkLooksMeshLoading=new Promise((resolve,reject)=>{
   if(window.FaceMesh){resolve(window.FaceMesh);return}
   const script=document.createElement("script");
   script.src="https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4/face_mesh.js";
   script.crossOrigin="anonymous";
   script.onload=()=>window.FaceMesh?resolve(window.FaceMesh):reject(new Error("FaceMesh no disponible"));
   script.onerror=()=>reject(new Error("No se pudo cargar FaceMesh"));
   document.head.append(script);
  }).then(Mesh=>{
   klkLooksMesh=new Mesh({locateFile:file=>"https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4/"+file});
   klkLooksMesh.setOptions({maxNumFaces:1,refineLandmarks:true,minDetectionConfidence:0.5,minTrackingConfidence:0.5});
   klkLooksMesh.onResults(results=>{klkLooksLandmarks=results.multiFaceLandmarks?.[0]||null});
  }).catch(error=>{console.warn("KLK Looks: FaceMesh no disponible",error);klkLooksMesh=null});
  return klkLooksMeshLoading;
 }
 function klkLooksPositionMesh(points,video){
  const rect=video.getBoundingClientRect(),stage=$("callVideoStage").getBoundingClientRect();
  if(!rect.width||!rect.height||!video.videoWidth||!video.videoHeight)return;
  const scale=getComputedStyle(video).objectFit==="cover"?Math.max(rect.width/video.videoWidth,rect.height/video.videoHeight):Math.min(rect.width/video.videoWidth,rect.height/video.videoHeight);
  const renderW=video.videoWidth*scale,renderH=video.videoHeight*scale;
  const map=p=>({x:rect.left+(rect.width-renderW)/2+p.x*renderW-stage.left,y:rect.top+(rect.height-renderH)/2+p.y*renderH-stage.top});
  const left=map(points[33]),right=map(points[263]),brow=map(points[10]),chin=map(points[152]),nose=map(points[1]);
  const eyeDistance=Math.hypot(right.x-left.x,right.y-left.y);
  const angle=Math.atan2(right.y-left.y,right.x-left.x)*180/Math.PI;
  const type=klkLooksSelected;
  const isGlasses=type==="😎",isMustache=type==="🥸",isHair=type==="👩‍🦰";
  const width=Math.max(55,Math.min(340,eyeDistance*(isGlasses?2.05:isMustache?1.25:isHair?3.25:type==="🧢"?1.75:2.75)));
  const x=(left.x+right.x)/2;
  const y=isGlasses?(left.y+right.y)/2:isMustache?nose.y+eyeDistance*.42:isHair?brow.y-eyeDistance*.47:type==="🧢"?brow.y-eyeDistance*.36:brow.y-eyeDistance*.68;
  klkLooksPreview.style.left=x+"px";klkLooksPreview.style.top=y+"px";
  klkLooksPreview.style.width=width+"px";
  klkLooksPreview.style.height=(width*(isHair?.82:isGlasses?.50:isMustache?.38:type==="🧢"?.62:.54))+"px";
  const yaw=(type==="😎"||type==="🧢")?Math.max(-28,Math.min(28,(nose.x-x)/Math.max(1,eyeDistance)*75)):0;
  klkLooksPreview.style.transform="translate(-50%,-50%) perspective(520px) rotateZ("+angle.toFixed(1)+"deg) rotateY("+yaw.toFixed(1)+"deg)";
  if(type==="🧢"&&klkCap3D&&klkCap3D.canvas.isConnected)klkCap3D.render(yaw*Math.PI/180,angle*Math.PI/180);
  klkLooksPreview.style.display="block";
 }

 function klkLooksLoadFallback(){
  if(klkLooksFallbackLoading)return klkLooksFallbackLoading;
  klkLooksFallbackLoading=new Promise((resolve,reject)=>{
   if(window.FaceDetection){resolve(window.FaceDetection);return}
   const script=document.createElement("script");
   script.src="https://cdn.jsdelivr.net/npm/@mediapipe/face_detection@0.4/face_detection.js";
   script.crossOrigin="anonymous";
   script.onload=()=>window.FaceDetection?resolve(window.FaceDetection):reject(new Error("Detector facial no disponible"));
   script.onerror=()=>reject(new Error("No se pudo cargar el detector facial"));
   document.head.append(script);
  }).then(Detector=>{
   klkLooksFallback=new Detector({locateFile:file=>"https://cdn.jsdelivr.net/npm/@mediapipe/face_detection@0.4/"+file});
   klkLooksFallback.setOptions({model:"short",minDetectionConfidence:0.5});
   klkLooksFallback.onResults(results=>{
    const box=results.detections?.[0]?.boundingBox;
    klkLooksFace=box?{xCenter:box.xCenter,yCenter:box.yCenter,width:box.width,height:box.height}:null;
   });
  }).catch(error=>{console.warn("KLK Looks: seguimiento facial no disponible",error);klkLooksFallback=null});
  return klkLooksFallbackLoading;
 }
 function klkLooksPosition(f,video){
  const rect=video.getBoundingClientRect(),stage=$("callVideoStage").getBoundingClientRect();
  if(!rect.width||!rect.height||!video.videoWidth||!video.videoHeight)return;
  const style=getComputedStyle(video),fit=style.objectFit;
  const scale=fit==="cover"?Math.max(rect.width/video.videoWidth,rect.height/video.videoHeight):Math.min(rect.width/video.videoWidth,rect.height/video.videoHeight);
  const renderedW=video.videoWidth*scale,renderedH=video.videoHeight*scale;
  const x=rect.left+(rect.width-renderedW)/2+(f.x+f.width/2)*scale-stage.left;
  const y=rect.top+(rect.height-renderedH)/2+(f.y+(klkLooksSelected==="😎"?.42:klkLooksSelected==="🧢"?.04:.02)*f.height)*scale-stage.top;
  klkLooksPreview.style.left=x+"px";klkLooksPreview.style.top=y+"px";
  klkLooksPreview.style.transform="translate(-50%,-50%)";
  const width=Math.max(60,Math.min(260,f.width*scale*(klkLooksSelected==="😎"?1.18:klkLooksSelected==="🧢"?1.06:1.55)));
  klkLooksPreview.style.width=width+"px";klkLooksPreview.style.height=(width*(klkLooksSelected==="👩‍🦰"?.95:.55))+"px";
  klkLooksPreview.style.display="block";
 }

 if(typeof window.FaceDetector==="function"){try{klkLooksDetector=new window.FaceDetector({fastMode:true,maxDetectedFaces:1})}catch(e){klkLooksDetector=null}}
 async function klkLooksTrack(){
  const video=$("localVideo");
  if(klkLooksBusy||!klkLooksSelected||!video||video.readyState<2||!overlay.classList.contains("visible"))return;
  klkLooksBusy=true;
  try{
   if(klkLooksMesh){
    klkLooksLandmarks=null;
    await klkLooksMesh.send({image:video});
    if(klkLooksLandmarks){klkLooksPositionMesh(klkLooksLandmarks,video);return}
   }
   let face=null;
   if(klkLooksDetector){
    try{const faces=await klkLooksDetector.detect(video);face=faces[0]?.boundingBox||null}
    catch(e){klkLooksDetector=null}
   }
   if(!klkLooksDetector){
    await klkLooksLoadFallback();
    if(klkLooksFallback){
     klkLooksFace=null;
     await klkLooksFallback.send({image:video});
     const f=klkLooksFace;
     if(f)face={x:(f.xCenter-f.width/2)*video.videoWidth,y:(f.yCenter-f.height/2)*video.videoHeight,width:f.width*video.videoWidth,height:f.height*video.videoHeight};
    }
   }
   if(face)klkLooksPosition(face,video);
   else if(klkLooksDetector||klkLooksFallback)klkLooksPreview.style.display="none";
  }catch(e){console.warn("KLK Looks: error de seguimiento",e)}
  finally{klkLooksBusy=false}
 }
 function klkLooksBroadcast(){
  if(klkReactionChannel?.readyState==="open"){try{klkReactionChannel.send(JSON.stringify({type:"klk-look",emoji:klkLooksSelected}))}catch(e){}}
 }
 const klkLookArtwork={
  "😎":'<svg viewBox="0 0 320 160" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="gold" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="#fff3b7"/><stop offset=".22" stop-color="#c5a05b"/><stop offset=".45" stop-color="#654a25"/><stop offset=".7" stop-color="#e5c77f"/><stop offset="1" stop-color="#654624"/></linearGradient><linearGradient id="aviatorLens" x1=".1" y1="0" x2=".85" y2="1"><stop stop-color="#8f9b76" stop-opacity=".94"/><stop offset=".32" stop-color="#445948" stop-opacity=".97"/><stop offset=".75" stop-color="#192e29" stop-opacity=".98"/><stop offset="1" stop-color="#091716" stop-opacity=".98"/></linearGradient><linearGradient id="reflection" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="#ffffff" stop-opacity=".52"/><stop offset=".35" stop-color="#e4f2ff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="depth" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="2.8"/></filter></defs><path d="M13 36 L2 29 L0 35 L13 47 M307 36 L318 29 L320 35 L307 47" stroke="#48371e" stroke-width="8" fill="none"/><path d="M14 35 Q82 13 139 36 Q159 43 181 36 Q238 13 306 35" fill="none" stroke="#000" stroke-opacity=".32" stroke-width="13" filter="url(#depth)"/><path d="M15 36 Q80 16 140 36 Q160 45 180 36 Q240 16 305 36" fill="none" stroke="url(#gold)" stroke-width="7" stroke-linecap="round"/><path d="M22 39 Q73 23 140 41 Q144 96 108 134 Q84 155 52 132 Q20 105 22 39Z" fill="url(#aviatorLens)" stroke="url(#gold)" stroke-width="6"/><path d="M298 39 Q247 23 180 41 Q176 96 212 134 Q236 155 268 132 Q300 105 298 39Z" fill="url(#aviatorLens)" stroke="url(#gold)" stroke-width="6"/><path d="M31 44 Q83 30 131 46 L126 72 Q77 52 32 74Z M289 44 Q237 30 189 46 L194 72 Q243 52 288 74Z" fill="url(#reflection)"/><path d="M140 44 Q160 28 180 44 M142 56 Q160 40 178 56" stroke="url(#gold)" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M15 38 L3 32 M305 38 L317 32" stroke="#e4c77e" stroke-width="5" stroke-linecap="round"/></svg>',
  "🧢":'<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="fabric" x1=".05" y1="0" x2=".9" y2="1"><stop stop-color="#526c83"/><stop offset=".24" stop-color="#263c53"/><stop offset=".65" stop-color="#17283b"/><stop offset="1" stop-color="#0b1727"/></linearGradient><linearGradient id="visor" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="#344c64"/><stop offset=".52" stop-color="#1a2c42"/><stop offset="1" stop-color="#0a1524"/></linearGradient><pattern id="weave" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 1 L5 1 M1 0 L1 5" stroke="#d4e3ed" stroke-opacity=".07" stroke-width=".6"/></pattern><filter id="capshadow" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="3"/></filter></defs><path d="M51 120 Q43 28 111 13 Q161 -2 210 16 Q278 40 269 121Z" fill="#000" opacity=".35" filter="url(#capshadow)"/><path d="M47 117 Q41 33 112 16 Q160 -1 211 18 Q274 40 272 117 Q161 135 47 117Z" fill="url(#fabric)" stroke="#101b29" stroke-width="4"/><path d="M47 117 Q41 33 112 16 Q160 -1 211 18 Q274 40 272 117 Q161 135 47 117Z" fill="url(#weave)"/><path d="M160 10 Q149 61 160 116" stroke="#a6bfd0" stroke-opacity=".28" stroke-width="2.5" fill="none"/><path d="M51 112 Q158 88 270 112" stroke="#d5e2eb" stroke-opacity=".3" stroke-width="2" fill="none"/><path d="M45 111 Q159 92 274 111 Q309 119 316 138 Q287 173 161 169 Q37 174 5 138 Q10 120 45 111Z" fill="url(#visor)" stroke="#0c1726" stroke-width="5"/><path d="M14 138 Q157 155 306 138" stroke="#a3b6c6" stroke-opacity=".42" stroke-width="2.2" fill="none"/><path d="M24 146 Q155 170 296 146" stroke="#0b1320" stroke-opacity=".55" stroke-width="3" fill="none"/><ellipse cx="160" cy="11" rx="8" ry="5" fill="#344d62" stroke="#142338" stroke-width="2"/><path d="M73 54 Q102 26 140 28" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="8" stroke-linecap="round"/></svg>',
  "👩‍🦰":'<svg viewBox="0 0 240 180" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="hair" x2="1" y2="1"><stop stop-color="#f5ad4d"/><stop offset=".55" stop-color="#9c4328"/><stop offset="1" stop-color="#57221d"/></linearGradient></defs><path d="M26 176 Q-1 91 31 41 Q65 -7 122 9 Q190 -8 214 52 Q244 115 213 176 L177 166 Q205 78 158 48 Q117 18 78 50 Q33 80 62 168Z" fill="url(#hair)" stroke="#72351e" stroke-width="5"/><path d="M47 49 Q111 88 193 44" fill="none" stroke="#f6bf77" opacity=".45" stroke-width="8"/></svg>',
  "👑":'<svg viewBox="0 0 240 120" xmlns="http://www.w3.org/2000/svg"><path d="M16 25 L68 65 L120 6 L172 65 L224 25 L207 103 L33 103Z" fill="#e8b643" stroke="#9d6a17" stroke-width="7"/><path d="M35 88 H206 V110 H35Z" fill="#f8d56a" stroke="#9d6a17" stroke-width="5"/><circle cx="120" cy="75" r="12" fill="#a94acb"/><circle cx="69" cy="77" r="8" fill="#4a9ee8"/><circle cx="173" cy="77" r="8" fill="#e64f64"/></svg>',
  "🤠":'<svg viewBox="0 0 240 130" xmlns="http://www.w3.org/2000/svg"><path d="M48 93 Q58 9 118 12 Q183 10 192 93" fill="#b87535" stroke="#603b1c" stroke-width="6"/><path d="M46 79 Q120 101 194 79 L193 98 Q120 120 47 98Z" fill="#6b3b20"/><path d="M11 90 Q49 112 117 102 Q189 112 228 89 Q242 118 198 121 Q113 133 35 120 Q-1 117 11 90Z" fill="#a8662f" stroke="#603b1c" stroke-width="5"/></svg>',
  "🥸":'<svg viewBox="0 0 240 90" xmlns="http://www.w3.org/2000/svg"><path d="M119 30 Q85 -2 45 21 Q19 42 40 66 Q65 83 119 49 Q175 83 201 66 Q223 42 195 21 Q156 -2 119 30Z" fill="#3b261c" stroke="#1b1513" stroke-width="5"/><path d="M48 30 Q78 17 107 38 M131 38 Q162 17 192 30" fill="none" stroke="#9a7456" opacity=".5" stroke-width="5"/></svg>'
 };
 let klkCap3D=null,klkCapLoading=null;
 async function klkCapEnsure(){
  if(klkCap3D)return klkCap3D;
  if(klkCapLoading)return klkCapLoading;
  klkCapLoading=(async()=>{
   const THREE=await import("https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js");
   const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
   renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.setSize(320,200,false);
   renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
   renderer.domElement.style.cssText="display:block;width:100%;height:100%;pointer-events:none";
   const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(34,1.6,.1,100);
   camera.position.set(0,.15,6.5);camera.lookAt(0,.05,0);
   scene.add(new THREE.HemisphereLight(0xffffff,0x303039,2.2));
   const light=new THREE.DirectionalLight(0xffffff,2.6);light.position.set(-3,5,6);scene.add(light);
   const fill=new THREE.DirectionalLight(0x9daac4,.8);fill.position.set(4,1,-2);scene.add(fill);
   const cap=new THREE.Group();scene.add(cap);
   const fabric=new THREE.MeshStandardMaterial({color:0x15171b,roughness:.91,metalness:0,side:THREE.DoubleSide});
   const seam=new THREE.MeshStandardMaterial({color:0x34363a,roughness:1});
   const brimMat=new THREE.MeshStandardMaterial({color:0x111318,roughness:.85,side:THREE.DoubleSide});
   const dome=new THREE.Mesh(new THREE.SphereGeometry(1.16,48,24,0,Math.PI*2,0,Math.PI*.52),fabric);
   dome.scale.set(1,.78,.88);dome.position.y=-.19;cap.add(dome);
   const rim=new THREE.Mesh(new THREE.TorusGeometry(1.14,.022,8,64,Math.PI),seam);
   rim.rotation.x=Math.PI/2;rim.position.y=-.19;rim.position.z=.01;cap.add(rim);
   const seamPoints=[];for(let i=0;i<=28;i++){let t=i/28*Math.PI*.51;seamPoints.push(new THREE.Vector3(0,-.19+.78*Math.cos(t),.88*Math.sin(t)))}
   const seamCurve=new THREE.CatmullRomCurve3(seamPoints);cap.add(new THREE.Mesh(new THREE.TubeGeometry(seamCurve,32,.008,5,false),seam));
   const brimShape=new THREE.Shape();
   brimShape.moveTo(-1.05,0);brimShape.quadraticCurveTo(-1.24,-.36,-1.34,-.76);
   brimShape.quadraticCurveTo(0,-1.14,1.34,-.76);
   brimShape.quadraticCurveTo(1.24,-.36,1.05,0);
   brimShape.quadraticCurveTo(0,-.24,-1.05,0);
   const brimGeo=new THREE.ExtrudeGeometry(brimShape,{depth:.055,bevelEnabled:true,bevelThickness:.025,bevelSize:.018,bevelSegments:2,curveSegments:28});
   const brim=new THREE.Mesh(brimGeo,brimMat);
   brim.rotation.x=-Math.PI/2.9;brim.position.set(0,-.22,.77);cap.add(brim);
   const button=new THREE.Mesh(new THREE.SphereGeometry(.065,12,8),fabric);button.position.y=.61;cap.add(button);
   cap.rotation.x=-.1;
   const state={renderer,scene,camera,cap,canvas:renderer.domElement,render(yaw=0,roll=0){cap.rotation.y=yaw;cap.rotation.z=roll;renderer.render(scene,camera)}};
   state.render();klkCap3D=state;return state;
  })().catch(e=>{console.warn("KLK gorra 3D no disponible",e);return null}).finally(()=>{klkCapLoading=null});
  return klkCapLoading;
 }
 function klkLookSetGraphic(target,emoji){
  target.replaceChildren();
  if(!emoji)return;
  const photographic={"😎":"./assets/klk_gafas_aviator_fotograficas.webp","🧢":"./assets/klk_gorra_fotografica.webp"};
  const fallback=()=>{
   if(emoji==="🧢"){klkCapEnsure().then(model=>{if(model&&klkLooksSelected==="🧢"&&target===klkLooksPreview){target.replaceChildren(model.canvas);model.render()}});return}
   const svg=klkLookArtwork[emoji];
   if(svg){const img=document.createElement("img");img.alt="";img.draggable=false;img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);img.style.cssText="display:block;width:100%;height:100%;object-fit:contain";target.append(img)}
   else target.textContent=emoji;
  };
  if(photographic[emoji]){
   const img=document.createElement("img");
   img.alt="";img.draggable=false;img.decoding="async";
   img.style.cssText="display:block;width:100%;height:100%;object-fit:contain";
   img.onerror=()=>{if(img.isConnected)fallback()};
   img.src=photographic[emoji];target.append(img);return;
  }
  fallback();
 }
 const klkLooksOptions=[["","Sin efecto"],["😎","Aviator fotográficas"],["🧢","Gorra fotográfica"],["👩‍🦰","Peluca"],["👑","Corona"],["🤠","Sombrero"],["🥸","Bigote"]];
 let klkLooksSelected="";
 for(const [emoji,label] of klkLooksOptions){
  const button=document.createElement("button");button.type="button";button.textContent=emoji?emoji+" "+label:label;
  button.style.cssText="border:1px solid #ffffff55;border-radius:14px;padding:8px;background:#ffffff22;color:white;font-size:16px;-webkit-user-select:none;user-select:none";
  button.addEventListener("click",()=>{klkLooksSelected=emoji;klkLookSetGraphic(klkLooksPreview,emoji);klkLooksPreview.style.display="none";if(emoji){klkLooksLoadMesh();if(!klkLooksDetector)klkLooksLoadFallback()}klkLooksTray.style.display="none";klkLooksBroadcast()});
  klkLooksTray.append(button);
 }
 klkLooksButton.addEventListener("click",()=>{klkLooksTray.style.display=klkLooksTray.style.display==="flex"?"none":"flex"});
 $("callControls")?.append(klkLooksButton);
 overlay?.append(klkLooksTray);
 $("callVideoStage")?.append(klkLooksPreview);
 function klkLooksVisibility(){
  const visible=callMode==="video"&&overlay.classList.contains("visible");
  klkLooksButton.style.display="none"; // KLK Looks temporalmente desactivado
  if(!visible)klkLooksTray.style.display="none";
  klkLooksPreview.style.display="none";
  // Seguimiento de rostro suspendido mientras KLK Looks esté desactivado.
  if(klkLooksTimer){clearInterval(klkLooksTimer);klkLooksTimer=null}
 }
 const setStatus=(message)=>{if($("callsStatus"))$("callsStatus").textContent=message||"";};
 function isCallContactAccepted(uid){return callPeople.has(uid);}
 function acceptedPeople(){return [...callPeople.entries()].filter(([uid])=>uid!==currentUid&&isCallContactAccepted(uid));}
 function updateCallPeople(){
  callPeople=new Map(callConversationPeople);
  for(const [peerUid,profile] of callDirectoryPeople)if(window.klkGetCallKnownProfile?.(currentUid,peerUid)===undefined)callPeople.set(peerUid,profile);
  scheduleCallHistoryRender();
  if(klkPeerUid&&overlay.classList.contains("visible"))void klkCallAvatar(klkPeerUid);
 }
 // Read only the profile of a real call participant. Never subscribe to the public directory.
 async function readCallProfile(uid,{fresh=false}={}){
  const owner=currentUid,epoch=callProfileEpoch;
  if(!uid||!owner||uid===owner||window.auth?.currentUser?.uid!==owner)return null;
  const current=()=>currentUid===owner&&callProfileEpoch===epoch&&window.auth?.currentUser?.uid===owner;
  const known=window.klkGetCallKnownProfile?.(owner,uid);
  if(!fresh&&known!==undefined){callDirectoryPeople.delete(uid);return known;}
  const prior=callProfileReads.get(uid);
  if(prior?.pending)return prior.pending;
  if(!fresh&&prior&&prior.until>Date.now())return prior.profile;
  const entry={until:0,profile:null,pending:null};
  entry.pending=(async()=>{
   try{
    const snap=await window.db.collection("publicProfiles").doc(uid).get({source:"server"});
    if(!current())return null;
    entry.profile=snap.exists&&snap.data().directoryVisible===true?snap.data():null;
   }catch(error){if(!current())return null;entry.profile=null;if(error?.code!=="permission-denied")console.debug("Perfil de llamada no disponible",error);}
   if(!current()||callProfileReads.get(uid)!==entry)return null;
   entry.until=Date.now()+(entry.profile?CALL_PROFILE_TTL:30000);
   if(entry.profile)callDirectoryPeople.set(uid,entry.profile);else callDirectoryPeople.delete(uid);
   updateCallPeople();
   return entry.profile;
  })();
  callProfileReads.set(uid,entry);
  while(callProfileReads.size>256){const oldest=callProfileReads.keys().next().value;callProfileReads.delete(oldest);callDirectoryPeople.delete(oldest);}
  try{return await entry.pending;}finally{entry.pending=null;}
 }
 function hydrateCallHistoryProfiles(){
  if(callHome?.dataset.klkTab!=="calls"||document.hidden||!currentUid)return;
  const peers=new Set([...((window.klkCallHistory||new Map()).values())].map(({data})=>data.callerUid===currentUid?data.calleeUid:data.callerUid));
  for(const uid of peers)if(uid&&window.klkGetCallKnownProfile?.(currentUid,uid)===undefined)void readCallProfile(uid);
 }
 function watchCallContacts(uid){
  if(uid!==currentUid)return;
  // Chat membership and verified profiles are already maintained by the main list.
  window.klkRefreshCallContacts?.();
 }
 function formatCallTime(value){
  if(!value)return "Fecha no disponible";
  const date=value.toDate?value.toDate():new Date(value);
  return Number.isNaN(date.getTime())?"Fecha no disponible":date.toLocaleString("es-DO",{dateStyle:"medium",timeStyle:"short"});
 }
 function callDuration(data){
  const start=data.connectedAt&&(data.connectedAt.toDate?data.connectedAt.toDate():new Date(data.connectedAt));
  const end=data.endedAt&&(data.endedAt.toDate?data.endedAt.toDate():new Date(data.endedAt));
  if(!start||!end||Number.isNaN(start.getTime())||Number.isNaN(end.getTime()))return "";
  const seconds=Math.max(0,Math.floor((end-start)/1000));
  return Math.floor(seconds/60)+" min "+(seconds%60)+" s";
 }
 let callHistoryFrame=null;
 const callHistoryRows=new Map();
 const CALL_PHOTO_RETRY_MS=12000;
 function queueCallHistoryPhoto(entry){
  if(entry.photoPending||["loaded","blocked","empty"].includes(entry.photoState)||
   (entry.photoState==="retry"&&(entry.photoAttempts>=2||entry.photoRetryAt>Date.now())))return;
  entry.photoPending=true;entry.photoAttempts++;
  const current=()=>entry.avatar.isConnected&&entry.owner===currentUid&&entry.epoch===callProfileEpoch&&
   window.auth?.currentUser?.uid===entry.owner&&callHistoryRows.get(entry.id)===entry;
  queueMicrotask(async()=>{
   try{
    entry.photoState=await paintCallPhoto(entry.avatar,entry.profile||{},entry.uid,current)||"empty";
    if(entry.photoState==="retry"&&current()){
     entry.photoRetryAt=Date.now()+CALL_PHOTO_RETRY_MS;
     if(entry.photoAttempts<2&&navigator.onLine)setTimeout(()=>{
      if(current()&&!document.hidden&&callHome?.dataset.klkTab==="calls")queueCallHistoryPhoto(entry);
     },CALL_PHOTO_RETRY_MS);
    }
   }finally{entry.photoPending=false;}
  });
 }
 function retryFailedCallPhotos(){
  for(const entry of callHistoryRows.values())if(entry.photoState==="retry"&&!entry.photoPending){
   entry.photoAttempts=0;entry.photoRetryAt=0;
  }
 }
 function scheduleCallHistoryRender(){
  if(callHome?.dataset.klkTab!=="calls"||callHistoryFrame!==null)return;
  callHistoryFrame=requestAnimationFrame(()=>{
   callHistoryFrame=null;
   if(callHome?.dataset.klkTab==="calls")renderCallContacts();
  });
 }
 function renderCallContacts(){
  const list=$("callContacts"); if(!list)return;
  if(!currentUid||window.auth?.currentUser?.uid!==currentUid){list.textContent="Inicia sesión para consultar tu historial de llamadas.";return;}
  const entries=[...(window.klkCallHistory||new Map()).values()].sort((a,b)=>{
   const av=a.data.createdAt&&(a.data.createdAt.toMillis?a.data.createdAt.toMillis():new Date(a.data.createdAt).getTime())||0;
   const bv=b.data.createdAt&&(b.data.createdAt.toMillis?b.data.createdAt.toMillis():new Date(b.data.createdAt).getTime())||0;
   return bv-av;
  });
  if(!entries.length){callHistoryRows.clear();const empty=document.createElement("p");empty.className="hint";empty.textContent="Todavía no tienes llamadas. Aquí aparecerán tus llamadas de voz y videollamadas.";list.replaceChildren(empty);return;}
  const visibleRows=new Map();
  entries.forEach(({id,data})=>{
   const outgoing=data.callerUid===currentUid;
   const otherUid=outgoing?data.calleeUid:data.callerUid;
   const profile=callPeople.get(otherUid);
   const accepted=isCallContactAccepted(otherUid);
   const existing=callHistoryRows.get(id);
   if(existing?.data===data&&existing.profile===profile&&existing.accepted===accepted){
    visibleRows.set(id,existing);
    queueCallHistoryPhoto(existing);
    return;
   }
   const person=profile||{};
   const name=person.displayName||person.email||"Contacto";
   const row=document.createElement("div");row.className="callContact callHistoryItem";
   const avatar=document.createElement("div");avatar.className="klkCallAvatar";
   avatar.textContent=name.slice(0,1).toUpperCase();
   const owner=currentUid;
   const epoch=callProfileEpoch;
   const info=document.createElement("div");info.className="callContactInfo";
   const title=document.createElement("strong");title.textContent=name;
   const status=document.createElement("small");
   const missed=!outgoing&&!data.connectedAt;
   const outcome=missed?"Perdida":outgoing&&!data.connectedAt?(data.status==="rejected"?"Rechazada":"Sin respuesta"):outgoing?"Realizada":"Recibida";
   const arrow=document.createElement("span");arrow.className="klkCallArrow"+(missed?" missed":"");arrow.textContent=outgoing?"↗":"↙";
   const duration=callDuration(data);
   const time=document.createElement("span");time.textContent=formatCallTime(data.createdAt)+(duration?" · "+duration:"");
   status.append(arrow,time);
   if(missed){status.classList.add("callMissed");title.classList.add("callMissedName");}
   info.append(title,status);row.append(avatar,info);
   const again=document.createElement("button");again.type="button";again.className="klkCallAgain";
   const video=data.mode==="video";
   again.innerHTML=video?'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="14" height="14" rx="2"/><path d="m16.5 10 5-3v10l-5-3z"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 3.5 10 7.2 8.2 10c1.2 2.4 3.3 4.5 5.7 5.7l2.8-1.8 3.7 3.4-2.1 3.3c-.5.8-1.5 1.1-2.4.8C9.5 20.2 3.8 14.5 2.6 7.4c-.2-.9 0-1.8.8-2.3z"/></svg>';
   again.title=video?"Volver a hacer videollamada":"Volver a llamar";
   again.setAttribute("aria-label",again.title+" a "+name);
   again.disabled=!accepted;
   again.onclick=()=>startCall(otherUid,name,video?"video":"audio");
   row.append(again);
   const entry={id,row,data,profile,accepted,avatar,owner,epoch,uid:otherUid,photoAttempts:0,photoState:null,photoPending:false};
   visibleRows.set(id,entry);
   queueCallHistoryPhoto(entry);
  });
  const rows=Array.from(visibleRows.values(),entry=>entry.row);
  if(rows.length!==list.children.length||rows.some((row,index)=>list.children[index]!==row)){
   const fragment=document.createDocumentFragment();
   for(const row of rows)fragment.append(row);
   list.replaceChildren(fragment);
  }
  callHistoryRows.clear();
  for(const [id,entry] of visibleRows)callHistoryRows.set(id,entry);
 }
 let callHistoryOwner=null;
 function stopCallHistory(){
  if(callHistoryFrame!==null)cancelAnimationFrame(callHistoryFrame);
  callHistoryFrame=null;
  callHistoryRows.clear();
  if(window.klkCallHistoryUnsubs)window.klkCallHistoryUnsubs.forEach(stop=>stop());
  window.klkCallHistoryUnsubs=[];window.klkCallHistory=new Map();callHistoryOwner=null;
 }
 function watchCallHistory(uid){
  if(!uid||window.auth?.currentUser?.uid!==uid||callHistoryOwner===uid)return;
  stopCallHistory();callHistoryOwner=uid;
  const history=new Map();window.klkCallHistory=history;
  const render=()=>{scheduleCallHistoryRender();hydrateCallHistoryProfiles();};
  const handle=snapshot=>{if(window.klkCallHistory!==history||window.auth?.currentUser?.uid!==uid)return;snapshot.docChanges().forEach(change=>{const doc=change.doc;if(change.type==="removed")history.delete(doc.id);else history.set(doc.id,{id:doc.id,data:doc.data()});});render();};
  const a=window.db.collection("calls").where("callerUid","==",uid).onSnapshot(handle,error=>{console.error("Historial de llamadas realizadas:",error);setStatus("No se pudo cargar el historial: "+error.message);});
  const b=window.db.collection("calls").where("calleeUid","==",uid).onSnapshot(handle,error=>{console.error("Historial de llamadas recibidas:",error);setStatus("No se pudo cargar el historial: "+error.message);});
  window.klkCallHistoryUnsubs=[a,b];
 }
 async function paintCallPhoto(node,person,uid,current){
  if(!current())return "obsolete";
  const direct=[person.photoURL,person.photoUrl,person.avatarUrl,person.profilePhotoURL,person.profilePhoto]
   .find(url=>typeof url==="string"&&/^(https?:\/\/|blob:)/i.test(url));
  const path=typeof person.photoPath==="string"&&person.photoPath.startsWith("avatars/"+uid+"/")?person.photoPath:null;
  if(person.photoPath&&!path)return "blocked";
  if(!path&&!direct)return "empty";
  const tried=new Set();
  const show=url=>{
   if(!current()||!url||tried.has(url))return Promise.resolve(false);
   tried.add(url);
   return new Promise(resolve=>{
    const image=document.createElement("img");
    image.alt="";
    image.style.cssText="width:100%;height:100%;object-fit:cover;border-radius:50%";
    const finish=success=>{
     clearTimeout(timer);image.onload=image.onerror=null;
     if(success&&current()){node.replaceChildren(image);resolve(true);}else resolve(false);
    };
    const timer=setTimeout(()=>finish(false),8000);
    image.onload=()=>finish(true);
    image.onerror=()=>finish(false);
    image.src=url;
   });
  };
  if(path&&typeof window.klkResolveProfilePhoto==="function"){
   try{
    if(await show(await window.klkResolveProfilePhoto(path)))return "loaded";
    if(!current())return "obsolete";
    if(navigator.onLine&&await show(await window.klkResolveProfilePhoto(path,true)))return "loaded";
   }catch(error){
    if([401,403,404].includes(error?.status))return "blocked";
    try{if(await show(await window.klkReadCallCachedPhoto?.(uid,person)))return "loaded";}catch{}
   }
  }
  return await show(direct)?"loaded":current()?"retry":"obsolete";
 }
 let klkPeerUid=null;
 let callAvatarRequest=0,callAvatarAttempt=null;
 function klkCallAvatar(uid,{retry=false}={}){
  const node=$("callAvatar"),owner=currentUid;
  if(!node||!uid||uid!==klkPeerUid||!overlay.classList.contains("visible"))return;
  const profile=callPeople.get(uid),prior=callAvatarAttempt;
  const same=prior&&prior.owner===owner&&prior.uid===uid&&prior.profile===profile;
  if(same&&(prior.pending||["loaded","blocked","empty"].includes(prior.state)||(!retry&&prior.retryAt>Date.now())))return;
  const request=++callAvatarRequest;
  const attempt={owner,uid,profile,pending:true,state:null,retryAt:0};
  callAvatarAttempt=attempt;
  if(!same)node.textContent="☎️";
  const current=()=>request===callAvatarRequest&&uid===klkPeerUid&&owner===currentUid&&window.auth?.currentUser?.uid===owner&&overlay.classList.contains("visible");
  return paintCallPhoto(node,profile||{},uid,current).then(state=>{
   attempt.pending=false;attempt.state=state;attempt.retryAt=Date.now()+CALL_PHOTO_RETRY_MS;
   if(state==="retry"&&!retry&&current()&&navigator.onLine)setTimeout(()=>{
    if(current()&&callAvatarAttempt===attempt&&navigator.onLine)void klkCallAvatar(uid,{retry:true});
   },CALL_PHOTO_RETRY_MS);
  });
 }
 // Local preview only: WebRTC sends the original, unmirrored video track.
 let klkMirrorPreview=false;
 const klkMirrorButton=document.createElement("button");
 klkMirrorButton.type="button";
 klkMirrorButton.id="klkMirrorPreview";
 klkMirrorButton.className="klkMirrorPreviewButton";
 klkMirrorButton.hidden=true;
 klkMirrorButton.setAttribute("aria-label","Activar efecto espejo");
 const klkMirrorStyle=document.createElement("style");
 klkMirrorStyle.textContent="#callOverlay .klkMirrorPreviewButton{position:absolute;top:calc(72px + env(safe-area-inset-top));right:16px;z-index:25;border:1px solid #ffffff55;border-radius:20px;background:#39235fcf;color:white;padding:9px 13px;font:600 13px system-ui;box-shadow:0 3px 12px #0004}#callOverlay .klkMirrorPreviewButton[hidden]{display:none!important}#callOverlay #localVideo.klkPreviewMirrored{transform:scaleX(-1)!important}";
 document.head.appendChild(klkMirrorStyle);
 // No mirror selector is mounted in the call interface.
 // Mirror only the self-preview for the front camera, as in a physical mirror.
 // Never flip the remote participant or the outgoing WebRTC media track.
 const klkNaturalCameraStyle=document.createElement("style");
 klkNaturalCameraStyle.textContent="#callOverlay #localVideo,#callOverlay.visible #localVideo{scale:1 1!important;rotate:none!important}#callOverlay #remoteVideo,#callOverlay.visible #remoteVideo{transform:none!important;scale:1 1!important;rotate:none!important}";
 document.head.appendChild(klkNaturalCameraStyle);
 function klkUpdateMirrorPreview(){
  // CSS-only preview; rear camera remains unmirrored, even after switching.
  for(const id of ["localVideo","remoteVideo"]){
   const video=$(id);
   if(!video)continue;
   video.style.setProperty("transform",id==="localVideo"&&cameraFacingMode==="user"?"scaleX(-1)":"none","important");
   video.style.setProperty("scale","1 1","important");
   video.style.setProperty("rotate","none","important");
  }
  const video=$("localVideo");
  if(video)video.classList.remove("klkPreviewMirrored");
  klkMirrorButton.hidden=true; // Kept detached from DOM.
  klkMirrorButton.textContent=klkMirrorPreview?"Espejo: sí":"Espejo: no";
  klkMirrorButton.setAttribute("aria-label",klkMirrorPreview?"Desactivar efecto espejo":"Activar efecto espejo");
  klkMirrorButton.setAttribute("aria-pressed",String(klkMirrorPreview));
 }
 // Mirror toggle intentionally hidden; both call views stay mirrored.
 function klkResetVideoLayout(){const stage=$("callVideoStage");if(stage)stage.classList.remove("klkCallSwapped")}
 // Unlock audio inside the original tap, before camera permission and network awaits.
 let klkRingContext=null,klkRingInterval=null;
 function klkPrepareOutgoingRing(){
  klkStopOutgoingRing();
  try{const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)return;const context=new AudioCtx();klkRingContext=context;void context.resume().catch(()=>{});}catch(e){console.warn("Audio de llamada no disponible",e)}
 }
 function klkStopOutgoingRing(){if(klkRingInterval!==null){clearInterval(klkRingInterval);klkRingInterval=null;}const context=klkRingContext;klkRingContext=null;if(context&&context.state!=="closed")void context.close().catch(()=>{});}
 function klkStartOutgoingRing(){
  if(!klkRingContext||klkRingInterval!==null||ending||callRole!=="caller")return;
  const context=klkRingContext;
  const play=()=>{if(klkRingContext!==context||context.state!=="running"||ending||callRole!=="caller"||(callState&&callState!=="ringing"))return;try{
   const t=context.currentTime;for(const offset of [0,.42]){const osc=context.createOscillator(),gain=context.createGain();osc.type="sine";osc.frequency.value=440;gain.gain.setValueAtTime(0,t+offset);gain.gain.linearRampToValueAtTime(.18,t+offset+.035);gain.gain.setValueAtTime(.18,t+offset+.27);gain.gain.linearRampToValueAtTime(0,t+offset+.34);osc.connect(gain);gain.connect(context.destination);osc.onended=()=>{osc.disconnect();gain.disconnect();};osc.start(t+offset);osc.stop(t+offset+.35);}
  }catch(e){console.warn("Tono de espera no disponible",e)}};
  klkRingInterval=setInterval(play,2800);
  if(context.state==="running")play();else void context.resume().then(play).catch(()=>{});
 }

 function klkSetIncomingSwipe(visible){
  const panel=$("klkIncomingSwipe"),handle=$("klkSwipeHandle");
  if(panel)panel.hidden=!visible;
  overlay.classList.toggle("klkIncoming",!!visible);
  if(handle){handle.style.transition="transform .22s cubic-bezier(.2,.8,.2,1)";handle.style.transform="translate3d(0,0,0)";handle.removeAttribute("aria-valuenow");}
 }
 // Keep the incoming-call gesture above the fullscreen video stage and controls.
 const klkSwipeFixStyle=document.createElement("style");
 klkSwipeFixStyle.textContent="#callOverlay.visible.klkIncoming #klkIncomingSwipe{display:flex!important;position:absolute!important;left:0!important;right:0!important;bottom:calc(100px + env(safe-area-inset-bottom))!important;z-index:20!important;pointer-events:auto!important;touch-action:none!important;margin:0!important;order:unset!important;justify-content:center!important}#callOverlay.visible.klkIncoming .klkSwipeTrack{pointer-events:auto!important;touch-action:none!important}#callOverlay.visible.klkIncoming #klkSwipeHandle{position:relative!important;z-index:22!important;pointer-events:auto!important;touch-action:none!important;user-select:none!important}#callOverlay.visible.klkIncoming #callVideoStage{pointer-events:none!important}#callOverlay.visible.klkIncoming #callControls{z-index:19!important}";
 document.head.appendChild(klkSwipeFixStyle);
  // Runtime stylesheet is appended after index.html CSS; keep the new incoming UI
  // above the video layer and avoid legacy bottom/height overrides.
  const klkIncomingRuntimeStyle=document.createElement("style");
  klkIncomingRuntimeStyle.id="klk-incoming-runtime-layout-v216";
  klkIncomingRuntimeStyle.textContent=`
#callOverlay.visible.klkIncoming{background:radial-gradient(ellipse at 50% 35%,#35115c 0%,#150a28 48%,#080b16 100%)!important}
#callOverlay.visible.klkIncoming #klkIncomingSwipe{bottom:calc(32px + env(safe-area-inset-bottom))!important;left:12px!important;right:12px!important;width:auto!important;z-index:35!important}
#callOverlay.visible.klkIncoming .klkSwipeTrack{height:74px!important;min-height:74px!important;width:min(92vw,410px)!important;flex-direction:row!important;align-items:center!important;justify-content:flex-start!important;padding:7px!important;border-radius:45px!important}
#callOverlay.visible.klkIncoming .klkSwipeHint{top:50%!important;left:75px!important;right:16px!important;transform:translateY(-50%)!important}
#callOverlay.visible.klkIncoming .klkSwipeArrow{top:50%!important;right:15px!important;transform:translateY(-50%)!important}
#callOverlay.visible.klkIncoming #klkSwipeHandle{height:58px!important;width:58px!important;min-height:58px!important;flex:0 0 58px!important}
#callOverlay.visible.klkIncoming #callControls{bottom:calc(166px + env(safe-area-inset-bottom))!important;z-index:30!important}
#callOverlay.visible.klkIncoming #callControls #answerCall:not([hidden]),#callOverlay.visible.klkIncoming #callControls #rejectCall:not([hidden]){height:90px!important;width:90px!important;min-height:90px!important;min-width:90px!important}
@media(max-height:690px){#callOverlay.visible.klkIncoming #callControls{bottom:calc(132px + env(safe-area-inset-bottom))!important}#callOverlay.visible.klkIncoming #klkIncomingSwipe{bottom:calc(18px + env(safe-area-inset-bottom))!important}}
`;
  document.head.appendChild(klkIncomingRuntimeStyle);
 function klkInitIncomingSwipe(){
  const handle=$("klkSwipeHandle"),track=handle&&handle.closest(".klkSwipeTrack");
  if(!handle||!track)return;
  let startY=0,startX=0,active=false,completed=false,pointerId=null,lastX=0;
  const distance=()=>Math.max(85,Math.min(220,track.getBoundingClientRect().width-95));
  const reset=()=>{active=false;pointerId=null;handle.style.transition="transform .25s cubic-bezier(.2,.8,.2,1)";handle.style.transform="translate3d(0,0,0)";handle.setAttribute("aria-valuenow","0");};
  const finish=()=>{if(completed||!overlay.classList.contains("klkIncoming")||!incomingCall)return;completed=true;active=false;handle.style.transition="transform .16s ease-out";handle.style.transform="translate3d("+distance()+"px,0,0)";if(navigator.vibrate)try{navigator.vibrate(35)}catch(_){};const answer=$("answerCall");if(answer&&!answer.disabled)answer.click();};
  handle.setAttribute("aria-valuemin","0");handle.setAttribute("aria-valuemax","100");handle.setAttribute("aria-valuenow","0");
  handle.addEventListener("pointerdown",event=>{if(!overlay.classList.contains("klkIncoming")||completed)return;if(event.button!==undefined&&event.button!==0)return;active=true;pointerId=event.pointerId;startY=event.clientY;startX=event.clientX;lastX=startX;handle.style.transition="none";try{handle.setPointerCapture(pointerId)}catch(_){}event.preventDefault()});
  handle.addEventListener("pointermove",event=>{if(!active||event.pointerId!==pointerId)return;lastX=event.clientX;const dx=Math.max(0,Math.min(distance(),lastX-startX));handle.style.transform="translate3d("+dx+"px,0,0)";handle.setAttribute("aria-valuenow",String(Math.round(dx/distance()*100)));event.preventDefault()});
  handle.addEventListener("pointerup",event=>{if(!active||event.pointerId!==pointerId)return;const dy=event.clientY-startY,dx=event.clientX-startX;active=false;if(dx>=distance()*.55&&Math.abs(dy)<Math.max(110,distance()))finish();else reset();event.preventDefault()});
  handle.addEventListener("pointercancel",reset);
  handle.addEventListener("lostpointercapture",()=>{if(active)reset()});
  handle.addEventListener("keydown",event=>{if((event.key==="Enter"||event.key===" "||event.key==="ArrowRight")&&overlay.classList.contains("klkIncoming")){event.preventDefault();finish()}});
  const observer=new MutationObserver(()=>{if(!overlay.classList.contains("klkIncoming")){completed=false;reset()}});
  observer.observe(overlay,{attributes:true,attributeFilter:["class"]});
 }

 // Minimize the call UI without touching the RTCPeerConnection or media tracks.
 const floatingStyle=document.createElement("style");
 floatingStyle.textContent=`#callOverlay.klkFloating{display:flex!important;position:fixed!important;inset:auto 12px calc(80px + env(safe-area-inset-bottom)) auto!important;width:min(42vw,190px)!important;height: min(56vw,250px)!important;min-height:150px!important;padding:0!important;border-radius:19px!important;overflow:hidden!important;z-index:9999!important;box-shadow:0 8px 32px #0009!important;touch-action:none}#callOverlay.klkFloating>div:first-child,#callOverlay.klkFloating #callControls,#callOverlay.klkFloating #klkReactionBar,#callOverlay.klkFloating #klkIncomingSwipe{display:none!important}#callOverlay.klkFloating #callVideoStage{position:absolute!important;inset:0!important;width:100%!important;height:100%!important}#callOverlay.klkFloating #remoteVideo{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;object-fit:cover!important}#callOverlay.klkFloating #localVideo{position:absolute!important;inset:auto 5px 5px auto!important;width:28%!important;height:32%!important;object-fit:cover!important}#callOverlay.visible #klkMinimizeCall:not([hidden]){display:block!important;visibility:visible!important;opacity:1!important;position:absolute!important;top:calc(12px + env(safe-area-inset-top))!important;left:12px!important;right:auto!important;width:auto!important;height:auto!important;z-index:99999!important;background:#151923ee!important;color:white!important;border:1px solid #fff7!important;border-radius:16px!important;padding:10px 14px!important;font-size:15px!important;pointer-events:auto!important}#callOverlay.klkFloating #klkMinimizeCall{display:none!important}#klkRestoreCall{display:none;position:absolute;inset:0;border:0;background:transparent;z-index:81}#callOverlay.klkFloating #klkRestoreCall{display:block!important;touch-action:none!important;cursor:grab}`;
 floatingStyle.textContent+="#callOverlay #klkMinimizeCall{display:none!important}";
 document.head.append(floatingStyle);
 const minimizeButton=$("klkMinimizeCall")||document.createElement("button");minimizeButton.id="klkMinimizeCall";minimizeButton.type="button";minimizeButton.textContent="↙ Minimizar";
 const restoreButton=document.createElement("button");restoreButton.id="klkRestoreCall";restoreButton.type="button";restoreButton.setAttribute("aria-label","Ampliar videollamada");
 if(!minimizeButton.isConnected)overlay.append(minimizeButton);overlay.append(restoreButton);
 function klkCanFloat(){return overlay.classList.contains("visible")&&callMode==="video"&&!ending&&!incomingCall;}
 window.klkMinimizeVideoCall=()=>klkMinimize();
 function klkMinimize(){if(!klkCanFloat())return false;overlay.classList.add("klkFloating");return true;}
 function klkRestore(){overlay.classList.remove("klkFloating");overlay.style.removeProperty("left");overlay.style.removeProperty("top");overlay.style.removeProperty("right");overlay.style.removeProperty("bottom");}
 minimizeButton.addEventListener("click",klkMinimize);
 restoreButton.addEventListener("click",event=>{if(klkDragSuppressed){event.preventDefault();klkDragSuppressed=false;return;}klkRestore();});
 // Swipe down on the full-screen video to minimize, avoiding call controls.
 let klkSwipeStart=null;
 overlay.addEventListener("touchstart",event=>{
  if(overlay.classList.contains("klkFloating")||!klkCanFloat()||event.touches.length!==1||event.target.closest("button,#callControls,#klkReactionBar,#klkLooksTray,#klkIncomingSwipe"))return;
  const t=event.touches[0];klkSwipeStart={x:t.clientX,y:t.clientY};
 },{passive:true});
 overlay.addEventListener("touchend",event=>{
  if(!klkSwipeStart)return;
  const start=klkSwipeStart;klkSwipeStart=null;
  if(event.changedTouches.length!==1||!klkCanFloat()||overlay.classList.contains("klkFloating"))return;
  const t=event.changedTouches[0],dy=t.clientY-start.y,dx=t.clientX-start.x;
  if(dy>85&&Math.abs(dx)<Math.max(100,dy*.7)){event.preventDefault();klkMinimize();}
 },{passive:false});
 overlay.addEventListener("touchcancel",()=>{klkSwipeStart=null;},{passive:true});
 // Move the floating video freely, constrained to the visible viewport.
 let klkDrag=null,klkDragSuppressed=false;
 const klkClamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
 restoreButton.addEventListener("pointerdown",event=>{
  if(!overlay.classList.contains("klkFloating")||!event.isPrimary)return;
  const rect=overlay.getBoundingClientRect();
  klkDrag={id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top,moved:false};
  restoreButton.setPointerCapture?.(event.pointerId);
 });
 restoreButton.addEventListener("pointermove",event=>{
  const d=klkDrag;if(!d||d.id!==event.pointerId)return;
  const dx=event.clientX-d.x,dy=event.clientY-d.y;
  if(!d.moved&&Math.hypot(dx,dy)<7)return;
  d.moved=true;event.preventDefault();
  const w=overlay.offsetWidth,h=overlay.offsetHeight;
  overlay.style.setProperty("left",klkClamp(d.left+dx,0,Math.max(0,window.innerWidth-w))+"px","important");
  overlay.style.setProperty("top",klkClamp(d.top+dy,0,Math.max(0,window.innerHeight-h))+"px","important");
  overlay.style.setProperty("right","auto","important");
  overlay.style.setProperty("bottom","auto","important");
 });
 const klkFinishDrag=event=>{
  if(!klkDrag||klkDrag.id!==event.pointerId)return;
  if(klkDrag.moved){klkDragSuppressed=true;window.setTimeout(()=>{klkDragSuppressed=false},350);}
  klkDrag=null;
 };
 restoreButton.addEventListener("pointerup",klkFinishDrag);
 restoreButton.addEventListener("pointercancel",klkFinishDrag);

 window.addEventListener("popstate",event=>{if(klkCanFloat()&&!overlay.classList.contains("klkFloating")){event.stopImmediatePropagation();klkMinimize();try{history.pushState({klkView:"floating-call"},"",location.href)}catch(e){}}},true);
 // Capacitor native back button, if the Android bridge is present.
 document.addEventListener("backbutton",event=>{if(klkCanFloat()&&!overlay.classList.contains("klkFloating")){event.preventDefault();klkMinimize();}},true);

 const groupAdd=document.createElement("button");groupAdd.id="klkPrivateAddParticipant";groupAdd.type="button";groupAdd.hidden=true;groupAdd.title="Añadir participantes";groupAdd.setAttribute("aria-label","Añadir participantes");groupAdd.textContent="＋";groupAdd.classList.add("klkIdentitySide");overlay.append(groupAdd);const klkIdentitySwitch=$("switchCameraCall");klkIdentitySwitch.classList.add("klkIdentitySide");overlay.append(klkIdentitySwitch);
 groupAdd.onclick=()=>{if(typeof window.klkOpenPrivateGroupInvite==="function")window.klkOpenPrivateGroupInvite();else $("callStatus").textContent="Invitaciones grupales todavía no disponibles.";};
 function showOverlay(name,status){
  groupAdd.hidden=true;
  klkReactionBar.style.display="none";
  klkSetIncomingSwipe(false);$("callPeerName").textContent=name||"Contacto";klkResetVideoLayout();callAvatarAttempt=null;$("callAvatar").textContent="☎️";
  // Keep the hang-up control available while browser permissions are pending.
  $("callStatus").textContent=status||"";
  overlay.classList.remove("klkIdentityPreview","klkIdentityActive");overlay.classList.add("visible","klkIdentityCall");overlay.classList.toggle("klkOutgoingVideoWaiting",callRole==="caller"&&callMode==="video");minimizeButton.hidden=true;klkUpdateMirrorPreview();
  void klkCallAvatar(klkPeerUid);
  $("answerCall").hidden=true;$("rejectCall").hidden=true;$("muteCall").hidden=true;$("cameraCall").hidden=true;$("switchCameraCall").hidden=true;$("endCall").hidden=false;
  $("callAvatar").style.display="grid";$("remoteVideo").style.display="none";$("localVideo").style.display="none";
  $("remoteAudio").srcObject=null;$("remoteVideo").srcObject=null;$("remoteVideo").muted=true;$("localVideo").srcObject=null;
 }
 function showActiveControls(){
  groupAdd.hidden=false;
  overlay.classList.remove("klkOutgoingVideoWaiting","klkIdentityPreview");overlay.classList.toggle("klkIdentityActive",callMode==="video");
  klkReactionBar.style.display=callMode==="video"?"flex":"none";klkLooksVisibility();
  klkSetIncomingSwipe(false);
  $("answerCall").hidden=true;$("rejectCall").hidden=true;$("endCall").hidden=false;$("muteCall").hidden=false;
  $("cameraCall").hidden=callMode!=="video";$("switchCameraCall").hidden=callMode!=="video";
  $("cameraCall").textContent="Apagar cámara";$("cameraCall").classList.remove("camera-off");
  $("muteCall").textContent="Silenciar";$("muteCall").classList.remove("muted");
  $("callAvatar").style.display=callMode==="video"?"none":"grid";
  $("remoteVideo").style.display=callMode==="video"?"block":"none";
  $("localVideo").style.display=callMode==="video"?"block":"none";klkUpdateMirrorPreview();
 }
 function cleanup(){
  cameraSwitchOperation=null;$("switchCameraCall").disabled=false;
  groupAdd.hidden=true;
  if(window.KlkVoiceTranslation)window.KlkVoiceTranslation.stop();remoteAudioTrack=null;klkVoiceAttachedCallId=null;
  klkRestore();
  if(klkLooksTimer){clearInterval(klkLooksTimer);klkLooksTimer=null}klkLooksRemote.style.display="none";klkLooksRemote.replaceChildren();klkLooksSelected="";klkLooksTray.style.display="none";klkLooksPreview.style.display="none";klkLooksButton.style.display="none";klkStopReactionRepeat();klkReactionBar.style.display="none";klkReactionLayer.replaceChildren();klkReactionChannel=null;
  klkSetIncomingSwipe(false);klkStopOutgoingRing();klkPeerUid=null;klkResetVideoLayout();callStarting=false;
  if(window.klkStopIncomingCallSound)window.klkStopIncomingCallSound();
  if(activeCallUnsub){activeCallUnsub();activeCallUnsub=null;}
  if(incomingDocUnsub){incomingDocUnsub();incomingDocUnsub=null;}
  if(ringTimeout){window.clearTimeout(ringTimeout);ringTimeout=null;}
  if(remoteCandidatesUnsub){remoteCandidatesUnsub();remoteCandidatesUnsub=null;}
  if(localCandidatesUnsub){localCandidatesUnsub();localCandidatesUnsub=null;}
  if(peer){try{peer.ontrack=null;peer.onicecandidate=null;peer.close();}catch(e){}peer=null;}
  if(localStream){localStream.getTracks().forEach(t=>t.stop());localStream=null;}
  $("remoteVideo").srcObject=null;$("localVideo").srcObject=null;$("remoteAudio").srcObject=null;
  callRef=null;callRole=null;callState=null;incomingCall=null;queuedCandidates=[];pendingLocalCandidates=[];muted=false;cameraOff=false;cameraFacingMode="user";ending=false;
  overlay.classList.remove("visible","klkOutgoingVideoWaiting","klkIdentityCall","klkIdentityPreview","klkIdentityActive");minimizeButton.hidden=true;klkMirrorPreview=false;klkUpdateMirrorPreview();
 }
 function klkCallVideoConstraints(facing){return {facingMode:{ideal:facing},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:24,max:30},resizeMode:"crop-and-scale"};}
 async function klkTuneCallVideo(track){if(!track)return;try{const caps=typeof track.getCapabilities==="function"?track.getCapabilities():{};const extras={};if(caps.frameRate&&caps.frameRate.max>=24)extras.frameRate={ideal:24,max:30};if(caps.width&&caps.width.max>=640)extras.width={ideal:Math.min(1280,caps.width.max)};if(caps.height&&caps.height.max>=480)extras.height={ideal:Math.min(720,caps.height.max)};if(Object.keys(extras).length)await track.applyConstraints(extras)}catch(e){console.warn("Ajustes opcionales de cámara no disponibles",e)}}
 async function klkTuneCallSender(sender){if(!sender||!sender.getParameters||!sender.setParameters)return;try{const params=sender.getParameters();if(!params.encodings||!params.encodings.length)return;params.degradationPreference="maintain-framerate";params.encodings.forEach(encoding=>{encoding.maxBitrate=1200000;encoding.maxFramerate=24});await sender.setParameters(params)}catch(e){console.warn("Ajustes WebRTC no disponibles",e)}}
 async function getLocalMedia(mode){
  if(!window.isSecureContext)throw new Error("Las llamadas requieren una conexión segura HTTPS. Abre klk desde su enlace oficial.");
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.RTCPeerConnection)throw new Error("Este navegador no admite llamadas WebRTC. Actualiza Chrome y vuelve a intentarlo.");
  cameraFacingMode="user";
   return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:mode==="video"?{facingMode:{ideal:cameraFacingMode},...klkCallVideoConstraints(cameraFacingMode)}:false});
 }
 function createPeer(){
  peer=new RTCPeerConnection(ICE_CONFIG);
  peer.ondatachannel=event=>{if(event.channel.label==="klk-reactions")klkAttachReactionChannel(event.channel)};
  if(callRole==="caller"&&callMode==="video")klkAttachReactionChannel(peer.createDataChannel("klk-reactions"));
  localStream.getTracks().forEach(track=>{const sender=peer.addTrack(track,localStream);if(track.kind==="video"){klkTuneCallVideo(track);klkTuneCallSender(sender)}});
  // Keep a persistent remote stream: some Android WebViews deliver tracks
  // without event.streams, or deliver audio and video in separate events.
  const receivedStream=new MediaStream();
  peer.ontrack=event=>{
   if(!peer||peer.signalingState==="closed")return;
   const track=event.track;
   if(!receivedStream.getTracks().some(existing=>existing.id===track.id)){
    receivedStream.addTrack(track);
   }
   const remoteVideo=$("remoteVideo"),remoteAudio=$("remoteAudio");
   if(track.kind==="video"){
    remoteVideo.srcObject=receivedStream;
    remoteVideo.autoplay=true;
    remoteVideo.playsInline=true;
    remoteVideo.muted=true; // Audio is played separately to avoid echo.
    remoteVideo.style.display="block";
    const startPlayback=()=>remoteVideo.play().catch(error=>{
     console.warn("KLK remote video playback:",error);
     $("callStatus").textContent="Video recibido, pero no se reproduce. Toca la pantalla para activarlo.";
    });
    startPlayback();
    track.onunmute=startPlayback;
    // ICE connected does not guarantee that decoded remote video frames are visible.
    const activePeer=peer;
    window.setTimeout(async()=>{
     if(peer!==activePeer||!overlay.classList.contains("visible")||callMode!=="video")return;
     if(remoteVideo.videoWidth>0&&remoteVideo.videoHeight>0)return;
     const report={trackState:track.readyState,muted:track.muted,videoWidth:remoteVideo.videoWidth,videoHeight:remoteVideo.videoHeight,connectionState:activePeer.connectionState};
     let state=track.readyState==="ended"?"La cámara remota terminó.":track.muted?"No llegan imágenes de la cámara remota.":"Video remoto sin imágenes. Comprueba la transmisión y la conexión.";
     try{
      const stats=await activePeer.getStats();
      let inboundVideo=null,transport=null;
      stats.forEach(item=>{if(item.type==="inbound-rtp"&&item.kind==="video"&&!item.isRemote)inboundVideo=item;if(item.type==="transport")transport=item;});
      if(inboundVideo){
       report.bytesReceived=inboundVideo.bytesReceived||0;report.framesDecoded=inboundVideo.framesDecoded||0;report.framesReceived=inboundVideo.framesReceived||0;report.packetsLost=inboundVideo.packetsLost||0;
       if(report.bytesReceived===0)state="No se reciben datos de video del otro teléfono. Revisa su cámara y la red.";
       else if(report.framesDecoded===0)state="Llegan datos de video, pero Android no puede mostrar las imágenes.";
       else state="El video se recibe, pero la pantalla no lo reproduce. Toca la pantalla.";
      }
      if(transport)report.iceState=activePeer.iceConnectionState;
     }catch(error){report.statsError=error.message;}
     if(peer!==activePeer||remoteVideo.videoWidth>0)return;
     $("callStatus").textContent=state;
     console.warn("KLK remote video diagnostic",report);
    },8000);
    track.onended=()=>{$("callStatus").textContent="La cámara remota dejó de transmitir.";};
   }
   if(track.kind==="audio"){
    remoteAudioTrack=track;
    window.KlkVoiceTranslation?.setIncomingTrack(remoteAudioTrack);
    remoteAudio.srcObject=receivedStream;
    remoteAudio.autoplay=true;
    remoteAudio.play().catch(error=>console.warn("KLK remote audio playback:",error));
   }
   $("callStatus").textContent=callMode==="video"?"Conectando video remoto...":"Llamada conectada";
  };
  // A short network drop should not immediately end an established call.
  // WebRTC can recover transient ICE disconnections without renegotiation.
  let connectionWarningTimer=null;
  const clearConnectionWarning=()=>{if(connectionWarningTimer!==null){clearTimeout(connectionWarningTimer);connectionWarningTimer=null;}};
  peer.onconnectionstatechange=()=>{
   const current=peer;if(!current)return;
   const state=current.connectionState;
   if(state==="connected"){clearConnectionWarning();$("callStatus").textContent=callMode==="video"?"Videollamada conectada":"Llamada conectada";return;}
   if(state==="disconnected"){
    $("callStatus").textContent="Conexión interrumpida. Esperando recuperación de la red...";
    clearConnectionWarning();
    connectionWarningTimer=setTimeout(()=>{connectionWarningTimer=null;if(peer===current&&current.connectionState==="disconnected")$("callStatus").textContent="La conexión sigue interrumpida. Revisa Internet; la llamada se recuperará si vuelve la señal.";},12000);
   }
   if(state==="failed"){
    clearConnectionWarning();
    $("callStatus").textContent="La conexión falló. Finaliza y vuelve a llamar si no se restablece.";
   }
   if(state==="closed")clearConnectionWarning();
  };
  peer.onicecandidate=async event=>{
   if(!event.candidate||!callRole)return;
   if(!callRef){pendingLocalCandidates.push(event.candidate.toJSON());return;}
   try{await callRef.collection(callRole==="caller"?"callerCandidates":"calleeCandidates").add(event.candidate.toJSON());}
   catch(error){console.error("No se pudo enviar candidato ICE:",error);$("callStatus").textContent="Error de conexión. No se pudo intercambiar la señal de red.";}
  };
  return peer;
 }
 async function addRemoteCandidate(data){
  if(!peer||!data||!data.candidate)return;
  const candidate=new RTCIceCandidate(data);
  if(!peer.remoteDescription)queuedCandidates.push(candidate);
  else try{await peer.addIceCandidate(candidate);}catch(error){console.warn("Candidato ICE descartado:",error);}
 }
 async function flushCandidates(){
  if(!peer||!peer.remoteDescription)return;
  const pending=queuedCandidates.splice(0);
  for(const c of pending)try{await peer.addIceCandidate(c);}catch(error){console.warn(error);}
 }
 async function flushLocalCandidates(){
  if(!callRef||!callRole)return;
  const pending=pendingLocalCandidates.splice(0);
  for(const candidate of pending)try{await callRef.collection(callRole==="caller"?"callerCandidates":"calleeCandidates").add(candidate);}catch(error){console.warn("No se pudo enviar candidato ICE pendiente:",error);}
 }
 function watchRemoteCandidates(){
  const collection=callRef.collection(callRole==="caller"?"calleeCandidates":"callerCandidates");
  remoteCandidatesUnsub=collection.onSnapshot(snapshot=>snapshot.docChanges().filter(c=>c.type==="added").forEach(c=>addRemoteCandidate(c.doc.data())),error=>{$("callStatus").textContent=error.code==="permission-denied"?"El acceso a la llamada dejó de estar autorizado.":"Error recibiendo señal de llamada: "+error.message;cleanup();});
 }
 function watchCallDocument(){
  activeCallUnsub=callRef.onSnapshot(async snap=>{
   if(!snap.exists){cleanup();return;}
   const data=snap.data();callState=data.status;
   if(data.status==="active"){klkVoiceAttach();window.klkTryGroupUpgrade?.();}
   if(data.status!=="ringing")klkStopOutgoingRing();
   if(data.status==="active"&&ringTimeout){window.clearTimeout(ringTimeout);ringTimeout=null;}
   if(data.status==="rejected"){ $("callStatus").textContent="La otra persona rechazó la llamada.";setTimeoutSafeCleanup();return; }
   if(data.status==="ended"){ $("callStatus").textContent="La llamada finalizó.";setTimeoutSafeCleanup();return; }
   if(callRole==="caller"&&data.answer&&peer&&!peer.remoteDescription){klkStopOutgoingRing();
    try{await peer.setRemoteDescription(new RTCSessionDescription(data.answer));await flushCandidates();showActiveControls();$("callStatus").textContent="Conectando llamada...";}
    catch(error){$("callStatus").textContent="No se pudo conectar la llamada: "+error.message;}
   }
  },error=>{$("callStatus").textContent=error.code==="permission-denied"?"La llamada se cerró porque ya no está autorizada.":"Se perdió la señal de la llamada: "+error.message;cleanup();});
 }
 function setTimeoutSafeCleanup(){const endingId=callRef?.id;window.setTimeout(()=>{if(callRef?.id===endingId)cleanup()},1600);}
 async function startCall(uid,name,mode){
  if(callRef||callStarting||window.klkGroupCallActive){setStatus("Ya tienes una llamada en curso o preparándose.");return;}
  if(!window.auth||!window.auth.currentUser||!uid||uid===currentUid){setStatus("Selecciona un contacto válido.");return;}
  const owner=currentUid,epoch=callProfileEpoch;
  callStarting=true;
  if(!callConversationPeople.has(uid)){
   const profile=await readCallProfile(uid,{fresh:true});
   if(!profile||currentUid!==owner||callProfileEpoch!==epoch||window.auth?.currentUser?.uid!==owner){callStarting=false;setStatus("Solo puedes llamar a miembros visibles en el directorio de klk.");return;}
  }
  klkPrepareOutgoingRing();
  try{
   callMode=mode;callRole="caller";klkPeerUid=uid;showOverlay(name,mode==="video"?"Solicitando cámara y micrófono...":"Solicitando micrófono...");
   const requestedStream=await getLocalMedia(mode);if(!callStarting){requestedStream.getTracks().forEach(track=>track.stop());return;}localStream=requestedStream;createPeer();
   if(mode==="video"){$("localVideo").srcObject=localStream;overlay.classList.add("klkIdentityPreview");$("switchCameraCall").hidden=false;}
   const offer=await peer.createOffer();await peer.setLocalDescription(offer);
   const members=[currentUid,uid].sort();
   const conversationId=members.join("__");
   const conversationRef=window.db.collection("conversations").doc(conversationId);
   const conversationSnap=await conversationRef.get();
   if(!conversationSnap.exists)await conversationRef.set({members,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
   callRef=window.db.collection("calls").doc();
   await callRef.set({callerUid:currentUid,calleeUid:uid,conversationId,mode,status:"ringing",offer:{type:offer.type,sdp:offer.sdp},createdAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
   void window.klkSendCallPush?.(callRef.id);
   await flushLocalCandidates();
   $("callStatus").textContent=mode==="video"?"Videollamada · Llamando...":"Llamada de voz · Llamando...";klkStartOutgoingRing();
   $("endCall").hidden=false;watchCallDocument();watchRemoteCandidates();
   ringTimeout=window.setTimeout(()=>{if(callRef&&callRole==="caller"&&(callState==="ringing"||!callState)){ $("callStatus").textContent="No hubo respuesta.";endCall();}},45000);
  }catch(error){klkStopOutgoingRing();console.error("No se pudo iniciar la llamada:",error);$("callStatus").textContent=permissionMessage(error);setTimeoutSafeCleanup();}
  finally{callStarting=false;}
 }
 function permissionMessage(error){
  if(error&&error.name==="NotAllowedError")return "Permite el acceso al micrófono"+(callMode==="video"?" y a la cámara":"")+" en los permisos de klk/Chrome.";
  if(error&&error.name==="NotFoundError")return "No se encontró "+(callMode==="video"?"una cámara o micrófono":"un micrófono")+" disponible.";
  if(error&&error.name==="NotReadableError")return "La cámara o el micrófono están siendo utilizados por otra aplicación.";
  return error&&error.message?error.message:"No se pudo iniciar la llamada.";
 }
 async function acceptCall(){
  if(!incomingCall||callRef||callStarting||window.klkGroupCallActive)return;
  callStarting=true;
  if(window.klkStopIncomingCallSound)window.klkStopIncomingCallSound();
  if(incomingDocUnsub){incomingDocUnsub();incomingDocUnsub=null;}
  if(ringTimeout){window.clearTimeout(ringTimeout);ringTimeout=null;}
  const data=incomingCall.data;callRef=incomingCall.ref;callRole="callee";callMode=data.mode==="video"?"video":"audio";
  // Once answered, this is an active call, not an unanswered incoming invitation.
  // The floating-video guard must work identically for caller and callee.
  incomingCall=null;
  try{
   $("callStatus").textContent=callMode==="video"?"Activando cámara y micrófono...":"Activando micrófono...";
   localStream=await getLocalMedia(callMode);createPeer();
   if(callMode==="video")$("localVideo").srcObject=localStream;
   await peer.setRemoteDescription(new RTCSessionDescription(data.offer));await flushCandidates();
   const answer=await peer.createAnswer();await peer.setLocalDescription(answer);
   await callRef.update({answer:{type:answer.type,sdp:answer.sdp},status:"active",connectedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
   callState="active";
   void window.klkSendCallPush?.(callRef.id,true);
   klkVoiceAttach();
   showActiveControls();$("callStatus").textContent="Conectando...";
   watchCallDocument();watchRemoteCandidates();
  }catch(error){console.error("No se pudo responder:",error);$("callStatus").textContent=permissionMessage(error);try{await callRef.update({status:"ended",updatedAt:firebase.firestore.FieldValue.serverTimestamp()});}catch(e){}setTimeoutSafeCleanup();}
  finally{callStarting=false;}
 }
 async function rejectCall(){
  if(!incomingCall)return;
  if(window.klkStopIncomingCallSound)window.klkStopIncomingCallSound();
  try{const ref=incomingCall.ref;await ref.update({status:"rejected",updatedAt:firebase.firestore.FieldValue.serverTimestamp()});void window.klkSendCallPush?.(ref.id,true);}catch(error){console.warn(error);}
  cleanup();
 }
 async function endCall(){
  if(ending)return;ending=true;klkStopOutgoingRing();
  const ref=callRef;
  try{if(ref){await ref.update({status:"ended",endedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});void window.klkSendCallPush?.(ref.id,true);}}
  catch(error){console.warn("No se pudo actualizar el estado de la llamada:",error);}
  cleanup();
 }
 function listenIncoming(uid,legacy=false){
  if(incomingUnsub)incomingUnsub();
  const base=window.db.collection("calls").where("calleeUid","==",uid);
  const query=legacy?base:base.where("status","==","ringing");
  incomingUnsub=query.onSnapshot(snapshot=>{
   const doc=snapshot.docs.find(d=>{const data=d.data(),created=data.createdAt?.toMillis?.();return data.status==="ringing"&&created&&Date.now()-created<45000&&!callRef&&!incomingCall&&!window.klkGroupCallActive;});
   if(!doc)return;
   const data=doc.data();
   const created=data.createdAt?.toMillis?.();if(!created||Date.now()-created>=45000)return;
   if(!document.hidden)window.Capacitor?.Plugins?.KlkIncomingCall?.dismiss({callId:doc.id}).catch(()=>{});
   incomingCall={ref:doc.ref,data};
   incomingDocUnsub=doc.ref.onSnapshot(s=>{if(!s.exists||s.data().status!=="ringing"){if(incomingCall&&incomingCall.ref.id===doc.id){incomingCall=null;cleanup();}}},error=>{console.warn("No se pudo seguir la llamada entrante:",error);if(error.code==="permission-denied")cleanup();});
   ringTimeout=window.setTimeout(async()=>{if(incomingCall&&incomingCall.ref.id===doc.id&&!callRef){try{await doc.ref.update({status:"ended",updatedAt:firebase.firestore.FieldValue.serverTimestamp()});}catch(error){console.warn("No se pudo cerrar la llamada sin respuesta:",error);}incomingCall=null;cleanup();}},45000);
   callMode=data.mode==="video"?"video":"audio";
   const person=callPeople.get(data.callerUid)||{};
   klkPeerUid=data.callerUid;showOverlay(person.displayName||person.email||"Llamada entrante",callMode==="video"?"Videollamada entrante":"Llamada de voz entrante");
   if(window.klkStartIncomingCallSound)window.klkStartIncomingCallSound();
   if(!person.displayName||person.displayName==="Contacto"||!callPeople.has(data.callerUid))void readCallProfile(data.callerUid).then(profile=>{if(profile&&(incomingCall?.ref.id===doc.id||callRef?.id===doc.id)&&klkPeerUid===data.callerUid&&currentUid===uid){$("callPeerName").textContent=profile.displayName||"Llamada entrante";void klkCallAvatar(data.callerUid);}});
   $("answerCall").hidden=false;$("rejectCall").hidden=false;klkSetIncomingSwipe(true);
   $("answerCall").textContent="Responder";$("rejectCall").textContent="Rechazar";
   if(navigator.vibrate)navigator.vibrate([250,120,250]);
  },error=>{if(window.auth?.currentUser?.uid!==uid)return;if(!legacy&&error.code==="failed-precondition"){listenIncoming(uid,true);return;}setStatus("No se pudieron recibir llamadas: "+error.message);});
 }
 klkInitIncomingSwipe();
 $("answerCall").addEventListener("click",acceptCall);
 $("rejectCall").addEventListener("click",rejectCall);
 $("endCall").addEventListener("click",endCall);
 $("muteCall").addEventListener("click",()=>{
  if(!localStream)return;muted=!muted;localStream.getAudioTracks().forEach(t=>t.enabled=!muted);
  $("muteCall").textContent=muted?"Activar micrófono":"Silenciar";$("muteCall").classList.toggle("muted",muted);
 });
 $("cameraCall").addEventListener("click",()=>{
  if(!localStream)return;cameraOff=!cameraOff;localStream.getVideoTracks().forEach(t=>t.enabled=!cameraOff);
  $("cameraCall").textContent=cameraOff?"Activar cámara":"Apagar cámara";$("cameraCall").classList.toggle("camera-off",cameraOff);
 });
 // Some Android camera HALs cannot open two lenses simultaneously.
 async function klkOpenCallCamera(facing,deviceId,stillCurrent){
  const exact={facingMode:{exact:facing}};
  const attempts=[...(deviceId?[{deviceId:{exact:deviceId}}]:[]),{...klkCallVideoConstraints(facing),...exact},exact,{facingMode:{ideal:facing}}];
  let lastError;
  for(let i=0;i<attempts.length;i++){
   if(!stillCurrent())throw new Error("Llamada finalizada");
   let acquired=null;
   try{
    acquired=await navigator.mediaDevices.getUserMedia({video:attempts[i],audio:false});
    const track=acquired.getVideoTracks()[0],settings=track?.getSettings?.()||{};
    if(!stillCurrent())throw new Error("Llamada finalizada");
    if(!track||track.readyState==="ended"||(settings.facingMode&&settings.facingMode!==facing)||(!settings.facingMode&&i===attempts.length-1))throw new Error("La cámara solicitada no está disponible");
    return acquired;
   }catch(error){
    acquired?.getTracks().forEach(track=>track.stop());
    lastError=error;
    if(!stillCurrent()||error.name==="NotAllowedError"||error.name==="SecurityError")throw error;
    if(i<attempts.length-1)await new Promise(resolve=>setTimeout(resolve,180));
   }
  }
  throw lastError||new Error("Cámara no disponible");
 }
 $("switchCameraCall").addEventListener("click",async()=>{
  const button=$("switchCameraCall");
  if(button.disabled||!localStream||!peer||callMode!=="video"||!navigator.mediaDevices?.getUserMedia)return;
  const stream=localStream,connection=peer;
  const sender=connection.getSenders().find(item=>item.track?.kind==="video");
  if(!sender)return;
  const previousTracks=stream.getVideoTracks(),settings=previousTracks.find(t=>t.readyState==="live")?.getSettings?.()||{};
  const previousFacing=["user","environment"].includes(settings.facingMode)?settings.facingMode:cameraFacingMode;
  const nextFacing=previousFacing==="user"?"environment":"user";
  const operation={};cameraSwitchOperation=operation;
  const stillCurrent=()=>cameraSwitchOperation===operation&&peer===connection&&localStream===stream&&callMode==="video";
  button.disabled=true;
  let acquired=null;
  async function install(facing,deviceId){
   acquired=await klkOpenCallCamera(facing,deviceId,stillCurrent);
   const track=acquired.getVideoTracks()[0];
   track.enabled=!cameraOff;
   await klkTuneCallVideo(track);
   if(!stillCurrent())throw new Error("Llamada finalizada");
   track.enabled=!cameraOff;
   await sender.replaceTrack(track);
   if(!stillCurrent())throw new Error("Llamada finalizada");
   stream.getVideoTracks().forEach(old=>{stream.removeTrack(old);old.stop()});
   track.enabled=!cameraOff;
   stream.addTrack(track);
   acquired=null;
   cameraFacingMode=facing;klkUpdateMirrorPreview();
   $("localVideo").srcObject=stream;
   Promise.resolve(klkTuneCallSender(sender)).catch(()=>{});
  }
  try{
   // Stop only video; the audio track and WebRTC connection remain untouched.
   previousTracks.forEach(track=>track.stop());
   await new Promise(resolve=>setTimeout(resolve,180));
   if(!stillCurrent())return;
   await install(nextFacing);
   $("callStatus").textContent=nextFacing==="environment"?"Cámara trasera activa":"Cámara frontal activa";
  }catch(error){
   acquired?.getTracks().forEach(track=>track.stop());acquired=null;
   if(!stillCurrent())return;
   console.warn("Cambio de cámara no disponible",error);
   try{
    await install(previousFacing,settings.deviceId);
    $("callStatus").textContent="No se pudo cambiar de cámara. Se recuperó la anterior.";
   }catch(recoveryError){
    acquired?.getTracks().forEach(track=>track.stop());acquired=null;
    if(stillCurrent()){
     console.warn("Recuperación de cámara no disponible",recoveryError);
     $("callStatus").textContent="Cámara no disponible. El audio sigue activo. Intenta cambiar de cámara otra vez.";
    }
   }
  }finally{
   if(cameraSwitchOperation===operation){cameraSwitchOperation=null;button.disabled=false;}
  }
 });
 const klkVideoStage=$("callVideoStage");if(klkVideoStage){klkVideoStage.addEventListener("click",event=>{if(callMode!=="video"||!overlay.classList.contains("visible")||!$("remoteVideo").srcObject||!$("localVideo").srcObject)return;if(event.target===$("localVideo")||event.target===$("remoteVideo")||event.target===klkVideoStage)klkVideoStage.classList.toggle("klkCallSwapped")})}
 document.querySelectorAll('.homeBottom button').forEach(button=>{
  if(button.dataset.tab!=="calls"){button.addEventListener("click",()=>{if($("callsPanel"))$("callsPanel").style.display="none";});return;}
  button.addEventListener("click",()=>{
   $("chatsPanel").style.display="none";$("requestsPanel").style.display="none";$("peopleList").style.display="none";
   $("callsPanel").style.display="block";$("homeGroup").style.display="none";renderCallContacts();setStatus("");
  });
 });
 document.querySelectorAll('.homeFilters button').forEach(button=>button.addEventListener("click",()=>{
  if($("callsPanel"))$("callsPanel").style.display="none";
 }));
 const callHome=$("homeView");
 const loadVisibleCallHistory=()=>{
  if(callHome?.dataset.klkTab!=="calls"||document.hidden||!currentUid)return;
  watchCallHistory(currentUid);
  retryFailedCallPhotos();
  scheduleCallHistoryRender();
  hydrateCallHistoryProfiles();
 };
 if(callHome)new MutationObserver(loadVisibleCallHistory).observe(callHome,{attributes:true,attributeFilter:["data-klk-tab"]});
 document.addEventListener("visibilitychange",loadVisibleCallHistory);
 window.addEventListener("online",()=>{
  loadVisibleCallHistory();
  if(klkPeerUid&&overlay.classList.contains("visible"))void klkCallAvatar(klkPeerUid,{retry:true});
 });
 if(window.auth)window.auth.onAuthStateChanged(user=>{
  if(callHistoryOwner&&callHistoryOwner!==user?.uid)stopCallHistory();
  const nextUid=user?user.uid:null;
  if(currentUid!==nextUid){++callProfileEpoch;callProfileReads.clear();callDirectoryPeople.clear();callConversationPeople.clear();callPeople.clear();}
  currentUid=nextUid;
  if(incomingUnsub){incomingUnsub();incomingUnsub=null;}
  if(!user){if(callRef)endCall();cleanup();stopCallHistory();callPeople.clear();callDirectoryPeople.clear();callConversationPeople.clear();callProfileReads.clear();renderCallContacts();return;}
  listenIncoming(user.uid);watchCallContacts(user.uid);loadVisibleCallHistory();renderCallContacts();
 });

 window.klkGetPrivateCallContext=()=>callRef&&callState==="active"&&localStream&&klkPeerUid?{id:callRef.id,peerUid:klkPeerUid,mode:callMode,stream:localStream}:null;
 window.klkPrivateCallBusy=()=>!!(callRef||callStarting||incomingCall);
 window.klkCompleteGroupUpgrade=async callId=>{if(!callRef||callRef.id!==callId||!["active","ended"].includes(callState))return false;const ref=callRef,state=callState;cleanup();if(state==="active")ref.update({status:"ended",endedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()}).catch(error=>console.warn("Cierre de señal privada tras migración",error));return true;};
 window.klkStartCall=startCall;
 window.klkEndCallWith=async uid=>{
  if(incomingCall&&incomingCall.data&&incomingCall.data.callerUid===uid){await rejectCall();return true;}
  if(callRef&&klkPeerUid===uid){await endCall();return true;}
  return false;
 };
 async function runCallDiagnostics(){
  const output=$("callDiagnosticsStatus");if(!output)return;
  const checks=[];
  const add=(label,ok,detail)=>checks.push((ok?"✓ ":"⚠ ")+label+": "+detail);
  add("Conexión segura",!!window.isSecureContext,window.isSecureContext?"HTTPS activo":"Abre klk desde su enlace HTTPS");
  add("Sesión",!!(window.auth&&window.auth.currentUser),window.auth&&window.auth.currentUser?"Sesión iniciada":"Inicia sesión primero");
  add("Micrófono",!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia),"getUserMedia "+(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia?"disponible":"no disponible"));
  add("WebRTC",!!window.RTCPeerConnection,window.RTCPeerConnection?"RTCPeerConnection disponible":"Navegador sin soporte WebRTC");
  let devices=[];
  try{if(navigator.mediaDevices&&navigator.mediaDevices.enumerateDevices)devices=await navigator.mediaDevices.enumerateDevices();}
  catch(error){add("Dispositivos",false,error.message);}
  if(devices.length){add("Micrófono detectado",devices.some(d=>d.kind==="audioinput"),devices.filter(d=>d.kind==="audioinput").length+" entrada(s)");add("Cámara detectada",devices.some(d=>d.kind==="videoinput"),devices.filter(d=>d.kind==="videoinput").length+" cámara(s)");}
  if(navigator.permissions&&navigator.permissions.query){
   for(const [name,label] of [["microphone","Permiso de micrófono"],["camera","Permiso de cámara"]]){
    try{const p=await navigator.permissions.query({name});add(label,p.state!=="denied",p.state);}catch(error){add(label,true,"el navegador no permite consultar este permiso");}
   }
  }
  const native=window.Capacitor?.Plugins?.KlkIncomingCall;
  if(native){
   try{
    const d=await native.diagnose();
    add("Notificaciones Android",d.notifications,d.notifications?"permitidas":"activa el permiso");
    add("Canal de llamadas",d.channel,d.channel?"prioridad alta":"revisa la importancia del canal");
    add("Sonido de llamadas",d.sound,d.sound?"configurado":"canal silenciado");
    add("No molestar",d.normalInterruption,d.normalInterruption?"sin restricción general":"revisa el modo No molestar");
    add("Batería",d.batteryUnrestricted,d.batteryUnrestricted?"sin optimización":"Android puede restringir actividad en segundo plano");
    add("Cuenta local",d.accountBound,d.accountBound?"vinculada":"activa notificaciones");
    try{await window.klkRegisterNativeCall?.(false);add("Registro Firebase Android",true,"token registrado");}catch(e){add("Registro Firebase Android",false,e.message);}
   }catch(e){add("Diagnóstico Android",false,e.message);}
  }
  add("STUN",true,"servidores públicos configurados");
  add("TURN",configuredTurn.length>0,configuredTurn.length?"servidor TURN configurado":"no configurado; algunas redes pueden impedir la conexión");
  output.textContent=checks.join("\n");
  output.style.whiteSpace="pre-line";
  setStatus("Diagnóstico terminado. Las llamadas todavía deben probarse entre dos teléfonos.");
 }
 $("callDiagnostics")?.addEventListener("click",runCallDiagnostics);
 if(window.Capacitor?.Plugins?.KlkIncomingCall){
  const settings=document.createElement("button");settings.type="button";settings.className="secondary";settings.textContent="Ajustes de sonido de llamadas";
  settings.addEventListener("click",()=>window.Capacitor.Plugins.KlkIncomingCall.openSettings().catch(e=>setStatus(e.message)));
  $("callDiagnostics")?.after(settings);
 }

 // La pantalla de llamadas mantiene sus propias suscripciones a Firestore.
 window.klkRefreshCallContacts=()=>{
  if(!currentUid||window.auth?.currentUser?.uid!==currentUid)return;
  callConversationPeople=new Map(window.klkCallConversationOwner===currentUid?(window.klkCallConversationPeers||[]):[]);
  for(const uid of callConversationPeople.keys()){
   const profile=window.klkGetCallKnownProfile?.(currentUid,uid);
   if(profile!==undefined){callDirectoryPeople.delete(uid);if(profile)callConversationPeople.set(uid,profile);}
  }
  updateCallPeople();
 };
})();
