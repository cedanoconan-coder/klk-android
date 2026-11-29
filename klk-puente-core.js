(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KlkPuenteCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const allowedTypes = new Set(["text", "sticker", "location", "image", "audio", "file"]);
  const allowedDataKeys = new Set(["type", "text", "storagePath", "conversationId", "mimeType", "fileName", "size", "duration", "latitude", "longitude", "email", "uid", "displayName", "createdAt", "expiresAt", "replyTo"]);
  function conversationIdFor(a, b) { return [String(a), String(b)].sort().join("__"); }
  function createEnvelope({ id, conversationId, uid, toUid, data, createdAt }) {
    if (!id || !conversationId || !uid || !toUid || !data || !allowedTypes.has(data.type)) throw new Error("Mensaje KLK Puente incompleto.");
    if (conversationId !== conversationIdFor(uid, toUid)) throw new Error("La conversación no corresponde a sus participantes.");
    const timestamp = Number(createdAt || Date.now());
    if (!Number.isFinite(timestamp)) throw new Error("La fecha del mensaje no es válida.");
    return { kind: "message", id: String(id), conversationId, uid: String(uid), toUid: String(toUid), createdAt: timestamp, data: { ...data, uid: String(uid), createdAt: timestamp } };
  }
  function validateEnvelope(envelope, currentUid, peerUid) {
    if (!envelope || envelope.kind !== "message" || typeof envelope.id !== "string" || !envelope.id || envelope.id.length > 128) return false;
    if (!envelope.uid || !envelope.toUid || !allowedTypes.has(envelope.data && envelope.data.type)) return false;
    if (envelope.uid !== peerUid || envelope.toUid !== currentUid) return false;
    if (envelope.conversationId !== conversationIdFor(envelope.uid, envelope.toUid)) return false;
    if (Object.keys(envelope.data).some(key => !allowedDataKeys.has(key))) return false;
    if (!Number.isFinite(Number(envelope.createdAt))) return false;
    if (Number.isFinite(envelope.data.expiresAt) && Number(envelope.data.expiresAt) <= Date.now()) return false;
    try { if (new TextEncoder().encode(JSON.stringify(envelope)).byteLength > 24000) return false; } catch (_) { return false; }
    return true;
  }
  function mergeMessages(serverMessages, localMessages) {
    const byId = new Map();
    for (const item of [...(serverMessages || []), ...(localMessages || [])]) if (item && item.id && !byId.has(item.id)) byId.set(item.id, item);
    return [...byId.values()].sort((a, b) => Number(a.createdAt || a.data?.createdAt || 0) - Number(b.createdAt || b.data?.createdAt || 0));
  }
  return { allowedTypes, conversationIdFor, createEnvelope, validateEnvelope, mergeMessages };
});
