import { memberAccess } from "../_shared/member-access.mjs";
import { createClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5";

const PROJECT_ID = Deno.env.get("FIREBASE_PROJECT_ID") ?? "klk-familia";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
let SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
try {
  const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
  SERVICE_ROLE_KEY = SERVICE_ROLE_KEY || secretKeys.default || "";
} catch {
  // Older projects may expose only the legacy service-role environment variable.
}
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_DEVICE_KEY_BYTES = 16 * 1024;
const MAX_ONE_TIME_KEYS = 100;
const MAX_PENDING_INBOX = 500;
const MAX_ACTIVE_DEVICES = 10;
const MAX_INBOX_BATCH = 50;
const MAX_CIPHERTEXT_BYTES = 64 * 1024;
const firebaseKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

type JsonRecord = Record<string, any>;
type AuthenticatedUser = { uid: string; token: string };

function reply(status: number, body: JsonRecord) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validUid(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(value);
}

function validDeviceId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9._=:-]{1,128}$/.test(value);
}

function validScope(scopeType: unknown, scopeId: unknown): scopeType is "dm" | "group" {
  if (scopeType === "dm") {
    return typeof scopeId === "string" && /^[A-Za-z0-9_-]{1,256}$/.test(scopeId);
  }
  if (scopeType === "group") {
    return typeof scopeId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(scopeId);
  }
  return false;
}

async function verifyFirebaseUser(request: Request): Promise<AuthenticatedUser | null> {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token || !PROJECT_ID) return null;

  try {
    const { payload } = await jwtVerify(token, firebaseKeys, {
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
      audience: PROJECT_ID,
    });
    if (typeof payload.sub !== "string" || !validUid(payload.sub)) return null;
    return { uid: payload.sub, token };
  } catch {
    return null;
  }
}

