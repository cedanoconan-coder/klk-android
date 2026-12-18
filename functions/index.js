"use strict";
const {onDocumentCreated} = require("firebase-functions/v2/firestore");
const {initializeApp} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {getMessaging} = require("firebase-admin/messaging");
const {getStorage} = require("firebase-admin/storage");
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


// Account lifecycle operations are privileged server-side callables.
// Shared conversations/messages are intentionally preserved for their other participants.
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getAuth} = require("firebase-admin/auth");
const ADMIN_UID = "BMJ63X7P9oSvv9NuxtNogZ20FIH2";
const ACCOUNT_ROOTS = ["users", "publicProfiles", "userBlocks", "contactPrivacy", "qrContacts", "activity"];
const ACCOUNT_SUBCOLLECTION_ROOTS = ["klkStories"];

function requireRecentIdentity(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Inicia sesión para continuar.");
  const authTime = Number(request.auth.token.auth_time || 0);
  const now = Math.floor(Date.now() / 1000);
  if (!authTime || now - authTime > 300 || authTime > now + 60) {
    throw new HttpsError("failed-precondition", "Vuelve a iniciar sesión para confirmar tu identidad.");
  }
  return request.auth.uid;
}

async function removeSupabaseOwnedMedia(request, uid, targetUid = uid) {
  const authorization = request.rawRequest?.headers?.authorization || "";
  if (!authorization.startsWith("Bearer ")) throw new HttpsError("unauthenticated", "No se pudo verificar la sesión para limpiar los archivos.");
  const endpoint = "https://nrnqzzhhvjramxkahkqs.supabase.co/functions/v1/media";
  const body = targetUid === uid ? {action: "delete-own-account-media"} : {action: "delete-account-media-admin", targetUid};
  const response = await fetch(endpoint, { method: "POST", headers: {Authorization: authorization, "Content-Type": "application/json"}, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success !== true) {
    console.error("Supabase account media cleanup failed", {uid, status: response.status, code: result.code || "unknown"});
    throw new HttpsError("failed-precondition", "No se pudieron limpiar los archivos personales de Supabase; la cuenta no se eliminará.");
  }
  return Number(result.removed || 0);
}
async function removeOwnedAccountData(db, uid) {
  // Remove only the Firebase Storage profile prefix explicitly defined by
  // storage.rules. Shared chat attachments are deliberately not touched.
  const bucket = getStorage().bucket();
  const [profileFiles] = await bucket.getFiles({prefix: `users/${uid}/profile/`});
  for (const file of profileFiles) await file.delete({ignoreNotFound: true});

  // Only UID-owned profile roots and author-owned story roots are removed.
  // Shared conversations, messages, groups, invitations and reports stay intact.
  for (const collection of ACCOUNT_ROOTS) {
    await db.recursiveDelete(db.collection(collection).doc(uid));
  }
  for (const collection of ACCOUNT_SUBCOLLECTION_ROOTS) {
    await db.recursiveDelete(db.collection(collection).doc(uid));
  }
}

async function writeAccountAudit(db, actorUid, targetUid, action, outcome) {
  await db.collection("accountAdminAudit").add({
    actorUid, targetUid, action, outcome,
    createdAt: require("firebase-admin/firestore").FieldValue.serverTimestamp()
  });
}


// Account deletion email OTP. Configure KLK_RESEND_API_KEY as a Firebase secret
// and KLK_MAIL_FROM as a verified sender address before deploying.
const {defineSecret, defineString} = require("firebase-functions/params");
const KLK_RESEND_API_KEY = defineSecret("KLK_RESEND_API_KEY");
const KLK_MAIL_FROM = defineSecret("KLK_MAIL_FROM");
const KLK_OTP_HMAC_SECRET = defineSecret("KLK_OTP_HMAC_SECRET");
const {randomInt, createHmac} = require("node:crypto");

function hashDeletionCode(uid, code) {
  return createHmac("sha256", KLK_OTP_HMAC_SECRET.value()).update(uid + ":" + code).digest("hex");
}

exports.requestAccountDeletionCode = onCall({
  region: "us-central1",
  secrets: [KLK_RESEND_API_KEY, KLK_MAIL_FROM, KLK_OTP_HMAC_SECRET],
  maxInstances: 5
}, async request => {
  const uid = requireRecentIdentity(request);
  if (uid === ADMIN_UID) throw new HttpsError("failed-precondition", "La cuenta administradora principal está protegida.");
  const user = await getAuth().getUser(uid);
  if (!user.email) throw new HttpsError("failed-precondition", "La cuenta no tiene un correo registrado.");
  const db = getFirestore();
  const ref = db.collection("accountDeletionChallenges").doc(uid);
  const now = Date.now();
  const existing = await ref.get();
  const previous = existing.exists ? existing.data() : {};
  const lastSent = Number(previous.lastSentAtMs || 0);
  const windowStart = Number(previous.windowStartMs || 0);
  const sendsInWindow = windowStart && now - windowStart < 60 * 60 * 1000 ? Number(previous.sendsInWindow || 0) : 0;
  if (lastSent && now - lastSent < 60 * 1000) throw new HttpsError("resource-exhausted", "Espera un minuto antes de solicitar otro código.");
  if (sendsInWindow >= 3) throw new HttpsError("resource-exhausted", "Has alcanzado el límite de códigos. Inténtalo dentro de una hora.");
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {Authorization: "Bearer " + KLK_RESEND_API_KEY.value(), "Content-Type": "application/json"},
    body: JSON.stringify({
      from: KLK_MAIL_FROM.value(),
      to: [user.email],
      subject: "Código de seguridad para eliminar tu cuenta de KLK Familia",
      text: "Tu código de verificación es " + code + ". Caduca en 10 minutos. Si no solicitaste esta acción, ignora este correo. No compartas este código.",
      html: "<p>Tu código de verificación para eliminar tu cuenta de KLK Familia es:</p><p style='font-size:28px;font-weight:bold;letter-spacing:6px'>" + code + "</p><p>Caduca en 10 minutos. Si no solicitaste esta acción, ignora este correo. No compartas este código.</p>"
    })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("Account deletion email delivery failed", {uid, status: response.status, detail: detail.slice(0, 300)});
    throw new HttpsError("unavailable", "No se pudo enviar el código. Inténtalo más tarde.");
  }
  const newWindowStart = sendsInWindow ? windowStart : now;
  await ref.set({
    codeHash: hashDeletionCode(uid, code),
    expiresAtMs: now + 10 * 60 * 1000,
    attempts: 0,
    lastSentAtMs: now,
    windowStartMs: newWindowStart,
    sendsInWindow: sendsInWindow + 1
  });
  return {success: true, emailHint: user.email.replace(/^(.).+(@.+)$/, "$1***$2"), expiresInSeconds: 600};
});

