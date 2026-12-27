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
