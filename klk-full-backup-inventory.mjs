const DEFAULT_PAGE_SIZE = 50;
const DEFAULT_MAX_CONVERSATIONS = 250;
const DEFAULT_MAX_SCANNED_DOCUMENTS = 5000;

/**
 * Enumerates only server-authorized direct conversations.
 *
 * fetchPage must query the authenticated user's server-side membership index,
 * ordered by stable document ID, and return { docs, nextCursor, hasMore }.
 * Each doc is { id, data }; no message bodies or keys are read here.
 */
export async function inventoryDirectConversations({
  uid,
  fetchPage,
  pageSize = DEFAULT_PAGE_SIZE,
  maxConversations = DEFAULT_MAX_CONVERSATIONS,
  maxScannedDocuments = DEFAULT_MAX_SCANNED_DOCUMENTS
}) {
  if (typeof uid !== "string" || !uid || uid.length > 256) {
    throw new Error("Cuenta de inventario inválida.");
  }
  if (typeof fetchPage !== "function") throw new Error("Falta el lector autorizado de conversaciones.");
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new Error("Tamaño de página fuera de límites.");
  }
  if (!Number.isInteger(maxConversations) || maxConversations < 1 || maxConversations > 1000) {
    throw new Error("Límite de conversaciones fuera de límites.");
  }

  if (!Number.isInteger(maxScannedDocuments) || maxScannedDocuments < 1 || maxScannedDocuments > 20000) {
    throw new Error("Límite de documentos explorados fuera de límites.");
  }

  const conversations = [];
  const seen = new Set();
  let cursor = null;
  let pages = 0;
  let skippedNonDirect = 0;
  let scannedDocuments = 0;
  let truncated = false;

  while (conversations.length < maxConversations && scannedDocuments < maxScannedDocuments) {
    const remaining = maxConversations - conversations.length;
    const scanRemaining = maxScannedDocuments - scannedDocuments;
    const requested = Math.min(pageSize, remaining + 1, scanRemaining);
    const page = await fetchPage({ uid, afterId: cursor, limit: requested });
    if (!page || !Array.isArray(page.docs)) throw new Error("Respuesta de inventario inválida.");
    pages++;
    scannedDocuments += page.docs.length;

    for (const doc of page.docs) {
      if (!doc || typeof doc.id !== "string" || !doc.id || !doc.data || typeof doc.data !== "object") {
        throw new Error("Documento de conversación inválido.");
      }
      if (seen.has(doc.id)) throw new Error("El inventario devolvió IDs duplicados.");
      seen.add(doc.id);
      cursor = doc.id;

      const members = doc.data.members;
      if (!Array.isArray(members) || members.length !== 2 ||
          !members.every(member => typeof member === "string") || !members.includes(uid)) {
        skippedNonDirect++;
        continue;
      }
      const peerUid = members.find(member => member !== uid);
      if (!peerUid) {
        skippedNonDirect++;
        continue;
      }
      if (conversations.length === maxConversations) {
        truncated = true;
        break;
      }
      conversations.push({ id: doc.id, peerUid });
    }

    if (truncated) break;
    if (!page.hasMore) break;
    if (typeof page.nextCursor !== "string" || !page.nextCursor || page.nextCursor !== cursor) {
      throw new Error("Cursor de inventario inválido.");
    }
    if (page.docs.length === 0) throw new Error("La paginación no avanzó.");
    if (conversations.length === maxConversations) {
      truncated = true;
      break;
    }
    if (scannedDocuments >= maxScannedDocuments && page.hasMore) {
      truncated = true;
      break;
    }
  }

  return Object.freeze({
    conversations,
    pages,
    scannedDocuments,
    skippedNonDirect,
    truncated,
    coverage: truncated ? "partial" : "enumerated"
  });
}

export const FULL_BACKUP_INVENTORY_LIMITS = Object.freeze({
  defaultPageSize: DEFAULT_PAGE_SIZE,
  defaultMaxConversations: DEFAULT_MAX_CONVERSATIONS,
  defaultMaxScannedDocuments: DEFAULT_MAX_SCANNED_DOCUMENTS
});
