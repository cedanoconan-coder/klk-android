const MAX_MESSAGES = 10000;
const MAX_ATTACHMENT_CHARS = 1_300_000;
function optionalSourceProof(value){if(value===undefined)return {};if(typeof value!=="string"||!/^[a-f0-9]{64}$/.test(value))throw new Error("Huella de origen inválida.");return {sourceProof:value};}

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
      !Array.isArray(chat.messages) || chat.messages.length > MAX_MESSAGES) {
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
          name: message.name, attachmentParts: chunks.length, ...optionalSourceProof(message.sourceProof)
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
            latitude: message.latitude, longitude: message.longitude, ...optionalSourceProof(message.sourceProof) }
        : { sourceId, mine: message.mine, at: message.at, type: message.type, text: message.text, ...optionalSourceProof(message.sourceProof) }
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
  if (messageItems.length > MAX_MESSAGES) {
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
    optionalSourceProof(d.sourceProof);
    if (d.type === "attachment") {
      const chunkEntry = chunks.get(d.sourceId), parts = chunkEntry?.parts;
      if (!Array.isArray(parts) || chunkEntry.partCount !== d.attachmentParts ||
          parts.length !== d.attachmentParts ||
          Array.from({ length: parts.length }, (_, index) => typeof parts[index] === "string").some(valid => !valid)) {
        throw new Error("Faltan fragmentos de un adjunto.");
      }
      chunks.delete(d.sourceId);
      if (typeof d.name !== "string" || d.name.length > 180) throw new Error("Nombre de adjunto inválido.");
      const data = parts.join("");
      if (data.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)) throw new Error("Adjunto codificado inválido.");
      return { sourceId: d.sourceId, mine: d.mine, at: d.at, type: "attachment",
        name: d.name, data, ...optionalSourceProof(d.sourceProof) };
    }
    if (d.type === "location" && Number.isFinite(d.latitude) && Math.abs(d.latitude) <= 90 &&
        Number.isFinite(d.longitude) && Math.abs(d.longitude) <= 180) return { ...d };
    if (["text", "sticker"].includes(d.type) && typeof d.text === "string" && d.text.length <= 2000) return { ...d };
    throw new Error("Contenido de mensaje no compatible.");
  });
  if (chunks.size) throw new Error("El respaldo contiene fragmentos de adjuntos huérfanos.");
  const reports = items.filter(item => item?.kind === "backup-report");
  if (reports.length !== 1 || reports[0].id !== "backup-report:" + cid) throw new Error("Informe de cobertura ausente o duplicado.");
  const report = reports[0].data;
  if (!report || report.scope !== "single-direct-chat" || report.coverage !== "selected-conversation-only" ||
      !Number.isSafeInteger(report.omittedCount) || report.omittedCount < 0 ||
      !Number.isSafeInteger(report.failedCount) || report.failedCount < 0 ||
      report.messageCount !== messages.length ||
      report.attachmentCount !== messages.filter(message => message.type === "attachment").length)
    throw new Error("El informe de cobertura no coincide con los mensajes.");
  return { format: "klk-chat-content-v1", uid, conversationId: cid, chatName: conversation.data.chatName, messages };
}

export const FULL_BACKUP_CHAT_ITEM_LIMITS = Object.freeze({
  maxMessages: MAX_MESSAGES,
  maxAttachmentChunkChars: MAX_ATTACHMENT_CHARS
});


const MAX_DIRECT_CHATS = 250;

/**
 * Packages multiple independently decrypted direct-chat archives into one
 * envelope item list. Each chat keeps its own bounded report and source IDs.
 */
export function chatsToFullBackupItems({ chats, backupMode = "full" }) {
  if(!["full","incremental"].includes(backupMode))throw new Error("Modo de respaldo inválido.");
  if (!Array.isArray(chats) || chats.length < 1 || chats.length > MAX_DIRECT_CHATS) {
    throw new Error("El respaldo debe contener entre 1 y 250 chats directos.");
  }
  const seen = new Set();
  const items = [];
  const index = [];
  for (const entry of chats) {
    const conversationId = validId(entry?.conversationId, "Conversación");
    if (seen.has(conversationId)) throw new Error("Conversación duplicada en el respaldo.");
    seen.add(conversationId);
    const chatItems = chatArchiveToFullBackupItems({
      conversationId,
      chat: entry.chat,
      omitted: entry.omitted ?? 0,
      failed: entry.failed ?? 0
    });
    const conversation = chatItems.find(item => item.kind === "conversation");
    const report = chatItems.find(item => item.kind === "backup-report");
    index.push({
      conversationId,
      chatName: conversation.data.chatName,
      messageCount: report.data.messageCount,
      attachmentCount: report.data.attachmentCount,
      omittedCount: report.data.omittedCount,
      failedCount: report.data.failedCount
    });
    items.push(...chatItems);
  }
  return [{
    id: "backup-index:direct-chats",
    kind: "backup-index",
    data: { scope: "multiple-direct-chats", conversationCount: index.length, conversations: index, ...(backupMode==="incremental"?{backupMode}:{}) }
  }, ...items];
}

