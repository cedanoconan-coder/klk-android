import { readJsonObject, firebaseJwtOptions, validFirebaseUid, createRateGuard, recentFirebaseAuth, isRasterImageMime, isActiveWebMime, distributedUploadBudget, verifyLiveFirebaseAccount, hasFirebaseSecondFactor } from "../_shared/request-security.mjs";
import { createClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const PROJECT_ID = Deno.env.get("FIREBASE_PROJECT_ID") ?? "klk-familia";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS") ?? "";
let SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
try {
  const secretKeys = JSON.parse(secretKeysRaw);
  SERVICE_ROLE_KEY = SERVICE_ROLE_KEY || secretKeys.default || "";
} catch {
  // Older projects may expose only the legacy service-role environment variable.
}
const BUCKET = "Chat-media";
const FIREBASE_WEB_API_KEY = Deno.env.get("FIREBASE_WEB_API_KEY") ?? "";
const REQUIRE_ADMIN_MFA = Deno.env.get("KLK_REQUIRE_ADMIN_MFA") === "true";
const DISTRIBUTED_UPLOAD_BUDGET = Deno.env.get("KLK_DISTRIBUTED_UPLOAD_BUDGET") === "true";
const allowUploadTicket = createRateGuard({limit:120, windowMs:60000});
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_STATUS_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const MAX_COVER_BYTES = 5 * 1024 * 1024;
const firebaseKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

async function verifyFirebaseUser(request: Request): Promise<{uid:string;authTime:number;secondFactor:boolean} | null> {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token || token.length > 16384 || !PROJECT_ID) return null;

  try {
    const { payload } = await jwtVerify(token, firebaseKeys, firebaseJwtOptions(PROJECT_ID));
    if (!validFirebaseUid(payload.sub) || typeof payload.auth_time !== "number") return null;
    return {uid:payload.sub as string,authTime:payload.auth_time,secondFactor:hasFirebaseSecondFactor(payload.firebase)};
  } catch {
    return null;
  }
}

class FirestoreQuotaError extends Error {}
async function mediaFirestoreFetch(url: string, token: string) {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) });
  if (!response.ok) {
    const body = await response.clone().json().catch(() => ({}));
    const raw = body?.error?.status;
    const status = typeof raw === "string" && /^[A-Z_]{1,40}$/.test(raw) ? raw : "UNKNOWN";
    console.warn("Media Firestore upstream:", response.status, status);
    if (response.status === 429 || status === "RESOURCE_EXHAUSTED") throw new FirestoreQuotaError("Firebase quota exhausted");
  }
  return response;
}

async function listOwnedObjects(admin: ReturnType<typeof createClient>, prefix: string): Promise<string[]> {
  const bucket = admin.storage.from(BUCKET);
  const paths: string[] = [];
  const walk = async (folder: string): Promise<void> => {
    let offset = 0;
    while (true) {
      const { data, error } = await bucket.list(folder, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;
      const entries = data ?? [];
      for (const entry of entries) {
        if (entry.id === null) await walk(folder ? folder + "/" + entry.name : entry.name);
        else { paths.push(folder ? folder + "/" + entry.name : entry.name); if (paths.length > 20000) throw new Error("ACCOUNT_MEDIA_DELETE_LIMIT"); }
      }
      if (entries.length < 1000) break;
      offset += entries.length;
    }
  };
  await walk(prefix.replace(/\/$/, ""));
  return paths;
}
async function verifyConversationMember(conversationId: string, token: string, uid: string): Promise<string[] | null> {
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(conversationId)) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/conversations/${encodeURIComponent(conversationId)}`;
  try {
    const response = await mediaFirestoreFetch(url, token);
    if (!response.ok) return null;
    const document = await response.json();
    const members = document?.fields?.members?.arrayValue?.values?.map((v: any) => v.stringValue).filter((v: unknown) => typeof v === "string") ?? [];
    if (members.length !== 2 || !members.includes(uid)) return null;
    return members;
  } catch (error) {
    if (error instanceof FirestoreQuotaError) throw error;
    return null;
  }
}

async function verifyStatusVisible(statusId: string, token: string, expectedOwnerUid: string, expectedPath: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(statusId) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(expectedOwnerUid) || !token) return false;
  try {
    const collection = /^restricted_[A-Za-z0-9]{20}$/.test(statusId) ? "restrictedStatuses" : "statuses";
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collection}/${encodeURIComponent(statusId)}`;
    // This uses the caller's Firebase token, so Firestore rules still decide whether
    // this specific status is visible to this person (including contact and block rules).
    const response = await mediaFirestoreFetch(url, token);
    if (!response.ok) return false;
    const document = await response.json();
    const fields = document?.fields ?? {};
    const expiresAt = fields.expiresAt?.timestampValue;
    return fields.uid?.stringValue === expectedOwnerUid
      && (fields.storagePath?.stringValue === expectedPath || fields.musicStoragePath?.stringValue === expectedPath)
      && ["image", "video", "text"].includes(fields.type?.stringValue)
      && typeof expiresAt === "string"
      && Date.parse(expiresAt) > Date.now();
  } catch (error) {
    if (error instanceof FirestoreQuotaError) throw error;
    console.error("media status authorization failed:", String(error));
    return false;
  }
}