async function consumeAccountDeletionCode(db, uid, code) {
  const ref = db.collection("accountDeletionChallenges").doc(uid);
  const outcome = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return "missing";
    const data = snap.data();
    if (Date.now() > Number(data.expiresAtMs || 0)) {
      tx.delete(ref);
      return "expired";
    }
    if (Number(data.attempts || 0) >= 5) {
      tx.delete(ref);
      return "locked";
    }
    if (data.codeHash !== hashDeletionCode(uid, code)) {
      const attempts = Number(data.attempts || 0) + 1;
      if (attempts >= 5) tx.delete(ref);
      else tx.update(ref, {attempts});
      return "invalid";
    }
    tx.delete(ref);
    return "ok";
  });
  if (outcome === "missing") throw new HttpsError("failed-precondition", "Solicita primero un código de seguridad.");
  if (outcome === "expired") throw new HttpsError("deadline-exceeded", "El código ha caducado. Solicita uno nuevo.");
  if (outcome === "locked") throw new HttpsError("resource-exhausted", "Se agotaron los intentos. Solicita un código nuevo.");
  if (outcome === "invalid") throw new HttpsError("permission-denied", "El código no es correcto.");
}

exports.deleteOwnKlkAccount = onCall({region: "us-central1", timeoutSeconds: 120}, async request => {
  const uid = requireRecentIdentity(request);
  if (request.data?.confirmation !== "ELIMINAR") {
    throw new HttpsError("invalid-argument", "Falta la confirmación de eliminación.");
  }
  if (uid === ADMIN_UID) {
    throw new HttpsError("failed-precondition", "La cuenta administradora principal no puede eliminarse desde esta opción.");
  }
  const emailCode = String(request.data?.emailCode || "").trim();
  if (!/^\d{6}$/.test(emailCode)) throw new HttpsError("invalid-argument", "Introduce el código de seis dígitos enviado a tu correo.");
  const db = getFirestore();
  await consumeAccountDeletionCode(db, uid, emailCode);
  await writeAccountAudit(db, uid, uid, "self_delete_started", "started");
  try {
    const supabaseMediaRemoved = await removeSupabaseOwnedMedia(request, uid);
    await removeOwnedAccountData(db, uid);
    await getAuth().deleteUser(uid);
    await writeAccountAudit(db, uid, uid, "self_delete", "completed");
    return {success: true, supabaseMediaRemoved};
  } catch (error) {
    await writeAccountAudit(db, uid, uid, "self_delete", "failed");
    console.error("Self-service account deletion failed", {uid, code: error.code || "unknown"});
    throw new HttpsError("internal", "No se pudo completar la eliminación. Contacta al soporte de KLK.");
  }
});