/** Reconstructs every indexed direct chat independently for the read-only viewer. */
export function fullBackupItemsToChatArchives(items, uid) {
  if (!Array.isArray(items) || typeof uid !== "string" || !uid) {
    throw new Error("Contenido de respaldo inválido.");
  }
  const indexes = items.filter(item => item?.kind === "backup-index");
  if (indexes.length !== 1) throw new Error("Índice de conversaciones ausente o duplicado.");
  const index = indexes[0].data;
  if (!index || index.scope !== "multiple-direct-chats" || (index.backupMode!==undefined&&index.backupMode!=="incremental") ||
      !Number.isInteger(index.conversationCount) || index.conversationCount < 1 ||
      index.conversationCount > MAX_DIRECT_CHATS || !Array.isArray(index.conversations) ||
      index.conversations.length !== index.conversationCount) {
    throw new Error("Índice de conversaciones inválido.");
  }
  const seen = new Set();
  const claimed = new Set([indexes[0].id]);
  const archives = [];
  for (const entry of index.conversations) {
    const cid = validId(entry?.conversationId, "Conversación del índice");
    if (seen.has(cid)) throw new Error("El índice contiene conversaciones duplicadas.");
    seen.add(cid);
    const prefix = "message:" + cid + ":";
    const chunkPrefix = "attachment:" + cid + ":";
    const scoped = items.filter(item =>
      item?.kind === "conversation" && item.data?.conversationId === cid ||
      item?.kind === "direct-message" && typeof item.id === "string" && item.id.startsWith(prefix) ||
      item?.kind === "attachment-chunk" && typeof item.id === "string" && item.id.startsWith(chunkPrefix) ||
      item?.kind === "backup-report" && item.data?.scope === "single-direct-chat" && item.id === "backup-report:" + cid
    );
    for (const item of scoped) {
      if (claimed.has(item.id)) throw new Error("Elemento repetido entre conversaciones del respaldo.");
      claimed.add(item.id);
    }
    const archive = fullBackupItemsToChatArchive(scoped, uid);
    const report = scoped.find(item => item?.kind === "backup-report");
    const attachmentCount = archive.messages.filter(message => message.type === "attachment").length;
    if (archive.chatName !== entry.chatName ||
        archive.messages.length !== entry.messageCount ||
        attachmentCount !== entry.attachmentCount ||
        !report || report.data.omittedCount !== entry.omittedCount ||
        report.data.failedCount !== entry.failedCount) {
      throw new Error("El índice no coincide con el contenido de una conversación.");
    }
    archives.push({ conversationId: cid, ...archive });
  }
  const expectedKinds = new Set(["backup-index", "conversation", "direct-message", "attachment-chunk", "backup-report"]);
  if (items.some(item => !expectedKinds.has(item?.kind))) {
    throw new Error("El respaldo contiene elementos no compatibles.");
  }
  if (claimed.size !== items.length || items.some(item => !claimed.has(item?.id))) {
    throw new Error("El respaldo contiene elementos huérfanos o fuera del índice.");
  }
  return archives;
}

export const FULL_BACKUP_MULTI_CHAT_LIMITS = Object.freeze({
  maxDirectChats: MAX_DIRECT_CHATS
});

/** Summarizes authenticated records after the envelope reader verifies each block. */
export function summarizeChatBackup(items, uid) {
  const multi = items.some(item => item?.kind === "backup-index");
  const archives = multi ? fullBackupItemsToChatArchives(items, uid) : [fullBackupItemsToChatArchive(items, uid)];
  const reports = items.filter(item => item?.kind === "backup-report");
  const summary = { scope: multi ? "direct-chats" : "selected-chat", chats: archives.length, messages: 0, attachments: 0, omitted: 0, failed: 0 };
  for (const {data} of reports) {
    summary.messages += data.messageCount; summary.attachments += data.attachmentCount;
    summary.omitted += data.omittedCount; summary.failed += data.failedCount;
  }
  if (![summary.messages, summary.attachments, summary.omitted, summary.failed].every(Number.isSafeInteger)) throw new Error("Totales de cobertura inválidos.");
  return { ...summary, ...(multi&&items.find(item=>item.kind==="backup-index").data.backupMode==="incremental"?{backupMode:"incremental"}:{}), partial: summary.omitted > 0 || summary.failed > 0 };
}
