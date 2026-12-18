const MAX_MESSAGES = 500;
const MAX_ATTACHMENT_CHARS = 1_300_000;

function validId(value, label) {
  if (typeof value !== "string" || !value || value.length > 512) {
    throw new Error(label + " inválido.");
  }
  return value;
}

/**
 * Converts one already-decrypted, authorized direct-chat archive into bounded
 * records for klk-full-backup-v1. Attachment bytes are split so no item exceeds
 * the full-backup format's 2 MiB item ceiling.
 */
export function chatArchiveToFullBackupItems({ conversationId, chat, omitted = 0, failed = 0 }) {
  validId(conversationId, "Conversación");
  if (!Number.isSafeInteger(omitted) || omitted < 0 || !Number.isSafeInteger(failed) || failed < 0) {
    throw new Error("Conteos del informe inválidos.");
  }
  if (!chat || typeof chat.chatName !== "string" ||
      !Array.isArray(chat.messages) || chat.messages.length < 1 ||
      chat.messages.length > MAX_MESSAGES) {
    throw new Error("Archivo de conversación no válido.");
  }

  const items = [{
    id: "conversation:" + conversationId,
    kind: "conversation",
    data: { conversationId, chatName: chat.chatName, scope: "single-direct-chat" }
  }];
  let attachmentCount = 0;

  for (const message of chat.messages) {
    const sourceId = validId(message?.sourceId, "ID de mensaje");
    if (!Number.isFinite(message.at) || typeof message.mine !== "boolean") {
      throw new Error("Metadatos de mensaje inválidos.");
    }
    const id = "message:" + conversationId + ":" + sourceId;

    if (message.type === "attachment") {
      if (typeof message.name !== "string" || typeof message.data !== "string" ||
          !message.data || message.data.length % 4 !== 0 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(message.data)) {
        throw new Error("Adjunto codificado inválido.");
      }
      const chunks = [];
      for (let offset = 0; offset < message.data.length; offset += MAX_ATTACHMENT_CHARS) {
        chunks.push(message.data.slice(offset, offset + MAX_ATTACHMENT_CHARS));
      }
      items.push({
        id,
        kind: "direct-message",
        data: {
          sourceId, mine: message.mine, at: message.at, type: "attachment",
          name: message.name, attachmentParts: chunks.length
        }
      });
      chunks.forEach((base64, partIndex) => items.push({
        id: "attachment:" + conversationId + ":" + sourceId + ":" + partIndex,
        kind: "attachment-chunk",
        data: { sourceMessageId: sourceId, partIndex, partCount: chunks.length, base64 }
      }));
      attachmentCount++;
      continue;
    }

    if (!["text", "sticker", "location"].includes(message.type)) {
      throw new Error("Tipo de mensaje no compatible.");
    }
    items.push({
      id,
      kind: "direct-message",
      data: message.type === "location"
        ? { sourceId, mine: message.mine, at: message.at, type: "location",
            latitude: message.latitude, longitude: message.longitude }
        : { sourceId, mine: message.mine, at: message.at, type: message.type, text: message.text }
    });
  }

  items.push({
    id: "backup-report:" + conversationId,
    kind: "backup-report",
    data: {
      scope: "single-direct-chat",
      messageCount: chat.messages.length,
      attachmentCount,
      omittedCount: omitted,
      failedCount: failed,
      coverage: "selected-conversation-only"
    }
  });
  return items;
}

/** Reconstructs a validated single-chat archive for the existing read-only viewer. */
export function fullBackupItemsToChatArchive(items, uid) {
  if (!Array.isArray(items) || typeof uid !== "string" || !uid) {
    throw new Error("Contenido de respaldo inválido.");
  }
  const conversation = items.find(item => item?.kind === "conversation" &&
    item.data?.scope === "single-direct-chat");
  if (!conversation || typeof conversation.data.conversationId !== "string" ||
      typeof conversation.data.chatName !== "string") {
    throw new Error("No se encontró la conversación en el respaldo.");
  }
  const cid = conversation.data.conversationId;
  const messageItems = items.filter(item => item?.kind === "direct-message");
  if (!messageItems.length || messageItems.length > MAX_MESSAGES) {
    throw new Error("Cantidad de mensajes no válida.");
  }
  const chunks = new Map();
  for (const item of items.filter(value => value?.kind === "attachment-chunk")) {
    const d = item.data;
    if (!d || typeof d.sourceMessageId !== "string" ||
        !Number.isInteger(d.partIndex) || !Number.isInteger(d.partCount) ||
        d.partCount < 1 || d.partCount > 100 ||
        d.partIndex < 0 || d.partIndex >= d.partCount ||
        typeof d.base64 !== "string" || !d.base64 || d.base64.length > MAX_ATTACHMENT_CHARS) {
      throw new Error("Fragmento de adjunto inválido.");
    }
    const entry = chunks.get(d.sourceMessageId) || { parts: [], partCount: d.partCount };
    if (entry.partCount !== d.partCount) throw new Error("Conteo de fragmentos inconsistente.");
    if (entry.parts[d.partIndex] !== undefined) throw new Error("Fragmento de adjunto duplicado.");
    entry.parts[d.partIndex] = d.base64;
    chunks.set(d.sourceMessageId, entry);
  }

  const messages = messageItems.map(item => {
    const d = item.data;
    if (!d || typeof d.sourceId !== "string" || !Number.isFinite(d.at) ||
        typeof d.mine !== "boolean") throw new Error("Mensaje de respaldo inválido.");
    if (d.type === "attachment") {
      const chunkEntry = chunks.get(d.sourceId), parts = chunkEntry?.parts;
      if (!Array.isArray(parts) || chunkEntry.partCount !== d.attachmentParts ||
          parts.length !== d.attachmentParts ||
          Array.from({ length: parts.length }, (_, index) => typeof parts[index] === "string").some(valid => !valid)) {
        throw new Error("Faltan fragmentos de un adjunto.");
      }
      chunks.delete(d.sourceId);
      if (typeof d.name !== "string" || d.name.length > 180) throw new Error("Nombre de adjunto inválido.");
      return { sourceId: d.sourceId, mine: d.mine, at: d.at, type: "attachment",
        name: d.name, data: parts.join("") };
    }
    if (d.type === "location" && Number.isFinite(d.latitude) && Math.abs(d.latitude) <= 90 &&
        Number.isFinite(d.longitude) && Math.abs(d.longitude) <= 180) return { ...d };
    if (["text", "sticker"].includes(d.type) && typeof d.text === "string" && d.text.length <= 2000) return { ...d };
    throw new Error("Contenido de mensaje no compatible.");
  });
  if (chunks.size) throw new Error("El respaldo contiene fragmentos de adjuntos huérfanos.");
  return { format: "klk-chat-content-v1", uid, chatName: conversation.data.chatName, messages };
}

export const FULL_BACKUP_CHAT_ITEM_LIMITS = Object.freeze({
  maxMessages: MAX_MESSAGES,
  maxAttachmentChunkChars: MAX_ATTACHMENT_CHARS
});
