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
const {defineSecret} = require("firebase-functions/params");
const accountMediaSecret = defineSecret("KLK_ACCOUNT_MEDIA_SECRET");
const ADMIN_UID = "BMJ63X7P9oSvv9NuxtNogZ20FIH2";
const ACCOUNT_ROOTS = ["users", "publicProfiles", "userBlocks", "contactPrivacy", "qrContacts", "activity"];
const ACCOUNT_SUBCOLLECTION_ROOTS = ["klkStories"];

async function requireRecentIdentity(request) {
  const authorization = request.rawRequest?.headers?.authorization || "";
  if (!request.auth || !authorization.startsWith("Bearer ")) throw new HttpsError("unauthenticated", "Inicia sesión para continuar.");
  let verified;
  try {
    // Explicit revocation and disabled-account check for destructive/admin operations.
    verified = await getAuth().verifyIdToken(authorization.slice(7), true);
  } catch {
    throw new HttpsError("unauthenticated", "La sesión no es válida. Vuelve a iniciar sesión.");
  }
  if (verified.uid !== request.auth.uid) throw new HttpsError("unauthenticated", "La sesión no coincide.");
  const authTime = verified.auth_time;
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(authTime) || authTime <= 0 || now-authTime>300 || authTime>now+60) {
    throw new HttpsError("failed-precondition", "Vuelve a iniciar sesión para confirmar tu identidad.");
  }
  return verified.uid;
}

async function removeSupabaseOwnedMedia(request, uid, targetUid = uid) {
  const authorization = request.rawRequest?.headers?.authorization || "";
  if (!authorization.startsWith("Bearer ")) throw new HttpsError("unauthenticated", "No se pudo verificar la sesión para limpiar los archivos.");
  const secret = accountMediaSecret.value();
  if (typeof secret !== "string" || !/^[a-f0-9]{64}$/.test(secret)) throw new HttpsError("failed-precondition", "La eliminación segura todavía no está configurada.");
  const endpoint = "https://nrnqzzhhvjramxkahkqs.supabase.co/functions/v1/media";
  const body = targetUid === uid ? {action: "delete-own-account-media"} : {action: "delete-account-media-admin", targetUid};
  const response = await fetch(endpoint, { method: "POST", headers: {Authorization: authorization, "Content-Type": "application/json", "X-KLK-Account-Media-Secret": secret}, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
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


exports.deleteOwnKlkAccount = onCall({region: "us-central1", timeoutSeconds: 120, secrets: [accountMediaSecret]}, async request => {
  const uid = await requireRecentIdentity(request);
  if (request.data?.confirmation !== "ELIMINAR") {
    throw new HttpsError("invalid-argument", "Falta la confirmación de eliminación.");
  }
  if (uid === ADMIN_UID) {
    throw new HttpsError("failed-precondition", "La cuenta administradora principal no puede eliminarse desde esta opción.");
  }
  const db = getFirestore();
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
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "No se pudo completar la eliminación. Contacta al soporte de KLK.");
  }
});

exports.manageKlkAccount = onCall({region: "us-central1", timeoutSeconds: 120, secrets: [accountMediaSecret]}, async request => {
  const actorUid = await requireRecentIdentity(request);
  if (actorUid !== ADMIN_UID) throw new HttpsError("permission-denied", "Solo el administrador autorizado puede gestionar cuentas.");
  const targetUid = String(request.data?.targetUid || "").trim();
  const action = String(request.data?.action || "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(targetUid) || !["suspend", "reactivate", "delete"].includes(action)) {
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
