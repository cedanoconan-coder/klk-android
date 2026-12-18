import { eligible } from "./klk-chat-archive.mjs";

const DEFAULT_PAGE_SIZE = 100;
const DEFAULT_MAX_MESSAGES = 500;

/**
 * Enumerates only permanent, encrypted messages in one authorized DM.
 * The caller must query the conversation's messages subcollection from the
 * authenticated server session, ordered by document ID, and paginate stably.
 * Message bodies, attachment bytes and encryption keys are never returned.
 */
export async function inventoryConversationMessages({
  uid,
  conversationId,
  fetchPage,
  pageSize = DEFAULT_PAGE_SIZE,
  maxMessages = DEFAULT_MAX_MESSAGES
}) {
  if (typeof uid !== "string" || !uid || uid.length > 256) {
    throw new Error("Cuenta de mensajes inválida.");
  }
  if (typeof conversationId !== "string" || !conversationId || conversationId.length > 512) {
    throw new Error("Conversación inválida.");
  }
  if (typeof fetchPage !== "function") throw new Error("Falta el lector autorizado de mensajes.");
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new Error("Tamaño de página fuera de límites.");
  }
  if (!Number.isInteger(maxMessages) || maxMessages < 1 || maxMessages > 5000) {
    throw new Error("Límite de mensajes fuera de límites.");
  }

  const messageIds = [];
  const seen = new Set();
  let cursor = null;
  let pages = 0;
  let skipped = 0;
  let truncated = false;

  while (messageIds.length < maxMessages) {
    const requested = Math.min(pageSize, maxMessages - messageIds.length + 1);
    const page = await fetchPage({ uid, conversationId, afterId: cursor, limit: requested });
    if (!page || !Array.isArray(page.docs)) throw new Error("Página de mensajes inválida.");
    pages++;

    for (const doc of page.docs) {
      if (!doc || typeof doc.id !== "string" || !doc.id || !doc.data || typeof doc.data !== "object") {
        throw new Error("Documento de mensaje inválido.");
      }
      if (seen.has(doc.id)) throw new Error("La paginación devolvió mensajes duplicados.");
      seen.add(doc.id);
      cursor = doc.id;

      if (!eligible(doc.data, uid, conversationId) ||
          typeof doc.data.createdAt?.toMillis !== "function") {
        skipped++;
        continue;
      }
      if (messageIds.length === maxMessages) {
        truncated = true;
        break;
      }
      messageIds.push(doc.id);
    }

    if (truncated || !page.hasMore) break;
    if (typeof page.nextCursor !== "string" || !page.nextCursor || page.nextCursor !== cursor) {
      throw new Error("Cursor de mensajes inválido.");
    }
    if (page.docs.length === 0) throw new Error("La paginación de mensajes no avanzó.");
    if (messageIds.length === maxMessages) {
      truncated = true;
      break;
    }
  }

  return Object.freeze({
    conversationId,
    messageIds,
    pages,
    skipped,
    truncated,
    coverage: truncated ? "partial" : "enumerated"
  });
}

export const FULL_BACKUP_MESSAGE_LIMITS = Object.freeze({
  defaultPageSize: DEFAULT_PAGE_SIZE,
  defaultMaxMessages: DEFAULT_MAX_MESSAGES
});
