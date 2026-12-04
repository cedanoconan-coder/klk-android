"use strict";
const {onDocumentCreated} = require("firebase-functions/v2/firestore");
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {defineSecret} = require("firebase-functions/params");
const {initializeApp} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {getMessaging} = require("firebase-admin/messaging");
initializeApp();

const AZURE_SPEECH_KEY = defineSecret("AZURE_SPEECH_KEY");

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

// Issues a short-lived Azure Speech token only for an active call with fresh consent from both participants.
exports.issueSpeechTranslationToken = onCall({secrets:[AZURE_SPEECH_KEY],maxInstances:10}, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated","Inicia sesión para traducir la llamada.");
  const callId = request.data?.callId;
  if (typeof callId !== "string" || !/^[A-Za-z0-9_-]{10,80}$/.test(callId)) throw new HttpsError("invalid-argument","Identificador de llamada no válido.");
  const db = getFirestore();
  const callSnap = await db.collection("calls").doc(callId).get();
  if (!callSnap.exists) throw new HttpsError("not-found","La llamada ya no existe.");
  const call = callSnap.data();
  const participants = [call.callerUid,call.calleeUid];
  if (!participants.includes(request.auth.uid)) throw new HttpsError("permission-denied","No perteneces a esta llamada.");
  if (call.status !== "active") throw new HttpsError("failed-precondition","La llamada no está activa.");
  const consents = await Promise.all(participants.map(uid => db.collection("calls").doc(callId).collection("translationConsents").doc(uid).get()));
  if (consents.some(snap => !snap.exists || snap.data()?.status !== "accepted")) throw new HttpsError("failed-precondition","Ambas personas deben aceptar la traducción.");
  const region = String(process.env.AZURE_SPEECH_REGION || "").trim().toLowerCase();
  if (!/^[a-z0-9-]{2,30}$/.test(region)) throw new HttpsError("failed-precondition","Falta configurar AZURE_SPEECH_REGION.");
  const key = AZURE_SPEECH_KEY.value();
  if (!key) throw new HttpsError("failed-precondition","Falta configurar AZURE_SPEECH_KEY.");
  let response;
  try {
    response = await fetch("https://" + region + ".api.cognitive.microsoft.com/sts/v1.0/issueToken", {
      method:"POST",
      headers:{"Ocp-Apim-Subscription-Key":key,"Content-Length":"0"}
    });
  } catch (error) {
    console.error("Speech token endpoint unavailable", {callId,region});
    throw new HttpsError("unavailable","No se pudo contactar el servicio de traducción.");
  }
  if (!response.ok) {
    console.error("Speech token rejected", {callId,region,status:response.status});
    throw new HttpsError("unavailable","Azure Speech rechazó la solicitud de credencial.");
  }
  const authorizationToken = (await response.text()).trim();
  if (!authorizationToken) throw new HttpsError("unavailable","Azure Speech devolvió una credencial vacía.");
  return {authorizationToken,region,expiresInSeconds:540};
});