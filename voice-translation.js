/* Subtítulos de traducción en llamadas KLK con consentimiento de ambos participantes. */
(function(){
 "use strict";
 let callRef=null,ownUid=null,peerUid=null,remoteTrack=null,consentUnsub=null;
 let panel=null,statusNode=null,captions=null,targetSelect=null,acceptButton=null,startButton=null,revokeButton=null;
 let consentState={},translationPeer=null,translationChannel=null,active=false,loading=false;
 const supportedTargets=new Set(["es","en","fr"]);
 function status(text){if(statusNode)statusNode.textContent=text||"";}
 function bothAccepted(){return consentState[ownUid]?.status==="accepted"&&consentState[peerUid]?.status==="accepted";}
 function render(){
  if(!panel)return;
  const own=consentState[ownUid]?.status,other=consentState[peerUid]?.status;
  acceptButton.textContent=own==="accepted"?"✓ Aceptaste el procesamiento":"Aceptar y solicitar subtítulos";
  acceptButton.disabled=loading;
  startButton.hidden=!bothAccepted()||active;
  startButton.disabled=loading||!remoteTrack||remoteTrack.readyState!=="live";
  revokeButton.hidden=own!=="accepted"&&!active;
  if(active)status("Subtítulos activos · traducción de OpenAI");
  else if(own==="accepted"&&other==="accepted")status(remoteTrack?"Ambos aceptaron. Pulsa «Iniciar subtítulos» cuando quieras.":"Ambos aceptaron. Esperando el audio remoto…");
  else if(own==="accepted")status("Tu consentimiento está registrado. Esperando que la otra persona acepte.");
  else if(other==="accepted")status("La otra persona aceptó. Acepta para habilitar la traducción.");
  else status("Nadie ha aceptado todavía. La llamada sigue sin traducción.");
 }
 function ensurePanel(){
  if(panel)return;
  const style=document.createElement("style");
  style.textContent="#klkVoiceTranslation{display:none;position:absolute;z-index:45;left:12px;right:12px;bottom:calc(102px + env(safe-area-inset-bottom));max-height:min(65vh,470px);overflow:auto;padding:16px;border:1px solid #ffffff44;border-radius:20px;background:#111827f2;color:#fff;box-shadow:0 12px 36px #0008;font:14px/1.45 system-ui}#klkVoiceTranslation.open{display:block}#klkVoiceTranslation h3{margin:0 0 8px;font-size:17px}#klkVoiceTranslation p{margin:6px 0 10px;color:#e5e7eb}#klkVoiceTranslation .klkVoiceActions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}#klkVoiceTranslation button,#klkVoiceTranslation select{border:1px solid #ffffff44;border-radius:12px;padding:10px 12px;background:#5b21b6;color:#fff;font:600 14px system-ui}#klkVoiceTranslation button:disabled{opacity:.55}#klkVoiceTranslation select{background:#252033}#klkVoiceTranslation [role=status]{min-height:20px;color:#ddd6fe}#klkVoiceCaptions{display:none;position:absolute;left:10px;right:10px;bottom:calc(110px + env(safe-area-inset-bottom));z-index:18;padding:10px 14px;border-radius:14px;background:#080b16d9;color:white;text-align:center;font:600 clamp(15px,4vw,20px)/1.35 system-ui;pointer-events:none;text-shadow:0 1px 2px #000}#klkVoiceCaptions.visible{display:block}#klkVoiceOpen{width:auto!important;min-width:44px;padding:7px 10px!important;font-size:14px!important}";
  document.head.append(style);
  const open=document.createElement("button");open.id="klkVoiceOpen";open.type="button";open.textContent="🌐";open.title="Subtítulos traducidos";open.setAttribute("aria-label","Abrir subtítulos traducidos");open.hidden=true;
  document.getElementById("callControls")?.append(open);
  panel=document.createElement("section");panel.id="klkVoiceTranslation";panel.setAttribute("aria-label","Traducción de voz");
  panel.innerHTML='<h3>🌐 Subtítulos traducidos</h3><p>Al aceptar, autorizas enviar el audio hablado de esta llamada a OpenAI para generar subtítulos y audio traducido. Se necesita la aceptación de ambas personas. Este procesamiento externo no está cubierto por el cifrado de extremo a extremo de la llamada y puede generar cargos por minuto. KLK no guardará grabaciones ni transcripciones; el subtítulo aparece solo en este dispositivo.</p><label for="klkVoiceTarget">Traducir al idioma</label> <select id="klkVoiceTarget"><option value="es">Español</option><option value="en">English</option><option value="fr">Français</option></select><div class="klkVoiceActions"><button type="button" id="klkVoiceAccept">Aceptar y solicitar subtítulos</button><button type="button" id="klkVoiceStart" hidden>Iniciar subtítulos</button><button type="button" id="klkVoiceRevoke" hidden>Detener y retirar consentimiento</button><button type="button" id="klkVoiceClose" class="secondary">Cerrar</button></div><p id="klkVoiceStatus" role="status" aria-live="polite"></p>';
  document.getElementById("callOverlay")?.append(panel);
  captions=document.createElement("div");captions.id="klkVoiceCaptions";captions.setAttribute("role","status");captions.setAttribute("aria-live","polite");document.getElementById("callOverlay")?.append(captions);
  statusNode=panel.querySelector("#klkVoiceStatus");targetSelect=panel.querySelector("#klkVoiceTarget");acceptButton=panel.querySelector("#klkVoiceAccept");startButton=panel.querySelector("#klkVoiceStart");revokeButton=panel.querySelector("#klkVoiceRevoke");
  open.addEventListener("click",()=>panel.classList.toggle("open"));
  panel.querySelector("#klkVoiceClose").addEventListener("click",()=>panel.classList.remove("open"));
  acceptButton.addEventListener("click",accept);startButton.addEventListener("click",start);revokeButton.addEventListener("click",revoke);
 }
 async function accept(){
  if(!callRef||!ownUid||!supportedTargets.has(targetSelect.value))return;
  loading=true;render();
  try{await callRef.collection("translationConsents").doc(ownUid).set({status:"accepted",targetLanguage:targetSelect.value,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});status("Consentimiento registrado. La traducción no empieza hasta que pulses «Iniciar subtítulos».");}
  catch(error){status("No se pudo registrar el consentimiento: "+(error.message||"error"));}
  finally{loading=false;render();}
 }
 async function revoke(){
  loading=true;stopTranslation();render();
  try{if(callRef&&ownUid)await callRef.collection("translationConsents").doc(ownUid).set({status:"revoked",targetLanguage:targetSelect.value,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});status("Traducción detenida y consentimiento retirado.");}
  catch(error){status("La traducción se detuvo, pero no se pudo guardar el cambio: "+(error.message||"error"));}
  finally{loading=false;render();}
 }
 function watchConsent(){
  if(consentUnsub)consentUnsub();
  consentUnsub=callRef.collection("translationConsents").onSnapshot(snapshot=>{
   consentState={};snapshot.forEach(doc=>{consentState[doc.id]=doc.data()||{}});
   if(!bothAccepted()&&active){stopTranslation();status("El consentimiento cambió. La traducción se detuvo.");}
   render();
  },error=>{status("No se pudo leer el consentimiento: "+(error.message||"error"));stopTranslation();});
 }
 async function requestClientSecret(target){
  if(!window.firebase?.functions){
   await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://www.gstatic.com/firebasejs/12.19.0/firebase-functions-compat.js";script.onload=()=>window.firebase?.functions?resolve():reject(new Error("Firebase Functions no se inicializó"));script.onerror=()=>reject(new Error("No se pudo cargar Firebase Functions"));document.head.append(script);});
  }
  const response=await window.firebase.functions().httpsCallable("issueOpenAITranslationClientSecret")({callId:callRef.id,targetLanguage:target});
  if(!response.data?.clientSecret)throw new Error("Firebase no entregó la credencial temporal de OpenAI");
  return response.data.clientSecret;
 }
 async function start(){
  if(!callRef||!bothAccepted()||!remoteTrack||remoteTrack.readyState!=="live"||active||loading)return;
  loading=true;render();status("Preparando traducción en tiempo real…");
  try{
   const target=targetSelect.value;
   const clientSecret=await requestClientSecret(target);
   if(!bothAccepted())throw new Error("El consentimiento dejó de estar activo");
   const pc=new RTCPeerConnection();translationPeer=pc;
   const sourceStream=new MediaStream([remoteTrack]);
   pc.addTrack(remoteTrack,sourceStream);
   translationChannel=pc.createDataChannel("oai-events");
   translationChannel.onmessage=event=>{
    try{
     const message=JSON.parse(event.data);
     if(message.type==="session.output_transcript.delta"&&typeof message.delta==="string"&&captions){
      captions.textContent=(captions.textContent+message.delta).slice(-320);captions.classList.add("visible");
     }
     if(message.type==="error"){
      status("OpenAI no pudo traducir este audio. Comprueba la conexión e inténtalo otra vez.");stopTranslation();
     }
    }catch(error){console.warn("Evento de traducción inválido",error);}
   };
   pc.onconnectionstatechange=()=>{
    if(translationPeer!==pc)return;
    if(pc.connectionState==="failed"||pc.connectionState==="closed"){
     if(active){status("Se perdió la conexión de traducción.");stopTranslation();}
    }
   };
   pc.ontrack=()=>{}; // La compilación inicial muestra subtítulos; el audio doblado queda para la siguiente fase.
   const offer=await pc.createOffer();await pc.setLocalDescription(offer);
   const sdpResponse=await fetch("https://api.openai.com/v1/realtime/translations/calls",{
    method:"POST",headers:{Authorization:"Bearer "+clientSecret,"Content-Type":"application/sdp"},body:offer.sdp
   });
   if(!sdpResponse.ok)throw new Error("OpenAI rechazó la sesión ("+sdpResponse.status+"): "+(await sdpResponse.text()).slice(0,160));
   await pc.setRemoteDescription({type:"answer",sdp:await sdpResponse.text()});
   if(!bothAccepted())throw new Error("El consentimiento dejó de estar activo");
   active=true;loading=false;render();
  }catch(error){loading=false;stopTranslation();status("No se pudo iniciar la traducción: "+(error.message||"error"));render();}
 }
 function stopTranslation(){
  active=false;
  const channel=translationChannel;translationChannel=null;
  if(channel){try{channel.close()}catch(error){}}
  const pc=translationPeer;translationPeer=null;
  if(pc){try{pc.close()}catch(error){}}
  if(captions){captions.classList.remove("visible");captions.textContent="";}
 }
 function attach(ref,uid,otherUid){
  ensurePanel();
  if(callRef&&callRef.id!==ref?.id)detach();
  callRef=ref;ownUid=uid;peerUid=otherUid;
  const open=document.getElementById("klkVoiceOpen");if(open)open.hidden=false;
  watchConsent();render();
 }
 function setRemoteTrack(track){remoteTrack=track||null;render();}
 function detach(){
  stopTranslation();if(consentUnsub){consentUnsub();consentUnsub=null;}
  callRef=null;ownUid=null;peerUid=null;remoteTrack=null;consentState={};panel?.classList.remove("open");
  const open=document.getElementById("klkVoiceOpen");if(open)open.hidden=true;render();
 }
 window.KlkVoiceTranslation={attach,setRemoteTrack,stop:detach};
})();