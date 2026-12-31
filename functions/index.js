"use strict";
const {onDocumentCreated} = require("firebase-functions/v2/firestore");
const {initializeApp, getApp} = require("firebase-admin/app");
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
const {defineBoolean, defineString} = require("firebase-functions/params");
const {requireLiveIdentity} = require("./account-security");
const {validAccountUid, assertAccountMutationEnvironment, resolveAccountMediaEndpoint} = require("./account-environment");
const REQUIRE_APP_CHECK = defineBoolean("KLK_ENFORCE_CALLABLE_APP_CHECK", {default: false});
const REQUIRE_ADMIN_MFA = defineBoolean("KLK_REQUIRE_ADMIN_MFA", {default: false});
const ACCOUNT_MEDIA_ENDPOINT = defineString("KLK_ACCOUNT_MEDIA_ENDPOINT", {default: ""});
const ADMIN_UID = "BMJ63X7P9oSvv9NuxtNogZ20FIH2";
const ACCOUNT_ROOTS = ["users", "publicProfiles", "userBlocks", "contactPrivacy", "qrContacts", "activity"];
const ACCOUNT_SUBCOLLECTION_ROOTS = ["klkStories"];

function accountEnvironment({media = false} = {}) {
  const projectId = getApp().options.projectId || process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  try {
    if (media) return resolveAccountMediaEndpoint({projectId, configuredEndpoint: ACCOUNT_MEDIA_ENDPOINT.value(), env: process.env});
    assertAccountMutationEnvironment(projectId, process.env);
  } catch {
    throw new HttpsError("failed-precondition", "El entorno de gestión de cuenta no está configurado de forma segura.");
  }
}