async function readBody(request: Request): Promise<JsonRecord | null> {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return null;
  try {
    const parsed = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function createAdmin() {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

class ScopeCheckError extends Error {
  constructor(public readonly status: number, message: string, public readonly quota = false) { super(message); }
}

async function verifyScopeWith(fetchScope: () => Promise<Response>, wait: (ms: number) => Promise<void>, uid: string, maxMembers: number): Promise<string[] | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response;
    try {
      response = await fetchScope();
    } catch {
      if (attempt < 2) { await wait(150 * (attempt + 1)); continue; }
      throw new ScopeCheckError(503, "No se pudo verificar el chat. Intenta nuevamente.");
    }
    if (response.status === 403) return null;
    if (response.status === 401) throw new ScopeCheckError(401, "La sesión de Firebase necesita actualizarse.");
    if (!response.ok) {
      // Log only the HTTP code and Google's machine-readable error status, never tokens, IDs or document content.
      const details = await response.json().catch(() => ({}));
      const rawStatus = details?.error?.status;
      const googleStatus = typeof rawStatus === "string" && /^[A-Z_]{1,40}$/.test(rawStatus) ? rawStatus : "UNKNOWN";
      console.warn("Firestore scope upstream:", response.status, googleStatus);
      if (googleStatus === "RESOURCE_EXHAUSTED" || response.status === 429) {
        throw new ScopeCheckError(503, "Firebase alcanzó un límite de consultas. Intenta más tarde.", true);
      }
      const retryable = response.status === 404 || response.status === 408 || response.status >= 500;
      if (retryable && attempt < 2) { await wait(150 * (attempt + 1)); continue; }
      throw new ScopeCheckError(503, "No se pudo sincronizar la conversación. Intenta nuevamente.");
    }
    let document: any;
    try { document = await response.json(); }
    catch {
      if (attempt < 2) { await wait(150 * (attempt + 1)); continue; }
      throw new ScopeCheckError(503, "No se pudo verificar el chat. Intenta nuevamente.");
    }
    const values = document?.fields?.members?.arrayValue?.values;
    if (!Array.isArray(values)) throw new ScopeCheckError(503, "No se pudo verificar la lista de participantes.");
    const members = values.map((value: any) => value?.stringValue);
    if (members.some((value: unknown) => !validUid(value)) || members.length < 2 ||
        members.length > maxMembers || !members.includes(uid) ||
        new Set(members).size !== members.length) return null;
    return members;
  }
  throw new ScopeCheckError(503, "No se pudo verificar el chat. Intenta nuevamente.");
}

// Coalesce only live checks for the exact authenticated token and conversation.
// Never cache completed authorization decisions or bypass Firestore rules.
const scopeChecksInFlight = new Map<string, Promise<string[] | null>>();
const scopeQuotaUntil = new Map<string, number>();
const SCOPE_QUOTA_PAUSE_MS = 30_000;
const MAX_SCOPE_TRACKED = 512;
const INBOX_SCOPE_CONCURRENCY = 8;

async function verifyScope(
  scopeType: "dm" | "group",
  scopeId: string,
  user: AuthenticatedUser,
): Promise<string[] | null> {
  const now = Date.now();
  const pausedUntil = scopeQuotaUntil.get(user.uid) ?? 0;
  if (pausedUntil > now) {
    throw new ScopeCheckError(503, "Firebase alcanzó un límite de consultas. Intenta más tarde.", true);
  }
  if (pausedUntil) scopeQuotaUntil.delete(user.uid);
  const key = JSON.stringify([user.uid, user.token, scopeType, scopeId]);
  const existing = scopeChecksInFlight.get(key);
  if (existing) return existing;
  const collection = scopeType === "dm" ? "conversations" : "klkGroups";
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collection}/${encodeURIComponent(scopeId)}`;
  // Always use the caller\'s Firebase token; never bypass Firestore rules.
  const pending = verifyScopeWith(
    () => fetch(url, { headers: { Authorization: `Bearer ${user.token}` }, signal: AbortSignal.timeout(4000) }),
    (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    user.uid,
    scopeType === "dm" ? 2 : 50,
  ).catch((error) => {
    if (error instanceof ScopeCheckError && error.quota) {
      for (const [uid, until] of scopeQuotaUntil) {
        if (until <= Date.now()) scopeQuotaUntil.delete(uid);
      }
      if (scopeQuotaUntil.size < MAX_SCOPE_TRACKED || scopeQuotaUntil.has(user.uid)) {
        scopeQuotaUntil.set(user.uid, Date.now() + SCOPE_QUOTA_PAUSE_MS);
      }
    }
    throw error;
  });
  if (scopeChecksInFlight.size < MAX_SCOPE_TRACKED) scopeChecksInFlight.set(key, pending);
  try { return await pending; }
  finally {
    if (scopeChecksInFlight.get(key) === pending) scopeChecksInFlight.delete(key);
  }
}

async function activeDevice(admin: ReturnType<typeof createAdmin>, uid: string, deviceId: string) {
  return await admin.from("e2ee_devices")
    .select("user_id,device_id,device_keys,curve25519_key,ed25519_key,revoked_at")
    .eq("user_id", uid)
    .eq("device_id", deviceId)
    .is("revoked_at", null)
    .maybeSingle();
}

function matrixUserId(uid: string): string {
  const localpart = Array.from(new TextEncoder().encode(uid), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return "@klk_"+localpart+":klk.local";
}

function validateDeviceKeys(uid: string, deviceId: string, value: unknown): value is JsonRecord {
  if (!isRecord(value) || value.user_id !== matrixUserId(uid) || value.device_id !== deviceId) return false;
  if (!Array.isArray(value.algorithms) ||
      !value.algorithms.includes("m.olm.v1.curve25519-aes-sha2") ||
      !value.algorithms.includes("m.megolm.v1.aes-sha2")) return false;
  if (!isRecord(value.keys) || !isRecord(value.signatures)) return false;

  const curve = value.keys[`curve25519:${deviceId}`];
  const ed = value.keys[`ed25519:${deviceId}`];
  const signature = value.signatures[matrixUserId(uid)]?.[`ed25519:${deviceId}`];
  return typeof curve === "string" && curve.length > 0 && curve.length <= 128 &&
    typeof ed === "string" && ed.length > 0 && ed.length <= 128 &&
    typeof signature === "string" && signature.length > 0 && signature.length <= 1024;
}

function validateSignedOneTimeKey(uid: string, deviceId: string, keyId: string, value: unknown): value is JsonRecord {
  if (!/^signed_curve25519:[A-Za-z0-9._=:-]{1,128}$/.test(keyId) || !isRecord(value) || value.fallback === true) return false;
  if (typeof value.key !== "string" || value.key.length < 1 || value.key.length > 256) return false;
  const signature = value.signatures?.[matrixUserId(uid)]?.[`ed25519:${deviceId}`];
  return typeof signature === "string" && signature.length > 0 && signature.length <= 1024;
}

function validateSignedFallbackKey(uid: string, deviceId: string, keyId: unknown, value: unknown): keyId is string {
  if (typeof keyId !== "string" || !/^signed_curve25519:[A-Za-z0-9._=:-]{1,128}$/.test(keyId) || !isRecord(value)) return false;
  if (value.fallback !== true || typeof value.key !== "string" || value.key.length < 1 || value.key.length > 256) return false;
  const signature = value.signatures?.[matrixUserId(uid)]?.[`ed25519:${deviceId}`];
  return typeof signature === "string" && signature.length > 0 && signature.length <= 1024;
}

function validEncryptedToDeviceContent(value: unknown): value is JsonRecord {
  if (!isRecord(value) || value.algorithm !== "m.olm.v1.curve25519-aes-sha2") return false;
  if (typeof value.sender_key !== "string" || value.sender_key.length < 1 || value.sender_key.length > 128) return false;
  if (!isRecord(value.ciphertext) || Object.keys(value.ciphertext).length < 1 ||
      Object.keys(value.ciphertext).length > 4) return false;
  return Object.values(value.ciphertext).every((item) =>
    isRecord(item) && (item.type === 0 || item.type === 1) &&
    typeof item.body === "string" && item.body.length > 0 && item.body.length <= 48 * 1024
  );
}

async function handleAction(admin: ReturnType<typeof createAdmin>, user: AuthenticatedUser, body: JsonRecord) {
  const action = body.action;

  if (action === "register-device") {
    const deviceId = body.deviceId;
    const deviceKeys = body.deviceKeys;
    if (!validDeviceId(deviceId) || !validateDeviceKeys(user.uid, deviceId, deviceKeys) ||
        JSON.stringify(deviceKeys).length > MAX_DEVICE_KEY_BYTES) {
      return reply(400, { error: "Identidad pública del dispositivo no válida." });
    }

    const existing = await admin.from("e2ee_devices")
      .select("device_keys,curve25519_key,ed25519_key,revoked_at")
      .eq("user_id", user.uid)
      .eq("device_id", deviceId)
      .maybeSingle();
    if (existing.error) return reply(503, { error: "No se pudo consultar el registro de dispositivos." });
    if (existing.data?.revoked_at) {
      return reply(409, { error: "Este dispositivo fue revocado; crea un identificador de dispositivo nuevo." });
    }

    if (!existing.data) {
      const { count, error: deviceCountError } = await admin.from("e2ee_devices")
        .select("device_id", { count: "exact", head: true })
        .eq("user_id", user.uid)
        .is("revoked_at", null);
      if (deviceCountError) return reply(503, { error: "No se pudo comprobar el límite de dispositivos." });
      if ((count ?? 0) >= MAX_ACTIVE_DEVICES) {
        return reply(429, { error: "Alcanzaste el límite de dispositivos activos para esta cuenta." });
      }
    }

    const curve = deviceKeys.keys[`curve25519:${deviceId}`];
    const ed = deviceKeys.keys[`ed25519:${deviceId}`];
    if (existing.data &&
        (existing.data.curve25519_key !== curve || existing.data.ed25519_key !== ed)) {
      return reply(409, { error: "El identificador ya pertenece a otras claves. No se reemplazó la identidad." });
    }

    const result = existing.data
      ? await admin.from("e2ee_devices").update({
          device_keys: deviceKeys,
          last_seen_at: new Date().toISOString(),
        }).eq("user_id", user.uid).eq("device_id", deviceId)
      : await admin.from("e2ee_devices").insert({
          user_id: user.uid,
          device_id: deviceId,
          device_keys: deviceKeys,
          curve25519_key: curve,
          ed25519_key: ed,
        });
    if (result.error) return reply(503, { error: "No se pudo publicar la clave pública del dispositivo." });
    return reply(200, { ok: true });
  }

  if (action === "list-device-keys") {
    if (!validScope(body.scopeType, body.scopeId)) return reply(400, { error: "Conversación o grupo no válido." });
    const members = await verifyScope(body.scopeType, body.scopeId, user);
    if (!members) return reply(403, { error: "No perteneces a esta conversación o grupo." });

    const { data, error } = await admin.from("e2ee_devices")
      .select("user_id,device_id,device_keys")
      .in("user_id", members)
      .is("revoked_at", null)
      .order("user_id")
      .order("device_id");
    if (error) return reply(503, { error: "No se pudieron consultar las claves públicas." });

    const deviceKeys: JsonRecord = {};
    for (const row of data ?? []) {
      deviceKeys[row.user_id] ??= {};
      deviceKeys[row.user_id][row.device_id] = row.device_keys;
    }
    return reply(200, { device_keys: deviceKeys, member_uids: members, failures: {} });
  }

  if (action === "upload-one-time-keys") {
    const deviceId = body.deviceId;
    const keys = body.oneTimeKeys;
    if (!validDeviceId(deviceId) || !isRecord(keys)) return reply(400, { error: "Claves de un solo uso no válidas." });
    const entries = Object.entries(keys);
    if (entries.length < 1 || entries.length > MAX_ONE_TIME_KEYS ||
        entries.some(([keyId, key]) => !validateSignedOneTimeKey(user.uid, deviceId, keyId, key))) {
      return reply(400, { error: "El lote de claves de un solo uso no es válido." });
    }

    const { data: device, error: deviceError } = await activeDevice(admin, user.uid, deviceId);
    if (deviceError || !device) return reply(409, { error: "Registra primero las claves firmadas de este dispositivo." });
    const { count: currentKeyCount, error: currentKeyCountError } = await admin.from("e2ee_one_time_keys")
      .select("key_id", { count: "exact", head: true })
      .eq("user_id", user.uid)
      .eq("device_id", deviceId)
      .is("claimed_at", null);
    if (currentKeyCountError) return reply(503, { error: "No se pudo comprobar el límite de claves." });
    if ((currentKeyCount ?? 0) + entries.length > 500) {
      return reply(429, { error: "Este dispositivo ya tiene el máximo de claves pendientes." });
    }
    const rows = entries.map(([keyId, key]) => ({
      user_id: user.uid,
      device_id: deviceId,
      key_id: keyId,
      key_data: key,
    }));
    const { error } = await admin.from("e2ee_one_time_keys")
      .upsert(rows, { onConflict: "user_id,device_id,key_id", ignoreDuplicates: true });
    if (error) return reply(503, { error: "No se pudieron publicar las claves de un solo uso." });
    const { count, error: countError } = await admin.from("e2ee_one_time_keys")
      .select("key_id", { count: "exact", head: true })
      .eq("user_id", user.uid)
      .eq("device_id", deviceId)
      .is("claimed_at", null);
    if (countError) return reply(503, { error: "No se pudo consultar el saldo de claves." });
    return reply(200, { one_time_key_counts: { signed_curve25519: count ?? 0 } });
  }

  if (action === "get-key-counts") {
    const deviceId = body.deviceId;
    if (!validDeviceId(deviceId)) return reply(400, { error: "Identificador de dispositivo no válido." });
    const { data: device, error: deviceError } = await activeDevice(admin, user.uid, deviceId);
    if (deviceError || !device) return reply(409, { error: "El dispositivo no está activo." });

    const [keys, fallback] = await Promise.all([
      admin.from("e2ee_one_time_keys").select("key_id", { count: "exact", head: true })
        .eq("user_id", user.uid).eq("device_id", deviceId).is("claimed_at", null),
      admin.from("e2ee_fallback_keys").select("used_at")
        .eq("user_id", user.uid).eq("device_id", deviceId).maybeSingle(),
    ]);
    if (keys.error || fallback.error) return reply(503, { error: "No se pudieron consultar los indicadores de claves." });
    const unusedFallbackKeyTypes = fallback.data && !fallback.data.used_at ? ["signed_curve25519"] : [];
    return reply(200, {
      one_time_key_counts: { signed_curve25519: keys.count ?? 0 },
      unused_fallback_key_types: unusedFallbackKeyTypes,
    });
  }

  if (action === "upload-fallback-key") {
    const deviceId = body.deviceId;
    const keyId = body.keyId;
    const keyData = body.keyData;
    if (!validDeviceId(deviceId) || !validateSignedFallbackKey(user.uid, deviceId, keyId, keyData)) {
      return reply(400, { error: "La clave alternativa firmada no es válida." });
    }
    const { data: device, error: deviceError } = await activeDevice(admin, user.uid, deviceId);
    if (deviceError || !device) return reply(409, { error: "Registra primero las claves firmadas de este dispositivo." });

    const { error } = await admin.from("e2ee_fallback_keys").upsert({
      user_id: user.uid,
      device_id: deviceId,
      key_id: keyId,
      key_data: keyData,
      published_at: new Date().toISOString(),
      used_at: null,
    }, { onConflict: "user_id,device_id" });
    if (error) return reply(503, { error: "No se pudo publicar la clave alternativa." });
    return reply(200, { ok: true });
  }

  if (action === "claim-one-time-key") {
    const scopeType = body.scopeType;
    const scopeId = body.scopeId;
    const ownerUid = body.ownerUid;
    const deviceId = body.deviceId;
    const claimingDeviceId = body.claimingDeviceId;
    if (!validScope(scopeType, scopeId) || !validUid(ownerUid) ||
        !validDeviceId(deviceId) || !validDeviceId(claimingDeviceId)) {
      return reply(400, { error: "Solicitud de clave no válida." });
    }
    const members = await verifyScope(scopeType, scopeId, user);
    if (!members || !members.includes(ownerUid)) return reply(403, { error: "Ese miembro no pertenece a la conversación." });

    const { data: target, error: targetError } = await activeDevice(admin, ownerUid, deviceId);
    if (targetError || !target) return reply(404, { error: "El dispositivo no está registrado o fue revocado." });
    const { data: claimingDevice, error: claimingDeviceError } = await activeDevice(admin, user.uid, claimingDeviceId);
    if (claimingDeviceError || !claimingDevice) {
      return reply(409, { error: "Registra primero el dispositivo que solicita la clave." });
    }

    const { data: claimed, error } = await admin.rpc("claim_e2ee_one_time_key", {
      p_owner_uid: ownerUid,
      p_device_id: deviceId,
      p_claiming_uid: user.uid,
      p_claiming_device_id: claimingDeviceId,
    });
    if (error) return reply(503, { error: "No se pudo reclamar una clave de sesión." });
    if (claimed?.rate_limited === true) return reply(429, { error: "Se alcanzó el límite temporal de solicitudes de claves." });
    if (!claimed) return reply(404, { error: "No quedan claves de un solo uso ni clave alternativa para ese dispositivo." });

    return reply(200, {
      one_time_key: {
        user_id: ownerUid,
        device_id: deviceId,
        key_id: claimed.key_id,
        key_data: claimed.key_data,
        fallback_used: claimed.fallback_used === true,
      },
    });
  }

  if (action === "send-to-device") {
    const scopeType = body.scopeType;
    const scopeId = body.scopeId;
    const senderDeviceId = body.senderDeviceId;
    const recipientUid = body.recipientUid;
    const recipientDeviceId = body.recipientDeviceId;
    const transactionId = body.transactionId;
    const eventType = body.eventType;
    const encryptedContent = body.encryptedContent;

    if (!validScope(scopeType, scopeId) || !validDeviceId(senderDeviceId) ||
        !validUid(recipientUid) || !validDeviceId(recipientDeviceId) ||
        typeof transactionId !== "string" || !/^[-A-Za-z0-9_:.]{1,128}$/.test(transactionId) ||
        eventType !== "m.room.encrypted" || !validEncryptedToDeviceContent(encryptedContent) ||
        JSON.stringify(encryptedContent).length > MAX_CIPHERTEXT_BYTES) {
      return reply(400, { error: "Solo se aceptan sobres Olm cifrados y válidos." });
    }

    const members = await verifyScope(scopeType, scopeId, user);
    if (!members || !members.includes(recipientUid)) {
      return reply(403, { error: "El destinatario no pertenece a esta conversación o grupo." });
    }
    const { data: sender, error: senderError } = await activeDevice(admin, user.uid, senderDeviceId);
    const { data: recipient, error: recipientError } = await activeDevice(admin, recipientUid, recipientDeviceId);
    if (senderError || !sender) return reply(409, { error: "El dispositivo remitente no está activo." });
    if (recipientError || !recipient) return reply(404, { error: "El dispositivo destinatario no está activo." });
    if (encryptedContent.sender_key !== sender.curve25519_key ||
        !Object.hasOwn(encryptedContent.ciphertext, recipient.curve25519_key)) {
      return reply(400, { error: "El sobre no coincide con las claves públicas de los dispositivos." });
    }

    const pending = await admin.from("e2ee_inbox").select("id", { count: "exact", head: true })
      .eq("recipient_uid", recipientUid)
      .eq("recipient_device_id", recipientDeviceId)
      .is("acknowledged_at", null)
      .gt("expires_at", new Date().toISOString());
    if (pending.error) return reply(503, { error: "No se pudo comprobar la cola de entrega." });
    if ((pending.count ?? 0) >= MAX_PENDING_INBOX) return reply(429, { error: "La bandeja de claves del dispositivo está llena." });

    const { error } = await admin.from("e2ee_inbox").upsert({
      scope_type: scopeType,
      scope_id: scopeId,
      sender_uid: user.uid,
      sender_device_id: senderDeviceId,
      recipient_uid: recipientUid,
      recipient_device_id: recipientDeviceId,
      transaction_id: transactionId,
      event_type: eventType,
      encrypted_content: encryptedContent,
    }, {
      onConflict: "sender_uid,sender_device_id,transaction_id,recipient_uid,recipient_device_id",
      ignoreDuplicates: true,
    });
    if (error) return reply(503, { error: "No se pudo entregar el sobre cifrado." });
    return reply(200, { ok: true });
  }

  if (action === "poll-inbox") {
    const deviceId = body.deviceId;
    const limit = Number.isInteger(body.limit) ? Math.max(1, Math.min(100, body.limit)) : 50;
    if (!validDeviceId(deviceId)) return reply(400, { error: "Identificador de dispositivo no válido." });
    const { data: device, error: deviceError } = await activeDevice(admin, user.uid, deviceId);
    if (deviceError || !device) return reply(409, { error: "El dispositivo no está activo." });

    const { data, error } = await admin.from("e2ee_inbox")
      .select("id,scope_type,scope_id,sender_uid,sender_device_id,transaction_id,event_type,encrypted_content,created_at")
      .eq("recipient_uid", user.uid)
      .eq("recipient_device_id", deviceId)
      .is("acknowledged_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: true })
      .limit(limit);
    if (error) return reply(503, { error: "No se pudieron recibir los sobres pendientes." });
    const events = data ?? [];
    const scopeMap = new Map<string, { scopeType: "dm" | "group"; scopeId: string }>();
    for (const event of events) {
      if ((event.scope_type === "dm" || event.scope_type === "group") &&
          typeof event.scope_id === "string") {
        const key = event.scope_type + ":" + event.scope_id;
        scopeMap.set(key, { scopeType: event.scope_type, scopeId: event.scope_id });
      }
    }
    const scopes = [...scopeMap.values()];
    const checks: { key: string; state: string }[] = [];
    // Avoid a burst of up to 100 Firestore document reads from one inbox poll.
    for (let offset = 0; offset < scopes.length; offset += INBOX_SCOPE_CONCURRENCY) {
      const batch = await Promise.all(scopes.slice(offset, offset + INBOX_SCOPE_CONCURRENCY).map(async (scope) => {
      const key = scope.scopeType + ":" + scope.scopeId;
      try {
        const members = await verifyScope(scope.scopeType, scope.scopeId, user);
        return { key, state: members ? "allowed" : "denied" };
      } catch (error) {
        if (!(error instanceof ScopeCheckError)) throw error;
        // A transient failure is not proof of lost membership. Preserve pending keys.
        return { key, state: "deferred" };
      }
      }));
      checks.push(...batch);
    }
    const allowedScopes = new Set(checks.filter((check) => check.state === "allowed").map((check) => check.key));
    const deniedScopes = new Set(checks.filter((check) => check.state === "denied").map((check) => check.key));
    const allowedEvents = events.filter((event) => allowedScopes.has(event.scope_type + ":" + event.scope_id));
    const staleIds = events.filter((event) => deniedScopes.has(event.scope_type + ":" + event.scope_id)).map((event) => event.id);
    if (staleIds.length) {
      await admin.from("e2ee_inbox").delete()
        .eq("recipient_uid", user.uid)
        .eq("recipient_device_id", deviceId)
        .in("id", staleIds);
    }
    return reply(200, { events: allowedEvents });
  }

  if (action === "ack-inbox") {
    const deviceId = body.deviceId;
    const ids = body.ids;
    if (!validDeviceId(deviceId) || !Array.isArray(ids) || ids.length < 1 ||
        ids.length > 100 || ids.some((id) => typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id))) {
      return reply(400, { error: "Confirmación de entrega no válida." });
    }
    const { data: device, error: deviceError } = await activeDevice(admin, user.uid, deviceId);
    if (deviceError || !device) return reply(409, { error: "El dispositivo no está activo." });

    const { data, error } = await admin.from("e2ee_inbox").update({ acknowledged_at: new Date().toISOString() })
      .eq("recipient_uid", user.uid)
      .eq("recipient_device_id", deviceId)
      .in("id", ids)
      .is("acknowledged_at", null)
      .select("id");
    if (error) return reply(503, { error: "No se pudo confirmar la recepción del sobre." });
    return reply(200, { acknowledged: (data ?? []).length });
  }

  if (action === "revoke-device") {
    const deviceId = body.deviceId;
    if (!validDeviceId(deviceId)) return reply(400, { error: "Identificador de dispositivo no válido." });
    const { data, error } = await admin.from("e2ee_devices")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", user.uid)
      .eq("device_id", deviceId)
      .is("revoked_at", null)
      .select("device_id")
      .maybeSingle();
    if (error) return reply(503, { error: "No se pudo revocar el dispositivo." });
    if (!data) return reply(404, { error: "El dispositivo no existe o ya fue revocado." });
    await Promise.all([
      admin.from("e2ee_one_time_keys").delete().eq("user_id", user.uid).eq("device_id", deviceId),
      admin.from("e2ee_fallback_keys").delete().eq("user_id", user.uid).eq("device_id", deviceId),
      admin.from("e2ee_inbox").delete().eq("recipient_uid", user.uid).eq("recipient_device_id", deviceId),
    ]);
    return reply(200, { ok: true });
  }

  return reply(400, { error: "Acción no reconocida." });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return reply(405, { error: "Método no permitido." });
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !PROJECT_ID) {
    return reply(503, { error: "El transporte de claves no está configurado." });
  }

  const user = await verifyFirebaseUser(request);
  if (!user) return reply(401, { error: "Sesión de Firebase no válida." });
  const body = await readBody(request);
  if (!body) return reply(400, { error: "Solicitud inválida o demasiado grande." });
  // Allow authenticated owner-scoped device revocation even during account closure.
  if (body.action !== "revoke-device") {
    const access = await memberAccess({projectId:PROJECT_ID,uid:user.uid,token:user.token});
    if (access !== 200) return reply(access, {error:"No se pudo autorizar el transporte de claves."});
  }

  const admin = createAdmin();
  const { error: pruneError } = await admin.rpc("prune_e2ee_key_transport");
  if (pruneError) return reply(503, { error: "El almacén seguro no está preparado." });

  try {
    return await handleAction(admin, user, body);
  } catch (error) {
    if (error instanceof ScopeCheckError) {
      console.warn("E2EE scope verification temporarily unavailable:", error.status);
      return reply(error.status, { error: error.message });
    }
    console.error("E2EE key transport request failed:", String(error));
    return reply(500, { error: "No se pudo completar la operación de transporte." });
  }
});
