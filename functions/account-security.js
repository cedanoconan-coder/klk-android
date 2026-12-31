"use strict";
const {HttpsError} = require("firebase-functions/v2/https");

// Callables authenticate JWT signatures automatically, but sensitive operations
// must also reject suspended users and revoked sessions at execution time.
async function requireLiveIdentity(request, auth, {recent=false, mfa=false, now=Math.floor(Date.now()/1000)}={}) {
  const header = request.rawRequest?.headers?.authorization;
  if (!request.auth?.uid || typeof header !== "string" || !/^Bearer [^\s]{1,16384}$/i.test(header)) {
    throw new HttpsError("unauthenticated", "Inicia sesión para continuar.");
  }
  let decoded;
  try {
    decoded = await auth.verifyIdToken(header.slice(7), true);
  } catch (error) {
    if (["auth/id-token-revoked","auth/id-token-expired","auth/user-disabled","auth/user-not-found","auth/invalid-id-token","auth/argument-error"].includes(error?.code)) {
      throw new HttpsError("unauthenticated", "Tu sesión ya no es válida. Inicia sesión de nuevo.");
    }
    throw new HttpsError("unavailable", "No se pudo verificar la sesión. Inténtalo de nuevo.");
  }
  if (decoded.uid !== request.auth.uid) throw new HttpsError("unauthenticated", "Sesión no válida.");
  if (recent && (!Number.isSafeInteger(decoded.auth_time) || decoded.auth_time <= 0 || decoded.auth_time < now-300 || decoded.auth_time > now+60)) {
    throw new HttpsError("failed-precondition", "Vuelve a iniciar sesión para confirmar tu identidad.");
  }
  if (mfa && !["phone","totp"].includes(decoded.firebase?.sign_in_second_factor)) {
    throw new HttpsError("permission-denied", "Confirma tu identidad con el segundo factor.");
  }
  return decoded.uid;
}
module.exports = {requireLiveIdentity};