async function removeSupabaseOwnedMedia(request, endpoint, uid, targetUid = uid) {
  const authorization = request.rawRequest?.headers?.authorization || "";
  if (!/^Bearer [^\s]{1,16384}$/i.test(authorization)) throw new HttpsError("unauthenticated", "No se pudo verificar la sesión para limpiar los archivos.");
  const body = targetUid === uid ? {action: "delete-own-account-media"} : {action: "delete-account-media-admin", targetUid};
  const response = await fetch(endpoint, { method: "POST", headers: {Authorization: authorization, "Content-Type": "application/json"}, body: JSON.stringify(body), redirect: "error" });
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


exports.deleteOwnKlkAccount = onCall({region: "us-central1", timeoutSeconds: 120, enforceAppCheck: REQUIRE_APP_CHECK}, async request => {
  accountEnvironment();
  const uid = await requireLiveIdentity(request, getAuth(), {recent: true});
  if (!validAccountUid(uid)) throw new HttpsError("invalid-argument", "La cuenta no es válida.");
  if (request.data?.confirmation !== "ELIMINAR") {
    throw new HttpsError("invalid-argument", "Falta la confirmación de eliminación.");
  }
  if (uid === ADMIN_UID) {
    throw new HttpsError("failed-precondition", "La cuenta administradora principal no puede eliminarse desde esta opción.");
  }
  const endpoint = accountEnvironment({media: true});
  const db = getFirestore();
  await writeAccountAudit(db, uid, uid, "self_delete_started", "started");
  try {
    const supabaseMediaRemoved = await removeSupabaseOwnedMedia(request, endpoint, uid);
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

exports.manageKlkAccount = onCall({region: "us-central1", timeoutSeconds: 120, enforceAppCheck: REQUIRE_APP_CHECK}, async request => {
  if (request.auth?.uid !== ADMIN_UID) throw new HttpsError("permission-denied", "Solo el administrador autorizado puede gestionar cuentas.");
  accountEnvironment();
  const actorUid = await requireLiveIdentity(request, getAuth(), {recent: true, mfa: REQUIRE_ADMIN_MFA.value()});
  const targetUid = request.data?.targetUid;
  const action = String(request.data?.action || "");
  if (!validAccountUid(targetUid) || !["suspend", "reactivate", "delete"].includes(action)) {
    throw new HttpsError("invalid-argument", "La acción o el usuario no son válidos.");
  }
  if (targetUid === ADMIN_UID) throw new HttpsError("failed-precondition", "La cuenta administradora principal está protegida.");
  const endpoint = action === "delete" ? accountEnvironment({media: true}) : null;
  const db = getFirestore(), authAdmin = getAuth();
  try {
    if (action === "suspend") {
      await authAdmin.updateUser(targetUid, {disabled: true});
      await authAdmin.revokeRefreshTokens(targetUid);
    } else if (action === "reactivate") {
      await authAdmin.updateUser(targetUid, {disabled: false});
    } else {
      await removeSupabaseOwnedMedia(request, endpoint, actorUid, targetUid);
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


exports.listKlkAccounts = onCall({region: "us-central1", timeoutSeconds: 60, enforceAppCheck: REQUIRE_APP_CHECK}, async request => {
  if (!request.auth || request.auth.uid !== ADMIN_UID) {
    throw new HttpsError("permission-denied", "Solo el administrador autorizado puede consultar las cuentas.");
  }
  await requireLiveIdentity(request, getAuth(), {mfa: REQUIRE_ADMIN_MFA.value()});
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

exports.klkPhoneContacts = onCall({region: "us-central1", enforceAppCheck: REQUIRE_APP_CHECK}, async request => {
  const uid = await requireLiveIdentity(request, getAuth());
  const db = getFirestore();
  const profile = db.collection("users").doc(uid);
  const preferences = profile.collection("privateData").doc("phoneDiscovery");
  const [member, identity] = await Promise.all([profile.get(), getAuth().getUser(uid)]);
  if (!member.exists || identity.disabled) {
    throw new HttpsError("permission-denied", "La cuenta de KLK no está activa.");
  }

  const {action, enabled, numbers} = request.data || {};
  if (action === "status" || action === "configure") {
    if (action === "configure") {
      if (typeof enabled !== "boolean") throw new HttpsError("invalid-argument", "Preferencia inválida.");
      if (enabled && !identity.phoneNumber) {
        throw new HttpsError("failed-precondition", "Vincula y verifica tu número primero.");
      }
      if (enabled) await preferences.set({number: identity.phoneNumber});
      else await preferences.delete();
    }
    const setting = await preferences.get();
    return {enabled: Boolean(identity.phoneNumber && setting.data()?.number === identity.phoneNumber)};
  }

  if (action !== "lookup" || !Array.isArray(numbers) || !numbers.length || numbers.length > 100 ||
      numbers.some(number => typeof number !== "string" || !/^\+[1-9]\d{7,14}$/.test(number))) {
    throw new HttpsError("invalid-argument", "Envía hasta 100 números internacionales válidos.");
  }
  if (!identity.phoneNumber) {
    throw new HttpsError("failed-precondition", "Verifica tu número para buscar contactos.");
  }

  const unique = [...new Set(numbers)];
  const today = new Date().toISOString().slice(0, 10);
  const limit = profile.collection("privateData").doc("phoneDiscoveryQuota");
  await db.runTransaction(async transaction => {
    const previous = (await transaction.get(limit)).data();
    const count = (previous?.day === today ? previous.count : 0) + unique.length;
    if (count > 1500) throw new HttpsError("resource-exhausted", "Llegaste al límite diario de búsquedas.");
    transaction.set(limit, {day: today, count});
  });

  const {users} = await getAuth().getUsers(unique.map(phoneNumber => ({phoneNumber})));
  const candidates = users.filter(user => !user.disabled && user.uid !== uid && unique.includes(user.phoneNumber));
  if (!candidates.length) return {matches: []};

  const refs = candidates.flatMap(user => [
    db.doc(`users/${user.uid}`),
    db.doc(`users/${user.uid}/privateData/phoneDiscovery`),
    db.doc(`publicProfiles/${user.uid}`),
    db.doc(`userBlocks/${uid}/blocked/${user.uid}`),
    db.doc(`userBlocks/${user.uid}/blocked/${uid}`)
  ]);
  const documents = await db.getAll(...refs);
  const matches = candidates.flatMap((user, index) => {
    const offset = index * 5;
    const [profile, setting, publicProfile, outgoingBlock, incomingBlock] = documents.slice(offset, offset + 5);
    if (!profile.exists || publicProfile.data()?.directoryVisible !== true || setting.data()?.number !== user.phoneNumber || outgoingBlock.exists || incomingBlock.exists) return [];
    return [{uid: user.uid, number: user.phoneNumber}];
  });
  return {matches};
});