exports.manageKlkAccount = onCall({region: "us-central1", timeoutSeconds: 120}, async request => {
  const actorUid = requireRecentIdentity(request);
  if (actorUid !== ADMIN_UID) throw new HttpsError("permission-denied", "Solo el administrador autorizado puede gestionar cuentas.");
  const authTime = Number(request.auth.token.auth_time || 0);
  if (Math.floor(Date.now() / 1000) - authTime > 300) {
    throw new HttpsError("failed-precondition", "Por seguridad, vuelve a iniciar sesión antes de administrar cuentas.");
  }
  const targetUid = String(request.data?.targetUid || "").trim();
  const action = String(request.data?.action || "");
  if (!targetUid || targetUid.length > 128 || !["suspend", "reactivate", "delete"].includes(action)) {
    throw new HttpsError("invalid-argument", "La acción o el usuario no son válidos.");
  }
  if (targetUid === ADMIN_UID) throw new HttpsError("failed-precondition", "La cuenta administradora principal está protegida.");
  const db = getFirestore(), authAdmin = getAuth();
  try {
    if (action === "suspend") {
      await authAdmin.updateUser(targetUid, {disabled: true});
      await authAdmin.revokeRefreshTokens(targetUid);
    } else if (action === "reactivate") {
      await authAdmin.updateUser(targetUid, {disabled: false});
    } else {
      await removeSupabaseOwnedMedia(request, actorUid, targetUid);
      await removeOwnedAccountData(db, targetUid);
      await authAdmin.deleteUser(targetUid);
    }
    await writeAccountAudit(db, actorUid, targetUid, action, "completed");
    return {success: true, action, targetUid};
  } catch (error) {
    await writeAccountAudit(db, actorUid, targetUid, action, "failed");
    if (error instanceof HttpsError) throw error;
    console.error("Admin account operation failed", {actorUid, targetUid, action, code: error.code || "unknown"});
    throw new HttpsError("internal", "No se pudo completar la operación sobre esta cuenta.");
  }
});


exports.listKlkAccounts = onCall({region: "us-central1", timeoutSeconds: 60}, async request => {
  if (!request.auth || request.auth.uid !== ADMIN_UID) {
    throw new HttpsError("permission-denied", "Solo el administrador autorizado puede consultar las cuentas.");
  }
  const [users, profiles] = await Promise.all([
    getAuth().listUsers(1000),
    getFirestore().collection("users").limit(1000).get()
  ]);
  const profileByUid = new Map(profiles.docs.map(doc => [doc.id, doc.data()]));
  return {accounts: users.users.map(user => {
    const profile = profileByUid.get(user.uid) || {};
    return {
      uid: user.uid, email: user.email || "",
      displayName: String(profile.displayName || user.displayName || "Sin nombre").slice(0, 100),
      disabled: !!user.disabled, emailVerified: !!user.emailVerified,
      createdAt: user.metadata.creationTime || ""
    };
  })};
});
