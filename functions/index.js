"use strict";
const {onDocumentCreated} = require("firebase-functions/v2/firestore");
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {defineSecret} = require("firebase-functions/params");
const {initializeApp} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {getMessaging} = require("firebase-admin/messaging");
const {createHash} = require("node:crypto");
initializeApp();

const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");

// Only the backend may send notifications. Never trust client-supplied tokens or caller names.
exports.notifyIncomingCall = onDocumentCreated("calls/{callId}", async event => {
  const call = event.data?.data();
  const callId = event.params.callId;
  if (!call || call.status !== "ringing" || !call.calleeUid || !call.callerUid || call.calleeUid === call.callerUid) return;
  const db = getFirestore();
  const tokensSnap = await db.collection("users").doc(call.calleeUid).collection("pushTokens").get();
  const tokens = [...new Set(tokensSnap.docs.map(doc => doc.data().token).filter(token => typeof token === "string" && token.length > 30))];
  if (!tokens.length) { console.info("No registered push tokens for recipient", callId); return; }
  const profile = await db.collection("publicProfiles").doc(call.callerUid).get();
  const callerName = String(profile.data()?.displayName || "Un contacto").slice(0, 80);
  const latest = await event.data.ref.get();
  if (!latest.exists || latest.data().status !== "ringing") return;
  const message = {
    tokens,
    data: {type:"incoming_call",callId,mode:call.mode === "video" ? "video" : "audio",callerName},
    android: {priority:"high",ttl:45000},
    webpush: {headers:{Urgency:"high",TTL:"45"}}
  };
  const response = await getMessaging().sendEachForMulticast(message);
  console.info("Incoming call push result", {callId,success:response.successCount,failure:response.failureCount});
  await Promise.all(response.responses.map(async (result,index) => {
    if (result.success || !["messaging/registration-token-not-registered","messaging/invalid-registration-token"].includes(result.error?.code)) return;
    const invalid = tokens[index];
    await Promise.all(tokensSnap.docs.filter(doc => doc.data().token === invalid).map(doc => doc.ref.delete()));
  }));
});

// Issues a short-lived OpenAI Realtime Translation client secret only after both call participants consent.
exports.issueOpenAITranslationClientSecret = onCall({secrets:[OPENAI_API_KEY],maxInstances:10}, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated","Inicia sesión para traducir la llamada.");
  const callId = request.data?.callId;
  const targetLanguage = request.data?.targetLanguage;
  if (typeof callId !== "string" || !/^[A-Za-z0-9_-]{10,80}$/.test(callId)) throw new HttpsError("invalid-argument","Identificador de llamada no válido.");
  if (!["es","en","fr"].includes(targetLanguage)) throw new HttpsError("invalid-argument","Idioma de destino no válido.");
  const db = getFirestore();
  const callRef = db.collection("calls").doc(callId);
  const callSnap = await callRef.get();
  if (!callSnap.exists) throw new HttpsError("not-found","La llamada ya no existe.");
  const call = callSnap.data();
  const participants = [call.callerUid,call.calleeUid];
  if (!participants.includes(request.auth.uid)) throw new HttpsError("permission-denied","No perteneces a esta llamada.");
  if (call.status !== "active") throw new HttpsError("failed-precondition","La llamada no está activa.");
  const consentSnaps = await Promise.all(participants.map(uid => callRef.collection("translationConsents").doc(uid).get()));
  if (consentSnaps.some(snap => !snap.exists || snap.data()?.status !== "accepted")) throw new HttpsError("failed-precondition","Ambas personas deben aceptar la traducción.");
  const ownConsent = consentSnaps[participants.indexOf(request.auth.uid)].data();
  if (ownConsent.targetLanguage !== targetLanguage) throw new HttpsError("failed-precondition","El idioma elegido debe coincidir con tu consentimiento.");
  const apiKey = OPENAI_API_KEY.value();
  if (!apiKey) throw new HttpsError("failed-precondition","Falta configurar OPENAI_API_KEY.");
  const safetyIdentifier = createHash("sha256").update("klk:" + request.auth.uid).digest("hex");
  let response;
  try {
    response = await fetch("https://api.openai.com/v1/realtime/translations/client_secrets", {
      method:"POST",
      headers:{
        "Authorization":"Bearer " + apiKey,
        "Content-Type":"application/json",
        "OpenAI-Safety-Identifier":safetyIdentifier
      },
      body:JSON.stringify({
        expires_after:{anchor:"created_at",seconds:600},
        session:{
          model:"gpt-realtime-translate",
          audio:{
            input:{transcription:{model:"gpt-realtime-whisper"},noise_reduction:{type:"near_field"}},
            output:{language:targetLanguage}
          }
        }
      })
    });
  } catch (error) {
    console.error("OpenAI translation token endpoint unavailable", {callId});
    throw new HttpsError("unavailable","No se pudo contactar el servicio de traducción.");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("OpenAI translation client secret rejected", {callId,status:response.status,error:result.error?.code || "unknown"});
    throw new HttpsError("unavailable","OpenAI no pudo emitir una credencial temporal de traducción.");
  }
  if (typeof result.value !== "string" || !result.value) throw new HttpsError("unavailable","OpenAI devolvió una credencial vacía.");
  return {clientSecret:result.value,expiresAt:result.expires_at};
});
