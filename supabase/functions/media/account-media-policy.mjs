// Pure policy: the caller's Firebase identity must already have been signature-verified.
const UID = /^[A-Za-z0-9_-]{1,128}$/;
const SECRET = /^[a-f0-9]{64}$/;
const RESERVED_ROOTS = new Set(["avatars", "covers", "statuses", "dm", "once"]);

export function accountMediaPrefixes(uid) {
  if (typeof uid !== "string" || !UID.test(uid)) throw new Error("INVALID_ACCOUNT_UID");
  const prefixes = ["avatars/" + uid + "/", "covers/" + uid + "/", "statuses/" + uid + "/"];
  // Legacy storage is keyed by uid, but must never collide with shared/system roots.
  if (!RESERVED_ROOTS.has(uid)) prefixes.push(uid + "/");
  return prefixes;
}

export function authorizeAccountMedia({action, uid, authTime, targetUid, adminUid, providedSecret, configuredSecret, nowSeconds}) {
  if (typeof configuredSecret !== "string" || !SECRET.test(configuredSecret)) return {status:503, code:"ACCOUNT_MEDIA_NOT_CONFIGURED"};
  if (typeof providedSecret !== "string" || !SECRET.test(providedSecret)) return {status:403, code:"ACCOUNT_MEDIA_SERVER_ONLY"};
  let mismatch = 0;
  for (let i=0; i<64; i++) mismatch |= configuredSecret.charCodeAt(i) ^ providedSecret.charCodeAt(i);
  if (mismatch !== 0) return {status:403, code:"ACCOUNT_MEDIA_SERVER_ONLY"};
  if (!Number.isSafeInteger(authTime) || !Number.isSafeInteger(nowSeconds) || nowSeconds-authTime>300 || authTime>nowSeconds+60 || authTime<=0) return {status:403, code:"ACCOUNT_MEDIA_REAUTH_REQUIRED"};
  if (typeof uid !== "string" || !UID.test(uid) || typeof adminUid !== "string" || !UID.test(adminUid)) return {status:403, code:"ACCOUNT_MEDIA_FORBIDDEN"};
  const own = action === "delete-own-account-media";
  if (!own && action !== "delete-account-media-admin") return {status:400,code:"ACCOUNT_MEDIA_INVALID_ACTION"};
  if (!own && uid !== adminUid) return {status:403,code:"ACCOUNT_MEDIA_FORBIDDEN"};
  const target = own ? uid : targetUid;
  if (typeof target !== "string" || !UID.test(target) || target === adminUid || (!own && target === uid)) return {status:403,code:"ACCOUNT_MEDIA_FORBIDDEN"};
  return {status:200, targetUid:target, prefixes:accountMediaPrefixes(target)};
}
