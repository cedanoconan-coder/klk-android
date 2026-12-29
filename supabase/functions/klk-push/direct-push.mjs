// Candidate direct-message notification guard. No plaintext or device token
// is used in the reservation identity or written to the reservation.
const UID = /^[A-Za-z0-9_-]{1,128}$/;
const validUid = value => typeof value === "string" && UID.test(value);
export const DIRECT_PUSH_MAX_AGE_MS = 86400000;
export const DIRECT_PUSH_RESERVATION_TTL_MS = 2 * DIRECT_PUSH_MAX_AGE_MS;

export function directPushRecipient(conversation, message, senderUid, now) {
  if (!validUid(senderUid) || !Number.isFinite(now)) return null;
  const f = conversation?.fields;
  const m = message?.fields;
  const values = f?.members?.arrayValue?.values;
  if (!m || !Array.isArray(values) || values.length !== 2) return null;
  const members = values.map(value => value?.stringValue);
  if (!members.every(validUid) || new Set(members).size !== 2 || !members.includes(senderUid) ||
      m.uid?.stringValue !== senderUid) return null;
  const created = Date.parse(m.createdAt?.timestampValue ?? "");
  if (!Number.isFinite(created) || created > now + 10000 || now - created > DIRECT_PUSH_MAX_AGE_MS) return null;
  // A disappearing message that already expired must not trigger a new notice.
  if (Object.hasOwn(m, "expiresAt")) {
    const expiry = Date.parse(m.expiresAt?.timestampValue ?? "");
    if (!Number.isFinite(expiry) || expiry <= now) return null;
  }
  return members.find(uid => uid !== senderUid) ?? null;
}

export async function directPushMarkerId(conversationId, messageId) {
  if (typeof conversationId !== "string" || !/^[A-Za-z0-9_-]{10,140}$/.test(conversationId) ||
      typeof messageId !== "string" || !/^[A-Za-z0-9_-]{1,150}$/.test(messageId)) {
    throw new Error("Invalid direct notification identity");
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([conversationId,messageId])));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,"0")).join("");
}
