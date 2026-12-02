"use strict";
const {onDocumentCreated} = require("firebase-functions/v2/firestore");
const {initializeApp} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {getMessaging} = require("firebase-admin/messaging");
initializeApp();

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


// User-generated reports are rate-limited and stored privately for manual review by project administrators.
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {Timestamp} = require("firebase-admin/firestore");

const REPORT_REASONS = new Set(["spam","harassment","impersonation","inappropriate","safety","other"]);
const REPORT_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_REPORTS_PER_WINDOW = 5;
const ACCOUNT_DELETE_REAUTH_MS = 5 * 60 * 1000;

exports.submitAbuseReport = onCall({region:"us-central1",maxInstances:10}, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Inicia sesión para enviar una denuncia.");
  const reporterUid = request.auth.uid;
  const data = request.data || {};
  const targetUid = typeof data.targetUid === "string" ? data.targetUid : "";
  const reason = typeof data.reason === "string" ? data.reason : "";
  const details = typeof data.details === "string" ? data.details.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(targetUid) || targetUid === reporterUid || !REPORT_REASONS.has(reason) || details.length > 800) {
    throw new HttpsError("invalid-argument", "La denuncia no contiene datos válidos.");
  }

  const db = getFirestore();
  const target = await db.collection("publicProfiles").doc(targetUid).get();
  if (!target.exists) throw new HttpsError("not-found", "No se encontró este perfil.");
  const now = Timestamp.now();
  const rateRef = db.collection("abuseReportRateLimits").doc(reporterUid);
  const reportRef = db.collection("abuseReports").doc();

  await db.runTransaction(async tx => {
    const rate = await tx.get(rateRef);
    const previous = rate.data() || {};
    const started = previous.windowStartedAt instanceof Timestamp ? previous.windowStartedAt.toMillis() : 0;
    const count = now.toMillis() - started >= REPORT_WINDOW_MS ? 0 : Number(previous.count || 0);
    if (count >= MAX_REPORTS_PER_WINDOW) {
      throw new HttpsError("resource-exhausted", "Alcanzaste el límite temporal de denuncias. Inténtalo más tarde.");
    }
    tx.set(rateRef, {
      windowStartedAt: count === 0 ? now : previous.windowStartedAt,
      count: count + 1,
      updatedAt: now
    });
    tx.create(reportRef, {
      reporterUid,
      targetUid,
      reason,
      details,
      status: "new",
      createdAt: now
    });
  });
  return {ok:true};
});

// Queues a deletion request after recent reauthentication. An administrator must
// complete and record the data deletion; this callable does not claim it is done.
exports.requestAccountDeletion = onCall({region:"us-central1",maxInstances:10}, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Inicia sesión para solicitar la eliminación.");
  const authTime = Number(request.auth.token.auth_time || 0) * 1000;
  if (!Number.isFinite(authTime) || Date.now() - authTime > ACCOUNT_DELETE_REAUTH_MS || authTime > Date.now() + 60_000) {
    throw new HttpsError("failed-precondition", "Vuelve a confirmar tu contraseña y solicita la eliminación otra vez.");
  }
  const db = getFirestore();
  const uid = request.auth.uid;
  const statusRef = db.collection("accountDeletionStatus").doc(uid);
  const requestRef = db.collection("accountDeletionRequests").doc();
  const result = await db.runTransaction(async tx => {
    const status = await tx.get(statusRef);
    const active = status.data() || {};
    if (active.status === "pending" && typeof active.requestId === "string") {
      return {ok:true,alreadyPending:true};
    }
    const now = Timestamp.now();
    tx.create(requestRef, {uid,status:"pending",requestedAt:now});
    tx.set(statusRef, {uid,status:"pending",requestId:requestRef.id,updatedAt:now});
    return {ok:true,alreadyPending:false};
  });
  return result;
});

const {randomBytes} = require("node:crypto");
const INVITATION_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITATIONS_PER_24H = 5;

exports.createInvitation = onCall({region:"us-central1",maxInstances:10}, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Inicia sesión para crear una invitación.");
  const uid = request.auth.uid;
  const db = getFirestore();
  const rateRef = db.collection("invitationRateLimits").doc(uid);

  for (let attempt = 0; attempt < 3; attempt++) {
    const code = Array.from(randomBytes(10), byte => INVITATION_ALPHABET[byte & 31]).join("");
    const invitationRef = db.collection("invitations").doc(code);
    const now = Timestamp.now();
    try {
      await db.runTransaction(async tx => {
        const rate = await tx.get(rateRef);
        const previous = rate.data() || {};
        const started = previous.windowStartedAt instanceof Timestamp ? previous.windowStartedAt.toMillis() : 0;
        const count = now.toMillis() - started >= REPORT_WINDOW_MS ? 0 : Number(previous.count || 0);
        if (count >= INVITATIONS_PER_24H) {
          throw new HttpsError("resource-exhausted", "Alcanzaste el límite de cinco invitaciones por cada 24 horas.");
        }
        tx.create(invitationRef, {
          createdBy:uid,
          createdAt:now,
          expiresAt:Timestamp.fromMillis(now.toMillis() + 7 * 24 * 60 * 60 * 1000),
          redeemedBy:null,
          redeemedAt:null
        });
        tx.set(rateRef, {
          windowStartedAt: count === 0 ? now : previous.windowStartedAt,
          count: count + 1,
          updatedAt: now
        });
      });
      return {code,expiresAt:now.toMillis() + 7 * 24 * 60 * 60 * 1000};
    } catch (error) {
      if (error?.code === 6 || error?.code === "already-exists") continue;
      throw error;
    }
  }
  throw new HttpsError("internal", "No se pudo generar un código único. Inténtalo otra vez.");
});