async function verifyPublicProfileVisible(profileUid: string, token: string, requesterUid: string): Promise<boolean> {
  if (profileUid === requesterUid) return true;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(profileUid)) return false;
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/publicProfiles/${encodeURIComponent(profileUid)}`;
  try {
    const response = await mediaFirestoreFetch(url, token);
    if (!response.ok) return false;
    const document = await response.json();
    return document?.fields?.directoryVisible?.booleanValue === true;
  } catch (error) {
    if (error instanceof FirestoreQuotaError) throw error;
    return false;
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") return reply(405, { error: "Método no permitido." });
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !PROJECT_ID) {
    return reply(500, { error: "Faltan secretos de configuración del servicio." });
  }

  const identity = await verifyFirebaseUser(request);
  if (!identity) return reply(401, { error: "Sesión de Firebase no válida." });
  const uid = identity.uid;
  const authHeader = request.headers.get("Authorization") ?? "";
  const firebaseToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

  let body: { action?: string; type?: string; size?: number; mimeType?: string; path?: string; conversationId?: string; statusId?: string; encrypted?: boolean; viewOnce?: boolean; messageId?: string; targetUid?: string; groupId?: string };
  try {
    body = await readJsonObject(request, 16 * 1024);
  } catch {
    return reply(400, { error: "Solicitud inválida." });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (body.action === "delete-own-account-media" || body.action === "delete-account-media-admin") {
    if (!recentFirebaseAuth(identity.authTime)) return reply(403, { error: "Confirma tu identidad de nuevo antes de eliminar archivos." });
    // Admin deletion is limited to the fixed primary admin identity. Never touch shared dm/ or once/ objects.
    const targetUid = body.action === "delete-own-account-media" ? uid : (typeof body.targetUid === "string" ? body.targetUid : "");
    const primaryAdminUid = "BMJ63X7P9oSvv9NuxtNogZ20FIH2";
    if (body.action === "delete-account-media-admin" && (uid !== primaryAdminUid || !/^[A-Za-z0-9_-]{1,128}$/.test(targetUid) || targetUid === primaryAdminUid)) return reply(403, { error: "Operación administrativa no autorizada." });
    if (targetUid === primaryAdminUid || (body.action === "delete-account-media-admin" && REQUIRE_ADMIN_MFA && !identity.secondFactor)) return reply(403, { error: "Operación administrativa no autorizada." });
    const live = await verifyLiveFirebaseAccount({apiKey:FIREBASE_WEB_API_KEY, token:firebaseToken, uid, authTime:identity.authTime});
    if (live === "denied") return reply(401, { error: "Tu sesión ya no es válida." });
    if (live !== "allowed") return reply(503, { error: "No se pudo verificar la sesión. Inténtalo más tarde." });
    const prefixes = ["avatars/" + targetUid + "/", "covers/" + targetUid + "/", "statuses/" + targetUid + "/", targetUid + "/"];
    let removed = 0;
    for (const prefix of prefixes) {
      const paths = await listOwnedObjects(admin, prefix);
      for (let index = 0; index < paths.length; index += 1000) {
        const { error } = await admin.storage.from(BUCKET).remove(paths.slice(index, index + 1000));
        if (error) throw error;
        removed += Math.min(1000, paths.length - index);
      }
    }
    return reply(200, { success: true, removed });
  }
  // Authenticated, read-only readiness check for private status attachments.
  if (body.action === "status-privacy-capability") return reply(200, { restrictedStatuses: true, version: 1 });

  if (body.action === "view-once-capability") return reply(200, { viewOnce: true, version: 1 });

  try {
  // Group attachments are kept separate from E2EE direct-message objects.
  // Every ticket uses the caller's Firestore token; only current members can
  // upload to open legacy groups or read a specific published attachment.
  if (body.action === "create-group-upload" || body.action === "create-group-download-url") {
    const gid = body.groupId ?? "", mid = body.messageId ?? "";
    if (typeof gid !== "string" || typeof mid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(gid) || !/^[A-Za-z0-9_-]{1,128}$/.test(mid) || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return reply(400, {error:"Identificador de grupo o mensaje inválido."});
    const root = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/klkGroups/${gid}`;
    const groupResponse = await mediaFirestoreFetch(root, firebaseToken);
    if (!groupResponse.ok) return reply(403, {error:"No tienes acceso al grupo."});
    const group = (await groupResponse.json())?.fields ?? {};
    const members = group.members?.arrayValue?.values ?? [];
    if (!Array.isArray(members) || !members.some((v: {stringValue?:string}) => v.stringValue === uid) || Object.hasOwn(group,"encryptionVersion")) return reply(403, {error:"Estos adjuntos solo están disponibles para miembros de grupos compatibles."});
    if (body.action === "create-group-upload") {
      if (group.closed?.booleanValue === true) return reply(403, {error:"El grupo está cerrado."});
      if (!Number.isSafeInteger(body.size) || Number(body.size) <= 0 || Number(body.size) > MAX_FILE_BYTES) return reply(413, {error:"El archivo debe pesar entre 1 byte y 20 MB."});
      if (!allowUploadTicket(uid)) return reply(429, {error:"Demasiadas solicitudes de carga."});
      const budget = await distributedUploadBudget({enabled:DISTRIBUTED_UPLOAD_BUDGET,uid,rpc:(name:string,args:Record<string,string>)=>admin.rpc(name,args)});
      if (budget !== "allowed") return reply(budget === "denied" ? 429 : 503, {error:"No se pudo autorizar la carga."});
      const path = `groups/${gid}/${uid}/${mid}.bin`;
      // Signed upload is non-overwriting by default, and the application sends
      // a neutral content type. No arbitrary path is ever accepted.
      const {data,error} = await admin.storage.from(BUCKET).createSignedUploadUrl(path,{upsert:false});
      if (error || !data?.token) return reply(503, {error:"No se pudo preparar la carga del grupo."});
      return reply(200, {path,token:data.token});
    }
    const messageResponse = await mediaFirestoreFetch(root + "/messages/" + mid, firebaseToken);
    if (!messageResponse.ok) return reply(403, {error:"Mensaje no disponible."});
    const message = (await messageResponse.json())?.fields ?? {};
    const sender = message.uid?.stringValue;
    const path = message.attachmentStoragePath?.stringValue;
    if (message.type?.stringValue !== "attachment" || typeof sender !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(sender) || path !== `groups/${gid}/${sender}/${mid}.bin`) return reply(403, {error:"El archivo no pertenece a ese mensaje."});
    const {data,error} = await admin.storage.from(BUCKET).createSignedUrl(path,60);
    if (error || !data?.signedUrl) return reply(404, {error:"Archivo no disponible."});
    return reply(200,{signedUrl:data.signedUrl,expiresIn:60});
  }
  // Isolated version 2 pilot. Never accept a legacy path or client-supplied URL.
  if (body.action === "create-encrypted-group-upload" || body.action === "create-encrypted-group-download-url") {
    const gid = body.groupId ?? "", mid = body.messageId ?? "";
    if (typeof gid !== "string" || typeof mid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(gid) || !/^[A-Za-z0-9_-]{1,128}$/.test(mid) || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return reply(400,{error:"Identificador inválido."});
    const root = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/klkGroups/${gid}`;
    const parent = await mediaFirestoreFetch(root,firebaseToken);
    if (!parent.ok) return reply(403,{error:"No tienes acceso al grupo piloto."});
    const group = (await parent.json())?.fields ?? {};
    const members = group.members?.arrayValue?.values ?? [];
    if (group.encryptionVersion?.integerValue !== "2" || group.closed?.booleanValue === true || !Array.isArray(members) || members.length < 2 || members.length > 5 || !members.some((v:{stringValue?:string})=>v.stringValue===uid)) return reply(403,{error:"Grupo piloto no autorizado."});
    // Firestore rules evaluate the private pilot allowlist and all participants'
    // matching consents on this read. Missing marker or denied read fails closed.
    const access = await mediaFirestoreFetch(root+"/pilotAccess/ready",firebaseToken);
    if (!access.ok) return reply(403,{error:"El piloto no está habilitado o faltan verificaciones."});
    if (body.action === "create-encrypted-group-upload") {
      const consent = await mediaFirestoreFetch(root+"/pilotConsents/"+uid,firebaseToken);
      if (!consent.ok) return reply(403,{error:"Falta la verificación del dispositivo."});
      const approved = (await consent.json())?.fields?.deviceId?.stringValue;
      if (typeof body.deviceId !== "string" || !/^[A-Za-z0-9._=:-]{1,128}$/.test(body.deviceId) || approved !== body.deviceId) return reply(403,{error:"Dispositivo no verificado."});
      // AES-GCM 16-byte tag, maximum includes ciphertext overhead.
      if (!Number.isSafeInteger(body.size) || Number(body.size) <= 16 || Number(body.size) > MAX_FILE_BYTES) return reply(413,{error:"Tamaño cifrado incorrecto."});
      if (!allowUploadTicket(uid)) return reply(429,{error:"Demasiadas solicitudes de carga."});
      const budget = await distributedUploadBudget({enabled:DISTRIBUTED_UPLOAD_BUDGET,uid,rpc:(name:string,args:Record<string,string>)=>admin.rpc(name,args)});
      if (budget !== "allowed") return reply(budget === "denied" ? 429 : 503,{error:"No se pudo autorizar la carga."});
      const path = `group-e2ee/${gid}/${uid}/${mid}.bin`;
      const {data,error}=await admin.storage.from(BUCKET).createSignedUploadUrl(path,{upsert:false});
      if(error||!data?.token)return reply(503,{error:"No se pudo preparar la carga cifrada."});
      return reply(200,{path,token:data.token});
    }
    const published = await mediaFirestoreFetch(root+"/messages/"+mid,firebaseToken);
    if (!published.ok) return reply(403,{error:"Mensaje no disponible."});
    const message=(await published.json())?.fields??{}, sender=message.uid?.stringValue,path=message.attachmentStoragePath?.stringValue;
    if (message.type?.stringValue !== "encrypted" || message.encryptionVersion?.integerValue !== "1" || message.encryptedContent?.mapValue?.fields?.protocol?.stringValue !== "klk-e2ee-v1" || typeof sender !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(sender) || path !== `group-e2ee/${gid}/${sender}/${mid}.bin`) return reply(403,{error:"Archivo no vinculado al mensaje cifrado."});
    const {data,error}=await admin.storage.from(BUCKET).createSignedUrl(path,60);
    if(error||!data?.signedUrl)return reply(404,{error:"Archivo no disponible."});
    return reply(200,{signedUrl:data.signedUrl,expiresIn:60});
  }
  if (body.action === "create-upload") {
    if (!allowUploadTicket(uid)) return reply(429, { error: "Demasiadas solicitudes de carga. Inténtalo en un minuto." });
    const type = body.type;
    const size = Number(body.size);
    const mimeType = typeof body.mimeType === "string" ? body.mimeType.toLowerCase() : "";
    const isImage = type === "image" && isRasterImageMime(mimeType);
    const isAudio = type === "audio" && mimeType.startsWith("audio/");
    const isFile = type === "file" && mimeType.length > 0 && mimeType.length <= 128 && !isActiveWebMime(mimeType);
    const isAvatar = type === "avatar" && isRasterImageMime(mimeType);
    const isCover = type === "cover" && isRasterImageMime(mimeType);
    const isStatus = type === "status" && isRasterImageMime(mimeType);
    const isStatusVideo = type === "status" && mimeType.startsWith("video/");
    const isStatusAudio = type === "status-audio" && mimeType.startsWith("audio/");
    if ((!isImage && !isAudio && !isAvatar && !isCover && !isStatus && !isStatusVideo && !isStatusAudio && !isFile) || !Number.isSafeInteger(size) || size <= 0) {
      return reply(400, { error: "Tipo o tamaño de archivo no válido." });
    }
    if ((isImage && size > MAX_IMAGE_BYTES) || (isAudio && size > MAX_AUDIO_BYTES) || (isAvatar && size > MAX_AVATAR_BYTES) || (isCover && size > MAX_COVER_BYTES) || (isStatus && size > MAX_IMAGE_BYTES) || (isStatusVideo && size > MAX_STATUS_VIDEO_BYTES) || (isStatusAudio && size > MAX_AUDIO_BYTES) || (isFile && size > MAX_FILE_BYTES)) {
      return reply(413, { error: "El archivo supera el límite permitido." });
    }

    const extension = mimeType === "image/jpeg" ? "jpg"
      : mimeType === "audio/mp4" ? "m4a"
      : mimeType === "audio/webm" || mimeType === "audio/webm;codecs=opus" ? "webm"
      : mimeType.split("/")[1]?.replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
    let path: string;
    if (isAvatar) {
      path = `avatars/${uid}/${crypto.randomUUID()}.${extension}`;
    } else if (isCover) {
      path = `covers/${uid}/${crypto.randomUUID()}.${extension}`;
    } else if (isStatus || isStatusVideo || isStatusAudio) {
      path = `statuses/${uid}/${crypto.randomUUID()}.${extension}`;
    } else if (body.conversationId) {
      const members = await verifyConversationMember(body.conversationId, firebaseToken, uid);
      if (!members) return reply(403, { error: "No perteneces a esta conversación privada." });
      // All direct messages now use automatic E2EE. Manual safety-code
      // verification authenticates the contact but is not a prerequisite for upload.
      if (body.encrypted !== true) return reply(409, { error: "Esta conversación requiere archivos cifrados antes de subirlos." });
      if (type !== "file" || mimeType !== "application/octet-stream") {
        return reply(400, { error: "La solicitud de archivo cifrado no coincide con la seguridad de la conversación." });
      }
      if (body.viewOnce === true) {
        if (body.encrypted !== true || !/^[A-Za-z0-9_-]{1,128}$/.test(body.messageId ?? "")) return reply(400, { error: "Archivo de una sola vista no válido." });
        path = `once/${body.conversationId}/${uid}/${body.messageId}/${crypto.randomUUID()}.bin`;
      } else path = `dm/${body.conversationId}/${uid}/${crypto.randomUUID()}.${extension}`;
    } else {
      path = `${uid}/${crypto.randomUUID()}.${extension}`;
    }
    const budget = await distributedUploadBudget({enabled:DISTRIBUTED_UPLOAD_BUDGET,uid,rpc:(name:string,args:Record<string,string>)=>admin.rpc(name,args)});
    if (budget === "denied") return reply(429, {error:"Demasiadas solicitudes de carga. Inténtalo en un minuto."});
    if (budget === "unavailable") return reply(503, {error:"Protección de cargas temporalmente no disponible."});
    const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) {
      console.error("No se pudo crear la carga firmada:", error);
      return reply(500, { error: "No se pudo preparar la carga del archivo." });
    }
    return reply(200, { path, token: data.token, bucket: BUCKET, mimeType });
  }

  if (body.action === "open-view-once") {
    const cid = body.conversationId ?? "", mid = body.messageId ?? "";
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(cid) || !/^[A-Za-z0-9_-]{1,128}$/.test(mid)) return reply(400, { error: "Mensaje no válido." });
    if (!(await verifyConversationMember(cid, firebaseToken, uid))) return reply(403, { error: "Sin acceso al chat." });
    const root = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
    const name = `projects/${PROJECT_ID}/databases/(default)/documents/conversations/${cid}/messages/${mid}`;
    const headers = { Authorization: `Bearer ${firebaseToken}`, "Content-Type": "application/json" };
    const result = await fetch(`${root}/conversations/${cid}/messages/${mid}`, { headers });
    if (!result.ok) return reply(403, { error: "Mensaje no disponible." });
    const document = await result.json(), fields = document.fields ?? {};
    const sender = fields.uid?.stringValue, path = fields.attachmentStoragePath?.stringValue;
    if (!sender || sender === uid || fields.type?.stringValue !== "encrypted" || typeof path !== "string" || !path.startsWith(`once/${cid}/${sender}/${mid}/`) || path.split("/").length !== 5 || !/^[A-Za-z0-9-]{36}[.]bin$/.test(path.split("/")[4])) return reply(403, { error: "No puedes abrir este archivo." });
    if (fields.viewOnceOpenedAt || (fields.expiresAt?.timestampValue && Date.parse(fields.expiresAt.timestampValue) <= Date.now()) || fields.deletedFor?.arrayValue?.values?.some((v: {stringValue?: string}) => v.stringValue === uid)) return reply(410, { error: "Este archivo ya no está disponible." });
    const { data: ciphertext, error } = await admin.storage.from(BUCKET).download(path);
    if (error || !ciphertext) return reply(404, { error: "Archivo no disponible." });
    const claim = await fetch(root + ":commit", { method: "POST", headers, body: JSON.stringify({ writes: [{ transform: { document: name, fieldTransforms: [{ fieldPath: "viewOnceOpenedAt", setToServerValue: "REQUEST_TIME" }] }, currentDocument: { updateTime: document.updateTime } }] }) });
    if (!claim.ok) return reply(409, { error: "No se pudo reservar la única apertura. Comprueba si ya se abrió." });
    await admin.storage.from(BUCKET).remove([path]).catch(() => {});
    return new Response(ciphertext, { status: 200, headers: { ...corsHeaders, "Content-Type": "application/octet-stream", "Cache-Control": "no-store, private" } });
  }

  if (body.action === "create-download-url") {
    const path = typeof body.path === "string" ? body.path : "";
    if (path.startsWith("once/")) return reply(403, { error: "Este archivo solo se puede abrir una vez." });
    if (body.conversationId) {
      const members = await verifyConversationMember(body.conversationId, firebaseToken, uid);
      if (!members || !path.startsWith(`dm/${body.conversationId}/`) ||
          !/^dm\/[A-Za-z0-9_-]{1,256}\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9-]{16,64}\.[a-z0-9]{1,8}$/i.test(path) ||
          !members.some(member => path.startsWith(`dm/${body.conversationId}/${member}/`))) {
        return reply(403, { error: "No tienes permiso para acceder a este archivo privado." });
      }
    } else if (path.startsWith("avatars/")) {
      const avatarParts = path.split("/");
      if (avatarParts.length !== 3 || !/^[A-Za-z0-9_-]{1,128}$/.test(avatarParts[1]) ||
          !/^[A-Za-z0-9-]{16,64}\.[a-z0-9]{1,8}$/i.test(avatarParts[2])) {
        return reply(403, { error: "Ruta de foto de perfil no válida." });
      }
      if (!(await verifyPublicProfileVisible(avatarParts[1], firebaseToken, uid))) {
        return reply(403, { error: "Este perfil no está visible para otros miembros." });
      }
    } else if (path.startsWith("covers/")) {
      const coverMatch = path.match(/^covers\/([A-Za-z0-9_-]{1,128})\/[A-Za-z0-9-]{16,64}\.[a-z0-9]{1,8}$/i);
      if (!coverMatch) return reply(403, { error: "Ruta de foto de portada no válida." });
      if (!(await verifyPublicProfileVisible(coverMatch[1], firebaseToken, uid))) {
        return reply(403, { error: "Este perfil no está visible para otros miembros." });
      }
    } else if (path.startsWith("statuses/")) {
      const statusMatch = path.match(/^statuses\/([A-Za-z0-9_-]{1,128})\/[A-Za-z0-9-]{16,64}\.[a-z0-9]{1,8}$/i);
      const statusId = typeof body.statusId === "string" ? body.statusId : "";
      if (!statusMatch || !statusId) return reply(403, { error: "Ruta o estado no válido." });
      if (!(await verifyStatusVisible(statusId, firebaseToken, statusMatch[1], path))) {
        return reply(403, { error: "Este archivo no pertenece a un estado visible y vigente." });
      }
    } else if (path.split("/")[0] !== uid || !/^[^/]{1,128}\/[A-Za-z0-9-]{16,64}\.[a-z0-9]{1,8}$/i.test(path)) {
      return reply(403, { error: "Ruta de archivo no válida o sin permiso." });
    }
    const expiresIn = path.startsWith("statuses/") ? 5 * 60 : 60 * 60;
    const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, expiresIn);
    if (error || !data?.signedUrl) {
      console.error("No se pudo crear la URL de lectura:", error);
      return reply(404, { error: "No se encontró el archivo solicitado." });
    }
    return reply(200, { signedUrl: data.signedUrl, expiresIn });
  }

  return reply(400, { error: "Acción no reconocida." });
  } catch (error) {
    if (error instanceof FirestoreQuotaError) return reply(503, { error: "Firebase alcanzó su límite temporal de consultas.", code: "FIRESTORE_QUOTA" });
    console.error("Media request failed:", error instanceof Error ? error.name : "UnknownError");
    return reply(503, { error: "No se pudo completar la operación multimedia." });
  }
});
