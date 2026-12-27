// Bounds allocation even when Content-Length is absent or false.
export async function readJsonObject(request, maxBytes) {
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
    throw new RangeError("Request too large");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new TypeError("Missing request body");
  let total = 0;
  const chunks = [];
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new RangeError("Request too large");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const body = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(bytes));
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new TypeError("Expected JSON object");
  return body;
}

// Firebase ID tokens have mandatory time claims and are signed using RS256.
export function firebaseJwtOptions(projectId) {
  return {
    issuer: "https://securetoken.google.com/" + projectId,
    audience: projectId,
    algorithms: ["RS256"],
    requiredClaims: ["sub", "iat", "exp", "auth_time"],
  };
}
export function recentFirebaseAuth(authTime, nowSeconds=Math.floor(Date.now()/1000)) {
  return Number.isSafeInteger(authTime) && authTime > 0 && authTime >= nowSeconds-300 && authTime <= nowSeconds+60;
}
export function validFirebaseUid(uid) {
  return typeof uid === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(uid);
}

// Best-effort in-memory abuse guard, not a distributed quota. Fail closed when
// the bounded table is full; expired entries are reclaimed before admission.
export function createRateGuard({limit, windowMs, capacity=10000, now=Date.now}) {
  const entries = new Map();
  return key => {
    const time = now();
    let entry = entries.get(key);
    if (entry && entry.until <= time) { entries.delete(key); entry = undefined; }
    if (entry) {
      if (entry.count >= limit) return false;
      entry.count++;
      return true;
    }
    if (entries.size >= capacity) {
      for (const [id, item] of entries) if (item.until <= time) entries.delete(id);
      if (entries.size >= capacity) return false;
    }
    entries.set(key, {count:1, until:time+windowMs});
    return true;
  };
}

// Only raster images may be rendered in profiles/statuses. Never accept SVG
// or other active web documents as an image; encrypted chat files stay opaque.
export function isRasterImageMime(value) {
  return typeof value === "string" &&
    /^image\/(?:jpeg|jpg|png|webp|gif|avif|heic|heif|bmp|x-ms-bmp|tiff|x-icon|vnd\.microsoft\.icon)$/i.test(value);
}
export function isActiveWebMime(value) {
  const mime = typeof value === "string" ? value.split(";")[0].trim().toLowerCase() : "";
  return mime === "image/svg+xml" || mime === "text/html" ||
    mime === "application/xhtml+xml" || mime === "text/xml" ||
    mime === "application/xml" || /(?:javascript|ecmascript)$/.test(mime);
}

// The switch is server-side only. When enabled, an unavailable database must
// not silently fall back to a per-instance limit.
export async function distributedUploadBudget({enabled,uid,rpc}) {
  if (!enabled) return "allowed";
  if (!validFirebaseUid(uid)) return "denied";
  try {
    const {data,error}=await rpc("klk_consume_request_budget",{p_uid:uid,p_operation:"media-upload"});
    return error || typeof data !== "boolean" ? "unavailable" : data ? "allowed" : "denied";
  } catch { return "unavailable"; }
}
